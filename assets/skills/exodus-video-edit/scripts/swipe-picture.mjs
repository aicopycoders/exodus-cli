import { spawnSync } from "node:child_process";
import { ff, localOnly } from "./ff.mjs";
import { KINDS, both, joinPictures } from "./transitions.mjs";

// A small insert can disappear in a whole-frame average. Measure 8x8 tiles too.
const side = 96, bytes = side * side * 3, columns = side / 8;
function change(a, b) {
  const tiles = [];
  let total = 0;
  for (let y = 0; y < side; y += 8) for (let x = 0; x < side; x += 8) {
    let sum = 0;
    for (let row = y; row < y + 8; row++) {
      const start = 3 * (row * side + x);
      for (let i = start; i < start + 24; i++) sum += Math.abs(a[i] - b[i]);
    }
    total += sum;
    tiles.push(sum / (8 * 8 * 3));
  }
  return { mean: total / bytes, tiles };
}

// A nearby flash contributes two big steps (on and off). Neither should
// raise the motion allowance enough to hide a cut.
function thirdLargest(values) {
  return values.sort((a, b) => b - a)[2] ?? 0;
}

function discontinuity(delta, distance, neighbours) {
  const motion = thirdLargest(neighbours.map(d => d.mean));
  if (Math.min(delta.mean, distance.mean) > 6 + 2 * motion) return true;
  // Let moving edges travel into nearby tiles, without letting motion on one
  // side of the picture hide an unrelated insert on the other.
  return delta.tiles.some((value, i) => {
    const jump = Math.min(value, distance.tiles[i]);
    if (jump <= 16) return false;
    const x = i % columns, y = Math.floor(i / columns);
    const local = neighbours.map(d => {
      let peak = 0;
      for (let r = Math.max(0, y - 3); r <= Math.min(columns - 1, y + 3); r++) {
        for (let c = Math.max(0, x - 3); c <= Math.min(columns - 1, x + 3); c++) {
          peak = Math.max(peak, d.tiles[r * columns + c]);
        }
      }
      return peak;
    });
    return jump > 16 + 2 * thirdLargest(local);
  });
}

// Inspect every source frame, even those fps will discard. Keep original PTS
// so the render can trim exactly the stretch we checked.
function spare(view, before, limit, fps) {
  const { input, file } = view;
  if (input.still) return { available: limit };
  const [num, den] = input.video.time_base.split("/").map(Number);
  const tick = num / den, edge = before ? view.in : view.out ?? view.in + view.for;
  // Eight source steps cover three changes even at 24 fps exported as 60.
  const radius = 8, margin = (radius + 1) / input.fps;
  const boundary = Math.round(round(edge) / tick);
  const start = Math.max(0, edge - margin - (before ? limit / fps : 0));
  const end = edge + margin + (before ? 0 : limit / fps);
  const result = spawnSync(ff().bin, ["-hide_banner", "-nostdin", "-nostats", "-copyts", "-start_at_zero",
    "-ss", String(round(start)), ...localOnly, "-i", file, "-map", "0:v:0", "-an",
    "-vf", `trim=end=${round(end)},scale=${side}:${side}:flags=area,format=rgb24,showinfo`,
    "-fps_mode", "passthrough", "-f", "rawvideo", "-"], { maxBuffer: 16 << 20, windowsHide: true });
  const none = { available: 0 };
  if (result.status !== 0) return none;
  const pts = Array.from(result.stderr.toString().matchAll(/\bn:\s*\d+\s+pts:\s*(-?\d+)/g), m => Number(m[1]));
  if (!pts.length || result.stdout.length !== pts.length * bytes) return none;
  const at = pts.findIndex(t => t >= boundary);
  if (at <= 0) return none;
  const step = before ? -1 : 1, inside = before ? at : at - 1;
  const pixels = i => result.stdout.subarray(i * bytes, (i + 1) * bytes);
  const anchor = pixels(inside);
  const inPiece = t => t >= Math.round(view.in / tick) && t < Math.round((view.out ?? view.in + view.for) / tick);
  if (!inPiece(pts[inside])) return none;
  // Repeated frames still count for trimming, but not for motion.
  const steps = pts.slice(1).map((_, i) => change(pixels(i), pixels(i + 1)));
  let i = inside, available = 0;
  while (available < limit && pts[i + step] !== undefined) {
    const j = Math.min(i, i + step), delta = steps[j];
    const neighbours = steps.slice(Math.max(0, j - radius), j + radius + 1).filter(d => d !== delta && d.mean > 0);
    if (discontinuity(delta, change(anchor, pixels(i + step)), neighbours)) break;
    // An insert changes a tile and immediately changes it back. Compare
    // the frames on either side in that same tile, even during a pan.
    let next = j + step;
    while (steps[next]?.mean === 0) next += step;
    const back = steps[next];
    if (back) {
      const across = change(pixels(i), pixels(before ? next : next + 1));
      if (delta.tiles.some((v, k) => Math.min(v, back.tiles[k]) > 16 + 2 * across.tiles[k])) break;
    }
    i += step;
    const until = pts[i + 1] ?? Math.round(Number(input.video.duration) / tick);
    const ticks = before ? pts[at] - pts[i] : until - pts[at];
    available = Math.round(ticks * tick * fps);
  }
  const first = before ? pts[i] : pts[at], last = before ? pts[at] : pts[i + 1];
  return { available: Math.min(limit, available), first, last, origin: pts[at], before };
}

export function planTransitions({ pieces, fps, seconds }, need) {
  function edgeView(p, before, limit) {
    const c = p.cover;
    const cover = c && (before ? c.at === 0 : c.at + c.frames === p.frames) ? c : undefined;
    // A full cover hides the base completely. Insets and paired views need both sources.
    const base = cover && !cover.layout ? cover : p;
    const picture = spare(base, before, limit, fps);
    const inset = cover?.layout && spare(cover, before, limit, fps);
    return {
      available: Math.min(picture.available, inset?.available ?? limit),
      take(frames) {
        return { ...base, frames, spare: picture,
          cover: cover?.layout && { ...cover, frames, at: 0, spare: inset } };
      },
    };
  }

  let count = 0;
  for (const [i, p] of pieces.entries()) {
    if (p.transition === undefined) continue;
    const old = pieces[i - 1], value = p.transition;
    need(old, "Remove the transition on the first piece or move it to the next piece.");
    const kind = Array.isArray(value) ? value[0] : value;
    need(typeof kind === "string" && Object.hasOwn(KINDS, kind),
      `Choose a transition for piece ${p.id} from ${Object.keys(KINDS).join(", ")}.`);
    const duration = Array.isArray(value) ? value[1] : KINDS[kind];
    need((!Array.isArray(value) || value.length === 2) && Number.isFinite(duration) && duration >= 0.1 && duration <= 1,
      `Set the transition length on piece ${p.id} to 0.1 to 1 second.`);
    const wanted = Math.floor(duration * fps), half = Math.ceil(wanted / 2);
    if (wanted < 3) {
      console.log(`Piece ${p.id} ${kind} kept the plain cut because the requested length is under 3 frames at ${fps} fps.`);
      continue;
    }
    const head = both(kind) ? edgeView(p, true, half) : undefined;
    const tail = both(kind) ? edgeView(old, false, half) : undefined;
    const before = Math.min(old.frames, head?.available ?? half);
    const after = Math.min(p.frames, tail?.available ?? half);
    // Keep the cut centered. Either side can take the extra frame of an odd length.
    const fits = (a, b) => Math.min(wanted, a + b, 2 * Math.min(a, b) + 1);
    const n = fits(before, after);
    if (n < wanted) {
      const action = n < 3 ? "kept the plain cut" : `shortened to ${n} frames`;
      const why = n < fits(old.frames, p.frames) ? "not enough spare picture in the same shot or cover" : "a piece is too short";
      console.log(`Piece ${p.id} ${kind} ${action} because ${why} (${before} frames before, ${after} after).`);
    }
    if (n < 3) continue;
    const a = Math.max(Math.floor(n / 2), n - after), b = n - a;
    need((old.join?.b ?? 0) + a <= old.frames,
      `Transitions overlap in piece ${old.id}. Shorten one or remove it.`);
    p.join = { kind, a, b };
    if (both(kind)) {
      p.pre = head.take(a);
      old.post = tail.take(b);
    }
    count++;
  }
  if (count > Math.max(2, Math.ceil(seconds / 6))) {
    console.log(`Note: ${count} transitions in ${seconds.toFixed(1)} seconds. Aim for about one per 6 seconds.`);
  }
}

const round = seconds => +seconds.toFixed(6);

export function pictures(graph, { pieces, width, height, fps }) {
  function take(p, target, w = width, h = height) {
    const s = !p.input.still && p.spare;
    const trim = s ? `trim=start_pts=${s.first}${s.last == null ? "" : ":end_pts=" + s.last}` :
      p.input.still ? "trim=end_frame=1" : `trim=start=${p.in}:end=${round(p.out ?? p.in + p.for)}`;
    const timing = p.input.still ? "" : `fps=${fps},`;
    const range = s?.before ? `trim=start_pts=-${p.frames},` : p.skip != null && !p.input.still ?
      `tpad=stop_mode=clone:stop=2,trim=start_frame=${p.skip}:end_frame=${p.skip + p.frames},` : "";
    const pad = s || range ? "" : `tpad=stop_mode=clone:stop=${p.input.still ? p.frames : 2},`;
    const key = p.matte ? `format=rgba,colorkey=${p.matte === "green" ? "0x00ff00" : "0x0000ff"}:0.22:0.10,` : "";
    const fit = p.corner ? "format=yuva420p" : `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`;
    graph.push(`[${p.input.index}:v:0]${trim},setpts=PTS-${s ? s.origin : "STARTPTS"},${timing}${range}${key}` +
      `scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,` +
      `${fit},setsar=1,${pad}settb=AVTB,` +
      `trim=end_frame=${p.frames},setpts=N/(${fps}*TB)${target}`);
  }
  function view(p, i) {
    const label = `[p${i}]`, c = p.cover;
    const split = c?.layout === "split", stack = c?.layout === "stack";
    const w = split ? 2 * Math.floor(width / 4) : width, h = stack ? 2 * Math.floor(height / 4) : height;
    take(p, c ? `[base${i}]` : label, w, h);
    if (split || stack) {
      take(c, `[b${i}]`, split ? width - w : w, stack ? height - h : h);
      graph.push(`[base${i}][b${i}]${split ? "hstack" : "vstack"}=inputs=2${label}`);
    } else if (c) {
      const box = size => c.corner ? 2 * Math.max(1, Math.round(size * 0.14)) : size;
      take(c, `[b${i}]`, box(width), box(height));
      const position = c.corner ? `x=${c.layout === "bottom-left" ? "W*0.05" : "W*0.95-w"}:y=H*0.95-h:` : "";
      graph.push(`[b${i}]setpts=PTS+${c.at}/(${fps}*TB)[over${i}]`,
        `[base${i}][over${i}]overlay=${position}eof_action=pass:enable='between(n,${c.at},${c.at + c.frames - 1})'${label}`);
    }
    return label;
  }
  if (!pieces.some(p => p.join)) return pieces.map((p, i) => view(p, i));
  // Trim before scaling. Splitting a completed view queues the entire piece
  // while concat waits for the few frames at the opposite end.
  const parts = pieces.map((p, i) => {
    const pre = p.pre?.frames ?? 0;
    function read(name, from, to) {
      const id = name + i, skip = Math.max(0, from - pre), end = Math.min(p.frames, to - pre);
      const c = p.cover, start = c && Math.max(skip, c.at), stop = c && Math.min(end, c.at + c.frames);
      const cover = start < stop ? { ...c, at: start - skip, skip: start - c.at, frames: stop - start } : undefined;
      const body = view({ ...p, skip, frames: end - skip, cover }, id);
      const spans = [from < pre && view(p.pre, `pre${i}`), body,
        to > pre + p.frames && view(p.post, `post${i}`)].filter(Boolean);
      const concat = spans.length > 1 ? "concat=n=2:v=1:a=0," : "";
      return `${spans.join("")}${concat}setpts=N/${fps}/TB`;
    }
    return { pre, frames: pre + p.frames + (p.post?.frames ?? 0), read };
  });
  return joinPictures(graph, pieces, parts, width, height, fps);
}

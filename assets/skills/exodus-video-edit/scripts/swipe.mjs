#!/usr/bin/env node
// node swipe.mjs cut.json from the job folder. Individual "video swipe pull" files, no server or packages.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { assTime, ff, localOnly, run, swipeFilename, swipeRecord, textWidth, workFolder } from "./ff.mjs";

class Refusal extends Error {}
function need(test, message) {
  if (!test) throw new Refusal(message);
}
function fields(item, allowed, where) {
  need(item && typeof item === "object" && !Array.isArray(item) &&
    Object.keys(item).every(k => allowed.split(" ").includes(k)), `Check the fields of ${where}.`);
}
const id = value => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(value);
const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const round = seconds => +seconds.toFixed(6);
const samples = seconds => Math.round(seconds * 48000);

// Standalone editor. Ignore only the section labels accepted by the song writer.
const section = /^\[\s*(?:intro|(?:pre|final)[\s-]*chorus|chorus|hook|refrain|bridge|outro|ending|tag|verse)(?:\s*\d+)?\s*\]$/i;

// Only files beside the manifest. No protocol, device, hidden file, subfolder or link.
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
function local(file, extension) {
  need(swipeFilename(file, extension), "Use a simple local filename in the job folder. Never use the reference ad.");
  const item = stat(file);
  need(item?.isFile() && item.nlink === 1 && item.size, "A file is missing, linked or empty. Check the names and pull the right files.");
  return file;
}
function outputPath(out) {
  need(typeof out === "string" && out.startsWith("out/") && swipeFilename(out.slice(4), /\.mp4$/),
    "Choose a new MP4 name like out/film-1.mp4.");
  const record = out.slice(0, -4) + ".cut.json";
  need(!stat("out") || stat("out").isDirectory(), "The out folder must be a regular directory.");
  need(!stat(out) && !stat(record), "That output already exists. Use a new version.");
  return record;
}

function probe(file, options = localOnly) {
  const result = spawnSync(ff().probe, ["-v", "error", ...options, "-show_entries",
    "stream=codec_type,codec_name,width,height,avg_frame_rate,duration,nb_frames,start_time:format=duration", "-of", "json", file],
    { encoding: "utf8", windowsHide: true, timeout: 30000 });
  need(result.status === 0, "A file could not be read as local media. Check the pull.");
  const { streams, format } = JSON.parse(result.stdout);
  const video = streams.find(s => s.codec_type === "video"), audio = streams.find(s => s.codec_type === "audio");
  const [n, d] = (video?.avg_frame_rate ?? "").split("/").map(Number);
  return { video, audio, fps: n / d, seconds: Number(format?.duration) };
}
function inputs() {
  const files = new Map(), refs = new Map(), args = [];
  let next = 0;
  function source({ file, ref }, master = false, supplied = false) {
    need(supplied || (id(ref) && !["source", "product", "script"].includes(ref)), "Use the current media reference ID.");
    local(file, master ? /\.(?:mp3|wav|m4a|aac|flac)$/i : /\.(?:mp4|mov|m4v|png|jpe?g)$/i);
    const still = /\.(?:png|jpe?g)$/i.test(file);
    // Single-image pipe demuxers only. Never let a file select an image sequence or a playlist.
    const options = still ? ["-protocol_whitelist", "file", "-f", /\.png$/i.test(file) ? "png_pipe" : "jpeg_pipe"] : localOnly;
    if (!files.has(file)) files.set(file, { ...probe(file, options), ref, still });
    const picture = files.get(file).video;
    if (still) need(["png", "mjpeg"].includes(picture?.codec_name) && picture.width > 0 && picture.height > 0 &&
      picture.width * picture.height <= 40000000,
      "Use local media with a PNG or JPEG up to 40 megapixels.");
    need(files.get(file).ref === ref && (!refs.has(ref) || refs.get(ref) === file), "Match each reference to one pulled file.");
    if (!supplied) refs.set(ref, file);
    need(refs.size <= 150, "Use up to 150 media references.");
    // FFmpeg runs two directories down. Short paths keep even long edits off the Windows command length limit.
    const index = next++;
    args.push(...options, "-i", path.join("..", "..", file));
    return { ...files.get(file), index };
  }
  return { args, source, refs };
}

function timeline(plan, media) {
  fields(plan, "out script audio captions overlays pieces fps width height music scores effects", "the cut");
  need(Array.isArray(plan.pieces) && plan.pieces.length, "List one or more pieces in playback order.");
  need([true, false, undefined].includes(plan.captions), "Set captions to true or false.");
  const master = typeof plan.audio === "object" && plan.audio !== null;
  if (master) fields(plan.audio, "kind file ref cues in out", "the master");
  const mode = master ? plan.audio.kind : plan.audio;
  need((master ? ["voiceover", "song"] : ["native", "silent", "score"]).includes(mode), "Choose native, silent, score or a voiceover or song master.");
  const ids = new Set(), cues = [];
  function words(list, from, to, start, label) {
    need(Array.isArray(list), `Supply measured cues for ${label}.`);
    // Keep an exact half-frame on the same side of the join after subtracting the song lead-in.
    const filmTime = t => mode === "song" ? round(t - from) : start + (t - from);
    let last = from;
    for (const c of list) {
      fields(c, "in out text y", "a cue");
      need(number(c.in, last, to) && number(c.out, c.in, to) && c.out > c.in,
        `${label} cuts through a cue or has overlapping cues. Check the word times.`);
      need(typeof c.text === "string" && c.text.trim(), "Enter the words of each cue.");
      cues.push({ ...c, in: filmTime(c.in), out: filmTime(c.out) });
      last = c.out;
    }
  }

  let fps = plan.fps, elapsed = 0;
  const pieces = plan.pieces.map((p, i) => {
    const label = `piece ${i + 1}`;
    fields(p, "id file ref in out cues mute cover", label);
    need(id(p.id) && !ids.has(p.id), "Give each piece a unique short ID.");
    ids.add(p.id);
    const input = media.source(p);
    fps ??= input.still ? 30 : input.fps;
    need(number(fps, 1, 120), "Check the frame rate.");
    need(input.video && number(p.in, 0, p.out) && (input.still ? p.in === 0 && number(p.out, 0, 360) :
      number(p.out, p.in, Number(input.video.duration) + 0.000001)),
      `Impossible trim in ${label}. Check the picture length.`);
    const start = elapsed, first = Math.round(start * fps);
    elapsed += p.out - p.in;
    // Round absolute boundaries once. Rounding each shot's length accumulates drift on short cuts.
    const frames = Math.round(elapsed * fps) - first, length = samples(elapsed) - samples(start);
    need(frames > 0 && p.out > p.in, `${label} needs at least one frame.`);
    if (mode === "native") {
      need([true, false, undefined].includes(p.mute), "Use mute only for a quiet picture.");
      if (p.mute) need(p.cues === undefined, "A muted piece cannot have dialogue.");
      else {
        const a = input.audio;
        need(a && p.out <= Number(a.duration) + Number(a.start_time ?? 0) + 0.001,
          `Missing or short native audio in ${label}. Check the take or explicitly mute a silent shot.`);
        words(p.cues, p.in, p.out, start, label);
      }
    } else need(p.cues === undefined && p.mute === undefined, "Only native sound uses piece cues or mute.");
    let cover;
    if (p.cover) {
      const c = p.cover;
      fields(c, "file ref in at for layout matte", "a cover");
      const corner = ["bottom-left", "bottom-right"].includes(c.layout);
      const half = ["split", "stack"].includes(c.layout);
      need((corner || half || c.layout === undefined) && (c.matte === undefined || (corner && ["blue", "green"].includes(c.matte)))
        && (!half || (c.at === 0 && Math.abs(c.for - (p.out - p.in)) < 0.000001)), "Check the cover layout, timing and matte.");
      const take = media.source(c);
      need(take.video && (take.still ? c.in === 0 : number(c.in, 0, Number(take.video.duration) - c.for + 0.000001)) &&
        number(c.at, 0, p.out - p.in - c.for + 0.000001) && number(c.for, 1 / fps, p.out - p.in + 0.000001),
        `Check the replacement length and placement in ${label}.`);
      const at = Math.round((start + c.at) * fps) - first;
      cover = { ...c, input: take, at, corner, frames: half ? frames : Math.round((start + c.at + c.for) * fps) - first - at };
    }
    return { ...p, input, start, first, frames, length, cover };
  });
  const frames = Math.round(elapsed * fps), seconds = frames / fps;
  need(number(round(elapsed), 1, 360) && number(seconds, 1, 360), "The film must be 1 to 360 seconds long.");
  let track;
  if (master) {
    track = media.source(plan.audio, true);
    need(track.audio, "The master has no audio.");
    const { in: from, out: to, cues } = plan.audio;
    const duration = Number(track.audio.duration);
    if (from !== undefined || to !== undefined) {
      need(mode === "song" && number(from, 0, duration) && number(to, from, duration) && to > from,
        "Set both song trim times inside the recording. Keep voiceover masters whole.");
      need(Math.abs(to - from - seconds) <= 0.5 / fps + 0.000001,
        "The pictures drift from the song trim. Fit the cut to the selected duration.");
      track.trim = { in: from, out: to };
      words(cues, from, to, 0, "the song master");
    } else words(cues, 0, Math.min(elapsed, duration) + 0.001, 0, "the master");
  }
  if (mode === "silent" || mode === "score") need(!plan.script && !plan.captions, "A silent cut takes overlays only. Remove the spoken script and captions.");
  else {
    const script = fs.readFileSync(local(plan.script, /\.txt$/i), "utf8");
    const spacing = text => text.trim().replace(/\s+/g, " ");
    // Each sung line needs its own timed range, even if the same words come back later.
    const lines = mode === "song" ? script.split(/\r\n?|\n/).map(spacing).filter(line => line && !section.test(line)) : [spacing(script)];
    const mismatch = "The cues drop, repeat, reorder or change approved words. Compare with the script.";
    let next = 0;
    for (const line of lines) {
      let phrase = "";
      while (next < cues.length && phrase.length < line.length) {
        phrase += (phrase ? " " : "") + spacing(cues[next++].text);
      }
      need(phrase === line, mismatch);
    }
    need(cues.length && next === cues.length, mismatch);
  }
  // A small end card must not shrink a filmed sequence. Fit both axes together,
  // padding unusually narrow images to the minimum size accepted at finish.
  const moving = pieces.filter(p => !p.input.still);
  const basis = moving.length ? moving : pieces;
  const smallest = key => Math.min(...basis.map(p => p.input.video[key]));
  const w = smallest("width"), h = smallest("height");
  const scale = Math.min(2160 / Math.max(w, h), Math.max(1, 240 / Math.min(w, h)));
  const side = key => plan[key] ?? Math.max(240, 2 * Math.round(smallest(key) * scale / 2));
  const width = side("width"), height = side("height");
  need([width, height].every(v => Number.isInteger(v) && number(v, 240, 2160) && v % 2 === 0),
    "Choose even canvas dimensions from 240 to 2160 pixels.");
  const layers = [], scores = plan.scores ?? [];
  need(Array.isArray(scores) && scores.length <= 32 && (!scores.length || plan.music === undefined),
    "Use up to 32 score cues instead of a single music bed.");
  need(mode !== "score" || scores.length, "A score-only cut needs a score cue.");
  need(Array.isArray(plan.effects ?? []) && (plan.effects?.length ?? 0) <= 32, "Use up to 32 short sound effects.");
  for (const layer of [...(plan.music === undefined ? scores : [plan.music]), ...(plan.effects ?? [])]) {
    const whole = layer === plan.music, score = scores.includes(layer), bed = whole || score;
    need(mode === "voiceover" || mode === "native" || mode === "score", "Keep song and silent cuts free of extra sound layers.");
    fields(layer, score ? "file ref in at for db fade" : whole ? "file in db" : "file in at for db", "a sound layer");
    const full = whole || (score && layer.at === undefined && layer.for === undefined);
    const from = layer.in ?? 0, at = full ? 0 : layer.at, length = full ? seconds : layer.for;
    const db = layer.db ?? (bed && mode !== "score" ? -18 : -10);
    need(number(at, 0, seconds) && number(length, 0.01, bed ? seconds : 30) && at + length <= seconds + 0.000001 &&
      number(db, -60, bed ? -8 : -3), "Check the sound layer position, length and level.");
    const fade = layer.fade ?? Math.min(length / 2, bed ? 0.2 : 0.005);
    need(number(fade, 0.001, length / 2), "Keep each fade within half its cue.");
    const input = media.source(layer, true, !score);
    need(input.audio && number(from, 0, Number(input.audio.duration) - length + 0.001), score ? "The score is too short. Set at and for inside the film and recording." : "A sound layer is too short.");
    layers.push({ bed, fade, index: input.index, in: from, at, for: length, db });
  }
  return { pieces, mode, cues, track, fps, frames, seconds, width, height, layers };
}

function lettering(plan, cut) {
  const { width, height, cues, pieces, fps } = cut;
  const events = [];
  function show(item, start, end, layer) {
    need(typeof item.text === "string" && item.text.trim() && !/[{}\\\p{Cc}]/u.test(item.text),
      "Use one plain line for each caption or overlay.");
    const x = item.x ?? 0.5, y = item.y ?? (layer ? 0.22 : 0.7);
    const size = item.size ?? Math.round(Math.min(width, height) * 0.085);
    need(number(x, 0, 1) && number(y, 0, 1) && number(size, 1, height), "Check text position and size.");
    need(textWidth(item.text) * size / 2 + 3 <= Math.min(x, 1 - x) * width &&
      size / 2 + 3 <= Math.min(y, 1 - y) * height, "Text leaves the frame. Split the line or move it inward.");
    // Use the same absolute frame numbers as the picture cuts. Each frame has its own ASS centisecond.
    const first = Math.max(0, Math.round(start * fps)), after = Math.min(cut.frames, Math.round(end * fps));
    need(end - start + 0.000001 >= 1 / fps && after > first, "Text needs at least one frame.");
    events.push(`Dialogue: ${layer},${assTime(first / 100)},${assTime(after / 100)},T,,0,0,0,,{\\pos(${Math.round(x * width)},${Math.round(y * height)})\\fs${size}}${item.text}`);
  }
  if (plan.captions) for (const c of cues) show(c, c.in, c.out, 0);
  need(Array.isArray(plan.overlays ?? []), "Use a list of overlays.");
  for (const t of plan.overlays ?? []) {
    fields(t, "on at for text x y size", "a text overlay");
    const p = pieces.find(part => part.id === t.on);
    need(p && number(t.at, 0, p.out - p.in - t.for + 0.000001) && number(t.for, 0, p.out - p.in + 0.000001),
      "Place the overlay inside its named piece.");
    show(t, p.start + t.at, p.start + Math.min(t.at + t.for, p.out - p.in), 1);
  }
  return `[Script Info]
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, BackColour, OutlineColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV
Style: T,Montserrat ExtraBold,40,&H00FFFFFF,&H00000000,&H00000000,0,1,${Math.max(1, width / 270)},0,5,0,0,0
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}\n`;
}

function checkMix(cut, work) {
  function level(file) {
    const pcm = fs.readFileSync(path.join(work, file));
    let power = 0, count = 0;
    for (const cue of cut.cues) {
      const start = samples(cue.in) * 2, end = samples(cue.out) * 2;
      for (let i = start; i < end && i * 4 < pcm.length; i++) power += pcm.readFloatLE(i * 4) ** 2;
      count += end - start;
    }
    return 10 * Math.log10(power / count);
  }
  const speech = level("speech.pcm"), bed = level("bed.pcm"), gap = speech - bed;
  need(Number.isFinite(speech), "No measurable speech in the spoken cues. Check the recording and timing.");
  const gains = cut.layers.filter(l => l.bed).map(l => (l.db + gap - 15).toFixed(1));
  need(gap >= 8, `Speech ${speech.toFixed(1)} dB, bed ${bed.toFixed(1)} dB. For 15 dB below speech set db ${gains.join(", ")}.`);
  console.log(Number.isFinite(gap) ? `Bed measures ${gap.toFixed(1)} dB below speech.` : "No audible bed during speech.");
}

function render(cut, args, work) {
  const { width, height, fps, pieces, mode, track } = cut;
  const graph = [], pictures = [], sounds = [], meters = [];
  function take(p, target, w = width, h = height) {
    const trim = p.input.still ? "trim=end_frame=1" : `trim=start=${p.in}:end=${round(p.out ?? p.in + p.for)}`;
    const timing = p.input.still ? "" : `fps=${fps},`;
    const key = p.matte ? `format=rgba,colorkey=${p.matte === "green" ? "0x00ff00" : "0x0000ff"}:0.22:0.10,` : "";
    const fit = p.corner ? "format=yuva420p" : `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`;
    graph.push(`[${p.input.index}:v:0]${trim},setpts=PTS-STARTPTS,${timing}${key}` +
      `scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,` +
      `${fit},setsar=1,tpad=stop_mode=clone:stop=${p.input.still ? p.frames : 2},settb=AVTB,` +
      `trim=end_frame=${p.frames},setpts=N/(${fps}*TB)${target}`);
  }
  for (const [i, p] of pieces.entries()) {
    const label = `[p${i}]`, c = p.cover;
    pictures.push(label);
    const split = c?.layout === "split", stack = c?.layout === "stack";
    const w = split ? 2 * Math.floor(width / 4) : width, h = stack ? 2 * Math.floor(height / 4) : height;
    need(w && h, "The canvas is too small to split.");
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
    if (mode !== "native") continue;
    const source = p.mute ? "anullsrc=r=48000:cl=stereo" :
      `[${p.input.index}:a:0]aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo`;
    const start = p.mute ? 0 : samples(p.in);
    graph.push(`${source},atrim=start_sample=${start}:end_sample=${start + p.length},asetpts=N/SR/TB[a${i}]`);
    sounds.push(`[a${i}]`);
  }
  // Sample the middle of each ASS centisecond, then restore the actual frame rate.
  graph.push(`${pictures.join("")}concat=n=${pieces.length}:v=1:a=0,settb=1/1000,setpts=N*10+5,` +
    `ass=text.ass:fontsdir=fonts,settb=AVTB,setpts=N/(${fps}*TB)[v]`);
  if (sounds.length) graph.push(`${sounds.join("")}concat=n=${sounds.length}:v=0:a=1[a]`);
  // Count decoded samples from the original recording. Reset the selected range to picture time zero.
  if (track?.trim) graph.push(`[${track.index}:a:0]aresample=48000,atrim=start_sample=${samples(track.trim.in)}:` +
    `end_sample=${samples(track.trim.out)},asetpts=N/SR/TB[a]`);
  if (mode === "score") graph.push(`anullsrc=r=48000:cl=stereo,atrim=end_sample=${samples(cut.seconds)}[a]`);
  let stream = track && !track.trim ? `${track.index}:a:0` : "[a]";
  if (cut.layers.length) {
    const channels = ["[main]"], beds = [], duck = mode !== "score" && cut.layers[0].bed;
    const source = track ? `[${stream}]` : stream;
    graph.push(`${source}aresample=48000,aformat=channel_layouts=stereo${duck ? ",asplit=3[main][key][speech]" : "[main]"}`);
    for (const [i, layer] of cut.layers.entries()) {
      const size = samples(layer.for), fade = Math.min(Math.floor(size / 2), samples(layer.fade));
      const tag = `[extra${i}]`;
      graph.push(`[${layer.index}:a:0]aresample=48000,aformat=channel_layouts=stereo,` +
        `atrim=start_sample=${samples(layer.in)}:end_sample=${samples(layer.in) + size},asetpts=N/SR/TB,` +
        `volume=${layer.db}dB,afade=t=in:ns=${fade},afade=t=out:ss=${size - fade}:ns=${fade},` +
        `adelay=${samples(layer.at)}S:all=1${tag}`);
      if (layer.bed && duck) beds.push(tag);
      else channels.push(tag);
    }
    if (duck) {
      if (beds.length > 1) graph.push(`${beds.join("")}amix=inputs=${beds.length}:normalize=0[beds]`);
      graph.push(`${beds.length > 1 ? "[beds]" : beds[0]}[key]sidechaincompress=threshold=0.02:ratio=4:attack=15:release=200,asplit[music][bed]`);
      for (const tag of ["speech", "bed"]) meters.push("-map", "[" + tag + "]", "-f", "f32le", tag + ".pcm");
      channels.push("[music]");
    }
    graph.push(`${channels.join("")}amix=inputs=${channels.length}:duration=first:normalize=0,alimiter=limit=0.95:level=0:latency=1[mix]`);
    stream = "[mix]";
  }
  fs.writeFileSync(path.join(work, "graph.txt"), graph.join(";\n"));
  const audio = mode === "silent" ? ["-an"] : ["-map", stream, "-c:a", "aac", "-b:a", "192k", "-ar", "48000"];
  run(["-v", "error", "-xerror", ...args, "-/filter_complex", "graph.txt", "-map", "[v]", ...audio,
    "-map_metadata", "-1", "-map_chapters", "-1", "-r", String(fps), "-c:v", "libx264", "-pix_fmt", "yuv420p",
    "-crf", "18", "-movflags", "+faststart", "film.mp4", ...meters], { cwd: work });
  if (meters.length) checkMix(cut, work);
  const film = path.join(work, "film.mp4"), got = probe(film);
  need(number(got.seconds, 1, 360) && number(Number(got.video?.duration), 1, 360),
    "The exported film must be 1 to 360 seconds long. Check the duration of both tracks.");
  need(Number(got.video?.nb_frames) === cut.frames && Math.abs(Number(got.video.duration) - cut.seconds) < 0.001,
    "The picture drifted. Check each take and frame rate.");
  need(mode === "silent" ? !got.audio : Math.abs(Number(got.audio?.duration) - cut.seconds) <= 1 / fps + 0.001,
    "Audio and picture drift by more than one frame. Check the recording and picture lengths.");
  need(stat(film).size <= 100_000_000, "The MP4 is over 100 MB. Choose a smaller canvas.");
  return film;
}

function main() {
  const plan = JSON.parse(fs.readFileSync(local(process.argv[2], /\.json$/i), "utf8"));
  const record = outputPath(plan.out);
  ff({ installedOnly: true });
  const media = inputs(), cut = timeline(plan, media), ass = lettering(plan, cut);
  const { pieces, mode, fps, seconds, width, height } = cut;
  // Save the edit, including every dependency, without the member's local paths.
  const data = JSON.stringify({
    refs: [...media.refs.keys()], seconds: round(seconds), width, height, fps, audio: mode, master: plan.audio.ref,
    masterTrim: cut.track?.trim,
    scores: plan.scores?.map(({ ref }, i) => {
      const { at, in: from, for: length, db, fade } = cut.layers[i];
      return { ref, at, in: from, for: length, db, fade };
    }),
    music: plan.music ? { in: cut.layers[0].in, db: cut.layers[0].db } : undefined,
    effects: plan.effects?.map(({ at, in: from = 0, for: length, db = -10 }) => ({ at, in: from, for: length, db })),
    captions: !!plan.captions, overlays: plan.overlays,
    pieces: pieces.map(p => ({
      id: p.id, ref: p.ref, in: p.in, out: p.out, mute: p.mute, start: round(p.first / fps), end: round((p.first + p.frames) / fps),
      cover: p.cover && { ref: p.cover.ref, layout: p.cover.layout, matte: p.cover.matte,
        in: p.cover.in, at: round(p.cover.at / fps), for: round(p.cover.frames / fps) },
    })),
  });
  need(data.length <= 40000, "The edit record is too long to save. Shorten labels or simplify the cut.");
  fs.mkdirSync("out", { recursive: true });
  const work = fs.mkdtempSync(path.resolve("out", ".work-"));
  try {
    workFolder(work);
    fs.writeFileSync(path.join(work, "text.ass"), ass);
    const film = render(cut, media.args, work);
    fs.copyFileSync(film, plan.out, fs.constants.COPYFILE_EXCL);
    const cues = plan.captions ? cut.cues.map(c => ({ in: round(c.in), out: round(c.out), text: c.text })) : undefined;
    fs.writeFileSync(record, swipeRecord(data, film, cues), { flag: "wx" });
    console.log(`${plan.out} and ${record} · ${width}x${height} · ${seconds.toFixed(3)} s · ${mode}`);
    for (const p of pieces) console.log(`Piece ${p.id} at ${(p.first / fps).toFixed(3)} s`);
    console.log("Review the actual export. Cue checks cannot verify what was said.");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
try {
  main();
} catch (error) {
  console.error(error instanceof Refusal ? error.message :
    "Could not finish the local cut. Check the manifest JSON, media, FFmpeg and output permissions.");
  process.exitCode = 1;
}

#!/usr/bin/env node
// node cut.mjs <plan.json> [--draft]     makes the film that the plan describes. The plan is explained in SKILL.md.
import path from "node:path";
import { lstatSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { assTime, levels, loudness, picture, probe, readEdit, readJson, run, same, textWidth, voiced, workFolder } from "./ff.mjs";

const file = path.resolve(process.argv[2] ?? "plan.json"), draft = process.argv.includes("--draft");
const plan = readJson(file), dir = path.dirname(file), at = p => path.resolve(dir, p);
const stop = why => { console.error(why); process.exit(1); };
// Every number of the plan goes into a filter of FFmpeg, so each one must be a number.
const NUMBERS = "fps speed lufs in sound hold capY zoom at gain soft to size y x for pad db offset from times whoosh pop".split(" ");
(function numbers(v, where, key, must) {
  if (v && typeof v === "object") for (const [k, q] of Object.entries(v)) {
    const own = Array.isArray(v) ? key : k, list = Array.isArray(v) && ["box", "transition", "punch"].includes(key) && (key === "box" || k === "1");
    numbers(q, [...where, k], own, must || NUMBERS.includes(own) || list || (own === "out" && where.length > 0));
  }
  else if (must && !Number.isFinite(v) && !(typeof v === "boolean" && ["sound", "whoosh", "pop"].includes(key))) stop(`${where.join(".")} must be a number.`);
})(plan, []);
const FPS = plan.fps ?? 24, W = 1080, H = 1920, out = at(plan.out ?? "out/film.mp4"), tmp = path.join(dir, ".cut");
if (!(FPS > 0)) stop("fps must be a number over 0.");
const edit = readEdit(at(plan.edit ?? "edit.json"));
// The film goes into out/ of this folder and nowhere else, also when a part of its path is a link. Mac and Windows take capitals
// and small letters for the same name.
const NOT_OUT = "“out” must be an .mp4 in the folder out/ here, such as out/film-1.mp4.";
const within = (from, to) => path.relative(from, to).split(path.sep).join("/").toLowerCase();
const real = f => { if (!lstatSync(f, { throwIfNoEntry: false })) return path.join(real(path.dirname(f)), path.basename(f)); try { return realpathSync(f); } catch { return stop(NOT_OUT); } };
if (![within(edit.dir, out), within(real(edit.dir), real(out))].every(f => /^out\/.*\.mp4$/.test(f))) stop(NOT_OUT);
const clipFile = id => (Object.hasOwn(edit.clips, id) ? edit.clips[id].file : stop(`There is no clip “${id}”. The clips are ${Object.keys(edit.clips).join(", ")}.`));
const seen = {}, clipOf = id => (seen[id] ??= (p => ({ ...p, db: p.sound ? levels(clipFile(id)) : [] }))(probe(clipFile(id))));
workFolder(tmp); mkdirSync(path.dirname(out), { recursive: true });
const notes = [], r = n => +n.toFixed(4);
const KNOWN = "id clip in out sound hold say captions capY pill times zoom at punch pause transition whoosh over speed gain".split(" ");

// 1. The timeline, in whole frames.
let frame = 0;
const pieces = plan.pieces.map((p, i) => {
  for (const k of Object.keys(p)) if (!KNOWN.includes(k)) notes.push(`${p.id ?? i + 1}: there is no field “${k}”. Nothing was done with it.`);
  if (p.hold && !p.out) notes.push(`${p.id}: hold without “out”: the clip plays on instead of standing still.`);
  const speed = p.speed ?? plan.speed ?? 1, free = Array.isArray(p.sound?.[0]);
  const clip = clipOf(p.clip), name = p.id ?? i + 1;
  if (!(speed > 0)) stop(`${name}: speed must be a number over 0.`);
  if (p.out > clip.seconds + 0.05) notes.push(`${name}: “out” is ${p.out} s, and ${p.clip} ends at ${clip.seconds.toFixed(2)} s, so its last picture stands still.`);
  const ranges = p.sound === false ? [] : free ? p.sound : [p.sound ?? [p.in, p.out]];
  const heard = ranges.reduce((s, [a, b]) => s + (b - a) / speed, 0);
  const seconds = (free ? heard : (p.out - p.in) / speed) + (p.hold ?? 0);
  const frames = Math.round(seconds * FPS), start = frame / FPS;
  if (!Number.isFinite(p.in) || !(frames >= 1) || ranges.some(([a, b]) => !(b > a))) stop(`${name}: “in” and a later “out” are needed, and each range of “sound” goes from an earlier to a later second.`);
  frame += frames;
  let t = 0;
  const sounds = ranges.map(([a, b]) => { const from = start + (free ? t : (a - p.in) / speed); t += (b - a) / speed; return { a, b, from: r(from), to: r(from + (b - a) / speed) }; });
  if (!clip.sound && sounds.length) notes.push(`${name}: ${p.clip} has no sound, so nothing is heard there.`);
  return { ...p, id: p.id ?? `${i + 1}`, speed, frames, start: r(start), end: r(frame / FPS), sounds: clip.sound ? sounds : [] };
});
const total = frame / FPS;
for (const p of pieces) for (const s of p.sounds) if (s.to > total + 0.03) notes.push(`${p.id}: the sound runs ${(s.to - total).toFixed(2)} s past the end of the film, and that part is lost. Give the last piece a later “out” or a “hold”.`);
pieces.forEach((p, i) => pieces.slice(i + 1).forEach(q => {
  if (p.clip === q.clip) for (const x of p.sounds) for (const y of q.sounds) if (Math.min(x.b, y.b) - Math.max(x.a, y.a) > 0.06) notes.push(`${p.id} and ${q.id} both play ${Math.max(x.a, y.a)}-${Math.min(x.b, y.b)} s of ${p.clip}: words are heard twice.`);
}));

// A few pictures of the clip's next shot at the edge of a piece flash on the screen.
const cutsOf = {}, firstOf = p => { const f = clipOf(p.clip).fps; return Math.ceil(p.in * f - 0.01) / f; };
for (const p of pieces) {
  // The first and the last picture that really show: whole pictures of the clip, so a piece may end exactly on a cut.
  const half = 0.5 / clipOf(p.clip).fps, first = firstOf(p), last = p.hold && p.out ? p.out - 2 * half : Math.min(clipOf(p.clip).seconds, first + (p.frames - 1) / FPS * p.speed);
  for (const c of (cutsOf[p.clip] ??= picture(clipFile(p.clip)).cuts)) {
    if (first < c - half && first > c - 0.2) notes.push(`${p.id}: starts with a flash of the shot before (${p.clip} cuts at ${c} s).`);
    if (last > c - half && last < c + 0.2) notes.push(`${p.id}: ends with a flash of the next shot (${p.clip} cuts at ${c} s, its last picture is ${last.toFixed(2)} s).`);
  }
}

// A transition into a piece lies around the cut: `a` frames before it, `b` after. The cut, the voice and the words stay where
// they are. Kinds that show both shots at once run each clip on past its own edge, so the clip needs spare picture there.
const KINDS = { "whip-left": 0.25, "whip-right": 0.25, "slide-up": 0.3, zoom: 0.33, flash: 0.21, dissolve: 0.25 };
const both = kind => !["zoom", "flash"].includes(kind);
const spare = (p, side) => Math.min(...[{ clip: p.clip, from: p.in, out: p.out }, ...(p.over ?? []).map(o => ({ clip: o.clip ?? p.clip, from: o.in, out: o.out, still: !!o.out }))].map(({ clip, from, out: to, still }) => {
  const cuts = (cutsOf[clip] ??= picture(clipFile(clip)).cuts), last = from + (firstOf(p) - p.in) + p.frames / FPS * p.speed;
  if (side === "before") return from - Math.max(0, ...cuts.filter(c => c <= from + 0.02));
  return still || (p.hold && to) ? 9 : Math.min(clipOf(clip).seconds, ...cuts.filter(c => c > last - 0.02)) - last;
})) / p.speed * FPS + 0.01;
pieces.forEach((p, i) => {
  if (!p.transition) return;
  const [kind, seconds] = [p.transition].flat(), old = pieces[i - 1], n = Math.max(3, Math.round((seconds ?? KINDS[kind]) * FPS));
  if (!KINDS[kind]) throw new Error(`${p.id}: no transition “${kind}”. There are: ${Object.keys(KINDS).join(", ")}`);
  if (!old) return notes.push(`${p.id}: the first piece has nothing to change from. No transition.`);
  let a = kind === "flash" ? Math.floor(n / 3) : Math.floor(n / 2);
  if (both(kind)) {
    const before = Math.floor(spare(p, "before")), after = Math.floor(spare(old, "after"));
    a = Math.min(Math.max(a, n - after), before);
    if (a < 1 || n - a > after) return notes.push(`${p.id}: hard cut, no ${kind}. It needs ${n} spare pictures; ${old.clip} has ${Math.max(0, after)} after ${old.id}, ${p.clip} has ${Math.max(0, before)} before ${p.id}. “zoom” and “flash” need none.`);
  }
  if (a > old.frames / 2 || n - a > p.frames / 2 || a + (old.join?.b ?? 0) >= old.frames) return notes.push(`${p.id}: hard cut, no ${kind}. The piece or the one before it is too short.`);
  if (old.clip === p.clip && Math.abs(p.in - (old.out ?? -9)) < 0.05) notes.push(`${p.id}: a transition in the middle of one take. Use a hard cut or a punch.`);
  if (kind === "dissolve" && old.clip === p.clip) notes.push(`${p.id}: a dissolve between two moments of ${p.clip} shows a face or thing twice. Look at it, or use a hard cut.`);
  p.join = { kind, a, b: n - a };
});
const joins = pieces.filter(p => p.join);
if (joins.length > Math.max(2, Math.ceil(total / 6))) notes.push(`${joins.length} transitions in ${total.toFixed(0)} s are too many. 2 to 4 in 25 s.`);
if (joins.length > 2 && new Set(joins.map(p => p.join.kind.split("-")[0])).size === 1) notes.push("All transitions are the same kind.");

// 2. The sound: every range on its place, each clip's voice brought to one level, short fades against clicks.
const inputs = [], input = f => { inputs.push("-i", f); return inputs.length / 2 - 1; };
const audio = [], mix = [], gains = {};
for (const p of pieces) for (const s of p.sounds) {
  const c = clipOf(p.clip), part = c.db.slice(Math.floor(s.a * 100), Math.ceil(s.b * 100)), loud = [...part].sort((x, y) => y - x);
  const top = loud.slice(0, Math.ceil(loud.length * 0.4)), level = 10 * Math.log10(top.reduce((q, v) => q + 10 ** (v / 10), 0) / top.length);
  const gain = p.gain !== undefined ? p.gain : Math.max(-12, Math.min(14, -20 - level));
  gains[p.clip] ??= gain;
  const loudAt = voiced(c.db, { gap: 0.09 });
  s.head = Math.max(0, (loudAt.find(([, y]) => y > s.a)?.[0] ?? s.b) - s.a) / p.speed;
  s.tail = Math.max(0, s.b - Math.min(s.b, loudAt.findLast(([x]) => x < s.b)?.[1] ?? s.a)) / p.speed;
  // A cut inside a word: is there sound on both sides of the edge, without a pause? A cut that plays on in the film without a gap is fine.
  if (p.say || edit.clips[p.clip].words?.length) {
    const talk = loudAt, close = (x, y) => Math.abs(x - y) < 0.03;
    for (const [edge, name] of [[s.a, "starts"], [s.b, "ends"]]) {
      const joined = pieces.some(q => q.clip === p.clip && q.sounds.some(z => z !== s && (name === "ends" ? close(z.a, edge) && close(z.from, s.to) : close(z.b, edge) && close(z.to, s.from))));
      const v = talk.find(([x, y]) => edge > x + 0.03 && edge < y - 0.03);
      if (v && !joined) notes.push(`${p.id}: the sound ${name} at ${edge} s of ${p.clip}, inside the sound of ${v[0]}-${v[1]} s. Is a word cut off?`);
    }
  }
  if (s.from < -0.001) notes.push(`${p.id}: the sound starts before the film.`);
  const n = input(clipFile(p.clip)), len = (s.b - s.a) / p.speed;
  audio.push(`[${n}:a]aresample=48000,aformat=channel_layouts=mono,atrim=${s.a}:${s.b},asetpts=PTS-STARTPTS${p.speed !== 1 ? `,atempo=${p.speed}` : ""},volume=${gain.toFixed(2)}dB,afade=t=in:d=0.015,afade=t=out:st=${r(Math.max(0, len - 0.03))}:d=0.03,adelay=${Math.max(0, Math.round(s.from * 1000))}[a${mix.length}]`);
  mix.push(`[a${mix.length}]`);
}
pieces.forEach((p, i) => {
  const q = pieces.slice(i + 1).find(x => x.sounds.length), a = p.sounds.at(-1), b = q?.sounds[0];
  if (a && b && /[.?!]["”]?$/.test(p.say ?? "") && q.say && !(p.clip === q.clip && Math.abs(a.b - b.a) < 0.02) && b.from + b.head - a.to + a.tail < 0.12) notes.push(`${q.id}: starts ${Math.max(0, b.from + b.head - a.to + a.tail).toFixed(2)} s after the end of the sentence in ${p.id}. Give it 0.2 to 0.3 s.`);
});
// Where no sound of a clip plays, 0.4 s of quiet room plays on, forward and back. Else the film drops dead. It comes from
// that clip or another one, and never from a place with a voice or a word in it: then there is none.
// The saved end of a word often holds the silence after it, so its start counts, and the loudness.
const rooms = {}, roomOf = id => {
  if (id in rooms) return rooms[id];
  const { db } = clipOf(id), floor = Math.max(-50, ([...db].sort((a, b) => b - a)[Math.floor(db.length * 0.1)] ?? 0) - 22), said = edit.clips[id].words ?? [];
  let best = null, low = floor;
  for (let i = 0; i + 40 <= db.length; i += 5) {
    const part = db.slice(i, i + 40), top = Math.max(...part);
    if (top < low && Math.min(...part) > -80 && !said.some(w => w.s < i / 100 + 0.45 && w.s > i / 100 - 0.3)) { low = top; best = i / 100; }
  }
  return (rooms[id] = best);
};
const filled = pieces.flatMap(p => p.sounds.map(s => [s.from, s.to])).sort((x, y) => x[0] - y[0]);
let until = 0;
for (const [a, b] of [...filled, [total, total]]) {
  if (a - until > 0.04) {
    const p = pieces.findLast(q => q.start <= until + 0.02) ?? pieces[0], long = a - until + 0.06;
    const id = [p.clip, ...pieces.map(q => q.clip)].find(q => roomOf(q) !== null);
    if (id) {
      const best = roomOf(id), n = input(clipFile(id)), k = mix.length;
      audio.push(`[${n}:a]aresample=48000,aformat=channel_layouts=mono,atrim=${best}:${r(best + 0.4)},asetpts=PTS-STARTPTS,asplit[q${k}][w${k}]`, `[w${k}]areverse[z${k}]`,
        `[q${k}][z${k}]concat=n=2:v=0:a=1,aloop=loop=-1:size=${Math.round(0.8 * 48000) - 8},atrim=0:${r(long)},asetpts=PTS-STARTPTS,volume=${(gains[id] ?? 0).toFixed(2)}dB,afade=t=in:d=0.03,afade=t=out:st=${r(long - 0.03)}:d=0.03,adelay=${Math.max(0, Math.round((until - 0.03) * 1000))}[a${k}]`);
      mix.push(`[a${k}]`);
    } else notes.push(`${p.id}: No clip has 0.4 s of quiet for the gap at ${until.toFixed(2)} s, so nothing plays there. Let a sound run on over it.`);
  }
  until = Math.max(until, b);
}
const ours = f => (edit.theirAd?.file && at(f) === path.resolve(edit.dir, edit.theirAd.file) ? stop("Their ad is never part of the film.") : at(f));
const whooshes = joins.filter(p => p.whoosh !== false && !["flash", "dissolve"].includes(p.join.kind)).map(p => ({ on: p.id, offset: r((p.join.b - p.join.a) / 2 / FPS + 0.04), db: typeof p.whoosh === "number" ? p.whoosh : -14 }));
for (const e of [...whooshes, ...(plan.effects ?? [])]) {
  const p = pieces.find(q => q.id === e.on), when = (p?.start ?? 0) + (e.offset ?? 0);
  if (e.file) { const n = input(ours(e.file)); audio.push(`[${n}:a]aresample=48000,aformat=channel_layouts=mono,volume=${e.db ?? -8}dB,adelay=${Math.max(0, Math.round(when * 1000))}[a${mix.length}]`); }
  else audio.push(`anoisesrc=d=0.34:c=pink:r=48000:a=1,bandpass=f=900:width_type=h:w=1100,afade=t=in:d=0.16:curve=qua,afade=t=out:st=0.16:d=0.18:curve=qua,volume=${(e.db ?? -10) + 10}dB,adelay=${Math.max(0, Math.round((when - 0.16) * 1000))}[a${mix.length}]`);
  mix.push(`[a${mix.length}]`);
}
if (!mix.length) { audio.push("anullsrc=r=48000:cl=mono[a0]"); mix.push("[a0]"); }
audio.push(`${mix.join("")}amix=inputs=${mix.length}:normalize=0:duration=longest,highpass=f=75,acompressor=threshold=-18dB:ratio=2.5:attack=8:release=120,apad=whole_dur=${total},atrim=0:${total}[voice]`);
if (plan.music) {
  const n = input(ours(plan.music.file)), from = plan.music.from ?? 0;
  audio.push(`[voice]asplit[v1][v2]`, `[${n}:a]aresample=48000,aformat=channel_layouts=mono,atrim=${from}:${from + total},asetpts=PTS-STARTPTS,volume=${plan.music.db ?? -14}dB,afade=t=in:d=0.05,afade=t=out:st=${r(total - 0.5)}:d=0.5[m]`,
    `[m][v2]sidechaincompress=threshold=0.03:ratio=3:attack=15:release=250[duck]`, `[v1][duck]amix=inputs=2:normalize=0[mixed]`);
}
const wav = path.join(tmp, "mix.wav");
audio.push(`${plan.music ? "[mixed]" : "[voice]"}pan=stereo|c0=c0|c1=c0[both]`);
// Windows takes about 32,000 signs on a command line, so both graphs are files.
writeFileSync(path.join(tmp, "sound.txt"), audio.join(";\n"));
run(["-v", "error", ...inputs, "-/filter_complex", "sound.txt", "-map", "[both]", "-ar", "48000", wav], { cwd: tmp });
const loud = loudness(wav).lufs, lift = loud < -50 ? 0 : Math.max(-18, Math.min(18, (plan.lufs ?? -14.5) - loud));

// 3. Words: the script's spelling on the times that were heard. Times of a clip become times of the film.
const near = (a, b) => (a === b ? 0 : a.length > 2 && b.length > 2 && (a.startsWith(b.slice(0, 3)) || b.startsWith(a.slice(0, 3))) ? 0.4 : 1);
/** The words of its clip that a piece plays, each with its range. */
const heardIn = p => (edit.clips[p.clip].words ?? []).flatMap(h => { const s = p.sounds.find(q => h.s >= q.a - 0.12 && h.s < q.b); return s ? [{ h, s, at: s.from + (h.s - s.a) / p.speed }] : []; }).sort((x, y) => x.at - y.at);
function timed(p) {
  const groups = p.say.split("|").map(g => g.trim()).filter(Boolean).map(g => g.split(/\s+/)), said = groups.flatMap((g, gi) => g.map(w => ({ w, gi })));
  // No words from Exodus: they are spread over the sound.
  const heard = heardIn(p).map(({ h, s }) => ({ w: same(h.w), raw: h.w, s: Math.max(s.from, s.from + (h.s - s.a) / p.speed), e: s.from + (Math.min(h.e, s.b) - s.a) / p.speed }));
  // Cheapest pairing of both word lists, so that "27" and "$27" or a missed word cannot move the rest.
  const n = said.length, m = heard.length, cost = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) cost[i][j] = Math.min(cost[i - 1][j - 1] + near(same(said[i - 1].w), heard[j - 1].w) * 1.5, cost[i - 1][j] + 1, cost[i][j - 1] + 1);
  const other = [];
  for (let i = n, j = m; i > 0 && j > 0;) {
    if (cost[i][j] === cost[i - 1][j - 1] + near(same(said[i - 1].w), heard[j - 1].w) * 1.5) { said[i - 1].s = heard[j - 1].s; if (same(said[i - 1].w) !== heard[j - 1].w) other.unshift(`“${said[i - 1].w}” stands where “${heard[j - 1].raw}” is heard`); i--; j--; }
    else if (cost[i][j] === cost[i - 1][j] + 1) i--; else j--;
  }
  if (other.length) notes.push(`${p.id}: ${other.join(", ")}. Is that the same, or is the caption wrong?`);
  // A time you set by hand, in seconds of the clip: {"times": {"250": 0.34, "the#2": 1.1}}. Points and commas do not matter.
  const byHand = Object.fromEntries(Object.entries(p.times ?? {}).map(([k, t]) => { const [w, n] = k.split("#"); return [`${same(w)}#${n ?? 1}`, t]; })), count = {};
  for (const w of said) { const k = same(w.w), t = byHand[`${k}#${(count[k] = (count[k] ?? 0) + 1)}`], s = t !== undefined && p.sounds.find(q => t >= q.a && t < q.b); if (s) w.s = s.from + (t - s.a) / p.speed; }
  const missed = said.filter(w => w.s === undefined).map(w => w.w);
  if (missed.length) {
    const away = [...new Set(missed)].flatMap(m => { const h = (edit.clips[p.clip].words ?? []).filter(q => same(q.w) === same(m) && !p.sounds.some(z => q.s >= z.a - 0.12 && q.s < z.b)); return h.length ? [`“${m}” is heard at ${h.map(q => q.s.toFixed(2)).join(", ")} s, outside this piece`] : []; });
    notes.push(`${p.id}: no time for “${missed.join(" ")}”, so it is a guess. ${away.length ? `${away.join("; ")}: say it in the piece that plays it.` : `Not heard in ${p.clip}: use --level and “times”.`}`);
  }
  const first = p.sounds[0]?.from ?? p.start, last = p.sounds.length ? Math.max(...p.sounds.map(s => s.to)) : p.end;
  said.forEach((w, i) => {
    if (w.s !== undefined) return;
    const k = said.slice(i).findIndex(q => q.s !== undefined), next = k < 0 ? last : said[i + k].s, gap = k < 0 ? said.length - i : k, prev = said[i - 1]?.s ?? first;
    w.s = i ? prev + (next - prev) / (gap + 1) : prev; w.guess = true;
  });
  said.forEach((w, i) => { w.e = said[i + 1]?.s ?? last; });
  return said;
}
const C = { size: 120, y: 0.7, font: "Montserrat ExtraBold", color: "#FFFFFF", hot: "#3DF0C2", outline: "#000000", caps: true, ...plan.caption };
const TALL = 0.3; // half the height of a capital, as a share of the ASS size
const bgr = (hex, a = "00") => /^#[0-9a-f]{6}$/i.test(hex) ? `&H${a}${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&` : stop(`“${hex}” is no colour. Write it as #FFFFFF.`);
const fontOf = name => (/^[\w -]+$/.test(name) ? name : stop(`“${name}” is no name of a font.`));
const clean = t => t.replace(/[{}\\\r\n]/g, ""), events = [], shown = [];
const say = (s, e, layer, style, text) => e - s > 0.01 && events.push(`Dialogue: ${layer},${assTime(s)},${assTime(e)},${style},,0,0,0,,${text}`);
const words = pieces.map(p => (p.say ? timed(p) : []));
pieces.forEach((p, pi) => {
  if (!p.say || p.captions === false) return;
  const list = words[pi], late = list.filter(w => w.s >= p.end - 0.02);
  if (late.length) notes.push(`${p.id}: “${late.map(w => w.w).join(" ")}” is said after its picture ends, so it has no caption. Say it in the piece that shows it, or give this one a later “out”.`);
  const next = words.slice(pi + 1).find(w => w.length)?.[0].s ?? total;
  for (let g = 0; g <= list.at(-1)?.gi; g++) {
    const part = list.filter(w => w.gi === g), after = list.find(w => w.gi === g + 1)?.s ?? next, end = Math.min(after, part.at(-1).e + 0.35, p.end - 0.02);
    const text = part.map(w => clean(C.caps ? w.w.toUpperCase() : w.w)).join(" "), y = p.capY ?? C.y;
    // One line of 890 px at most; longer lines get smaller, so nothing leaves the safe box.
    const size = Math.min(C.size, Math.floor(890 / textWidth(text, C.font)));
    if (size < 84) notes.push(`${p.id}: the caption “${text}” is long. Put a | in it.`);
    shown.push({ text, from: r(part[0].s), to: r(end), y, box: [0.5 - textWidth(text, C.font) * size / 2 / W, y - TALL * size / H, 0.5 + textWidth(text, C.font) * size / 2 / W, y + TALL * size / H].map(r) });
    if (p.pill) say(part[0].s, end, 1, "Pill", `{\\an5\\pos(${W / 2},${Math.round(y * H)})\\fs${size}\\1a&HFF&}${text}`);
    part.forEach((w, i) => {
      const from = i ? w.s : part[0].s, to = i + 1 < part.length ? part[i + 1].s : end;
      const line = (hot, rest) => part.map((q, k) => `{${k === i ? hot : rest}}${clean(C.caps ? q.w.toUpperCase() : q.w)}`).join(" ");
      const place = `{\\an5\\pos(${W / 2},${Math.round(y * H)})\\fs${size}${i ? "" : "\\blur8\\t(0,90,\\blur0.6)"}}`, white = `\\1c${bgr(C.color)}`, hot = `\\1c${bgr(C.hot)}`;
      if (!C.pop) return say(from, to, 2, "Cap", place + line(hot, white));
      // The spoken word stands on its own layer and jumps up in height only, so the line does not move.
      say(from, to, 2, "Cap", place + line("\\alpha&HFF&", `\\alpha&H00&${white}`));
      say(from, to, 3, "Cap", place + line(`\\alpha&H00&${hot}\\fscy100\\t(0,45,\\fscy${C.pop === true ? 120 : C.pop})\\t(45,150,\\fscy100)`, "\\alpha&HFF&\\fscy100"));
    });
  }
});
// Text of the plan. `at`: seconds after piece `on` starts, or `word`: when that word of the piece is said.
for (const t of plan.texts ?? []) {
  const pi = pieces.findIndex(p => p.id === t.on), p = pieces[pi];
  if (/[\r\n]|\\n/i.test(t.text)) stop(`One text is one line. Make two of “${t.text}”.`);
  if (!p) throw new Error(`The text “${t.text}” names no piece ${t.on}`);
  const from = t.word ? words[pi].find(w => same(w.w) === same(t.word))?.s : p.start + (t.at ?? 0), to = t.for ? from + t.for - 0.02 : p.end - 0.02;
  if (!Number.isFinite(from)) throw new Error(`The word “${t.word}” is not in piece ${t.on}`);
  const pad = t.box ? t.pad ?? 20 : 0, size = t.size ?? 70, wide = textWidth(t.text.trimEnd(), t.font ?? C.font) * size, left = (t.x ?? 0.5) * W - (t.align === "left" ? 0 : wide / 2);
  const x = Math.round((t.x ?? 0.5) * W), y = Math.round(t.y * H), box = t.box ? `\\3c${bgr(t.box)}` : "\\bord0";
  say(from, to, 1, t.box ? "Box" : "Plain", `{\\an${t.align === "left" ? 4 : 5}\\pos(${x},${y})\\fn${fontOf(t.font ?? C.font)}\\fs${size}\\1c${bgr(t.color ?? "#111111")}${box}${pad ? `\\bord${pad}` : ""}\\fscx82\\fscy82\\t(0,110,\\fscx100\\fscy100)\\fad(60,0)}${clean(t.text)}`);
  shown.push({ text: t.text, from: r(from), to: r(to), y: t.y, box: [(left - pad) / W, t.y - (TALL * size + pad) / H, (left + wide + pad) / W, t.y + (TALL * size + pad) / H].map(r) });
}
writeFileSync(path.join(tmp, "text.ass"), `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 2\nScaledBorderAndShadow: yes\nYCbCr Matrix: TV.709\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n` +
  [["Cap", 1, 6, 2, "00"], ["Pill", 3, 14, 0, "50"], ["Box", 3, 14, 0, "00"], ["Plain", 1, 0, 0, "00"]].map(([n, b, o, s, a]) => `Style: ${n},${fontOf(C.font)},${C.size},${bgr(C.color)},${bgr(C.color)},${bgr(n === "Pill" ? "#1A1A1A" : C.outline, a)},&H70000000&,0,0,0,0,100,100,0,0,${b},${o},${s},5,0,0,0,1`).join("\n") +
  `\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${events.join("\n")}\n`);

// 4. The picture.
const parts = [], vin = [], vnum = f => { vin.push("-i", f); return vin.length / 2 - 1; }, video = [];
const fill = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1`;
const take = (id, from, frames, speed, freezeAt) => `[${vnum(clipFile(id))}:v]trim=start=${from}${freezeAt ? `:end=${freezeAt}` : ""},setpts=(PTS-STARTPTS)/${speed},fps=${FPS},${fill},tpad=stop_mode=clone:stop=-1,trim=end_frame=${frames},setpts=N/${FPS}/TB`;
pieces.forEach((p, i) => {
  const c = clipOf(p.clip), lastSecond = p.in + p.frames / FPS * p.speed, next = pieces[i + 1]?.join;
  if (!p.hold && !p.out && lastSecond > c.seconds) notes.push(`${p.id}: the clip is too short, so its last frame stands still.`);
  // `pre` and `post`: pictures outside the piece that only a transition shows.
  const pre = p.join && both(p.join.kind) ? p.join.a : 0, post = next && both(next.kind) ? next.b : 0, frames = pre + p.frames + post, early = pre / FPS * p.speed;
  const [z0, z1] = Array.isArray(p.zoom) ? p.zoom : [p.zoom ?? 1, p.zoom ?? 1], [cx, cy] = p.at ?? [0.5, 0.45];
  // A punch: on that word the picture jumps closer within 4 frames and stays there.
  const [hit, big] = [p.punch ?? []].flat(), hitAt = hit && words[i].find(w => same(w.w) === same(hit))?.s;
  if (hit && hitAt === undefined) throw new Error(`The punch word “${hit}” is not in piece ${p.id}`);
  const u = hit && `clip((on-${pre + Math.round((hitAt - p.start) * FPS) - 1})/4,0,1)`, jump = hit ? `*(1+${r((big ?? 1.12) - 1)}*${u}*(2-${u}))` : "";
  let f = take(p.clip, r(p.in - early), frames, p.speed, p.out && p.hold ? p.out : null);
  const move = z0 === z1 && !hit ? (z0 === 1 ? "" : `,crop=${Math.round(W / z0 / 2) * 2}:${Math.round(H / z0 / 2) * 2}:(iw-ow)*${cx}:(ih-oh)*${cy},scale=${W}:${H}:flags=lanczos`)
    : `,scale=${W * 2}:${H * 2},zoompan=z='(${z0}+${r(z1 - z0)}*clip((on-${pre})/${p.frames},0,1))${jump}':x='(iw-iw/zoom)*${cx}':y='(ih-ih/zoom)*${cy}':d=1:s=${W}x${H}:fps=${FPS}`;
  parts.push({ pre, frames });
  if (!p.over?.length) { video.push(`${f}${move},setsar=1,format=yuv420p[p${i}]`); return; }
  video.push(`${f}[b${i}_0]`);
  p.over.forEach((o, k) => {
    // A box of a clip laid on top, with soft edges: [x, y, wide, high] as shares of the frame, placed at `to` [x, y, scale].
    const [bx, by, bw, bh] = o.box, w = Math.round(bw * W / 2) * 2, h = Math.round(bh * H / 2) * 2, s = o.to?.[2] ?? 1, w2 = Math.round(w * s / 2) * 2, h2 = Math.round(h * s / 2) * 2;
    const soft = o.soft ?? 24, x = Math.round((o.to?.[0] ?? bx) * W), y = Math.round((o.to?.[1] ?? by) * H);
    // An edge that lies on the frame's own edge stays hard.
    const L = x <= 2 ? 0 : soft, T = y <= 2 ? 0 : soft, R = x + w2 >= W - 2 ? 0 : soft, B = y + h2 >= H - 2 ? 0 : soft, q = Math.max(0.1, soft / 2.5);
    video.push(`${take(o.clip ?? p.clip, r(o.in - early), frames, p.speed, o.out)},crop=${w}:${h}:${Math.round(bx * W)}:${Math.round(by * H)},scale=${w2}:${h2}:flags=lanczos,format=yuva420p[o${i}_${k}]`,
      `color=black:s=${w2 + 4 * soft}x${h2 + 4 * soft}:r=${FPS}:d=${r(frames / FPS)},format=gray,drawbox=x=${2 * soft + (L || -2 * soft)}:y=${2 * soft + (T || -2 * soft)}:w=${w2 - (L || -2 * soft) - (R || -2 * soft)}:h=${h2 - (T || -2 * soft) - (B || -2 * soft)}:color=white:t=fill,lut=y='if(gt(val,128),255,0)',gblur=sigma=${q},crop=${w2}:${h2}:${2 * soft}:${2 * soft}[m${i}_${k}]`,
      `[o${i}_${k}][m${i}_${k}]alphamerge[om${i}_${k}]`, `[b${i}_${k}][om${i}_${k}]overlay=${x}:${y}:shortest=0:eof_action=repeat[b${i}_${k + 1}]`);
  });
  video.push(`[b${i}_${p.over.length}]trim=end_frame=${frames}${move},setsar=1,format=yuv420p[p${i}]`);
});
// Each piece is taken apart into head, body and tail; a transition is made of the old tail and the new head.
const order = [], cutOut = (i, name, from, to) => `[${name}${i}_]trim=start_frame=${from}:end_frame=${to},setpts=N/${FPS}/TB`;
const each = (n, value, filter) => Array.from({ length: n }, (_, k) => [k, Math.round(value(k))]).filter(([, v]) => v > 0).map(([k, v]) => `,${filter(v)}:enable='eq(n,${k})'`).join("");
pieces.forEach((p, i) => {
  const { pre, frames } = parts[i], into = p.join, away = pieces[i + 1]?.join, names = [into && "h", "m", away && "t"].filter(Boolean);
  video.push(`[p${i}]${names.length > 1 ? `split=${names.length}` : "null"}${names.map(n => `[${n}${i}_]`).join("")}`);
  if (into) {
    const { kind, a, b } = into, n = a + b, old = parts[i - 1], tail = cutOut(i - 1, "t", old.pre + pieces[i - 1].frames - a, old.frames), head = cutOut(i, "h", 0, pre + b);
    const soft = k => { const v = (k + 1) / (n + 1); return v * v * (3 - 2 * v); }, S = `((n+1)/${n + 1})*((n+1)/${n + 1})*(3-2*(n+1)/${n + 1})`, speed = k => soft(k + 0.5) - soft(k - 0.5);
    const closer = z => `,zoompan=z='1+0.6*pow(${z},2)':x='(iw-iw/zoom)*0.5':y='(ih-ih/zoom)*0.45':d=1:s=${W}x${H}:fps=${FPS}`;
    if (kind === "zoom") video.push(`${tail}${closer(`(on+1)/${a}`)}${each(a, k => 14 * ((k + 1) / a) ** 2, v => `gblur=sigma=${v}`)},setsar=1,format=yuv420p[x${i}a]`, `${head}${closer(`(${b}-on)/${b}`)}${each(b, k => 14 * ((b - k) / b) ** 2, v => `gblur=sigma=${v}`)},setsar=1,format=yuv420p[x${i}b]`);
    else if (kind === "flash") {
      const light = v => `lutyuv=y='val+(235-val)*${v}/100':u='val+(128-val)*${v}/100':v='val+(128-val)*${v}/100'`;
      video.push(`${tail}${each(a, k => 60 * (k + 1) / a, light)},format=yuv420p[x${i}a]`, `${head}${each(b, k => 88 * ((b - k) / b) ** 1.5, light)},format=yuv420p[x${i}b]`);
    }
    else {
      video.push(`${tail},format=yuv444p[x${i}o]`, `${head},format=yuv444p[x${i}n]`);
      if (kind === "dissolve") video.push(`[x${i}o][x${i}n]blend=all_expr='A+(B-A)*(N+1)/${n + 1}',setsar=1,format=yuv420p[x${i}a]`);
      // Both shots side by side, the frame runs across, blurred along its way as far as it moves in half a picture.
      else if (kind === "slide-up") video.push(`[x${i}o][x${i}n]vstack${each(n, k => H * speed(k) * 0.12, v => `gblur=sigma=0.1:sigmaV=${v}`)},crop=${W}:${H}:0:'${H}*${S}',setsar=1,format=yuv420p[x${i}a]`);
      else video.push(`${kind === "whip-left" ? `[x${i}o][x${i}n]` : `[x${i}n][x${i}o]`}hstack${each(n, k => W * speed(k) * 0.3, v => `gblur=sigma=${v}:sigmaV=0.1`)},crop=${W}:${H}:'${W}*${kind === "whip-left" ? S : `(1-${S})`}':0,setsar=1,format=yuv420p[x${i}a]`);
    }
    order.push(`[x${i}a]`, ...(both(kind) ? [] : [`[x${i}b]`]));
  }
  video.push(`${cutOut(i, "m", pre + (into?.b ?? 0), pre + p.frames - (away?.a ?? 0))}[y${i}]`);
  order.push(`[y${i}]`);
});
const sound = vnum(wav);
video.push(`${order.join("")}concat=n=${order.length}:v=1:a=0,setpts=N/${FPS}/TB,ass=text.ass:fontsdir=fonts${draft ? ",scale=540:960" : ""},format=yuv420p[v]`,
  `[${sound}:a]volume=${lift.toFixed(2)}dB,alimiter=limit=0.79:level=false:attack=3:release=60[a]`);
writeFileSync(path.join(tmp, "graph.txt"), video.join(";\n"));
run(["-v", "error", ...vin, "-/filter_complex", "graph.txt", "-map", "[v]", "-map", "[a]", "-r", String(FPS), "-c:v", "libx264", "-preset", draft ? "veryfast" : "medium", "-crf", draft ? "26" : "17", "-pix_fmt", "yuv420p",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", "-t", String(total), out], { cwd: tmp });
// `upload` reads the swipe and the clips from it, so that an old film never passes as one of new clips.
writeFileSync(out.replace(/\.\w+$/, ".cut.json"), JSON.stringify({ swipeId: edit.swipeId, clipsId: edit.clipsId, film: out, seconds: total, music: !!plan.music, pieces: pieces.map(p => ({ id: p.id, clip: p.clip, start: p.start, end: p.end, say: p.say, pause: p.pause, hold: p.hold, sound: p.sounds.length > 0, heard: edit.clips[p.clip].words && heardIn(p).map(({ h }) => h.w).join(" "), inside: heardIn(p).filter(({ h, s }) => h.s >= s.a && h.s < s.b - 0.12).map(({ h }) => h.w).join(" ") })), transitions: joins.map(p => ({ into: p.id, kind: p.join.kind, at: p.start, from: r(p.start - p.join.a / FPS), to: r(p.start + p.join.b / FPS) })), words: words.flat().map(w => ({ w: w.w, s: r(w.s), e: r(w.e), guess: w.guess })), texts: (plan.texts ?? []).map(t => t.text), shown }, null, 1));
console.log(`${out}: ${total.toFixed(2)} s, ${pieces.length} pieces`);
for (const p of pieces) console.log(`  ${p.start.toFixed(2).padStart(6)}  ${p.id.padEnd(8)} ${(p.end - p.start).toFixed(2)} s  ${p.say ?? ""}`);
for (const p of joins) console.log(`  ${p.join.kind} into ${p.id}, ${(p.start - p.join.a / FPS).toFixed(2)}-${(p.start + p.join.b / FPS).toFixed(2)} s`);
for (const n of notes) console.log(`LOOK: ${n}`);

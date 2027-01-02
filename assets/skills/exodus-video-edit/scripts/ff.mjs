// Shared helpers: find FFmpeg, run it, read sound levels. Node only, no packages.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FONTS = path.join(HERE, "..", "fonts");
export const NEED = ["ass", "overlay", "scale", "crop", "tile", "ebur128", "scdet", "blackdetect", "freezedetect"];

const exe = process.platform === "win32" ? ".exe" : "";
// Limit the demuxers as well as protocols. A playlist can be disguised as an MP4.
export const localOnly = ["-protocol_whitelist", "file", "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,mp3,wav,aac,flac"];
export function swipeFilename(name, extension) {
  return typeof name === "string" && /^[a-z0-9][a-z0-9 _.-]*$/i.test(name) && extension.test(name) &&
    !/^(?:con|nul|prn|aux|com\d|lpt\d|source|their-ad)\s*\./i.test(name);
}
/** The edit record with the film's fingerprint and its timed captions. Without room for them, the record stays as it was. */
export function swipeRecord(data, film, cues) {
  try {
    const edit = { ...JSON.parse(data), sha256: createHash("sha256").update(readFileSync(film)).digest("hex") };
    // Exodus refuses a record with a key in it, and captions must never cost the edit.
    if (cues?.some(c => /\bBearer\s|\b(?:sk[-_]|vad_|ghp_|api[_-]?key\s*[:=])/i.test(c.text))) cues = undefined;
    for (const record of [{ ...edit, cues }, edit]) {
      const text = JSON.stringify(record);
      if (text.length <= 40000) return text;
    }
  } catch { /* The original record still works without history. */ }
  return data;
}
/** The scripts use the FFmpeg path saved in edit.json. */
function pulled() {
  try { return path.dirname(readJson("edit.json").ffmpeg); } catch { return undefined; }
}
/** The one of edit.json, else the first FFmpeg that has every filter. The plain Homebrew one has no `ass`, so ffmpeg-full is looked at too. */
export function findFfmpeg({ installedOnly = false } = {}) {
  // Individual Video Swipe downloads have no trusted edit.json. Never pick an executable from that job folder.
  const search = installedOnly
    ? [process.env.FFMPEG_DIR, ...(process.env.PATH ?? "").split(path.delimiter)].filter(Boolean)
        .map(d => d.replace(/^"(.*)"$/, "$1")).filter(d => path.isAbsolute(d) && path.resolve(d) !== process.cwd())
    : [pulled(), process.env.FFMPEG_DIR, ""];
  const dirs = [...search, "/opt/homebrew/opt/ffmpeg-full/bin", "/usr/local/opt/ffmpeg-full/bin"].filter(d => d !== undefined);
  const seen = [];
  for (const dir of dirs) {
    const bin = dir ? path.join(dir, "ffmpeg" + exe) : "ffmpeg";
    if (dir && !existsSync(bin)) continue;
    const got = spawnSync(bin, ["-hide_banner", "-filters"], { encoding: "utf8" });
    if (got.status !== 0) continue;
    const have = new Set(got.stdout.split("\n").map(l => l.trim().split(/\s+/)[1]));
    const missing = NEED.filter(f => !have.has(f));
    const enc = spawnSync(bin, ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout;
    if (!/libx264/.test(enc)) missing.push("libx264");
    // FFmpeg 7 has libavutil 59. A build from Git has no other number.
    if (Number(/libavutil\s+(\d+)\./.exec(spawnSync(bin, ["-version"], { encoding: "utf8" }).stdout)?.[1] ?? 0) < 59) missing.push("version 7 or newer");
    const probe = dir ? path.join(dir, "ffprobe" + exe) : "ffprobe";
    if (spawnSync(probe, ["-version"]).status !== 0) missing.push("ffprobe");
    seen.push({ bin, probe, missing });
    if (!missing.length) break;
  }
  return seen;
}
let tool;
export function ff(options) {
  if (tool && (!options?.installedOnly || tool.installedOnly)) return tool;
  const seen = findFfmpeg(options);
  const found = seen.find(t => !t.missing.length);
  if (!found) {
    console.error(seen.length ? `This FFmpeg cannot do the edit. It misses: ${seen[0].missing.join(", ")}.` : "FFmpeg is not on this computer.");
    console.error("See “First: the computer” in SKILL.md. Ask the member before you install anything.");
    process.exit(2);
  }
  tool = { ...found, installedOnly: !!options?.installedOnly, input: options?.installedOnly ? localOnly : [] };
  return tool;
}
/** Runs FFmpeg. Gives back what it printed; stops with the last lines when it fails. */
export function run(args, { cwd, raw = false } = {}) {
  const got = spawnSync(ff().bin, ["-hide_banner", "-nostdin", "-y", ...args], { cwd, maxBuffer: 1 << 30, encoding: raw ? "buffer" : "utf8" });
  if (got.status !== 0) throw new Error(`FFmpeg failed:\n${String(got.stderr).split("\n").slice(-14).join("\n")}`);
  return raw ? got.stdout : got.stderr;
}
export function probe(file) {
  const got = spawnSync(ff().probe, ["-v", "error", ...ff().input, "-show_entries", "stream=codec_type,width,height,avg_frame_rate,duration:format=duration", "-of", "json", file], { encoding: "utf8" });
  if (got.status !== 0) throw new Error(ff().installedOnly ? "Cannot inspect this local media." : `Cannot read ${file}: ${got.stderr}`);
  const j = JSON.parse(got.stdout);
  const v = j.streams.find(s => s.codec_type === "video"), a = j.streams.find(s => s.codec_type === "audio");
  const [n, d] = (v?.avg_frame_rate ?? "0/1").split("/").map(Number);
  return { seconds: Number(v?.duration ?? j.format.duration), width: v?.width, height: v?.height, fps: v ? +(n / d).toFixed(3) : null, sound: !!a };
}
/** Loudness of 10 ms steps in dB, so an edge can be put where the voice really starts and stops. The quiet hiss of an
 *  s, f or t counts too: without it "constraints" ends as "constraint". */
export function levels(file) {
  const band = filter => {
    const pcm = run(["-v", "error", ...ff().input, "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-af", filter, "-f", "s16le", "pipe:1"], { raw: true });
    const x = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length >> 1), out = [];
    for (let i = 0; i + 160 <= x.length; i += 160) {
      let sum = 0;
      for (let k = i; k < i + 160; k++) sum += x[k] * x[k];
      out.push(10 * Math.log10(sum / 160 / 1073741824 + 1e-10));
    }
    return out;
  };
  const hiss = band("highpass=f=3000,highpass=f=3000");
  return band("highpass=f=120").map((v, i) => Math.max(v, (hiss[i] ?? -100) + 12));
}
/** Stretches with a voice in them: within `under` dB of the loud parts, gaps under `gap` s joined. */
export function voiced(db, { under = 22, gap = 0.16, least = 0.06 } = {}) {
  const loud = [...db].sort((a, b) => b - a)[Math.floor(db.length * 0.1)] ?? -60, floor = Math.max(-60, loud - under), spans = [];
  db.forEach((v, i) => {
    if (v < floor) return;
    const t = i / 100, last = spans.at(-1);
    if (last && t - last[1] <= gap) last[1] = t + 0.01; else spans.push([t, t + 0.01]);
  });
  return spans.filter(([a, b]) => b - a >= least).map(s => s.map(v => +v.toFixed(2)));
}
export function loudness(file) {
  const t = run(["-nostats", ...ff().input, "-i", file, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const end = t.slice(t.lastIndexOf("Summary:"));
  // Silence is "-inf" there, or no number at all.
  const read = found => (found && found[1] !== "-inf" ? Number(found[1]) : -Infinity);
  return { lufs: read(/I:\s+(-?[\d.]+|-inf)/.exec(end)), peak: read(/Peak:\s+(-?[\d.]+|-inf)/.exec(end)) };
}
/** Hard cuts, black stretches and still stretches of a film. */
export function picture(file) {
  const t = run(["-nostats", ...ff().input, "-i", file, "-an", "-vf", "scale=270:-2,scdet=threshold=8,blackdetect=d=0.03:pix_th=0.08,freezedetect=n=0.0015:d=0.4", "-f", "null", "-"]);
  const cuts = [];
  for (const m of t.matchAll(/scd\.score:\s*([\d.]+), lavfi\.scd\.time:\s*([\d.]+)/g)) {
    const at = Number(m[2]);
    if (!cuts.length || at - cuts.at(-1) > 0.15) cuts.push(+at.toFixed(2));
  }
  const black = [...t.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map(m => [+m[1], +m[2]]);
  const starts = [...t.matchAll(/freeze_start: ([\d.]+)/g)].map(m => +m[1]), ends = [...t.matchAll(/freeze_end: ([\d.]+)/g)].map(m => +m[1]);
  return { cuts, black, still: starts.map((s, i) => [s, ends[i] ?? null]) };
}
export const assTime = s => { const c = Math.max(0, Math.round(s * 100)); return `${Math.floor(c / 360000)}:${String(Math.floor(c / 6000) % 60).padStart(2, "0")}:${String(Math.floor(c / 100) % 60).padStart(2, "0")}.${String(c % 100).padStart(2, "0")}`; };
/** A work folder with the fonts in it. FFmpeg runs inside it and its filters get short names, because a colon (C:\\) or a
 *  quote in a path breaks a filter. */
export function workFolder(dir) {
  mkdirSync(path.join(dir, "fonts"), { recursive: true });
  for (const f of readdirSync(FONTS)) if (f.endsWith(".ttf")) copyFileSync(path.join(FONTS, f), path.join(dir, "fonts", f));
  return dir;
}
/** How wide a text is, as a share of its ASS size: read from the font file. A line of capitals is about 0.43 for each letter. */
const fonts = {};
export function textWidth(text, name = "Montserrat ExtraBold") {
  const file = path.join(FONTS, `${name.replace(" ", "-")}.ttf`);
  if (!existsSync(file)) return text.length * 0.45;
  const f = (fonts[file] ??= (() => {
    const b = readFileSync(file), at = {};
    for (let i = 0; i < b.readUInt16BE(4); i++) at[b.toString("latin1", 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
    const maps = Array.from({ length: b.readUInt16BE(at.cmap + 2) }, (_, i) => at.cmap + b.readUInt32BE(at.cmap + 8 + i * 8));
    return { b, hmtx: at.hmtx, wide: b.readUInt16BE(at.hhea + 34), high: b.readUInt16BE(at["OS/2"] + 74) + b.readUInt16BE(at["OS/2"] + 76), map: maps.find(o => b.readUInt16BE(o) === 4) };
  })());
  const glyph = code => {
    const { b, map } = f, n = b.readUInt16BE(map + 6);
    for (let i = 0; i < n; i += 2) {
      const from = map + 16 + n + i, start = b.readUInt16BE(from);
      if (code > b.readUInt16BE(map + 14 + i)) continue;
      if (code < start) return 0;
      const jump = b.readUInt16BE(from + 2 * n);
      return jump ? b.readUInt16BE(from + 2 * n + jump + 2 * (code - start)) : (code + b.readUInt16BE(from + n)) & 0xffff;
    }
    return 0;
  };
  return [...text].reduce((sum, c) => sum + f.b.readUInt16BE(f.hmtx + 4 * Math.min(glyph(c.codePointAt(0)), f.wide - 1)), 0) / f.high;
}
/** Pictures of a film with the time on each one. `times`: exact seconds; else one each `every` seconds. */
export function sheet(file, out, { every = 0.25, times = null, cols = 8, rows = 5, wide = 240 } = {}) {
  const { seconds, width, height, fps } = probe(file), dir = path.dirname(path.resolve(out));
  const work = workFolder(path.join(dir, ".work"));
  // In order and each picture once, or the times on the sheet would not fit the pictures.
  const last = Math.max(0, Math.round(seconds * fps) - 1), wanted = times ?? Array.from({ length: Math.ceil(seconds / every - 0.01) }, (_, i) => i * every);
  const at = [...new Set(wanted.map(t => Math.min(last, Math.max(0, Math.round(t * fps)))))].sort((a, b) => a - b).map(f => f / fps);
  const high = 2 * Math.round(wide * height / width / 2), per = cols * rows, files = [], half = 0.5 / fps;
  for (let p = 0; p * per < at.length; p++) {
    const part = at.slice(p * per, (p + 1) * per), base = path.basename(out).replace(/\.\w+$/, "");
    const name = path.join(dir, `${base}-${p + 1}.jpg`);
    const events = part.map((t, i) => `Dialogue: 0,${assTime(i)},${assTime(i + 1)},T,,0,0,0,,${t.toFixed(2)}`);
    writeFileSync(path.join(work, "times.ass"), `[Script Info]\nPlayResX: ${wide}\nPlayResY: ${high}\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, BackColour, OutlineColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV\nStyle: T,Montserrat ExtraBold,20,&H0000FFFF,&H00000000,&H00000000,0,3,3,0,7,4,4,4\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${events.join("\n")}\n`);
    const pick = part.map(t => `eq(n\\,${Math.round(t * fps)})`).join("+");
    run(["-v", "error", ...ff().input, "-i", path.resolve(file), "-an", "-vf", `select='${pick}',scale=${wide}:${high},setpts=N/TB,ass=times.ass:fontsdir=fonts,tile=${cols}x${Math.ceil(part.length / cols)}:padding=4`, "-fps_mode", "passthrough", "-frames:v", "1", "-q:v", "3", name], { cwd: work });
    files.push(name);
  }
  return files;
}
export const readJson = f => JSON.parse(readFileSync(f, "utf8"));
/** A word without its signs and capitals, so that "Soggy?" is "soggy". */
export const same = w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The edit folder: clips by id, with their words (null: only the sound level is known). */
export function readEdit(file) {
  const j = readJson(file), dir = path.dirname(path.resolve(file));
  return { ...j, dir, clips: Object.fromEntries(j.clips.map(c => [c.id, { ...c, file: path.resolve(dir, c.file), words: c.words?.map(w => ({ w: w.word, s: w.startSec, e: w.endSec })) ?? null }])) };
}

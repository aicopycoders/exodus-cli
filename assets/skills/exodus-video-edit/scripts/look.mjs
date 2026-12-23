#!/usr/bin/env node
// node look.mjs check                      is FFmpeg good enough?
// node look.mjs story                      our script line by line, the clip of each line, and what was heard in it
// node look.mjs <film...> --out <folder>   [--every 0.25] [--at 1.2,3.4] [--level 1.2-2.5]
//   A sheet of pictures with times, and one line of facts per film: cuts, sound, loudness, black, still.
//   --level prints how loud that stretch is, each 0.02 s.
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { findFfmpeg, levels, loudness, picture, probe, readEdit, sheet, voiced } from "./ff.mjs";

const args = process.argv.slice(2), files = [], flag = {};
for (let i = 0; i < args.length; i++) args[i].startsWith("--") ? (flag[args[i].slice(2)] = args[++i]) : files.push(args[i]);
if (files[0] === "check") {
  const seen = findFfmpeg();
  if (!seen.length) console.log("NO: FFmpeg is not on this computer.");
  for (const t of seen) console.log(t.missing.length ? `NO: ${t.bin} misses ${t.missing.join(", ")}` : `OK: ${t.bin}`);
  process.exit(seen.some(t => !t.missing.length) ? 0 : 2);
}
if (files[0] === "story") {
  const edit = readEdit("edit.json"), clips = Object.values(edit.clips), idsOf = c => (c.shots ?? []).flatMap(s => s.lines);
  for (const l of edit.script.lines) console.log(`${l.id.padEnd(4)} ${(clips.filter(c => idsOf(c).includes(l.id)).map(c => c.id).join(" ") || "NO CLIP").padEnd(8)} ${l.speaker}  ${l.words}`);
  for (const c of clips) console.log(`\n${c.id} heard: ${c.words?.map(w => `${w.w}[${w.s.toFixed(2)}]`).join(" ") ?? "nobody listened"}`);
  process.exit(0);
}
if (!files.length || !flag.out) { console.log("node look.mjs <film...> --out <folder>"); process.exit(1); }
mkdirSync(flag.out, { recursive: true });
for (const file of files) {
  const name = path.basename(file).replace(/\.\w+$/, ""), p = probe(file);
  const sheets = sheet(file, path.join(flag.out, `${name}.jpg`), flag.at ? { times: flag.at.split(",").map(Number) } : { every: Number(flag.every ?? 0.25) });
  const facts = { file, ...p, ...picture(file), ...(p.sound ? { ...loudness(file), loud: voiced(levels(file)) } : {}) };
  writeFileSync(path.join(flag.out, `${name}.facts.json`), JSON.stringify(facts, null, 1));
  console.log(`\n${name}: ${p.seconds.toFixed(2)} s, ${p.width}x${p.height}, ${p.fps} fps, ${facts.lufs} LUFS, peak ${facts.peak}`);
  console.log(`  cuts   ${facts.cuts.join(" ") || "none"}`);
  console.log(`  sound  ${facts.loud?.map(s => s.join("-")).join(" ") || "none"}`);
  if (facts.black.length) console.log(`  BLACK  ${facts.black.map(s => s.join("-")).join(" ")}`);
  if (facts.still.length) console.log(`  still  ${facts.still.map(s => s.join("-")).join(" ")}`);
  if (flag.level && p.sound) {
    const [a, b] = flag.level.split("-").map(Number), db = levels(file);
    for (let i = Math.round(a * 100); i < b * 100; i += 20) console.log(`  ${(i / 100).toFixed(2)} s  ${db.slice(i, Math.min(i + 20, Math.round(b * 100))).filter((_, k) => k % 2 === 0).map(v => v.toFixed(0)).join(" ")}`);
  }
  console.log(`  see    ${sheets.join("\n         ")}`);
}

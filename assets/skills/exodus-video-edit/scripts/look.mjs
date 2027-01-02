#!/usr/bin/env node
// node look.mjs check                      is FFmpeg good enough?
// node look.mjs --swipe check              use --swipe first for all individual Video Swipe downloads
// node look.mjs story                      our script line by line, the clip of each line, and what was heard in it
// node look.mjs <film...> --out <folder>   [--every 0.25] [--at 1.2,3.4] [--level 1.2-2.5]
//   A sheet of pictures with times, and one line of facts per film: cuts, sound, loudness, black, still.
//   --level prints how loud that stretch is, each 0.02 s.
import path from "node:path";
import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { ff, findFfmpeg, levels, loudness, picture, probe, readEdit, readJson, run, sheet, swipeFilename, voiced } from "./ff.mjs";

const args = process.argv.slice(2), files = [], flag = {};
const installedOnly = args[0] === "--swipe";
if (installedOnly) args.shift();
for (let i = 0; i < args.length; i++) args[i].startsWith("--") ? (flag[args[i].slice(2)] = args[++i]) : files.push(args[i]);
if (files[0] === "check") {
  const seen = findFfmpeg({ installedOnly });
  if (!seen.length) console.log("NO: FFmpeg is not on this computer.");
  for (const t of seen) console.log(t.missing.length ? `NO: ${t.bin} misses ${t.missing.join(", ")}` : `OK: ${t.bin}`);
  process.exit(seen.some(t => !t.missing.length) ? 0 : 2);
}
if (files[0] === "story" && !installedOnly) {
  const edit = readEdit("edit.json"), clips = Object.values(edit.clips), idsOf = c => (c.shots ?? []).flatMap(s => s.lines);
  for (const l of edit.script.lines) console.log(`${l.id.padEnd(4)} ${(clips.filter(c => idsOf(c).includes(l.id)).map(c => c.id).join(" ") || "NO CLIP").padEnd(8)} ${l.speaker}  ${l.words}`);
  for (const c of clips) console.log(`\n${c.id} heard: ${c.words?.map(w => `${w.w}[${w.s.toFixed(2)}]`).join(" ") ?? "nobody listened"}`);
  process.exit(0);
}
if (!files.length || !flag.out) { console.log("node look.mjs <film...> --out <folder>"); process.exit(1); }
if (installedOnly) {
  const stat = file => lstatSync(file, { throwIfNoEntry: false });
  const safe = file => {
    const film = file.startsWith("out/");
    if (film && !stat("out")?.isDirectory()) return false;
    if (!swipeFilename(film ? file.slice(4) : file, /\.(?:mp4|mov|m4v)$/i)) return false;
    const item = stat(file);
    return item?.isFile() && item.nlink === 1 && item.size > 0;
  };
  if (!files.every(safe) || !swipeFilename(flag.out, /^[a-z0-9_-]+$/i) || stat(flag.out)) {
    console.error("Choose a local clip or out/film.mp4 and a fresh output folder such as look-1.");
    process.exit(1);
  }
  ff({ installedOnly });
}
mkdirSync(flag.out, { recursive: !installedOnly });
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
  if (installedOnly && file.startsWith("out/")) review(name, facts);
}

function review(name, { file, seconds, fps, loud = [], cuts, still }) {
  const record = `out/${name}.cut.json`, stat = lstatSync(record, { throwIfNoEntry: false });
  let edit;
  if (stat?.isFile() && stat.nlink === 1) {
    try { edit = readJson(record); } catch { /* Use the visible cuts instead. */ }
  }
  const transitions = new Set();
  const joins = Array.isArray(edit?.pieces) ? edit.pieces.flatMap((piece, i, pieces) => {
    const prev = pieces[i - 1];
    if (!prev || !Number.isFinite(piece?.start)) return [];
    if (prev.ref && prev.ref === piece.ref && Number.isFinite(prev.out) && prev.out === piece.in) return [];
    if (piece.transition) transitions.add(piece.start);
    return [piece.start];
  }) : cuts;
  if (joins.length) {
    const times = joins.flatMap(t => [t - 1 / fps, t]);
    const [jpg] = sheet(file, path.join(flag.out, `${name}-joins.jpg`), { times, cols: 6, rows: Math.ceil(joins.length / 3) });
    console.log(`  joins  ${jpg}`);
  }
  let count = 0;
  function hint(message, start, end) {
    count++;
    const when = end == null ? `at ${start.toFixed(2)} s` : `from ${start.toFixed(2)} s to ${end.toFixed(2)} s`;
    console.log(`  ${message} ${when}.`);
  }
  if (edit?.audio !== "silent") {
    if (loud[0]?.[0] > 1) hint("The first sound comes late", loud[0][0]);
    loud.slice(1).forEach(([start], i) => {
      if (start >= loud[i][1] + 1.5) hint("Nothing is heard", loud[i][1], start);
    });
    const last = loud.at(-1)?.[1] ?? 0;
    if (seconds - last >= 1) hint("The end is silent", last, seconds);
  }
  for (const [start, end] of still) {
    if (end === null && seconds - start >= 3) hint("The picture stands still at the end", start, seconds);
  }
  for (const t of joins) {
    if (transitions.has(t)) continue;
    if (!cuts.some(c => Math.abs(c - t) <= 0.1 + 1e-6)) hint("Two pieces meet in the same view", t);
  }
  checkHalves(file, hint);
  const summary = count ? `${count} place${count === 1 ? "" : "s"} to look at.` : "The check found nothing.";
  console.log(`  ${summary} It can't see objects change.`);
}

function checkHalves(file, hint) {
  // Compare the top and bottom thirds, away from captions near the middle.
  const frames = run(["-v", "error", ...ff().input, "-i", file, "-an", "-vf",
    "fps=4,scale=96:156,format=gray", "-f", "rawvideo", "-"], { raw: true });
  const size = 96 * 156, third = size / 3;
  const change = offset => frames.subarray(offset, offset + third)
    .reduce((sum, pixel, i) => sum + Math.abs(pixel - frames[offset - size + i]), 0) / third;
  // Allow a little grain on the still side. Require motion on the other for 12 quarter seconds.
  function stillSide(i) {
    const top = change(i * size), bottom = change(i * size + 2 * third);
    return top < 3 && bottom >= 4 ? "top" : bottom < 3 && top >= 4 ? "bottom" : null;
  }
  const samples = frames.length / size;
  let since = 0, side = null;
  for (let i = 1; i <= samples; i++) {
    const next = i === samples ? null : stillSide(i);
    if (next === side) continue;
    if (side && i - 1 - since >= 12) hint("One half stands still while the other moves", since / 4, (i - 1) / 4);
    side = next;
    since = i - 1;
  }
}

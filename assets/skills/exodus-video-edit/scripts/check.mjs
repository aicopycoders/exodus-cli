#!/usr/bin/env node
// node check.mjs <film.mp4> [--edit edit.json]
//   Measures the film that cut.mjs made and lays out the pictures to look at: both sides of every join, and each half second.
import path from "node:path";
import { statSync, writeFileSync } from "node:fs";
import { levels, loudness, picture, probe, readEdit, readJson, run, same, sheet, voiced } from "./ff.mjs";

const [film, ...rest] = process.argv.slice(2), flag = {};
for (let i = 0; i < rest.length; i += 2) flag[rest[i].slice(2)] = rest[i + 1];
const base = film.replace(/\.\w+$/, ""), cut = readJson(`${base}.cut.json`), dir = path.join(path.dirname(film), `${path.basename(base)}-check`);
const p = probe(film), pic = picture(film), sound = loudness(film), db = levels(film), voice = voiced(db, { under: 24, gap: 0.05 }), bad = [], fine = [], look = [];
const test = (ok, good, wrong) => (ok ? fine : bad).push(ok ? good : wrong);
run(["-v", "error", "-xerror", "-i", film, "-f", "null", "-"]);
test(p.width === 1080 && p.height === 1920, "1080 x 1920", `the size is ${p.width} x ${p.height}`);
test(Math.abs(p.seconds - cut.seconds) < 0.06, `${p.seconds.toFixed(2)} s`, `the file has ${p.seconds} s, the plan ${cut.seconds} s`);
test(statSync(film).size < 1e8, `${(statSync(film).size / 1e6).toFixed(1)} MB`, "the file is over 100 MB");
if (!voice.length || sound.lufs < -50) bad.push("the film has no sound");
else test(sound.lufs >= -16 && sound.lufs <= -13.5, `${sound.lufs} LUFS`, `the loudness is ${sound.lufs} LUFS, wanted -14 to -16`);
test(sound.peak <= -1, `peak ${sound.peak} dB`, `the peak is ${sound.peak} dB, wanted -1 or lower`);
test(!pic.black.length, "no black frames", `black at ${pic.black.map(b => b.join("-")).join(", ")}`);
// A picture that a "hold" keeps is wanted. A still end card can be right too, so the last piece only gets a look.
const end = cut.pieces.at(-1), still = pic.still.filter(([a]) => !cut.pieces.some(q => q.hold && a >= q.end - q.hold - 0.3 && a < q.end)), at = list => list.map(b => b.map(v => v?.toFixed(2) ?? "the end").join("-")).join(", ");
const early = still.filter(([a]) => a < end.start), late = still.filter(([a]) => a >= end.start);
test(!early.length, "nothing stands still before the last piece", `the picture stands still at ${at(early)}`);
if (late.length) look.push(`the last piece stands still at ${at(late)}. Right for an end card, else its clip is too short.`);
const first = cut.words[0]?.guess ? undefined : cut.words[0]?.s;
if (first === undefined) look.push("the first word has no time that was heard. Look at the first second and listen to it.");
else test(first <= 1, `first word at ${first.toFixed(2)} s`, `the first word comes at ${first.toFixed(2)} s`);
const gaps = voice.slice(1).map((v, i) => [voice[i][1], v[0]]).filter(([a, b]) => b - a > 0.45 && a > (first ?? voice[0]?.[0] ?? 0) && b < (cut.words.at(-1)?.s ?? p.seconds));
// A pause that the plan wants ("pause": true on the piece it lies in) is no fault.
const wanted = gaps.filter(([a, b]) => cut.pieces.some(q => q.pause && q.start < b && q.end > a));
if (wanted.length) fine.push(`wanted pause at ${wanted.map(g => g.map(v => v.toFixed(2)).join("-")).join(", ")}`);
gaps.splice(0, gaps.length, ...gaps.filter(g => !wanted.includes(g)));
const deep = [];
db.forEach((v, i) => { if (v < -72 && i / 100 < p.seconds) deep.at(-1)?.[1] === i ? (deep.at(-1)[1] = i + 1) : deep.push([i, i + 1]); });
deep.splice(0, deep.length, ...deep.filter(([a, b]) => b - a >= 8).map(d => d.map(v => v / 100)));
test(!deep.length, "no dead silence", `the sound drops to nothing at ${deep.map(g => g.map(v => v.toFixed(2)).join("-")).join(", ")}`);
const after = p.seconds - (voiced(db, { under: 16, gap: 0.05 }).at(-1)?.[1] ?? 0);
if (!cut.music && voice.length) test(after >= 0.3, `${after.toFixed(2)} s after the last word`, `the film stops ${after.toFixed(2)} s after the last word, wanted about 0.4`);
if (cut.music) look.push("music plays, so the silence between words was not measured. Read the times of the words.");
else test(!gaps.length, "no long silence between words", `silence at ${gaps.map(g => g.map(v => v.toFixed(2)).join("-")).join(", ")}`);
for (const s of cut.shown.filter(q => q.box)) {
  // The same numbers as in SKILL.md: 0.06 to 0.95 across, the middle of the line between 0.19 and 0.74.
  if (s.box[0] < 0.06 || s.box[2] > 0.95 || s.y < 0.19 || s.y > 0.74) bad.push(`“${s.text}” leaves the safe area: ${s.box[0].toFixed(3)} to ${s.box[2].toFixed(3)} across, height ${s.y}`);
  for (const q of cut.shown.slice(cut.shown.indexOf(s) + 1)) if (q.box && Math.min(s.to, q.to) - Math.max(s.from, q.from) > 0.03 && s.box[0] < q.box[2] && q.box[0] < s.box[2] && s.box[1] < q.box[3] && q.box[1] < s.box[3]) bad.push(`“${s.text}” and “${q.text}” touch at ${Math.max(s.from, q.from).toFixed(2)} s`);
  if (s.to - s.from < 0.25) bad.push(`“${s.text}” shows for only ${(s.to - s.from).toFixed(2)} s`);
}
// Numbers and prices. One in words counts too: "twenty-nine" is 29. One that can be read in two ways ("nineteen ninety-nine")
// makes its text `unsure`. "1st" is left out.
const SMALL = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const SCALE = { hundred: 100, k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, billion: 1e9 };
const NUMBER = [...SMALL, ...TENS, "hundred", "thousand", "million", "billion"].join("|"), JOIN = "and|a|oh|o|point|dollars?|bucks";
const PHRASE = new RegExp(`\\b(?:(?:couple|few|several|half)\\s+(?:of\\s+|a\\s+)?)?(?:${NUMBER})\\b(?:[\\s,-]+(?:(?:${JOIN})[\\s,-]+)*(?:${NUMBER}|half|quarter|cents?)\\b)*`, "g");
const HALVES = new RegExp(`\\d[\\d.,]*[\\s,-]+(?:and\\s+a\\s+(?:half|quarter)|point\\s+(?:\\d+|${NUMBER})|(?:dollars?|bucks)\\s+and\\s+(?:\\d+|(?:${NUMBER}|-|\\s)+)(?:\\s*cents?)?)\\b`, "gi");
const TO99 = `(?:(?:${TENS.join("|")})(?: (?:${SMALL.slice(1, 10).join("|")}))?|${SMALL.join("|")})`, TO999 = `(?:(?:${TO99} )?hundred(?: (?:and )?${TO99})?|${TO99})`;
const ONE = new RegExp(`^(?:(?:${TO999} )?(?:thousand|million|billion)(?: and)?(?: |$))*(?:${TO999})?$`);
function numbersIn(t) {
  const digits = [], all = [];
  let unsure = false;
  const rest = t.replace(/\|/g, " ").replace(/(\d),(?=\d{3})/g, "$1").replace(HALVES, () => ((unsure = true), " # "))
    .replace(/(\$?)(\d+(?:\.\d+)?)(?!\.?\d|st|nd|rd|th(?!ou))(?:(k|m)\b|[\s-]?(hundred|thousand|million|billion)\b)?/gi, (_all, price, n, short, long) => {
      const by = short === "m" && !price ? 1 : SCALE[(short ?? long ?? "").toLowerCase()] ?? 1;
      digits.push(Math.round(n * by * 100) / 100);
      return " # ";
    });
  for (const [found] of rest.toLowerCase().matchAll(PHRASE)) {
    const words = found.split(/[\s,-]+/);
    if (!ONE.test(words.join(" "))) { unsure = true; continue; }
    let sum = 0, now = 0;
    for (const w of words) {
      if (w === "hundred") now = (now || 1) * 100;
      else if (SCALE[w]) { sum += (now || 1) * SCALE[w]; now = 0; }
      else if (w !== "and") now += SMALL.includes(w) ? SMALL.indexOf(w) : 20 + TENS.indexOf(w) * 10;
    }
    all.push(sum + now);
  }
  return { digits, all: [...digits, ...all], unsure };
}
// Words that turn the meaning. Each word without its "not", and how many it has: "can't" is "can" with one, "never" only one.
const NOT = "not no never nor neither none nothing nobody nowhere".split(" "), SHORT = { cannot: "can", cant: "can", wont: "will", shant: "shall", aint: "is", without: "with" };
const SHORTER = /^(?:do|does|did|is|are|was|were|has|have|had|could|would|should|must|need)nt$/;
const turnsIn = t => t.split(/[^\p{L}\p{N}'’.,$]+/u).map(same).filter(Boolean).map(w => (NOT.includes(w) ? { w: "", not: 1 } : Object.hasOwn(SHORT, w) ? { w: SHORT[w], not: 1 } : SHORTER.test(w) ? { w: w.slice(0, -2), not: 1 } : { w, not: 0 }));
const nots = words => words.reduce((n, { not }) => n + not, 0);
const without = (some, all) => [...new Set(some)].filter(n => !all.includes(n));
for (const q of cut.pieces) {
  if (q.sound && q.heard === null) look.push(`${q.id}: nobody listened to ${q.clip}. Compare its captions with its sound and the lips by hand.`);
  if (!q.say || !q.heard) continue;
  const say = numbersIn(q.say), heard = numbersIn(q.heard), mine = without(say.digits, heard.all), theirs = without(heard.digits, say.all);
  if (theirs.length && !mine.length && say.unsure) look.push(`${q.id}: “${q.say}” says a number in words, and ${theirs.join(", ")} is heard. Is that the same?`);
  else if (theirs.length) bad.push(`${q.id}: “${q.say}” says ${mine.join(", ") || "no such number"}, and ${theirs.join(", ")} is heard`);
  else if (mine.length) look.push(`${q.id}: ${mine.join(", ")} of “${q.say}” is not heard as a number. What was heard: “${q.heard}”`);
  // A "not" on the edge of a piece can belong to the piece beside it.
  const [here, most, least] = [q.say, q.heard, q.inside].map(t => nots(turnsIn(t)));
  if (here < least || here > most) bad.push(`${q.id}: “${q.say}” turns the meaning: “${q.heard}” is heard. A “not”, “no” or “never” is on one side only`);
  else if (here !== most) look.push(`${q.id}: a “not”, “no” or “never” lies on the edge of this piece, and its caption does not have it. Heard: “${q.heard}”`);
}
if (flag.edit) {
  const { theirAd: their, script } = readEdit(flag.edit);
  if (their) console.log(`Their ad: ${their.seconds} s, ${their.shots.length} shots. This film: ${p.seconds.toFixed(2)} s, ${cut.pieces.length} pieces.`);
  const right = [...script.lines.map(l => l.words), ...script.cards.map(c => c.text)].map(numbersIn), known = right.flatMap(n => n.all), unsure = right.some(n => n.unsure);
  for (const t of new Set([...cut.pieces.flatMap(q => q.say ?? []), ...cut.texts])) for (const n of without(numbersIn(t).digits, known)) (unsure ? look : bad).push(`“${t}” has ${n}, which is not in the script or its cards${unsure ? " as a number. Is it there in words?" : ""}`);
  const wordsOf = t => t.split(/\s+/).map(same).filter(Boolean), times = (line, all) => all.filter((_, i) => line.every((w, k) => all[i + k] === w)).length;
  const said = cut.pieces.flatMap(q => wordsOf((q.say ?? q.heard ?? "").replace(/\|/g, " "))), written = script.lines.flatMap(l => wordsOf(l.words));
  // Where the film says a line, does it have as many "not" as the line? One beside it counts, unless it can be of another line.
  const film = cut.pieces.flatMap(q => turnsIn(q.say ?? q.heard ?? "")), spots = film.flatMap(({ w }, i) => (w ? [i] : [])), lines = script.lines.map(l => turnsIn(l.words));
  const beside = (i, step) => { let n = 0; while (film[i + step * (n + 1)]?.w === "") n++; return n; };
  const turned = line => {
    const plain = line.filter(({ w }) => w), all = nots(line);
    const runs = plain.length ? spots.flatMap((_, i) => (plain.every(({ w }, k) => film[spots[i + k]]?.w === w) ? [[spots[i], spots[i + plain.length - 1]]] : [])) : [];
    return runs.length > 0 && !runs.some(([a, b]) => {
      const own = nots(film.slice(a, b + 1)), before = beside(a, -1), after = beside(b, 1);
      const least = own + (lines.some(q => q.at(-1)?.w === "") ? 0 : before) + (lines.some(q => q[0]?.w === "") ? 0 : after);
      return all >= least && all <= own + before + after;
    });
  };
  for (const [i, l] of script.lines.entries()) {
    if (turned(lines[i])) { bad.push(`${l.id} turns its meaning in the film: “${l.words}”. A “not”, “no” or “never” is on one side only`); continue; }
    const line = wordsOf(l.words), more = line.length ? times(line, said) - times(line, written) : 0;
    if (more) look.push(`${l.id} is ${more < 0 ? "left out or changed" : "said twice"}: “${l.words}”`);
  }
}
const f = 1 / p.fps;
const joins = sheet(film, path.join(dir, "joins.jpg"), { times: cut.pieces.slice(1).flatMap(q => [q.start - 2 * f, q.start - f, q.start, q.start + 2 * f]), cols: 8, rows: 4 });
// Each transition picture by picture, one row each: 6 before the cut, 6 from the cut on.
const moves = cut.transitions?.length ? sheet(film, path.join(dir, "transitions.jpg"), { times: cut.transitions.flatMap(t => Array.from({ length: 12 }, (_, k) => t.at + (k - 6) * f)), cols: 12, rows: 4 }) : [];
const all = sheet(film, path.join(dir, "half-seconds.jpg"), { every: 0.5 });
writeFileSync(path.join(dir, "check.json"), JSON.stringify({ bad, look, fine, joins, moves, all }, null, 1));
console.log(`OK: ${fine.join(" · ")}`);
for (const b of bad) console.log(`WRONG: ${b}`);
for (const l of look) console.log(`LOOK: ${l}`);
console.log(`Now look at each of these:\n  ${[...joins, ...moves, ...all].join("\n  ")}`);

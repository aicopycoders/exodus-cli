/**
 * Positional argument parser for `exodus video`, moved out of `video.ts` (move-only split so `video.ts` stays under
 * its folder line ceiling).
 */

const VALUE_FLAGS = new Set([
  "show",
  "script",
  "conceit",
  "style",
  "direction",
  "voice-path",
  "video-model",
  "voice",
  "frame",
  "pacing",
  "source-record",
  "adaptation-plan",
  "resume-script",
  "requested-seconds",
  "pictures-per-scene",
  "product",
  "product-context",
  "audience",
  "offer",
  "mechanism",
  "elements",
  "voices",
  "input-mode",
  "structure",
  "reference",
  "subject",
  "adapt",
  "template-brief",
  "song-controls",
  "mechanism-plan",
  "authorize-preparation",
  "note",
  "out",
  "file",
  "duration",
  "node",
  "scene",
  "line",
  "set",
  "clear",
  "from",
  "to",
  "master",
  "lyric",
  "rights",
  "request-quote",
  "audition",
  "face",
  "room",
  "move",
  "redo",
  "place",
  "url",
  "ad",
  "mode",
  "closeness",
  "look",
  "title",
  "sheet",
  "persona",
  // COP-381: `approve --opening <n> --openings <code>`, so neither value is read as the run's id.
  "opening",
  "openings",
  // B-roll, inserts and overlays: `approve --items <code>` and `drop-item --item <n> --items <code>`.
  "item",
  "items",
]);

/** Value flags of `video swipe find` alone. Every other verb reads them as on dev: a switch, its next word a positional. */
const FIND_VALUE_FLAGS = new Set(["brand", "limit"]);

/**
 * Value flags of `video swipe write` alone, read the same way (COP-289: the people's most the write showed; the swipe
 * method's picks, so a pick typed before the breakdown id never has its value read as the id).
 */
const WRITE_VALUE_FLAGS = new Set(["kind", "people-max-usd", "actor", "actor-look", "pick-style", "authority", "authority-as", "authority-level"]);

/** Value flags of `video swipe start` alone (COP-265: the most the price showed), read the same way. */
const START_VALUE_FLAGS = new Set(["max-usd"]);

/** COP-265 part 7: --count and --max-usd take a value only on `swipe sheet people`. */
const SHEET_PEOPLE_VALUE_FLAGS = new Set(["count", "max-usd"]);

/** COP-273 P2: --sounds, --count and --max-usd take a value on `swipe sheet samples`. */
const SHEET_SAMPLES_VALUE_FLAGS = new Set(["sounds", "count", "max-usd"]);

/** COP-273 P3: --max-usd takes a value on `approve` (the most the rest's price showed). */
const APPROVE_VALUE_FLAGS = new Set(["max-usd"]);

/** COP-273 P4c: --max-usd takes a value on `swipe sheet cast`. */
const SHEET_CAST_VALUE_FLAGS = new Set(["max-usd"]);

/** U13 (COP-302): --people-max-usd takes a value on `swipe sheet set` too (the most a choice that buys showed). */
const SHEET_SET_VALUE_FLAGS = new Set(["people-max-usd"]);

export function parsePositional(args = process.argv.slice(3)): string[] {
  const read = (valueFlags: ReadonlySet<string>): string[] => {
    const out: string[] = [];
    let i = 0;
    while (i < args.length) {
      const arg = args[i];
      if (arg.startsWith("--")) {
        const key = arg.slice(2).split("=", 1)[0] ?? "";
        if (!arg.includes("=") && (VALUE_FLAGS.has(key) || valueFlags.has(key))) i += 2;
        else i++;
        continue;
      }
      out.push(arg);
      i++;
    }
    return out;
  };
  // --brand and --limit take a value only on `swipe find`; read that way, the words must still say swipe find.
  const asFind = read(FIND_VALUE_FLAGS);
  if (asFind[0] === "swipe" && asFind[1] === "find") return asFind;
  const asWrite = read(WRITE_VALUE_FLAGS);
  if (asWrite[0] === "swipe" && (asWrite[1] === "write" || asWrite[1] === "new")) return asWrite;
  const asStart = read(START_VALUE_FLAGS);
  if (asStart[0] === "swipe" && asStart[1] === "start") return asStart;
  const asPeople = read(SHEET_PEOPLE_VALUE_FLAGS);
  if (asPeople[0] === "swipe" && asPeople[1] === "sheet" && (asPeople[2] === "people" || asPeople[2] === "lyric")) return asPeople;
  const asSamples = read(SHEET_SAMPLES_VALUE_FLAGS);
  if (asSamples[0] === "swipe" && asSamples[1] === "sheet" && asSamples[2] === "samples") return asSamples;
  const asApprove = read(APPROVE_VALUE_FLAGS);
  if (asApprove[0] === "approve") return asApprove;
  const asCast = read(SHEET_CAST_VALUE_FLAGS);
  if (asCast[0] === "swipe" && asCast[1] === "sheet" && asCast[2] === "cast") return asCast;
  const asSet = read(SHEET_SET_VALUE_FLAGS);
  if (asSet[0] === "swipe" && asSet[1] === "sheet" && asSet[2] === "set") return asSet;
  return read(new Set());
}

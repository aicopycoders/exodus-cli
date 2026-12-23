/**
 * The old `exodus video` commands left with the old video engine (COP-590). For one CLI release each old name still
 * answers, with one line that names the `exodus video job` command that does its work now, and exits 1, the way
 * `exodus workflow gate` answers (RETIRED_GATE_VERB_POINTER in workflow.ts). The next release removes the names.
 */
import { MEGA_SWIPE_START } from "./video-job-moved.js";

const PREP = 'exodus video job prep --name "<name>" --product <productId>';

/** Each old subcommand, and the new command that does its work. Null: nothing does it now; `note` says why. */
export const RETIRED_VIDEO_COMMANDS: Readonly<Record<string, { use: string | null; note?: string }>> = {
  template: { use: `${PREP} --format <template format slug>` },
  shows: { use: null, note: "Shows were removed. Saved films are on the Video page." },
  start: { use: `${PREP} --format <slug>, then exodus video job edit <jobId> --version <n> --script-file <script.json>` },
  swipe: { use: MEGA_SWIPE_START },
  broll: { use: "exodus video job redo <jobId> --shots <shotId,shotId>" },
  voices: { use: "exodus video job edit <jobId> --version <n> --voice <castId>=<voiceId>" },
  status: { use: "exodus video job get <jobId>" },
  checks: { use: "exodus video job get <jobId>" },
  review: { use: "exodus video job get <jobId>" },
  song: { use: `${PREP} --format suno-song --lines-file <lines.json>` },
  storyboard: { use: "exodus video job get <jobId>" },
  wait: { use: "exodus video job get <jobId>" },
  picks: { use: "exodus video job get <jobId>" },
  map: { use: "exodus video job get <jobId>" },
  move: { use: 'exodus video job edit <jobId> --version <n> --notes "<where each person stands>"' },
  pick: { use: "exodus video job edit <jobId> --version <n> --face <castId>=<faceId>" },
  director: { use: 'exodus video job edit <jobId> --version <n> --notes "..."' },
  quote: { use: "exodus video job shoot <jobId> --version <n>" },
  approve: { use: "exodus video job shoot <jobId> --version <n>" },
  flag: { use: "exodus video job redo <jobId> --shots <shotId,shotId>" },
  "retry-frame": { use: "exodus video job redo <jobId> --shots <shotId,shotId>" },
  "retry-clip": { use: "exodus video job redo <jobId> --shots <shotId,shotId>" },
  "keep-going": { use: "exodus video job shoot <jobId> --version <n>" },
  "stop-here": { use: "exodus video job cancel <jobId>" },
  "drop-shot": { use: "exodus video job redo <jobId> --cut-without" },
  "drop-card": { use: "exodus video job edit <jobId> --version <n> --ending none" },
  "drop-item": { use: "exodus video job redo <jobId> --cut-without" },
  keep: { use: "exodus video job get <jobId>" },
  revoice: { use: "exodus video job redo <jobId> --shots <shotId,shotId>" },
  pull: { use: "exodus video job get <jobId>" },
  upload: { use: "exodus video job recut <jobId>" },
};

/** The one line an old `exodus video <name>` prints. */
export function retiredVideoLine(name: string): string {
  const retired = RETIRED_VIDEO_COMMANDS[name];
  const instead = retired?.use ? `Use: ${retired.use}.` : (retired?.note ?? "");
  return `exodus video ${name} was removed with the old video engine. ${instead} See: exodus video ${name === "swipe" ? "mega-swipe" : "job"} --help`;
}

/** Prints the line on stderr and exits 1, so a script that still calls the old command fails loudly. */
export function retiredVideoCommand(name: string): never {
  console.error(retiredVideoLine(name));
  process.exit(1);
}

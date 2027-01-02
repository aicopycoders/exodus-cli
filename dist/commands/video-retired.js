import { SWIPE_START } from "./video-job-moved.js";
const PREP = 'exodus video job prep --name "<name>" --product <productId>';
export const RETIRED_VIDEO_COMMANDS = {
    template: { use: `${PREP} --format <template format slug>` },
    shows: { use: null, note: "Shows were removed. Saved films are on the Video page." },
    start: { use: `${PREP} --format <slug>, then exodus video job edit <jobId> --version <n> --script-file <script.json>` },
    swipe: { use: SWIPE_START },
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
export function retiredVideoLine(name) {
    if (name === "swipe")
        return SWIPE_START;
    const retired = RETIRED_VIDEO_COMMANDS[name];
    const instead = retired?.use ? `Use: ${retired.use}.` : (retired?.note ?? "");
    return `exodus video ${name} was removed with the old video engine. ${instead} See: exodus video job --help`;
}
export function retiredVideoCommand(name) {
    console.error(retiredVideoLine(name));
    process.exit(1);
}

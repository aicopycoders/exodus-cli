import { outsideLine } from "./outside-text.js";
import { isRecord } from "./post-and-wait.js";
import { saveVersion } from "./picture-versions.js";
export const PICTURE_RUNS_PATH = "/api/v2/image/runs";
const quoted = (words) => `"${outsideLine(words, 160)}"`;
function pictureOf({ imageId, url, label, place, lines, costCents, from }, isVersion) {
    const changed = lines.filter(({ theirs, ours }) => theirs !== ours);
    return {
        imageId, url, label, ...(place ? { place } : {}), ...(isVersion && from ? { versionOf: from } : {}),
        about: {
            lines: changed.map(({ theirs, ours }) => `${quoted(theirs)} → ${ours === null ? "left out" : quoted(ours)}`),
            json: { madeFrom: from?.imageId ?? null, lines: changed, costCents },
        },
    };
}
function orderOf(raw) {
    const { orderId, kind, name, status, isTerminal, asked, done, error, note, costCents, images } = raw;
    return {
        orderId, name, status, isTerminal, asked, done, notes: [], costCents,
        runs: [{ runId: orderId, engine: kind === "edit" ? "edit" : "ref-match", status, asked, done, error, note }],
        images: images.map((picture) => pictureOf(picture, kind === "edit")),
    };
}
export const EDITS = {
    name: "edit", path: "/api/v2/image/edits", at: (runId) => `${PICTURE_RUNS_PATH}/${encodeURIComponent(runId)}`, result: (runId) => `exodus image result ${runId}`,
    byRequestId: false, read: orderOf, save: saveVersion, work: "Changing",
    older: "This dashboard can't change a picture from the command line yet. Change it on the dashboard for now.",
    idOf: ({ ok, data }) => ok && isRecord(data) && typeof data.runId === "string" ? data.runId : null,
};
export const LIKES = {
    ...EDITS, name: "like", path: "/api/v2/image/references", save: undefined, work: "Drawing", older: "This dashboard can't match a picture from the command line yet. Use Reference on the dashboard for now.",
};

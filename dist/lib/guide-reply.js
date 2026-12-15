import { boardText } from "./redact-links.js";
export function guideText(value) {
    return boardText(value);
}
function optional(value, clean) {
    return value === undefined ? undefined : clean(value);
}
export function guideEntry(entry, clean) {
    return {
        entryId: optional(entry.entryId, clean), kind: optional(entry.kind, clean), heading: clean(entry.heading),
        body: clean(entry.body), steps: entry.steps.map(clean), path: clean(entry.path),
        subcategory: optional(entry.subcategory, clean), timeSensitive: typeof entry.timeSensitive === "boolean" ? entry.timeSensitive : undefined,
        muxPlaybackId: entry.muxPlaybackId === null ? null : optional(entry.muxPlaybackId, clean),
        callDate: entry.callDate === null ? null : optional(entry.callDate, clean),
    };
}
export function guideTurn(turn, clean) {
    return {
        id: clean(turn.id), question: clean(turn.question), answer: optional(turn.answer, clean),
        status: optional(turn.status, clean), createdAt: typeof turn.createdAt === "number" ? turn.createdAt : undefined,
        citations: turn.citations?.map(c => ({
            id: clean(c.id), documentKey: clean(c.documentKey), documentTitle: clean(c.documentTitle),
            date: clean(c.date), section: optional(c.section, clean), speakers: c.speakers.map(clean),
            startTimestamp: optional(c.startTimestamp, clean), endTimestamp: optional(c.endTimestamp, clean),
            excerpt: clean(c.excerpt), citedText: optional(c.citedText, clean),
        })),
    };
}
export function guideRelease(release, clean) {
    return { version: clean(release.version), markdown: clean(release.markdown) };
}

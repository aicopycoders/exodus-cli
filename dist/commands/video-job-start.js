import { requireLocalPath } from "../lib/read-bytes.js";
import { one } from "./video-job-edit.js";
import { hasSwipeFlags, swipeOf } from "./video-job-swipe.js";
import { notesFault, uploadRefFault } from "../lib/video-job-flags.js";
export function jsonFile(p, name, readFile) {
    const path = one(p, name);
    if (!path)
        return undefined;
    try {
        return { value: JSON.parse(readFile(requireLocalPath(path))) };
    }
    catch (err) {
        return `--${name} could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`;
    }
}
const LINES_SHAPE = 'a song\'s lines are {"lines":[{"speaker":"SINGER","text":"..."}]}, 1 to 60 lines of at most 300 characters';
const isLine = (line) => {
    const { speaker, text } = (typeof line === "object" && line !== null ? line : {});
    return typeof speaker === "string" && speaker.trim().length > 0 && speaker.length <= 60 && typeof text === "string" && text.trim().length > 0 && text.length <= 300;
};
function scriptOf(p, choices, readFile) {
    const file = jsonFile(p, "lines-file", readFile);
    if (typeof file === "string")
        return file;
    const inChoices = typeof choices === "object" && choices !== null && "script" in choices ? choices.script : undefined;
    if (file && inChoices !== undefined)
        return "Your lines are both in --lines-file and in the choices file's script: keep one.";
    const rest = inChoices === undefined ? choices : Object.fromEntries(Object.entries(choices).filter(([key]) => key !== "script"));
    const formatChoices = rest && Object.keys(rest).length === 0 ? undefined : rest;
    const lines = file ? file.value : inChoices;
    if (lines === undefined)
        return { formatChoices };
    const list = typeof lines === "object" && lines !== null ? lines.lines : undefined;
    if (!Array.isArray(list) || list.length < 1 || list.length > 60 || !list.every(isLine))
        return `${file ? "--lines-file" : "The choices file's script"} does not read: ${LINES_SHAPE}.`;
    return { lines, formatChoices };
}
export function startOf(p, readFile) {
    const ads = ["ad-link", "ad-library", "upload", "top-ad", "competitor-ad", "video-file"].filter((name) => p.flags.has(name));
    const format = one(p, "format");
    if (ads.length + (format ? 1 : 0) !== 1) {
        return "video job prep needs one of --format <slug>, --ad-link <url>, --top-ad <id>, --competitor-ad <id>, --video-file <path>, --ad-library <id>, --upload <breakdownId>.";
    }
    const notes = one(p, "notes");
    const badNotes = notesFault(notes);
    if (badNotes)
        return badNotes;
    const picks = notes ? { notes } : {};
    if (format) {
        if (p.flags.has("actor") ||
            p.flags.has("actor-type") ||
            p.flags.has("actor-look") ||
            p.flags.has("style") ||
            p.flags.has("authority") ||
            p.flags.has("authority-preset") ||
            p.flags.has("authority-level")) {
            return "--actor, --style and --authority are for a swipe; a format start's choices go in --choices-file.";
        }
        if (hasSwipeFlags(p))
            return "--audience, --mechanism and --closeness are for a swipe (--ad-link).";
        const choices = jsonFile(p, "choices-file", readFile);
        if (typeof choices === "string")
            return choices;
        const script = scriptOf(p, choices?.value, readFile);
        if (typeof script === "string")
            return script;
        const formatChoices = choices && script.formatChoices;
        return { start: { from: "format" }, format: { id: format }, ...(formatChoices ? { formatChoices } : {}), ...(script.lines ? { script: script.lines } : {}), picks };
    }
    if (p.flags.has("choices-file"))
        return "--choices-file is for a format start: a swipe's choices go in its --swipe-file.";
    if (p.flags.has("lines-file"))
        return "--lines-file is for a song's format start: a swipe takes no lines of yours.";
    const picked = ads[0];
    const source = picked === "ad-link" || picked === "top-ad"
        ? "link"
        : picked === "competitor-ad"
            ? "ad-library"
            : picked === "video-file"
                ? "upload"
                : picked;
    const ref = one(p, picked);
    if (picked === "upload") {
        const badUpload = uploadRefFault(ref);
        if (badUpload)
            return badUpload;
    }
    const swipe = swipeOf(p, readFile);
    if (typeof swipe === "string")
        return swipe;
    return { start: { from: "ad", source, ref }, swipe, picks };
}

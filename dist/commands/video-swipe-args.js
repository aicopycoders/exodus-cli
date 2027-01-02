import { requireLocalPath } from "../lib/read-bytes.js";
import { hasPrivateText } from "../lib/redact-links.js";
import { identifier, SwipeError } from "./video-swipe-files.js";
export const sources = ["ad-link", "file", "top-ad", "saved-ad", "breakdown"];
export const guideFlags = ["guide-version", "guide-run"];
const edit = ["swipe", "at", "request"];
const flags = {
    start: ["draft", "product", ...sources, "format", "script-file", "model", "resolution", "request", "tools", "god-tier"],
    feedback: [...edit, "file", "target", "score", "time"],
    status: ["swipe"],
    price: ["swipe", "request", "max-cents", "quote", "seconds", "takes", "pictures", "voices", "voice-designs", "scores", "checks", "songs"],
    format: [...edit, "format", "god-tier", "model", "resolution"],
    approve: edit,
    save: [...edit, "file", "ref", ...guideFlags],
    import: [...edit, "file", "ref"],
    tool: [...edit, "ref", "direction-file", "design-file", "scene-file", "lines-file", "seconds", "fault", "audio", "retry-of", ...guideFlags],
    pull: ["swipe", "out"],
    finish: [...edit, "file", "ref", "allow-mix"],
};
export function isSwipeVerb(word) {
    return !!word && Object.hasOwn(flags, word);
}
export function parse(op, args, deps) {
    const count = ["save", "tool", "import"].includes(op) ? 2 : op === "approve" || op === "pull" ? 1 : 0;
    return parseInput(op, args, deps, flags[op], count, ["tools", "allow-mix"], "sheet " + op);
}
export function parseInput(op, args, deps, allowed, count, toggles = [], help = op) {
    const values = new Map();
    const words = [];
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === "--json")
            continue;
        if (!arg.startsWith("--")) {
            words.push(arg);
            continue;
        }
        const [key, inline] = arg.slice(2).split(/=(.*)/s, 2);
        if (!allowed.includes(key))
            throw new SwipeError(`Check the flags in exodus video ${help} --help.`);
        const toggle = toggles.includes(key);
        if (toggle && inline !== undefined)
            throw new SwipeError("Use --" + key + " by itself.");
        const value = toggle ? "yes" : inline ?? args[++i];
        if (!value?.trim() || (inline === undefined && value.startsWith("--")))
            throw new SwipeError(`--${key} needs a value.`);
        if (values.has(key) && key !== "ref" && key !== "format")
            throw new SwipeError(`Give --${key} only once.`);
        if (hasPrivateText(value))
            throw new SwipeError(`Remove private details from --${key}.`);
        values.set(key, [...(values.get(key) ?? []), value]);
    }
    if (count !== undefined && words.length !== count)
        throw new SwipeError(`Check the arguments in exodus video ${help} --help.`);
    const has = (key) => values.has(key);
    const required = (key) => {
        const value = values.get(key)?.[0];
        if (value === undefined)
            throw new SwipeError(`${op} needs --${key}.`);
        return value;
    };
    const id = (key) => identifier(required(key), "--" + key);
    const ids = (key) => (values.get(key) ?? []).map(value => identifier(value, "--" + key));
    const integer = (key, min, max = Number.MAX_SAFE_INTEGER) => {
        const value = required(key);
        const n = Number(value);
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < min || n > max) {
            throw new SwipeError(`Check the whole number for --${key}.`);
        }
        return n;
    };
    const text = (key) => {
        const file = required(key);
        let data;
        try {
            data = deps.readText(requireLocalPath(file));
        }
        catch {
            throw new SwipeError(`Choose an ordinary UTF-8 text file in your Exodus folder for --${key}.`);
        }
        if (!data.trim() || data.length > 40_000 || hasPrivateText(data)) {
            throw new SwipeError(`Check the text in --${key}. Use up to 40,000 characters without private details.`);
        }
        return data;
    };
    return { words, has, required, id, ids, integer, text };
}

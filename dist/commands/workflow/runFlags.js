import { requireLocalPath } from "../../lib/read-bytes.js";
export function expandInputValue(key, value, readFile) {
    if (value.startsWith("@@"))
        return value.slice(1);
    if (value.startsWith("@")) {
        const filePath = value.slice(1);
        if (!filePath) {
            throw new Error(`--input ${key}=@<file> needs a file path after "@"`);
        }
        if (!readFile) {
            throw new Error(`--input ${key}: cannot load @${filePath} here (no file access)`);
        }
        try {
            return readFile(requireLocalPath(filePath));
        }
        catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            throw new Error(`--input ${key}: could not read file "${filePath}": ${msg}`);
        }
    }
    return value;
}
export function normalizeMultiValue(value) {
    return value
        .split(",")
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
        .join(", ");
}
export function parseRawInputFlags(occurrences) {
    const inputs = {};
    for (const { flag, value } of occurrences) {
        if (flag !== "input")
            continue;
        if (!value)
            throw new Error("--input requires key=value");
        const eq = value.indexOf("=");
        if (eq <= 0)
            throw new Error(`--input must be key=value (got "${value}")`);
        const key = value.slice(0, eq).trim();
        if (!key)
            throw new Error(`--input must include a key (got "${value}")`);
        inputs[key] = value.slice(eq + 1);
    }
    return inputs;
}
export function parseInputFlags(occurrences, readFile) {
    const inputs = parseRawInputFlags(occurrences);
    for (const [key, value] of Object.entries(inputs)) {
        inputs[key] = expandInputValue(key, value, readFile);
    }
    return inputs;
}
export function rejectTerminalFlag(occurrences) {
    if (occurrences.some((o) => o.flag === "terminal")) {
        throw new Error("--terminal is no longer supported: a run now executes the whole " +
            "workflow or it doesn't start. Re-run without --terminal.");
    }
}
export function parseAutoApproveFlag(args) {
    for (const arg of args) {
        if (arg === "--auto-approve")
            return true;
        if (arg.startsWith("--auto-approve=")) {
            throw new Error("--auto-approve takes no value — pass it bare");
        }
    }
    return false;
}
export function parseRigOverridesFlag(occurrences, readFile) {
    let raw;
    for (const { flag, value } of occurrences) {
        if (flag !== "rig-overrides")
            continue;
        if (value === undefined || value.startsWith("--")) {
            throw new Error("--rig-overrides requires JSON or @path/to/file.json");
        }
        raw = value;
    }
    if (raw === undefined)
        return undefined;
    let text = raw.trim();
    if (!text)
        throw new Error("--rig-overrides requires JSON or @path/to/file.json");
    if (text.startsWith("@@")) {
        text = text.slice(1);
    }
    else if (text.startsWith("@")) {
        const filePath = text.slice(1);
        if (!filePath) {
            throw new Error("--rig-overrides @<file> needs a file path after \"@\"");
        }
        if (!readFile) {
            throw new Error(`--rig-overrides: cannot load @${filePath} here (no file access)`);
        }
        try {
            text = readFile(requireLocalPath(filePath));
        }
        catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            throw new Error(`--rig-overrides: could not read file "${filePath}": ${msg}`);
        }
    }
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`--rig-overrides is not valid JSON: ${msg}`);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("--rig-overrides must be a JSON object keyed by Image Rig node id, e.g. '{\"rig_1\":{\"lines\":{\"line_1\":{\"count\":3}}}}'");
    }
    return parsed;
}
export function parseVoicesFlag(occurrences, readFile) {
    let raw;
    for (const { flag, value } of occurrences) {
        if (flag !== "voices")
            continue;
        if (value === undefined || value.startsWith("--")) {
            throw new Error("--voices requires JSON or @path/to/voices.json");
        }
        raw = value;
    }
    if (raw === undefined)
        return undefined;
    let text = raw.trim();
    if (!text)
        throw new Error("--voices requires JSON or @path/to/voices.json");
    if (text.startsWith("@@")) {
        text = text.slice(1);
    }
    else if (text.startsWith("@")) {
        const filePath = text.slice(1);
        if (!filePath) {
            throw new Error("--voices @<file> needs a file path after \"@\"");
        }
        if (!readFile) {
            throw new Error(`--voices: cannot load @${filePath} here (no file access)`);
        }
        try {
            text = readFile(requireLocalPath(filePath));
        }
        catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            throw new Error(`--voices: could not read file "${filePath}": ${msg}`);
        }
    }
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`--voices is not valid JSON: ${msg}`);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("--voices must be a JSON object keyed by the script's speaker names, e.g. {\"HOST 1\":\"<voiceId>\"}");
    }
    return parsed;
}
export function parseVoiceTreatmentFlag(occurrences, readFile) {
    const usage = "--voice-treatment requires a treatment name, JSON, or @path/to/voice-treatment.json";
    let raw;
    for (const { flag, value } of occurrences) {
        if (flag !== "voice-treatment")
            continue;
        if (value === undefined || value.startsWith("--"))
            throw new Error(usage);
        raw = value;
    }
    if (raw === undefined)
        return undefined;
    let text = raw.trim();
    if (!text)
        throw new Error(usage);
    let fromFile = false;
    if (text.startsWith("@@")) {
        text = text.slice(1);
    }
    else if (text.startsWith("@")) {
        const filePath = text.slice(1);
        if (!filePath) {
            throw new Error("--voice-treatment @<file> needs a file path after \"@\"");
        }
        if (!readFile) {
            throw new Error(`--voice-treatment: cannot load @${filePath} here (no file access)`);
        }
        try {
            text = readFile(requireLocalPath(filePath));
        }
        catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            throw new Error(`--voice-treatment: could not read file "${filePath}": ${msg}`);
        }
        fromFile = true;
    }
    if (!fromFile && !text.startsWith("{"))
        return { path: text };
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`--voice-treatment is not valid JSON: ${msg}`);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error('--voice-treatment must be a treatment name, or a JSON object like {"path":"native-prompt","describe":{"HOST 1":"..."}}');
    }
    return parsed;
}
export function parseFillFlag(occurrences) {
    let name;
    for (const { flag, value } of occurrences) {
        if (flag !== "fill")
            continue;
        if (value === undefined || value.startsWith("--")) {
            throw new Error("--fill requires a saved fill's name");
        }
        const trimmed = value.trim();
        if (!trimmed)
            throw new Error("--fill requires a saved fill's name");
        name = trimmed;
    }
    return name;
}

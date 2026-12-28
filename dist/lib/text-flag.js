import { MemberFileError } from "./member-file.js";
import { requireLocalPath } from "./read-bytes.js";
export const isError = (v) => typeof v === "object" && v !== null && "error" in v;
export const whyNot = (error) => error instanceof MemberFileError && error.reason !== "missing" ? `. ${error.message}` : "";
export function textOf(value, flag, deps) {
    if (value === undefined)
        return undefined;
    if (typeof value !== "string" || !value.trim())
        return { error: `--${flag} needs text (or @file)` };
    if (!value.startsWith("@"))
        return value;
    if (value.startsWith("@@"))
        return value.slice(1);
    try {
        return deps.readText(requireLocalPath(value.slice(1)));
    }
    catch (error) {
        return { error: `--${flag}: can't read ${value.slice(1)}${whyNot(error)}` };
    }
}

// A flag that takes words or a file of words: `--direction "text"`, `--direction @notes.txt`.
import { MemberFileError } from "./member-file.js";
import { requireLocalPath } from "./read-bytes.js";

export const isError = (v: unknown): v is { error: string } => typeof v === "object" && v !== null && "error" in v;

/** The sentence of a file the reader refused, to follow "can't read <name>". A missing file adds nothing. */
export const whyNot = (error: unknown) => error instanceof MemberFileError && error.reason !== "missing" ? `. ${error.message}` : "";

/** A flag's text: the value itself, or a file's contents when it starts with @. `@@` sends text that starts with @. */
export function textOf(value: string | boolean | undefined, flag: string, deps: { readText: (file: string) => string }): string | undefined | { error: string } {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value.trim()) return { error: `--${flag} needs text (or @file)` };
  if (!value.startsWith("@")) return value;
  if (value.startsWith("@@")) return value.slice(1);
  try {
    return deps.readText(requireLocalPath(value.slice(1)));
  } catch (error) {
    return { error: `--${flag}: can't read ${value.slice(1)}${whyNot(error)}` };
  }
}

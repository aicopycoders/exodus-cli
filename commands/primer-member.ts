import fs from "node:fs";
import { apiGet, apiPost, type ApiResponse } from "../lib/client.js";
import { isLocalPath, readBytes } from "../lib/read-bytes.js";
import { memberError } from "../lib/crash-scrub.js";
import { memberText } from "../lib/redact-links.js";
import { terminalText } from "./brand/info.js";
import { outsideBlock, outsideLine } from "../lib/outside-text.js";

const base = "/api/v2/member/primers";
type Flags = Record<string, string | boolean>;
type Guide = { id: string; name: string; text?: string; updatedAt: number; archived: boolean; chars: number; masked?: boolean };
type Result = { brand: string; defaultId: string | null; primers?: Guide[]; primer?: Guide; duplicate?: boolean;
  summaryRefresh?: "pending"; error?: { message?: unknown } };
const refreshNote = 'The brand summary and tags were not refreshed. Runs use the old summary until you press "Refresh summary and tags" under Brand → Writing guide (/brand/writing-guide).';
class GuideError extends Error {}

export const memberHelp = `  exodus primer list --json
  exodus primer show <id> [--json]   Read the text and updatedAt for an edit
  exodus primer edit <id> --file "text.md" --expected-updated-at <updatedAt> [--json]
  exodus primer default|archive|restore <id> [--json]
  exodus primer add --no-follow-up --name <n> --file "text.md" [--json]
    These changes skip automatic refresh. An identical add returns the saved copy.`;

export function handlesGuide([action, id]: string[], flags: Flags) {
  return ["edit", "default", "archive", "restore"].includes(action) ||
    (action === "show" && id !== undefined) ||
    (["show", "list", "add"].includes(action) && !!flags.json) ||
    process.argv.slice(3).some(arg => arg.startsWith("--no-follow") || arg.startsWith("--expected-updated-at"));
}

function read(file: string | boolean) {
  try {
    if (typeof file !== "string" || !isLocalPath(file)) throw Error();
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024) throw Error();
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const current = fs.fstatSync(fd);
      if (!current.isFile() || current.nlink !== 1 || current.ino !== stat.ino ||
          current.dev !== stat.dev || current.size !== stat.size) throw Error();
      const bytes = readBytes(fd, stat.size);
      if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size)) throw Error();
      const value = new TextDecoder("utf8", { fatal: true, ignoreBOM: true }).decode(bytes);
      if (!value.trim() || value.length > 120000) throw Error();
      return value;
    } finally { fs.closeSync(fd); }
  } catch {
    throw new GuideError("Use --file with a regular local UTF-8 file up to 1 MiB containing 1 to 120,000 characters.");
  }
}

function checked(res: ApiResponse<Result>) {
  if (res.status === 404) throw new GuideError("This server does not support primer commands yet. Use Primers on the dashboard.");
  if (res.status === 409) throw new GuideError("This primer changed. Review it again with primer show <id> --json.");
  if (res.status === 401 || res.status === 403) throw new GuideError("Check your personal key and selected brand.");
  if (res.status === 400) {
    const reason = res.data?.error?.message;
    throw new GuideError(typeof reason === "string" && reason.trim() ? memberError(reason)
      : "Check the primer and fields. Restore before editing. Choose another default before archiving.");
  }
  if (!res.ok || !res.data?.brand) throw new GuideError("Check the primer list before retrying.");
  return res.data;
}

function summary({ id, name, updatedAt, archived, chars }: Guide) {
  return { id, name: memberText(name, true), updatedAt, archived, chars };
}
function label(p: Guide, defaultId: string | null) {
  const name = memberText(outsideLine(p.name), true);
  return `${terminalText(p.id)}  ${name}  updatedAt ${p.updatedAt}${p.id === defaultId ? " [default]" : ""}${
    p.archived ? " [archived]" : ""}${p.masked ? " [masked]" : ""}`;
}

export async function runGuide([action, rawId, extra]: string[], flags: Flags) {
  try {
    const add = action === "add", edit = action === "edit";
    if (!["list", "show", "add", "edit", "default", "archive", "restore"].includes(action))
      throw new GuideError("Choose a primer command. Use primer add --no-follow-up to save a new guide.");
    if (extra || ((add || action === "list") && rawId) || (!add && action !== "list" && action !== "show" && !rawId))
      throw new GuideError("Check the primer id with primer list --json.");
    if (add && (flags["follow-up"] !== false || typeof flags.name !== "string" ||
        !flags.name.trim() || flags.name.trim().length > 200))
      throw new GuideError("Use primer add --no-follow-up --name <name> --file <path> with a name up to 200 characters.");
    const stamp = flags["expected-updated-at"];
    if (edit && (typeof stamp !== "string" || !/^\d+$/.test(stamp) || !Number.isSafeInteger(Number(stamp))))
      throw new GuideError("Pass --expected-updated-at with the updatedAt you reviewed in primer show <id> --json.");
    const text = add || edit ? read(flags.file) : undefined;
    const { brand, defaultId, primers } = checked(await apiGet<Result>(base));
    if (!Array.isArray(primers)) throw new GuideError("Could not read the primer list.");
    if (action === "list") {
      const list = primers.map(summary);
      console.log(flags.json ? JSON.stringify({ ok: true, brand, defaultId, primers: list }) :
        list.map(p => label(p, defaultId)).join("\n") || "No primers saved.");
      return;
    }
    const id = rawId ?? defaultId;
    if (!add && id === null) throw new GuideError("This brand has no default primer. Check primer list --json.");
    if (!add && !primers.some(p => p.id === id)) throw new GuideError("Choose a primer id from primer list --json.");
    const input = add ? { name: flags.name, text } : edit ? { id, text, expectedUpdatedAt: Number(stamp) } : { id };
    const result = checked(await apiPost<Result>(base + "/" + action, input, { activeBrandOverride: brand }));
    const saved = result.primer;
    if (result.brand !== brand || !saved?.id || (!add && saved.id !== id) || typeof saved.text !== "string")
      throw new GuideError("Check the selected brand and primer before retrying.");
    const shown = memberText(saved.text, true);
    const primer = { ...summary(saved), text: shown, ...(saved.masked || shown !== saved.text ? { masked: true } : {}) };
    const duplicate = result.duplicate === true;
    const pending = result.summaryRefresh === "pending";
    if (flags.json) console.log(JSON.stringify({ ok: true, brand, defaultId: result.defaultId, primer,
      ...(duplicate ? { duplicate } : {}), ...(pending ? { summaryRefresh: result.summaryRefresh, refreshNote } : {}) }));
    else {
      console.log((duplicate ? "Already saved. " : "") + label(primer, result.defaultId));
      if (pending) console.log(refreshNote);
      // Redact again after marking: marking deletes control characters that could split a key in two.
      if (action === "show") console.log(memberText(outsideBlock(shown).join("\n"), true));
    }
  } catch (error) {
    const safe = error instanceof GuideError ? error.message : "Could not finish the primer command.";
    if (flags.json) console.log(JSON.stringify({ ok: false, error: safe }));
    else console.error(terminalText(safe));
    process.exitCode = 1;
  }
}

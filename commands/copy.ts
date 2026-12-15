import fs from "node:fs";
import path from "node:path";
import type { FlagOccurrence } from "../lib/args.js";
import { apiGet, apiPost, type ApiResponse } from "../lib/client.js";
import { checkFolders, readBytes } from "../lib/read-bytes.js";
import { copyDraftText, memberText, workflowText } from "../lib/redact-links.js";
import { redactEmails } from "../lib/redact-emails.js";

const base = "/api/v2/member/copy";
const usage = [
  "list   Show all your active and archived sessions and available bots",
  "open <id>   Show source, revision, messages, primer choices and attachments",
  "new [--file text] [--bot slug]   Defaults to the first bot in copy list",
  "set <id> --file text --revision <revision>   Use the revision from open",
  "archive <id>",
  "restore <id>",
  "recover <id> [--yes --revision <hash>]   Preview reopening an archived tab, then confirm with the preview hash",
  "attach <id> --file path   Upload a PNG, JPEG or WebP up to 10 MiB without reading its text",
].map(line => "exodus copy " + line.replace(/   |$/, " [--json]   ").trimEnd());
export const helpText = ["exodus copy — Manage saved Copy Editor sessions", ...usage,
  "Text files must be local UTF-8, up to 800,000 bytes. An empty file clears the source."].join("\n");
export function subcommandHelp() {
  return usage.find(line => line.split(" ")[2] === process.argv[3]) ?? null;
}

type Bot = { slug: string; name: string };
type Primer = { id: string; label: string; slug: string; source: string; isDefault: boolean };
type Session = {
  id: string; title: string; archived: boolean; botSlug: string; createdAt: number; lastTouchedAt: number;
  sourceCopy?: string; revision?: string; redacted?: boolean; primer?: Primer | null; options?: Primer[];
  chips?: { id: string; label: string; tone: string; scope: string }[];
  messages?: { role: string; body: string; chipLabel?: string; selectionExcerpt?: string; finishReason?: string; createdAt: number }[];
  attachments?: { id: string; filename: string; byteSize: number; mimeType: string; ocrStatus: string; ocrText?: string }[];
};
type Reply = { brand?: string; bots?: Bot[]; sessions?: Session[]; session?: Session; cursor?: string | null;
  attachmentId?: string; error?: { code?: string } };

// A newer server may include extra fields. Keep only the public copy fields.
function primer({ id, label, slug, source, isDefault }: Primer) {
  return { id, label, slug, source, isDefault };
}

function present(row: Session) {
  const { id, title, archived, botSlug, createdAt, lastTouchedAt } = row;
  const sourceCopy = row.sourceCopy === undefined ? undefined : copyDraftText(row.sourceCopy);
  const redacted = row.redacted || sourceCopy !== row.sourceCopy;
  return { id, title, archived, botSlug, createdAt, lastTouchedAt, sourceCopy,
    ...(redacted ? { redacted: true } : { revision: row.revision }),
    primer: row.primer && primer(row.primer), options: row.options?.map(primer),
    chips: row.chips?.map(({ id, label, tone, scope }) => ({ id, label, tone, scope })),
    messages: row.messages?.map(({ role, body, chipLabel, selectionExcerpt, finishReason, createdAt }) =>
      ({ role, body, chipLabel, selectionExcerpt, finishReason, createdAt })),
    attachments: row.attachments?.map(({ id, filename, byteSize, mimeType, ocrStatus, ocrText }) =>
      ({ id, filename, byteSize, mimeType, ocrStatus, ocrText })),
  };
}

class CopyError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

function checked({ ok, status, data }: ApiResponse<Reply>) {
  if (!ok) {
    const errors: Record<number, string> = {
      401: "Use your personal Exodus key.",
      403: "Choose a brand you manage with exodus brand use <slug>.",
      404: data?.error?.code === "NOT_FOUND" ? "Session unavailable. Check exodus copy list."
        : "This server does not support saved copy sessions yet. Use Copy Editor in the dashboard.",
      409: "Copy changed. Reopen the session and review the new text before saving.",
      413: "Choose a smaller file.",
      415: "Choose a PNG, JPEG or WebP image.",
      422: "Check the file or available bots in Copy Editor.",
      429: "Upload limit reached. Try again later.",
    };
    throw new CopyError(errors[status] ?? "Check Copy Editor before retrying.", status);
  }
  return data;
}

function local(file: string, image: boolean) {
  try {
    if (/^[\\/]{2}/.test(file.trim()) || (!path.isAbsolute(file) && URL.canParse(file.trim()))) throw Error();
    checkFolders(path.dirname(file));
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > (image ? 10 * 1024 * 1024 : 800000)) throw Error();
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const current = fs.fstatSync(fd);
      if (!current.isFile() || current.nlink !== 1 || current.dev !== stat.dev || current.ino !== stat.ino ||
          current.size !== stat.size) throw Error();
      const bytes = readBytes(fd, stat.size);
      if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size)) throw Error();
      if (image && bytes.length) return new Blob([bytes], { type: "application/octet-stream" });
      if (image) throw Error();
      const text = new TextDecoder("utf8", { fatal: true, ignoreBOM: true }).decode(bytes);
      if (copyDraftText(text) !== text) throw new CopyError("Remove private links or credentials before saving.");
      return text;
    } finally { fs.closeSync(fd); }
  } catch (e) {
    if (e instanceof CopyError) throw e;
    throw new CopyError(image ? "Use a regular local image up to 10 MiB." : "Use a regular local UTF-8 file up to 800,000 bytes.");
  }
}

async function list() {
  let page = checked(await apiGet<Reply>(base, { redirect: "error" }));
  const { brand } = page;
  const bots = page.bots?.map(({ slug, name }) => ({ slug, name }));
  const seen = new Set<string>();
  const sessions: Session[] = [];
  for (;;) {
    if (!brand || page.brand !== brand || !Array.isArray(page.sessions)) throw Error();
    sessions.push(...page.sessions.map(present));
    if (!page.cursor) return { brand, sessions, bots };
    if (seen.has(page.cursor)) throw Error();
    seen.add(page.cursor);
    page = checked(await apiGet<Reply>(base + "?cursor=" + encodeURIComponent(page.cursor), { activeBrandOverride: brand, redirect: "error" }));
  }
}

async function recover([id, ...args]: string[]) {
  const invalid = () => new CopyError("Preview with exodus copy recover <id>, then repeat with --yes --revision <hash>.");
  if (!id || id.startsWith("-") || redactEmails(id) !== id) throw invalid();
  const confirm = args.length > 0;
  let revision: string | undefined;
  if (confirm) {
    if (args.length !== 3) throw invalid();
    if (args[0] === "--yes" && args[1] === "--revision") revision = args[2];
    else if (args[0] === "--revision" && args[2] === "--yes") revision = args[1];
    if (!revision || !/^[a-f0-9]{64}$/.test(revision)) throw invalid();
  }
  const response = await apiPost<Reply & { preview: boolean; revision?: string }>(
    base + "/recover", confirm ? { id, yes: true, revision } : { id });
  if (response.status === 409) throw new CopyError("Check exodus copy list. If still archived, preview recovery again.", 409);
  if (response.status === 404 && response.data?.error?.code !== "NOT_FOUND") {
    throw new CopyError("This server does not support recovery previews. Use Recent in Copy Editor.", 404);
  }
  checked(response);
  const { brand, session, preview, revision: hash } = response.data;
  if (!brand || session?.id !== id || preview !== !confirm || session.archived !== preview) throw Error();
  // Only the recovery preview includes saved words. Ignore any extra open-session fields.
  const { title, botSlug, archived, createdAt, lastTouchedAt } = session;
  if ((createdAt !== undefined && !Number.isFinite(createdAt)) ||
      (lastTouchedAt !== undefined && !Number.isFinite(lastTouchedAt))) throw Error();
  const recoveryText = (value: string) => redactEmails(workflowText(value));
  let sourceCopy: string | undefined;
  if (preview) {
    if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash) || typeof session.sourceCopy !== "string") throw Error();
    sourceCopy = recoveryText(session.sourceCopy);
  }
  const redacted = preview && (session.redacted === true || sourceCopy !== session.sourceCopy);
  const tab = present({ id, title: recoveryText(title), botSlug: recoveryText(botSlug), archived,
    createdAt, lastTouchedAt, sourceCopy, redacted });
  return { brand: redactEmails(brand), session: tab, preview, revision: preview ? hash : undefined };
}

async function execute() {
  const [action, ...args] = process.argv.slice(3).filter(a => a !== "--json");
  const invalid = () => new CopyError("Check exodus copy --help. Saving needs --revision from exodus copy open <id>.");
  if (action === "recover") return recover(args);
  if (action === "list" && !args.length) return list();
  if (!["open", "new", "set", "archive", "restore", "attach"].includes(action)) throw invalid();
  const id = action === "new" ? undefined : args.shift();
  if (action !== "new" && (!id || id.startsWith("-"))) throw invalid();
  const input: { id?: string; botSlug?: string; revision?: string; sourceCopy?: string } = id ? { id } : {};
  let file: string | undefined;
  while (args.length) {
    const [flag, value] = args.splice(0, 2);
    if (!value || value.startsWith("--")) throw invalid();
    if (flag === "--file" && !file && ["set", "new", "attach"].includes(action)) file = value;
    else if (flag === "--bot" && action === "new" && !input.botSlug) input.botSlug = value;
    else if (flag === "--revision" && action === "set" && !input.revision) input.revision = value;
    else throw invalid();
  }
  if (action === "set" && (!input.revision || !file)) throw invalid();
  if (action === "attach") {
    if (!file || !id) throw invalid();
    const image = local(file, true);
    if (typeof image === "string") throw Error();
    const params = new URLSearchParams({ sessionId: id, filename: path.basename(file) });
    const { attachmentId } = checked(await apiPost<Reply>(base + "/attach?" + params, {}, { copyImage: image }));
    if (!attachmentId) throw Error();
    return { attachmentId };
  }
  if (file) input.sourceCopy = local(file, false) as string;
  const { brand, session } = checked(await apiPost<Reply>(base + "/" + action, input));
  if (!brand || !session?.id || (id && session.id !== id)) throw Error();
  return { brand, session: present(session) };
}

function printable(text: string) {
  return text.replace(/[^\P{Cc}\n\r\t]/gu, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

export async function run(flags: Record<string, string | boolean>, occurrences: FlagOccurrence[]) {
  try {
    const allowed = ["json", "file", "revision", "bot"];
    if (process.argv.slice(3).find(arg => arg !== "--json") === "recover") allowed.push("yes");
    if (occurrences.some(({ flag }) => !allowed.includes(flag))) {
      throw new CopyError("Check the flags with exodus copy --help.");
    }
    const result = await execute();
    // present() already checked the draft and decided whether its revision can be shown.
    const clean = (key: string, value: unknown) => typeof value === "string" && key !== "sourceCopy" ? memberText(value, true) : value;
    if (flags.json) return console.log(JSON.stringify({ ok: true, ...result }, clean));
    if ("attachmentId" in result) return console.log("Attached", JSON.stringify(result.attachmentId, clean));
    console.log("Active brand", JSON.stringify(result.brand, clean));
    if ("preview" in result) {
      console.log(result.preview ? "Preview only. Reopen this archived tab with --yes --revision " + result.revision : "Tab reopened.");
    }
    if ("sessions" in result) {
      for (const bot of result.bots ?? []) console.log("Bot", JSON.stringify(bot, clean));
      if (!result.sessions.length) console.log("No saved sessions.");
    }
    for (const row of "sessions" in result ? result.sessions : [result.session]) {
      console.log("%s  %s  %s", printable(memberText(row.id)), row.archived ? "archived" : "active", JSON.stringify(row.title, clean));
      if (row.sourceCopy !== undefined) {
        const { sourceCopy, ...details } = row;
        console.log(JSON.stringify(details, clean, 2));
        console.log("Source");
        console.log(printable(sourceCopy));
      }
    }
  } catch (cause) {
    const error = cause instanceof CopyError ? cause.message : "Could not verify the copy request. Check Copy Editor before retrying.";
    if (flags.json) console.log(JSON.stringify({ ok: false, error, status: cause instanceof CopyError ? cause.status : undefined }));
    else console.error(error);
    process.exitCode = 1;
  }
}

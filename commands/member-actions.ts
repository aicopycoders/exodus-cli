import { terminalText } from "./brand/info.js";
import { apiGet, apiPost, type ApiResponse } from "../lib/client.js";
import { memberText, workflowText } from "../lib/redact-links.js";

type Workflow = { brand: string; workflowId: string; name: string; updatedAt: string; editedAt?: string;
  revision: string; count: number; capped: boolean; deleted: boolean };
type Setup = { brand: string; changed: boolean; done: boolean; legacyChecklist?: boolean };
type Run = { id: string; kind: string; status: string; createdAt: number; error?: string;
  counts: { creatorsPlanned: number; creatorsProcessed: number; postsSeen: number; captured: number; expanded: number } };
const base = "/api/v2/member/";
const hash = /^[a-f0-9]{64}$/;
class ActionError extends Error {}

function exact(value: string) {
  if (typeof value !== "string" || !value.trim() || workflowText(memberText(value)) !== value) throw Error();
  return value;
}

function checked<T extends { brand: string }>(reply: ApiResponse<T>) {
  if (reply.status === 401) throw new ActionError("Use your personal Exodus key.");
  if (reply.status === 403) throw new ActionError("Choose a brand you manage.");
  if (reply.status === 404) throw new ActionError("This server does not support this command yet. Use the dashboard.");
  if (reply.status === 409) throw new ActionError("The workflow changed. Preview it again.");
  if (reply.status === 400) throw new ActionError("Check the selected item or setup step.");
  if (!reply.ok) throw Error();
  exact(reply.data.brand);
  return reply.data;
}

async function remove([id, ...flags]: string[]) {
  const confirm = flags.length > 0;
  const revision = flags[0] === "--yes" && flags[1] === "--revision" ? flags[2]
    : flags[0] === "--revision" && flags[2] === "--yes" ? flags[1] : undefined;
  if (!id?.trim() || id.startsWith("--") || id.length > 128 ||
      (confirm && (flags.length !== 3 || !revision || !hash.test(revision)))) {
    throw new ActionError("Use exodus workflow delete <id>, then repeat with --yes --revision <hash>.");
  }
  const input = confirm ? { workflowId: id, yes: true, revision } : { workflowId: id };
  const row = checked(await apiPost<Workflow>(base + "workflow/delete", input));
  const { brand, workflowId, count, capped, deleted } = row;
  if (exact(workflowId) !== id || typeof row.revision !== "string" || !hash.test(row.revision) || (confirm && revision !== row.revision) ||
      !Number.isSafeInteger(count) || count < 0 || typeof capped !== "boolean" || deleted !== confirm) throw Error();
  const name = workflowText(row.name);
  const updatedAt = exact(row.updatedAt);
  const editedAt = exact(row.editedAt ?? updatedAt);
  const title = JSON.stringify(name) + " (" + workflowId + "), last edited " + editedAt;
  const runs = String(count) + (capped ? "+" : "") + (count === 1 ? " run" : " runs");
  const next = deleted ? undefined : "exodus workflow delete " + workflowId + " --yes --revision " + row.revision;
  const message = (deleted ? "Deleted " : "Delete workflow ") + title + ". " + runs + " kept on the Runs board.";
  return { brand, workflowId, name, updatedAt, editedAt, count, capped, deleted, revision: row.revision, next, message };
}

async function setup(step: string, flags: string[]) {
  const yes = flags.length === 1 && flags[0] === "--yes";
  if (flags.length && !yes) throw new ActionError("Preview the setup step, then repeat with --yes.");
  const { brand, done, changed, legacyChecklist } = checked(await apiPost<Setup>(
    base + "setup/" + step, yes ? { yes } : {}, { redirect: "error" },
  ));
  if (step === "finish" && legacyChecklist === true && changed === false && typeof done === "boolean") {
    return { brand, done, changed, legacyChecklist, message: done ? "Setup is marked complete."
      : "This account uses the older checklist. You can dismiss it on the dashboard." };
  }
  if (typeof done !== "boolean" || typeof changed !== "boolean" || (changed && !yes) || (yes && !done)) throw Error();
  const drive = step === "skip-drive";
  const message = done
    ? drive ? "The Drive step is complete." : "Setup is marked complete."
    : drive ? "Skip Google Drive for this account. You can connect it later." : "Mark setup complete for this account and dismiss the checklist.";
  return { brand, done, changed, message, next: done ? undefined : "exodus setup " + step + " --yes" };
}

function summary(row: Run) {
  const { creatorsPlanned, creatorsProcessed, postsSeen, captured, expanded } = row.counts;
  const counts = { creatorsPlanned, creatorsProcessed, postsSeen, captured, expanded };
  if (!Object.values(counts).every(Number.isSafeInteger) || !Number.isFinite(row.createdAt)) throw Error();
  return { id: exact(row.id), kind: exact(row.kind), status: exact(row.status), createdAt: row.createdAt,
    counts, error: row.error && workflowText(memberText(row.error)) };
}

async function history() {
  const { brand, runs } = checked(await apiGet<{ brand: string; runs: Run[] }>(base + "hooks/scout/runs", { redirect: "error" }));
  const rows = runs.map(summary);
  const lines = rows.map(({ id, kind, status, createdAt, counts: c, error }) => {
    const creators = status === "completed" || status === "failed" ? String(c.creatorsProcessed)
      : c.creatorsProcessed + " of " + c.creatorsPlanned;
    return [id, new Date(createdAt).toISOString(), kind, status, creators + " creators", c.postsSeen + " posts seen",
      c.captured + " captured", c.expanded + " expanded", error].filter(Boolean).join(" · ");
  });
  return { brand, runs: rows, message: lines.join("\n") || "No recent Scout runs to show." };
}

export async function memberAction() {
  const args = process.argv.slice(3);
  const json = args.includes("--json");
  const words = args.filter(a => a !== "--json");
  const [action, ...rest] = words;
  const step = words.find(a => a !== "--yes");
  try {
    let result;
    if (action === "delete") result = await remove(rest);
    else if (action === "scout" && rest.length === 1 && rest[0] === "runs") result = await history();
    else if (step === "skip-drive" || step === "finish") result = await setup(step, words.filter(a => a !== step));
    else throw new ActionError("Check the command and flags.");
    if (json) console.log(JSON.stringify({ ok: true, ...result }));
    else {
      console.log(terminalText(result.brand), terminalText(result.message));
      if ("next" in result && result.next) console.log(terminalText(result.next));
    }
  } catch (cause) {
    const error = cause instanceof ActionError ? cause.message : "Could not verify the result. Check the dashboard.";
    if (json) console.log(JSON.stringify({ ok: false, error }));
    else console.error(error);
    process.exitCode = 1;
  }
}

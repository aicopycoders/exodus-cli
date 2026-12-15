import { apiGet, apiPost, type ApiResponse } from "../../lib/client.js";
import { memberText } from "../../lib/redact-links.js";

const base = "/api/v2/member/workflow/";
type Card = { starter: string; name: string; description: string };
type Folder = { brand: string; workflowId: string; updatedAt: string; folders: string[] };
class WorkflowError extends Error {
  constructor(message: string, readonly workflowId?: string) {
    super(message);
  }
}

function exact(value: string) {
  if (typeof value !== "string" || !value || memberText(value, true) !== value) throw Error();
  return value;
}

function checked<T extends { brand: string }>(reply: ApiResponse<T>) {
  if (reply.status === 404) throw new WorkflowError("This server does not support workflow organization yet. Open Workflows in the dashboard.");
  if (reply.status === 401) throw new WorkflowError("Use your personal Exodus key.");
  if (reply.status === 403) throw new WorkflowError("Choose a brand you manage.");
  if (reply.status === 409) throw new WorkflowError("The workflow changed. Check its folders before retrying.");
  const reason = (reply.data as { error?: { message?: unknown } } | undefined)?.error?.message;
  if (reply.status === 400 && typeof reason === "string" && reason.trim()) throw new WorkflowError(memberText(reason, true));
  if (!reply.ok || !reply.data?.brand) throw new WorkflowError("Check the brand, starter or workflow ID and name.");
  exact(reply.data.brand);
  return reply.data;
}

function folderResult(reply: ApiResponse<Folder>, id: string, selectedBrand?: string) {
  const { brand, workflowId, updatedAt, folders } = checked(reply);
  if (id !== workflowId || !Array.isArray(folders) || (selectedBrand && selectedBrand !== brand)) throw Error();
  return { brand, workflowId: exact(workflowId), updatedAt: exact(updatedAt), folders: folders.map(exact) };
}

async function execute([action, id, flag, value, ...extra]: string[]) {
  if (action === "starters" && id === undefined) {
    const { brand, starters } = checked(await apiGet<{ brand: string; starters: Card[] }>(base + "starters"));
    return { brand, starters: starters.map(({ starter, name, description }) => ({
      starter: exact(starter), name: memberText(name, true), description: memberText(description, true),
    })) };
  }
  if (id?.trim() && !id.startsWith("--") && !extra.length) {
    if (action === "init" && flag === "--name" && value?.trim() && !value.startsWith("--") && value.length <= 200) {
      const reply = await apiPost<{ brand: string; workflowId: string; name: string }>(
        base + "init", { starter: id, name: value });
      if (reply.status === 409) {
        const existing = reply.data?.workflowId;
        const safeId = typeof existing === "string" && /^[a-zA-Z0-9-]+$/.test(existing) ? exact(existing) : undefined;
        const next = safeId ? `Use workflow ${safeId} or choose another name.` : "Choose another name.";
        throw new WorkflowError(`This brand already has a workflow with that name. ${next}`, safeId);
      }
      const { brand, workflowId, name } = checked(reply);
      if (!workflowId || !name) throw Error();
      return { brand, workflowId: exact(workflowId), name: memberText(name, true) };
    }
    if (action === "folder" && value === undefined && flag?.trim() &&
        (flag === "--none" || (!flag.startsWith("--") && flag.trim().length <= 40))) {
      const route = base + "folder";
      const before = folderResult(await apiGet<Folder>(route + "?id=" + encodeURIComponent(id)), id);
      return folderResult(await apiPost<Folder>(route, {
        workflowId: id, folder: flag === "--none" ? null : flag,
        expectedUpdatedAt: before.updatedAt, expectedFolders: before.folders,
      }, { activeBrandOverride: before.brand }), id, before.brand);
    }
  }
  throw new WorkflowError("Check exodus workflow --help. Use up to 40 characters for folders and 200 for names.");
}

export async function organize(json: boolean) {
  try {
    const args = process.argv.slice(3).filter(arg => arg !== "--json")
      .flatMap(arg => arg.startsWith("--name=") ? ["--name", arg.slice(7)] : [arg]);
    const result = await execute(args);
    if (json) return console.log(JSON.stringify({ ok: true, ...result }));
    if ("starters" in result && result.starters) {
      for (const card of result.starters) console.log(card.starter, JSON.stringify(card.name), JSON.stringify(card.description));
    } else if ("folders" in result) {
      console.log(result.workflowId, "Folders", JSON.stringify(result.folders));
    } else {
      console.log("Workflow", result.workflowId, JSON.stringify(result.name));
    }
  } catch (cause) {
    const error = cause instanceof WorkflowError ? cause.message : "Could not finish the workflow request.";
    const workflowId = cause instanceof WorkflowError ? cause.workflowId : undefined;
    if (json) console.log(JSON.stringify({ ok: false, error, workflowId }));
    else console.error(error);
    process.exitCode = 1;
  }
}

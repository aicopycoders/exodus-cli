import { apiGet, apiPost } from "../lib/client.js";
import { memberText } from "../lib/redact-links.js";
import { terminalText } from "./brand/info.js";

type Kind = "styles" | "types";
type Item = {
  id: string;
  name: string;
  slug?: string;
  promptStatus?: "pending" | "ready" | "failed";
  sampleId?: string;
  previewId?: string;
  sourceImageId?: string;
  sourceSwipeAdId?: string;
  distillStartedAt?: number;
};
type Reply = {
  brand: string;
  items?: Item[];
  limited?: boolean;
  item?: Item;
  revision?: string;
  removed?: boolean;
  id?: string;
};

export function imageStylesHelp(kind: Kind) {
  return [
    `exodus image ${kind} list [--json]`,
    `exodus image ${kind} show <id> [--json]`,
    `exodus image ${kind} remove <id> [--yes --revision <revision>] [--json]`,
    "Run remove without flags to preview. Confirm only the revision you reviewed.",
    "Removal is permanent. Exodus also tries to delete the saved pictures.",
  ].join("\n");
}

const errors: Record<number, string> = {
  400: "Check the selected brand and item id. Preview removal before confirming.",
  401: "Use your personal Exodus key.",
  403: "Choose a brand you manage.",
  404: "This server does not support this command yet. Use the dashboard.",
  409: "The item changed. Preview the removal again.",
};
const identifier = (s: string) => typeof s === "string" && memberText(s, true) === s &&
  /^[\w-]{1,128}$/.test(s) && !s.startsWith("--");
const stamp = (s?: string) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);

function publicItem(row: Item): Item {
  const { id, name, slug, promptStatus, sampleId, previewId, sourceImageId, sourceSwipeAdId, distillStartedAt } = row;
  if (!id || !identifier(id) || (slug !== undefined && slug !== "custom:" + id) ||
      (promptStatus !== undefined && !["pending", "ready", "failed"].includes(promptStatus)) ||
      (distillStartedAt !== undefined && !Number.isFinite(distillStartedAt)) ||
      [sampleId, previewId].some(s => s !== undefined && !stamp(s)) ||
      [sourceImageId, sourceSwipeAdId].some(s => s !== undefined && !identifier(s))) {
    throw Error();
  }
  return { id, name: memberText(name, true), slug, promptStatus, sampleId, previewId,
    sourceImageId, sourceSwipeAdId, distillStartedAt };
}

function displayName(item: Item) {
  return terminalText(item.name).replace(/[\n\t]/g, " ");
}

function line(item: Item) {
  return [item.id, displayName(item), item.slug,
    item.promptStatus && "recipe " + item.promptStatus, item.sampleId && "sample " + item.sampleId,
    item.previewId && "preview " + item.previewId, item.sourceImageId && "source " + item.sourceImageId,
    item.sourceSwipeAdId && "ad " + item.sourceSwipeAdId].filter(Boolean).join("  ");
}

export async function imageStyles(kind: Kind) {
  const [action, ...args] = process.argv.slice(4);
  const json = process.argv.includes("--json");
  const print = (data: object, text: string) => console.log(json ? JSON.stringify(data) : text);
  function fail(error: string) {
    process.exitCode = 1;
    print({ ok: false, error }, error);
  }
  const usage = imageStylesHelp(kind);
  const id = action === "list" ? undefined : args.shift();
  if (!["list", "show", "remove"].includes(action) || (action !== "list" && (!id || !identifier(id)))) return fail(usage);
  const seen = new Set<string>();
  let revision: string | undefined;
  while (args.length) {
    const flag = args.shift()!;
    if (seen.has(flag)) return fail(usage);
    seen.add(flag);
    if (flag === "--json") continue;
    if (action !== "remove") return fail(usage);
    if (flag === "--revision") {
      revision = args.shift();
      if (!stamp(revision)) return fail(usage);
    } else if (flag !== "--yes") return fail(usage);
  }
  if (seen.has("--yes") !== !!revision) return fail(usage);
  const base = "/api/v2/member/image/" + kind;
  const unknown = "Could not confirm the result. Check the dashboard before retrying.";
  try {
    const response = revision
      ? await apiPost<Reply>(base + "/remove", { id, revision, yes: true })
      : await apiGet<Reply>(id ? base + "/" + action + "?id=" + id : base);
    if (!response.ok) return fail(errors[response.status] ?? unknown);
    const data = response.data;
    const { brand } = data;
    if (!brand || !identifier(brand)) return fail(unknown);
    if (revision) {
      if (data.removed !== true || data.id !== id) return fail(unknown);
      return print({ brand, id, removed: true }, `Removed ${id} from ${brand}.`);
    }
    if (action === "list") {
      const items = data.items!.map(publicItem);
      const note = data.limited ? "Showing the newest " + items.length + " only." : "";
      return print({ brand, items, ...(data.limited && { limited: true }) },
        [brand, note, ...items.map(line), !items.length && "No custom " + kind + "."].filter(Boolean).join("\n"));
    }
    const item = publicItem(data.item!);
    if (item.id !== id) return fail(unknown);
    if (action === "show") return print({ brand, item }, brand + "\n" + line(item));
    if (!stamp(data.revision)) return fail(unknown);
    const name = displayName(item);
    const message = kind === "styles"
      ? `Delete “${name}”? This style will be removed for everyone in this workspace. This cannot be undone.`
      : `Confirm delete ${name} template. Sure? This cannot be undone.`;
    const pictures = [item.sampleId && "sample", item.previewId && "preview"].filter(Boolean);
    const warning = pictures.length
      ? message + ` Exodus will also try to delete the ${pictures.join(" and ")} picture${pictures.length === 1 ? "" : "s"}.`
      : message;
    const next = `exodus image ${kind} remove ${id} --yes --revision ${data.revision}`;
    print({ brand, item, removed: false, revision: data.revision, warning, next },
      [brand, line(item), warning, "To confirm, run " + next].join("\n"));
  } catch {
    fail(unknown);
  }
}

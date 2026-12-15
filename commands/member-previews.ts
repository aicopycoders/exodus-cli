import { apiGet, getDashboardUrl } from "../lib/client.js";
import { memberPreviewText as clean } from "../lib/member-preview-text.js";
import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { terminalText } from "./brand/info.js";

export const PREVIEW_HELP = "exodus brand preview <slug> [--json]  Review deletion effects and open the dashboard to delete.";
export const EXAMPLES_HELP = "exodus ad-templates examples <id> [--shared] [--json]  Read scripts. Include all ad variations with --shared.";

type Preview = {
  slug: string; name: string; isOwner: boolean; ownerName?: string | null; ownerEmail?: string | null; ownerRole?: "admin";
  ownerMissing?: boolean; logoId: string | null; inviteCount: number; memberCount: number;
  isLastWorkspace: boolean; isTemplate?: true; effects: string;
};
type Example = {
  variation: number; sourceId: string; script: string | null; fills: { blank: string; fills: string }[];
  id?: string; brand?: string; page?: string; oneLine?: string; adLibraryUrl?: string | null;
};
type Examples = { id: string; name: string; examples: Example[] };
// One row of the output: every kind of line break in a name or a value becomes a space.
const label = (s: string) => s.replace(/[\r\n\t\u000b\u000c\u0085\u2028\u2029]/g, " ");

function previewResult(data: Preview, slug: string) {
  if (data.slug !== slug) throw Error();
  const dashboard = new URL("/brand/look", new URL(getDashboardUrl()).origin).href;
  const { isOwner, ownerRole, ownerMissing, logoId, inviteCount, memberCount, isLastWorkspace } = data;
  const isTemplate = data.isTemplate === true;
  if (typeof isOwner !== "boolean" || typeof isLastWorkspace !== "boolean"
    || (ownerMissing !== undefined && typeof ownerMissing !== "boolean")
    || (ownerRole !== undefined && ownerRole !== "admin")
    || (logoId !== null && (typeof logoId !== "string" || !/^[a-f0-9]{64}$/.test(logoId)))
    || !Number.isSafeInteger(inviteCount) || !Number.isSafeInteger(memberCount)) throw Error();
  const logoPath = logoId ? "/api/v2/member/brand/logo?slug=" + slug + "&id=" + logoId : null;
  const name = clean(data.name);
  const ownerEmail = data.ownerEmail == null ? data.ownerEmail : clean(data.ownerEmail);
  const ownerName = data.ownerName == null ? data.ownerName : clean(data.ownerName);
  const effects = clean(data.effects);
  const owner = [ownerName, ownerEmail, ownerRole].filter(Boolean).join(" · ") || (isOwner ? "You" : ownerMissing ? "Owner account missing" : "Unassigned");
  return {
    fields: { slug, name, isOwner, ownerName, ownerEmail, ownerRole, ownerMissing, logoId, logoPath, inviteCount, memberCount,
      isLastWorkspace, isTemplate, effects, dashboard },
    lines: [
      label(name) + " (" + slug + ")", "Owner: " + label(owner), "Logo: " + (logoPath ?? "None"),
      "Invites: " + inviteCount, "Assigned members: " + memberCount,
      ...(isLastWorkspace ? ["The last brand cannot be deleted."] : []),
      ...(isTemplate ? ["The brand template cannot be deleted."] : []),
      effects, "To view the logo or delete, select " + slug + " in the dashboard brand switcher: " + dashboard,
    ],
  };
}

function examplesResult(data: Examples, id: string, shared: boolean) {
  if (data.id !== id) throw Error();
  const name = clean(data.name);
  const lines = [label(name) + " (" + id + ")"];
  if (!data.examples.length) lines.push(shared ? "No variations." : "No example scripts.");
  const examples = data.examples.map(e => {
    const { variation } = e;
    if (!Number.isSafeInteger(variation)) throw Error();
    const sourceId = clean(e.sourceId);
    const script = e.script === null ? null : clean(e.script);
    const fills = e.fills.map(f => ({ blank: clean(f.blank), fills: clean(f.fills) }));
    lines.push("", "Variation " + variation + " (" + label(sourceId) + ")");
    const ad = shared ? {
      id: clean(e.id!), brand: clean(e.brand!), page: clean(e.page!), oneLine: clean(e.oneLine!),
      adLibraryUrl: typeof e.adLibraryUrl === "string" && /^https:\/\/www\.facebook\.com\/ads\/library\/\?id=\d+$/.test(e.adLibraryUrl)
        ? e.adLibraryUrl : null,
    } : undefined;
    if (ad) {
      lines.push("Ad: " + outsideLine([ad.brand, ad.page, ad.oneLine].join(" · ")));
      if (ad.adLibraryUrl) lines.push(ad.adLibraryUrl);
    }
    // The script is another brand's ad: it goes in a marked block. `--json` keeps the exact text.
    const block = outsideBlock(script);
    lines.push(...(block.length ? block : ["No script."]), ...fills.map(f => "Fill: " + outsideLine(f.blank) + " → " + outsideLine(f.fills)));
    return { variation, sourceId, script, fills, ...ad };
  });
  return { fields: { id, name, examples }, lines };
}

export async function runPreview(kind: "preview" | "examples", args: string[]) {
  const json = args.includes("--json");
  const brand = kind === "preview";
  const shared = !brand && args.includes("--shared");
  const fail = (error: string) => {
    process.exitCode = 1;
    if (json) console.log(JSON.stringify({ ok: false, error }));
    else console.error(error);
  };
  const [command, value, ...extra] = args.filter(a => a !== "--json" && !(shared && a === "--shared"));
  if (command !== kind || !value || value.startsWith("-") || value.length > 512 || clean(value) !== value || !/^[\w-]+$/.test(value) || extra.length)
    return fail(brand ? PREVIEW_HELP : EXAMPLES_HELP);
  const path = brand ? "brand/preview?slug=" + value : "ad-templates/examples?id=" + value + (shared ? "&shared=true" : "");
  try {
    const res = await apiGet<Preview | Examples | { error?: { code?: string } }>("/api/v2/member/" + path);
    if (!res.ok) {
      const code = (res.data as { error?: { code?: string } })?.error?.code;
      if (res.status === 401) return fail("Use your personal Exodus key.");
      if (res.status === 403) return fail(code === "TOP_OFF" ? "Top ads isn't available on your account." : "Choose a brand you manage.");
      if (res.status === 404) return fail(code === "TEMPLATE_NOT_FOUND" && !brand
        ? "Choose an ID from exodus ad-templates list." : "This server does not support this command yet. Use the dashboard.");
      return fail("Could not read the preview. Check your connection and account.");
    }
    const result = brand ? previewResult(res.data as Preview, value) : examplesResult(res.data as Examples, value, shared);
    console.log(json ? JSON.stringify({ ok: true, ...result.fields }) : terminalText(clean(result.lines.join("\n"))));
  } catch {
    fail("Could not read the preview. Check your connection and account.");
  }
}

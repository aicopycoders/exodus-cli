import { apiPost } from "../lib/client.js";
import { MemberFileError, readMemberText } from "../lib/member-file.js";
import { memberAdHeadline } from "../lib/member-preview-text.js";
import { isLocalPath } from "../lib/read-bytes.js";
import { redactEmails } from "../lib/redact-emails.js";
import { workflowText } from "../lib/redact-links.js";
import { terminalText } from "./brand/info.js";

export const winnerHelp = `
  exodus ads rules [account]                 Connected accounts or saved settings
  exodus ads roles <account> --file data.json  {"roles":[{"campaignId":"123","role":"testing"}]}
  exodus ads rule <account> --file data.json   {"ruleVariant":"standard"} and refresh proposals
  exodus ads queue                           Proposals and campaigns awaiting roles
  exodus ads candidates <account>            Synced ads to add by hand
  exodus ads confirm <id> | add <id>         Keep a proposal or pick a candidate
  exodus ads remove <id>                     Remove the winner mark from ads synced from Meta only
                                             The ad and its media stay in the library.
Review the preview, then repeat with --yes --revision <hash>. All accept --json.
Roles are testing, scaling or other. Rules are standard, efficiency, other (include
otherDefinition) or ignore-campaigns (include ignoredCampaignIds).`;

function settings(action: string, file: string) {
  // A network path is refused before anything looks at the disk, even for the folder the sentence names.
  if (!file || file.trim().startsWith("--") || !isLocalPath(file)) throw Error();
  const data = JSON.parse(readMemberText(file, { limit: 65536 }));
  const allowed = action === "roles" ? ["roles"] : ["ruleVariant", "otherDefinition", "ignoredCampaignIds"];
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !Object.hasOwn(data, allowed[0]) || Object.keys(data).some(key => !allowed.includes(key))) throw Error();
  return data;
}

function request(action: string, args: string[]) {
  const [id, ...rest] = args;
  if (action === "queue" || (action === "rules" && !args.length)) return args.length ? null : { action };
  if (!id?.trim() || id.startsWith("--")) return null;
  if (action === "rules" || action === "candidates") return rest.length ? null : { action, accountId: id };
  const input = action === "rule" || action === "roles"
    ? { action, accountId: id, ...settings(action, rest.shift() === "--file" ? rest.shift()! : "") }
    : { action, id };
  if (!rest.length) return input;
  if (rest.length !== 3 || !rest.includes("--yes") || !rest.includes("--revision")) return null;
  const revision = rest[rest.indexOf("--revision") + 1];
  if (!/^[a-f0-9]{64}$/.test(revision)) return null;
  return { ...input, yes: true, revision };
}

const fields = new Set(`brand accounts accountId name accountName action id items definition roles campaignId role
  updatedAt ruleVariant otherDefinition ignoredCampaignIds campaigns campaignName campaignsTruncated proposal reason
  objective adSetNames adCount proposed campaignsPending importing adsSoFar candidateLimit metricLimitPerAccount
  limitsHit campaignLimitPerAccount proposalScanLimit headline bodyText format winnerProposal metrics resultType resultLabel
  results resultsShare spend costPerResult currency instanceCount campaignCount selectionBasis flatCurve rankedBy
  asOf proposedAt change effect applied proposedCount revision`.split(/\s+/));

type Campaign = { campaignId: string; campaignName?: string; role?: string; accountName?: string; accountId?: string };
type Row = { id: string; accountName?: string; headline?: string; bodyText?: string; format?: string;
  winnerProposal?: { results: number; resultLabel: string }; metrics?: { results?: number } };
type Setting = { roles?: Campaign[]; ruleVariant?: string; otherDefinition?: string; ignoredCampaignIds?: string[] };
type Result = Partial<Row> & {
  brand: string; accounts?: { accountId: string; name: string }[]; accountId?: string;
  definition?: Setting | null; change?: Setting; campaigns?: Campaign[]; campaignsTruncated?: boolean;
  proposed?: Row[]; campaignsPending?: Campaign[]; items?: Row[]; importing?: { adsSoFar: number };
  limitsHit?: string[]; effect?: string; applied?: boolean; revision?: string; proposedCount?: number;
};

function render(result: Result) {
  const lines: string[] = [];
  function line(...parts: (string | undefined)[]) {
    lines.push(parts.filter(Boolean).join(" · "));
  }
  function setting(label: string, value: Setting) {
    if (value.ruleVariant) line(label, value.ruleVariant, value.otherDefinition, value.ignoredCampaignIds?.join(", "));
  }
  function campaign(c: Campaign) {
    line(c.accountId, c.accountName, c.campaignId, c.campaignName, c.role || "Needs a role");
  }
  function row(item: Row) {
    const proposal = item.winnerProposal;
    const metric = item.metrics?.results;
    line(item.id, item.accountName, item.headline || item.bodyText?.split("\n")[0] || item.format,
      proposal ? proposal.results + " " + proposal.resultLabel : metric !== undefined ? metric + " results" : undefined);
  }
  line(result.brand, result.accountId);
  if (result.limitsHit?.length) {
    const names = result.limitsHit.map(name => name === "syncedRows" ? "synced rows" : name);
    line("Limit reached for " + names.join(", ") + ". More entries may exist.");
  }
  if (result.accounts) {
    lines.push("Connected accounts (" + result.accounts.length + ")");
    for (const account of result.accounts) line(account.accountId, account.name);
  }
  if (result.definition === null) lines.push("No rule saved.");
  if (result.definition) setting("Current rule", result.definition);
  if (result.campaigns) {
    lines.push("Campaigns from up to 2,000 synced rows" + (result.campaignsTruncated ? " (first 200 shown)" : ""));
    result.campaigns.forEach(campaign);
  }
  if (result.importing) lines.push("Import in progress · " + result.importing.adsSoFar + " ads so far");
  if (result.proposed) {
    lines.push("Awaiting confirmation · up to 500 proposals");
    result.proposed.forEach(row);
    lines.push("Awaiting roles · up to 200 campaigns per account from 2,000 synced rows");
    result.campaignsPending?.forEach(campaign);
  }
  if (result.items) {
    lines.push("Candidates · up to 200 from 2,000 synced rows");
    result.items.forEach(row);
  }
  if (result.id) row({ ...result, id: result.id });
  if (result.change) {
    setting(result.applied ? "Saved rule" : "Proposed rule", result.change);
    result.change.roles?.forEach(campaign);
  }
  if (result.effect) line(result.applied ? "Saved" : "Preview", result.effect);
  else if (result.applied) lines.push("Saved.");
  if (result.proposedCount !== undefined) lines.push("Proposed winners · " + result.proposedCount);
  if (result.revision) lines.push("Repeat with --yes --revision " + result.revision);
  return terminalText(lines.join("\n"));
}

export async function winnerSetup(action: string) {
  if (!["rules", "rule", "roles", "queue", "candidates", "confirm", "add", "remove"].includes(action)) return false;
  const args = process.argv.slice(3);
  const json = args.includes("--json");
  const fail = (error: string) => {
    process.exitCode = 1;
    if (json) console.log(JSON.stringify({ error }));
    else console.error(error);
    return true;
  };
  const usage = "Check exodus ads --help. Use a local JSON file up to 64 KiB. Saving requires --yes --revision <hash>.";
  let input;
  try {
    const [name, ...rest] = args.filter(word => word !== "--json");
    input = name === action && request(action, rest);
    if (!input) return fail(usage);
  } catch (error) { return fail(error instanceof MemberFileError ? error.message : usage); }
  const retry = action === "remove" ? "Could not verify the winner mark. Check your winners with exodus ads winners."
    : "Check winner settings on the dashboard.";
  const syncedOnly = "The CLI can only remove winner marks from ads synced from Meta.";
  try {
    const res = await apiPost<Result>("/api/v2/member/ads/winner-setup", input, { redirect: "error" });
    if (res.status === 401) return fail("Use your personal Exodus key.");
    if (res.status === 403) return fail("Check your selected brand and feature access.");
    if (res.status === 409) return fail("The selection changed. Preview it again.");
    if (action === "remove" && res.status === 422) return fail(syncedOnly);
    if (res.status === 400) {
      const reason = (res.data as { error?: { message?: unknown } } | undefined)?.error?.message;
      const hint = "Check your rule, account, campaign or ad with exodus ads rules or queue.";
      return fail(typeof reason === "string" && reason !== "Check the account, campaign, rule or ad."
        ? terminalText(redactEmails(workflowText(reason))) + " " + hint : hint);
    }
    if (!res.ok || !res.data?.brand) return fail(retry);
    if (action === "remove" && res.data.effect !== "Remove mark and keep ad") return fail(syncedOnly);
    const safe = JSON.stringify(res.data, function (field, value) {
      if (field && !Array.isArray(this) && !fields.has(field)) return undefined;
      if (typeof value !== "string") return value;
      if (field === "headline" && !memberAdHeadline(value)) return undefined;
      return redactEmails(workflowText(value));
    });
    console.log(json ? safe : render(JSON.parse(safe)));
    return true;
  } catch { return fail(retry); }
}

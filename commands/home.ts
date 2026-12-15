import type { FlagOccurrence } from "../lib/args.js";
import { apiGet, apiPost, getDashboardUrl } from "../lib/client.js";
import { memberText } from "../lib/crash-scrub.js";
import { terminalText } from "./brand/info.js";

const setupHelp = "exodus home setup [step] [--json]  Show the checklist and dashboard address. Nothing runs.";
const dismissHelp = "exodus home dismiss <id> [--json]  Dismiss one recent failure for this brand.";
export const helpText = `exodus home — See what needs you, ideas and the next setup step

  exodus home [--search text] [--json]  Search ads, workflows and recent runs
  ${setupHelp}
  ${dismissHelp}

Use a personal key for a brand you own or manage as an admin. All three commands are free.
A + means the count may be higher. Search covers the same limited results as the dashboard.`;

export function subcommandHelp() {
  const action = process.argv[3];
  return action === "setup" ? setupHelp : action === "dismiss" ? dismissHelp : null;
}

type Step = { id: string; title: string; href: string; done: boolean };
type Row = { id: string; name: string; reason: string; stepName?: string };
type Result = {
  brand: string;
  dismissed?: string;
  setup?: { steps: Step[]; selected: Step | null; next: Step | null; dismissed: boolean };
  flags?: { canMake: boolean; topLibrary: boolean };
  counts?: Record<string, { count: number; more: boolean }>;
  ideas?: { items: { title: string; reason: string; href: string }[] };
  inbox?: {
    approvals: Row[]; failures: Row[]; metaReconnectNeeded: boolean;
    jobs?: { jobId: string; name: string; event: string }[];
    siteReads?: { readId: string; label: string }[];
    brollImports?: { importId: string; label: string }[];
  };
  search?: { ads: { id: string; title: string }[]; workflows: Row[]; runs: Row[] };
};

function links(data: Result) {
  if (!data.setup && !data.ideas) return data;
  const dashboard = new URL(getDashboardUrl());
  if (!["http:", "https:"].includes(dashboard.protocol)) throw new Error("Invalid dashboard address");
  const address = <T extends { href: string }>(item: T) => {
    if (!item.href.startsWith("/") || item.href.startsWith("//")) throw new Error("Invalid dashboard path");
    return { ...item, href: dashboard.origin + item.href };
  };
  const { setup, ideas } = data;
  return { ...data,
    setup: setup && { ...setup, steps: setup.steps.map(address),
      next: setup.next && address(setup.next), selected: setup.selected && address(setup.selected) },
    ideas: ideas && { ...ideas, items: ideas.items.map(address) },
  };
}

function lines({ brand, dismissed, setup, counts, flags, ideas, inbox, search }: Result) {
  const out = [brand];
  if (dismissed) return [...out, "Dismissed " + dismissed];
  if (counts) {
    const names: Record<string, string> = { needYou: "Need you", making: "Being made", ready: "Ready this week", winners: "Winners" };
    for (const [key, value] of Object.entries(counts)) out.push(`${names[key]}  ${value.count}${value.more ? "+" : ""}`);
  }
  if (flags) out.push(`Top ads ${flags.topLibrary ? "on" : "off"} · Make ${flags.canMake ? "on" : "off"}`);
  if (inbox) {
    if (inbox.metaReconnectNeeded) out.push("Reconnect Meta in Settings.");
    for (const row of [...inbox.approvals, ...inbox.failures]) {
      out.push([row.reason, row.name, row.stepName, row.id].filter(Boolean).join(" · "));
    }
    for (const job of inbox.jobs ?? []) out.push([job.event, job.name, job.jobId].join(" · "));
    for (const site of inbox.siteReads ?? []) out.push(site.label + " · " + site.readId);
    for (const batch of inbox.brollImports ?? []) out.push(batch.label + " · " + batch.importId);
  }
  for (const item of ideas?.items ?? []) out.push([item.title, item.reason, item.href].join(" · "));
  if (search) {
    out.push("Search results (limited to dashboard results and recent runs)");
    for (const hit of [...search.ads, ...search.workflows, ...search.runs]) {
      out.push(("title" in hit ? hit.title : hit.name) + " · " + hit.id);
    }
  }
  if (setup) {
    out.push(setup.dismissed ? "Setup dismissed" : "Setup");
    for (const step of setup.steps) out.push(`[${step.done ? "x" : " "}] ${step.id} · ${step.title}`);
    if (setup.next) out.push("Next · " + setup.next.title + " · " + setup.next.href);
    if (setup.selected && setup.selected.id !== setup.next?.id) out.push(setup.selected.title + " · " + setup.selected.href);
  }
  return out;
}

const base = "/api/v2/member/home";
function request(args: string[]) {
  const [action, value] = args;
  if (!args.length) return apiGet<Result>(base);
  if (args.length === 2 && value.trim() && !value.startsWith("--")) {
    if (action === "dismiss" && value.length <= 256) return apiPost<Result>(base + "/dismiss", { id: value });
    if (action === "--search" && value.trim().length >= 2 && value.length <= 256)
      return apiGet<Result>(base + "?search=" + encodeURIComponent(value));
  }
  if (action === "setup" && (args.length === 1 || (args.length === 2 && /^[a-z]+$/.test(value))))
    return apiGet<Result>(base + "/setup" + (value ? "?step=" + encodeURIComponent(value) : ""));
  return null;
}

export async function run(flags: Record<string, string | boolean>, occurrences: FlagOccurrence[] = []) {
  const fail = (error: string) => {
    process.exitCode = 1;
    if (flags.json) console.log(JSON.stringify({ error }));
    else console.error(error);
  };
  try {
    if (occurrences.some(({ flag }) => flag !== "json" && flag !== "search")) return fail("Use --search or --json.");
    const args = process.argv.slice(3).filter(arg => arg !== "--json")
      .flatMap(arg => arg.startsWith("--search=") ? ["--search", arg.slice("--search=".length)] : [arg]);
    const res = await request(args);
    if (!res) return fail("Use home, home --search with 2 to 256 characters, home setup [step] or home dismiss <id>.");
    if (res.status === 404) return fail("This server does not support Home yet. Open the dashboard.");
    if (res.status === 401) return fail("Use your personal Exodus key.");
    if (res.status === 403) return fail("Select a brand you own or manage as an admin.");
    if (res.status === 400) return fail("Check the failure id or setup step with exodus home.");
    if (!res.ok || !res.data?.brand || (!res.data.setup && !res.data.dismissed)) {
      return fail("Check Home on the dashboard before trying again.");
    }
    // The server scrubs too; an older or proxied server must not put a signed link on screen.
    const result = links(JSON.parse(JSON.stringify(res.data), (_field, value) =>
      typeof value === "string" ? memberText(value, true) : value) as Result);
    if (flags.json) console.log(JSON.stringify(result));
    else for (const line of lines(result)) console.log(terminalText(line).replaceAll("\n", "\\n").replaceAll("\t", "\\t"));
  } catch {
    fail("Check Home on the dashboard before trying again.");
  }
}

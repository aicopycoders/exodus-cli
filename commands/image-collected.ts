import { apiGet, apiPost, getDashboardUrl } from "../lib/client.js";
import { redactEmails } from "../lib/redact-emails.js";
import { discoveryText, memberText, publicImageLink, workflowText } from "../lib/redact-links.js";

export const collectedHelp = `exodus image collected <run-id> [--json]
List all images from one scrape, newest first. JSON includes outside image links without query strings. Open saved files from the dashboard link.`;
export const loopbackHelp = `exodus image loopback list [--json]
exodus image loopback delete <id> [--yes --revision <hash>] [--json]
List up to 15 recent analyses. Preview a deletion first. Confirmation deletes it immediately.`;

type Image = { id: string; source: string; url?: string; title?: string; createdAt: number };
type Analysis = {
  id: string;
  title: string;
  status: string;
  winnerCount: number;
  patternCount: number;
  createdAt: number;
};
type Result = { runId: string; images: Image[]; limit: number; analyses: Analysis[]; analysis: Analysis; revision: string; deleted: string };
const root = "/api/v2/member/image/";
const hash = /^[a-f0-9]{64}$/;
const validId = (id: string) => !!id && /^[a-zA-Z0-9][\w-]{0,127}$/.test(id);

const displayTitle = (value: string) => redactEmails(memberText(workflowText(value)));

function card({ id, title, status, winnerCount, patternCount, createdAt }: Analysis) {
  return { id, title: displayTitle(title), status, winnerCount, patternCount, createdAt };
}

function line(row: Analysis) {
  const title = discoveryText("title", row.title).replace(/[\p{Cc}\p{Cf}]/gu, " ");
  return `${row.id}  ${row.status}  ${row.winnerCount} winners  ${row.patternCount} patterns  ${title}`;
}

export async function collectedCommand() {
  const args = process.argv.slice(3);
  const json = args.includes("--json");
  const [command, action, ...rest] = args.filter((arg) => arg !== "--json");
  const print = (data: object, text: string) => console.log(json ? JSON.stringify(data) : text);
  function fail(error: string) {
    process.exitCode = 1;
    print({ ok: false, error }, error);
  }
  const collected = command === "collected";
  const list = !collected && action === "list";
  const id = collected ? action : (rest.shift() ?? "");
  if (list ? id || rest.length : !validId(id) || (collected ? rest.length : action !== "delete"))
    return fail(collected ? collectedHelp : loopbackHelp);

  // Only the explicit pair can turn a preview into a write. Never refresh a stale hash.
  const confirm = rest.length > 0;
  let revision = "";
  if (confirm) {
    const at = rest.indexOf("--revision");
    const value = rest[at + 1];
    const others = rest.filter((_, i) => i !== at && i !== at + 1);
    if (rest.length !== 3 || at < 0 || !hash.test(value ?? "") || others[0] !== "--yes") return fail(loopbackHelp);
    revision = value;
  }
  try {
    const path = collected ? "collected?id=" + id : list ? "loopback" : "loopback/preview?id=" + id;
    const { ok, status, data } = confirm
      ? await apiPost<Result>(root + "loopback/delete", { id, yes: true, revision })
      : await apiGet<Result>(root + path);
    if (!ok) {
      if (status === 401) return fail("Use a personal Exodus key.");
      if (status === 403) return fail("Choose a brand you manage.");
      if (status === 404)
        return fail("Check the run or recent analysis in the dashboard. This server may lack the command.");
      if (status === 409) return fail("Analysis changed or is still running. Preview the deletion again.");
      return fail("Check the brand and id in the dashboard before retrying.");
    }
    if (collected) {
      if (data.runId !== id) return fail("Check the selected scrape in the dashboard.");
      const images = data.images.map(({ id, source, url, title, createdAt }) => ({
        id,
        source,
        url: url === undefined ? undefined : publicImageLink(url),
        title: title === undefined ? undefined : displayTitle(title),
        createdAt,
      }));
      const dashboard = new URL("/runs/scraper/" + id, new URL(getDashboardUrl()).origin).href;
      return print(
        { runId: id, dashboard, images },
        [dashboard, images.length + " images", ...images.map((row) => row.id + "  " + row.source)].join("\n"),
      );
    }
    if (list) {
      const analyses = data.analyses.map(card);
      const limit = data.limit ?? 15;
      const lines = analyses.map(line).join("\n") || "No recent analyses.";
      return print({ analyses, limit }, `Recent analyses (up to ${limit})\n${lines}`);
    }
    if (confirm && data.deleted === id) return print({ deleted: id }, "Deleted analysis " + id);
    if (!confirm && data.analysis.id === id && hash.test(data.revision)) {
      const analysis = card(data.analysis);
      return print(
        { analysis, revision: data.revision },
        line(analysis) +
          "\nTo delete immediately, run exodus image loopback delete " +
          id +
          " --yes --revision " +
          data.revision,
      );
    }
    fail("Check the analysis in the dashboard before retrying.");
  } catch {
    fail("Could not verify the reply. Check the dashboard before retrying.");
  }
}

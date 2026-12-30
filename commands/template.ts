// exodus template — Fernando's Template runner (creative-suite-template).
//
// Fires the Fernando-port 5-stage Template pipeline that produces N AD_TYPE
// variations of a brief through Trigger.dev task `creative-suite-template`.
// Backend: Convex HTTP route POST /api/creative-suite-template/run (Bearer-auth).
//
// Subcommands:
//   exodus template run [flags]                  Kick off a new run
//   exodus template resume --id <runId>          Resume orphan renders (#56)
//   exodus template ad-types                     Print all AD_TYPES
//   exodus template reptile-triggers             Print the reptile triggers
//
// Notes:
// - Kickoff is fire-and-forget (--no-wait is implicit). Poll status + pull the
//   rendered image URLs with `exodus template status --id <runId>` (GET
//   /api/v2/template); live progress is also on the dashboard.
// - --ref-image is NOT supported in V1 because the Convex HTTP kickoff route
//   doesn't accept referenceImageIds. The dashboard Clerk-proxy route does,
//   but the CLI auths via Bearer only. Follow-up: add ref-image plumbing
//   to convex/http/creativeSuiteTemplate.ts.
import { apiGet, apiPost, apiPostDashboard } from "../lib/client.js";
import { formatError } from "../lib/format.js";
import { wordsOf } from "../lib/image-order-args.js";
import { liveDeps } from "../lib/image-order-live.js";
import {
  AD_TYPES,
  AD_TYPE_NAMES,
  AD_TYPE_NOTES,
  REPTILE_TRIGGERS,
  picturesEach,
} from "../lib/template-constants.js";
import { asksPrice, refusedPrice } from "../lib/price-first.js";
import { MOST, templatePrice, templateStop, type TemplateRun } from "../lib/template-price.js";
import { dashboardUrlForRun, runStatus } from "../lib/template-status.js";
import { isError } from "../lib/text-flag.js";

export const helpText = `
exodus template — Fernando's Template pipeline (${AD_TYPES.length} AD_TYPES, resume)

Usage:
  exodus template run --input "<ad brief or numbered ads>" [options]
  exodus template status --id <runId>
  exodus template resume --id <runId>       Draw what a stopped run has left (paid)
  exodus template ad-types
  exodus template reptile-triggers

Run options:
  --input "<text>"               Input ads block. One brief, or numbered list
                                  ("1. ad copy ... 2. ad copy ..."), or @file. Required.
  --mode auto|manual              Generation mode (default: auto, or manual with --quantities)
  --render-mode images|prompts    Skip render and return prompts only (default: images).
                                  The writing is paid, and has no price beforehand
  --aspect 1:1|9:16               Image aspect ratio (default: 1:1)
  --model gpt-image-2.6-sunburst|gpt-image-2.5|gpt-image-2.5-sunburst|gpt-image-2|nano-banana-pro|nano-banana-2-1
                                  Kie.ai model (default: gpt-image-2.6-sunburst)
  --realism off|realistic         Realism enforcement (default: off)
  --quantities <slug:N,slug:N>    Manual-mode per-type counts (e.g. "testimonial:3,hero:2")
  --requested-count N             Auto-mode total render target (optional)
  --price                         Only say about what it costs
  --yes                           Go ahead above $5 (the member said yes)
  --no-wait                       (default — kickoff is fire-and-forget; poll with status)

Status options:
  --id <runId>                    Template run to read back (status + render URLs)

Resume options:
  --id <runId>                    Template run id to resume (#56 orphan finalization)

Status:
  exodus template status --id <runId> prints the run status and the rendered
  image URLs (GET /api/v2/template). Live progress is also on the dashboard URL
  printed at kickoff.

Examples:
  exodus template run --input "silver-threaded grounding sheets for inflammation"
  exodus template run --input "..." --aspect 9:16 --model nano-banana-pro --realism realistic
  exodus template run --input "..." --mode manual --quantities "testimonial:3,hero:2,ugc:4"
  exodus template status --id <runId>
  exodus template resume --id <runId>
  exodus template ad-types
`.trim();

interface WhoamiResponse {
  userId: string | null;
  userEmail: string | null;
  userRole: "admin" | "member" | null;
  workspaceId: string | null;
  workspaceSlug: string | null;
}

interface TemplateRunResponse {
  runId: string;
  triggerRunId?: string;
  error?: string;
}

interface TemplateResumeResponse {
  runId: string;
  triggerRunId?: string;
  resumeCandidateCount?: number;
  error?: string;
}

// ── Subcommand: ad-types ──────────────────────────────────────────

function runAdTypes(): void {
  console.log(`AD_TYPES (${AD_TYPES.length} total):`);
  console.log("");
  for (const slug of AD_TYPES) {
    const name = AD_TYPE_NAMES[slug], note = AD_TYPE_NOTES[slug];
    console.log(`  ${slug.padEnd(28)} ${name}`);
    if (note) console.log(`  ${"".padEnd(28)} ${note}`);
  }
}

// ── Subcommand: reptile-triggers ──────────────────────────────────

function runReptileTriggers(): void {
  console.log(`REPTILE_TRIGGERS (${REPTILE_TRIGGERS.length} total):`);
  console.log("");
  for (const trigger of REPTILE_TRIGGERS) {
    console.log(`  ${trigger}`);
  }
}

// ── Flag parsing helpers ──────────────────────────────────────────

function parseQuantities(raw: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const pair of raw.split(",")) {
    const [slug, nRaw] = pair.split(":").map((s) => s.trim());
    if (!slug || !nRaw) {
      throw new Error(`Malformed --quantities entry "${pair}". Use slug:N format.`);
    }
    if (!(AD_TYPES as readonly string[]).includes(slug)) {
      throw new Error(
        `Unknown ad type "${slug}" in --quantities. Run \`exodus template ad-types\` for the full list.`,
      );
    }
    const n = parseInt(nRaw, 10);
    if (!Number.isFinite(n) || n <= 0) {
      throw new Error(`--quantities count for "${slug}" must be a positive integer (got "${nRaw}").`);
    }
    out[slug] = n;
  }
  return out;
}

// ── Subcommand: run ───────────────────────────────────────────────

async function runTemplate(flags: Record<string, string | boolean>): Promise<void> {
  const said = typeof flags["input"] === "string" ? wordsOf("input", flags["input"], liveDeps()) : undefined;
  if (isError(said)) {
    console.error(`Error: ${said.error}`);
    process.exit(1);
    return;
  }
  if (!said || said.copy.trim().length < 3) {
    console.error("Error: template run requires --input \"<text>\" (min 3 chars).");
    process.exit(1);
    return;
  }

  // Without this it would be a paid run of formats the member didn't pick.
  if (flags["quantities"] === true || Object.keys(flags).some((flag) => flag.startsWith("quantities="))) {
    console.error('Error: --quantities takes its numbers after a space, like --quantities "testimonial:3,hero:2". Nothing was made.');
    process.exit(1);
    return;
  }

  if (flags["mode"] === true || Object.keys(flags).some((flag) => flag.startsWith("mode="))) {
    console.error("Error: --mode takes its value after a space, like --mode auto or --mode manual. Nothing was made.");
    process.exit(1);
    return;
  }

  const picksFormats = typeof flags["quantities"] === "string";
  const mode = typeof flags["mode"] === "string" ? flags["mode"] : picksFormats ? "manual" : "auto";
  if (mode !== "auto" && mode !== "manual") {
    console.error(`Error: --mode must be auto | manual (got "${mode}").`);
    process.exit(1);
    return;
  }
  if (mode === "auto" && picksFormats) {
    console.error("Error: --quantities picks the formats, and --mode auto lets Exodus pick them. Leave one of the two out. Nothing was made.");
    process.exit(1);
    return;
  }

  const renderMode =
    typeof flags["render-mode"] === "string" ? flags["render-mode"] : "images";
  if (renderMode !== "images" && renderMode !== "prompts") {
    console.error(`Error: --render-mode must be images | prompts (got "${renderMode}").`);
    process.exit(1);
    return;
  }

  const aspect = typeof flags["aspect"] === "string" ? flags["aspect"] : "1:1";
  if (aspect !== "1:1" && aspect !== "9:16") {
    console.error(`Error: --aspect must be 1:1 | 9:16 (got "${aspect}").`);
    process.exit(1);
    return;
  }

  const TEMPLATE_MODELS = [
    "gpt-image-2.6-sunburst",
    "gpt-image-2.5",
    "gpt-image-2.5-sunburst",
    "gpt-image-2",
    "nano-banana-pro",
    "nano-banana-2-1",
  ];
  // Left out unless it's picked: the server knows its own usual one.
  const model = typeof flags["model"] === "string" ? flags["model"] : undefined;
  if (model !== undefined && !TEMPLATE_MODELS.includes(model)) {
    console.error(`Error: --model must be one of ${TEMPLATE_MODELS.join(" | ")} (got "${model}").`);
    process.exit(1);
    return;
  }

  const realism = typeof flags["realism"] === "string" ? flags["realism"] : "off";
  if (realism !== "off" && realism !== "realistic") {
    console.error(`Error: --realism must be off | realistic (got "${realism}").`);
    process.exit(1);
    return;
  }

  let manualQuantities: Record<string, number> | undefined;
  if (typeof flags["quantities"] === "string") {
    try {
      manualQuantities = parseQuantities(flags["quantities"]);
    } catch (e) {
      console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
      return;
    }
  }

  if (mode === "manual" && !manualQuantities) {
    console.error("Error: --mode manual requires --quantities \"slug:N,slug:N\".");
    process.exit(1);
    return;
  }

  const requestedRaw = flags["requested-count"];
  const requestedImageCount =
    typeof requestedRaw === "string" ? parseInt(requestedRaw, 10) : undefined;
  if (requestedImageCount !== undefined && (!Number.isFinite(requestedImageCount) || requestedImageCount <= 0)) {
    console.error(`Error: --requested-count must be a positive integer.`);
    process.exit(1);
    return;
  }

  const asksFor = mode === "manual" ? Object.entries(manualQuantities ?? {}).reduce((sum, [slug, count]) => sum + count * picturesEach(slug), 0) : requestedImageCount ?? 0;
  if (asksFor > MOST) {
    console.error(`One template run makes at most ${MOST} pictures, and this asks for ${asksFor}. Nothing was made.`);
    process.exit(1);
    return;
  }

  // Prompts alone never reach $5, and nothing names their price.
  if (renderMode === "prompts" && refusedPrice("Writing prompts alone")) return;

  // Resolve workspaceId + submittedBy from whoami (Bearer key → user).
  const who = await apiGet<WhoamiResponse>("/api/v2/whoami");
  if (!who.ok || !who.data.userId || !who.data.workspaceId) {
    console.error("Error: whoami failed. Check EXODUS_API_KEY and EXODUS_API_URL/CONVEX_SITE_URL.");
    console.error(formatError(who));
    process.exit(1);
    return;
  }

  const asked: TemplateRun = {
    copy: said.copy, aspect, model, requested: requestedImageCount, quantities: mode === "manual" ? manualQuantities : undefined,
    brand: { workspaceId: who.data.workspaceId, slug: who.data.workspaceSlug }, yes: flags["yes"] === true,
  };
  if (said.left) console.log(said.left);
  if (asksPrice()) {
    const { code, lines } = await templatePrice(asked, liveDeps());
    for (const line of lines) (code ? console.error : console.log)(line);
    process.exitCode = code;
    return;
  }

  const stop = renderMode === "prompts" ? null : await templateStop(asked, liveDeps());
  if (stop) {
    console.error(stop);
    process.exit(1);
    return;
  }

  const body = {
    workspaceId: who.data.workspaceId,
    submittedBy: who.data.userId,
    mode,
    renderMode,
    inputAds: said.copy,
    aspectRatio: aspect,
    ...(model ? { model } : {}),
    realismMode: realism,
    ...(requestedImageCount !== undefined ? { requestedImageCount } : {}),
    ...(manualQuantities ? { manualQuantities } : {}),
  };

  console.log(
    `Template run: brand=${who.data.workspaceSlug ?? who.data.workspaceId}, mode=${mode}, ` +
      `aspect=${aspect}, model=${model ?? "the usual one"}, realism=${realism}, render=${renderMode}`,
  );

  const res = await apiPost<TemplateRunResponse>("/api/creative-suite-template/run", body);
  if (!res.ok) {
    console.error(formatError(res));
    process.exit(1);
    return;
  }

  const { runId, triggerRunId } = res.data;
  console.log("");
  console.log(`✓ Template run started`);
  console.log(`  runId:        ${runId}`);
  if (triggerRunId) console.log(`  triggerRunId: ${triggerRunId}`);
  console.log(`  dashboard:    ${dashboardUrlForRun(runId)}`);
  console.log("");
  console.log(`Poll status + pull render URLs:  exodus template status --id ${runId}`);
}

// ── Subcommand: resume ────────────────────────────────────────────

async function runResume(flags: Record<string, string | boolean>): Promise<void> {
  const runId = typeof flags["id"] === "string" ? flags["id"] : undefined;
  if (!runId) {
    console.error("Error: template resume requires --id <runId>.");
    process.exit(1);
    return;
  }
  if (refusedPrice("Picking up a stopped run")) return;

  const res = await apiPostDashboard<TemplateResumeResponse>(
    `/api/creative-suite-template/runs/${encodeURIComponent(runId)}/resume`,
    {},
  );
  if (!res.ok) {
    console.error(formatError(res));
    process.exit(1);
    return;
  }

  const { resumeCandidateCount, triggerRunId } = res.data;
  console.log("");
  console.log(`✓ Resume enqueued`);
  console.log(`  runId:                ${runId}`);
  if (resumeCandidateCount !== undefined) {
    console.log(`  resumeCandidateCount: ${resumeCandidateCount}`);
  }
  if (triggerRunId) console.log(`  triggerRunId:         ${triggerRunId}`);
  console.log(`  dashboard:            ${dashboardUrlForRun(runId)}`);
}

// ── Entry point ───────────────────────────────────────────────────

export async function run(flags: Record<string, string | boolean>): Promise<void> {
  // Subcommand routing: bin/exodus.ts parser strips positional args, so we
  // read process.argv directly.
  // argv: ['node', 'exodus.js', 'template', '<sub>', ...]
  const sub = process.argv[3] ?? "";

  if (sub === "ad-types") {
    runAdTypes();
    return;
  }
  if (sub === "reptile-triggers") {
    runReptileTriggers();
    return;
  }
  if (sub === "resume") {
    await runResume(flags);
    return;
  }
  if (sub === "status") {
    await runStatus(flags);
    return;
  }
  if (sub === "run") {
    await runTemplate(flags);
    return;
  }

  if (!sub || sub.startsWith("--")) {
    console.error("Error: template requires a subcommand (run | resume | status | ad-types | reptile-triggers).");
    console.error("");
    console.error(helpText);
    process.exit(1);
    return;
  }

  console.error(`Error: unknown template subcommand "${sub}".`);
  console.error("");
  console.error(helpText);
  process.exit(1);
}

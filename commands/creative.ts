// exodus creative — Max's creative-suite engines (#51): native, copy-derived, ref-match.
//
// Backend: Convex HTTP route POST /api/creative-suite/run (Bearer-auth), with
// engine-specific Trigger.dev fanout. Status reads via dashboard route
// GET /api/creative-suite/runs/[id] (Bearer-auth per Max QA #34).
//
// Subcommands:
//   exodus creative native --ad "<text>" [options]
//   exodus creative copy-derived --ad "<text>" [options]
//   exodus creative ref-match --refs <id,id,...> [options]
//   exodus creative status --id <runId>
//
// Notes:
// - "swipe variance" (L1–L5) is NOT exposed as an HTTP engine in the
//   current code; engine values accepted are only native | copy-derived |
//   ref-match. If variance becomes a real engine, add a subcommand here.
// - Reference image ids must already exist in creativeSuiteImages (upload
//   via the dashboard library for now; no Bearer-capable upload route).
import {
  apiGet,
  apiGetDashboard,
  apiPost,
  getDashboardUrl,
} from "../lib/client.js";
import { displayRunStatus, formatError } from "../lib/format.js";
import { wordsOf } from "../lib/image-order-args.js";
import { liveDeps } from "../lib/image-order-live.js";
import { PICTURE_SHAPES } from "../lib/picture-change.js";
import { isError } from "../lib/text-flag.js";

export const helpText = `
exodus creative — Creative-suite engines (native, copy-derived, ref-match)

Usage:
  exodus creative native --ad "<text>" [options]
  exodus creative copy-derived --ad "<text>" [options]
  exodus creative ref-match --refs <id,id,...> [--subject "<text>"] [--objects <id,id>] [options]
  exodus creative status --id <runId>

native and copy-derived:
  --ad "<text>"             Required: the ad's words, or @file

Shared options (kickoffs):
  --variations N            Renders to generate (default: engine-specific)
  --aspect 1:1|4:5|9:16     Image aspect ratio (default: 1:1; ref-match: the reference's own, and 16:9 too)
  --name "<label>"          Custom run name (otherwise auto-generated)
  --ad-group <id>           Attach to an existing ad-group

ref-match additional options:
  --refs <id,id,...>        Required: comma-separated creativeSuiteImages ids
  --subject "<text>"        Optional subject hint
  --objects <id,id,...>     Optional object overlay image ids

Examples:
  exodus creative native --ad "grounding sheets reduce inflammation" --variations 10
  exodus creative copy-derived --ad "..." --aspect 9:16
  exodus creative ref-match --refs k57abc123,k57def456 --subject "morning routine"
  exodus creative status --id rd72e9ybakhwj0v8qkk39yntd586thbw

Note: status polling reads /api/creative-suite/runs/[id] and returns the live
run row including imageCount + isTerminal. The dashboard renders the same
data realtime via Convex subscriptions if you'd rather watch there.
`.trim();

interface WhoamiResponse {
  userId: string | null;
  workspaceId: string | null;
  workspaceSlug: string | null;
}

interface CreativeRunResponse {
  runId: string;
  triggerRunId?: string;
  error?: string;
}

interface CreativeImage {
  url: string;
  source?: string;
  cNumber?: string;
  title?: string;
  model?: string;
}

interface CreativeStatusResponse {
  _id: string;
  name?: string;
  engine?: string;
  status?: string;
  imageCount?: number;
  totalImages?: number;
  completedImages?: number;
  failedImages?: number;
  isTerminal?: boolean;
  errorMessage?: string;
  images?: CreativeImage[];
  [key: string]: unknown;
}


function flagString(flags: Record<string, string | boolean>, name: string): string | undefined {
  const v = flags[name];
  return typeof v === "string" ? v : undefined;
}

function flagInt(flags: Record<string, string | boolean>, name: string): number | undefined {
  const v = flags[name];
  if (typeof v !== "string") return undefined;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : undefined;
}

async function resolveWorkspace(): Promise<{ workspaceId: string; slug: string }> {
  const who = await apiGet<WhoamiResponse>("/api/v2/whoami");
  if (!who.ok || !who.data.workspaceId) {
    console.error("Error: whoami failed. Check EXODUS_API_KEY and EXODUS_API_URL/CONVEX_SITE_URL.");
    console.error(formatError(who));
    process.exit(1);
    throw new Error("unreachable");
  }
  return { workspaceId: who.data.workspaceId, slug: who.data.workspaceSlug ?? who.data.workspaceId };
}

function validateAspect(aspect: string, allowed: readonly string[] = ["1:1", "4:5", "9:16"]): string {
  if (!allowed.includes(aspect)) {
    console.error(`Error: --aspect must be ${allowed.join(" | ")} (got "${aspect}").`);
    process.exit(1);
    throw new Error("unreachable");
  }
  return aspect;
}

// ── Subcommand: native / copy-derived ─────────────────────────────

async function runTextEngine(
  engine: "native" | "copy-derived",
  flags: Record<string, string | boolean>,
): Promise<void> {
  const typed = flagString(flags, "ad"), said = typed === undefined ? undefined : wordsOf("ad", typed, liveDeps());
  if (isError(said)) {
    console.error(`Error: ${said.error}`);
    process.exit(1);
    return;
  }
  if (!said || said.copy.trim().length < 3) {
    console.error(`Error: creative ${engine} requires --ad "<text>" (min 3 chars).`);
    process.exit(1);
    return;
  }
  const aspect = validateAspect(flagString(flags, "aspect") ?? "1:1");
  const variations = flagInt(flags, "variations");
  const name = flagString(flags, "name");
  const adGroupId = flagString(flags, "ad-group");

  const ws = await resolveWorkspace();
  const body = {
    workspaceId: ws.workspaceId,
    engine,
    adText: said.copy,
    aspectRatio: aspect,
    ...(variations !== undefined ? { variations } : {}),
    ...(name ? { name } : {}),
    ...(adGroupId ? { adGroupId } : {}),
  };

  if (said.left) console.log(said.left);
  console.log(`Creative run: brand=${ws.slug}, engine=${engine}, aspect=${aspect}`);
  const res = await apiPost<CreativeRunResponse>("/api/creative-suite/run", body);
  if (!res.ok) {
    console.error(formatError(res));
    process.exit(1);
    return;
  }
  console.log("");
  console.log(`✓ Creative ${engine} run started`);
  console.log(`  runId:        ${res.data.runId}`);
  if (res.data.triggerRunId) console.log(`  triggerRunId: ${res.data.triggerRunId}`);
  console.log(`  dashboard:    ${getDashboardUrl()}/creative-suite/runs/${res.data.runId}`);
  console.log("");
  console.log(`Poll: exodus creative status --id ${res.data.runId}`);
}

// ── Subcommand: ref-match ─────────────────────────────────────────

async function runRefMatch(flags: Record<string, string | boolean>): Promise<void> {
  const refsRaw = flagString(flags, "refs");
  if (!refsRaw) {
    console.error("Error: creative ref-match requires --refs <id,id,...>.");
    process.exit(1);
    return;
  }
  const referenceImageIds = refsRaw.split(",").map((s) => s.trim()).filter(Boolean);
  if (referenceImageIds.length === 0) {
    console.error("Error: --refs must contain at least one non-empty id.");
    process.exit(1);
    return;
  }
  // Left out, every picture gets the shape of its own reference.
  const typed = flagString(flags, "aspect"), aspect = typed && validateAspect(typed, PICTURE_SHAPES);
  const variations = flagInt(flags, "variations");
  const subject = flagString(flags, "subject");
  const objectsRaw = flagString(flags, "objects");
  const objectImageIds = objectsRaw
    ? objectsRaw.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  const name = flagString(flags, "name");
  const adGroupId = flagString(flags, "ad-group");

  const ws = await resolveWorkspace();
  const body = {
    workspaceId: ws.workspaceId,
    engine: "ref-match",
    referenceImageIds,
    ...(aspect ? { aspectRatio: aspect } : {}),
    ...(variations !== undefined ? { variations } : {}),
    ...(subject ? { subject } : {}),
    ...(objectImageIds && objectImageIds.length > 0 ? { objectImageIds } : {}),
    ...(name ? { name } : {}),
    ...(adGroupId ? { adGroupId } : {}),
  };

  console.log(
    `Creative run: brand=${ws.slug}, engine=ref-match,${aspect ? ` aspect=${aspect},` : ""} refs=${referenceImageIds.length}`,
  );
  const res = await apiPost<CreativeRunResponse>("/api/creative-suite/run", body);
  if (!res.ok) {
    console.error(formatError(res));
    process.exit(1);
    return;
  }
  console.log("");
  console.log(`✓ Creative ref-match run started`);
  console.log(`  runId:        ${res.data.runId}`);
  if (res.data.triggerRunId) console.log(`  triggerRunId: ${res.data.triggerRunId}`);
  console.log(`  dashboard:    ${getDashboardUrl()}/creative-suite/runs/${res.data.runId}`);
}

// ── Subcommand: status ────────────────────────────────────────────

async function runStatus(flags: Record<string, string | boolean>): Promise<void> {
  const runId = flagString(flags, "id");
  if (!runId) {
    console.error("Error: creative status requires --id <runId>.");
    process.exit(1);
    return;
  }
  // Status route lives on the Next.js dashboard, not Convex HTTP. Bearer-auth
  // landed via Max QA #34. apiGetDashboard sends X-Active-Brand alongside the
  // Bearer key (DEV-1): without it the server can't resolve the run's brand
  // and brand-scoped reads come back 403.
  const res = await apiGetDashboard<CreativeStatusResponse & { error?: string }>(
    `/api/creative-suite/runs/${encodeURIComponent(runId)}`,
  );
  if (!res.ok) {
    const errMsg = res.data.error ?? `HTTP ${res.status}`;
    console.error(`Error: ${errMsg}`);
    process.exit(1);
    return;
  }
  const d = res.data;
  console.log(`runId:        ${d._id}`);
  if (d.name) console.log(`name:         ${d.name}`);
  if (d.engine) console.log(`engine:       ${d.engine}`);
  console.log(
    `status:       ${displayRunStatus(d.status, "—")}${d.isTerminal ? " (terminal)" : ""}`,
  );
  if (d.completedImages !== undefined || d.totalImages !== undefined) {
    console.log(`progress:     ${d.completedImages ?? 0} / ${d.totalImages ?? "?"} completed${
      d.failedImages ? `, ${d.failedImages} failed` : ""
    }`);
  } else if (d.imageCount !== undefined && (!d.images || d.images.length === 0)) {
    console.log(`images:       ${d.imageCount}`);
  }
  if (d.errorMessage) console.log(`error:        ${d.errorMessage}`);
  printImageUrls(d.images);
  console.log(`dashboard:    ${getDashboardUrl()}/creative-suite/runs/${runId}`);
}

/** Print rendered image URLs (with a short label) so the run output is
 *  retrievable from the CLI, not just countable (#323). */
export function formatImageLines(images: CreativeImage[] | undefined): string[] {
  if (!images || images.length === 0) return [];
  const lines = [`images:       ${images.length} (URLs below)`];
  images.forEach((im, i) => {
    const label = [im.cNumber, im.source].filter(Boolean).join(" · ");
    lines.push(`  ${String(i + 1).padStart(2)}. ${im.url}${label ? `   (${label})` : ""}`);
  });
  return lines;
}

function printImageUrls(images: CreativeImage[] | undefined): void {
  for (const line of formatImageLines(images)) console.log(line);
}

// ── Entry point ───────────────────────────────────────────────────

export async function run(flags: Record<string, string | boolean>): Promise<void> {
  const sub = process.argv[3] ?? "";

  if (sub === "native") {
    await runTextEngine("native", flags);
    return;
  }
  if (sub === "copy-derived") {
    await runTextEngine("copy-derived", flags);
    return;
  }
  if (sub === "ref-match") {
    await runRefMatch(flags);
    return;
  }
  if (sub === "status") {
    await runStatus(flags);
    return;
  }

  if (sub && !sub.startsWith("--")) {
    console.error(`Error: unknown creative subcommand "${sub}".`);
  } else {
    console.error("Error: creative requires a subcommand (native | copy-derived | ref-match | status).");
  }
  console.error("");
  console.error(helpText);
  process.exit(1);
}

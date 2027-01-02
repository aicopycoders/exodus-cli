/** The agent runs one command at a time. The server owns the budget, active versions and approval gates. */
import { tier, layers } from "../lib/god-tier.js";
import path from "node:path";
import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { requireLocalPath } from "../lib/read-bytes.js";
import { memberText } from "../lib/redact-links.js";
import { telemetryOptOut } from "../lib/telemetry.js";
import { adLinkOf } from "./video-job-ad.js";
import type { FlowResult } from "./video-job-deps.js";
import { money } from "./video-job-quote.js";
import { assetPath, checked, SWIPE_PATH, SwipeError, upload, type SwipeDeps } from "./video-swipe-files.js";
import { identifier, reviewFields, feedbackInput, feedbackLabel, guideFields, type ReviewFields } from "./video-swipe-files.js";
import { providerNotice, modelNames, models, resolutions, checkResolution, renderer, directedFields, type DirectedFields } from "./video-swipe-files.js";

import { copyLines, sheetCopy, type SheetCopy } from "./script-sheet.js";
import { isSwipeVerb, parse, sources, type Input, type Verb } from "./video-swipe-args.js";

export type { SwipeDeps };

export async function start(p: Input, deps: SwipeDeps, requestId: string, formats: string[]) {
  const scriptOnly = p.has("script-file");
  const mode = scriptOnly ? "locked" : !p.has("draft") && !sources.some(p.has) ? "scratch" : "reference";
  const { model, resolution } = renderer(p);
  if (p.has("draft") === p.has("product")) throw new SwipeError("Choose either --draft or --product.");
  const choice = p.has("draft") ? { draftId: p.id("draft") } : { productId: p.id("product") };
  const picked = sources.filter(p.has);
  const sourceCount = Number(p.has("draft") && !p.has("file")) + picked.length;
  if (sourceCount !== (mode === "scratch" || scriptOnly ? 0 : 1)) {
    throw new SwipeError("Choose one reference ad, or omit the ad for a new film.");
  }
  const script = mode === "locked" ? { script: p.text("script-file") } : {};
  const base = { op: "start", requestId, ...choice, mode, formats, ...script,
    tools: true,
    ...(model && { model }), ...(resolution && { resolution }) };
  switch (picked[0]) {
    case "ad-link": {
      const link = adLinkOf(p.required("ad-link"));
      if (!("link" in link) || link.link.length > 2000) throw new SwipeError("Give the whole ad link with --ad-link.");
      return { ...base, ad: { from: "link", url: link.link } };
    }
    case "file": {
      const file = p.required("file");
      const fileName = path.basename(file);
      if (fileName.length > 400) throw new SwipeError("Choose a shorter file name.");
      return { ...base, ad: { from: "file", fileName, ...await upload(file, "ad", deps) } };
    }
    case "top-ad": return { ...base, ad: { from: "top-ad", sourceId: p.id("top-ad") } };
    case "saved-ad": return { ...base, ad: { from: "saved-ad", swipeAdId: p.id("saved-ad") } };
    case "breakdown": return { ...base, ad: { from: "breakdown", breakdownId: p.id("breakdown") } };
    default: return base;
  }
}

async function bodyFor(op: Exclude<Verb, "pull">, p: Input, deps: SwipeDeps) {
  if (op === "status") return { op, swipeId: p.id("swipe") };
  const requestId = p.id("request");
  const preset = p.has("god-tier") && tier(p.required("god-tier"));
  if (preset === undefined) throw new SwipeError("Choose --god-tier 1 to 16.");
  const formats = layers(preset ? preset.ids : [], p.ids("format"));
  if (formats.length > 12) throw new SwipeError("Choose up to 12 formats.");
  if (op === "start") return start(p, deps, requestId, formats);
  const swipeId = p.id("swipe");
  if (op === "price") {
    if (["seconds", "takes", "pictures", "voices", "voice-designs", "scores", "checks", "songs"].some(p.has)) {
      if (p.has("quote") || p.has("max-cents")) throw new SwipeError("Ask for a price separately from accepting it.");
      return { op, swipeId, requestId, scope: {
        seconds: p.integer("seconds", 0, 600), takes: p.integer("takes", 0, 150),
        pictures: p.integer("pictures", 0, 150), voices: p.integer("voices", 0, 150),
        ...(p.has("checks") && { checks: p.integer("checks", 0, 150) }),
        ...(p.has("songs") && { songs: p.integer("songs", 0, 1) }),
        ...(p.has("scores") && { scores: p.integer("scores", 0, 32) }),
        ...(p.has("voice-designs") && { designs: p.integer("voice-designs", 0, 150) }),
      } };
    }
    if (p.has("quote") === p.has("max-cents")) throw new SwipeError("Use --max-cents to get a price or --quote to accept it.");
    return { op, swipeId, requestId, ...(p.has("quote") ? { quoteId: p.id("quote") } : { maxCents: p.integer("max-cents", 1) }) };
  }
  const base = { op, swipeId, requestId, at: p.integer("at", 0) };
  if (op === "feedback") return { ...base, text: p.text("file"), ...feedbackInput(p) };
  if (op === "format") {
    if (p.has("model") || p.has("resolution")) {
      const selection = renderer(p);
      if (formats.length || selection.model === "auto" || !selection.resolution) throw new SwipeError("Give an explicit --model and --resolution separately from --format.");
      return { ...base, formats, renderer: selection };
    }
    if (!formats.length) throw new SwipeError("Choose at least one --format.");
    return { ...base, formats };
  }
  const [kind, label] = p.words;
  if (op === "approve") {
    if (!["idea", "script", "preview", "film"].includes(kind)) throw new SwipeError("Choose idea, script, preview or film to approve.");
    return { ...base, stage: kind };
  }
  const refs = p.ids("ref");
  if (refs.length > 150) throw new SwipeError("Choose up to 150 references.");
  if (op === "finish") return { ...base, refs, ...(p.has("allow-mix") && { allowMix: true }), ...await upload(p.required("file"), "film", deps) };
  const name = identifier(label, "name");
  if (op === "import") {
    if (kind === "proxy") {
      if (refs.length) throw new SwipeError("Name the video after proxy and omit --ref.");
      return { ...base, kind, name, refs, ...await upload(p.required("file"), kind, deps) };
    }
    if (kind === "source" && name === "original" && !refs.length && base.at === 0) {
      return { ...base, kind, name, refs, ...await upload(p.required("file"), "source", deps) };
    }
    if (kind !== "clip" && kind !== "picture" && kind !== "voice") {
      throw new SwipeError("Choose clip, picture, voice, proxy or source original to import.");
    }
    return { ...base, kind, name, refs, ...await upload(p.required("file"), kind, deps) };
  }
  if (op === "save") {
    const kinds = ["read", "idea", "script", "plan", "edit", "check", "review", "timing"];
    if (!kinds.includes(kind)) throw new SwipeError(`Choose a text kind to save: ${kinds.join(", ")}.`);
    if (kind === "timing" && refs.length !== 1) throw new SwipeError("Select exactly one original song with --ref.");
    let text = p.text("file");
    if (kind === "edit" && telemetryOptOut()) {
      try {
        const edit = JSON.parse(text);
        if (edit && typeof edit === "object" && ("sha256" in edit || "cues" in edit)) {
          delete edit.sha256;
          delete edit.cues;
          text = JSON.stringify(edit);
        }
      } catch { /* Plain text edits pass through unchanged. */ }
    }
    return { ...base, kind, name, refs, text, ...guideFields(p) };
  }
  if (kind === "read") throw new SwipeError("Analyze the reference locally with your agent, then use exodus video sheet save read. No order was sent.");
  if (!["actor", "location", "picture", "voice", "song", "clip", "check"].includes(kind)) {
    throw new SwipeError("Choose a tool in exodus video guide.");
  }
  if (kind === "clip" && !p.has("seconds")) throw new SwipeError("A clip needs --seconds.");
  if (p.has("audio") && (p.required("audio") !== (kind === "song" ? "instrumental" : kind === "clip" ? "silent" : "") || p.has("lines-file"))) {
    throw new SwipeError("Use --audio silent for clips or --audio instrumental for songs. Leave out --lines-file.");
  }
  if (kind === "check" && !refs.length) throw new SwipeError("Choose what to check with --ref.");
  if (p.has("fault") && p.required("fault").length > 500) throw new SwipeError("Describe the fault in up to 500 characters.");
  const scene = p.has("scene-file"), design = p.has("design-file");
  if (design && (kind !== "voice" || p.has("direction-file") || scene)) throw new SwipeError("Use --design-file alone for a voice.");
  if (scene && (p.has("direction-file") || !["picture", "clip"].includes(kind))) throw new SwipeError("Use --scene-file alone for a picture or clip.");
  const order = {
    ...guideFields(p),
    ...(["actor", "location"].includes(kind) ? { tool: "picture", subject: kind } : { tool: kind }), name, refs, direction: p.text(design ? "design-file" : scene ? "scene-file" : "direction-file"), ...(scene && { scene: true }), ...(design && { design: true }),
    ...(p.has("audio") && (kind === "song" ? { instrumental: true } : { silent: true })),
    ...(p.has("lines-file") && { lines: p.text("lines-file") }),
    ...(p.has("seconds") && { seconds: p.integer("seconds", 1, 600) }),
    ...(p.has("retry-of") && { retryOf: p.id("retry-of") }),
    ...(p.has("fault") && { fault: p.required("fault") }),
  };
  return { ...base, order };
}
// The CLI ships independently of the server. Keep an explicit list of the fields it can show.
type Picks = { styleId?: string; typeId?: string };
export function pickIds(order?: Picks) {
  return { ...(order?.styleId && { styleId: identifier(order.styleId, "style") }),
    ...(order?.typeId && { typeId: identifier(order.typeId, "actor type") }) };
}
export function pickLabel(order: Picks) {
  return [order.styleId, order.typeId].filter(Boolean).map(id => " · " + id).join("");
}
export interface Result extends DirectedFields {
  job: ReviewFields & {
    id: string; product: string; mode: string; formats: string[]; reference?: string; revision: number;
    render?: { model: keyof typeof modelNames; resolution: typeof resolutions[number]; tools?: true };
    script?: string; scriptApproved: boolean; previewApproved: boolean; voiceRoles?: true;
    artifacts: { styleId?: string; typeId?: string; copy?: SheetCopy; id: string; kind: string; name: string; version: number; refs: string[]; instrumental?: true; text?: string; url?: string; state?: string }[];
  };
  budget: { maxCents: number; approved: boolean; spentCents: number; estimatedVoiceCents?: number; heldCents: number; remainingCents: number };
  filmRates?: {perClipCents:number;perSecondCents:number};
  generation?: "on" | "off"; voiceDesign?: "on" | "off";
  problems?: {id:string;reason:string}[];
  pending: { styleId?: string; typeId?: string; id: string; kind: string; name: string }[];
  page: string; quoteId?: string; expiresAt?: number; estimateCents?: number; additionalCents?: number;
}

export function publicView(result: Result): Result {
  const { job, quoteId, expiresAt } = result;
  const { id, revision, formats, mode, render, scriptApproved, previewApproved } = job;
  const { maxCents, approved, spentCents, heldCents, remainingCents, estimatedVoiceCents = 0 } = result.budget;
  const counts = [revision, maxCents, spentCents, heldCents, remainingCents, estimatedVoiceCents, spentCents - estimatedVoiceCents];
  if (result.additionalCents !== undefined) counts.push(result.additionalCents, result.additionalCents - 1, maxCents + result.additionalCents);
  if (result.estimateCents !== undefined) counts.push(result.estimateCents, maxCents - result.estimateCents);
  if (render !== undefined && (!models.includes(render?.model) || !resolutions.includes(render?.resolution))) {
    throw new SwipeError("Could not verify the video model and resolution. Check status before continuing.");
  }
  if (render) checkResolution(render.model, render.resolution);
  if (counts.some(n => !Number.isSafeInteger(n) || n < 0) || result.page !== "/swipe/" + id ||
      typeof approved !== "boolean" || typeof scriptApproved !== "boolean" || typeof previewApproved !== "boolean") {
    throw new SwipeError("The reply was incomplete. Check status before continuing.");
  }
  const clean = (s: string) => identifier(s, "the swipe");
  return {
    job: {
      id: clean(id), revision, product: memberText(job.product), mode: clean(mode), formats: formats.map(clean),
      ...(render && { render: { model: render.model, resolution: render.resolution,
        ...(render.tools && { tools: true as const }),
      } }),
      ...(job.reference !== undefined && { reference: memberText(job.reference) }),
      ...(job.script !== undefined && { script: memberText(job.script, true) }),
      scriptApproved, previewApproved,
      ...(job.voiceRoles === true && { voiceRoles: true as const }),
      ...reviewFields(job),
      artifacts: job.artifacts.map(a => ({
        ...pickIds(a), id: clean(a.id), kind: clean(a.kind), name: clean(a.name), version: a.version, refs: a.refs.map(clean),
        ...(a.state && ["current", "earlier", "made with the earlier version"].includes(a.state) && { state: a.state }),
        ...(a.instrumental === true && { instrumental: true as const }),
        ...(a.kind === "script" && a.copy && { copy: sheetCopy(a.copy) }),
        ...(a.text !== undefined && { text: memberText(a.text, true) }),
        ...(a.url && { url: assetPath(id, a.id) }),
      })),
    },
    budget: { maxCents, approved, spentCents, heldCents, remainingCents, ...(estimatedVoiceCents && { estimatedVoiceCents }) },
    ...(render?.tools && directedFields(result)),
    ...((result.voiceDesign === "on" || result.voiceDesign === "off") && { voiceDesign: result.voiceDesign }),
    ...(result.estimateCents !== undefined && { estimateCents: result.estimateCents }),
    ...(["on", "off"].some(value => value === result.generation) && { generation: result.generation }),
    ...(result.filmRates && Number.isSafeInteger(result.filmRates.perClipCents) && Number.isSafeInteger(result.filmRates.perSecondCents) && {
      filmRates:{perClipCents:result.filmRates.perClipCents,perSecondCents:result.filmRates.perSecondCents},
    }),
    ...(result.problems?.length?{problems:result.problems.map(p=>({id:memberText(p.id),reason:memberText(p.reason)}))}:{}),
    pending: result.pending.map(a => ({ ...pickIds(a), id: clean(a.id), kind: clean(a.kind), name: clean(a.name) })),
    page: result.page,
    ...(quoteId && (!approved || result.additionalCents) && { quoteId: clean(quoteId), expiresAt }),
    ...(result.additionalCents && { additionalCents: result.additionalCents }),
  };
}

function show({ job, budget, pending, page, quoteId, problems, generation, voiceDesign, plannedCents, additionalCents, brief, feedback }: Result) {
  const lines = [
    `Swipe ${job.id} · revision ${job.revision} · ${outsideLine(job.product)} · ${page}`,
    `Script ${job.scriptApproved ? "approved" : "open"} · preview ${job.previewApproved ? "approved" : "open"}`,
    `Spent ${money(budget.spentCents - (budget.estimatedVoiceCents ?? 0))} · held ${money(budget.heldCents)} · remaining ${money(budget.remainingCents)}`,
  ];
  if (budget.estimatedVoiceCents) lines.push(money(budget.estimatedVoiceCents) + " estimated for voice design, awaiting the bill.");
  if (job.render) lines.push(`Video model ${modelNames[job.render.model]} · ${job.render.resolution}`);
  if (brief) lines.push(...outsideBlock(brief));
  if (job.ideaApproved) lines.push(`Idea v${job.ideaApproved.version} approved`);
  if (job.filmApproved) lines.push(`Film v${job.filmApproved.version} approved`);
  for (const note of feedback ?? []) lines.push(feedbackLabel(note), ...outsideBlock(note.text));
  if (generation === "on") lines.push("Generation is on. Opus 5.5 casts actors and designs locations. " + providerNotice);
  if (voiceDesign) lines.push("Voice design is " + voiceDesign + ".");
  if (generation === "off") lines.push("Generation is off. Check video access for this account.");
  if (plannedCents !== undefined) lines.push("Planned · " + (plannedCents === null ? "no current price" : "about " + money(plannedCents)));
  if (budget.maxCents) lines.push(`Spending limit ${money(budget.maxCents)} (${budget.approved ? "approved" : "awaiting approval"}).`);
  if (additionalCents) lines.push(`Limit increase ${money(additionalCents)}. New limit if approved: ${money(budget.maxCents + additionalCents)}.`);
  if (quoteId) {
    lines.push("If the member's yes in chat covers this total, run the next command. Otherwise ask first.",
      `exodus video sheet limit --sheet ${job.id} --quote ${quoteId}`);
  }
  for(const p of problems??[]) lines.push(p.id+" · "+p.reason);
  for (const order of pending) lines.push(`Pending ${order.kind} ${order.name} · ${order.id}` + pickLabel(order));
  for (const a of [...job.artifacts, ...(job.ideas ?? [])]) {
    lines.push(`${a.kind} ${a.name} v${a.version} · ${a.id}` + ("styleId" in a || "typeId" in a ? pickLabel(a) : "") + ("state" in a && a.state ? " · " + a.state : ""));
    if ("copy" in a && a.copy) lines.push(...copyLines(a.copy));
    else if (a.text) lines.push(...outsideBlock(a.text));
    if (a.url) lines.push(`exodus video sheet pull ${a.id} --sheet ${job.id} --out <new-file>`);
  }
  return lines;
}
/** Shared sheet operations and offline rehearsals. */
export async function swipeCommand(args: readonly string[], deps: SwipeDeps): Promise<FlowResult> {
  const [op, ...rest] = args;
  const json = args.includes("--json");
  try {
    if (!isSwipeVerb(op)) throw new SwipeError("Choose a command in exodus video sheet --help.");
    const p = parse(op, rest, deps);
    if (op === "pull") {
      const id = identifier(p.words[0], "the file");
      const out = requireLocalPath(p.required("out"));
      await deps.pull(assetPath(p.id("swipe"), id), out);
      return { code: 0, lines: [json ? JSON.stringify({ ok: true, id, out }) : `Saved ${outsideLine(out)}`] };
    }
    const body = await bodyFor(op, p, deps);
    const data = checked(await deps.post(SWIPE_PATH, body));
    const view = publicView(data as Result);
    if (deps.dashboardUrl) view.page = deps.dashboardUrl.replace(/\/+$/, "") + view.page;
    return { code: 0, lines: json ? [JSON.stringify({ ok: true, ...view })] : show(view) };
  } catch (e) {
    const error = e instanceof SwipeError ? e.message : "Could not complete the command. Check local files and read status before retrying.";
    return { code: 1, lines: [json ? JSON.stringify({ ok: false, error, ...(e instanceof SwipeError && e.code && { code: e.code }) }) : outsideLine(error)] };
  }
}

/** Workflow CLI bots catalog formatters and flow. Moved from exodus/commands/workflow.ts. */
import type { CatalogBot, WorkflowCatalog } from "./catalogTypes.js";
import { type WorkflowRunDeps, type FlowResult, CATALOG_PATH } from "./deps.js";
import { asErrorResult } from "./shared.js";

// ── bot catalog rendering (#507) ──────────────────────────────────────────

function formatBotVocabulary(catalog: WorkflowCatalog): string {
  const v = catalog.vocabulary;
  const lines: string[] = [];
  lines.push("Vocabulary:");
  lines.push(`  node kinds:    ${v.nodeKinds.join(", ")}`);
  lines.push(`  brief sources: ${v.briefSources.join(", ")}`);
  lines.push(`  primer kinds:  ${v.primerKinds.join(", ")}`);
  // #1258: tolerant read — a pre-#1258 server omits the lanes.
  if (v.primerAwarenessLanes?.length) {
    lines.push(
      `  body primer awareness lanes (config.primerAwareness, body kind only): ${v.primerAwarenessLanes.join(", ")}`,
    );
  }
  lines.push(`  image models:  ${v.imageModels.join(", ")}`);
  lines.push(`  aspect ratios: ${v.aspectRatios.join(", ")}`);
  lines.push(
    `  custom bot:    set a bot node's slug to "${catalog.customBot.slug}" and ` +
      `config.${catalog.customBot.configKey}=<genesis-slug> to reach any bot not listed here.`,
  );
  lines.push(
    `  prompt bot:    set a bot node's slug to "${catalog.promptBot.slug}" and ` +
      `config.${catalog.promptBot.configKey}=<your instructions> — the prompt IS the bot ` +
      "(runs on the workspace's own LLM key, not Genesis).",
  );
  return lines.join("\n");
}

export function formatBotsList(
  catalog: WorkflowCatalog,
  category?: string,
): string {
  const bots = category
    ? catalog.bots.filter((b) => b.category === category)
    : catalog.bots;
  if (bots.length === 0) {
    const known = catalog.vocabulary.categories.map((c) => c.id).join(", ");
    return category
      ? `No bots in category "${category}". Known categories: ${known}`
      : "No bots in the catalog.";
  }

  const lines: string[] = [];
  let currentCategory: string | null = null;
  for (const bot of bots) {
    if (bot.category !== currentCategory) {
      if (currentCategory !== null) lines.push("");
      lines.push(`${bot.categoryLabel} (${bot.category})`);
      currentCategory = bot.category;
    }
    lines.push(`  ${bot.slug} — ${bot.blurb}`);
  }

  if (!category) {
    lines.push("");
    lines.push(formatBotVocabulary(catalog));
  }
  return lines.join("\n");
}

export function formatBotDetail(bot: CatalogBot): string {
  const lines: string[] = [];
  lines.push(`${bot.name}  (slug: ${bot.slug})`);
  lines.push(`category:    ${bot.categoryLabel} (${bot.category})`);
  lines.push(`blurb:       ${bot.blurb}`);
  lines.push(`outputType:  ${bot.outputType}`);

  lines.push("");
  lines.push(`Input ports (${bot.inputs.length}):`);
  if (bot.inputs.length === 0) {
    lines.push("  (none)");
  } else {
    for (const input of bot.inputs) {
      const bits = [`accepts ${input.accepts.join("/")}`, input.required ? "required" : "optional"];
      if (input.multi) bits.push("multi");
      if (input.primerKinds && input.primerKinds.length > 0) {
        bits.push(`primer-gate: ${input.primerKinds.join("/")}`);
      }
      lines.push(`  ${input.id} — ${bits.join(", ")}`);
    }
  }

  lines.push("");
  lines.push(`Params (${bot.params.length}):`);
  if (bot.params.length === 0) {
    lines.push("  (none)");
  } else {
    for (const param of bot.params) {
      const bits: string[] = [param.kind];
      if (param.options && param.options.length > 0) bits.push(`options: ${param.options.join("|")}`);
      if (param.min !== undefined) bits.push(`min ${param.min}`);
      if (param.max !== undefined) bits.push(`max ${param.max}`);
      if (param.required) bits.push("required");
      if (param.default !== undefined) bits.push(`default "${param.default}"`);
      lines.push(`  config.${param.key} — ${param.label} (${bits.join(", ")})`);
      if (param.help) lines.push(`      ${param.help}`);
    }
  }

  return lines.join("\n");
}

export async function botsFlow(
  opts: { category?: string; slug?: string; json: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const res = await deps.get(CATALOG_PATH);
  if (!res.ok) return asErrorResult(res, opts.json);
  const catalog = res.data as WorkflowCatalog;

  if (opts.slug) {
    const bot = catalog.bots.find((b) => b.slug === opts.slug);
    if (!bot) {
      const line = opts.json
        ? JSON.stringify({ ok: false, error: `unknown bot slug "${opts.slug}"` })
        : `No bot with slug "${opts.slug}" in the catalog. Run "exodus workflow bots" to list them.`;
      return { code: 1, lines: [line] };
    }
    return { code: 0, lines: [opts.json ? JSON.stringify(bot) : formatBotDetail(bot)] };
  }

  // --json (with or without --category) always emits the FULL catalog verbatim.
  if (opts.json) return { code: 0, lines: [JSON.stringify(catalog)] };
  return { code: 0, lines: [formatBotsList(catalog, opts.category)] };
}

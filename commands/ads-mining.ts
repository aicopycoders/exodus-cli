import { apiGet, apiPost } from "../lib/client.js";
import { sanitizeForTerminal, type FlowResult } from "../lib/meta-ads.js";
import { memberText, workflowText } from "../lib/redact-links.js";

type Schedule = {
  id: string; frequency: string; nextRunAt: number; lastRunAt?: number; lastError?: string;
  paidByYou: boolean; payerName: string | null;
};
type Tags = {
  on: boolean; tier: string; paused: string | null; noLimit: boolean; monthlyLimitMicros: number;
  spentMicros: number; adsTagged: number; estimated: boolean; resetsAt: number; hasKey: boolean;
};
type Result = {
  brand: string;
  schedule?: Schedule | null;
  health?: { kind: string; source: string; checkedAt: string } | null;
  tags?: Tags | null;
  revision?: string;
  stopped?: string;
};

const base = "/api/v2/member/mining/";
const usage = "Use exodus ads mining health or exodus ads mining stop <schedule> [--yes --revision <hash>].";
const retry = "Check the Mining dashboard before retrying.";
const date = (ms: number) => new Date(ms).toISOString();
const dollars = (micros: number) => "$" + (micros / 1_000_000).toFixed(2);

const fields = new Set([
  "brand", "health", "schedule", "tags", "revision", "stopped",
  "kind", "source", "keySource", "occurredAt", "checkedAt",
  "id", "frequency", "nextRunAt", "lastRunAt", "lastError", "paidByYou", "payerName",
  "on", "tier", "paused", "noLimit", "monthlyLimitMicros", "spentMicros", "adsTagged",
  "estimated", "resetsAt", "hasKey", "canEdit", "month",
]);

function describe(data: Result) {
  const { brand, schedule, tags, health, revision, stopped } = data;
  if (stopped) return [`${brand} · Stopped scheduled mining (${stopped}).`];
  const lines = [`Mining · ${brand}`];
  if (!revision) {
    lines.push(health ? `${health.source}: ${health.kind} (last checked ${health.checkedAt})` : "No current warning. No live check ran.");
    if (!tags) lines.push("Tags unavailable.");
    else if (!tags.hasKey) lines.push("Tags: off · no OpenRouter key.");
    else {
      const limit = tags.noLimit ? "no limit" : `limit ${dollars(tags.monthlyLimitMicros)}`;
      lines.push(`Tags: ${tags.on ? "on" : "off"} · ${tags.tier}${tags.paused ? " · paused: " + tags.paused : ""}`,
        `This month across the owner's brands: ${tags.adsTagged} ads, ${dollars(tags.spentMicros)}${tags.estimated ? " (includes an estimate)" : ""}, ${limit}. Resets ${date(tags.resetsAt)}.`);
    }
  }
  if (!schedule) return [...lines, "Scheduled mining is off."];
  lines.push(`Schedule ${schedule.id} · ${schedule.frequency} · next ${date(schedule.nextRunAt)}`,
    `Paid by ${schedule.paidByYou ? "you" : schedule.payerName || "another member"}.`);
  if (schedule.lastRunAt) lines.push("Last run: " + date(schedule.lastRunAt));
  if (schedule.lastError) lines.push("Last error: " + schedule.lastError);
  if (revision) lines.push("Preview only. To stop future runs, confirm with",
    `exodus ads mining stop ${schedule.id} --yes --revision ${revision}`);
  return lines;
}

export async function miningFlow(raw: string[]): Promise<FlowResult> {
  const json = raw.includes("--json");
  const fail = (error: string) => ({ code: 1, lines: [json ? JSON.stringify({ error }) : error] });
  const [group, action, id, ...flags] = raw.filter(arg => arg !== "--json");
  const confirm = flags.length > 0;
  if (group !== "mining") return fail(usage);
  if (action === "health") {
    if (id !== undefined) return fail(usage);
  } else if (action !== "stop" || !id || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id)) return fail(usage);
  const revision = flags[flags.indexOf("--revision") + 1];
  if (confirm && (flags.length !== 3 || !flags.includes("--yes") ||
      !flags.includes("--revision") || !/^[0-9a-f]{64}$/.test(revision))) return fail(usage);
  try {
    const options = { redirect: "error" } as const;
    const res = confirm ? await apiPost<Result>(base + "stop", { id, yes: true, revision }, options)
      : await apiGet<Result>(base + (action === "health" ? "health" : "stop?id=" + id), options);
    if (!res.ok) {
      switch (res.status) {
        case 401: return fail("Use your personal Exodus key.");
        case 403: return fail("Choose a brand you manage.");
        case 404: return fail("This server does not support mining controls yet. Use the Mining dashboard.");
        case 400: case 409: return fail("Check exodus ads mining health and preview the schedule again.");
        default: return fail(retry);
      }
    }
    const output = JSON.stringify(res.data, (field, value) => {
      if (field && !fields.has(field)) return undefined;
      if (typeof value !== "string") return value;
      if (field === "payerName") return workflowText(value);
      if (field === "lastError") return workflowText(memberText(value));
      return memberText(value, true);
    });
    const data: Result = JSON.parse(output);
    if (!data?.brand) return fail(retry);
    if (confirm && data.stopped !== id) return fail(retry);
    if (!confirm && action === "stop" && (data.schedule?.id !== id || !/^[0-9a-f]{64}$/.test(data.revision ?? ""))) return fail(retry);
    if (action === "health" && (data.health === undefined || data.tags === undefined || data.schedule === undefined)) return fail(retry);
    return { code: 0, lines: json ? [output] : describe(data).map(sanitizeForTerminal) };
  } catch {
    return fail(retry);
  }
}

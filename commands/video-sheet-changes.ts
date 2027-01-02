import { about } from "./video-tool-input.js";
import { answer, stable, type Connection } from "./video-sheet.js";
import { parseInput } from "./video-swipe-args.js";
import { identifier, SwipeError } from "./video-swipe-files.js";

export type Impact = { dependents: string[]; remake: string[]; stays: string[]; maxCents: number | null; estimateCents?: number | null };

export async function sheetChange(verb: "depends" | "use", args: string[], ctx: Connection) {
  const p = parseInput("sheet " + verb, args, ctx.media,
    verb === "depends" ? ["sheet", "line"] : ["sheet", "at", "request"], 1);
  const swipeId = p.id("sheet");
  const id = identifier(p.words[0], "the result");
  if (verb === "use") {
    const at = p.has("at") ? p.integer("at", 0) : (await ctx.status(swipeId)).job.revision;
    const requestId = p.has("request") ? p.id("request") : "use-" + stable(swipeId, id, at);
    const { job, page } = await ctx.send({ op: verb, swipeId, result: id, at, requestId });
    const item = job.artifacts.find(a => a.id === id);
    if (item?.state !== "current") throw new SwipeError("Check the current version on the sheet.");
    return answer(ctx.json, { id, revision: job.revision, page, maxCents: 0 },
      [`Using ${item.name} v${item.version} · ${id} · free · ${page}`]);
  }
  const line = p.has("line") ? p.integer("line", 1) : undefined;
  const { impact, page, job } = await ctx.send({ op: verb, swipeId, result: id, line,
    requestId: "depends-" + stable(swipeId, id, line) });
  if (!impact || impact.maxCents !== null && (!Number.isSafeInteger(impact.maxCents) || impact.maxCents < 0))
    throw new SwipeError("Check the sheet and ask for the price again.");
  const clean = (ids: string[]) => ids.map(value => identifier(value, "the result"));
  const dependents = clean(impact.dependents), remake = clean(impact.remake), stays = clean(impact.stays);
  const { maxCents, estimateCents } = impact;
  const price = about(estimateCents);
  return answer(ctx.json, { id, line, dependents, remake, stays, maxCents, estimateCents, revision: job.revision, page },
    [`Make again · ${remake.join(", ") || "none"} · ${price}`, "Keep · " + (stays.join(", ") || "none"),
      "Depends on this · " + (dependents.join(", ") || "none"), page]);
}

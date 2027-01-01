// Presets of the images page: what is picked there kept under a name (`save`), the list of them, and one deleted. Starting
// from one is `--preset` on `exodus image page new` and `swipe` (image-page.ts).
import type { ApiResponse } from "../lib/client.js";
import { failed, type Answer } from "../lib/image-order-wait.js";
import { cutOrFault, isRecord } from "../lib/post-and-wait.js";
import { isError } from "../lib/text-flag.js";
import { NO_ID, readWords } from "./image-page-ask.js";
import { NO_PAGE, noWork, type PageDeps } from "./image-page-door.js";
import { picked, quoted, type Kind, type Preset } from "./image-page-lines.js";

const PRESETS_PATH = "/api/v2/image/presets";
const LIST = "exodus image page presets";
const OLDER = "This dashboard doesn't have presets for the images page yet.";

const ownWords = (name: string) => `'${name.replaceAll("'", "'\\''")}'`;
/** How a page is started from one, with what is new each time left open. */
const startWith = (goal: Preset["goal"], name: string) => goal === "new" ? `exodus image page new --preset ${name} --script <file>` : `exodus image page swipe <ad> --preset ${name}`;

/** Why it didn't go. `maybe`: said when no answer came, which leaves open whether it did. `since` goes behind the dashboard's own reason. */
function refused(res: ApiResponse<unknown> | null, json: boolean, maybe = "", since = ""): Answer {
  return maybe && (!res || res.ok || cutOrFault(res)) ? failed(json, `The dashboard didn't answer${maybe}. See: ${LIST}`) : noWork(res, json, { since, older: OLDER });
}
/** What is kept in one, and what of it is gone since: a page that is started from it says how to go on without. */
function kept({ picks }: Preset): string {
  const { length } = picks.goneReferences, gone = length === 1 ? "a picture you put in that is gone from your Library since" : `${length} pictures you put in that are gone from your Library since`;
  return `${picked(picks)}${length ? `, and ${gone}` : ""}`;
}
/** As the server compares them (convex/lib/imagePresets/name.ts). */
const plain = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export async function savePreset(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const options = readWords(args, Infinity, { takes: ["as"], switches: ["replace"], alsoCalled: { name: "as", preset: "as", overwrite: "replace" } });
  if (isError(options)) return failed(json, options.error);
  const { words: [workId, extra], values: { as }, on } = options, name = as?.trim();
  if (!workId) return failed(json, NO_ID);
  if (extra !== undefined) return failed(json, `"${extra}" is one word too many. Its name goes in quotes: --as "Reptile Monday".`);
  if (!name) return failed(json, 'Give it a name, like --as "Reptile Monday".');
  // Sent once: the second time its own name would be taken.
  const res = await deps.post(PRESETS_PATH, { workId, name, ...(on.has("replace") ? { replace: true } : {}) }).catch(() => null);
  const preset = res?.ok && isRecord(res.data) && isRecord(res.data.preset) ? res.data.preset as unknown as Preset : null;
  if (!preset) return refused(res, json, ", so it may be saved", res?.status === 409 ? " To put these picks in its place, add --replace." : "");
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, preset })] };
  return { code: 0, lines: [
    `Saved as the preset ${quoted(preset.name)}: ${kept(preset)}. Not the ${preset.goal === "new" ? "script" : "ad"}: that is new each time.`, `Use it: ${startWith(preset.goal, ownWords(preset.name))}`,
  ] };
}

async function readPresets(deps: Pick<PageDeps, "get">): Promise<Preset[] | { res: ApiResponse<unknown> | null }> {
  const res = await deps.get(PRESETS_PATH).catch(() => null);
  return res?.ok && isRecord(res.data) && Array.isArray(res.data.presets) ? res.data.presets as Preset[] : { res };
}

/** What `--add` and `--drop` go on from on a page that is started from a preset. */
export async function presetKinds(name: string, json: boolean, deps: Pick<PageDeps, "get">): Promise<Kind[] | { none: Answer } | { error: string }> {
  const presets = await readPresets(deps), isIt = (preset: Preset) => preset.goal === "new" && plain(preset.name) === plain(name);
  if ("res" in presets) return { none: refused(presets.res, json, "", NO_PAGE) };
  return presets.find(isIt)?.picks.kinds ?? { error: `You have no preset called "${name}" for new images. See them with: ${LIST}.` };
}

export async function showPresets(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const options = readWords(args, 0, { takes: ["drop"], alsoCalled: { delete: "drop", remove: "drop" } });
  if (isError(options)) return failed(json, options.error);
  const { drop } = options.values;
  if (drop !== undefined) {
    const res = await deps.remove(`${PRESETS_PATH}?name=${encodeURIComponent(drop.trim())}`).catch(() => null), removed = res?.ok && isRecord(res.data) ? res.data.removed : undefined;
    if (typeof removed !== "string") return refused(res, json, ", so it may be deleted");
    return { code: 0, lines: [json ? JSON.stringify({ ok: true, removed }) : `Deleted: the preset ${quoted(removed)}.`] };
  }
  const presets = await readPresets(deps);
  if ("res" in presets) return refused(presets.res, json);
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, presets })] };
  if (!presets.length) return { code: 0, lines: ['No presets yet. Keep what is picked on a page with: exodus image page save <id> --as "<name>"'] };
  return { code: 0, lines: [
    ...presets.map((preset) => `${quoted(preset.name)}  for ${preset.goal === "new" ? "new images" : "a swipe"}: ${kept(preset)}`),
    `Start from one: ${startWith("new", '"<name>"')}, or ${startWith("swipe", '"<name>"')}`,
  ] };
}

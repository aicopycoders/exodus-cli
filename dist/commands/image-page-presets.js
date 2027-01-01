import { failed } from "../lib/image-order-wait.js";
import { cutOrFault, isRecord } from "../lib/post-and-wait.js";
import { isError } from "../lib/text-flag.js";
import { NO_ID, readWords } from "./image-page-ask.js";
import { NO_PAGE, noWork } from "./image-page-door.js";
import { picked, quoted } from "./image-page-lines.js";
const PRESETS_PATH = "/api/v2/image/presets";
const LIST = "exodus image page presets";
const OLDER = "This dashboard doesn't have presets for the images page yet.";
const ownWords = (name) => `'${name.replaceAll("'", "'\\''")}'`;
const startWith = (goal, name) => goal === "new" ? `exodus image page new --preset ${name} --script <file>` : `exodus image page swipe <ad> --preset ${name}`;
function refused(res, json, maybe = "", since = "") {
    return maybe && (!res || res.ok || cutOrFault(res)) ? failed(json, `The dashboard didn't answer${maybe}. See: ${LIST}`) : noWork(res, json, { since, older: OLDER });
}
function kept({ picks }) {
    const { length } = picks.goneReferences, gone = length === 1 ? "a picture you put in that is gone from your Library since" : `${length} pictures you put in that are gone from your Library since`;
    return `${picked(picks)}${length ? `, and ${gone}` : ""}`;
}
const plain = (name) => name.trim().replace(/\s+/g, " ").toLowerCase();
export async function savePreset(args, json, deps) {
    const options = readWords(args, Infinity, { takes: ["as"], switches: ["replace"], alsoCalled: { name: "as", preset: "as", overwrite: "replace" } });
    if (isError(options))
        return failed(json, options.error);
    const { words: [workId, extra], values: { as }, on } = options, name = as?.trim();
    if (!workId)
        return failed(json, NO_ID);
    if (extra !== undefined)
        return failed(json, `"${extra}" is one word too many. Its name goes in quotes: --as "Reptile Monday".`);
    if (!name)
        return failed(json, 'Give it a name, like --as "Reptile Monday".');
    const res = await deps.post(PRESETS_PATH, { workId, name, ...(on.has("replace") ? { replace: true } : {}) }).catch(() => null);
    const preset = res?.ok && isRecord(res.data) && isRecord(res.data.preset) ? res.data.preset : null;
    if (!preset)
        return refused(res, json, ", so it may be saved", res?.status === 409 ? " To put these picks in its place, add --replace." : "");
    if (json)
        return { code: 0, lines: [JSON.stringify({ ok: true, preset })] };
    return { code: 0, lines: [
            `Saved as the preset ${quoted(preset.name)}: ${kept(preset)}. Not the ${preset.goal === "new" ? "script" : "ad"}: that is new each time.`, `Use it: ${startWith(preset.goal, ownWords(preset.name))}`,
        ] };
}
async function readPresets(deps) {
    const res = await deps.get(PRESETS_PATH).catch(() => null);
    return res?.ok && isRecord(res.data) && Array.isArray(res.data.presets) ? res.data.presets : { res };
}
export async function presetKinds(name, json, deps) {
    const presets = await readPresets(deps), isIt = (preset) => preset.goal === "new" && plain(preset.name) === plain(name);
    if ("res" in presets)
        return { none: refused(presets.res, json, "", NO_PAGE) };
    return presets.find(isIt)?.picks.kinds ?? { error: `You have no preset called "${name}" for new images. See them with: ${LIST}.` };
}
export async function showPresets(args, json, deps) {
    const options = readWords(args, 0, { takes: ["drop"], alsoCalled: { delete: "drop", remove: "drop" } });
    if (isError(options))
        return failed(json, options.error);
    const { drop } = options.values;
    if (drop !== undefined) {
        const res = await deps.remove(`${PRESETS_PATH}?name=${encodeURIComponent(drop.trim())}`).catch(() => null), removed = res?.ok && isRecord(res.data) ? res.data.removed : undefined;
        if (typeof removed !== "string")
            return refused(res, json, ", so it may be deleted");
        return { code: 0, lines: [json ? JSON.stringify({ ok: true, removed }) : `Deleted: the preset ${quoted(removed)}.`] };
    }
    const presets = await readPresets(deps);
    if ("res" in presets)
        return refused(presets.res, json);
    if (json)
        return { code: 0, lines: [JSON.stringify({ ok: true, presets })] };
    if (!presets.length)
        return { code: 0, lines: ['No presets yet. Keep what is picked on a page with: exodus image page save <id> --as "<name>"'] };
    return { code: 0, lines: [
            ...presets.map((preset) => `${quoted(preset.name)}  for ${preset.goal === "new" ? "new images" : "a swipe"}: ${kept(preset)}`),
            `Start from one: ${startWith("new", '"<name>"')}, or ${startWith("swipe", '"<name>"')}`,
        ] };
}

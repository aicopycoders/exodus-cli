import { parseArgs } from "node:util";
import { readPlan, tooFast, withoutSpeakerNames } from "../lib/video-plan.js";
import { amounts, evidence } from "../lib/ad-numbers.js";
import { apiPost } from "../lib/client.js";
import { readMemberText } from "../lib/member-file.js";
import { outsideLine } from "../lib/outside-text.js";
import { memberText } from "../lib/redact-links.js";
import { SWIPE_PATH } from "./video-swipe-files.js";
export const limits = {
    happywan: [2, 45],
    "seedance-2.5": [4, 30],
    "seedance-2.6": [4, 30],
    "muse-video": [4, 30],
};
export const planForm = `Write one row per shot in order. Repeat a clip ID for consecutive shots in that clip.
Use one script line per row. Use - for silence and "none" for an empty scene.
Put the speaker first in who, then other people after commas. Give each speaker one voice.
Use whole seconds for each clip order. Model is optional (${Object.keys(limits).join(", ")}).
For songs add "Song starts: 0.6, 3.8, 7.6" with the actual line starts. The first clip can include the intro.
Use seconds for each shot's part of the song, including fractions. Cut off any extra footage in the edit.
The order column gives the seconds to buy per clip, including extra time at both ends.

Model: happywan
| clip | shot | seconds | order | who | side | action | exact line | pictures |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | 1 | 4 | 5 | Jo | left | lifts the jar | Take a look. | jar.jpg |

| speaker | voice |
| --- | --- |
| Jo | warm alto |`;
export const readyUsage = `  exodus video ready [--script <file>] [--plan <file>] [--facts <file>] [--sheet <id>] [--json]
    Use one spoken line per script line. On a sheet, save facts as read text named Facts.
    Files override sheet text. Only supplied parts are checked. Exit 0 OK, 1 problems, 2 nothing checked.
    ${planForm.replaceAll("\n", "\n    ")}`;
const blank = (v) => !v || /^[-–—]$/.test(v);
const label = (v) => outsideLine(memberText(v), 60);
export function checkReady(input) {
    const checked = [], problems = [];
    const script = withoutSpeakerNames(input.script)
        .split(/\r?\n/)
        .map((text, i) => ({ text: text.trim(), n: i + 1 }))
        .filter((l) => l.text);
    const plan = input.plan?.trim();
    const cards = input.copy?.cards ?? [];
    const silent = input.silent || (input.copy && !input.copy.lines.length);
    const claims = [
        ...(silent && cards.length ? [] : script.map(l => ({ ...l, label: "Line" }))),
        ...cards.map((c, i) => ({ text: c.words, n: i + 1, label: "Card" })),
    ];
    if (claims.length) {
        const facts = evidence(input.facts ?? "").trim();
        if (!facts)
            problems.push("No brand facts supplied. Save Facts on the sheet or give --facts.");
        const known = new Set(amounts(facts));
        checked.push("prices and numbers");
        for (const { text, n, label } of claims)
            for (const amount of new Set(amounts(text))) {
                if (!known.has(amount))
                    problems.push(`${label} ${n} uses ${amount}, which is missing from the brand facts.`);
            }
    }
    if (input.copy) {
        checked.push("timed words");
        for (const [kind, items] of [["Line", input.copy.lines], ["Card", cards]]) {
            items.forEach((item, i) => {
                const fast = tooFast(item, kind === "Line" && !!input.song);
                if (fast)
                    problems.push(kind + " " + (i + 1) + " has " + fast.count + " words in " + fast.seconds + "s.");
            });
        }
    }
    if (plan) {
        const { shots, voices, model, clips } = readPlan(plan);
        const selected = input.model ?? model;
        const starts = input.starts ??
            /^Song starts:[ \t]*(.*)$/im
                .exec(plan)?.[1]
                ?.split(",")
                .map((x) => (x.trim() ? Number(x) : NaN));
        const bounds = selected && Object.hasOwn(limits, selected) ? limits[selected] : undefined;
        if (!shots.length)
            problems.push("Plan line 1 needs a shot table like the one in exodus video ready --help.");
        if (selected && !bounds)
            problems.push("Plan model line needs a model from exodus video ready --help.");
        if (model && input.model && model !== input.model)
            problems.push("Plan model line differs from the sheet model.");
        checked.push("shots", "speaking speed", "voices");
        if (bounds)
            checked.push("clip lengths");
        if (starts || input.song)
            checked.push("song starts");
        const spoken = [];
        const seen = new Set();
        const orders = new Map();
        const song = !!(starts || input.song);
        const speakers = new Set();
        let time = 0, last = "";
        for (const [i, row] of shots.entries()) {
            const { clip, shot, who } = row;
            const where = blank(clip) ? `Plan row ${i + 1}` : `Clip ${label(clip)}, shot ${label(shot) || i + 1}`;
            for (const key of ["clip", "shot", "who", "action", "pictures"]) {
                if (blank(row[key]))
                    problems.push(`${where} needs ${key === "who" ? "the people in the shot" : key}.`);
            }
            const seconds = Number(row.seconds);
            const valid = Number.isFinite(seconds) && seconds > 0;
            if (!valid)
                problems.push(`${where} needs a positive length in seconds.`);
            const text = row["exact line"];
            if (!("exact line" in row))
                problems.push(`${where} needs an exact line column.`);
            if (!blank(text)) {
                spoken.push({ text, where });
                const speaker = who?.split(",")[0].trim();
                if (!blank(speaker) && !speakers.has(speaker)) {
                    speakers.add(speaker);
                    const voice = voices.get(speaker);
                    if (voice?.length !== 1 || blank(voice[0]))
                        problems.push(`${where} lists ${label(speaker)}. Give this speaker exactly one voice.`);
                }
                const count = text.match(/[\p{L}\p{N}]+(?:[’'\-‐‑.,][\p{L}\p{N}]+)*/gu)?.length ?? 0;
                if (valid && count >= 4 && Number((count / seconds).toFixed(2)) > 2.85) {
                    problems.push(`${where} has ${count} words in ${seconds}s. Shorten it to fit 2.85 words per second.`);
                }
            }
            if (!blank(clip) && clip !== last) {
                if (seen.has(clip))
                    problems.push(`${where} returns to an earlier clip. Keep its shots together.`);
                const intro = i === 0 && starts && starts[0] > 0;
                if (!intro && starts && !starts.some((s) => Math.abs(s - time) < 0.001))
                    problems.push(`Clip ${label(clip)} starts at ${time}s, between song lines.`);
                else if (!intro && song && blank(text))
                    problems.push(`Clip ${label(clip)} must start on a song line.`);
            }
            if (!blank(row.order)) {
                const order = Number(row.order);
                if (orders.has(clip) && orders.get(clip) !== order)
                    problems.push(`${where} changes the clip's order length.`);
                orders.set(clip, order);
            }
            last = clip;
            if (valid) {
                time = Math.round((time + seconds) * 1000) / 1000;
                if (!blank(clip))
                    seen.add(clip);
            }
        }
        for (const { clip, span, seconds } of clips(bounds?.[0] ?? 1)) {
            if (!Number.isInteger(seconds) || (bounds && (seconds < bounds[0] || seconds > bounds[1]))) {
                const range = bounds ? `${bounds[0]} to ${bounds[1]} whole seconds for ${selected}` : "whole seconds";
                problems.push(`Clip ${label(clip)} needs a valid order length. Use ${range}.`);
            }
            else if (seconds < span) {
                problems.push(`Clip ${label(clip)} orders ${seconds}s for ${span}s of shots. Order at least ${Math.ceil(span)}s.`);
            }
        }
        if (!silent && script.length && shots.length) {
            checked.push("exact lines in order");
            for (let i = 0; i < Math.max(script.length, spoken.length); i++) {
                const line = script[i], actual = spoken[i];
                if (!line)
                    problems.push(`${actual.where} adds a line after the script ends.`);
                else if (!actual)
                    problems.push(`Line ${line.n} is missing from the plan.`);
                else if (line.text !== actual.text)
                    problems.push(`Line ${line.n} differs from ${actual.where} or is out of order.`);
            }
        }
    }
    return { code: problems.length ? 1 : checked.length ? 0 : 2, checked, problems };
}
function songStarts(text) {
    const times = Array.from(text.matchAll(/^(?:Lyric |Line \d+ \| )(\d+(?:\.\d+)?)[–-]/gm), (m) => Number(m[1]));
    if (times.length)
        return times;
    const json = text.slice(text.indexOf("["));
    try {
        const cues = JSON.parse(json);
        if (Array.isArray(cues) && cues.length && cues.every((c) => Number.isFinite(c?.in)))
            return cues.map((c) => c.in);
    }
    catch {
    }
}
async function saved(id, post) {
    const res = await post(SWIPE_PATH, { op: "status", swipeId: id });
    const { job, style } = res.data;
    if (!res.ok || !Array.isArray(job.artifacts))
        throw Error();
    const key = (a) => (a.kind === "script" ? a.kind : a.kind + ":" + a.name);
    const heads = new Map(job.artifacts.filter(a => !a.state || a.state === "current").map((a) => [key(a), a]));
    const picked = job.pickedSongId && job.artifacts.find(a => a.kind === "song" && a.id === job.pickedSongId);
    if (picked)
        heads.set(key(picked), picked);
    const active = new Set();
    const result = { script: job.script, model: job.render?.model, silent: style === "no-voice" || job.formats?.includes("audio-silent"),
        song: style === "song" || job.formats?.includes("audio-song") };
    for (const a of job.artifacts) {
        if (heads.get(key(a)) !== a || a.refs?.some((ref) => !active.has(ref)))
            continue;
        active.add(a.id);
        if (a.kind === "script")
            result.copy = a.copy;
        if (a.kind === "script" || a.kind === "plan")
            result[a.kind] = a.text;
        if (a.kind === "read" && /^facts$/i.test(a.name))
            result.facts = a.text;
        if (a.kind === "song" && a.text && (!job.pickedSongId || job.pickedSongId === a.id))
            result.starts = songStarts(a.text);
    }
    return result;
}
export async function ready(args, post = apiPost) {
    const json = args.includes("--json");
    const fail = (error) => ({ code: 2, lines: [json ? JSON.stringify({ ok: false, error }) : error] });
    let error = "Check your file options with exodus video ready --help.";
    try {
        const file = { type: "string" };
        const { values } = parseArgs({
            args,
            options: { script: file, plan: file, facts: file, sheet: file, json: { type: "boolean" } },
        });
        error = "Could not read that sheet. Check its ID and your Exodus key.";
        const input = values.sheet ? await saved(values.sheet, post) : {};
        for (const key of ["script", "plan", "facts"]) {
            if (values[key] === undefined)
                continue;
            error = `Could not read the ${key} file. Choose a UTF-8 text file in your Exodus folder.`;
            if (key === "script")
                delete input.copy;
            input[key] = readMemberText(values[key], { limit: 4 * 1024 * 1024 });
        }
        const { code, checked, problems } = checkReady(input);
        if (code === 2)
            return fail("Nothing to check yet. Give a plan, or a script and brand facts.");
        const lines = code ? problems.map((p, i) => `${i + 1}. ${p}`) : ["OK — checked " + checked.join(", ") + "."];
        return { code, lines: json ? [JSON.stringify({ ok: code === 0, checked, problems })] : lines };
    }
    catch {
        return fail(error);
    }
}

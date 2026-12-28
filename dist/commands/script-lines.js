import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { ideaLines } from "./script-ideas.js";
import { shellWord } from "./video-job-ad.js";
import { money } from "./video-job-quote.js";
export const COMMAND = "exodus script";
const STATE_WORDS = {
    waiting: "waiting",
    sending: "being written",
    answered: "being written",
    finished: "finished",
    asked: "the bot asked something and wrote no script",
    refused: "the bot refused to write it",
    uncertain: "check this one: it may not be a whole script, or it does not open with the chosen hook",
    "maybe-paid": "broke off after it was sent. It may have been charged, and it is never sent again by itself",
    failed: "stopped before it was done",
};
const OTHER_WORDS = {
    hooks: {
        asked: "the bot wrote no hooks", refused: "the bot refused to write them",
        uncertain: "check these: the bot stopped early, so they may not be its last or not all of them",
    },
    ideas: {
        asked: "no ideas came back", refused: "the model refused to find ideas",
        uncertain: "check these: they are paid for, and they are not in the idea list",
    },
};
const stateWords = (kind, state) => (kind === "write" ? undefined : OTHER_WORDS[kind]?.[state]) ?? STATE_WORDS[state] ?? outsideLine(state);
const opens = ({ state, text }) => !!text && !["waiting", "sending", "answered"].includes(state);
const RUN_WORDS = {
    queued: "waiting to start", running: "running", finished: "finished", failed: "stopped", dead: "stopped: it went silent",
};
const usualAndHighest = ({ usualCents, highestCents }, runOnCents) => `usual ${money(usualCents)}, ${runOnCents > 0 ? "usually under" : "highest"} ${money(highestCents)}`;
const list = (names) => names.map((name) => outsideLine(name)).join(", ");
const botOn = ({ bot, model }) => [bot, ...(model ? [model] : [])].map((name) => outsideLine(name)).join(" on ");
export const isOpen = ({ run }) => run.state === "queued" || run.state === "running";
export const showCommand = (runId, rest = "") => `${COMMAND} show ${shellWord(runId)}${rest}`;
const KIND_WORDS = { hooks: "Hook", write: "Script", ideas: "Idea" };
const CHAT_WORDS = { hooks: "Hooks", ideas: "Ideas" };
export function quoteLines(kind, { brand, quote, missing }, command) {
    const lines = [`Brand: ${outsideLine(brand)}`];
    let number = 0;
    const { highestCents, runOnCents } = quote;
    quote.ads.forEach((ad, i) => {
        if (kind === "write")
            lines.push(`Ad ${i + 1}: ${ad.scripts.length} ${ad.scripts.length === 1 ? "script" : "scripts"} · ${usualAndHighest(ad, runOnCents)}`);
        for (const script of ad.scripts)
            lines.push(`  ${kind === "write" ? `Script ${++number}` : CHAT_WORDS[kind]} · ${botOn(script)} · ${usualAndHighest(script, runOnCents)}`);
        lines.push(`  The bot gets: ${list(ad.sends)}`);
        if (ad.notSent.length > 0) {
            lines.push(kind === "ideas" ? `  Nothing to read yet, so the ideas come from the rest: ${list(ad.notSent)}.` : `  Not found, so not sent: ${list(ad.notSent)}. Check the name before you pay.`);
        }
    });
    if (missing.length > 0)
        lines.push(`This brand does not have these yet, so the bot goes without them: ${list(missing)}.`);
    lines.push(`Total price: ${usualAndHighest(quote, runOnCents)}${runOnCents > 0 ? `, at most ${money(highestCents + runOnCents)}` : ""}, on your ${quote.provider === "openrouter" ? "OpenRouter" : "Anthropic"} key.`, `The run stops before a call that could pass ${money(highestCents)}.${runOnCents > 0 ? ` Only if a bot does not stop by itself can it cost more, and then at most ${money(highestCents + runOnCents)}.` : ""}`, "Nothing was started and nothing was spent. The price is good for 30 minutes.", "Only after a clear yes to this price, run exactly this command:", command);
    return lines;
}
function costLine({ costs, quote }) {
    const most = quote.highestCents + quote.runOnCents;
    const paid = `Paid ${money(costs.paidCents)}${costs.maybePaidCents > 0 ? `, and up to ${money(costs.maybePaidCents)} more that may have been charged` : ""}.`;
    const price = quote.runOnCents > 0 ? `The price was usually under ${money(quote.highestCents)}, at most ${money(most)}.` : `The highest price was ${money(most)}.`;
    return `${paid} ${price}${costs.paidCents + costs.maybePaidCents > most + 0.5 ? " This is more than the highest price: tell the member, and report it with exodus feedback." : ""}`;
}
function adLine(ad, number) {
    const choices = ["idea", "hook", "structure", "awareness", "buyer", "mechanism", "offer"].flatMap((name) => (ad[name] ? [`${name} "${outsideLine(ad[name], 80)}"`] : []));
    return `Ad ${number}: ${choices.join(", ")}`;
}
const numbered = (hooks) => outsideBlock(hooks.map(({ number, text }) => `${number}. ${text}`).join("\n"));
function markLines(hooks) {
    const names = (some) => some.map(({ number }) => `hook ${number}`).join(", ");
    const starred = hooks.filter((hook) => hook.starred);
    const changed = hooks.flatMap((hook) => (hook.original === undefined ? [] : [{ ...hook, text: hook.original }]));
    return [
        ...(starred.length ? [`The member starred on the page: ${names(starred)}.`] : []),
        ...(changed.length ? [`The member changed on the page: ${names(changed)}. The words above are theirs, so use those. The bot wrote:`, ...numbered(changed)] : []),
    ];
}
export function runLines(view) {
    const { run } = view;
    const lines = [
        `Brand: ${outsideLine(view.brand)}`,
        `${KIND_WORDS[run.kind]} run ${outsideLine(run.id)}: ${RUN_WORDS[run.state] ?? outsideLine(run.state)}${run.state === "finished" && run.error ? ", but not as planned" : ""}`,
    ];
    if (run.error)
        lines.push(outsideLine(run.error));
    if (run.hooks?.length) {
        lines.push(`${run.hooks.length} hooks. Show the member every one, word for word:`, ...numbered(run.hooks), ...markLines(run.hooks));
    }
    if (run.ideas?.length)
        lines.push(`${run.ideas.length} new ideas, all in the idea list:`, ...ideaLines(run.ideas));
    let ad = 0;
    for (const script of run.scripts) {
        if (run.kind !== "write" && script.state === "finished" && !script.error && !script.text)
            continue;
        if (run.kind === "write" && script.ad !== ad) {
            ad = script.ad;
            if (run.ads[ad - 1])
                lines.push(adLine(run.ads[ad - 1], ad));
        }
        lines.push(`${run.kind === "write" ? `Script ${script.number}` : CHAT_WORDS[run.kind]} · ${botOn(script)} · ${stateWords(run.kind, script.state)}`);
        if (script.error)
            lines.push(outsideLine(script.error));
        if (run.kind === "write" && opens(script) && script.state !== "finished" && script.state !== "uncertain")
            lines.push("The text it left may not be the whole script. Read it before you use it.");
        lines.push(...outsideBlock(script.text));
        if (script.said)
            lines.push(`What the bot said, which is no ${run.kind === "write" ? "script" : "list of hooks"}:`, ...outsideBlock(script.said));
        if (script.copyId)
            lines.push(`It is in the Copy Editor: exodus copy open ${shellWord(script.copyId)}`);
    }
    lines.push(costLine(run));
    if (run.kind === "write" && run.scripts.some((script) => opens(script) && !script.copyId)) {
        lines.push(`To edit a script in the Copy Editor: ${showCommand(run.id, " --open <script number>")}`);
    }
    return lines;
}

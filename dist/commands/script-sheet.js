import { getDashboardUrl } from "../lib/client.js";
import { pollCheckFirst } from "../lib/poll.js";
import { runInCliPollScope } from "../lib/telemetry.js";
import { outsideLine } from "../lib/outside-text.js";
import { memberText } from "../lib/redact-links.js";
import { shellWord } from "./video-job-ad.js";
const dollars = (cents) => "$" + (cents / 100).toFixed(2);
const pageOf = (path) => getDashboardUrl().replace(/\/+$/, "") + path;
const clean = (text) => memberText(text, true);
const card = ({ start, end, words }) => ({ start, end, words: clean(words) });
export function sheetCopy(copy) {
    return {
        lines: copy.lines.map(line => ({ ...card(line), speaker: clean(line.speaker) })),
        cards: copy.cards.map(card), summary: clean(copy.summary), loss: clean(copy.loss), paidCents: copy.paidCents,
    };
}
export function copyLines(copy) {
    return [
        ...copy.lines.map(l => l.start + "–" + l.end + "s · " + outsideLine(l.speaker) + " · " + outsideLine(l.words, 500)),
        ...copy.cards.map(c => c.start + "–" + c.end + "s · On screen · " + outsideLine(c.words, 500)),
        outsideLine(copy.summary, 500) + " " + outsideLine(copy.loss, 500),
        "Cost " + dollars(copy.paidCents),
    ];
}
export function sheetQuote(answer, args) {
    const { usualCents, highestCents, quoteId } = answer;
    const command = ["exodus script write", ...args.map(shellWord), "--quote", shellWord(quoteId)].join(" ");
    const page = pageOf(answer.page);
    return { code: 0, facts: { usualCents, highestCents, quoteId, command, page },
        lines: ["Usually " + dollars(usualCents) + " · at most " + dollars(highestCents), page, "After approval, run " + command] };
}
export async function sheetAnswer(answer, wait, read) {
    const { runId } = answer;
    const page = pageOf(answer.page);
    const sheet = answer.page.slice("/swipe/".length);
    const command = "exodus script show " + shellWord(runId) + " --sheet " + shellWord(sheet) + " --wait";
    if ("working" in answer && wait) {
        console.error("To resume, run " + command);
        const poll = await pollCheckFirst({
            timeoutMs: 480_000, stepMs: 3_000,
            check: async () => {
                const value = await runInCliPollScope(() => read(runId, sheet));
                return value && !("working" in value) ? { done: true, value } : { done: false };
            },
        });
        if (!poll.timedOut)
            answer = poll.value;
    }
    if ("working" in answer)
        return { code: wait ? 2 : 0, facts: { runId, page, working: true, command }, lines: [page, command] };
    if ("failure" in answer) {
        const { failure, paidCents, maybePaidCents } = answer;
        return { code: 1, facts: { runId, page, error: failure, paidCents, maybePaidCents },
            lines: [failure, "Paid " + dollars(paidCents) + (maybePaidCents ? " · possible additional charge " + dollars(maybePaidCents) : ""), page] };
    }
    const { scriptId, revision } = answer;
    const copy = sheetCopy(answer);
    return { code: 0, facts: { runId, page, scriptId, revision, ...copy }, lines: [...copyLines(copy), page] };
}

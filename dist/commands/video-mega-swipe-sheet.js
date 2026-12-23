import { outsideLine } from "../lib/outside-text.js";
import { COMMAND, namesLine, nextCommand, titleOf } from "./video-mega-swipe-show.js";
const MOST_SAY = 6_000;
const MOST_FINDINGS = 10;
export function sheetAnswer({ view, sheet, isOpen, say, findings }, way, { dashboardUrl, open }, newId) {
    if (!sheet) {
        const step = view.next && !view.cannotFilm && view.steps.find((one) => one.id === view.next);
        const error = step ? `The sheet needs step ${step.n}, ${titleOf(view, step.id)}, first. Nothing was spent.` : "The sheet needs its steps first. Nothing was spent.";
        const command = nextCommand(view, newId());
        const on = way.verb === "next" && way.lines.length === 0 ? { lines: [`Go on with: ${command}`], facts: { command } } : way;
        return { code: 1, lines: [namesLine(view), error, ...on.lines], facts: { error, swipe: view, ...on.facts } };
    }
    const link = `${dashboardUrl.replace(/\/+$/, "")}/make/${sheet.jobId}`;
    const opened = open?.(link) ?? false;
    const more = findings.length - MOST_FINDINGS;
    const found = findings.length === 0 ? [] : [
        "The checks found this. It stops nothing: fix what you agree with, and film the rest as it is.",
        ...findings.slice(0, MOST_FINDINGS).map((finding) => `  · ${outsideLine(finding, 400)}`),
        ...(more > 0 ? [`  And ${more} more: ${COMMAND} show <step> has the notes of a step.`] : []),
    ];
    const lines = [
        namesLine(view),
        `The sheet is ${opened ? "open in your browser" : "ready"}: ${link}`,
        ...(say ? [outsideLine(say, MOST_SAY)] : []),
        ...found,
        ...(isOpen ? ["Look at the people, the voices, the places and the words there. Tell Claude what to change, or press Shoot it on the sheet."] : []),
    ];
    return { code: 0, lines, facts: { swipe: view, jobId: sheet.jobId, version: sheet.version, link, opened, ...(say ? { say } : {}), findings } };
}

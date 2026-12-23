/**
 * `exodus video mega-swipe sheet`: the plan on its pre-production sheet on the dashboard. The server makes the sheet the
 * first time and answers the same one after that (`convex/megaSwipeOpen.ts`). It is free.
 *
 * The link always prints, because a terminal on another computer cannot open the member's browser.
 */
import { outsideLine } from "../lib/outside-text.js";
import { COMMAND, namesLine, nextCommand, titleOf, type SwipeView, type Way } from "./video-mega-swipe-show.js";

/** What the server answers. `sheet` is null while a step still has to be made. `isOpen`: it takes Shoot it. */
export interface OpenedSheet { view: SwipeView; sheet: { jobId: string; version: number } | null; isOpen: boolean; say: string | null; findings: string[] }
/** Why a step stopped has the commands of the way on in it, so it prints whole: with eight people, two for each voice. */
const MOST_SAY = 6_000;

export interface Browser { dashboardUrl: string; open: ((link: string) => boolean) | null }

/** The list stays short on the screen. `--json` has all of it. */
const MOST_FINDINGS = 10;

/** `way`: how the swipe goes on while it has no sheet yet. */
export function sheetAnswer({ view, sheet, isOpen, say, findings }: OpenedSheet, way: Way, { dashboardUrl, open }: Browser, newId: () => string): { code: number; lines: string[]; facts: object } {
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

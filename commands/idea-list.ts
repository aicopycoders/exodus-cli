/** What `exodus idea list` prints. */
import { outsideLine } from "../lib/outside-text.js";
import { shellWord } from "./video-job-ad.js";

export interface Evidence {
  sourceHook?: string;
  hookStructure?: string;
  format?: string;
  quote?: string;
  link?: string;
  date?: string;
}

export function evidenceLines(idea: Evidence): string[] {
  const lines = (["sourceHook", "format", "quote", "link", "date"] as const).flatMap((key) =>
    idea[key] ? [`      ${key === "sourceHook" ? "Hook to follow" : key}: ${outsideLine(idea[key])}`] : []);
  if (idea.hookStructure) lines.push(`      For hooks, add --structure ${shellWord(outsideLine(idea.hookStructure))}`);
  return lines;
}

export interface IdeaRow extends Evidence {
  key?: string;
  source?: string;
  hook?: string;
  description?: string;
  status?: string;
  /** A star of the member on the Ideas tab of /scripts. An older server leaves it out. */
  starred?: boolean;
  notes?: string | null;
  outputDocUrl?: string | null;
  createdAt?: string;
}

/** `starred`: only the starred ones were asked for. */
export function listLines(ideas: IdeaRow[], starred: boolean): string[] {
  // An older server knows no stars and sends the whole list.
  if (starred && ideas.some((i) => i.starred === undefined)) {
    return ["This server does not send the stars yet. Ask the member which ideas they mean, or look at the Ideas tab of /scripts."];
  }
  if (ideas.length === 0) {
    return starred
      ? ["No idea has a star here. The member stars ideas on the Ideas tab of /scripts."]
      : ["Idea Bank is empty.", 'Add one:  exodus idea add "<hook>" --desc "<concept>"'];
  }
  const lines = [`## Idea Bank (${ideas.length})`, ""];
  for (const i of ideas) {
    // An idea's words come from reels, ads and notes: each stays on one line behind its label.
    lines.push(`  ${outsideLine(i.key) || "?"}  [${outsideLine(i.source) || "?"}] ${outsideLine(i.hook)}`);
    if (i.description) lines.push(`      ${outsideLine(i.description)}`);
    lines.push(`      (${[i.starred && "starred", outsideLine(i.status) || "raw", outsideLine(i.createdAt).slice(0, 10)].filter(Boolean).join(" · ")})`);
    lines.push(...evidenceLines(i));
    if (i.notes) lines.push(`      notes: ${outsideLine(i.notes)}`);
    if (i.outputDocUrl) lines.push(`      doc: ${outsideLine(i.outputDocUrl)}`);
  }
  return [...lines, "", "Write from some:  exodus idea write G1,S4"];
}

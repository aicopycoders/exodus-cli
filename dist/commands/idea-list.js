import { outsideLine } from "../lib/outside-text.js";
import { shellWord } from "./video-job-ad.js";
export function evidenceLines(idea) {
    const lines = ["sourceHook", "format", "quote", "link", "date"].flatMap((key) => idea[key] ? [`      ${key === "sourceHook" ? "Hook to follow" : key}: ${outsideLine(idea[key])}`] : []);
    if (idea.hookStructure)
        lines.push(`      For hooks, add --structure ${shellWord(outsideLine(idea.hookStructure))}`);
    return lines;
}
export function listLines(ideas, starred) {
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
        lines.push(`  ${outsideLine(i.key) || "?"}  [${outsideLine(i.source) || "?"}] ${outsideLine(i.hook)}`);
        if (i.description)
            lines.push(`      ${outsideLine(i.description)}`);
        lines.push(`      (${[i.starred && "starred", outsideLine(i.status) || "raw", outsideLine(i.createdAt).slice(0, 10)].filter(Boolean).join(" · ")})`);
        lines.push(...evidenceLines(i));
        if (i.notes)
            lines.push(`      notes: ${outsideLine(i.notes)}`);
        if (i.outputDocUrl)
            lines.push(`      doc: ${outsideLine(i.outputDocUrl)}`);
    }
    return [...lines, "", "Write from some:  exodus idea write G1,S4"];
}

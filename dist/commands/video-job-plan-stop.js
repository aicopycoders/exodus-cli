const clean = (text) => text.replace(/\p{Cc}+/gu, " ");
const scriptLine = (line, mark = "") => `  line ${line.lineId}, ${clean(line.speaker)}: ${clean(line.text)}${mark}`;
export function planStopLines(stop, head = "No plan yet. The script:") {
    if (stop.draft)
        return draftLines(stop.draft);
    return [
        head,
        ...stop.lines.map((line) => scriptLine(line, line.lineId === stop.lineId ? ` (cut ${stop.cut})` : "")),
        `${stop.picture ? `Cut ${stop.cut} showed: "${clean(stop.picture)}"${stop.term ? "." : ""}` : `Cut ${stop.cut} stopped.`}${stop.term ? ` Not approved: "${clean(stop.term)}".` : ""}`,
    ];
}
function draftLines(draft) {
    const flagged = draft.cuts.filter((row) => row.flags.length > 0);
    return [
        `Draft ${draft.version} of the plan. Nothing more is paid until you continue.`,
        ...(draft.notes ? [`Your notes: ${clean(draft.notes)}`] : []),
        "The script:",
        ...draft.lines.map((line) => scriptLine(line)),
        flagged.length > 0 ? "The cuts it stops on:" : "Every cut passes its checks now.",
        ...flagged.flatMap((row) => [
            `  cut ${row.cut}${row.lineId ? `, line ${row.lineId}` : ""}: ${row.action === null ? "no action written" : `"${clean(row.action)}"`}`,
            ...row.flags.flatMap((flag) => [`    Stopped: ${clean(flag.reason).replace(/\.$/, "")}.`, ...(flag.evidence ? [`    It shows: ${clean(flag.evidence)}`] : [])]),
            ...(row.safe ? [`    Safe version: "${clean(row.safe)}"`] : []),
        ]),
    ];
}
export function draftNextLine(jobId, draft, press) {
    if (press === "edit") {
        const first = draft.cuts.find((row) => row.flags.length > 0);
        const safe = draft.cuts.find((row) => row.safe);
        const more = [...(safe ? [`--safe-cut ${safe.cut}`] : []), ...(draft.scriptEditable ? ["--script-file <script.json>"] : []), '--notes "..."'];
        return `Edit the draft, free: exodus video job edit ${jobId} --version ${draft.version} --cut ${first?.cut ?? "<n>"}="<new action>" (or ${more.join(", ")})`;
    }
    if (press !== "redo-step")
        return null;
    const what = !draft.needsPlanner
        ? "no planning charge, the rest of the prep is quoted first"
        : draft.repairs.length > 0 ? `plans cuts ${draft.repairs.join(", ")} again, quoted first` : "plans the shots again, quoted first";
    return `Continue (${what}): exodus video job redo ${jobId} --step plan-shots`;
}

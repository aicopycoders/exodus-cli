/**
 * The draft of a stopped plan, as the server sends it (video/engine/swipe/planDraft.ts `memberDraftOf`, copied: the CLI
 * ships on its own). `repairs`: the cuts Continue pays the planner to plan again; `needsPlanner`: whether it pays at all.
 */
export interface JobPlanDraft {
  version: number;
  cuts: Array<{ cut: number; lineId: string | null; action: string | null; product: boolean; flags: Array<{ reason: string; evidence: string | null }>; safe?: string }>;
  lines: Array<{ lineId: string; speaker: string; text: string }>;
  notes?: string;
  scriptEditable: boolean;
  repairs: number[];
  needsPlanner: boolean;
}

/** A plan of the shots stopped on a cut review, as the server sends it (convex/lib/videoJobs/view.ts JobView `planStop`). */
export interface JobPlanStop {
  cut: number;
  reason: string;
  /** What the check refused in the picture (#7253); an older server sends none. */
  term?: string | null;
  picture: string | null;
  lineId: string | null;
  lines: Array<{ lineId: string; speaker: string; text: string }>;
  draft?: JobPlanDraft;
}

// A model's words reach a member's terminal: no control characters.
const clean = (text: string) => text.replace(/\p{Cc}+/gu, " ");
const scriptLine = (line: { lineId: string; speaker: string; text: string }, mark = "") => `  line ${line.lineId}, ${clean(line.speaker)}: ${clean(line.text)}${mark}`;

/** The approved script with the stopped cut on its line, in place of "No plan yet." (#7135); its draft when the server sent one (#7255). */
export function planStopLines(stop: JobPlanStop, head = "No plan yet. The script:"): string[] {
  if (stop.draft) return draftLines(stop.draft);
  return [
    head,
    ...stop.lines.map((line) => scriptLine(line, line.lineId === stop.lineId ? ` (cut ${stop.cut})` : "")),
    `${stop.picture ? `Cut ${stop.cut} showed: "${clean(stop.picture)}"${stop.term ? "." : ""}` : `Cut ${stop.cut} stopped.`}${stop.term ? ` Not approved: "${clean(stop.term)}".` : ""}`,
  ];
}

function draftLines(draft: JobPlanDraft): string[] {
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

/** The Next line for an edit or a Continue while the job waits on a draft, in place of the sheet's. */
export function draftNextLine(jobId: string, draft: JobPlanDraft, press: string): string | null {
  if (press === "edit") {
    const first = draft.cuts.find((row) => row.flags.length > 0);
    const safe = draft.cuts.find((row) => row.safe);
    const more = [...(safe ? [`--safe-cut ${safe.cut}`] : []), ...(draft.scriptEditable ? ["--script-file <script.json>"] : []), '--notes "..."'];
    return `Edit the draft, free: exodus video job edit ${jobId} --version ${draft.version} --cut ${first?.cut ?? "<n>"}="<new action>" (or ${more.join(", ")})`;
  }
  if (press !== "redo-step") return null;
  const what = !draft.needsPlanner
    ? "no planning charge, the rest of the prep is quoted first"
    : draft.repairs.length > 0 ? `plans cuts ${draft.repairs.join(", ")} again, quoted first` : "plans the shots again, quoted first";
  return `Continue (${what}): exodus video job redo ${jobId} --step plan-shots`;
}

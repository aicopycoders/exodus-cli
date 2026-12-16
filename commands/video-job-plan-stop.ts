/** A plan of the shots stopped on a cut review, as the server sends it (convex/lib/videoJobs/view.ts JobView `planStop`). */
export interface JobPlanStop {
  cut: number;
  reason: string;
  picture: string | null;
  lineId: string | null;
  lines: Array<{ lineId: string; speaker: string; text: string }>;
}

/** The approved script with the stopped cut on its line, in place of "No plan yet." (#7135). */
export function planStopLines(stop: JobPlanStop, head = "No plan yet. The script:"): string[] {
  return [
    head,
    ...stop.lines.map((line) => `  line ${line.lineId}, ${line.speaker}: ${line.text}${line.lineId === stop.lineId ? ` (cut ${stop.cut})` : ""}`),
    stop.picture ? `Cut ${stop.cut} showed: "${stop.picture}"` : `Cut ${stop.cut} stopped.`,
  ];
}

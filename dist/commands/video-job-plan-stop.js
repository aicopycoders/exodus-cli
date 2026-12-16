export function planStopLines(stop, head = "No plan yet. The script:") {
    return [
        head,
        ...stop.lines.map((line) => `  line ${line.lineId}, ${line.speaker}: ${line.text}${line.lineId === stop.lineId ? ` (cut ${stop.cut})` : ""}`),
        stop.picture ? `Cut ${stop.cut} showed: "${stop.picture}"` : `Cut ${stop.cut} stopped.`,
    ];
}

export const speakerLabel = /^\s*(\p{L}[\p{L}\p{M}\d .’'-]{0,23}):\s*(?=\S)/u;

export function tooFast(item: { words: string; start: number; end: number }, sung: boolean) {
  const count = item.words.trim().split(/\s+/).length;
  const seconds = item.end - item.start;
  // Ignore less than one hundredth lost to timing precision. Allow for
  // subtraction noise at the boundary, where a full hundredth still fails.
  const shortfall = count / (sung ? 2.25 : 4) - seconds;
  return shortfall >= 0.01 - 1e-9 ? { count, seconds } : undefined;
}

export function withoutSpeakerNames(script = "") {
  const rows = script.split(/\r?\n/);
  const labels = rows.filter(row => row.trim()).map(row => row.match(speakerLabel)?.[1]);
  // Keep spoken colons like "Day 1:" unless every turn is labelled and a speaker returns.
  if (labels.includes(undefined) || new Set(labels).size === labels.length) return script;
  return rows.map(row => row.replace(speakerLabel, "")).join("\n");
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((x) => x.trim().replaceAll("\\|", "|"));

export function readPlan(plan: string) {
  const shots: Record<string, string>[] = [];
  const voices = new Map<string, string[]>();
  let header: string[] = [];
  for (const line of plan.split(/\r?\n/)) {
    if (!line.includes("|")) {
      header = [];
      continue;
    }
    const row = cells(line);
    if (row.every((s) => /^:?-+:?$/.test(s))) continue;
    const keys = row.map((s) => s.toLowerCase());
    if ((keys.includes("shot") && keys.includes("clip")) || (keys.includes("speaker") && keys.includes("voice"))) {
      header = keys;
      continue;
    }
    const values = Object.fromEntries(header.map((k, i) => [k, row[i] ?? ""]));
    if (header.includes("shot")) shots.push(values);
    else if (values.speaker) voices.set(values.speaker, [...(voices.get(values.speaker) ?? []), values.voice]);
  }
  const model = /^Model:\s*(\S+)/im.exec(plan)?.[1].toLowerCase();
  const lengths = new Map<string, number>();
  const ordered = new Map<string, number>();
  for (const { clip, seconds, order } of shots) {
    if (!clip || /^[-–—]$/.test(clip)) continue;
    if (+seconds > 0) lengths.set(clip, (lengths.get(clip) ?? 0) + Number(seconds));
    if (order && Number.isFinite(Number(order))) ordered.set(clip, Number(order));
  }
  function clips(min: number) {
    return Array.from(lengths, ([clip, length]) => {
      const span = Math.round(length * 1e6) / 1e6;
      const seconds = ordered.get(clip) ?? Math.max(min, Math.ceil(span));
      return { clip, span, seconds };
    });
  }
  return { shots, voices, model, clips };
}

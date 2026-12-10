/**
 * The rows `exodus --help` lists: each command file's name and the summary after the dash on line one of its helpText
 * ("exodus <cmd> — <summary>"). A file with no run() is not a command: a part file another command imports, like
 * `workflow-video-read`, is left off. A file that fails to load is still listed, with no summary.
 */
export async function helpRows(
  names: readonly string[],
  load: (name: string) => Promise<object>,
): Promise<Array<[string, string]>> {
  const rows: Array<[string, string]> = [];
  for (const name of names) {
    let mod: { run?: unknown; helpText?: unknown };
    try {
      mod = await load(name);
    } catch {
      rows.push([name, ""]);
      continue;
    }
    if (typeof mod.run !== "function") continue;
    const firstLine = (typeof mod.helpText === "string" ? mod.helpText : "").split("\n").map((s) => s.trim()).find(Boolean) ?? "";
    const m = firstLine.match(/—\s*(.+)$/);
    rows.push([name, m ? m[1].trim() : ""]);
  }
  return rows;
}

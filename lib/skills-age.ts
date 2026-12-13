import { pkgRef } from "./channel.js";
import { readStateFile } from "./layout.js";
import { compareVersions } from "./release.js";
import { getVersion } from "./version.js";

/** Commands that refresh the skills themselves, or report their age already (doctor), and print no line. */
export const SKILLS_AGE_QUIET_COMMANDS: ReadonlySet<string> = new Set(["init", "update", "setup", "doctor"]);

/**
 * One line when this folder's skills were written by an older CLI than the one running (state.json
 * `scaffoldVersion`), else null. On an untagged `npx` the next command runs a newer CLI than the skills in the folder;
 * this line, and the AGENTS.md rule that answers it, gets the agent to run `update`. Printed on stderr, so `--json`
 * output stays clean. A folder stamped by a newer CLI (a beta, then an older `latest`) prints nothing.
 */
export function olderSkillsLine(root: string, running: string = getVersion()): string | null {
  const stamped = readStateFile(root).scaffoldVersion;
  if (typeof stamped !== "string" || stamped === "" || running === "unknown") return null;
  if (compareVersions(stamped, running) >= 0) return null;
  return `Skills are older than this Exodus (${stamped}, CLI ${running}). Run: npx ${pkgRef()} update`;
}

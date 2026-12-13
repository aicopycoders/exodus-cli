import { pkgRef } from "./channel.js";
import { readStateFile } from "./layout.js";
import { compareVersions } from "./release.js";
import { getVersion } from "./version.js";
export const SKILLS_AGE_QUIET_COMMANDS = new Set(["init", "update", "setup", "doctor"]);
export function olderSkillsLine(root, running = getVersion()) {
    const stamped = readStateFile(root).scaffoldVersion;
    if (typeof stamped !== "string" || stamped === "" || running === "unknown")
        return null;
    if (compareVersions(stamped, running) >= 0)
        return null;
    return `Skills are older than this Exodus (${stamped}, CLI ${running}). Run: npx ${pkgRef()} update`;
}

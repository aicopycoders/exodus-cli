import { pkgRef } from "./channel.js";
import fs from "node:fs";
import path from "node:path";
import { getCliTelemetryHeaders } from "./telemetry.js";
import { readStateFile } from "./layout.js";
import { sha256Text } from "./skill-hash.js";
import { getVersion } from "./version.js";
import { lastFour, readFolderKey } from "./env-write.js";
import { serverRefusal } from "./known-servers.js";
export async function checkKey(fetchImpl, apiUrl, key, opts) {
    const refusal = serverRefusal(apiUrl, { sameSource: !opts.addressFromElsewhere });
    if (refusal)
        return { kind: "unreachable", message: refusal };
    let res;
    try {
        res = await fetchImpl(`${apiUrl}/api/v2/whoami`, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${key}`,
                ...getCliTelemetryHeaders(),
                ...(opts.setupCheck ? { "X-Exodus-Setup-Check": "1" } : {}),
            },
            signal: AbortSignal.timeout(15_000),
        });
    }
    catch {
        return { kind: "unreachable", message: `Could not reach ${apiUrl}.` };
    }
    if (res.status === 401 || res.status === 403)
        return { kind: "refused", status: res.status };
    if (!res.ok)
        return { kind: "unreachable", message: `${apiUrl} answered HTTP ${res.status}.` };
    let d = {};
    try {
        d = (await res.json());
    }
    catch {
        return { kind: "unreachable", message: `${apiUrl} did not answer as Exodus does.` };
    }
    const s = (v) => (typeof v === "string" && v ? v : null);
    return { kind: "works", brand: s(d.workspaceName), brandSlug: s(d.workspaceSlug), email: s(d.userEmail) };
}
const GUIDE_HASH_FILES = {
    "CLAUDE.md": path.join(".exodus", "claude-md-written.sha256"),
    "AGENTS.md": path.join(".exodus", "agents-md-written.sha256"),
};
export function changedGuideFiles(root) {
    const out = [];
    for (const [file, hashFile] of Object.entries(GUIDE_HASH_FILES)) {
        try {
            const want = fs.readFileSync(path.join(root, hashFile), "utf8").trim();
            if (sha256Text(fs.readFileSync(path.join(root, file), "utf8")) !== want)
                out.push(file);
        }
        catch {
            out.push(file);
        }
    }
    return out;
}
export async function setupStatus(root, agents, fetchImpl) {
    const stamped = readStateFile(root).scaffoldVersion;
    const skillsVersion = typeof stamped === "string" && stamped ? stamped : null;
    const cliVersion = getVersion();
    const skillsCurrent = skillsVersion === cliVersion && fs.existsSync(path.join(root, ".claude", "skills"));
    const changed = changedGuideFiles(root);
    const folderKey = readFolderKey(root);
    let works = null;
    let account = null;
    let brand = readStateFile(root).activeBrand ?? null;
    let problem = null;
    if (folderKey?.apiUrl) {
        const check = await checkKey(fetchImpl, folderKey.apiUrl, folderKey.key, { addressFromElsewhere: !folderKey.apiUrlInFile });
        if (check.kind === "works") {
            works = true;
            account = check.email;
            brand = check.brand ?? check.brandSlug ?? brand;
        }
        else if (check.kind === "refused") {
            works = false;
            problem = `The key in .env is not accepted any more. Run: npx ${pkgRef()} setup`;
        }
        else {
            problem = check.message;
        }
    }
    else {
        problem = folderKey ? `No EXODUS_API_URL in .env yet. Run: npx ${pkgRef()} setup` : `No key in .env yet. Run: npx ${pkgRef()} setup`;
    }
    if (!skillsCurrent && !problem)
        problem = `Skills are not current. Run: npx ${pkgRef()} setup`;
    return {
        ready: works === true && skillsCurrent,
        agents: agents.map((a) => ({ id: a.id, label: a.label })),
        skillsCurrent,
        skillsVersion,
        cliVersion,
        guideFilesOurs: changed.length === 0,
        changedGuideFiles: changed,
        key: {
            present: folderKey !== null,
            works,
            lastFour: folderKey ? lastFour(folderKey.key) : null,
            line: folderKey?.name ?? null,
        },
        account,
        brand,
        problem,
    };
}
export function statusLines(s, login = null) {
    const yes = (b) => (b === null ? "not checked" : b ? "yes" : "no");
    return [
        `Agents on this computer: ${s.agents.length ? s.agents.map((a) => a.label).join(", ") : "none found"}`,
        `Skills current: ${yes(s.skillsCurrent)} (written by ${s.skillsVersion ?? "no version"}, CLI ${s.cliVersion})`,
        `Guide files as Exodus wrote them: ${s.guideFilesOurs ? "yes" : `no (${s.changedGuideFiles.join(", ")})`}`,
        `Key: ${s.key.present ? `${s.key.line} ${s.key.lastFour}, works: ${yes(s.key.works)}` : "none"}`,
        ...(s.account ? [`Account: ${s.account}`] : []),
        `Brand: ${s.brand ?? "unknown"}`,
        s.ready ? "Ready." : `Not ready. ${s.problem ?? ""}`.trim(),
        ...(s.ready && login ? [login] : []),
    ];
}

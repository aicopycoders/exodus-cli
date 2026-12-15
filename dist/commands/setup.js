import fs from "node:fs";
import path from "node:path";
import { getChannel, pkgRef } from "../lib/channel.js";
import { findAgents } from "../lib/agents.js";
import { findParentRoot, readStateFile } from "../lib/layout.js";
import { setCliAgent } from "../lib/telemetry.js";
import { checkEnvPermissions } from "../lib/doctor-checks.js";
import { AGENT_WAIT_MS, PENDING_FILE, SERVER_AGENT_IDS, clearEndedLogin, clearPending, openBrowser, pollUntilAnswer, readPending, loginStatus, savePending, setupDashboardUrl, startDeviceLogin, } from "../lib/device-login.js";
import { envPathOf, ensureGitignoreLine, folderProblem, lastFour, otherKeyLine, readFolderApiUrl, readFolderKey, sameHost, writeKey, } from "../lib/env-write.js";
import { checkKey, setupStatus, statusLines } from "../lib/setup-check.js";
import { pullKeysInto, readEnvValue } from "../lib/keys-sync.js";
import { noteCopiedFromFile } from "../lib/known-servers.js";
import { BACKUP_AGENT_LINE, restartLines, localRoot, scaffoldInit, skillReportLines } from "./init.js";
export const helpText = `
exodus setup — set up Exodus in this folder for your coding agent, and sign in

Usage:
  exodus setup skip-drive [--yes] [--json]  Preview skipping Google Drive for this account
  exodus setup finish [--yes] [--json]      Preview finishing Setup guide for this account
  npx ${pkgRef()} setup                  Write the skills and guide files, sign in, check
  npx ${pkgRef()} setup --wait           Go on with a sign-in that is waiting for Allow
  npx ${pkgRef()} setup --wait --match <number>
                                         Give the 4-digit number the Allow page showed
  npx ${pkgRef()} setup --status         Show what is in place here (add --json for JSON)
  npx ${pkgRef()} setup --new-key        Sign in for a new key even when the one in .env works

Options:
  --agent <id>     The agent that runs this: claude-code, codex, cursor or antigravity
  --no-browser     Do not open the browser; print the link only
  --json           One JSON object on stdout; the lines for the member go to stderr

It writes the Exodus skills to .claude/skills/ and .agents/skills/, AGENTS.md and
CLAUDE.md (as exodus update does). A working key in .env is kept, with no sign-in.
Otherwise it prints a link and a code and opens the browser: the member checks the
code and presses Allow. The key goes into .env (never shown); then it pulls the
member's model keys, syncs the brand folders and makes one free test call.

Without a terminal (an agent's tool call) it waits 90 seconds for Allow, then stops
with exit code 2: run \`npx ${pkgRef()} setup --wait\` to go on. Exit code 1: it stopped.
Never press Allow for the member, and never read or print .env.
`.trim();
const MATCH_RE = /^[1-9]\d{3}$/;
export function pickAgent(flag, agents) {
    if (typeof flag === "string" && SERVER_AGENT_IDS.has(flag))
        return flag;
    const known = agents.filter((a) => SERVER_AGENT_IDS.has(a.id));
    return known.length === 1 ? known[0].id : "other";
}
const NOT_HERE_LINES = [
    "Sign-in with a code is not switched on for this Exodus yet. Nothing was changed in .env.",
    'Open Settings → Developers and choose "Copy .env block" (or "Make key for this folder" under Other or shell).',
    "Paste the block into .env yourself. Never paste it in chat.",
    `Then run: npx ${pkgRef()} setup`,
];
function stop(deps, step, lines, exitCode = 1, extra = {}) {
    for (const l of lines)
        deps.out(l);
    return { exitCode, json: { ok: false, ready: false, step, message: lines.join(" "), ...extra } };
}
export async function runSetup(root, flags, deps) {
    const agents = deps.agents ?? findAgents();
    const agent = pickAgent(flags.agent, agents);
    setCliAgent(agent === "other" ? null : agent);
    if (flags.status === true) {
        const s = await setupStatus(root, agents, deps.fetch);
        const login = loginStatus(root, deps.now(), setupDashboardUrl({
            override: process.env.EXODUS_DASHBOARD_URL, apiUrl: readFolderApiUrl(root),
        }), s.key.works === true);
        if (!s.ready && login)
            s.problem = s.key.works === true && s.problem ? `${s.problem} ${login}` : login;
        for (const l of statusLines(s, login))
            deps.out(l);
        return { exitCode: s.ready ? 0 : 1, json: { ok: true, ...s, ...(s.ready && login ? { login } : {}) } };
    }
    let match;
    if (flags.match !== undefined) {
        if (typeof flags.match !== "string" || !MATCH_RE.test(flags.match)) {
            return stop(deps, "bad_match", ["--match is the 4-digit number the Allow page showed, for example --match 4712."]);
        }
        match = Number(flags.match);
    }
    const problem = folderProblem(root);
    if (problem)
        return stop(deps, "folder", [problem]);
    let pending = null;
    let replaced = null;
    const folders = [];
    const wait = flags.wait === true || match !== undefined;
    if (wait) {
        pending = readPending(root, setupDashboardUrl({ override: process.env.EXODUS_DASHBOARD_URL, apiUrl: readFolderApiUrl(root) }));
        if (!pending)
            return stop(deps, "no_request", [`No sign-in is waiting in this folder. Run: npx ${pkgRef()} setup`]);
        replaced = readFolderKey(root);
    }
    else {
        let r;
        try {
            r = scaffoldInit(root, { agents });
        }
        catch (err) {
            const e = err;
            const where = e.path ? ` (${path.relative(root, e.path) || "."})` : "";
            return stop(deps, "files", [`Could not write the Exodus files here: ${e.code ?? e.message}${where}. Nothing in .env was changed.`]);
        }
        folders.push(...r.skillFolders);
        ensureGitignoreLine(root, PENDING_FILE.split(path.sep).join("/"));
        deps.out(`Wrote ${r.skills.length} Exodus skills into ${r.skillFolders.map((f) => `${f}/`).join(" and ")}, and AGENTS.md and CLAUDE.md.`);
        for (const line of skillReportLines(r))
            deps.out(line);
        for (const [file, backup] of [["CLAUDE.md", r.claudeMdBackup], ["AGENTS.md", r.agentsMdBackup]]) {
            if (!backup)
                continue;
            deps.out(`The member's ${file} had their own lines. A copy is at ${backup}; the new ${file} is in place.`);
            deps.out(`For the agent: ${BACKUP_AGENT_LINE}`);
        }
        const existing = readFolderKey(root);
        if (existing?.apiUrl && flags["new-key"] !== true) {
            const check = await checkKey(deps.fetch, existing.apiUrl, existing.key, { addressFromElsewhere: !existing.apiUrlInFile });
            if (check.kind === "works")
                return finish(root, existing.key, existing.apiUrl, true, agents, folders, deps);
            if (check.kind === "unreachable") {
                return stop(deps, "unreachable", [`${check.message} The key in .env was not checked, so it was kept. Later, run npx ${pkgRef()} setup.`]);
            }
            deps.out(`The key in .env (${lastFour(existing.key)}) is not accepted any more. Signing in for a new one.`);
        }
        replaced = existing;
        const folderApiUrl = readFolderApiUrl(root);
        const dashboard = setupDashboardUrl({ override: process.env.EXODUS_DASHBOARD_URL, apiUrl: folderApiUrl });
        if (!dashboard) {
            return stop(deps, "unknown_server", [
                `This folder talks to ${folderApiUrl}, whose dashboard this CLI does not know. Set EXODUS_DASHBOARD_URL to it, then run npx ${pkgRef()} setup again.`,
            ]);
        }
        const started = await startDeviceLogin(deps, dashboard, agent);
        if (started.kind === "not_here")
            return stop(deps, "not_switched_on", NOT_HERE_LINES);
        if (started.kind === "failed")
            return stop(deps, "start_failed", [started.message]);
        const s = started.start;
        pending = {
            deviceCode: s.device_code,
            userCode: s.user_code,
            link: s.verification_uri_complete,
            dashboard,
            interval: s.interval,
            expiresAt: deps.now() + s.expires_in * 1000,
            ...(flags["new-key"] === true ? { newKey: true } : {}),
        };
        savePending(root, pending);
        const opened = flags.browser !== false && deps.openBrowser(pending.link);
        deps.out("");
        deps.out(`Sign in to Exodus: ${pending.link}`);
        deps.out(`Code: ${pending.userCode}`);
        deps.out(`For the member: ${opened ? "the page is open in your browser" : "open the link on any device"}. ` +
            `Check that it shows the code ${pending.userCode}, then press Allow. ` +
            `Press Allow only if you just asked for this setup.`);
    }
    const answer = await pollUntilAnswer(deps, pending, deps.isTTY ? Number.POSITIVE_INFINITY : AGENT_WAIT_MS, match, {
        waitFirst: wait,
    });
    const waiting = { user_code: pending.userCode, verification_uri_complete: pending.link };
    if (answer.kind === "timeout" || answer.kind === "needs_match" || answer.kind === "wrong_match")
        savePending(root, pending);
    switch (answer.kind) {
        case "timeout":
            return stop(deps, "waiting", [`Still waiting for Allow. When the member has pressed Allow, run: npx ${pkgRef()} setup --wait`], 2, waiting);
        case "needs_match":
            return stop(deps, "needs_match", [
                "Allow came from another network, so the page shows a 4-digit number. Ask the member for it, then run:",
                `npx ${pkgRef()} setup --wait --match <number>`,
            ], 2, waiting);
        case "wrong_match":
            return stop(deps, "wrong_match", [
                `That is not the number the page showed${answer.triesLeft === null ? "" : ` (${answer.triesLeft} tries left)`}. Ask the member again, then run:`,
                `npx ${pkgRef()} setup --wait --match <number>`,
            ], 2, waiting);
        case "key":
            break;
        default: {
            if (answer.kind === "ended")
                savePending(root, { ended: answer.error });
            else
                clearPending(root);
            if (answer.kind === "not_here")
                return stop(deps, "not_switched_on", NOT_HERE_LINES);
            if (answer.kind === "failed")
                return stop(deps, "failed", [`The sign-in stopped: ${answer.message}`]);
            if (answer.kind === "lost") {
                return stop(deps, "lost", [
                    answer.message,
                    "If the member already pressed Allow, that key is on their keys list, unused: revoke it there.",
                    `Then run: npx ${pkgRef()} setup`,
                ]);
            }
            if (answer.kind !== "ended")
                return stop(deps, "failed", [`The sign-in stopped. Run: npx ${pkgRef()} setup`]);
            const line = answer.error === "access_denied"
                ? `The member pressed Not me, or the number was wrong too often. Nothing was made. Run: npx ${pkgRef()} setup`
                : `This sign-in has ended. Run: npx ${pkgRef()} setup`;
            return stop(deps, answer.error, [line]);
        }
    }
    clearPending(root);
    const unused = `The new key (${lastFour(answer.key)}) is on the member's keys list, unused: revoke it there.`;
    const folderApiUrl = readFolderApiUrl(root);
    const apiUrl = answer.apiUrl ?? folderApiUrl;
    if (!apiUrl) {
        return stop(deps, "no_api_url", ["The server did not say where its API is, so no key was saved. Nothing was changed in .env.", unused]);
    }
    if (folderApiUrl && !sameHost(apiUrl, folderApiUrl)) {
        return stop(deps, "other_server", [
            `The new key is for ${apiUrl}, but this folder talks to ${folderApiUrl}. No key was saved; nothing was changed in .env.`,
            unused,
        ]);
    }
    try {
        writeKey(root, answer.key, apiUrl, replaced);
    }
    catch (err) {
        const code = err.code ?? "an error";
        return stop(deps, "env_write_failed", [`Could not write .env (${code}), so the new key was not saved.`, unused]);
    }
    deps.out(`Saved the new key in .env (${lastFour(answer.key)})${answer.label ? `, named "${answer.label}"` : ""}.`);
    if ((flags["new-key"] === true || pending.newKey) && replaced && replaced.key !== answer.key) {
        deps.out(`Setup did not revoke the old key (${lastFour(replaced.key)}). To revoke it, open Settings → Developers and choose Revoke.`);
    }
    return finish(root, answer.key, apiUrl, false, agents, folders, deps);
}
async function finish(root, key, apiUrl, kept, agents, folders, deps) {
    if (kept) {
        clearEndedLogin(root);
        deps.out(`The key in .env (${lastFour(key)}) works, so it was kept. No sign-in needed.`);
    }
    const pulled = await deps.pullKeys(root, kept);
    deps.out(pulled === null
        ? `Could not pull the member's model keys now. Later, run: npx ${pkgRef()} keys pull`
        : pulled.count === 0
            ? "No model keys to pull into .env (Settings → Developers)."
            : `Pulled ${pulled.count} of the member's model keys into .env.`);
    for (const line of pulled?.heldBack ?? [])
        deps.out(line);
    if (pulled !== null && !pulled.heldBack.length && !readEnvValue(path.join(root, ".env"), "GENESIS_API_KEY")) {
        deps.out(`No Genesis key yet: on the dashboard, connect Genesis (Settings → Developers), then run: npx ${pkgRef()} keys pull`);
    }
    const brands = await deps.syncBrands(root);
    if (brands?.length)
        deps.out(`Brand folders: ${brands.join(", ")}`);
    const perm = checkEnvPermissions(root);
    if (perm)
        deps.out(`${perm.label}: ${perm.detail}. Fix: ${perm.fix}`);
    const fromElsewhere = !readFolderKey(root)?.apiUrlInFile;
    const check = await checkKey(deps.fetch, apiUrl, key, { setupCheck: true, addressFromElsewhere: fromElsewhere });
    if (check.kind !== "works") {
        const why = check.kind === "refused" ? `the server refused the key (HTTP ${check.status})` : check.message;
        return stop(deps, "check_failed", [`The test call failed: ${why}. Run: npx ${pkgRef()} doctor`]);
    }
    const other = otherKeyLine(root);
    if (other) {
        deps.out(`.env also has ${other.name} (${other.lastFour}), which Exodus does not use. If it is not needed, revoke it on the dashboard.`);
    }
    if (check.email)
        deps.out(`The key belongs to ${check.email}.`);
    const brand = check.brand ?? check.brandSlug ?? readStateFile(root).activeBrand ?? null;
    const names = agents.filter((a) => SERVER_AGENT_IDS.has(a.id)).map((a) => a.label);
    deps.out("");
    deps.out(`Ready. Exodus works in ${names.length ? names.join(", ") : "this folder"}.`);
    for (const line of restartLines(agents))
        deps.out(line);
    const ref = getChannel() === "latest" ? "@aicopycoders/exodus" : pkgRef();
    deps.out(`Try: Run npx ${ref} whoami and tell me which brand is active.`);
    return {
        exitCode: 0,
        json: { ok: true, ready: true, step: "ready", key_kept: kept, key: lastFour(key), account: check.email, brand, folders, agents: agents.map((a) => a.id) },
    };
}
async function syncBrandFolders(root) {
    const { syncBrands } = await import("./init.js");
    const res = await syncBrands(root);
    if (!("synced" in res))
        return null;
    if (res.synced.length === 1 && !readStateFile(root).activeBrand) {
        const { setActiveBrand } = await import("../lib/state.js");
        setActiveBrand(res.synced[0]);
    }
    return res.synced;
}
export function setupRoot(flags, cwd = process.cwd()) {
    if (typeof flags.root === "string")
        return path.resolve(localRoot(flags.root));
    const parent = findParentRoot(cwd);
    return parent === cwd || fs.existsSync(path.join(parent, ".exodus", "state.json")) ? parent : cwd;
}
export async function run(flags) {
    const action = process.argv.slice(3).find(arg => arg !== "--json" && arg !== "--yes");
    if (action === "finish" || action === "skip-drive")
        return (await import("./member-actions.js")).memberAction();
    const root = setupRoot(flags);
    process.chdir(root);
    const json = flags.json === true;
    const { reloadConfig } = await import("../lib/client.js");
    const result = await runSetup(root, flags, {
        fetch: (...a) => fetch(...a),
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        now: () => Date.now(),
        isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY),
        openBrowser: (link) => openBrowser(link),
        pullKeys: (r, kept) => {
            const k = readFolderKey(r);
            if (k?.apiUrl) {
                process.env.EXODUS_API_KEY = k.key;
                process.env.EXODUS_API_URL = k.apiUrl;
                noteCopiedFromFile("EXODUS_API_KEY", k.key, envPathOf(r));
                if (k.apiUrlInFile)
                    noteCopiedFromFile("EXODUS_API_URL", k.apiUrl, envPathOf(r));
            }
            reloadConfig();
            return pullKeysInto(r, kept);
        },
        syncBrands: syncBrandFolders,
        out: (line) => (json ? console.error(line) : console.log(line)),
    });
    if (json)
        console.log(JSON.stringify(result.json));
    process.exitCode = result.exitCode;
}

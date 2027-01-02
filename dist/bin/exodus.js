#!/usr/bin/env node
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import { loadWorkspaceEnv } from "../lib/load-env.js";
loadWorkspaceEnv();
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { dirname, join } from "node:path";
import { getVersion } from "../lib/version.js";
import { parseArgs } from "../lib/args.js";
import { helpRows } from "../lib/help-summary.js";
import { setActiveCliCommand } from "../lib/telemetry.js";
import { runVideoStep } from "../lib/video-steps.js";
import { CLI_CRASH_REPORTS_SWITCHED_ON, CLI_CRASH_SENT_NOTICE, reportCliCrash } from "../lib/crash-report.js";
import { takeNoTelemetryFlag } from "../lib/telemetry-opt-out.js";
import { enableServerNotice } from "../lib/server-notice.js";
import { findParentRoot } from "../lib/layout.js";
import { SKILLS_AGE_QUIET_COMMANDS, olderSkillsLine } from "../lib/skills-age.js";
import { recordRunAtExit, sendCrashReport, sendPendingReports } from "../lib/problem-report.js";
const OTHER_COMMANDS = new Set([
    "home",
    "browse",
    "guide",
    "copy",
    "runs",
    "status",
    "read-doc",
    "whoami",
    "settings",
    "brand",
    "primer",
    "foundation",
    "drive",
    "doctor",
    "init",
    "setup",
    "telemetry",
    "update",
    "migrate",
    "segment",
    "files",
    "studio",
    "workflow",
    "presets",
    "session",
    "bank",
    "hooks",
    "ads",
    "comments",
    "top-ads",
    "top-brands",
    "ad-templates",
    "feedback",
]);
const HIDDEN_COMMANDS = new Set([
    "creative",
    "template",
    "idea",
    "swipe",
    "video",
    "script",
]);
const EXAMPLES = [
    "exodus brand preview <slug>",
    "exodus ad-templates examples <id> --shared",
    "exodus copy list --json",
    "exodus files list --json",
    "exodus settings status --json",
    'exodus home setup',
    'exodus genesis run --brief "joint pain relief in 30 days" --variants 6',
    'exodus genesis run --brief brief.txt --seeds seeds.txt',
    'exodus image --ad "grounding sheets reduce inflammation"',
    'exodus image --type template --input "1. first ad ... 2. second ad ..."',
    'exodus image --type ref-match --refs k57abc123,k57def456 --subject "morning routine"',
    'exodus template ad-types',
    'exodus meme recommend --brief "grounding sheets reduce inflammation"',
    'exodus meme run --brief "grounding sheets reduce inflammation" --formats \'[...]\'',
    'exodus browse',
    'exodus guide search "workflow" --json',
    "exodus runs list --json",
    "exodus studio list --json",
    'exodus hooks list --min-score 10',
    'exodus ads list --sort cost-per-result',
    'exodus comments list --ad <adId>',
    'exodus status --id <runId> --type genesis',
];
function installedCommands() {
    const here = dirname(fileURLToPath(import.meta.url));
    const cmdDir = join(here, "..", "commands");
    try {
        return readdirSync(cmdDir)
            .filter((f) => f.endsWith(".js"))
            .map((f) => f.slice(0, -3));
    }
    catch {
        return [];
    }
}
async function buildHelp() {
    const names = installedCommands().sort();
    const present = new Set(names);
    const pipeline = [];
    const other = [];
    const shown = names.filter((name) => !HIDDEN_COMMANDS.has(name) && !HIDDEN_COMMANDS.has(name.split("-")[0]));
    for (const [name, summary] of await helpRows(shown, (name) => import(__rewriteRelativeImportExtension(`../commands/${name}.js`)))) {
        (OTHER_COMMANDS.has(name) ? other : pipeline).push([name, summary]);
    }
    other.push(["help", "Show this help message"]);
    const fmt = (rows) => rows.map(([n, s]) => `  ${n.padEnd(18)} ${s}`.trimEnd()).join("\n");
    const commonOptions = [
        "Common Options:",
        "  --awareness <level>    Awareness level: unaware, problem-aware, solution-aware, product-aware, most-aware",
        "  --wait                 Wait for completion (default)",
        "  --no-wait              Return immediately after starting",
        "  --help, -h             Show help (top-level or per-subcommand)",
        "  --version, -v          Print the installed exodus version",
    ].join("\n");
    const examples = EXAMPLES.filter((ex) => {
        const cmd = ex.replace(/^exodus\s+/, "").split(/\s+/)[0];
        return present.has(cmd);
    });
    const sections = [
        [
            "exodus — CLI for the Viral Ad Dashboard API",
            "",
            "Usage:",
            "  exodus <command> [options]",
            "  exodus <command> --help",
        ].join("\n"),
        `Pipeline Commands:\n${fmt(pipeline)}`,
        `Other Commands:\n${fmt(other)}`,
        commonOptions,
        `Examples:\n${examples.map((e) => `  ${e}`).join("\n")}`,
    ];
    return sections.filter((s) => s.trim() !== "").join("\n\n");
}
const noTelemetryFlag = takeNoTelemetryFlag();
const scoutRead = process.argv[2] === "hooks" && process.argv.slice(3).find(word => word !== "--json") === "scout";
const quietRead = process.argv[2] === "settings" || scoutRead;
let crashHandled = false;
function printLikeNode(err) {
    process.stderr.write(`${inspect(err)}\n\nNode.js ${process.version}\n`);
}
async function handleFatalCrash(err, origin = "main") {
    if (crashHandled)
        process.exit(1);
    crashHandled = true;
    if (quietRead) {
        const error = scoutRead ? "Could not read Scout. Try again." : "Could not read Settings. Try again.";
        if (process.argv.includes("--json"))
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exit(1);
    }
    if (origin === "main" || CLI_CRASH_REPORTS_SWITCHED_ON) {
        console.error("Fatal error:", err instanceof Error ? err.message : String(err));
    }
    else {
        printLikeNode(err);
    }
    if (CLI_CRASH_REPORTS_SWITCHED_ON) {
        const res = await reportCliCrash(err, { noTelemetryFlag });
        if (res.reported) {
            console.error(CLI_CRASH_SENT_NOTICE);
        }
    }
    await sendCrashReport(err);
    process.exit(1);
}
process.on("uncaughtException", (err) => {
    void handleFatalCrash(err, "uncaught");
});
process.on("unhandledRejection", (reason) => {
    void handleFatalCrash(reason, "uncaught");
});
process.on("exit", (code) => {
    if (!quietRead)
        recordRunAtExit(code);
});
async function main() {
    const { command, flags, occurrences } = parseArgs(process.argv);
    if (["--version", "-v", "-V", "version"].includes(command)) {
        console.log(getVersion());
        return;
    }
    if (!command || command === "help") {
        console.log(await buildHelp());
        return;
    }
    enableServerNotice({ readOnly: quietRead });
    let commandModule;
    try {
        commandModule = await import(__rewriteRelativeImportExtension(`../commands/${command}.js`));
    }
    catch {
        console.error(`Unknown command: "${command}"\n`);
        console.log(await buildHelp());
        process.exitCode = 1;
        return;
    }
    if (flags["help"] === true) {
        if (commandModule.helpText) {
            console.log(commandModule.subcommandHelp?.() ?? commandModule.helpText);
        }
        else {
            console.log(`No detailed help is available for "${command}" yet.\n`);
            console.log(await buildHelp());
        }
        return;
    }
    if (typeof commandModule.run !== "function") {
        console.error(`Command "${command}" does not export a run() function.`);
        process.exit(1);
    }
    if (!quietRead && !SKILLS_AGE_QUIET_COMMANDS.has(command)) {
        try {
            const line = olderSkillsLine(findParentRoot());
            if (line)
                console.error(line);
        }
        catch {
        }
    }
    setActiveCliCommand(command);
    if (!quietRead && command !== "telemetry")
        void sendPendingReports();
    await runVideoStep(process.argv.slice(2), occurrences, () => commandModule.run(flags, occurrences));
}
main().catch((err) => {
    void handleFatalCrash(err);
});

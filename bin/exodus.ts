#!/usr/bin/env node

// Load workspace .env BEFORE any module that may read process.env at import
// time. ES module imports are hoisted, so this runs before commands/* are
// dynamically imported. (S-N28: tester reported `EXODUS_SCOUT_CLIENT` in
// `.env` was being ignored because the CLI never read .env — only shell
// exports were respected.)
import { loadWorkspaceEnv } from "../lib/load-env.js";
loadWorkspaceEnv();

import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { dirname, join } from "node:path";
import { getVersion } from "../lib/version.js";
import { parseArgs, type FlagOccurrence } from "../lib/args.js";
import { helpRows } from "../lib/help-summary.js";
import { setActiveCliCommand } from "../lib/telemetry.js";
import { runVideoStep } from "../lib/video-steps.js";
import { CLI_CRASH_REPORTS_SWITCHED_ON, CLI_CRASH_SENT_NOTICE, reportCliCrash } from "../lib/crash-report.js";
import { takeNoTelemetryFlag } from "../lib/telemetry-opt-out.js";
import { enableServerNotice } from "../lib/server-notice.js";
import { findParentRoot } from "../lib/layout.js";
import { SKILLS_AGE_QUIET_COMMANDS, olderSkillsLine } from "../lib/skills-age.js";
import { recordRunAtExit, sendCrashReport, sendPendingReports } from "../lib/problem-report.js";

// Commands that are utilities rather than generative pipelines. Everything else
// present on disk is grouped under "Pipeline Commands".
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
  // Read-only windows on the brand's own synced Meta ads (#1627). They read
  // stored data rather than generating anything, so they belong beside `hooks`.
  "ads",
  "comments",
  // COP-466: read-only windows on Top ads, Top brands and Ad templates, the shared weekly chart.
  "top-ads",
  "top-brands",
  "ad-templates",
  // Feedback: a note to the Exodus team, or a problem report from the skill.
  "feedback",
]);

// Commands kept runnable (back-compat / power users) but hidden from the
// top-level --help Pipeline list.
// `image` is the front door for static-image creation; `creative` and
// `template` are its engines — drive them via `exodus image` or call them
// directly with `exodus creative …` / `exodus template …`.
// `idea` (Idea Bank) and `swipe` (competitor watchlist) front the deferred
// "write from a source other than a brief" surface — only brief-mode writing
// ships today, so they stay runnable for power users but are unadvertised
// until that layer is production-ready.
// `video` is for admins and video beta testers only (#958, #3251). Most members
// have neither, so listing it would offer them a door they can't open; the
// people who can use it reach it through `exodus video --help` and the skill.
const HIDDEN_COMMANDS = new Set([
  "creative",
  "template",
  "idea",
  "swipe",
  "video",
  // `script` is behind a feature gate too. Its skill and `exodus script --help` lead to it.
  "script",
]);

// Curated examples; each is shown only if its leading command is installed.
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

function installedCommands(): string[] {
  const here = dirname(fileURLToPath(import.meta.url)); // dist/bin
  const cmdDir = join(here, "..", "commands"); // dist/commands
  try {
    return readdirSync(cmdDir)
      .filter((f) => f.endsWith(".js"))
      .map((f) => f.slice(0, -3));
  } catch {
    return [];
  }
}

async function buildHelp(): Promise<string> {
  const names = installedCommands().sort();
  const present = new Set(names);

  const pipeline: Array<[string, string]> = [];
  const other: Array<[string, string]> = [];
  // Hidden commands stay runnable but are omitted from the help listing, and so are their part files
  // (`video-job`, `video-swipe`, ...), which are modules of `video`, not commands of their own.
  const shown = names.filter((name) => !HIDDEN_COMMANDS.has(name) && !HIDDEN_COMMANDS.has(name.split("-")[0]));
  for (const [name, summary] of await helpRows(shown, (name) => import(`../commands/${name}.js`))) {
    (OTHER_COMMANDS.has(name) ? other : pipeline).push([name, summary]);
  }
  other.push(["help", "Show this help message"]);

  const fmt = (rows: Array<[string, string]>) =>
    rows.map(([n, s]) => `  ${n.padEnd(18)} ${s}`.trimEnd()).join("\n");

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

  // Each section is a block; blank-filtered then joined with a blank line so an
  // absent optional section (e.g. multi-phase on a base install) leaves no gap.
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

// Taken out of argv before any parsing: commands with strict parsers never see it.
const noTelemetryFlag = takeNoTelemetryFlag();
// These reads leave the member folder and queued reports alone.
const scoutRead = process.argv[2] === "hooks" && process.argv.slice(3).find(word => word !== "--json") === "scout";
const quietRead = process.argv[2] === "settings" || scoutRead;
let crashHandled = false;

/** A stray uncaught error, printed the way Node's own handler prints it: the error, then the Node.js version. */
function printLikeNode(err: unknown): void {
  process.stderr.write(`${inspect(err)}\n\nNode.js ${process.version}\n`);
}

/**
 * `main` errors print "Fatal error: <message>" as before. A stray uncaught error is printed first, in Node's own
 * format (the old Sentry relay path, while switched on, keeps its "Fatal error" line). Both then send a short
 * `cli-crash` problem report (2 s cap; off with the telemetry switch) and exit 1, the exit code Node gives an
 * uncaught error.
 */
async function handleFatalCrash(err: unknown, origin: "main" | "uncaught" = "main"): Promise<never> {
  if (crashHandled) process.exit(1);
  crashHandled = true;
  if (quietRead) {
    const error = scoutRead ? "Could not read Scout. Try again." : "Could not read Settings. Try again.";
    if (process.argv.includes("--json")) console.log(JSON.stringify({ ok: false, error }));
    else console.error(error);
    process.exit(1);
  }
  if (origin === "main" || CLI_CRASH_REPORTS_SWITCHED_ON) {
    console.error("Fatal error:", err instanceof Error ? err.message : String(err));
  } else {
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

process.on("uncaughtException", (err: unknown) => {
  void handleFatalCrash(err, "uncaught");
});

process.on("unhandledRejection", (reason: unknown) => {
  void handleFatalCrash(reason, "uncaught");
});

// The command log: one line per run, written as the process ends, also when a command calls process.exit itself.
process.on("exit", (code: number) => {
  if (!quietRead) recordRunAtExit(code);
});

async function main() {
  const { command, flags, occurrences } = parseArgs(process.argv);

  // Version: handled before dispatch so `--version`/`-v` isn't treated as a command.
  if (["--version", "-v", "-V", "version"].includes(command)) {
    console.log(getVersion());
    return;
  }

  // Top-level help: no command, "help" command, or --help without a subcommand.
  // Printing paths return instead of process.exit: on macOS a pipe is written
  // asynchronously, and exiting right after console.log cut `exodus video --help`
  // read through a pipe at 8192 bytes. Returning lets Node flush stdout first.
  if (!command || command === "help") {
    console.log(await buildHelp());
    return;
  }

  // N6: a real run says which server it talks to when that is not the live one, or when it changed.
  enableServerNotice({ readOnly: quietRead });

  let commandModule: {
    run: (
      flags: Record<string, string | boolean>,
      occurrences: FlagOccurrence[],
    ) => Promise<void>;
    helpText?: string;
    /** COP-345: the part of helpText for the subcommand on the command line, or null for the whole. */
    subcommandHelp?: () => string | null;
  };
  try {
    commandModule = await import(`../commands/${command}.js`);
  } catch {
    console.error(`Unknown command: "${command}"\n`);
    console.log(await buildHelp());
    process.exitCode = 1;
    return;
  }

  // Per-subcommand help: `exodus <cmd> --help`, and `exodus <cmd> <sub> --help` where the module can tell its part (COP-345).
  if (flags["help"] === true) {
    if (commandModule.helpText) {
      console.log(commandModule.subcommandHelp?.() ?? commandModule.helpText);
    } else {
      console.log(`No detailed help is available for "${command}" yet.\n`);
      console.log(await buildHelp());
    }
    return;
  }

  if (typeof commandModule.run !== "function") {
    console.error(`Command "${command}" does not export a run() function.`);
    process.exit(1);
  }

  // Skills written by an older CLI than this one: one line on stderr, so the agent runs `update` (AGENTS.md says to).
  if (!quietRead && !SKILLS_AGE_QUIET_COMMANDS.has(command)) {
    try {
      const line = olderSkillsLine(findParentRoot());
      if (line) console.error(line);
    } catch {
      // Never let the notice stop a command.
    }
  }

  setActiveCliCommand(command);
  // Problem reports a failed run left in the log: sent in the background, in parallel, under one 2 s cap whose
  // timer never keeps the process open by itself. Each is tried once.
  // Not for `exodus telemetry`: a run that turns reports off must not send the waiting ones first.
  if (!quietRead && command !== "telemetry") void sendPendingReports();
  await runVideoStep(process.argv.slice(2), occurrences, () => commandModule.run(flags, occurrences));
}

main().catch((err: unknown) => {
  void handleFatalCrash(err);
});

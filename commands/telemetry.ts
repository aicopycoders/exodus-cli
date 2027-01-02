import { CLI_CRASH_REPORTS_SWITCHED_ON, getCliCrashOptOutReason } from "../lib/crash-report.js";
import { getCrashReporting, getCrashReportingPath, setCrashReporting } from "../lib/state.js";

export const helpText = `
exodus telemetry — Turn CLI telemetry (usage analytics and crash reports) on or off, or check status

Usage:
  exodus telemetry status   Show whether CLI telemetry is on or off
  exodus telemetry off      Turn CLI telemetry off for this workspace folder
  exodus telemetry on       Turn CLI telemetry back on for this workspace folder

CLI telemetry is the command name sent with each request (usage analytics) and crash reports.
For video swipes, the CLI reports the command name, whether it worked, how long it took and the installed video and editing skill versions so the team can trace a problem.
${CLI_CRASH_REPORTS_SWITCHED_ON
    ? `Crash reports are on by default once signed in with a CLI key, and send only
scrubbed error metadata and package stack frames through the Exodus back end.`
    : "Crash reports are not switched on in this CLI version: none are sent."}
The Exodus team reads problem reports in Sentry. Problem reports follow the same switch. Once signed in with a CLI key they send only the kind of problem,
an error code, the command name, a job id and the CLI version: never your chat or your words.
The saved setting applies to this workspace folder only (.exodus/state.json).
To turn CLI telemetry off everywhere, set EXODUS_NO_TELEMETRY=1 (or DO_NOT_TRACK=1) in your shell,
or add --no-telemetry to one command.
`.trim();

export interface TelemetryCommandOptions {
  root?: string;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
  errorLog?: (line: string) => void;
  /** Tests only: stands in for CLI_CRASH_REPORTS_SWITCHED_ON. */
  switchedOn?: boolean;
}

export function runTelemetry(
  subcommand: string | undefined,
  opts: TelemetryCommandOptions = {},
): boolean {
  const log = opts.log ?? console.log;
  const errorLog = opts.errorLog ?? console.error;
  const sub = (subcommand ?? "status").trim().toLowerCase();
  const switchedOn = opts.switchedOn ?? CLI_CRASH_REPORTS_SWITCHED_ON;
  const what = "CLI telemetry (usage analytics and crash reports)";
  const notYet = "Crash reports are not switched on in this CLI version, so none are sent.";
  const filePath = getCrashReportingPath(opts.root);

  if (sub === "off") {
    setCrashReporting(false, opts.root);
    log(`${what} is now off for this workspace folder (${filePath}).`);
    log("To turn it off in every folder, set EXODUS_NO_TELEMETRY=1 in your shell.");
    return true;
  }

  if (sub === "on") {
    setCrashReporting(true, opts.root);
    log(`${what} is now on for this workspace folder (${filePath}).`);
    const envReason = getCliCrashOptOutReason({ env: opts.env, root: opts.root });
    if (envReason) log(`Note: it is still off because of ${envReason}.`);
    else if (!switchedOn) log(notYet);
    return true;
  }

  if (sub === "status") {
    const saved = getCrashReporting(opts.root);
    const optOutReason = getCliCrashOptOutReason({ env: opts.env, root: opts.root });
    log(`${what}: ${optOutReason ? `off (${optOutReason})` : "on"}.`);
    if (!optOutReason && !switchedOn) log(notYet);
    log(`Saved workspace setting: ${saved === null ? "default (on)" : saved ? "on" : "off"} (${filePath}).`);
    log(`Problem reports: ${optOutReason ? `off (${optOutReason})` : "on"}.`);
    log("This setting is for this folder only. Set EXODUS_NO_TELEMETRY=1 to turn CLI telemetry off everywhere.");
    return true;
  }

  errorLog(`Unknown telemetry subcommand "${sub}" (use: status | off | on).`);
  return false;
}

export async function run(): Promise<void> {
  const rest = process.argv.slice(3).filter((arg) => !arg.startsWith("-"));
  if (!runTelemetry(rest[0])) process.exit(1);
}

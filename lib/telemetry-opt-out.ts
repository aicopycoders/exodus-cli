/**
 * One answer to "is CLI telemetry off?" for both crash reports and the usage-analytics request headers.
 * Off when any of: --no-telemetry, EXODUS_NO_TELEMETRY=1, DO_NOT_TRACK=1, or `exodus telemetry off` in this folder.
 */
import { findParentRoot } from "./layout.js";
import { getCrashReporting } from "./state.js";

export interface TelemetryOptOutInput {
  noTelemetryFlag?: boolean;
  env?: Record<string, string | undefined>;
  cwd?: string;
  root?: string;
  argv?: readonly string[];
}

let noTelemetryFlagTaken = false;

/**
 * Called once by bin/exodus.ts before argument parsing: removes every `--no-telemetry` from argv, so no command's own
 * parser ever sees it (several reject unknown flags), and remembers it for this process. Returns whether it was there.
 */
export function takeNoTelemetryFlag(argv: string[] = process.argv): boolean {
  for (let i = argv.length - 1; i >= 2; i--) {
    if (argv[i] === "--no-telemetry") {
      argv.splice(i, 1);
      noTelemetryFlagTaken = true;
    }
  }
  return noTelemetryFlagTaken;
}

function isTruthyFlag(val: string | undefined): boolean {
  if (!val) return false;
  const v = val.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

export function getTelemetryOptOutReason(opts: TelemetryOptOutInput = {}): string | null {
  const env = opts.env ?? process.env;
  if (opts.noTelemetryFlag || noTelemetryFlagTaken || (opts.argv ?? process.argv).includes("--no-telemetry")) {
    return "--no-telemetry";
  }
  if (isTruthyFlag(env.EXODUS_NO_TELEMETRY)) return "EXODUS_NO_TELEMETRY=1";
  if (isTruthyFlag(env.DO_NOT_TRACK)) return "DO_NOT_TRACK=1";
  const root = opts.root ?? (opts.cwd ? findParentRoot(opts.cwd) : undefined);
  if (getCrashReporting(root) === false) return "workspace setting in .exodus/state.json";
  return null;
}

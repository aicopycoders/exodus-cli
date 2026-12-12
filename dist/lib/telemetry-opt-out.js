import { findParentRoot } from "./layout.js";
import { getCrashReporting } from "./state.js";
let noTelemetryFlagTaken = false;
export function takeNoTelemetryFlag(argv = process.argv) {
    for (let i = argv.length - 1; i >= 2; i--) {
        if (argv[i] === "--no-telemetry") {
            argv.splice(i, 1);
            noTelemetryFlagTaken = true;
        }
    }
    return noTelemetryFlagTaken;
}
function isTruthyFlag(val) {
    if (!val)
        return false;
    const v = val.trim().toLowerCase();
    return v === "1" || v === "true" || v === "yes";
}
export function getTelemetryOptOutReason(opts = {}) {
    const env = opts.env ?? process.env;
    if (opts.noTelemetryFlag || noTelemetryFlagTaken || (opts.argv ?? process.argv).includes("--no-telemetry")) {
        return "--no-telemetry";
    }
    if (isTruthyFlag(env.EXODUS_NO_TELEMETRY))
        return "EXODUS_NO_TELEMETRY=1";
    if (isTruthyFlag(env.DO_NOT_TRACK))
        return "DO_NOT_TRACK=1";
    const root = opts.root ?? (opts.cwd ? findParentRoot(opts.cwd) : undefined);
    if (getCrashReporting(root) === false)
        return "workspace setting in .exodus/state.json";
    return null;
}

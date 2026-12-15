import { execFile } from "node:child_process";
import { envForChildCli } from "./known-servers.js";
import { FEEDBACK_CHILD_ENV } from "./problem-report.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
export const DOCTOR_LABELS = [
    ".env",
    ".env permissions",
    "Active brand",
    "Brand primer",
    "Brand resolution",
    "Brand-profile depth",
    "Claude CLI",
    "Dashboard API key",
    "Dashboard auth (dashboard-routed pipelines)",
    "Dashboard auth (image-ads path)",
    "Exodus CLI build",
    "Exodus version",
    "Genesis key (copy writing)",
    "Google Drive (dashboard)",
    "Imgflip login (classic memes — optional)",
    "Imgflip login (classic memes)",
    "LLM key (OpenRouter or Anthropic)",
    "Layout",
    "Node.js",
    "Workspace skills",
    "Workspace state (.exodus/state.json)",
    "brand-profile (Genesis depth)",
    "brand-profile",
    "kie.ai key (image renders)",
    "other",
];
const DOCTOR_LABEL_SET = new Set(DOCTOR_LABELS);
export const DOCTOR_TIMEOUT_MS = 20_000;
export const MAX_DOCTOR_CHECKS = 20;
export function pickDoctorChecks(stdout) {
    let parsed;
    try {
        parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() ?? "");
    }
    catch {
        return null;
    }
    const checks = parsed && typeof parsed === "object" ? parsed.checks : undefined;
    if (!Array.isArray(checks))
        return null;
    const out = [];
    for (const raw of checks.slice(0, MAX_DOCTOR_CHECKS)) {
        if (!raw || typeof raw !== "object")
            continue;
        const r = raw;
        if (typeof r.ok !== "boolean")
            continue;
        const check = {
            label: typeof r.label === "string" && DOCTOR_LABEL_SET.has(r.label) ? r.label : "other",
            ok: r.ok,
        };
        if (typeof r.warn === "boolean")
            check.warn = r.warn;
        if (typeof r.todo === "boolean")
            check.todo = r.todo;
        out.push(check);
    }
    return out;
}
function telemetryIsOff() {
    try {
        return getTelemetryOptOutReason() !== null;
    }
    catch {
        return true;
    }
}
export function runDoctorForFeedback(opts = {}) {
    const binPath = opts.binPath ?? process.argv[1];
    if (!binPath)
        return Promise.resolve(null);
    return new Promise((resolve) => {
        execFile(opts.execPath ?? process.execPath, [...process.execArgv, binPath, "doctor", "--json"], {
            cwd: opts.cwd ?? process.cwd(),
            timeout: opts.timeoutMs ?? DOCTOR_TIMEOUT_MS,
            maxBuffer: 1024 * 1024,
            env: {
                ...envForChildCli(),
                [FEEDBACK_CHILD_ENV]: "1",
                ...((opts.telemetryOff ?? telemetryIsOff()) ? { EXODUS_NO_TELEMETRY: "1" } : {}),
            },
        }, (_error, stdout) => resolve(pickDoctorChecks(String(stdout ?? ""))));
    });
}

/**
 * The doctor attach of `exodus feedback` (feedback, PR 2): runs `exodus doctor --json` as a child and keeps only
 * `{ label, ok, warn, todo }` per check. `detail` and `fix` are dropped: they hold paths and host names. A label not
 * in the closed list is sent as `other`.
 */
import { execFile } from "node:child_process";
import { envForChildCli } from "./known-servers.js";
import { FEEDBACK_CHILD_ENV } from "./problem-report.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";

/** A copy of `DOCTOR_LABELS` in `convex/lib/feedback/fields.ts`; `exodus/__tests__/feedback-doctor.test.ts` keeps them equal. */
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
] as const;
const DOCTOR_LABEL_SET: ReadonlySet<string> = new Set(DOCTOR_LABELS);

export const DOCTOR_TIMEOUT_MS = 20_000;
export const MAX_DOCTOR_CHECKS = 20;

export interface FeedbackDoctorCheck {
  label: string;
  ok: boolean;
  warn?: boolean;
  todo?: boolean;
}

/** The closed part of `exodus doctor --json` output, or null when it is not that output. */
export function pickDoctorChecks(stdout: string): FeedbackDoctorCheck[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() ?? "");
  } catch {
    return null;
  }
  const checks = parsed && typeof parsed === "object" ? (parsed as { checks?: unknown }).checks : undefined;
  if (!Array.isArray(checks)) return null;
  const out: FeedbackDoctorCheck[] = [];
  for (const raw of checks.slice(0, MAX_DOCTOR_CHECKS)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.ok !== "boolean") continue;
    const check: FeedbackDoctorCheck = {
      label: typeof r.label === "string" && DOCTOR_LABEL_SET.has(r.label) ? r.label : "other",
      ok: r.ok,
    };
    if (typeof r.warn === "boolean") check.warn = r.warn;
    if (typeof r.todo === "boolean") check.todo = r.todo;
    out.push(check);
  }
  return out;
}

export interface RunDoctorOptions {
  execPath?: string;
  binPath?: string;
  timeoutMs?: number;
  cwd?: string;
  /** Default: this run's telemetry switch. `--no-telemetry` lives only in this process, so the child is told by env. */
  telemetryOff?: boolean;
}

function telemetryIsOff(): boolean {
  try {
    return getTelemetryOptOutReason() !== null;
  } catch {
    return true;
  }
}

/** Runs `exodus doctor --json` in a child (20 s cap). Null when it cannot run or prints no checks. */
export function runDoctorForFeedback(opts: RunDoctorOptions = {}): Promise<FeedbackDoctorCheck[] | null> {
  const binPath = opts.binPath ?? process.argv[1];
  if (!binPath) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      opts.execPath ?? process.execPath,
      // execArgv keeps a loader the parent runs under (tsx in development); empty for the installed package.
      [...process.execArgv, binPath, "doctor", "--json"],
      {
        cwd: opts.cwd ?? process.cwd(),
        timeout: opts.timeoutMs ?? DOCTOR_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
        env: {
          // The child loads the folder's `.env` itself, so it too knows which values came from that file.
          ...envForChildCli(),
          [FEEDBACK_CHILD_ENV]: "1",
          ...((opts.telemetryOff ?? telemetryIsOff()) ? { EXODUS_NO_TELEMETRY: "1" } : {}),
        },
      },
      // Doctor exits 1 when a check fails; its JSON is still on stdout.
      (_error, stdout) => resolve(pickDoctorChecks(String(stdout ?? ""))),
    );
  });
}

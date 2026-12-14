export declare const DOCTOR_LABELS: readonly [".env", ".env permissions", "Active brand", "Brand primer", "Brand resolution", "Brand-profile depth", "Claude CLI", "Dashboard API key", "Dashboard auth (dashboard-routed pipelines)", "Dashboard auth (image-ads path)", "Exodus CLI build", "Exodus version", "Genesis key (copy writing)", "Google Drive (dashboard)", "Imgflip login (classic memes — optional)", "Imgflip login (classic memes)", "LLM key (OpenRouter or Anthropic)", "Layout", "Node.js", "Workspace skills", "Workspace state (.exodus/state.json)", "brand-profile (Genesis depth)", "brand-profile", "kie.ai key (image renders)", "other"];
export declare const DOCTOR_TIMEOUT_MS = 20000;
export declare const MAX_DOCTOR_CHECKS = 20;
export interface FeedbackDoctorCheck {
    label: string;
    ok: boolean;
    warn?: boolean;
    todo?: boolean;
}
export declare function pickDoctorChecks(stdout: string): FeedbackDoctorCheck[] | null;
export interface RunDoctorOptions {
    execPath?: string;
    binPath?: string;
    timeoutMs?: number;
    cwd?: string;
    telemetryOff?: boolean;
}
export declare function runDoctorForFeedback(opts?: RunDoctorOptions): Promise<FeedbackDoctorCheck[] | null>;

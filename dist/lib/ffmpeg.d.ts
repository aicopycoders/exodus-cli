import type { DoctorCheckResult } from "./doctor-checks.js";
export type Ffmpeg = {
    path: string;
} | {
    path: null;
    missing: string[] | null;
    decoder?: string;
};
type Run = (program: string, args: string[]) => string | null;
export declare function findFfmpeg({ env, platform, run }?: {
    env?: Readonly<Record<string, string | undefined>>;
    platform?: string;
    run?: Run;
}): Ffmpeg;
export declare function ffmpegLine(found: Ffmpeg, platform?: string): string | null;
export declare function checkFfmpeg(found?: Ffmpeg, platform?: string): DoctorCheckResult;
export declare function decodeFault(program: string, film: string): string | null;
export {};

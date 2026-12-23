// FFmpeg on the member's computer. Claude edits the film of a swipe with it, and `upload` plays the whole film with it.
import { spawnSync } from "node:child_process";
import path from "node:path";
import type { DoctorCheckResult } from "./doctor-checks.js";
import { outsideLine } from "./outside-text.js";

/** What the editing skill uses. Homebrew's plain FFmpeg has no `ass`, which draws the captions. */
const FILTERS = ["ass", "overlay", "scale", "crop", "tile", "ebur128", "scdet", "blackdetect", "freezedetect"];
/** Homebrew does not put this one on the PATH: `brew --prefix ffmpeg-full` on both kinds of Mac. */
const BREW = ["/opt/homebrew/opt/ffmpeg-full/bin", "/usr/local/opt/ffmpeg-full/bin"];

/** `path`: the FFmpeg that can do an edit, with ffprobe beside it. Else what the first one that was found misses, or null when there is none. `decoder`: that first one, which can still play a film. */
export type Ffmpeg = { path: string } | { path: null; missing: string[] | null; decoder?: string };

type Run = (program: string, args: string[]) => string | null;
const output: Run = (program, args) => {
  const got = spawnSync(program, ["-hide_banner", ...args], { encoding: "utf8", timeout: 10_000, maxBuffer: 10_000_000, windowsHide: true });
  return got.status === 0 ? got.stdout : null;
};

export function findFfmpeg({ env = process.env, platform = process.platform, run = output }: { env?: Readonly<Record<string, string | undefined>>; platform?: string; run?: Run } = {}): Ffmpeg {
  const { join, delimiter, isAbsolute } = platform === "win32" ? path.win32 : path.posix;
  const end = platform === "win32" ? ".exe" : "";
  // The skill reads FFMPEG_DIR too. A relative folder of the PATH is another place in each folder, so it is passed over.
  // Windows calls it Path, and puts quotes around a folder with a space.
  const dirs = [env.FFMPEG_DIR ?? "", ...(env.PATH ?? env.Path ?? "").split(delimiter), ...(platform === "darwin" ? BREW : [])]
    .map((dir) => (platform === "win32" ? dir.trim().replace(/^"(.*)"$/, "$1") : dir)).filter((dir) => isAbsolute(dir));
  let first: { missing: string[]; decoder: string } | null = null;
  for (const dir of new Set(dirs)) {
    const program = join(dir, `ffmpeg${end}`);
    const version = run(program, ["-version"]);
    if (version === null) continue;
    const filters = new Set((run(program, ["-filters"]) ?? "").split("\n").map((line) => line.trim().split(/\s+/)[1]));
    const missing = [
      // FFmpeg 7 has libavutil 59. A build from Git has no other number.
      ...(Number(/libavutil\s+(\d+)\./.exec(version)?.[1] ?? 0) < 59 ? ["version 7 or newer"] : []),
      ...FILTERS.filter((name) => !filters.has(name)),
      ...(/\blibx264\b/.test(run(program, ["-encoders"]) ?? "") ? [] : ["libx264"]),
      ...(run(join(dir, `ffprobe${end}`), ["-version"]) === null ? ["ffprobe"] : []),
    ];
    if (missing.length === 0) return { path: program };
    first ??= { missing, decoder: program };
  }
  return { path: null, missing: null, ...first };
}

const INSTALL: Readonly<Record<string, string>> = {
  darwin: "Install it with: brew install ffmpeg-full",
  win32: "Install it with: winget install Gyan.FFmpeg, and then open a new terminal.",
};
const installOf = (platform: string): string => INSTALL[platform] ?? "Install a full build of FFmpeg 7 or newer: https://ffmpeg.org/download.html";

const whyNot = (missing: string[] | null): string => (missing ? `The FFmpeg on this computer misses: ${missing.join(", ")}.` : "It is not on this computer.");

/** What a member reads before an edit, or null when this computer can do it. */
export function ffmpegLine(found: Ffmpeg, platform: string = process.platform): string | null {
  return found.path === null ? `Claude needs a full FFmpeg to edit a film on this computer. ${whyNot(found.missing)} ${installOf(platform)}` : null;
}

export function checkFfmpeg(found: Ffmpeg = findFfmpeg(), platform: string = process.platform): DoctorCheckResult {
  const label = "FFmpeg (to edit video on this computer)";
  return found.path === null
    ? { ok: true, warn: true, label, detail: whyNot(found.missing), fix: installOf(platform) }
    : { ok: true, label, detail: found.path };
}

/** Plays the whole film without showing it. Answers what FFmpeg says of the first broken place, or null for a good film. */
export function decodeFault(program: string, film: string): string | null {
  const got = spawnSync(program, ["-hide_banner", "-nostdin", "-v", "error", "-xerror", "-i", path.resolve(film), "-f", "null", "-"], { encoding: "utf8", timeout: 10 * 60_000, maxBuffer: 10_000_000, windowsHide: true });
  if (got.status === 0) return null;
  return outsideLine(got.stderr?.trim().split("\n")[0] || got.error?.message || "FFmpeg stopped.", 200);
}

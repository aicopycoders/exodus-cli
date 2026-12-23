import { spawnSync } from "node:child_process";
import path from "node:path";
import { outsideLine } from "./outside-text.js";
const FILTERS = ["ass", "overlay", "scale", "crop", "tile", "ebur128", "scdet", "blackdetect", "freezedetect"];
const BREW = ["/opt/homebrew/opt/ffmpeg-full/bin", "/usr/local/opt/ffmpeg-full/bin"];
const output = (program, args) => {
    const got = spawnSync(program, ["-hide_banner", ...args], { encoding: "utf8", timeout: 10_000, maxBuffer: 10_000_000, windowsHide: true });
    return got.status === 0 ? got.stdout : null;
};
export function findFfmpeg({ env = process.env, platform = process.platform, run = output } = {}) {
    const { join, delimiter, isAbsolute } = platform === "win32" ? path.win32 : path.posix;
    const end = platform === "win32" ? ".exe" : "";
    const dirs = [env.FFMPEG_DIR ?? "", ...(env.PATH ?? env.Path ?? "").split(delimiter), ...(platform === "darwin" ? BREW : [])]
        .map((dir) => (platform === "win32" ? dir.trim().replace(/^"(.*)"$/, "$1") : dir)).filter((dir) => isAbsolute(dir));
    let first = null;
    for (const dir of new Set(dirs)) {
        const program = join(dir, `ffmpeg${end}`);
        const version = run(program, ["-version"]);
        if (version === null)
            continue;
        const filters = new Set((run(program, ["-filters"]) ?? "").split("\n").map((line) => line.trim().split(/\s+/)[1]));
        const missing = [
            ...(Number(/libavutil\s+(\d+)\./.exec(version)?.[1] ?? 0) < 59 ? ["version 7 or newer"] : []),
            ...FILTERS.filter((name) => !filters.has(name)),
            ...(/\blibx264\b/.test(run(program, ["-encoders"]) ?? "") ? [] : ["libx264"]),
            ...(run(join(dir, `ffprobe${end}`), ["-version"]) === null ? ["ffprobe"] : []),
        ];
        if (missing.length === 0)
            return { path: program };
        first ??= { missing, decoder: program };
    }
    return { path: null, missing: null, ...first };
}
const INSTALL = {
    darwin: "Install it with: brew install ffmpeg-full",
    win32: "Install it with: winget install Gyan.FFmpeg, and then open a new terminal.",
};
const installOf = (platform) => INSTALL[platform] ?? "Install a full build of FFmpeg 7 or newer: https://ffmpeg.org/download.html";
const whyNot = (missing) => (missing ? `The FFmpeg on this computer misses: ${missing.join(", ")}.` : "It is not on this computer.");
export function ffmpegLine(found, platform = process.platform) {
    return found.path === null ? `Claude needs a full FFmpeg to edit a film on this computer. ${whyNot(found.missing)} ${installOf(platform)}` : null;
}
export function checkFfmpeg(found = findFfmpeg(), platform = process.platform) {
    const label = "FFmpeg (to edit video on this computer)";
    return found.path === null
        ? { ok: true, warn: true, label, detail: whyNot(found.missing), fix: installOf(platform) }
        : { ok: true, label, detail: found.path };
}
export function decodeFault(program, film) {
    const got = spawnSync(program, ["-hide_banner", "-nostdin", "-v", "error", "-xerror", "-i", path.resolve(film), "-f", "null", "-"], { encoding: "utf8", timeout: 10 * 60_000, maxBuffer: 10_000_000, windowsHide: true });
    if (got.status === 0)
        return null;
    return outsideLine(got.stderr?.trim().split("\n")[0] || got.error?.message || "FFmpeg stopped.", 200);
}

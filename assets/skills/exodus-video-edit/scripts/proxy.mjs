#!/usr/bin/env node
// node proxy.mjs original.mp4 reduced.mp4 in the job folder. Keep the original for editing.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { findFfmpeg, swipeFilename } from "./ff.mjs";

const [input, output, extra] = process.argv.slice(2);
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
const mp4 = name => swipeFilename(name, /\.mp4$/i);
function need(ok, message) {
  if (!ok) throw new Error(message);
}

function makeProxy() {
  need(extra === undefined && swipeFilename(input, /\.(?:mp4|mov|m4v)$/i) && mp4(output), "Choose a local MP4, MOV or M4V and a new MP4 filename.");
  const file = stat(input);
  need(file?.isFile() && file.nlink === 1 && file.size > 0 && !stat(output), "Choose an ordinary video and a new filename.");
  const tools = findFfmpeg({ installedOnly: true }).find(t => !t.missing.length);
  need(tools, "The required FFmpeg and ffprobe are unavailable.");

  // Pass only the checked file descriptor. Even a mislabeled input cannot open a URL or another file.
  function run(program, args) {
    const fd = fs.openSync(input, "r");
    try {
      const current = fs.fstatSync(fd);
      need(current.dev === file.dev && current.ino === file.ino && current.size === file.size, "The original changed.");
      const result = spawnSync(program, ["-v", "error", "-protocol_whitelist", "fd", "-f", "mov", "-i", "fd:", ...args],
        { stdio: [fd, "pipe", "pipe"], timeout: 300000, encoding: "utf8" });
      need(result.status === 0, "Could not read or reduce this local MP4.");
      return result.stdout;
    } finally { fs.closeSync(fd); }
  }
  const seconds = Number(run(tools.probe, ["-show_entries", "format=duration", "-of", "csv=p=0"]));
  need(Number.isFinite(seconds) && seconds > 0, "Could not verify the video length.");
  const rate = Math.max(32, Math.min(1200, Math.floor(72000 / seconds) - 96));
  const dir = fs.mkdtempSync("proxy-"), temp = dir + "/copy.mp4";
  try {
    run(tools.bin, ["-nostdin", "-n", "-xerror", "-map", "0:V:0", "-map", "0:a:0?", "-map_metadata", "-1",
      "-vf", "scale=480:-2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-b:v", rate + "k", "-maxrate", rate + "k",
      "-bufsize", 2 * rate + "k", "-c:a", "aac", "-b:a", "80k", "-movflags", "+faststart", temp]);
    const size = stat(temp)?.size;
    need(size > 0 && size < 10_000_000, "Could not fit the review copy under 10 MB.");
    fs.copyFileSync(temp, output, fs.constants.COPYFILE_EXCL);
  } finally {
    fs.rmSync(temp, { force: true });
    fs.rmdirSync(dir);
  }
}

try { makeProxy(); }
catch (error) {
  console.error(error.code ? "Could not create the review copy. Check both file names." : error.message);
  process.exitCode = 1;
}

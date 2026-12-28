// One command at a time writes in a folder of pictures. Without it two could take the same number, or write over each
// other's record. The work inside takes milliseconds: nothing is downloaded or waited for while a folder is held.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const LOCK = ".order.lock", LEFT_AFTER_MS = 10_000, GIVE_UP_MS = 30_000, LOOK_AGAIN_MS = 15;
const pause = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const codeOf = (error: unknown) => (error as NodeJS.ErrnoException)?.code ?? "";
/** Windows says it isn't allowed when the last holder is just letting go. */
const isTaken = (error: unknown) => codeOf(error) === "EEXIST" || (process.platform === "win32" && ["EPERM", "EACCES", "EBUSY"].includes(codeOf(error)));

/** Whether the command that made this was killed: its program is gone, or it is far older than the work ever takes. */
function wasLeft(lock: string): boolean {
  try {
    if (Date.now() - fs.lstatSync(lock).mtimeMs > LEFT_AFTER_MS) return true;
    const [host, program] = fs.readFileSync(lock, "utf8").split(" ");
    if (host !== os.hostname() || !Number(program)) return false;
    process.kill(Number(program), 0);
    return false;
  } catch (error) {
    return codeOf(error) === "ESRCH";
  }
}

const mine = new Set<string>();

/** Does `work` while no other command writes in `dir`. */
export function holding<T>(dir: string, work: () => T): T {
  if (mine.has(dir)) return work();
  const lock = path.join(dir, LOCK), until = Date.now() + GIVE_UP_MS;
  for (;;) {
    try {
      fs.writeFileSync(lock, `${os.hostname()} ${process.pid}`, { flag: "wx" });
      break;
    } catch (error) {
      if (!isTaken(error) || Date.now() > until) throw error;
      if (wasLeft(lock)) fs.rmSync(lock, { force: true });
      else pause(LOOK_AGAIN_MS);
    }
  }
  mine.add(dir);
  try {
    return work();
  } finally {
    mine.delete(dir);
    fs.rmSync(lock, { force: true });
  }
}

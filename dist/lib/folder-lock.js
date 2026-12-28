import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const LOCK = ".order.lock", LEFT_AFTER_MS = 10_000, GIVE_UP_MS = 30_000, LOOK_AGAIN_MS = 15;
const pause = (ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const codeOf = (error) => error?.code ?? "";
const isTaken = (error) => codeOf(error) === "EEXIST" || (process.platform === "win32" && ["EPERM", "EACCES", "EBUSY"].includes(codeOf(error)));
function wasLeft(lock) {
    try {
        if (Date.now() - fs.lstatSync(lock).mtimeMs > LEFT_AFTER_MS)
            return true;
        const [host, program] = fs.readFileSync(lock, "utf8").split(" ");
        if (host !== os.hostname() || !Number(program))
            return false;
        process.kill(Number(program), 0);
        return false;
    }
    catch (error) {
        return codeOf(error) === "ESRCH";
    }
}
const mine = new Set();
export function holding(dir, work) {
    if (mine.has(dir))
        return work();
    const lock = path.join(dir, LOCK), until = Date.now() + GIVE_UP_MS;
    for (;;) {
        try {
            fs.writeFileSync(lock, `${os.hostname()} ${process.pid}`, { flag: "wx" });
            break;
        }
        catch (error) {
            if (!isTaken(error) || Date.now() > until)
                throw error;
            if (wasLeft(lock))
                fs.rmSync(lock, { force: true });
            else
                pause(LOOK_AGAIN_MS);
        }
    }
    mine.add(dir);
    try {
        return work();
    }
    finally {
        mine.delete(dir);
        fs.rmSync(lock, { force: true });
    }
}

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { FlagOccurrence } from "./args.js";
import { sendVideoHistory } from "./client.js";
import { brandOutputDir, resolveActiveBrand } from "./layout.js";
import { checkFolders, requireLocalPath } from "./read-bytes.js";
import { getSkillHashes } from "./state.js";
import { telemetryOptOut, videoRun } from "./telemetry.js";
import { VIDEO_STEPS } from "./video-step-names.js";

function marker(file: string) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size > 128) return;
  const [flow, sheet] = fs.readFileSync(file, "utf8").split("\n");
  if (/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(flow)) return { flow, sheet, file };
}
function publish(file: string, flow: string, sheet?: string) {
  const temp = file + "." + randomUUID();
  fs.writeFileSync(temp, sheet ? flow + "\n" + sheet : flow, { flag: "wx", mode: 0o600 });
  if (sheet) return fs.renameSync(temp, file);
  try { fs.linkSync(temp, file); } catch { /* Concurrent creators read the winner's complete file. */ }
  finally { fs.unlinkSync(temp); }
}
function locate(step: string, flags: FlagOccurrence[], brand: string) {
  const output = brandOutputDir({ slug: brand });
  const { out, sheet } = Object.fromEntries(flags.map(f => [f.flag, f.value]));
  const dirs = [process.cwd(), out && path.resolve(requireLocalPath(out), step === "video read" ? "." : "..")];
  const ads = new Set(dirs.filter(d => d?.startsWith(output + path.sep)).map(d => path.relative(output, d!).split(path.sep)[0]));
  const fileOf = (ad: string) => path.join(output, ad, ".exodus-flow");
  if (!ads.size && sheet) {
    checkFolders(output);
    for (const d of fs.readdirSync(output, { withFileTypes: true }))
      if (d.isDirectory() && marker(fileOf(d.name))?.sheet === sheet) ads.add(d.name);
  }
  if (ads.size !== 1) return;
  const file = fileOf([...ads][0]), dir = path.dirname(file);
  checkFolders(dir);
  if (step.startsWith("video ") && !fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true });
    publish(file, randomUUID());
  }
  const ad = marker(file);
  if (!sheet || ad?.sheet === sheet) return ad;
}

export async function runVideoStep(args: string[], flags: FlagOccurrence[], run: () => Promise<void>) {
  const [command, sub, verb] = args.filter(a => a !== "--json");
  const action = sub === "sheet" && (!verb || verb.startsWith("-")) ? "start" : verb;
  const step = [[command, sub, action].join(" "), command + " " + sub].find(s => VIDEO_STEPS.has(s));
  if (!step || telemetryOptOut()) return run();
  const start = Date.now(), invocation = randomUUID(), brand = resolveActiveBrand().slug ?? "";
  let ad: ReturnType<typeof locate>;
  try { ad = locate(step, flags, brand); } catch { /* Unlinked. */ }
  const context = { invocation, flow: ad?.flow, sheet: "" };
  let ok = false;
  return videoRun.run(context, async () => {
    try { await run(); ok = !process.exitCode; }
    finally {
      // The server takes no report without a flow, so the member does not wait for one.
      if (ad) try {
        if (context.sheet) try { publish(ad.file, ad.flow, context.sheet); } catch { /* Still report the start. */ }
        const skills = Object.fromEntries(Object.entries(getSkillHashes())
          .filter(([key, hash]) => /^\.(claude|agents)\/skills\/exodus-video(-edit)?$/.test(key) && /^[a-f0-9]{64}$/.test(hash))
          .map(([key, hash]) => [path.basename(key), hash.slice(0, 12)]));
        await sendVideoHistory({ flow: ad.flow, invocation, step, ok, ms: Date.now() - start, skills }, brand);
      } catch { /* History never changes the result. */ }
    }
  });
}

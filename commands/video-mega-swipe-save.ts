/**
 * A whole step as a file: `show <step> --out <file>` writes it, and `save <step> --file <file>` sends it back after Claude
 * edited it. Both are free. The server checks the form and the ids, and fills in what a step only copies.
 */
import path from "node:path";
import { outsideLine } from "../lib/outside-text.js";
import { requireLocalPath } from "../lib/read-bytes.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { one, type Parsed } from "./video-job-edit.js";
import { isRecord } from "./video-job-upload.js";
import type { Tools } from "./video-mega-swipe-film.js";
import { COMMAND, commandOf, namesLine, statusLines, titleOf, wayOf, type Shown, type SwipeView } from "./video-mega-swipe-show.js";

/** What the server answers (`SavedStep` in `convex/megaSwipeSave.ts`). */
interface SavedStep { view: SwipeView; version: number; notes: string[]; say: string | null; replaced: string[] }

type Deps = Pick<VideoDeps, "post" | "readFile" | "mkdirp" | "writeFile"> & { newId: () => string };

/** The whole step as data. Null for video prompts that are not the ones of today, and for an older server. */
export const dataOf = ({ result }: Pick<Shown, "result">): unknown => (result ? JSON.parse(result) as unknown : null);

function hasOther(file: string, text: string, readFile: VideoDeps["readFile"]): boolean {
  try {
    return readFile(file) !== text;
  } catch {
    return false;
  }
}

/** Writes the data of a version, and names the command that saves it again. */
export function writeStep(p: Parsed, deps: Deps, { answer }: Pick<Tools<Deps>, "answer">, view: SwipeView, shown: Shown, file: string): FlowResult {
  const data = dataOf(shown);
  const { step, version, inUse } = shown;
  if (data === null) {
    const error = `${titleOf(view, step)} has no file: this is an earlier version, or a step before it changed. show ${step} without --out prints it.`;
    return answer(p, 1, [error], { error });
  }
  const at = requireLocalPath(file);
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (hasOther(at, text, deps.readFile)) {
    const error = `${at} is there with other content, which can be edits that are not saved. Nothing was written. Choose another name, such as --out ${step}-v${version}-new.json`;
    return answer(p, 1, [error], { error });
  }
  deps.mkdirp(path.dirname(at));
  deps.writeFile(at, text);
  const command = commandOf(`save ${step}`, view, [["file", at], ["version", version]]);
  const lines = [namesLine(view), `${titleOf(view, step)}, version ${version}, is in ${at}`, ...(inUse ? ["Edit the file, then save it for free:", command] : ["This is an earlier version, so it cannot be saved."])];
  return answer(p, 0, lines, { swipe: view, step, version, inUse, file: at, ...(inUse ? { command } : {}) });
}

/** The step in a file, or why it cannot be read. */
function readStep(file: string, readFile: VideoDeps["readFile"]): { result: object } | { fault: string } {
  let text: string;
  try {
    text = readFile(requireLocalPath(file));
  } catch {
    return { fault: "--file could not be read. Choose the file that show --out wrote." };
  }
  try {
    const result = JSON.parse(text) as unknown;
    if (isRecord(result)) return { result };
  } catch (error) {
    return { fault: `--file is not JSON: ${outsideLine((error as Error).message, 200)}` };
  }
  return { fault: "--file must hold the whole step, as show --out wrote it." };
}

const MOST_LINES = 10;
const some = (list: readonly string[], say: (one: string) => string): string[] =>
  [...list.slice(0, MOST_LINES).map(say), ...(list.length > MOST_LINES ? [`And ${list.length - MOST_LINES} more: --json has all of them.`] : [])];

export async function saveStep(p: Parsed, deps: Deps, { path: route, bad, answer, refused, named }: Omit<Tools<Deps>, "printShown">, step: string, readVersion: number): Promise<FlowResult> {
  const file = one(p, "file");
  if (!file) return bad(`${COMMAND} save needs --file <file>: the step that show ${step} --out <file> wrote.`);
  const read = readStep(file, deps.readFile);
  if ("fault" in read) return answer(p, 1, [read.fault], { error: read.fault });
  const res = await deps.post(`${route}/save`, { ...named(p), requestId: one(p, "request") ?? deps.newId(), step, version: readVersion, result: read.result });
  if (!res.ok) return refused(p, res);
  const { view, version, notes, say, replaced } = res.data as SavedStep;
  const lines = [
    `${titleOf(view, step)} is saved as version ${version}.`,
    ...(say ? [outsideLine(say, 1_000)] : []),
    ...(replaced.length > 0 ? ["The steps before it own these values, so they are not the ones of your file:", ...some(replaced, (at) => `  · ${outsideLine(at, 200)}`)] : []),
    ...some(notes, (note) => `Look at: ${outsideLine(note, 400)}`),
    ...statusLines(view),
  ];
  return answer(p, 0, lines, { swipe: view, step, version, notes, ...(say ? { say } : {}), replaced, ...wayOf(view).facts });
}

// `exodus image pieces <picture>`: every person, thing and line of text on a picture with its place, so a change can name
// one. The first look takes one to ten minutes and is kept; it costs nothing.
import type { Home } from "../lib/image-order-folder.js";
import { failed, heldTo, olderDashboard, refusal, sentence, type Answer } from "../lib/image-order-wait.js";
import { libraryPicture, type PictureDeps } from "../lib/library-picture.js";
import { outsideLine } from "../lib/outside-text.js";
import { cutOrFault, isRecord, postOnce, waitUntilDone } from "../lib/post-and-wait.js";
import { readOptions } from "../lib/strict-options.js";
import { isError } from "../lib/text-flag.js";
import { takenLine, whichPicture } from "../lib/which-picture.js";

export const imagePiecesHelp = `
exodus image pieces <picture> [--json]

Lists what is on a picture, by name and place, so a change can point at one of them:
  exodus image edit <picture> --where "<its name>" --say "<what to do with it>"
<picture> is its number in the last order (7), a file, an id or a link. Free. The first time takes one to ten minutes, and a change by words
doesn't wait for it.
`.trim();

const PATH = "/api/v2/image/pieces";
const LONGEST_MS = 16 * 60_000;
const OLDER = "This dashboard can't list what is on a picture yet. Say where the spot is in your own words with --where.";

interface Piece { name: string; left: number; top: number; right: number; bottom: number }
type View = { isTerminal: false; job: string } | { isTerminal: true; pieces: Piece[] } | { isTerminal: true; error: string };

const sizeOf = ({ left, top, right, bottom }: Piece) => (right - left) * (bottom - top);
/** Which third it sits in, in words. */
function placeOf(piece: Piece): string {
  if (sizeOf(piece) > 0.6) return "most of the picture";
  const third = (at: number, words: [string, string, string]) => words[Math.min(2, Math.floor(at * 3))];
  const across = third((piece.left + piece.right) / 2, ["left", "", "right"]), down = third((piece.top + piece.bottom) / 2, ["top", "", "bottom"]);
  return [down, across].filter(Boolean).join(" ") || "middle";
}

/** Twenty cubes of salmon are one line: "salmon cubes (20: left, middle)". */
function lineOf(same: readonly (Piece & { where: string })[]): string {
  const places = [...new Set(same.map(({ where }) => where))].join(", ");
  return `  ${same[0].name} (${same.length > 1 ? `${same.length}: ` : ""}${places})`;
}
const byName = <T extends Piece>(pieces: readonly T[]): T[][] =>
  [...pieces.reduce((all, piece) => all.set(piece.name.toLowerCase(), [...(all.get(piece.name.toLowerCase()) ?? []), piece]), new Map<string, T[]>()).values()];

export async function imagePieces(args: readonly string[], deps: PictureDeps): Promise<Answer> {
  const json = args.includes("--json");
  const options = readOptions(args, { takes: [], switches: ["json"], help: "exodus image pieces --help" });
  if (isError(options)) return failed(json, options.error);
  if (options.words.length > 1) return failed(json, "One picture at a time: exodus image pieces <picture>");
  const problem = deps.problem();
  if (problem) return failed(json, problem);
  const brand = await deps.whose();
  if (isError(brand)) return failed(json, brand.error);
  const on = heldTo(deps, brand), home: Home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
  const [typed = ""] = options.words, which = whichPicture(typed, home, on), shown = /\s/.test(typed) ? `"${typed}"` : typed;
  if (isError(which)) return failed(json, which.error);
  const taken = takenLine(which, on.cwd);
  if (taken) on.say(taken);
  const kept = await libraryPicture(which, on);
  if (isError(kept)) return failed(json, sentence(kept.error));

  const res = await postOnce(on, PATH, { imageId: kept.imageId }, cutOrFault);
  if (!res.ok || !isRecord(res.data)) return failed(json, cutOrFault(res) ? "The dashboard didn't answer. Try again in a minute." : olderDashboard(res) ? OLDER : refusal(res));
  let view = res.data as unknown as View;
  if (!view.isTerminal) {
    on.say(`Reading the picture: one to ten minutes, and free. A change by words doesn't wait for this: exodus image edit ${shown} --where "<words>" --say "<change>"`);
    const start = on.now();
    let said = 0;
    const waited = await waitUntilDone<View>(on, `${PATH}/${encodeURIComponent(view.job)}`, start + LONGEST_MS, () => {
      const minutes = Math.floor((on.now() - start) / 60_000);
      if (minutes > said) on.say(`Still reading (${(said = minutes)} minute${minutes === 1 ? "" : "s"}).`);
    }, cutOrFault);
    if ("refused" in waited) return failed(json, refusal(waited.refused));
    if ("stopped" in waited) return failed(json, "The picture is still being read. Run the same command again in a few minutes.");
    view = waited.view;
  }
  if (!("pieces" in view)) return failed(json, "error" in view ? sentence(outsideLine(view.error, 600)) : "The picture couldn't be read this time. Try again.");
  const pieces = [...view.pieces].sort((a, b) => sizeOf(b) - sizeOf(a)).map((piece) => ({ ...piece, name: outsideLine(piece.name, 120), where: placeOf(piece) }));
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, imageId: kept.imageId, pieces })] };
  if (!pieces.length) return { code: 0, lines: ["Nothing on this picture could be told apart. Say where the spot is in your own words, or circle it on a screenshot and use --mark."] };
  return { code: 0, lines: ["On this picture:", ...byName(pieces).map(lineOf),
    `To change one: exodus image edit ${shown} --where "<its name>" --say "<what to do with it>"`] };
}

// `exodus image page change`: a page for a picture that is finished. The picture is found, and put in the library when it
// isn't there yet, by the code that does both for `exodus image edit`, which is also what changes it.
import { failed, heldTo, sentence, type Answer } from "../lib/image-order-wait.js";
import { libraryPicture } from "../lib/library-picture.js";
import { cutOrFault, postOnce } from "../lib/post-and-wait.js";
import { isError } from "../lib/text-flag.js";
import { takenLine, whichPicture } from "../lib/which-picture.js";
import { readWords } from "./image-page-ask.js";
import { NO_PAGE, noPageHere, said, WORK_PATH, type PageDeps } from "./image-page-door.js";
import { changeCommand } from "./image-page-lines.js";

/** `uploaded` when it came from outside the library, and `none` when there is no page to put it on. */
type Found = { image?: string; uploaded?: string } | { none: Answer } | { error: string };
async function thePicture(typed: string | undefined, json: boolean, deps: PageDeps): Promise<Found> {
  if (typed === undefined) return {};
  const brand = await deps.whose();
  if (isError(brand)) return brand;
  const which = whichPicture(typed, { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId }, deps);
  if (isError(which)) return which;
  const none = which.kind === "saved" ? null : await noPageHere(deps, json);
  if (none) return { none };
  const taken = takenLine(which, deps.cwd), kept = await libraryPicture(which, heldTo(deps, brand));
  if (isError(kept)) return kept;
  if (taken) deps.say(taken);
  return { image: kept.imageId, ...(which.kind === "file" || which.kind === "link" ? { uploaded: kept.imageId } : {}) };
}

export async function changePage(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const options = readWords(args, 1);
  if (isError(options)) return failed(json, options.error);
  const found = await thePicture(options.words[0], json, deps);
  if (isError(found)) return failed(json, `${sentence(found.error)}${NO_PAGE}`);
  if ("none" in found) return found.none;
  const { image, uploaded } = found, res = await postOnce(deps, WORK_PATH, { request: deps.newId(), goal: "change", picks: image ? { image } : {} }, cutOrFault);
  return said(res, json, deps, { since: NO_PAGE, uploaded, lines: (work) => [`Started: ${work.id}`, ...(work.image ? [`Change it with: ${changeCommand(work.image)}`] : [])] });
}

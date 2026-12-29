// `exodus image find "<words>"`: real photos from Reddit and Pinterest, checked by Exodus's AI, saved in a folder with
// the page each one came from. The record goes in the folder before the search is sent, so a command that was cut picks
// its search up again instead of spending credits on a second one.
import { createHash } from "node:crypto";
import path from "node:path";
import {
  discardFolder, discardRefused, folderMark, holdsAnother, notInFolder, openFolder, openingAlone, picturesThere, putBack, savedOrders, savePicture, saveRecord, takeUp,
  type OrderFolder, type SavedPicture,
} from "../lib/image-order-folder.js";
import { liveDeps, print } from "../lib/image-order-live.js";
import { failed, heldTo, isGone, refusal, sentence, type Answer, type Brand, type ImageOrderDeps } from "../lib/image-order-wait.js";
import { outsideLine } from "../lib/outside-text.js";
import { isRefusal } from "../lib/place-order.js";
import { cutOrFault, isRecord, postOnce, waitUntilDone } from "../lib/post-and-wait.js";
import { isLocalPath } from "../lib/read-bytes.js";
import { readOptions } from "../lib/strict-options.js";
import { isError } from "../lib/text-flag.js";

const FIND = "/api/v2/image/find";
/** The record's kind, so `image result` never takes a search for an order. */
const KIND = "find";
const PLACES = { reddit: "Reddit", pinterest: "Pinterest" } as const;
type Place = keyof typeof PLACES;
const MOST = 60, USUAL = 24, MAX_WORDS = 300, MINUTES = 15;

export const findHelp = `
exodus image find "<words>" [--from reddit|pinterest] [--count N] [--out <folder>] [--json]

Finds real photos people posted on Reddit and Pinterest, and saves them in a folder with the page each came from.
Say what the camera would see: "messy kitchen counter", not "overwhelmed mom". It takes a minute or two.

  --from reddit|pinterest   Look in one place only (default: both)
  --count N                 How many photos, 1 to ${MOST} (default ${USUAL})
  --out <folder>            Save them there (default: a new folder in images/)
  --timeout <minutes>       How long to wait, 1 to 60 (default ${MINUTES})
  --request <id>            Your own id for the search: the same id is always the same search
  --json                    One JSON answer with each photo's file and page

The searching uses credits of your own Scrape Creators account (Settings → Keys). Exodus pays for the AI that checks
the photos. If the command is cut, run it again: it picks up the same search. The photos belong to the people who
posted them, so check you may use one before it goes in an ad.
`.trim();

interface FindAsk { words: string; from: Place[]; count: number; out?: string; request?: string; timeoutMs: number }

interface Found { imageId: string; url: string; source: string; page: string | null; title: string | null }
interface SearchView {
  searchId: string; status: string; isTerminal: boolean; note: string | null; error: string | null; skipped: string[]; pictures: Found[];
}
type KeptPhoto = SavedPicture & Partial<Pick<Found, "page" | "source">>;

function readFindAsk(args: readonly string[]): FindAsk | { error: string } {
  const options = readOptions(args, {
    takes: ["from", "count", "out", "request", "timeout"], switches: ["json"],
    alsoCalled: { source: "from", sources: "from", site: "from", number: "count", n: "count", images: "count", photos: "count", folder: "out", output: "out" },
    help: "exodus image find --help",
  });
  if (isError(options)) return options;
  const { values } = options;
  const words = options.words.join(" ").replace(/\s+/g, " ").trim();
  if (!words) return { error: 'What should the photos show? Say what the camera would see: exodus image find "messy kitchen counter"' };
  if (words.length > MAX_WORDS) return { error: `The words are too long. Use up to ${MAX_WORDS} letters, for what the camera would see.` };
  const places = (values.from ?? "reddit,pinterest").toLowerCase().split(",").map((place) => place.trim()).filter(Boolean);
  if (!places.length || places.some((place) => !(place in PLACES))) return { error: "--from takes reddit or pinterest. Leave it out to look in both." };
  const count = Number(values.count ?? USUAL);
  if (!Number.isInteger(count) || count < 1 || count > MOST) return { error: `--count is how many photos to look for, 1 to ${MOST}.` };
  if (values.out && !isLocalPath(values.out)) return { error: "--out takes a folder on this computer." };
  if (values.request && !/^[\w-]{8,100}$/.test(values.request)) return { error: "--request takes 8 to 100 letters, numbers, - or _." };
  const minutes = Number(values.timeout ?? MINUTES);
  if (!(minutes >= 1 && minutes <= 60)) return { error: "--timeout takes minutes, 1 to 60." };
  const from = (Object.keys(PLACES) as Place[]).filter((place) => places.includes(place));
  return { words, from, count, out: values.out, request: values.request, timeoutMs: minutes * 60_000 };
}

const photos = (count: number) => `${count} photo${count === 1 ? "" : "s"}`;
const AGAIN = "Run the same command again";

export async function imageFind(args: readonly string[], deps: ImageOrderDeps): Promise<Answer> {
  const json = args.includes("--json");
  const ask = readFindAsk(args);
  if (isError(ask)) return failed(json, ask.error);
  const problem = deps.problem();
  if (problem) return failed(json, problem);
  const brand = await deps.whose();
  if (isError(brand)) return failed(json, `${brand.error} Nothing was looked for.`);
  const on = heldTo(deps, brand);

  const opened = openingAlone(on.cwd, () => openSearch(ask, brand, on));
  if (isError(opened)) return failed(json, opened.error);
  const { folder, earlier } = opened;
  if (earlier) on.say("Picked up the search you started before, so no credits are spent twice.");
  if (earlier?.record.orderId) return waitFor(earlier.record.orderId, folder, ask, json, on);

  const { requestId } = folder.record;
  let sends = 0;
  const res = await postOnce(
    { post: (route, body) => (sends++, on.post(route, body as object)), sleep: on.sleep },
    FIND, { words: ask.words, from: ask.from, count: ask.count, requestId }, cutOrFault,
  );
  const searchId = res.ok && isRecord(res.data) && typeof res.data.searchId === "string" ? res.data.searchId : null;
  if (!searchId) {
    const why = isRefusal(res) ? refusal(res, "This dashboard doesn't have photo searches for the command line yet. Look for photos on the dashboard instead.") : null;
    // Only a refusal of the one time it was sent says that nothing was looked for. Anything else leaves that open.
    if (why && !earlier && sends === 1 && discardRefused(folder)) return failed(json, `${why} Nothing was looked for.`);
    return failed(json, `${why ? `${why} An earlier try may have started.` : "The dashboard didn't answer, so the search may have started."} ${AGAIN}: it picks up the same search and spends nothing twice.`, { requestId });
  }
  if (!earlier) {
    on.say(`Looking for up to ${ask.count} real photos on ${ask.from.map((place) => PLACES[place]).join(" and ")}${brand.slug ? `, for ${outsideLine(brand.slug)}` : ""}. ` +
      "It takes a minute or two, and the searching uses credits of your own Scrape Creators account.");
  }
  // Its id is kept once the queue has it: until then the same command asks for it again.
  const unsure = isRecord(res.data) && res.data.unconfirmed === true;
  if (unsure) on.say("The queue didn't confirm the search yet. If no photos come, run the same command again: it asks for the same search, and spends nothing twice.");
  return waitFor(searchId, unsure ? folder : saveRecord(folder, { orderId: searchId }), ask, json, on);
}

/** The folder of this search: of the one this command already started, by request id or by the same unfinished ask, else a new one. */
function openSearch(ask: FindAsk, brand: Brand, deps: ImageOrderDeps): { folder: OrderFolder; earlier?: OrderFolder } | { error: string } {
  const { words, from, count, out, request } = ask;
  const home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
  const asked = { words, from, count };
  const fingerprint = createHash("sha256").update(JSON.stringify([asked, folderMark(deps.cwd, out) ?? null])).digest("hex");
  // One that was gone on the dashboard is over: what takes its place gets a record of its own, and the photos it had stay.
  const earlier = savedOrders(deps.cwd, out, home, KIND).filter(({ record }) => record.orderId || !record.finishedAt)
    .find(({ record }) => request ? record.requestId === request : !record.finishedAt && record.fingerprint === fingerprint);
  if (earlier && JSON.stringify(earlier.record.asked) !== JSON.stringify(asked)) {
    return { error: `The request id ${request} already belongs to a search for "${outsideLine(earlier.record.name)}". Use another one, or leave it out. Nothing was looked for.` };
  }
  if (!earlier && holdsAnother(deps.cwd, out, home)) return { error: `${out} already holds another brand's pictures. Choose another folder with --out <folder>.` };
  try {
    if (earlier) return { folder: takeUp(earlier), earlier };
    return { folder: openFolder(deps.cwd, out, {
      ...home, kind: KIND, orderId: null, requestId: request ?? deps.newId(), name: words, asked, ordered: count,
      fingerprint, maxCents: null, startedAt: new Date(deps.now()).toISOString(), finishedAt: null, pictures: [],
    }, deps.now()) };
  } catch {
    return { error: `Can't make a folder for the photos in ${out ?? deps.cwd}. Choose another one with --out <folder>.` };
  }
}

/** Follows the search, saving photos as they are kept, up to the number asked for. */
async function waitFor(searchId: string, start: OrderFolder, ask: FindAsk, json: boolean, deps: ImageOrderDeps): Promise<Answer> {
  let folder = start;
  const waited = await waitUntilDone<SearchView>(deps, `${FIND}/${encodeURIComponent(searchId)}`, deps.now() + ask.timeoutMs, async (view) => {
    const before = picturesThere(folder).length;
    folder = await saveNew(folder, view, ask, deps);
    const saved = picturesThere(folder).length;
    if (saved > before) deps.say(`${photos(saved)} saved so far.`);
  }, cutOrFault);
  if ("view" in waited) return ending(waited.view, await saveNew(folder, waited.view, ask, deps), ask, json, deps);

  const saved = picturesThere(folder).length;
  const soFar = saved ? `${photos(saved)} ${saved === 1 ? "is" : "are"} in the folder. ` : "";
  const why = "refused" in waited ? refusal(waited.refused)
    : waited.stopped === "timeout" ? "The search is still going, and goes on without this command."
    : "The dashboard stopped answering. The search goes on without this command.";
  const gone = "refused" in waited && isGone(waited.refused);
  if (gone) saveRecord(folder, { orderId: null, finishedAt: new Date(deps.now()).toISOString() });
  return failed(json, `${soFar}${why} ${AGAIN} to ${gone ? "look again" : "get the photos"}.`, { searchId, folder: folder.dir });
}

const wanted = ({ pictures }: SearchView, { count }: FindAsk) => pictures.slice(0, count);

/** A photo saved before its page was written with it gets its page now. */
function withPages(folder: OrderFolder, view: SearchView): OrderFolder {
  const saved: KeptPhoto[] = folder.record.pictures;
  const pictures = saved.map((one) => {
    const found = one.page === undefined && view.pictures.find(({ imageId }) => imageId === one.imageId);
    return found ? { ...one, source: found.source, page: found.page } : one;
  });
  return pictures.some((one, i) => one !== saved[i]) ? saveRecord(folder, { pictures }) : folder;
}

/** One that won't download is left for the next look. */
async function saveNew(folder: OrderFolder, view: SearchView, ask: FindAsk, deps: ImageOrderDeps): Promise<OrderFolder> {
  let filled = withPages(folder, view);
  for (const { imageId, url, title, page, source } of notInFolder(folder, wanted(view, ask))) {
    try {
      const bytes = await deps.download(url);
      filled = putBack(filled, imageId, bytes) ?? savePicture(filled, imageId, outsideLine(title) || ask.words, bytes, undefined, { source, page });
    } catch {
      // Counted as not saved at the end.
    }
  }
  return filled;
}

function ending(view: SearchView, folder: OrderFolder, ask: FindAsk, json: boolean, deps: ImageOrderDeps): Answer {
  const { searchId, status, pictures } = view;
  const dashboard = `${deps.dashboardUrl}/runs/scraper/${encodeURIComponent(searchId)}`;
  const note = view.note ? sentence(outsideLine(view.note, 600)) : null;
  const saved: KeptPhoto[] = picturesThere(folder);
  const left = notInFolder(folder, wanted(view, ask)).length;
  if (status === "failed" && !saved.length && !left) {
    discardFolder(folder);
    return failed(json, view.error ? sentence(outsideLine(view.error, 600)) : "The search failed. Try again in a minute.", { searchId, dashboard });
  }
  if (!pictures.length) discardFolder(folder);
  else if (!left) saveRecord(folder, { orderId: searchId, finishedAt: new Date(deps.now()).toISOString() });

  const code = left ? 1 : 0;
  const lost = left ? `${photos(left)} couldn't be saved here. ${AGAIN} to get ${left === 1 ? "it" : "them"}.` : null;
  const trouble = [
    ...(status === "failed" && view.error ? [sentence(outsideLine(view.error, 600))] : []),
    ...view.skipped.map((place) => `${PLACES[place as Place] ?? outsideLine(place)} couldn't be searched this time.`),
  ];
  if (json) {
    const title = (imageId: string) => pictures.find((one) => one.imageId === imageId)?.title ?? null;
    return { code, lines: [JSON.stringify({
      ok: !code, ...(lost ? { error: lost } : {}), searchId, words: ask.words, from: ask.from, asked: ask.count, found: pictures.length,
      folder: pictures.length ? folder.dir : null,
      pictures: saved.map(({ file, imageId, source, page }) => ({ file: path.join(folder.dir, file), imageId, source, page, title: title(imageId) })),
      note, ...(trouble.length ? { trouble } : {}), dashboard,
    })] };
  }
  const taken = wanted(view, ask).length, more = pictures.length - taken;
  const headline = !taken ? "No photo fits."
    : `Found ${taken} real photo${taken === 1 ? "" : "s"}.${more ? ` ${more} more ${more === 1 ? "fits and is" : "fit and are"} on the dashboard.` : ""}`;
  return { code, lines: [
    note ? `${headline} ${note}` : headline, ...trouble,
    ...(saved.length ? [`Folder: ${folder.dir}`, ...saved.map(({ file, page }) => `  ${file}${page ? `  ${outsideLine(page, 300)}` : ""}`)] : []),
    ...(lost ? [lost] : []),
    ...(saved.length ? ["These are strangers' own pictures, each from the page beside it. Check you may use one before it goes in an ad."] : []),
    `On the dashboard: ${dashboard}`,
  ] };
}

export async function printImageFind(args: readonly string[]): Promise<void> {
  print(await imageFind(args, liveDeps()), args.includes("--json"));
}

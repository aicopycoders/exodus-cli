// `exodus image save` and `exodus image saved`: a finished picture kept as a template (the whole picture, to change
// things on or to lay new ads out like) or as a style (only its look). One saved twice from the same picture is one.
import { dollars, failed, heldTo, olderDashboard, refusal, sentence, unreadable, type Answer, type Brand } from "../lib/image-order-wait.js";
import { print } from "../lib/image-order-live.js";
import { libraryPicture, type PictureDeps } from "../lib/library-picture.js";
import { outsideLine, toCopy } from "../lib/outside-text.js";
import { cutOrFault, isRecord, postOnce, waitUntilDone } from "../lib/post-and-wait.js";
import { readOptions } from "../lib/strict-options.js";
import { defaultSwipeAdDeps } from "../lib/swipe-door.js";
import { isError } from "../lib/text-flag.js";
import { takenLine, whichPicture } from "../lib/which-picture.js";

const SAVED = "/api/v2/image/saved";
const MINUTES = 10;

export const imageSaveHelp = `
exodus image save <picture> --as template|style --name "<name>" [--price] [--no-wait] [--json]
exodus image saved ["<words>"] [--json]

Keeps a finished picture to use again. <picture> is its number in the last order (7), a file, an id or a link.

  --as template       The whole picture. Change the dog, the words, the product or the person on it with
                      exodus image from, or make new ads in its layout.
  --as style          Only its look, for new pictures: exodus image --style "<name>"
  --name "<name>"     What you'll call it, up to 60 letters
  --price             Only say about what it costs
  --no-wait           Stop once it is saved. Reading the picture takes a minute or two more.
  --timeout <minutes> How long to wait, 1 to 60 (default ${MINUTES})
  --json              One JSON answer

exodus image saved lists this brand's templates and styles. Take one away with exodus image types remove <id> or
exodus image styles remove <id>.
`.trim();

type As = "template" | "style";
interface SaveAsk { picture: string; as: As; name: string; price: boolean; wait: boolean; timeoutMs: number }
interface Row { id: string; as: As; name: string; status: "pending" | "ready" | "failed" | "edit-only"; slug?: string; fromTheirAd?: boolean }

const KINDS = "template (the whole picture, to change things in)";

function readSave(args: readonly string[]): SaveAsk | { error: string } {
  const options = readOptions(args, {
    takes: ["as", "name", "timeout"], switches: ["price", "no-wait", "json"], alsoCalled: { type: "as", kind: "as", title: "name", label: "name" },
    help: "exodus image save --help",
  });
  if (isError(options)) return options;
  const { values, on, words } = options, name = values.name?.trim().replace(/\s+/g, " ");
  if (words.length > 1) return { error: `One picture at a time. Put a name with spaces in quotes: --name "My look".` };
  if (!values.as) return { error: `Save it as what? Add --as ${KINDS} or --as style (only its look).` };
  const as = values.as.toLowerCase();
  if (as !== "template" && as !== "style") return { error: `--as is ${KINDS} or style (only its look).` };
  if (!name) return { error: `Give it a name to find it by: --name "<name>".` };
  if (name.length > 60) return { error: "--name is 60 letters or fewer." };
  const minutes = Number(values.timeout ?? MINUTES);
  if (!(minutes >= 1 && minutes <= 60)) return { error: "--timeout takes minutes, 1 to 60." };
  return { picture: words[0] ?? "", as, name, price: on.has("price"), wait: !on.has("no-wait"), timeoutMs: minutes * 60_000 };
}

const OLDER = "This dashboard can't save a picture from the command line yet. Save it on the dashboard for now.";
const ONCE = "Run the same command again: a picture is only saved once under a name.";
const quoted = (name: string) => `"${outsideLine(name)}"`;

/** What can be done with one that is ready. */
function next({ as, name, status }: Pick<Row, "as" | "name" | "status">): string[] {
  const it = toCopy(outsideLine(name), "name");
  if (as === "style") return status === "ready" ? [`Use it with: exodus image --script ad.txt --style ${it}`] : [];
  return [
    `Change something on it: exodus image from ${it} --swap dog "a black pug"  (or text, product, person)`,
    ...(status === "ready" ? [`New ads in its layout: exodus image --type template --format ${it} --input "<the ad's words>"`] : []),
  ];
}

function said({ as, name, status }: Row, already: boolean): string {
  const it = `The ${as} ${quoted(name)}`, again = "Run the same command again to try once more.";
  if (status === "ready") {
    if (already) return `${it} was already saved from this picture. It is ready.`;
    return `${it} is ready.${as === "style" ? " It is only the look: nothing that was in the picture." : ""}`;
  }
  if (status === "pending") return `${it} is saved. Its ${as === "style" ? "look" : "layout"} is still being read, which takes a minute or two. See when it is ready with: exodus image saved`;
  return as === "style" ? `${it} is saved, but its look couldn't be read from the picture. ${again}`
    : `${it} is saved, but its layout couldn't be read, so it can't be used for new ads yet. ${again}`;
}

export async function imageSave(args: readonly string[], deps: PictureDeps): Promise<Answer> {
  const json = args.includes("--json");
  const ask = readSave(args);
  if (isError(ask)) return failed(json, ask.error);
  const problem = deps.problem();
  if (problem) return failed(json, problem);
  const brand = await deps.whose();
  if (isError(brand)) return failed(json, `${brand.error} Nothing was saved.`);
  const on = heldTo(deps, brand), { as, name } = ask;

  const which = whichPicture(ask.picture, { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId }, deps);
  if (isError(which)) return failed(json, which.error);
  const taken = takenLine(which, deps.cwd);
  if (taken) on.say(taken);
  // The price is the same for every picture, so one from outside isn't uploaded just to hear it.
  const picture = ask.price && which.kind !== "saved" ? { imageId: "none" } : await libraryPicture(which, on);
  if (isError(picture)) return failed(json, `${picture.error} Nothing was saved.`);

  const body = { picture: picture.imageId, as, name, ...(ask.price ? { preview: true } : {}) };
  const res = await postOnce(on, SAVED, body, cutOrFault);
  if (cutOrFault(res) && !isRecord(res.data)) return failed(json, `The dashboard didn't answer. ${ONCE}`);
  if (!res.ok || !isRecord(res.data) || unreadable(res)) return failed(json, refusal(res, OLDER));
  const data = res.data, price = typeof data.maxCents === "number" ? data.maxCents : null;
  if (ask.price) {
    if (price === null) return failed(json, "The dashboard's answer couldn't be read, so there is no price yet. Nothing was saved. Try again in a minute.");
    return { code: 0, lines: [json ? JSON.stringify({ ok: true, preview: true, brand: brand.slug, maxCents: price })
      : `Saving that picture as a ${as} costs about ${dollars(price)}. Nothing was saved. Run it without --price to save it.`] };
  }
  if ([data.id, data.name, data.status].some((part) => typeof part !== "string")) return failed(json, `The dashboard's answer couldn't be read, so it may be saved. ${ONCE}`);

  const row = data as unknown as Row, already = data.already === true, maxCents = price ?? 0;
  if (maxCents) on.say(`Saving it as the ${as} ${quoted(row.name)}${brand.slug ? ` for ${outsideLine(brand.slug)}` : ""}. That costs about ${dollars(maxCents)}.`);
  const status = ask.wait && row.status === "pending" ? await settled(row.id, ask.timeoutMs, brand, deps) : row.status;
  if (typeof status === "string") return ending({ ...row, status }, already && !maxCents, maxCents, json);
  const line = `The ${as} ${quoted(row.name)} was saved, but whether its ${as === "style" ? "look" : "layout"} has been read couldn't be checked: ${sentence(status.error)} See it with: exodus image saved`;
  return failed(json, line, { id: row.id, as, name: row.name, status: row.status, maxCents });
}

/** Where it stands once it has been read, or when the time is up. */
async function settled(id: string, timeoutMs: number, brand: Brand, deps: PictureDeps): Promise<Row["status"] | { error: string }> {
  const get = (path: string) => deps.get(path, brand);
  const waited = await waitUntilDone<Row & { isTerminal: boolean }>({ ...deps, get }, `${SAVED}?id=${encodeURIComponent(id)}`, deps.now() + timeoutMs, () => {}, cutOrFault);
  if ("refused" in waited) return { error: refusal(waited.refused, OLDER) };
  if ("view" in waited) return waited.view.status;
  return waited.stopped === "timeout" ? "pending" : { error: "The dashboard didn't answer." };
}

function ending(row: Row, already: boolean, maxCents: number, json: boolean): Answer {
  const { id, as, name, status } = row, line = said(row, already);
  // A template whose layout couldn't be read is still a picture to change things on.
  const code = status === "failed" && as === "style" ? 1 : 0;
  if (!json) return { code, lines: [line, ...next(row)] };
  return { code, lines: [JSON.stringify({
    ok: !code, ...(code ? { error: line } : status === "failed" ? { note: line } : {}), id, as, name, status,
    ...(as === "template" ? { slug: `custom:${id}` } : {}), ...(already ? { already } : {}), maxCents,
  })] };
}

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

function listed({ name, as, status, slug, fromTheirAd }: Row): string {
  const about = [
    ...(fromTheirAd && as === "template" ? ["made from somebody else's ad: only for new ads"] : []),
    ...(status === "pending" ? [`its ${as === "style" ? "look" : "layout"} is still being read`] : []),
    ...(status === "failed" ? [`its ${as === "style" ? "look" : "layout"} couldn't be read, save it again`] : []),
    ...(status === "edit-only" ? ["not ready for new pictures: save it again"] : []),
  ];
  return `  ${[outsideLine(name), ...(slug ? [slug] : []), ...(about.length ? [`(${about.join("; ")})`] : [])].join("  ")}`;
}

export async function imageSaved(args: readonly string[], deps: PictureDeps): Promise<Answer> {
  const json = args.includes("--json");
  const options = readOptions(args, { takes: [], switches: ["json"], help: "exodus image saved --help" });
  if (isError(options)) return failed(json, options.error);
  const words = options.words.join(" ").trim();
  const problem = deps.problem();
  if (problem) return failed(json, problem);
  const res = await deps.get(words ? `${SAVED}?${new URLSearchParams({ q: words })}` : SAVED);
  if (cutOrFault(res) && !unreadable(res)) return failed(json, "The dashboard didn't answer. Try again in a minute.");
  if (olderDashboard(res) || !res.ok || !isRecord(res.data) || !Array.isArray(res.data.saved)) return failed(json, refusal(res, OLDER));
  const { brand, total, saved, closest = [] } = res.data as unknown as { brand: string | null; total: number; saved: Row[]; closest?: string[] };
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, brand, total, saved, ...(closest.length ? { closest } : {}) })] };

  const whose = brand ? outsideLine(brand) : "This brand";
  if (!total) return { code: 0, lines: [`${whose} has nothing saved yet. Save a finished picture with: exodus image save <picture> --as template|style --name "<name>"`] };
  if (!saved.length) {
    const offer = closest.length ? `Closest: ${closest.map(quoted).join(", ")}.` : "See them all with: exodus image saved";
    return { code: 0, lines: [`Nothing saved is called ${quoted(words)}. ${sentence(offer)}`] };
  }
  const templates = saved.filter(({ as }) => as === "template"), styles = saved.filter(({ as }) => as === "style");
  return { code: 0, lines: [
    words ? `${many(saved.length, "match", "matches")} for ${quoted(words)}.` : `${whose} has ${many(templates.length, "template")} and ${many(styles.length, "style")}.`,
    ...(templates.length ? [`Templates, to change something on (exodus image from "<name>" --swap dog|text|product|person "<new>"):`, ...templates.map(listed)] : []),
    ...(styles.length ? [`Styles, for new pictures (--style "<name>"):`, ...styles.map(listed)] : []),
  ] };
}

export async function printImageSave(kind: "save" | "saved", args: readonly string[]): Promise<void> {
  const deps = defaultSwipeAdDeps();
  print(await (kind === "save" ? imageSave : imageSaved)(args, deps), args.includes("--json"));
}

import { runResearch } from "./ads-research.js";
// exodus image — the single front door for static image ads.
//
// Everything made from a script is one order (commands/image-order.ts). `--type ref-match` starts a run on the route
// `exodus creative` uses, which owns the finer options.
import { apiGet, apiPost, getDashboardUrl } from "../lib/client.js";
import { formatError } from "../lib/format.js";
import { ONLY_AN_IDEA } from "../lib/image-order-args.js";
import { ORDER_TYPES, orderType } from "../lib/image-order-lines.js";
import { isMixed } from "../lib/mixed-ask.js";
import { toCopy } from "../lib/outside-text.js";
import { PICTURE_SHAPES } from "../lib/picture-change.js";
import { closest, readOptions } from "../lib/strict-options.js";
import { isError } from "../lib/text-flag.js";
import { pictureCommand, pictureHelp } from "./picture-edits.js";
import { collectedCommand, collectedHelp, loopbackHelp } from "./image-collected.js";
import { imageEdit, imageEditHelp, isQuotedEdit, printPictures } from "./image-edit.js";
import { findHelp, printImageFind } from "./image-find.js";
import { imageFromHelp, printImageFrom } from "./image-from.js";
import { imageLike, imageLikeHelp } from "./image-like.js";
import { imageMix } from "./image-mix.js";
import { imageBlend, imageBlendHelp, imageMore, imageMoreHelp } from "./image-more.js";
import { imageOptions, imageOptionsHelp, type OptionKind } from "./image-options.js";
import { imageOrder, printImageOrder } from "./image-order.js";
import { imagePageHelp, printImagePage } from "./image-page.js";
import { imagePieces, imagePiecesHelp } from "./image-pieces.js";
import { pictureResult } from "./image-result.js";
import { imageSaveHelp, printImageSave } from "./image-save.js";
import { imageStyles, imageStylesHelp } from "./image-styles.js";

/** The lists `imageOptions` prints. `styles` is one only with find. */
const isOption = (action: string | undefined): action is Exclude<OptionKind, "styles"> => ["people", "models", "natives", "memes", "visual-formats"].includes(action ?? "");

const imageAction = () => process.argv.slice(3).find(arg => arg !== "--json");

export const helpText = `
exodus image — Make static image ads from a script, and see them land in a folder

Make pictures:
  exodus image --script ad.txt                           10 native pictures, saved in images/
  exodus image --ad "<the ad's words>"                   The same, with the words typed here
  exodus image --script ad.txt --price                   Only say about what it costs
  exodus image --script ad.txt --make "8 native, 8 copy-derived, 4 template, 2 meme" --swipe their-ad.png
                                                         Several kinds and their ads swiped, as one order

  --script <file>           The script or ad copy (- reads what is piped in). More than once, or a folder of
                            scripts: each one gets its own pictures
  --ad "<words>"            The words themselves, or @file. Several ads numbered 1. 2. 3. from the first
                            word on come out as templates, unless --type says otherwise
  --type <type>             native: one strong picture idea each (default)
                            copy-derived: pictures of what the copy says
                            template: finished ads in proven layouts, with the words on them
                            meme: jokes people know, with new words
                            visual-format: everyday things to read, like a text chat, a receipt or a table
  --count N                 Pictures in each shape, 1 to 50. Default 10; 4 memes or visual formats; a template
                            for each pasted ad, 4 at least; one of each native template, meme or visual format you name.
                            Of the template swipe-story, how many stories: each is 5 pictures to post together
  --make "<how many of which>"  Several kinds at once, in place of --type and --count. Each script gets all of it
  --swipe <their ad>        A picture file, a folder of them, a Top ad's id or link, or a swipe-library id. Once for
                            each ad, with a script or without one: several ads are one order
  --levels "L1=1,L3=1"      How close the swipes of each ad stay: L1 closest, L5 loosest (default L1=1)
  --refs <id,id>            Swipes only: Library pictures of yours to look at
  --no-brand-info           Swipes only: made without any brand, and nothing on them is checked
  --aspect 1:1|4:5|9:16     One shape, or a few: 1:1,9:16 (default 1:1). Templates: 1:1 and 9:16
  --format "<name>,<name>"  Which native template, template, meme or visual format. Left out, Exodus picks a different one
                            each time (exodus image natives, exodus template ad-types, exodus image memes, exodus image
                            visual-formats). With --make: of the kind with layouts, else of native
  --style "<name>"          One look for all of them (exodus image styles find "<words>")
  --phone older|newer       native, copy-derived: the phone the photos look taken with (default older), instead of a style
  --person "<name>"         Who is in them: a name from exodus image people, or your own words (age, looks, clothes)
  --persona "<name>"        The saved buyer they speak to. native takes one with a native template in --format
  --mechanism "<name>"      The idea they argue: a saved mechanism, your own words or @file. Not for native, copy-derived
  --realistic               template: the realistic finish, instead of a style
  --model <id>              Another picture model (exodus image models)
  --steer "<direction>"     Light, season or one thing in the picture, like "strong pink neon light". A picture can
                            miss it. With a script, native takes one with a native template in --format only. Without
                            a script it is the picture you want in words
  --name "<label>"          Name of the order and its folder
  --out <folder>            Save the pictures there instead
  --no-wait                 Send the order and stop. Get it later with image result
  --timeout <minutes>       How long to wait, 1 to 120 (default 30)
  --yes                     Go ahead above $5 or the brand's own picture limit (the member said yes)
  --request <id>            Your own id for the order: the same id never pays twice, and starts only what never started
  --json                    One JSON answer with each picture's file and id

  exodus image result [<order id>]                       Get an order made earlier (no id: the last one here)
  exodus image styles find "<words>"                     Find a style
  exodus image people [find "<words>"]                   Find a person
  exodus image models                                    Picture models and their price
  exodus image natives [find "<words>"]                  Native templates, for --format
  exodus image memes [find "<words>"]                    Memes, for --format
  exodus image visual-formats [find "<words>"]           Visual formats, for --format
  exodus image find "<words>"                            Real photos from Reddit and Pinterest, with where each came from

Keep a finished picture to use again:
  exodus image save <picture> --as template --name "<name>"   The whole picture, to change things on
  exodus image from "<name>" --swap dog|text|product|person "<new>"   Change that on a template, keep the rest
  exodus image save <picture> --as style --name "<name>"      Only its look, for --style
  exodus image saved                                     This brand's templates and styles

Change a finished picture (it keeps its number and gets -v2 beside the original):
  exodus image edit 7 --say "lose the lemon"             Picture 7 of the last order. A file, an id or a link works too
  exodus image edit 7 --where "the bowl" --say "make it blue"   Only that spot
  exodus image edit 7 --mark shot.png --say "make it blue"      The spot someone circled on a screenshot
  exodus image edit 7 --erase --where "the lemon"        Take something out
  exodus image edit 7 --persona|--mechanism|--style|--person "<name>", --aspect 16:9
                            Another buyer, argument, look, person or shape. Several go in one command too (exodus image edit --help)
  exodus image pieces 7                                  What is on a picture, by name

More like a picture (a reference, or one of yours):
  exodus image like ref.jpg --say "a black dog by the stove"    Its look and layout, your subject and words
  exodus image like 1 --count 4                          Four more like picture 1
                            With --script, --add, --persona, --mechanism, --style, --person (exodus image like --help)
  exodus image more 1                                    New ideas that work the way picture 1 does (exodus image more --help)
  exodus image blend 1 4                                 One new picture out of several (exodus image blend --help)

Change or remove:
  exodus image rig <id> --file inputs.json [--quote <id>] [--json] Preview only
  exodus image styles list|show|remove [id] [--json]    Inspect or remove custom styles
  exodus image types list|show|remove [id] [--json]     Inspect or remove custom ad types
  exodus image scrape status <id> [--json]            Read a saved scrape result
  exodus image collected <run-id> [--json]            List the images one scrape collected
  exodus image loopback list|delete [id] [--json]     List recent Loopback analyses or preview a deletion

Other kinds of pictures:
  exodus image --type ref-match --refs <id,id,...>       Pictures like the ones you name
      --subject "<text>", --variations N, --aspect 1:1|4:5|9:16|16:9, --name "<label>"
  \`exodus meme recommend\` picks memes that fit an ad.

Examples:
  exodus image --script winning-ad.txt --count 10 --style "Classic thumbprint clay"
  exodus image --script ad.txt --type native --format "Caught myself on camera,Checking the mirror" --count 4 --phone newer
  exodus image --type copy-derived --script ad.txt --persona "Night-Shift Nina" --aspect 1:1,9:16
  exodus image --type template --script ad.txt --count 6 --persona "Night-Shift Nina" --style "Classic thumbprint clay"
  exodus image --type meme --script ad.txt --count 4 --mechanism "Grounded sleep"
  exodus image --script ad-1.txt --script ad-2.txt --make "2 native, 1 template"
  exodus image --swipe one.jpg --swipe two.jpg --swipe three.jpg --levels "L1=1"
`.trim();

export function subcommandHelp() {
  const action = imageAction();
  if (action === "collected") return collectedHelp;
  if (action === "loopback") return loopbackHelp;
  if (action === "result") return resultHelp;
  if (action === "edit") return imageEditHelp;
  if (action === "like") return imageLikeHelp;
  if (action === "more") return imageMoreHelp;
  if (action === "blend") return imageBlendHelp;
  if (action === "pieces") return imagePiecesHelp;
  if (action === "find") return findHelp;
  if (action === "save" || action === "saved") return imageSaveHelp;
  if (action === "from") return imageFromHelp;
  if (action === "page") return imagePageHelp;
  if (isOption(action)) return imageOptionsHelp;
  if (action === "styles") return `${imageOptionsHelp}\n\n${imageStylesHelp(action)}`;
  return action === "types" ? imageStylesHelp(action) : pictureHelp();
}

const resultHelp = `
exodus image result [<order id>] [--out <folder>] [--no-wait] [--timeout <minutes>] [--json]

Waits for an order, a changed picture included, and saves its pictures in its folder. Without an id it takes the last order made here.
--no-wait takes one look and saves what is ready.
`.trim();

interface WhoamiResponse {
  userId: string | null;
  workspaceId: string | null;
  workspaceSlug: string | null;
}

interface RunResponse {
  runId: string;
  triggerRunId?: string;
  error?: string;
}

const TYPES = [...ORDER_TYPES, "ref-match"] as const;
type Engine = (typeof TYPES)[number];

function flagString(flags: Record<string, string | boolean>, name: string): string | undefined {
  const v = flags[name];
  return typeof v === "string" ? v : undefined;
}

function flagInt(flags: Record<string, string | boolean>, name: string): number | undefined {
  const v = flags[name];
  if (typeof v !== "string") return undefined;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : undefined;
}

async function resolveWhoami(): Promise<WhoamiResponse> {
  const who = await apiGet<WhoamiResponse>("/api/v2/whoami");
  if (!who.ok || !who.data.workspaceId) {
    console.error("Error: whoami failed. Check EXODUS_API_KEY and EXODUS_API_URL/CONVEX_SITE_URL.");
    console.error(formatError(who));
    process.exit(1);
    throw new Error("unreachable");
  }
  return who.data;
}

/** The kind of picture asked for, or the sentence that says why there is none. Undefined when nobody said: the words decide. */
function resolveEngine(flags: Record<string, string | boolean>): Engine | undefined | { error: string } {
  const typed = flagString(flags, "type") ?? process.argv.find((arg) => arg.startsWith("--type="))?.slice(7);
  if (typed !== undefined) {
    const known = typed === "ref-match" ? typed : orderType(typed);
    const meant = closest(typed, TYPES);
    return known ?? { error: `--type is native, copy-derived, template, meme, visual-format or ref-match. "${typed}" isn't one.${meant ? ` Did you mean ${meant}?` : ""}` };
  }
  // Beside --swipe they are pictures of the brand's own that the swipe looks at.
  return flagString(flags, "refs") && !process.argv.some((arg) => /^--swipe(?:=|$)/.test(arg)) ? "ref-match" : undefined;
}

// ── Route: creative-suite (ref-match) ─────────────────────────────

async function runRefMatch(
  flags: Record<string, string | boolean>,
  who: WhoamiResponse,
): Promise<void> {
  const refsRaw = flagString(flags, "refs");
  if (!refsRaw) {
    console.error("Error: ref-match requires --refs <id,id,...> (creativeSuiteImages ids from the library).");
    process.exit(1);
    return;
  }
  const referenceImageIds = refsRaw.split(",").map((s) => s.trim()).filter(Boolean);
  if (referenceImageIds.length === 0) {
    console.error("Error: --refs must contain at least one non-empty id.");
    process.exit(1);
    return;
  }
  // Left out, every picture gets the shape of its own reference.
  const aspect = flagString(flags, "aspect");
  if (aspect && !(PICTURE_SHAPES as readonly string[]).includes(aspect)) {
    console.error(`Error: --aspect must be ${PICTURE_SHAPES.join(" | ")} (got "${aspect}").`);
    process.exit(1);
    return;
  }
  const variations = flagInt(flags, "variations");
  const subject = flagString(flags, "subject");
  const name = flagString(flags, "name");
  const slug = who.workspaceSlug ?? who.workspaceId;

  const body = {
    workspaceId: who.workspaceId,
    engine: "ref-match",
    referenceImageIds,
    ...(aspect ? { aspectRatio: aspect } : {}),
    ...(variations !== undefined ? { variations } : {}),
    ...(subject ? { subject } : {}),
    ...(name ? { name } : {}),
  };

  console.log(`Read: reference match → creative ref-match (${referenceImageIds.length} refs${aspect ? `, aspect ${aspect}` : ""}) for ${slug}.`);
  const res = await apiPost<RunResponse>("/api/creative-suite/run", body, {
    ccCommand: "exodus image --type ref-match",
  });
  if (!res.ok) {
    console.error(formatError(res));
    process.exit(1);
    return;
  }
  console.log("");
  console.log(`✓ image run started (creative ref-match)`);
  console.log(`  runId:        ${res.data.runId}`);
  if (res.data.triggerRunId) console.log(`  triggerRunId: ${res.data.triggerRunId}`);
  console.log(`  dashboard:    ${getDashboardUrl()}/creative-suite/runs/${res.data.runId}`);
  console.log("");
  console.log(`Poll: exodus creative status --id ${res.data.runId}`);
}

// ── Entry point ───────────────────────────────────────────────────

export async function run(flags: Record<string, string | boolean>): Promise<void> {
  const args = process.argv.slice(3);
  const action = imageAction() ?? "";
  const rest = args.filter((_, i) => i !== args.indexOf(action));
  if (["collected", "loopback"].includes(action)) return collectedCommand();
  if (action === "result") return printPictures(pictureResult, rest);
  if (action === "pieces") return printPictures(imagePieces, rest);
  if (action === "find") return printImageFind(rest);
  if (action === "save" || action === "saved") return printImageSave(action, rest);
  if (action === "from") return printImageFrom(rest);
  if (action === "page") return printImagePage(rest);
  if (isOption(action)) return imageOptions(action, rest);
  if (action === "styles" && rest.find((arg) => arg !== "--json") === "find") return imageOptions(action, rest);
  const kind = process.argv[3];
  if (kind === "styles" || kind === "types") return imageStyles(kind);
  if (action === "scrape") return runResearch();
  if (kind === "edit" && isQuotedEdit(rest)) return pictureCommand("image/edit", flags);
  if (action === "edit") return printPictures(imageEdit, rest);
  if (action === "like") return printPictures(imageLike, rest);
  if (action === "more") return printPictures(imageMore, rest);
  if (action === "blend") return printPictures(imageBlend, rest);
  if (kind === "rig") return pictureCommand("image/rig", flags);
  const engine = resolveEngine(flags);
  const refuse = (error: string) => {
    process.exitCode = 1;
    if (args.includes("--json")) console.log(JSON.stringify({ ok: false, error }));
    else console.error(error);
  };
  if (typeof engine === "object") return refuse(engine.error);
  if (engine !== "ref-match") return isMixed(args, process.cwd()) ? printPictures(imageMix, args) : printImageOrder(imageOrder, args);

  // Validate inputs BEFORE the network call so bad invocations fail fast with a
  // helpful message instead of a whoami error.
  if (args.some((arg, i) => arg === "--from=idea" || (arg === "--from" && args[i + 1] === "idea"))) return refuse(ONLY_AN_IDEA);
  const refs = (flagString(flags, "refs") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (refs.length === 0) return refuse("ref-match requires --refs <id,id,...> (creativeSuiteImages ids from the library).");
  const like = `exodus image like ${refs.map((id) => /^[\w-]+$/.test(id) ? id : toCopy(id, "picture")).join(" ")}`;
  if (args.includes("--price")) return refuse(`This way of matching has no price beforehand, so nothing was made. For a price first: ${like} --say "<what yours shows>" --price`);
  const options = readOptions(args, {
    takes: ["type", "refs", "subject", "variations", "aspect", "name"],
    // This way never waits anyway.
    switches: ["no-wait"],
    help: "exodus image --help", instead: `Nothing was made. This takes --count, --request and --json too: ${like}`,
  });
  if (isError(options)) return refuse(options.error);
  if (options.words.length) return refuse(`"${options.words[0]}" doesn't belong to an option. Put words with spaces between quotes.`);
  return runRefMatch(options.values, await resolveWhoami());
}

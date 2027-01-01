// What `exodus image page` says about one piece of work. Every answer ends the same way: what is picked, what is missing,
// and where the page is. The shapes are the server's (convex/lib/imageWork/wire.ts), copied: the CLI has its own releases.
import { dollars, resultCommand, sentence } from "../lib/image-order-wait.js";
import { outsideLine } from "../lib/outside-text.js";
import { totalOf } from "../lib/swipe-pictures.js";
import { picturesEach } from "../lib/template-constants.js";

/** The page's steps, and the names they have on it. Each kind of page has some of them. */
export const STEPS = {
  pick: "Pick an ad", image: "Pick an image", what: "What to make", script: "Script", style: "Style", who: "Who's in it", details: "Details", change: "Change it", pictures: "Pictures",
} as const;
export type Step = keyof typeof STEPS;
export type Goal = "swipe" | "new" | "change";

interface Named { id: string; name: string }
/** `id` null = the member's own words. */
interface OwnOrNamed { id: string | null; name: string; words?: string }
interface Level { level: string; count: number }
/** One kind of picture and how many of it. A story is one, of five pictures. */
export interface Kind { type: string; id: string; name: string; count: number }
/** `brand` is empty for a picture the member uploaded. */
interface WorkAd { swipeAdId: string; brand: string; says: string | null; imageUrl: string | null; link: string | null }

export interface Picks {
  swipeAdId: string | null;
  levels: Level[];
  style: Named | null;
  person: OwnOrNamed | null;
  persona: Named | null;
  mechanism: OwnOrNamed | null;
  direction: string | null;
  /** null = the shape nearest to their ad. */
  shape: string | null;
  model: Named | null;
  references: { id: string; url: string }[];
  /** The ids of the ones that were deleted from the Library since. Nothing is made until they are off. */
  goneReferences: string[];
  /** Nobody decided about those, so on a swipe they are the brand's product photo, or nothing without one. Older dashboards leave it out. */
  usualReferences?: boolean;
  brandInfo: boolean;
  /** Only for changing one. */
  imageId: string | null;
  /** From here on only for new images. */
  kinds: Kind[];
  script: { name: string; words: string; from: string } | null;
  /** null = the older one. */
  phone: "newer" | null;
  realistic: boolean;
}
export interface WorkPicture {
  /** Its number on the page. It counts on from one order to the next. */
  no: number;
  id: string;
  title: string | null;
  level: string | null;
  /** The `key` of its kind. null on a swipe. */
  group: string | null;
  /** Which story of its kind it is in, and its place there. */
  story: { no: number; page: number } | null;
  /** `request`, here and on a change: the id it was sent with. */
  versions: { imageId: string; runId: string | null; request: string | null; url: string; label: string; at: number; costCents: number | null }[];
  using: string;
  starred: boolean;
  changing: { runId: string; request: string | null; done: number; total: number; words: string }[];
  /** Changes that are over with fewer versions than were asked for, oldest first. */
  short: { runId: string; request: string | null; asked: number; came: number; why: string | null }[];
}
type Status = "waiting" | "running" | "done" | "failed" | "stopped";
/** One kind of an order of new images. `total` and `done` count pictures. */
interface Group {
  key: string; type: string; id: string; name: string; total: number; done: number; status: Status; why: string | null;
  /** What it was made without. */
  note: string | null;
  /** The template run that can draw what it still owes. */
  again?: string;
}
/** New pictures from a finished one: in its look and layout, or new scenes that work the same way. */
export interface MorePicks { kind: "like" | "ideas"; picture: number; count: number }
export interface WorkOrder {
  id: string;
  /** Every press that it is, its own and the ones that joined it: "<seen>-<quote>" (pressOf in convex/lib/imageWork/orderId.ts). */
  presses: string[];
  /** Empty on a swipe. */
  groups: Group[];
  script: string | null;
  at: number;
  status: Status;
  total: number;
  done: number;
  why: string | null;
  note: string | null;
  levels: Level[];
  shape: string | null;
  costCents: number | null;
  /** The picture that these were made from. null on every other order. */
  more: { kind: MorePicks["kind"]; no: number; name: string } | null;
  ad: WorkAd | null;
  pictures: WorkPicture[];
}
export interface WorkView {
  id: string;
  goal: Goal;
  name: string;
  picks: Picks;
  ad: WorkAd | null;
  /** The picture that is changed, always number 1. */
  image: WorkPicture | null;
  /** The name of the preset it was started from. */
  from: string | null;
  step: Step;
  openPicture: number | null;
  moves: number;
  seen: Step[];
  needs: "pick" | "image" | "what" | "script" | "details" | null;
  orders: WorkOrder[];
  costCents: number;
  updatedAt: number;
}
/** `versions`: how many of the `count` are the changed picture itself. `older`: on the last of a list, when there are older ones. */
export interface WorkRow { id: string; goal: Goal; name: string; step: Step; state: "open" | "making" | "made"; adImageUrl: string | null; pictures: string[]; count: number; versions: number; updatedAt: number; older?: boolean }
/** What is picked under a name, without what is new each time. */
export interface Preset { id: string; goal: "swipe" | "new"; name: string; picks: Omit<Picks, "swipeAdId" | "script" | "imageId">; updatedAt: number }

export const quoted = (words: string, max = 80) => `"${outsideLine(words, max)}"`;
export const several = (count: number) => `${count} picture${count === 1 ? "" : "s"}`;
function theirs({ brand }: WorkAd): string {
  const name = outsideLine(brand, 60);
  return name ? `${name}'s ad` : "an ad you uploaded";
}

/** The two kinds without a name of their own. */
const PLAIN: Record<string, string> = { reptile: "Reptile", "copy-derived": "Copy-derived" };
const kindName = ({ type, name }: Pick<Kind, "type" | "name">) => PLAIN[type] ?? quoted(name);
const eachOf = ({ type, id }: Pick<Kind, "type" | "id">) => type === "template" ? picturesEach(id) : 1;

/** How many pictures were picked or ordered, and which. */
export interface Amount { total: number; words: string }
export const amountOf = ({ levels, kinds }: Pick<Picks, "levels" | "kinds">): Amount => kinds.length === 0
  // As `--levels` takes it.
  ? { total: totalOf(levels), words: `levels ${levels.map(({ level, count }) => `${level}=${count}`).join(",")}` }
  : {
    total: kinds.reduce((sum, kind) => sum + kind.count * eachOf(kind), 0),
    words: kinds.map((kind) => `${kind.count} ${kind.type in PLAIN ? kind.type : kindName(kind)}${eachOf(kind) > 1 ? ` of ${eachOf(kind)} pictures` : ""}`).join(", "),
  };
export const moreFrom = ({ kind, no, name }: NonNullable<WorkOrder["more"]>): string => `${kind === "like" ? "more like" : "new ideas from"} picture ${no}${name ? ` ${quoted(name)}` : ""}`;
export const amountOrdered = ({ levels, groups, more, total }: WorkOrder): Amount => more ? { total, words: moreFrom(more) }
  : amountOf({ levels, kinds: groups.map((group) => ({ ...group, count: group.total / eachOf(group) })) });

/** Each pick under the name of its option. */
export function picked(picks: Preset["picks"] & Partial<Pick<Picks, "script">>, ad: WorkAd | null = null): string {
  const { levels, kinds, script, style, person, persona, mechanism, direction, shape, model, phone, realistic, references, usualReferences, brandInfo } = picks;
  const own = ({ name, words }: OwnOrNamed) => quoted(words ?? name), { total, words } = amountOf(picks), refs = `refs ${references.map(({ id }) => id).join(",")}`;
  return [
    ad && `${theirs(ad)}${ad.says ? ` ${quoted(ad.says, 60)}` : ""}`,
    levels.length && words, kinds.length && `${several(total)} (${words})`, script && `script ${quoted(script.name)}`,
    style && `style ${quoted(style.name)}`, person && `person ${own(person)}`, persona && `persona ${quoted(persona.name)}`,
    mechanism && `mechanism ${own(mechanism)}`, direction && `direction ${quoted(direction)}`, shape && `aspect ${shape}`, model && `model ${quoted(model.name)}`,
    phone && `phone ${phone}`, realistic && "realistic", references.length && (usualReferences ? `your product photo (${refs})` : refs), !brandInfo && "without brand info",
  ].filter(Boolean).join(", ") || "nothing yet";
}

/** The version in use is what is changed. */
const thePicture = ({ image }: WorkView): string => image ? `the picture ${image.title ? `${quoted(image.title)}, ` : ""}id ${image.using}` : "nothing yet";
export const changeCommand = ({ using }: WorkPicture): string => `exodus image edit ${using} --say "<what to change>"`;

function missingFrom({ id, goal, picks, image }: WorkView): string[] {
  if (goal === "change") return image ? [] : ["the picture (they press it there, or: exodus image page change <picture>)"];
  if (goal === "new") return [...(picks.kinds.length ? [] : ["what to make (--make or --add)"]), ...(picks.script ? [] : ["the script (--script)"])];
  const { references, goneReferences: gone } = picks, left = references.map((one) => one.id).join(",") || "none";
  return [
    ...(picks.swipeAdId ? [] : ["their ad"]), ...(picks.levels.length ? [] : ["how close (--levels)"]),
    ...(gone.length ? [`${gone.length === 1 ? "a picture" : `${gone.length} pictures`} you put in, gone from your Library since (another one in its place, or without: exodus image page set ${id} --refs ${left})`] : []),
  ];
}

/** A swipe whose pack is drawn without its label, as the brand has no photo that could go in. */
const lacksPhoto = ({ goal, picks: { usualReferences, references, brandInfo } }: WorkView) => goal === "swipe" && usualReferences && brandInfo && !references.length;

/** The last three lines of an answer about one piece of work. */
export function closing(work: WorkView, page: string): string[] {
  const { goal, step, openPicture } = work;
  return [
    `Picked: ${goal === "change" ? thePicture(work) : picked(work.picks, work.ad)}${lacksPhoto(work) ? ", no product photo in your brand" : ""}`, `Missing: ${missingFrom(work).join(" and ") || "nothing"}`,
    `Page: on ${step === "pictures" && openPicture !== null ? `picture ${openPicture}` : STEPS[step]}, ${page}`,
  ];
}

const STATUS: Record<Status, string> = { waiting: "Waiting to start", running: "Being made", done: "Made", failed: "Failed", stopped: "Stopped" };

/** What else there is to say of a picture, under it. */
const underPicture = ({ versions, using, changing, short }: WorkPicture): string[] => [
  ...(versions.length > 1 ? [`versions: ${versions.map(({ imageId, label }, at) => `${at + 1} ${imageId} ${quoted(label, 40)}${imageId === using ? " (in use)" : ""}`).join(", ")}`] : []),
  ...changing.map(({ words, done, total }) => `being changed: ${quoted(words)}, ${done} of ${total}`),
  ...short.map(({ asked, came, why }) => `a change ${came ? `made ${came} of ${asked}` : "failed"}${why ? `: ${sentence(outsideLine(why, 300))}` : ""}`),
];
/** The id is the one of the version in use: what `exodus image edit` takes. */
const pictureLines = (picture: WorkPicture): string[] => [
  [`  ${picture.no}`, picture.level, picture.title && quoted(picture.title), picture.starred && "starred", `id ${picture.using}`].filter(Boolean).join("  "),
  ...underPicture(picture).map((line) => `     ${line}`),
];

/** One story is one row: its pages are posted together. */
function storyLines(pages: WorkPicture[], whole: number): string[] {
  const row = pages.map(({ no, using, starred }) => `${no} id ${using}${starred ? " starred" : ""}`).join(", ");
  return [
    `  ${row}. ${pages.length === whole ? `Post all ${whole} together, in order, as one carousel.` : `${pages.length} of the ${whole} of one story.`}`,
    ...pages.flatMap((page) => underPicture(page).map((line) => `  ${page.no}  ${line}`)),
  ];
}

/** What pictures were made without, in the run's own words: a mechanism that didn't fit in, say. */
const noteLine = (note: string | null) => note ? [sentence(outsideLine(note, 600))] : [];
/** Each note of an order and of its kinds once. */
export const notesOn = ({ note, groups }: WorkOrder): string[] => [...new Set([note, ...groups.map((group) => group.note)].flatMap(noteLine))];

const whyLine = (why: string | null, done: number) => why ? [`  Why${done ? " some are missing" : ""}: ${sentence(outsideLine(why, 300))}`] : [];

/** One kind of an order, with its pictures under its name. */
function groupLines(group: Group, all: WorkPicture[]): string[] {
  const { key, total, done, status, why, note, again } = group, own = all.filter((picture) => picture.group === key);
  const stories = [...new Set(own.flatMap(({ story }) => story?.no ?? []))];
  return [
    `${kindName(group)}: ${done} of ${total}${status === "done" ? "" : `, ${STATUS[status].toLowerCase()}`}`,
    ...own.filter(({ story }) => !story).flatMap(pictureLines),
    ...stories.flatMap((no) => storyLines(own.filter(({ story }) => story?.no === no), eachOf(group))),
    ...whyLine(why, done), ...noteLine(note).map((line) => `  ${line}`),
    ...(again ? [`  To draw what is missing (paid, so ask first): exodus template resume --id ${again}`] : []),
  ];
}

/** The pictures of a piece of work: the one that is changed, and then order by order. */
export const pageLines = (work: WorkView): string[] => [
  ...(work.image ? [...pictureLines(work.image), `Change it with: ${changeCommand(work.image)}`] : []), ...orderLines(work),
];
const orderLines = ({ goal, orders, ad }: WorkView): string[] => orders.flatMap((order) => {
  const { id, groups, script, status, total, done, why, note, costCents, more, ad: from, pictures } = order, isNew = goal === "new" && !more;
  const of = isNew ? `script ${quoted(script ?? "")}` : `${amountOrdered(order).words}${from && from.swipeAdId !== ad?.swipeAdId ? `, from ${theirs(from)}` : ""}`;
  return [
    `${STATUS[status]}: ${done} of ${several(total)}, ${of}${costCents ? `, ${dollars(costCents)}` : ""}${done ? `. Files: ${isNew || more ? resultCommand(id) : `exodus swipe result ${id}`}` : ""}`,
    ...(isNew ? groups.flatMap((group) => groupLines(group, pictures)) : pictures.flatMap(pictureLines)),
    // A kind says its own.
    ...(groups.some((group) => group.why) ? [] : whyLine(why, done)),
    ...(groups.some((group) => group.note === note) ? [] : noteLine(note).map((line) => `  ${line}`)),
  ];
});

/** What came out of a page: new versions of the picture itself, and new pictures. */
const madeOn = ({ count, versions = 0 }: WorkRow): string =>
  [versions && `${versions} new version${versions === 1 ? "" : "s"}`, (count > versions || !versions) && several(count - versions)].filter(Boolean).join(" and ");
export const rowLine = (row: WorkRow): string => {
  const { id, name, step, state, updatedAt } = row;
  return [id, outsideLine(name, 80), state === "open" ? `on ${STEPS[step]}` : state === "making" ? "being made" : madeOn(row), new Date(updatedAt).toLocaleDateString("en-CA")].join("  ");
};

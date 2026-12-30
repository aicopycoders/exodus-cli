import { print } from "../lib/image-order-live.js";
import { dollars, failed } from "../lib/image-order-wait.js";
import { orderFromPictures } from "../lib/order-from-pictures.js";
import { outsideLine } from "../lib/outside-text.js";
import { readEditAsk } from "../lib/picture-ask.js";
import { CHANGE_MODEL, STYLE_MODEL } from "../lib/picture-change.js";
import { EDITS } from "../lib/picture-edits-order.js";
import { defaultSwipeAdDeps } from "../lib/swipe-door.js";
import { isError } from "../lib/text-flag.js";
export const imageEditHelp = `
exodus image edit <picture> --say "<what to change>"

<picture> is its number in the last order (7, or 7-v2 for an older version), a file, an id or a link. The changed picture keeps its number and gets
-v2, then -v3, beside the original.

One of these, or several in one command:
  --say "<words>"               Change it as said: "lose the lemon"
  --where "<words>" --say "…"   Change only that spot, and keep every other pixel
  --mark <file> --say "…"       The spot as a file: a screenshot someone circled it on, or a black and white mask
  --also "<words>"              With a spot or a sketch, --say is for that one, and this is for the rest of the picture
  --erase --where "<words>"     Take something out (or --erase --mark <file>). --say is then for the rest of the picture
  --sketch <file> [--say "…"]   Make real what is drawn on the picture. Say the words of a sketched speech bubble
  --persona "<name>"            Speak to another saved buyer
  --mechanism "<name>"          Argue another mechanism: a saved one, your own words or @file
  --style "<name>"              The same ad in another look (exodus image styles find "<words>")
  --person "<name>"             Someone else in it: a name from exodus image people, or your own words
  --aspect 1:1|4:5|9:16|16:9    Another shape

Several are made one after the other on the same picture, and every drawing adds its own price. First what is taken out, the spot or the sketch,
then a new shape, then the buyer and the mechanism in one drawing, then the person, and a style last. With a style, the new shape is made in the
style's drawing. Words for the whole picture share a drawing: the buyer's or mechanism's, or else the first there is of the new shape's, the
person's and the style's. An added picture goes in with the spot, or else with the buyer or mechanism, or else with those words in a drawing of
their own.

With it:
  --add <picture> [--as product|person|background]   Another picture that goes in. Can be there several times
  --model <id>                  Another picture model, for one typed change and nothing else (exodus image models)
  --count N                     How many versions, 1 to 10 (default 1)
  --price                       Only say about what it costs
  --yes                         Go ahead above $5 (the member said yes)
  --out <folder>                Save it there instead
  --no-wait, --timeout <minutes>, --request <id>, --json   As in exodus image

exodus image pieces <picture> lists what is on a picture, by name.

For scripts made before: exodus image edit <id> --prompt <text> [--quote <id>] still gives a price first and starts with the quote.
`.trim();
function bodyOf(ask, { imageIds, added, size, drawn }, more) {
    const { say, also, where, erase, mark, sketch, style, person, persona, mechanism, aspectRatio, model, count, yes } = ask;
    return JSON.parse(JSON.stringify({
        imageId: imageIds?.[0], size, say, also, where, erase: erase || undefined, mark: mark ? drawn : undefined, sketch: sketch ? drawn : undefined,
        added: added.length ? added : undefined, style, person, persona, mechanism, aspectRatio, model, count, confirm: yes || undefined, ...more,
    }));
}
const nameOf = ({ say, also, where, style, person, persona, mechanism, aspectRatio, erase }) => (say ?? also ?? [erase && "without", where, persona, mechanism, style, person, aspectRatio].filter(Boolean).join(" ")).split(/\s+/).slice(0, 6).join(" ") || "changed picture";
const heldPrice = (cents) => `at most about ${dollars(cents)}, and usually half that`;
function madeHow(steps) {
    const has = (wanted) => steps.some(({ kind }) => kind === wanted), styled = has("look"), cast = has("person");
    const inPhoto = `on ${STYLE_MODEL.name} when the picture is an everyday photo.`;
    if (steps.length === 1)
        return cast ? `A person is drawn on ${CHANGE_MODEL.name}, or ${inPhoto}` : `Changes like this are always drawn on ${(styled ? STYLE_MODEL : CHANGE_MODEL).name}.`;
    return `${steps.length} changes, made one after the other on the same picture. They are ${cast ? "" : "always "}drawn on ${CHANGE_MODEL.name}` +
        `${styled ? `, and the style on ${STYLE_MODEL.name}` : ""}.${cast ? ` The person is drawn ${inPhoto}` : ""}`;
}
const decidesOf = ({ say, style, person, persona, mechanism, aspectRatio, model, count, where, mark, sketch, erase, also }, kind) => ({ say, style, person, persona, mechanism, aspectRatio, model, count, kind, where, mark, sketch, erase, also });
const SEVERAL = { field: "also", without: "This dashboard makes only one kind of change at a time. Give each one a command of its own." };
export async function imageEdit(args, deps) {
    const json = args.includes("--json");
    const ask = readEditAsk(args, deps);
    if (isError(ask))
        return failed(json, ask.error);
    const { steps, picture } = ask, { kind } = steps[steps.length - 1];
    return orderFromPictures({
        kind: EDITS, ask, pictures: [picture], as: "Picture", drawn: ask.mark ?? ask.sketch, decides: decidesOf(ask, kind),
        body: (sent, more) => bodyOf(ask, sent, more), name: nameOf(ask), total: ask.count,
        what: (total, brand) => `${total} new version${total === 1 ? "" : "s"}${brand ? `, for ${outsideLine(brand)}` : ""}`, beside: true,
        ...(steps.length === 1 && kind === "typed" ? {} : { costs: heldPrice, aside: madeHow(steps) }), ...(steps.length > 1 ? { needs: SEVERAL } : {}),
    }, json, deps);
}
export async function printPictures(flow, args) {
    print(await flow(args, defaultSwipeAdDeps()), args.includes("--json"));
}
export const isQuotedEdit = (args) => {
    const flags = args.filter((arg) => arg.startsWith("--")).map((arg) => arg.slice(2).split("=")[0]);
    return flags.includes("prompt") && flags.every((flag) => ["prompt", "quote", "request", "json"].includes(flag));
};

// `exodus image like <picture>`: new pictures in the look and layout of another one, with the brand's own subject and words.
import { failed, type Answer } from "../lib/image-order-wait.js";
import type { PictureDeps } from "../lib/library-picture.js";
import { NOT_SENT, type Sent } from "../lib/named-pictures.js";
import { orderFromPictures } from "../lib/order-from-pictures.js";
import { outsideLine } from "../lib/outside-text.js";
import { readLikeAsk, type LikeAsk } from "../lib/picture-ask.js";
import { LIKES } from "../lib/picture-edits-order.js";
import { isError } from "../lib/text-flag.js";

export const imageLikeHelp = `
exodus image like <picture> [--say "<what ours has to show>"]

New pictures in the look and layout of that one, with your own subject and words. <picture> is a file, an id, a link, a Top ad's id, or its
number in the last order (1). Several pictures are matched each on their own.

  --say "<words>"               What it has to show: "a black dog asleep by the stove"
  --script <file>, --ad "<words>"   The ad it runs with, so the picture argues the same thing
  --add <picture> [--as product|person|background]   A picture of yours that goes in. Each one gets pictures of its own
  --persona "<name>"            The saved buyer it speaks to
  --mechanism "<name>"          The idea it argues: a saved mechanism, your own words or @file
  --style "<name>"              Another look than the reference's (exodus image styles find "<words>")
  --person "<name>"             Who is in it: a name from exodus image people, or your own words
  --brand-info, --no-brand-info   Whether your brand goes in. More like a native or a copy-derived picture leaves it out, the rest have it
  --aspect 1:1|4:5|9:16|16:9    Another shape than the reference's
  --model <id>                  Another picture model (exodus image models)
  --count N                     Pictures for each reference, 1 to 10 (default 1)
  --price                       Only say about what it costs
  --yes                         Go ahead above $5 (the member said yes)
  --out <folder>                Save them there instead
  --no-wait, --timeout <minutes>, --request <id>, --json   As in exodus image

To change a finished picture and keep the rest of it, use exodus image edit. To remake an ad line by line, use exodus swipe image.
`.trim();

function bodyOf({ pictures, say, script, style, person, persona, mechanism, includeBrandContext, aspectRatio, model, count, yes }: LikeAsk, { imageIds, added }: Sent, more: object): object {
  return JSON.parse(JSON.stringify({
    imageIds: imageIds ?? pictures.map(() => NOT_SENT), say, script, added: added.length ? added : undefined,
    style, person, persona, mechanism, includeBrandContext, aspectRatio, model, count, confirm: yes || undefined, ...more,
  }));
}

export async function imageLike(args: readonly string[], deps: PictureDeps): Promise<Answer> {
  const json = args.includes("--json");
  const ask = readLikeAsk(args, deps);
  if (isError(ask)) return failed(json, ask.error);
  const { price: _price, yes: _yes, wait: _wait, timeoutMs: _timeoutMs, request: _request, out: _out, added, pictures, ...decides } = ask;
  return orderFromPictures({
    kind: LIKES, ask, pictures, as: "Like", decides, body: (sent, more) => bodyOf(ask, sent, more),
    name: (ask.say ?? ask.script ?? "made like a picture").split(/\s+/).slice(0, 6).join(" "), total: pictures.length * Math.max(1, added.length) * ask.count,
    what: (total, brand) => `${total} picture${total === 1 ? "" : "s"}${brand ? `, for ${outsideLine(brand)}` : ""}`,
  }, json, deps);
}

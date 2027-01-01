// `exodus image page make`: the pictures of a page. The dashboard makes what is picked on it at that moment, clicks
// included. The price, the order and the waiting are image-page-press.ts.
import { failed, IMAGE_ORDERS, type Answer } from "../lib/image-order-wait.js";
import { fullPrice, withWriting } from "../lib/place-order.js";
import { readOptions } from "../lib/strict-options.js";
import { SWIPES } from "../lib/swipe-pictures.js";
import { isError } from "../lib/text-flag.js";
import { HELP } from "./image-page-ask.js";
import { OLDER, type PageDeps } from "./image-page-door.js";
import { amountOf, changeCommand, type WorkView } from "./image-page-lines.js";
import { PLAIN_PRICE, PRESS_OPTIONS, pressOn, type Press } from "./image-page-press.js";

const NO_4_5 = "Templates come in 1:1 and 9:16 only, so they come out 1:1.";

function pressOf({ id, goal, picks, image }: WorkView): Press | { error: string } {
  if (goal === "change") {
    const how = image ? changeCommand(image) : "exodus image edit <picture>";
    return { error: `This page changes a picture: ${how}. More from it: exodus image page more ${id} --picture 1 --like 4` };
  }
  const press = { door: "make", amount: amountOf(picks), changed: "The picks changed since that price" } as const;
  if (goal === "swipe") return { ...press, ...PLAIN_PRICE, kind: { ...SWIPES, older: OLDER } };
  return {
    // An order of `exodus image`, so `exodus image result` finds it. It is written first, and the price has that in it.
    ...press, kind: { ...IMAGE_ORDERS, older: OLDER }, costs: fullPrice, paid: withWriting,
    note: picks.shape === "4:5" && picks.kinds.some(({ type }) => type === "template") ? NO_4_5 : undefined,
  };
}

export async function makePictures(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const options = readOptions(args, { ...PRESS_OPTIONS, help: HELP, instead: "Picks go on the page first: exodus image page set <id>" });
  return isError(options) ? failed(json, options.error) : pressOn(options, "make", "", pressOf, json, deps);
}

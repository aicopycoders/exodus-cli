// `exodus image page more`: new pictures from a finished one of a page, as "Make more from this one" there makes them. In
// its look and layout (what `exodus image like` makes), or new scenes that work the same way (`exodus image more`).
import { failed, type Answer } from "../lib/image-order-wait.js";
import { LIKES } from "../lib/picture-edits-order.js";
import { readOptions } from "../lib/strict-options.js";
import { isError } from "../lib/text-flag.js";
import { winnerPictures } from "../lib/winner-pictures.js";
import { HELP, NO_ID } from "./image-page-ask.js";
import type { PageDeps } from "./image-page-door.js";
import { moreFrom, type MorePicks, type WorkView } from "./image-page-lines.js";
import { PLAIN_PRICE, PRESS_OPTIONS, pressOn, type Press } from "./image-page-press.js";

/** The most that one press makes, as on the page. */
const MOST = 10;
const OLDER = "This dashboard can't make more from a picture on the page yet. In the chat: exodus image like, or exodus image more.";
const isUpTo = (most: number, said = "") => /^[1-9]\d{0,3}$/.test(said) && Number(said) <= most;

function readMore({ picture, like, ideas }: Record<string, string>): MorePicks | { error: string } {
  if (!isUpTo(9_999, picture)) return { error: "Say which picture, by its number on the page, like --picture 3." };
  const count = like ?? ideas;
  if ((like && ideas) || !isUpTo(MOST, count)) return { error: `Say how many, 1 to ${MOST}: --like 4 for the same look and layout, or --ideas 4 for new scenes that work the same way.` };
  return { kind: like ? "like" : "ideas", picture: Number(picture), count: Number(count) };
}

export async function morePictures(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const options = readOptions(args, { ...PRESS_OPTIONS, takes: [...PRESS_OPTIONS.takes, "picture", "like", "ideas"], help: HELP, alsoCalled: { from: "picture", more: "like" } });
  if (isError(options)) return failed(json, options.error);
  if (!options.words.length) return failed(json, NO_ID);
  const ask = readMore(options.values);
  if (isError(ask)) return failed(json, ask.error);
  const { kind, picture, count } = ask;
  const pressOf = ({ image, orders }: WorkView, on: PageDeps): Press => {
    const title = [image, ...orders.flatMap(({ pictures }) => pictures)].find((one) => one?.no === picture)?.title ?? "";
    return {
      door: "more", ask, amount: { total: count, words: moreFrom({ kind, no: picture, name: title }) }, changed: "That price was for something else", ...PLAIN_PRICE,
      kind: { ...(kind === "like" ? LIKES : winnerPictures("more", on)), older: OLDER },
    };
  };
  return pressOn(options, "more", ` --picture ${picture} --${kind} ${count}`, pressOf, json, deps);
}

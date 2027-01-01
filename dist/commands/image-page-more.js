import { failed } from "../lib/image-order-wait.js";
import { LIKES } from "../lib/picture-edits-order.js";
import { readOptions } from "../lib/strict-options.js";
import { isError } from "../lib/text-flag.js";
import { winnerPictures } from "../lib/winner-pictures.js";
import { HELP, NO_ID } from "./image-page-ask.js";
import { moreFrom } from "./image-page-lines.js";
import { PLAIN_PRICE, PRESS_OPTIONS, pressOn } from "./image-page-press.js";
const MOST = 10;
const OLDER = "This dashboard can't make more from a picture on the page yet. In the chat: exodus image like, or exodus image more.";
const isUpTo = (most, said = "") => /^[1-9]\d{0,3}$/.test(said) && Number(said) <= most;
function readMore({ picture, like, ideas }) {
    if (!isUpTo(9_999, picture))
        return { error: "Say which picture, by its number on the page, like --picture 3." };
    const count = like ?? ideas;
    if ((like && ideas) || !isUpTo(MOST, count))
        return { error: `Say how many, 1 to ${MOST}: --like 4 for the same look and layout, or --ideas 4 for new scenes that work the same way.` };
    return { kind: like ? "like" : "ideas", picture: Number(picture), count: Number(count) };
}
export async function morePictures(args, json, deps) {
    const options = readOptions(args, { ...PRESS_OPTIONS, takes: [...PRESS_OPTIONS.takes, "picture", "like", "ideas"], help: HELP, alsoCalled: { from: "picture", more: "like" } });
    if (isError(options))
        return failed(json, options.error);
    if (!options.words.length)
        return failed(json, NO_ID);
    const ask = readMore(options.values);
    if (isError(ask))
        return failed(json, ask.error);
    const { kind, picture, count } = ask;
    const pressOf = ({ image, orders }, on) => {
        const title = [image, ...orders.flatMap(({ pictures }) => pictures)].find((one) => one?.no === picture)?.title ?? "";
        return {
            door: "more", ask, amount: { total: count, words: moreFrom({ kind, no: picture, name: title }) }, changed: "That price was for something else", ...PLAIN_PRICE,
            kind: { ...(kind === "like" ? LIKES : winnerPictures("more", on)), older: OLDER },
        };
    };
    return pressOn(options, "more", ` --picture ${picture} --${kind} ${count}`, pressOf, json, deps);
}

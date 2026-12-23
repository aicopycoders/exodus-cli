import { outsideLine } from "../lib/outside-text.js";
const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;
const names = (clips) => clips.map((clip) => outsideLine(clip, 40)).join(", ");
export const isFilming = (film) => film?.state === "filming" || film?.state === "cutting";
export function filmMoney({ spent }) {
    const used = `Film: spent ${spent.isMost ? "at most " : ""}${dollars(spent.usedCents)} of at most ${dollars(spent.maxCents)}, apart from steps 1 to 10`;
    return spent.fake ? `${used} · a test, no real money` : used;
}
export function filmLines(film, command) {
    const { state, waits, say, clips, cutIsOld, without } = film;
    const why = say ? [outsideLine(say, 600)] : [];
    const filmed = clips.filter((clip) => clip.state === "filmed").length;
    if (state === "filming")
        return [`${filmed} of ${clips.length} clips are filmed. It goes on without you.`, `Go on with: ${command("film")}`];
    if (state === "cutting")
        return ["The film is being cut now. It goes on without you.", `Go on with: ${command("film")}`];
    if (state === "first-clip")
        return ["Clip 1 is filmed. The rest is not.", `Look at it: ${command("show film")}`, `The price of the rest: ${command("film")}`];
    if (state === "stopped")
        return why;
    if (waits?.for === "clip")
        return [...why, `The price of ${waits.clips.length > 1 ? "those clips" : "that clip"}: ${command("film")}`];
    if (waits?.for === "bill")
        return [...why, `Look it up and go on: ${command("film")}`];
    if (waits?.for === "cut")
        return [...why, `The price of a new cut: ${command("edit")}`];
    const left = without.map((clip) => `The price of clip ${names([clip])}: ${command("film", [["clip", clip]])}`);
    return cutIsOld
        ? ["You changed the settings of the cut after this film was cut.", `The price of a new cut: ${command("edit")}`, ...left]
        : [`The film is done${without.length > 0 ? `, without ${without.length > 1 ? "clips" : "clip"} ${names(without)}` : ""}.`, ...left, `Captions, speed, music, pauses or the ending: ${command("edit")}`];
}
const WHAT = {
    "first-clip": ({ clips, of }) => `Filming clip ${names(clips)} alone, the first of ${of}, costs`,
    all: ({ of }) => (of === 1 ? "Filming the one clip of this film and cutting it costs" : `Filming all ${of} clips and cutting the film costs`),
    rest: ({ clips }) => `Filming the rest (${names(clips)}) and cutting the film costs`,
    again: ({ clips }) => `Filming ${clips.length > 1 ? "clips" : "clip"} ${names(clips)} again and cutting the film again costs`,
    cut: () => "Cutting the film again costs",
};
export function filmPrice(quote, buys, command) {
    const price = `${WHAT[buys.what](buys)} at most ${dollars(quote.maxCents)}. You pay only what your providers bill.`;
    return [
        quote.fake ? `${price} This is a test: nothing is spent.` : price,
        ...(buys.what === "first-clip" ? [`Look at it before you pay for the rest. The price of all clips with one yes: ${command("film --all")}`] : []),
        ...(buys.what === "rest" ? ["Your yes also says that clip 1 is good."] : []),
    ];
}

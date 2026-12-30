import { apiGetDashboard, apiRequestProblem } from "../lib/client.js";
import { dollars, olderDashboard, refusal } from "../lib/image-order-wait.js";
import { beforeNatives, IMAGE_CHOICES } from "../lib/native-templates.js";
import { outsideLine, toCopy } from "../lib/outside-text.js";
import { isRecord } from "../lib/post-and-wait.js";
const ONE = {
    styles: { word: "style", flag: "--style" }, people: { word: "person", flag: "--person" }, models: { word: "model", flag: "--model" },
    natives: { word: "native template", flag: "--type native --format" }, memes: { word: "meme", flag: "--type meme --format" }, "visual-formats": { word: "visual format", flag: "--type visual-format --format" },
};
export const imageOptionsHelp = `
exodus image styles find "<words>" [--json]     Find a style by its name or look
exodus image people [find "<words>"] [--json]   Find who can be in the pictures
exodus image models [--json]                    Picture models, with the price of one picture
exodus image natives [find "<words>"] [--json]  Native templates: one scene each that works in top ads, by group
exodus image memes [find "<words>"] [--json]    Memes: a classic keeps its own picture, an AI meme takes a style, a person and a shape
exodus image visual-formats [find "<words>"] [--json]   Everyday things to read: chats, receipts, tables, starter packs

Anyone who isn't on the people list can be described: --person "a grandma in her 70s in a cardigan".
Use what you find with --style, --person, --model or --format on an order. Looking is free.
`.trim();
const nameToType = (kind, name) => ["natives", "memes", "visual-formats"].includes(kind) ? outsideLine(name).replace(/,/g, "") : outsideLine(name);
function modelLine({ id, name, centsPerImage, centsPerInput, freeInputs, usualFor }) {
    const along = centsPerInput ? ` and ${centsPerInput} cents for each picture sent along${freeInputs ? ` after the first${freeInputs > 1 ? ` ${freeInputs}` : ""}` : ""}` : "";
    return `${outsideLine(name)}: ${centsPerImage === undefined ? "" : `about ${dollars(centsPerImage)} a picture${along}, `}--model ${outsideLine(id)}` +
        (usualFor?.length ? `  (the usual one for ${outsideLine(usualFor.join(", "))})` : "");
}
const DRAWING_ALONE = "That is for drawing one picture. Some models charge extra for each product photo or other picture sent along: --price on an order counts those too.";
export async function imageOptions(kind, args) {
    const json = args.includes("--json");
    const fail = (error) => {
        process.exitCode = 1;
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
    };
    const typed = args.filter((arg) => arg !== "--json");
    const words = (typed[0] === "find" ? typed.slice(1) : typed).join(" ").trim();
    if (typed.some((arg) => arg.startsWith("--")) || (kind === "styles" && !words))
        return fail(`Use it like this:\n${imageOptionsHelp}`);
    const problem = apiRequestProblem();
    if (problem)
        return fail(problem);
    const res = await apiGetDashboard(`${IMAGE_CHOICES}?${new URLSearchParams({ kind, ...(words ? { q: words } : {}) })}`, { timeoutMs: 60_000 });
    if (!res.status)
        return fail("The dashboard didn't answer. Try again in a minute.");
    if (olderDashboard(res))
        return fail(`This dashboard doesn't have this list yet. Pick the ${ONE[kind].word} on the dashboard.`);
    if (kind === "natives" && beforeNatives(res))
        return fail("This dashboard doesn't have native templates yet. Try again after its next update.");
    if (!res.ok || !isRecord(res.data) || !Array.isArray(res.data.matches))
        return fail(refusal(res));
    const matches = res.data.matches, total = Number(res.data.total);
    if (json)
        return console.log(JSON.stringify({ ok: true, kind, total, matches }));
    const next = kind === "people" ? 'Describe one in your own words instead: --person "a grandma in her 70s in a cardigan"' : "Try one plain word.";
    if (!matches.length)
        return console.log(words ? `No ${ONE[kind].word} matches "${words}". ${next}` : "Nothing here yet.");
    const shown = (name) => kind === "natives" ? nameToType(kind, name) : outsideLine(name);
    for (const match of matches)
        console.log(kind === "models" ? modelLine(match) : `${shown(match.name)}  (${outsideLine(match.family)})`);
    if (matches.length < total)
        console.log(`Showing ${matches.length} of ${total}. Add a word to narrow it.`);
    if (kind === "models")
        console.log(DRAWING_ALONE);
    console.log(kind === "models" ? "Without --model Exodus uses its usual one." : `Use one with: ${ONE[kind].flag} ${toCopy(nameToType(kind, matches[0].name), "name")}`);
}

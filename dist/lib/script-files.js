import fs from "node:fs";
import path from "node:path";
import { wordsOf } from "./image-order-args.js";
import { isLocalPath } from "./read-bytes.js";
import { spokenWords } from "./script-words.js";
import { isError } from "./text-flag.js";
const KEPT_IN = ["", "scripts", "inputs"];
const IS_SCRIPT = /^(?!\.|(?:readme|claude|agents|gemini|pipelines|skill|license|changelog)\.).+\.(?:txt|md)$/i;
export function filesIn(cwd, dir, counts) {
    try {
        return fs.readdirSync(path.resolve(cwd, dir), { withFileTypes: true }).filter((entry) => entry.isFile() && counts.test(entry.name))
            .map(({ name }) => name).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((name) => path.join(dir, name).split(path.sep).join("/"));
    }
    catch {
        return [];
    }
}
const scriptsIn = (cwd, dir) => filesIn(cwd, dir, IS_SCRIPT);
export function namesOf(files) {
    const base = files.map((file) => path.basename(file));
    return files.map((file, at) => base.indexOf(base[at]) === base.lastIndexOf(base[at]) ? base[at] : path.normalize(file).split(path.sep).slice(-2).join("/"));
}
export const folderName = (typed) => path.normalize(typed).replace(/[\\/]$/, "");
const adOf = (file) => /take[-_ ]?\d/i.test(file) ? /^(?:\d+-)?(.*?\bad[-_ ]?\d+)(?!\d)/i.exec(path.basename(file).replace(/_/g, "-"))?.[1] : undefined;
const hasTakes = (files) => {
    const ads = files.flatMap((file) => adOf(file) ?? []);
    return new Set(ads).size < ads.length;
};
export const namesFolder = (cwd, typed) => typed !== "" && typed !== "-" && isLocalPath(typed) && !!fs.statSync(path.resolve(cwd, typed), { throwIfNoEntry: false })?.isDirectory();
export const scriptPath = (cwd, typed) => namesFolder(cwd, typed) ? typed : typed.replace(/^@/, "");
export function findScripts(typed, read, cwd) {
    const files = [];
    for (const one of typed.map((name) => scriptPath(cwd, name))) {
        if (!namesFolder(cwd, one)) {
            files.push(one);
            continue;
        }
        const inside = scriptsIn(cwd, one), folder = folderName(one);
        if (!inside.length)
            return { error: `There's no script in ${folder}: no .txt or .md file.` };
        if (hasTakes(inside))
            return { choose: { why: `${folder} holds several takes of the same ad.`, files: inside } };
        files.push(...inside);
    }
    const places = files.map((file) => file === "-" ? file : path.resolve(cwd, file)), twice = places.find((place, at) => places.indexOf(place) !== at);
    if (twice)
        return { error: `${twice === "-" ? "--script -" : path.basename(twice)} is there twice. Keep one.` };
    const titles = namesOf(files.map((file) => file === "-" ? "the script" : file));
    const scripts = [];
    for (const [at, file] of files.entries()) {
        const said = wordsOf("script", file === "-" ? file : `@${file}`, read);
        if (isError(said))
            return said;
        const copy = said.copy.trim(), title = titles[at];
        if (copy.length < 3)
            return { error: `${title} is empty or too short to make pictures from.` };
        scripts.push({ ...said, copy, title });
    }
    return { scripts };
}
function beginning(file, { readText }) {
    try {
        const words = spokenWords(readText(file)).words.split(/\s+/);
        return words.length > 10 ? `${words.slice(0, 10).join(" ").replace(/[.,;:…]+$/, "")}…` : words.join(" ");
    }
    catch {
        return "";
    }
}
export function whichScript(read, cwd, { why, files } = { files: KEPT_IN.flatMap((dir) => scriptsIn(cwd, dir)) }) {
    if (!files.length)
        return null;
    const json = files.map((file, at) => ({ number: at + 1, file, begins: beginning(file, read) }));
    return { json, lines: [
            why ? `${why} Which one are the pictures for? Nothing was made yet.` : "Which script are the pictures for? Nothing was made yet.",
            ...json.map(({ number, file, begins }) => `  ${number}. ${file}${begins ? `: "${begins}"` : ""}`), 'Add --script "<file>" for each one you want.',
        ] };
}

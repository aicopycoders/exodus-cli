// Which scripts an order is for. A file is one; a folder is every script in it, each with pictures of its own. When the
// folder holds takes of the same ad, or nobody named a script, the member is asked which.
import fs from "node:fs";
import path from "node:path";
import { wordsOf, type ReadWords, type ScriptWords } from "./image-order-args.js";
import { isLocalPath } from "./read-bytes.js";
import { spokenWords } from "./script-words.js";
import { isError } from "./text-flag.js";

export interface Script extends ScriptWords {
  /** What the member knows it by: its file. */
  title: string;
}
export interface Choice { why?: string; files: string[] }
export type FoundScripts = { scripts: Script[] } | { choose: Choice } | { error: string };

/** Folders of a workspace where scripts are kept. */
const KEPT_IN = ["", "scripts", "inputs"];
const IS_SCRIPT = /^(?!\.|(?:readme|claude|agents|gemini|pipelines|skill|license|changelog)\.).+\.(?:txt|md)$/i;

/** The files of a folder that count, in the order of their names. */
export function filesIn(cwd: string, dir: string, counts: RegExp): string[] {
  try {
    return fs.readdirSync(path.resolve(cwd, dir), { withFileTypes: true }).filter((entry) => entry.isFile() && counts.test(entry.name))
      .map(({ name }) => name).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((name) => path.join(dir, name).split(path.sep).join("/"));
  } catch {
    return [];
  }
}
const scriptsIn = (cwd: string, dir: string) => filesIn(cwd, dir, IS_SCRIPT);

/** What the member knows a file by: its name, and its folder too when another one has the same name. */
export function namesOf(files: readonly string[]): string[] {
  const base = files.map((file) => path.basename(file));
  return files.map((file, at) => base.indexOf(base[at]) === base.lastIndexOf(base[at]) ? base[at] : path.normalize(file).split(path.sep).slice(-2).join("/"));
}
export const folderName = (typed: string) => path.normalize(typed).replace(/[\\/]$/, "");

/** "01-ad-3-mario-take-2.md" is ad 3: the number in front only counts the files. */
const adOf = (file: string) => /take[-_ ]?\d/i.test(file) ? /^(?:\d+-)?(.*?\bad[-_ ]?\d+)(?!\d)/i.exec(path.basename(file).replace(/_/g, "-"))?.[1] : undefined;
const hasTakes = (files: readonly string[]) => {
  const ads = files.flatMap((file) => adOf(file) ?? []);
  return new Set(ads).size < ads.length;
};

export const namesFolder = (cwd: string, typed: string) => typed !== "" && typed !== "-" && isLocalPath(typed) && !!fs.statSync(path.resolve(cwd, typed), { throwIfNoEntry: false })?.isDirectory();

/** What --script names: a folder as it is typed, else what stands behind one @, if there is one. */
export const scriptPath = (cwd: string, typed: string) => namesFolder(cwd, typed) ? typed : typed.replace(/^@/, "");

export function findScripts(typed: readonly string[], read: ReadWords, cwd: string): FoundScripts {
  const files: string[] = [];
  for (const one of typed.map((name) => scriptPath(cwd, name))) {
    if (!namesFolder(cwd, one)) {
      files.push(one);
      continue;
    }
    const inside = scriptsIn(cwd, one), folder = folderName(one);
    if (!inside.length) return { error: `There's no script in ${folder}: no .txt or .md file.` };
    if (hasTakes(inside)) return { choose: { why: `${folder} holds several takes of the same ad.`, files: inside } };
    files.push(...inside);
  }
  const places = files.map((file) => file === "-" ? file : path.resolve(cwd, file)), twice = places.find((place, at) => places.indexOf(place) !== at);
  if (twice) return { error: `${twice === "-" ? "--script -" : path.basename(twice)} is there twice. Keep one.` };

  const titles = namesOf(files.map((file) => file === "-" ? "the script" : file));
  const scripts: Script[] = [];
  for (const [at, file] of files.entries()) {
    // It takes one @ off itself, and here that has been done.
    const said = wordsOf("script", file === "-" ? file : `@${file}`, read);
    if (isError(said)) return said;
    const copy = said.copy.trim(), title = titles[at];
    if (copy.length < 3) return { error: `${title} is empty or too short to make pictures from.` };
    scripts.push({ ...said, copy, title });
  }
  return { scripts };
}

/** How a script begins, to tell it by. */
function beginning(file: string, { readText }: ReadWords): string {
  try {
    const words = spokenWords(readText(file)).words.split(/\s+/);
    return words.length > 10 ? `${words.slice(0, 10).join(" ").replace(/[.,;:…]+$/, "")}…` : words.join(" ");
  } catch {
    return "";
  }
}

export interface ScriptList { lines: string[]; json: { number: number; file: string; begins: string }[] }
/** The scripts to choose from, with numbers. Null when there are none. */
export function whichScript(read: ReadWords, cwd: string, { why, files }: Choice = { files: KEPT_IN.flatMap((dir) => scriptsIn(cwd, dir)) }): ScriptList | null {
  if (!files.length) return null;
  const json = files.map((file, at) => ({ number: at + 1, file, begins: beginning(file, read) }));
  return { json, lines: [
    why ? `${why} Which one are the pictures for? Nothing was made yet.` : "Which script are the pictures for? Nothing was made yet.",
    ...json.map(({ number, file, begins }) => `  ${number}. ${file}${begins ? `: "${begins}"` : ""}`), 'Add --script "<file>" for each one you want.',
  ] };
}

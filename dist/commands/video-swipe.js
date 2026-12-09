import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { formatApiError } from "../lib/format.js";
import { missingRouteLine } from "../lib/route-support.js";
import { customerAnswer, customerRunPage, customerStageIsWorking, listedWords, onOwnDashboard } from "./video-customer.js";
import { asVideoRun, describeFetchFailure, RUN_PATH, startedThenWait, waitFlow } from "./video.js";
import { planSheetSamples, swipeSheetSamplesFlow } from "./video-swipe-samples.js";
import { planSheetCast, swipeSheetCastFlow } from "./video-swipe-cast.js";
export const SWIPE_BREAKDOWNS_PATH = "/api/v2/video/breakdowns";
export const SWIPE_UPLOAD_URL_PATH = "/api/v2/video/breakdowns/upload-url";
export const SWIPE_TEMPLATE_PATH = "/api/v2/video/swipe-template";
export const SWIPE_PRODUCTS_PATH = "/api/v2/video/swipe-products";
export const SWIPES_PATH = "/api/v2/video/swipes";
export const SWIPE_PICKS_PATH = "/api/v2/video/swipe-picks";
export const SWIPE_RUNS_PATH = "/api/v2/video/swipe-runs";
export const SWIPE_SHEET_PATH = "/api/v2/video/swipe-sheet";
export const SWIPE_SHEET_PRICE_PATH = "/api/v2/video/swipe-sheet-price";
export const SWIPE_SHEET_OPTIONS_PATH = "/api/v2/video/swipe-sheet/options";
export const SHEET_SOURCES_QUERY = "sources=recommended";
export const SWIPE_WRITE_PEOPLE_PATH = "/api/v2/video/swipe-write-people";
export const SWIPE_SHEET_LYRIC_PATH = "/api/v2/video/swipe-sheet/lyric";
export const SWIPES_OWN_PATH = "/api/v2/video/swipes/own";
export const SWIPE_LIBRARY_PATH = "/api/v2/swipe-library";
export const SWIPE_MODES = [
    { flag: "whole-ad", mode: "whole", label: "Whole ad", helper: "Every part of their ad, rewritten for your brand." },
    { flag: "hook-only", mode: "hook", label: "Hook only", helper: "Their opening hook. The rest is new, written for your product." },
    { flag: "their-format", mode: "their-format", label: "Their format, my script", helper: "Your own words, made the way their ad is made." },
    { flag: "new-look", mode: "new-look", label: "Their script, a new look", helper: "Their ad rewritten for your brand, in a look you pick." },
];
export const SWIPE_CLOSENESS = [
    { step: 1, flag: "mirror", name: "Mirror", line: "Same lines in the same order. Only your brand, product and claims change." },
    { step: 2, flag: "close", name: "Close", line: "Same parts in the same order, with the same kind of line in each, in new words." },
    { step: 3, flag: "same-beats", name: "Same beats", line: "Same job for each part, in the same order. New words and new examples." },
    {
        step: 4,
        flag: "same-arc",
        name: "Same arc",
        line: "Same kind of hook and the same story arc. Parts can join, split or move to suit your product.",
    },
    { step: 5, flag: "pattern-only", name: "Pattern only", line: "Same format and structure, with a new story." },
];
export const DEFAULT_CLOSENESS = 2;
const modeOf = (mode) => SWIPE_MODES.find((m) => m.mode === mode);
const closenessOf = (step) => SWIPE_CLOSENESS.find((c) => c.step === step);
export const NO_PRICE = "The CLI prints no price for this step.";
const MEMBER_LLM_KEY = "The member's own Anthropic or OpenRouter key.";
export const PAID = {
    breakdown: {
        buys: "A breakdown of the ad: its video read shot by shot, every word written down, and a picture of each shot.",
        paidBy: "The member's own OpenRouter and ElevenLabs keys.",
    },
    template: {
        buys: "One model call that matches the ad to the closest kind of ad and look we make.",
        paidBy: MEMBER_LLM_KEY,
    },
    write: {
        buys: "The brand's version of the ad's script, written and checked. Several model calls; a refusal is paid for too.",
        paidBy: MEMBER_LLM_KEY,
    },
    start: {
        buys: "A video run up to its storyboard: the storyboard and its pictures. The voices and clips are bought only when the storyboard is approved.",
        paidBy: "The member's own keys, as for any video run.",
    },
    "start-one-shot": {
        buys: "The whole video with no stop: the storyboard, its pictures, the voices and the clips. It stops only when a check finds a problem.",
        paidBy: "The member's own keys, as for any video run.",
    },
};
export function needsYesResult(step, json, choice = []) {
    const { buys, paidBy } = PAID[step];
    if (json)
        return { code: 0, lines: [JSON.stringify({ ok: false, needsYes: true, buys, paidBy, price: null })] };
    return {
        code: 0,
        lines: [
            "This step costs money, so nothing was sent.",
            ...choice,
            `It buys: ${buys}`,
            `Who pays: ${paidBy}`,
            NO_PRICE,
            "Ask the member. On their yes, run the same command with --yes.",
        ],
    };
}
function filmWindowsOf(text) {
    const windows = [];
    for (const part of text.split(",").map((p) => p.trim())) {
        const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(part);
        if (!m)
            return null;
        const w = { startSec: Number(m[1]), endSec: Number(m[2]) };
        const prev = windows[windows.length - 1];
        if (w.endSec <= w.startSec || (prev && w.startSec < prev.endSec))
            return null;
        windows.push(w);
    }
    return windows.length >= 1 && windows.length <= 3 ? windows : null;
}
const VERBS = ["status", "template", "products", "write", "show", "list", "start", "run", "find", "sheet", "new", "picks"];
export function parseSwipeMode(value) {
    return SWIPE_MODES.find((m) => m.flag === value.trim().toLowerCase())?.mode ?? null;
}
export function parseCloseness(value) {
    const word = value.trim().toLowerCase();
    return SWIPE_CLOSENESS.find((c) => String(c.step) === word || c.flag === word)?.step ?? null;
}
const SHEET_FLAGS = [
    ["one-shot", 'set "oneShot" in the sheet.'],
    ["music", 'set "music" in the sheet\'s "finish".'],
    ["mode", 'set "mode" in the sheet.'],
    ["closeness", 'set "closeness" in the sheet.'],
    ["product", 'set "product" in the sheet.'],
    ["look", 'set "look" in the sheet.'],
    ["script", 'set "script" in the sheet, or a persona\'s "script".'],
    ["style", 'set "style" in the sheet.'],
    ["title", 'set "title" in the sheet.'],
    ["kind", 'set "kind" in the sheet.'],
    ["file", 'list the ad in the sheet\'s "sources".'],
    ["url", 'list the ad in the sheet\'s "sources".'],
    ["ad", 'list the ad in the sheet\'s "sources".'],
    ["full", "--full is for exodus video swipe status."],
    ["again", "a sheet never starts a swipe twice. For a second video of one swipe, use exodus video swipe start <swipeId> --again."],
];
const OFF_WORDS = new Set(["false", "no", "off", "0"]);
const ON_WORDS = new Set(["true", "yes", "on", "1"]);
const SWITCHES = ["json", "yes", "wait", "full", "music", "one-shot", "retry-refused", "status", "again"];
export function planSwipeCommand(rest, occurrences) {
    const last = (name) => occurrences.filter((o) => o.flag === name || o.flag === `no-${name}`).at(-1);
    const switchState = (name) => {
        const typed = last(name);
        if (typed?.flag !== name)
            return false;
        const given = typed.value;
        if (given === undefined || given.startsWith("--"))
            return true;
        const word = given.trim().toLowerCase();
        if (OFF_WORDS.has(word))
            return false;
        if (ON_WORDS.has(word) || given === "swipe" || rest.includes(given))
            return true;
        return `video swipe --${name} takes true or false, or no value at all (got "${given}").`;
    };
    const switches = new Map(SWITCHES.map((name) => [name, switchState(name)]));
    const refusedSwitch = [...switches.values()].find((state) => typeof state === "string");
    if (refusedSwitch)
        return { kind: "usage", line: refusedSwitch };
    const on = (name) => switches.get(name) === true;
    const value = (name) => {
        const typed = last(name);
        if (!typed || typed.flag !== name)
            return undefined;
        return typed.value !== undefined && !typed.value.startsWith("--") && typed.value.trim() ? typed.value : null;
    };
    const opts = { json: on("json"), yes: on("yes"), wait: on("wait") };
    const usage = (line) => ({ kind: "usage", line });
    const [verb, id] = rest;
    if (last("kind") !== undefined) {
        const named = rest.find((word) => VERBS.includes(word));
        if (named !== "write" && named !== "new")
            return usage(kindElsewhere(named));
    }
    const verbNamed = rest.find((word) => VERBS.includes(word));
    const sheetSet = verbNamed === "sheet" && rest.slice(rest.indexOf("sheet") + 1).find((word) => !ON_WORDS.has(word.toLowerCase()) && !OFF_WORDS.has(word.toLowerCase())) === "set";
    const peopleFlag = last("people-max-usd") !== undefined && !sheetSet ? "people-max-usd" : last("people")?.flag === "no-people" ? "no-people" : null;
    const pickFlag = PICK_FLAGS.find((flag) => last(flag) !== undefined);
    if (pickFlag && verbNamed !== "write") {
        const who = verbNamed === undefined ? "video swipe --file, --url and --ad" : `video swipe ${verbNamed}`;
        return usage(`${who} takes no --${pickFlag}: it is a flag of exodus video swipe write.`);
    }
    if (peopleFlag !== null) {
        const named = verbNamed;
        if (named !== "write") {
            const who = named === undefined ? "video swipe --file, --url and --ad" : `video swipe ${named}`;
            return usage(peopleFlag === "people-max-usd"
                ? `${who} takes no --people-max-usd: it carries the people's most on exodus video swipe write --yes.`
                : `${who} takes no --no-people: it is a flag of exodus video swipe write.`);
        }
    }
    if (verb === undefined) {
        const given = ["file", "url", "ad"].filter((name) => value(name) !== undefined);
        if (given.length !== 1) {
            return usage("video swipe needs one ad: --file <ad.mp4>, --url <link> or --ad <swipeAdId>.");
        }
        const name = given[0];
        const text = value(name);
        if (!text)
            return usage(`video swipe --${name} needs ${name === "file" ? "a video file" : name === "url" ? "a link" : "an ad id"}.`);
        const source = name === "file" ? { kind: "file", file: text } : name === "url" ? { kind: "url", url: text.trim() } : { kind: "ad", swipeAdId: text.trim() };
        return { kind: "breakdown", source, opts };
    }
    if (!VERBS.includes(verb)) {
        return usage(`video swipe ${verb} is not a swipe command. Use one of: ${VERBS.join(", ")}, or --file, --url or --ad to start.`);
    }
    if (verb === "products")
        return { kind: "products", opts };
    if (verb === "list")
        return { kind: "list", opts };
    if (verb === "picks") {
        const section = id === undefined ? null : PICKS_SECTIONS.find((name) => name === id.toLowerCase());
        if (section === undefined)
            return usage(`video swipe picks lists ${PICKS_SECTIONS.slice(0, -1).join(", ")} or authority, or all of them (got "${id}").`);
        return { kind: "picks", section, opts };
    }
    if (verb === "find") {
        const typedFlag = (names) => occurrences.find((o) => names.some((name) => o.flag === name || o.flag === `no-${name}`))?.flag;
        const paid = typedFlag(FIND_PAID_FLAGS);
        if (paid) {
            return usage(`video swipe find only lists the swipe library and buys nothing, so it takes no --${paid}. Read a picked ad with exodus video swipe --ad <id>.`);
        }
        const other = typedFlag(FIND_OTHER_FLAGS);
        if (other)
            return usage(`video swipe find takes no --${other}: it only lists the swipe library. Its flags are --brand, --limit and --json.`);
        const switchWord = (word) => ON_WORDS.has(word.toLowerCase()) || OFF_WORDS.has(word.toLowerCase());
        const extra = rest
            .slice(1)
            .find((word) => !(switchWord(word) && occurrences.some((o) => SWITCHES.includes(o.flag) && o.value === word)));
        if (extra !== undefined)
            return usage(`video swipe find takes no id (got "${extra}"). Name a competitor with --brand "<name>".`);
        const brand = value("brand");
        if (brand === null)
            return usage("video swipe find --brand needs a competitor's name.");
        const limitWord = value("limit");
        if (limitWord === null)
            return usage(`video swipe find --limit needs a number from 1 to ${FIND_MAX}.`);
        const limit = limitWord === undefined ? FIND_DEFAULT_LIMIT : /^\d+$/.test(limitWord.trim()) ? Number(limitWord.trim()) : NaN;
        if (!(limit >= 1 && limit <= FIND_MAX)) {
            return usage(`video swipe find --limit must be a whole number from 1 to ${FIND_MAX}, not "${limitWord}".`);
        }
        return { kind: "find", ask: { brand: brand?.trim() ?? null, limit }, opts };
    }
    if (verb === "run") {
        const typed = SHEET_FLAGS.find(([flag]) => last(flag) !== undefined);
        if (typed) {
            const [flag, field] = typed;
            return usage(`video swipe run takes its choices from the sheet, not from --${flag}: ${field}`);
        }
        const sheet = value("sheet");
        if (!sheet)
            return usage("video swipe run needs --sheet <file>, the swipe's sheet.");
        const persona = value("persona");
        if (persona === null)
            return usage("video swipe run --persona needs a persona's name from the sheet.");
        if (on("status") && (opts.yes || opts.wait || on("retry-refused"))) {
            return usage("video swipe run --status only reads; leave off --yes, --wait and --retry-refused.");
        }
        return { kind: "run", sheetFile: sheet.trim(), retryRefused: on("retry-refused"), status: on("status"), persona: persona?.trim() ?? null, opts };
    }
    if (verb === "sheet")
        return planSheet(rest.slice(1), occurrences, opts);
    if (verb === "new")
        return planOwn(rest, value, opts, occurrences);
    if (!id) {
        const named = verb === "show" || verb === "start" ? "swipeId" : "breakdownId";
        return usage(`video swipe ${verb} needs a ${named === "swipeId" ? "swipe" : "breakdown"} id: exodus video swipe ${verb} <${named}>`);
    }
    if (verb === "status")
        return { kind: "status", breakdownId: id, full: on("full"), opts };
    if (verb === "template")
        return { kind: "template", breakdownId: id, opts };
    if (verb === "show")
        return { kind: "show", swipeId: id, opts };
    if (verb === "start") {
        const start = startChoicesOf({ style: value("style"), title: value("title"), music: on("music"), oneShot: on("one-shot") }, CLI_WORDS.start);
        if ("problem" in start)
            return usage(start.problem);
        const most = value("max-usd");
        if (most === null)
            return usage("video swipe start --max-usd needs the most the price showed, such as 4.89.");
        if (most !== undefined && !/^\d+(\.\d{1,2})?$/.test(most.trim())) {
            return usage(`video swipe start --max-usd takes a dollar amount, such as 4.89 (got "${most}").`);
        }
        const priced = most === undefined ? start.ask : { ...start.ask, maxUsd: Number(most.trim()) };
        const first = value("film-first-sec");
        if (first === null || (first !== undefined && !(/^\d+(\.\d+)?$/.test(first.trim()) && Number(first.trim()) > 0))) {
            return usage("video swipe start --film-first-sec takes a number of seconds above 0, such as 15.");
        }
        const firsted = first === undefined ? priced : { ...priced, filmFirstSec: Number(first.trim()) };
        const stretches = value("film-windows");
        if (stretches === undefined)
            return { kind: "start", swipeId: id, ask: firsted, again: on("again"), opts };
        if (first !== undefined)
            return usage("video swipe start takes --film-windows or --film-first-sec, not both.");
        const windows = stretches === null ? null : filmWindowsOf(stretches);
        if (!windows)
            return usage("video swipe start --film-windows takes up to 3 stretches of their ad's seconds in order, such as 0-14,23-33.");
        return { kind: "start", swipeId: id, ask: { ...firsted, filmWindows: windows }, again: on("again"), opts };
    }
    const product = value("product");
    if (!product)
        return usage("video swipe write needs --product <id>. exodus video swipe products lists them.");
    const write = writeChoicesOf({ mode: value("mode"), closeness: value("closeness"), look: value("look"), script: value("script") }, CLI_WORDS.write);
    if ("problem" in write)
        return usage(write.problem);
    const kind = value("kind");
    if (kind === null || (kind !== undefined && !kind.trim()))
        return usage(`video swipe write --kind needs the key of a kind of ad. ${KIND_CHECKED}`);
    const peopleMost = value("people-max-usd");
    if (peopleMost === null)
        return usage("video swipe write --people-max-usd needs the people's most the write showed, such as 1.52.");
    if (peopleMost !== undefined && !/^\d+(\.\d{1,2})?$/.test(peopleMost.trim())) {
        return usage(`video swipe write --people-max-usd takes a dollar amount, such as 1.52 (got "${peopleMost}").`);
    }
    const noPeople = last("people")?.flag === "no-people";
    if (peopleMost !== undefined && noPeople)
        return usage("video swipe write takes --people-max-usd or --no-people, not both.");
    if (peopleMost !== undefined && !opts.yes)
        return usage("video swipe write --people-max-usd goes with --yes, after the price.");
    const people = { ...(peopleMost !== undefined ? { peopleMaxUsd: Number(peopleMost.trim()) } : {}), ...(noPeople ? { noPeople: true } : {}) };
    const picks = writePicksOf(value);
    if ("problem" in picks)
        return usage(picks.problem);
    return {
        kind: "write",
        breakdownId: id,
        ask: { productId: product.trim(), ...write.ask, ...(kind !== undefined ? { kind: kind.trim() } : {}), ...people, ...(picks.picks ? { picks: picks.picks } : {}) },
        opts,
    };
}
const PICK_FLAGS = ["actor", "actor-look", "pick-style", "authority", "authority-as", "authority-level"];
export const AUTHORITY_LEVEL_WORDS = { says: "says", uniform: "wears", place: "isIn" };
export const AUTHORITY_LEVEL_SAID = {
    says: { name: "Says it", makes: "their line" },
    wears: { name: "+ The uniform", makes: "their line and uniform" },
    isIn: { name: "+ The place", makes: "their line, uniform and place" },
};
export const TYPED_MIN = 2;
export const TYPED_MAX = 40;
export const TYPED_REFUSED = "Who they should be takes 2 to 40 characters on one line, like “a nurse” or “a firefighter”.";
export function typedWordsOf(raw) {
    const typed = raw.trim();
    const length = [...typed].length;
    const fits = length >= TYPED_MIN && length <= TYPED_MAX && /^\p{L}/u.test(typed) && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(typed);
    return fits ? typed : null;
}
const PICKS_SECTIONS = ["actors", "looks", "styles", "authority"];
function writePicksOf(value) {
    const [actor, look, style, authority, authorityAs, authorityLevel] = PICK_FLAGS.map(value);
    const who = "video swipe write";
    if (actor === null)
        return { problem: `${who} --actor needs an actor type's id. exodus video swipe picks actors lists them.` };
    if (look === null)
        return { problem: `${who} --actor-look needs a look's id. exodus video swipe picks looks lists them.` };
    if (style === null)
        return { problem: `${who} --pick-style needs a sub-style's id. exodus video swipe picks styles lists them.` };
    if (authority === null)
        return { problem: `${who} --authority needs an authority's id. exodus video swipe picks authority lists them.` };
    if (actor !== undefined && look === undefined)
        return { problem: `${who} --actor needs --actor-look <lookId>, the look the actor is drawn in.` };
    if (look !== undefined && actor === undefined)
        return { problem: `${who} --actor-look goes with --actor <typeId>.` };
    const typed = typedAuthorityOf(authorityAs, authorityLevel);
    if ("problem" in typed)
        return typed;
    if (authority !== undefined && typed.authority)
        return { problem: `${who} takes --authority or --authority-as, not both.` };
    const picks = {
        ...(actor !== undefined && look !== undefined ? { actor: { typeId: actor.trim(), lookId: look.trim() } } : {}),
        ...(style !== undefined ? { style: { substyleId: style.trim() } } : {}),
        ...(authority !== undefined ? { authority: { id: authority.trim() } } : {}),
        ...(typed.authority ? { authority: typed.authority } : {}),
    };
    return { picks: Object.keys(picks).length > 0 ? picks : null };
}
function typedAuthorityOf(words, level) {
    const who = "video swipe write";
    if (words === null)
        return { problem: `${who} --authority-as needs who they should be, such as "a nurse".` };
    if (level !== undefined && words === undefined)
        return { problem: `${who} --authority-level goes with --authority-as "<who they should be>".` };
    if (words === undefined)
        return { authority: null };
    if (level === null)
        return { problem: `${who} --authority-level takes says, uniform or place (got nothing).` };
    const word = (level ?? "says").trim();
    const levelId = Object.hasOwn(AUTHORITY_LEVEL_WORDS, word) ? AUTHORITY_LEVEL_WORDS[word] : null;
    if (levelId === null)
        return { problem: `${who} --authority-level takes says, uniform or place (got "${word}").` };
    const typed = typedWordsOf(words);
    if (typed === null)
        return { problem: TYPED_REFUSED };
    return { authority: { typed, level: levelId } };
}
export const SHEET_ROW_ID = /^[A-Za-z][A-Za-z0-9-]{0,63}$/;
const SHEET_SET_LINE = 'exodus video swipe sheet set <swipeId> <row>=<value> [<row>=<value> ...]';
const SHEET_PRICE_LINE = "exodus video swipe sheet price <swipeId>";
const SHEET_PEOPLE_LINE = "exodus video swipe sheet people <swipeId> [--count <n>] [--yes --max-usd <n>] [--wait] [--json]";
export const SHEET_PEOPLE_MOST = 8;
function planSheet(words, occurrences, opts) {
    const usage = (line) => ({ kind: "usage", line });
    const typedFlag = (names) => occurrences.find((o) => names.some((name) => o.flag === name || o.flag === `no-${name}`))?.flag;
    const switchWords = new Set(occurrences.filter((o) => ["json", "yes", "wait"].includes(o.flag) && o.value !== undefined).map((o) => o.value));
    const given = words.filter((word) => !(switchWords.has(word) && (ON_WORDS.has(word.toLowerCase()) || OFF_WORDS.has(word.toLowerCase()))));
    if (given[0] === "samples")
        return planSheetSamples(given, occurrences, opts);
    if (given[0] === "cast")
        return planSheetCast(given, occurrences, opts);
    if (given[0] === "people") {
        const other = typedFlag([
            ...FIND_PAID_FLAGS.filter((flag) => flag !== "yes" && flag !== "wait"),
            ...FIND_OTHER_FLAGS.filter((flag) => flag !== "max-usd"),
            "brand",
            "limit",
        ]);
        if (other)
            return usage(`video swipe sheet people takes no --${other}. Its flags: --count, --yes, --max-usd, --wait, --json.`);
        const [, swipeId, ...extra] = given;
        if (!swipeId)
            return usage(`video swipe sheet people needs a swipe id: ${SHEET_PEOPLE_LINE}`);
        if (extra.length > 0)
            return usage(`video swipe sheet people takes one swipe id (got "${extra[0]}"): ${SHEET_PEOPLE_LINE}`);
        const typed = occurrences.filter((o) => o.flag === "count").at(-1);
        let count = null;
        if (typed) {
            const n = typed.value !== undefined && /^\d+$/.test(typed.value.trim()) ? Number(typed.value.trim()) : Number.NaN;
            if (!(n >= 1 && n <= SHEET_PEOPLE_MOST))
                return usage(`video swipe sheet people --count takes 1 to ${SHEET_PEOPLE_MOST} (got "${typed.value ?? ""}").`);
            count = n;
        }
        if (opts.wait && !opts.yes)
            return usage("video swipe sheet people --wait waits for people being made: give it with --yes, after the price.");
        const most = occurrences.filter((o) => o.flag === "max-usd").at(-1);
        let maxUsd = null;
        if (most) {
            const n = most.value !== undefined && /^\d+(\.\d+)?$/.test(most.value.trim()) ? Number(most.value.trim()) : Number.NaN;
            if (!Number.isFinite(n))
                return usage(`video swipe sheet people --max-usd takes the price's most in dollars, such as 0.95 (got "${most.value ?? ""}").`);
            maxUsd = n;
        }
        if (opts.yes && maxUsd === null) {
            return usage("video swipe sheet people --yes needs --max-usd <n>, the most the price said. Run it without --yes first to read the price.");
        }
        if (maxUsd !== null && !opts.yes)
            return usage("video swipe sheet people --max-usd goes with --yes, after the price.");
        return { kind: "sheet-people", swipeId, count, maxUsd, opts };
    }
    if (given[0] === "lyric")
        return planSheetLyric(given, occurrences, opts, typedFlag);
    const setMost = given[0] === "set" ? occurrences.filter((o) => o.flag === "people-max-usd").at(-1) : undefined;
    let peopleMaxUsd;
    if (setMost) {
        const other = typedFlag([...FIND_PAID_FLAGS.filter((flag) => flag !== "yes"), ...FIND_OTHER_FLAGS, "brand", "limit", "count"]);
        if (other)
            return usage(`video swipe sheet set takes no --${other}. Its flags: --yes with --people-max-usd, and --json.`);
        const most = setMost.value !== undefined && !setMost.value.startsWith("--") && setMost.value.trim() ? setMost.value.trim() : null;
        if (most === null)
            return usage("video swipe sheet set --people-max-usd needs the most the price showed, such as 1.02.");
        if (!/^\d+(\.\d{1,2})?$/.test(most))
            return usage(`video swipe sheet set --people-max-usd takes a dollar amount, such as 1.02 (got "${setMost.value}").`);
        if (!opts.yes)
            return usage("video swipe sheet set --people-max-usd goes with --yes, after the price.");
        peopleMaxUsd = Number(most);
    }
    const peopleOnly = typedFlag(["count"]);
    if (peopleOnly)
        return usage(`Only video swipe sheet people and samples take --${peopleOnly}.`);
    if (given[0] === "set" && opts.yes && peopleMaxUsd === undefined) {
        return usage("video swipe sheet set takes --yes only with --people-max-usd <n>, the most the price of a choice that buys showed. A set that buys nothing takes neither.");
    }
    const paid = typedFlag(peopleMaxUsd !== undefined ? FIND_PAID_FLAGS.filter((flag) => flag !== "yes") : FIND_PAID_FLAGS);
    if (paid)
        return usage(`video swipe sheet buys nothing, so it takes no --${paid}. Its only flag is --json.`);
    const other = typedFlag([...FIND_OTHER_FLAGS, "brand", "limit"]);
    if (other)
        return usage(`video swipe sheet takes no --${other}. Its only flag is --json.`);
    if (given[0] === "price") {
        const [, swipeId, ...extra] = given;
        if (!swipeId)
            return usage(`video swipe sheet price needs a swipe id: ${SHEET_PRICE_LINE}`);
        if (extra.length > 0)
            return usage(`video swipe sheet price takes one swipe id (got "${extra[0]}"): ${SHEET_PRICE_LINE}`);
        return { kind: "sheet-price", swipeId, opts };
    }
    if (given[0] === "voices") {
        const [, swipeId, ...extra] = given;
        if (!swipeId)
            return usage("video swipe sheet voices needs a swipe id: exodus video swipe sheet voices <swipeId> [--json]");
        if (extra.length > 0)
            return usage(`video swipe sheet voices takes one swipe id (got "${extra[0]}").`);
        return { kind: "sheet-voices", swipeId, opts };
    }
    if (given[0] !== "set") {
        const [swipeId, ...extra] = given;
        if (!swipeId)
            return usage("video swipe sheet needs a swipe id: exodus video swipe sheet <swipeId>");
        if (extra.length > 0)
            return usage(`video swipe sheet takes one swipe id (got "${extra[0]}"). To change a row: ${SHEET_SET_LINE}`);
        return { kind: "sheet", swipeId, opts };
    }
    const [, swipeId, ...pairs] = given;
    if (!swipeId || swipeId.includes("="))
        return usage(`video swipe sheet set needs a swipe id first: ${SHEET_SET_LINE}`);
    if (pairs.length === 0)
        return usage(`video swipe sheet set needs a row and its value, such as notes="<your words>": ${SHEET_SET_LINE}`);
    const picks = {};
    for (const pair of pairs) {
        const at = pair.indexOf("=");
        const row = at === -1 ? pair : pair.slice(0, at);
        if (at === -1 || !SHEET_ROW_ID.test(row)) {
            return usage(`video swipe sheet set takes <row>=<value>, not "${pair}". A row given as <row>= is cleared.`);
        }
        if (Object.prototype.hasOwnProperty.call(picks, row))
            return usage(`video swipe sheet set names "${row}" twice. Give each row once.`);
        const value = pair.slice(at + 1);
        picks[row] = value === "" ? null : value;
    }
    return { kind: "sheet-set", swipeId, picks, ...(peopleMaxUsd !== undefined ? { peopleMaxUsd } : {}), opts };
}
const KIND_CHECKED = "A kind this ad can't be made as is refused, with the kinds it can be made as, before the write is paid.";
const templateKindLine = (template, kind) => kind ? `Kind of ad: ${template.kind.label}, the template's pick; the write uses ${kind}, the sheet's kind.` : `Kind of ad: ${template.kind.label}.`;
function kindElsewhere(verb) {
    const onWrite = "the kind of ad is named when the swipe is written, with exodus video swipe write --kind <kind>.";
    if (verb === "run")
        return `video swipe run takes its choices from the sheet, not from --kind: ${SHEET_FLAGS.find(([flag]) => flag === "kind")[1]}`;
    if (verb === "start")
        return "video swipe start takes no --kind. A swipe starts on the kind it was written for; write it again with --kind.";
    if (verb === "find")
        return "video swipe find takes no --kind: it only lists the swipe library. Its flags are --brand, --limit and --json.";
    if (verb === undefined)
        return `video swipe --file, --url and --ad take no --kind: ${onWrite}`;
    return `video swipe ${verb} takes no --kind: ${onWrite}`;
}
const CLI_WORDS = {
    write: { who: "video swipe write", flag: (name) => `--${name}`, set: (name, value) => `--${name} ${value}` },
    start: { who: "video swipe start", flag: (name) => `--${name}`, set: (name, value) => `--${name} ${value}` },
};
export function writeChoicesOf(given, words) {
    const { who, flag, set } = words;
    const modeWord = given.mode;
    if (modeWord === null)
        return { problem: `${who} ${flag("mode")} needs whole-ad, hook-only, their-format or new-look.` };
    const mode = modeWord === undefined ? "whole" : parseSwipeMode(modeWord);
    if (!mode)
        return { problem: `${who} ${flag("mode")} must be whole-ad, hook-only, their-format or new-look, not "${modeWord}".` };
    const closenessWord = given.closeness;
    if (closenessWord === null) {
        return { problem: `${who} ${flag("closeness")} needs 1 to 5, or mirror, close, same-beats, same-arc or pattern-only.` };
    }
    if (mode === "their-format" && closenessWord !== undefined) {
        return { problem: `${who} ${flag("closeness")} does not apply to their-format: your own words stay as they are.` };
    }
    const closeness = closenessWord === undefined ? DEFAULT_CLOSENESS : parseCloseness(closenessWord);
    if (closeness === null) {
        return {
            problem: `${who} ${flag("closeness")} must be 1 to 5, or mirror, close, same-beats, same-arc or pattern-only, not "${closenessWord}".`,
        };
    }
    const { look, script } = given;
    if (look === null || (look === undefined && mode === "new-look")) {
        return { problem: `${who} ${set("mode", "new-look")} needs ${set("look", "<slug>")}, the new look.` };
    }
    if (look !== undefined && mode !== "new-look")
        return { problem: `${who} ${flag("look")} is only for ${set("mode", "new-look")}.` };
    if (script === null || (script === undefined && mode === "their-format")) {
        return { problem: `${who} ${set("mode", "their-format")} needs ${set("script", "<file>")}, your own script.` };
    }
    if (script !== undefined && mode !== "their-format")
        return { problem: `${who} ${flag("script")} is only for ${set("mode", "their-format")}.` };
    return {
        ask: {
            mode,
            closeness,
            ...(look ? { look: look.trim() } : {}),
            ...(script ? { scriptFile: script } : {}),
        },
    };
}
export function startChoicesOf(given, words) {
    const { who, flag, set } = words;
    if (given.style === null)
        return { problem: `${who} ${flag("style")} needs a look's slug.` };
    if (given.title === null)
        return { problem: `${who} ${flag("title")} needs a name: ${set("title", '"<name>"')}.` };
    return {
        ask: {
            ...(given.style ? { style: given.style.trim() } : {}),
            ...(given.title ? { title: given.title.trim() } : {}),
            music: given.music,
            oneShot: given.oneShot,
        },
    };
}
const SWIPE_NOT_FOUND = "Not found on this brand. The id is wrong or is another brand's, video isn't switched on for your dashboard " +
    "user, or this is not the brand you meant (exodus brand current). Check the id first.";
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function swipeErrorLine(res) {
    return missingRouteLine(res, "exodus video swipe") ?? (res.status === 404 ? SWIPE_NOT_FOUND : formatApiError(res));
}
function swipeError(res, json) {
    const error = swipeErrorLine(res);
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: res.status, error })] : [error] };
}
function failed(line, json, extra = {}) {
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: line, ...extra })] : [line] };
}
function progress(opts) {
    const kept = [];
    return {
        say(line) {
            if (opts.json)
                return;
            if (opts.onProgressLine)
                opts.onProgressLine(line);
            else
                kept.push(line);
        },
        kept,
    };
}
const POLL_MS = 5000;
const MAX_MISSES = 3;
const missed = (res) => res.status >= 500 || res.status === 429;
async function poll(read, step, maxPolls, deps, untilMs) {
    let misses = 0;
    for (let i = 0; i < maxPolls; i++) {
        if (i > 0) {
            await deps.sleep(POLL_MS);
            if (untilMs !== undefined && deps.now() >= untilMs)
                break;
        }
        const res = await read().catch(() => null);
        if (!res || missed(res)) {
            if (++misses >= MAX_MISSES)
                return { lost: true };
            continue;
        }
        misses = 0;
        const answer = step(res);
        if (answer)
            return answer;
    }
    return { timedOut: true };
}
const usd = (value) => `$${value.toFixed(2)}`;
const LOST = "The server did not answer three times in a row while we waited.";
function waitRefused(res, hint, json) {
    if (res.status === 404)
        return swipeError(res, json);
    const error = swipeErrorLine(res);
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: res.status, error, mayStillFinish: hint })] : [error, hint] };
}
const MAX_FILE_BYTES = 300 * 1024 * 1024;
const VIDEO_TYPES = {
    ".mp4": "video/mp4",
    ".m4v": "video/x-m4v",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
};
const BREAKDOWN_MAX_POLLS = 300;
export function breakdownPage(dashboardUrl, breakdownId) {
    return `${dashboardUrl.replace(/\/+$/, "")}/video?door=swipe&breakdown=${encodeURIComponent(breakdownId)}`;
}
const pageLine = (dashboardUrl, breakdownId) => `Their ad on the dashboard: ${breakdownPage(dashboardUrl, breakdownId)}`;
export async function swipeBreakdownFlow(source, opts, deps) {
    const { json } = opts;
    let file = null;
    if (source.kind === "file") {
        const stat = deps.statFile(source.file);
        if (!stat)
            return failed(`Can't read ${source.file}. Check the path.`, json);
        if (stat.size === 0)
            return failed("That file is empty. Pick the video file again.", json);
        if (stat.size > MAX_FILE_BYTES)
            return failed("That file is too big. Pick a video of at most 300 MB.", json);
        const contentType = VIDEO_TYPES[path.extname(source.file).toLowerCase()];
        if (!contentType)
            return failed("That file is not a video. Pick an MP4, MOV, M4V or WebM file.", json);
        file = { contentType, size: stat.size };
    }
    if (!opts.yes)
        return needsYesResult("breakdown", json);
    let started;
    if (source.kind === "url") {
        const earlier = await deps.get(`${SWIPE_BREAKDOWNS_PATH}?url=${encodeURIComponent(source.url)}`);
        if (!earlier.ok)
            return swipeError(earlier, json);
        const found = isRecord(earlier.data) && isRecord(earlier.data.earlier) ? earlier.data.earlier.breakdownId : undefined;
        if (typeof found === "string")
            started = { breakdownId: found, existing: true };
        else {
            const res = await deps.post(SWIPE_BREAKDOWNS_PATH, { url: source.url });
            if (!res.ok)
                return swipeError(res, json);
            started = startedOf(res.data);
        }
    }
    else if (source.kind === "ad") {
        const res = await deps.post(SWIPE_BREAKDOWNS_PATH, { swipeAdId: source.swipeAdId });
        if (!res.ok)
            return swipeError(res, json);
        started = startedOf(res.data);
    }
    else {
        const minted = await deps.post(SWIPE_UPLOAD_URL_PATH, {});
        if (!minted.ok)
            return swipeError(minted, json);
        const slot = isRecord(minted.data) ? minted.data : {};
        if (typeof slot.url !== "string" || typeof slot.receiptId !== "string") {
            return failed("The server did not give an upload URL. Nothing was paid for.", json);
        }
        let stored;
        try {
            stored = await deps.uploadBytes(slot.url, file.contentType, deps.readFileBytes(source.file));
        }
        catch (err) {
            return failed(`Upload failed while sending the file to storage: ${describeFetchFailure(err)}. Nothing was paid for. Run the same command again.`, json);
        }
        if (!stored.ok || !stored.storageId) {
            return failed(`Upload failed (HTTP ${stored.status}). Nothing was paid for. Run the same command again.`, json);
        }
        opts.beforePaidAsk?.();
        const res = await deps.post(SWIPE_BREAKDOWNS_PATH, {
            storageId: stored.storageId,
            receiptId: slot.receiptId,
            fileName: path.basename(source.file),
        });
        if (!res.ok)
            return swipeError(res, json);
        started = startedOf(res.data);
    }
    if (!started.breakdownId)
        return failed("The server did not say which breakdown it started.", json);
    const { breakdownId, existing } = started;
    const head = [
        existing
            ? `This ad already has a breakdown: ${breakdownId}. It cost nothing.`
            : `Breakdown ${breakdownId} started. It reads the ad on your own OpenRouter and ElevenLabs keys, in a few minutes.`,
        pageLine(deps.dashboardUrl, breakdownId),
    ];
    if (!opts.wait) {
        return {
            code: 0,
            lines: json
                ? [JSON.stringify({ ok: true, breakdownId, existing })]
                : [...head, `Follow it: exodus video swipe status ${breakdownId} --wait`],
        };
    }
    const out = progress(opts);
    for (const line of head)
        out.say(line);
    const waited = await waitForBreakdown(breakdownId, opts, deps, out.say);
    if (json)
        return { code: waited.code, lines: [JSON.stringify({ ok: waited.code === 0, breakdownId, existing, ...waited.json })] };
    return { code: waited.code, lines: [...out.kept, ...waited.lines] };
}
function startedOf(data) {
    const d = isRecord(data) ? data : {};
    return { breakdownId: typeof d.breakdownId === "string" ? d.breakdownId : "", existing: d.existing === true };
}
function breakdownReadOf(data) {
    if (!isRecord(data) || !isRecord(data.breakdown) || !Array.isArray(data.breakdown.steps))
        return null;
    return {
        breakdown: data.breakdown,
        template: isRecord(data.template) ? data.template : null,
        ...("kindMatch" in data ? { kindMatch: data.kindMatch } : {}),
    };
}
export function kindMatchLines(spend, { before = false } = {}) {
    if (!isRecord(spend) || typeof spend.costUsd !== "number" || !Number.isFinite(spend.costUsd))
        return [];
    const tries = `${typeof spend.calls === "number" && spend.calls > 1 ? `, over ${spend.calls} tries` : ""}${before ? ", when it was made" : ""}`;
    return spend.atMost === true
        ? [`Matching the ad to a kind of video cost at most ${usd(Math.ceil(Math.round(spend.costUsd * 1e6) / 1e4) / 100)} on the member's key${tries}: the provider did not say what all of it cost.`]
        : [`Matching the ad to a kind of video cost ${usd(spend.costUsd)} on the member's key${tries}.`];
}
async function waitForBreakdown(breakdownId, opts, deps, say) {
    const said = new Set();
    const ended = await poll(() => deps.get(`${SWIPE_BREAKDOWNS_PATH}?id=${encodeURIComponent(breakdownId)}`), (res) => {
        if (!res.ok)
            return { done: { refused: res } };
        const read = breakdownReadOf(res.data);
        if (!read)
            return null;
        for (const step of read.breakdown.steps) {
            if (step.status === "waiting" || said.has(step.id))
                continue;
            said.add(step.id);
            say(`  ${step.label}`);
        }
        return read.breakdown.status === "done" || read.breakdown.status === "failed" ? { done: { read } } : null;
    }, BREAKDOWN_MAX_POLLS, deps);
    const hint = `The breakdown may still finish: exodus video swipe status ${breakdownId}`;
    if ("lost" in ended) {
        const error = `${LOST} ${hint}`;
        return { code: 1, lines: [error], json: { error } };
    }
    if ("timedOut" in ended) {
        const line = `Still reading after 25 minutes. Check later: exodus video swipe status ${breakdownId}`;
        return { code: 0, lines: [line], json: { stillRunning: true } };
    }
    if ("refused" in ended.done) {
        const { refused } = ended.done;
        const error = swipeErrorLine(refused);
        if (refused.status === 404)
            return { code: 1, lines: [error], json: { error } };
        return { code: 1, lines: [error, hint], json: { error, mayStillFinish: hint } };
    }
    const { read } = ended.done;
    return { code: read.breakdown.status === "failed" ? 1 : 0, lines: breakdownEndLines(read, deps.dashboardUrl), json: { breakdown: read.breakdown, template: read.template, ...(read.kindMatch !== undefined ? { kindMatch: read.kindMatch } : {}) } };
}
function breakdownEndLines({ breakdown, template, kindMatch }, dashboardUrl) {
    if (breakdown.sourceKind === "none")
        return ownReadLines(breakdown._id);
    if (breakdown.status === "failed") {
        return [
            `The breakdown failed: ${breakdown.error ?? "no reason was given."}`,
            "Reading the ad again is paid too: run the same exodus video swipe command with --yes, after the member's yes.",
        ];
    }
    return ["The breakdown is done.", pageLine(dashboardUrl, breakdown._id), ...spentLines(breakdown), ...kindMatchLines(kindMatch), ...nextAfterBreakdown(breakdown._id, template)];
}
function spentLines(breakdown) {
    if (breakdown.reused)
        return ["It reused answers bought before, so it cost nothing."];
    if (breakdown.spentUsd === null || breakdown.spentUsd <= 0)
        return [];
    return [`It cost ${usd(breakdown.spentUsd)}${breakdown.costIsEstimate ? " (partly an estimate)" : ""}, on the keys of the member who started it.`];
}
function nextAfterBreakdown(breakdownId, template) {
    if (template)
        return [...templateLines(template), ...nextAfterTemplate(breakdownId)];
    return [`Next, the template (paid, on the member's key; ask first): exodus video swipe template ${breakdownId} --yes`];
}
const STATUS_WORD = {
    queued: "waiting to start",
    running: "reading the ad",
    done: "done",
    failed: "failed",
};
export async function swipeStatusFlow(breakdownId, opts, deps, full = false) {
    const readPath = `${SWIPE_BREAKDOWNS_PATH}?id=${encodeURIComponent(breakdownId)}`;
    if (opts.wait) {
        const out = progress(opts);
        out.say(`Waiting for breakdown ${breakdownId}.`);
        const waited = await waitForBreakdown(breakdownId, opts, deps, out.say);
        const done = waited.json.breakdown && waited.json.breakdown.status === "done";
        const extra = full && done ? await deps.get(`${readPath}&full=1`).catch(() => null) : null;
        const fullPart = extra?.ok && isRecord(extra.data) ? extra.data : {};
        if (opts.json) {
            return {
                code: waited.code,
                lines: [
                    JSON.stringify({
                        ok: waited.code === 0,
                        breakdownId,
                        ...waited.json,
                        ...("full" in fullPart ? { full: fullPart.full } : {}),
                        ...("fullProblem" in fullPart ? { fullProblem: fullPart.fullProblem } : {}),
                    }),
                ],
            };
        }
        const fullText = !full || !done ? [] : extra?.ok ? fullLines(fullPart) : ["", "What the breakdown read could not be fetched. Ask again: exodus video swipe status " + breakdownId + " --full"];
        return { code: waited.code, lines: [...out.kept, ...waited.lines, ...fullText] };
    }
    const res = await deps.get(full ? `${readPath}&full=1` : readPath);
    if (!res.ok)
        return swipeError(res, opts.json);
    const read = breakdownReadOf(res.data);
    if (!read)
        return failed("The server's answer about this breakdown could not be read.", opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify(res.data)] };
    const { breakdown } = read;
    if (breakdown.sourceKind === "none")
        return { code: 0, lines: ownReadLines(breakdown._id) };
    const width = Math.max(...breakdown.steps.map((step) => step.status.length));
    const lines = [
        `Breakdown ${breakdown._id}: ${STATUS_WORD[breakdown.status]}`,
        `The ad: ${breakdown.sourceUrl ?? breakdown.fileName ?? "an uploaded file"}`,
        ...breakdown.steps.map((step) => `  ${step.status.padEnd(width)}  ${step.label}`),
    ];
    if (breakdown.status === "done" || breakdown.status === "failed")
        lines.push(...breakdownEndLines(read, deps.dashboardUrl));
    else
        lines.push(pageLine(deps.dashboardUrl, breakdown._id), `Wait for it: exodus video swipe status ${breakdown._id} --wait`);
    if (full)
        lines.push(...fullLines(isRecord(res.data) ? res.data : {}));
    return { code: 0, lines };
}
const seconds = (start, end) => `${start.toFixed(1)}-${end.toFixed(1)} s`;
const EMBODIMENT = {
    "on-screen": "on screen",
    "voice-only": "voice only",
    "behind-camera": "behind the camera",
};
export function fullLines(data) {
    if (!isRecord(data.full)) {
        const why = typeof data.fullProblem === "string" ? data.fullProblem : "This server sent nothing it read.";
        return ["", why];
    }
    const full = data.full;
    const { shots } = full.footage;
    const { cast, script } = full.buildSheet;
    const nameOf = new Map(cast.map((member) => [member.characterId, member.name || member.characterId]));
    const about = [full.source.advertiser, `${Math.round(full.source.durationSec)} s`, full.source.aspectRatio].filter(Boolean).join(", ");
    const lines = ["", `What Exodus read from the ad (${about}):`, "", `Shots (${shots.length}):`];
    for (const shot of shots) {
        const number = shot.id.replace(/^s/, "");
        lines.push(`  ${number.padStart(2)}  ${seconds(shot.start, shot.end)}  ${shot.kind === "aroll" ? "a-roll" : "cutaway"}, ${shot.shotSize}, ${shot.camera}`);
        lines.push(`      ${shot.description}`);
    }
    lines.push("", "Script (who says each line):");
    for (const line of script) {
        const who = line.speakerId === null ? "Narrator (voice-over)" : (nameOf.get(line.speakerId) ?? line.speakerId);
        lines.push(`  ${line.lineId.padEnd(4)}${seconds(line.start, line.end)}  ${who}: ${line.text}`);
    }
    lines.push("", "Cast:");
    if (cast.length === 0)
        lines.push("  No cast listed.");
    for (const member of cast) {
        lines.push(`  ${member.name || member.characterId} (${member.characterId}), ${EMBODIMENT[member.embodiment] ?? member.embodiment}`);
        lines.push(`      Look: ${member.look}`, `      Voice: ${member.voice}`);
    }
    lines.push("", ...filmingLines(full.filming, full.version));
    if (full.warnings.length > 0)
        lines.push("", "What it was not sure about:", ...full.warnings.map((warning) => `  - ${warning}`));
    return lines;
}
const atSec = (sec) => `${sec.toFixed(1)} s`;
const fromTo = (from, to) => from !== undefined && to !== undefined ? seconds(from, to) : from !== undefined ? `from ${atSec(from)}` : to !== undefined ? `to ${atSec(to)}` : "";
const joinParts = (parts, by = ", ") => parts.filter((p) => typeof p === "string" && p !== "").join(by);
const oneLine = (text) => text.trim().replace(/\s*\n\s*/g, " / ");
const productWord = (product) => (product === true ? "the product" : product === false ? "not the product" : "");
export function filmingLines(filming, version) {
    if (!filming || Object.keys(filming).length === 0) {
        return [
            version === "1.0"
                ? "How it is filmed: this breakdown does not say (it is of version 1.0, made before Exodus read how an ad is filmed)."
                : "How it is filmed: nothing was read.",
        ];
    }
    const f = filming;
    const out = [];
    const line = (label, text) => {
        if (text !== "")
            out.push(`  ${label}: ${oneLine(text)}`);
    };
    line("Camera", f.filmedBy ?? "");
    line("Measured", f.measuredStillPct !== undefined
        ? `in ${f.measuredStillPct}% of the moments the measure settled in the talking shots, most of the part of the frame it could read stood still and no larger part slid together (this does not prove the phone was put down: a still layer over most of the frame reads the same)`
        : "");
    line("Camera height", f.cameraHeight ?? "");
    line("Camera tilt", f.cameraTilt ?? "");
    line("Camera movement", f.movement ?? "");
    line("Framing", f.framing ?? "");
    line("Pose", joinParts([f.pose, f.body && `body: ${f.body}`], "; "));
    line("Moves", (f.moves ?? []).map((m) => `${m.move} ${m.to !== undefined ? seconds(m.at, m.to) : `at ${atSec(m.at)}`}`).join("; "));
    line("Holds", (f.held ?? [])
        .map((h) => `${h.thing} (${joinParts([h.hands && `${h.hands} ${h.hands === "one" ? "hand" : "hands"}`, productWord(h.product), h.wholeAd ? "the whole ad" : fromTo(h.from, h.to)])})`)
        .join("; "));
    line("Hands", (f.handActions ?? []).map((a) => `${seconds(a.from, a.to)} ${a.does}${a.things ? `, with ${a.things}` : ""}${a.product === undefined ? "" : ` (${productWord(a.product)})`}`).join("; "));
    const p = f.personLook ?? {};
    line("The person", joinParts([
        p.hair &&
            (p.hair === "bald" || p.hair === "shaved"
                ? `${p.hair} head`
                : p.hair === "covered"
                    ? (p.hairColour ? `${p.hairColour} hair, covered` : "hair covered")
                    : `${joinParts([p.hair, p.hairColour], " ")} hair`),
        p.hair === undefined && p.hairColour && `${p.hairColour} hair`,
        p.skinTone && `${p.skinTone} skin`,
        p.build && `${p.build} build`,
        p.glasses && (p.glasses === "none" ? "no glasses" : p.glasses),
        p.facialHair && (p.facialHair === "none" ? "no facial hair" : p.facialHair),
    ]));
    const placeList = (f.placeList ?? []).map((place) => joinParts([place.setting, place.line], ": ")).join("; ");
    if (placeList)
        line(`Places${f.places ? ` (${f.places})` : ""}`, placeList);
    else
        line("Places", f.places ?? "");
    line("Main place", f.placeLine ?? "");
    line("In view", (f.props ?? []).join(", "));
    line("Light", joinParts([f.light, f.lightSource && `from ${f.lightSource}`]));
    const c = f.captions;
    line("Captions", c ? joinParts([c.amount, c.style, c.position, c.caps === undefined ? "" : c.caps ? "in capitals" : "not in capitals"], "; ") : "");
    if ((f.inserts ?? []).length > 0) {
        out.push("  Laid over the picture:");
        for (const i of f.inserts ?? []) {
            const when = i.secondsOn !== undefined ? `${atSec(i.at)} for ${atSec(i.secondsOn)}` : atSec(i.at);
            out.push(`    ${when}  ${joinParts([i.part, i.where, i.widthPct !== undefined && `${i.widthPct}% wide`])}${i.words ? `: ${oneLine(i.words)}` : ""}`);
        }
    }
    const perMinute = f.cutsPerMinute !== undefined ? `${f.cutsPerMinute} a minute` : "";
    line("Cuts", f.cuts ? `${f.cuts}${perMinute ? ` (${perMinute})` : ""}` : perMinute);
    line("B-roll", f.brollShare ?? "");
    line("Words", f.wordsPerSecond !== undefined ? `${f.wordsPerSecond} a second` : "");
    line("First seconds", f.firstSeconds ?? "");
    line("How the hook is built", f.hookBuilt ?? "");
    line("How it ends", f.endCard ?? "");
    line("End card look", f.endCardLook ?? "");
    return ["How it is filmed:", ...(out.length > 0 ? [BY_EYE, ...out] : ["  Nothing was read."])];
}
const BY_EYE = "  (The video model's reading by eye, not proven: every line but Measured, taken from the frames; Words, counted by code; and Cuts, counted by code with the jump cuts the video model saw.)";
const TEMPLATE_MAX_POLLS = 120;
function offeredOf(template) {
    const list = template.offered;
    if (!Array.isArray(list))
        return [];
    return list.filter((entry) => isRecord(entry) && typeof entry.key === "string" && typeof entry.label === "string" && typeof entry.reason === "string");
}
function offeredLine(kind, how) {
    const about = typeof kind.about === "string" && kind.about.trim() !== "" ? ` ${kind.about.trim()}` : "";
    return `Also fits their ad: ${kind.label} (${kind.key}).${about} ${kind.reason} If the member wants it, ${how}.`;
}
function sheetOfferedLines(template, sheet) {
    if (sheet.kind !== null || sheet.sources.length !== 1)
        return [];
    return offeredOf(template).map((offered) => `  ${offeredLine(offered, `set "kind": "${offered.key}" in the sheet before its next run`)}`);
}
function layerLines(template) {
    const layers = template.layers;
    if (!isRecord(layers) || typeof layers.sentence !== "string")
        return [];
    const reason = (layer) => (isRecord(layer) && typeof layer.reason === "string" ? layer.reason : "");
    return [
        `Carries over with no pick: ${layers.sentence}`,
        ...[reason(layers.who), reason(layers.look)].filter((r) => r !== "").map((r) => `  ${r}`),
        "  An actor pick replaces who tells it, a style pick how it looks; each leaves the other layers as they are.",
    ];
}
function templateLines(template) {
    return [
        `Kind of ad: ${template.kind.label} (${template.kind.key})`,
        `  ${template.kind.why}`,
        ...offeredOf(template).map((kind) => offeredLine(kind, `add --kind ${kind.key} to the write`)),
        `Look: ${template.look.label} (${template.look.slug})`,
        `  ${template.look.why}`,
        ...layerLines(template),
        `Their ad: ${template.lines} lines, about ${Math.round(template.seconds)} s.`,
    ];
}
function nextAfterTemplate(breakdownId) {
    return [
        "The swipe writes the kind of ad it was matched to, or the one --kind names, and no other. If the member wants another kind, say so before writing.",
        "Next: pick a product (exodus video swipe products), then write (paid, on the member's key; ask first):",
        `  exodus video swipe write ${breakdownId} --product <productId> --mode whole-ad --closeness 2 --yes`,
    ];
}
export async function swipeTemplateFlow(breakdownId, opts, deps) {
    const { json } = opts;
    if (!opts.yes)
        return needsYesResult("template", json);
    const res = await deps.post(SWIPE_TEMPLATE_PATH, { breakdownId });
    if (!res.ok)
        return swipeError(res, json);
    const answer = isRecord(res.data) ? res.data : {};
    const done = (template, costFree, kept = []) => ({
        code: 0,
        lines: json
            ? [JSON.stringify({ ok: true, breakdownId, template, costFree })]
            : [
                ...kept,
                ...templateLines(template),
                ...(costFree ? ["This template was already made, so it cost nothing."] : []),
                ...kindMatchLines(template.kindMatch, { before: costFree }),
                ...nextAfterTemplate(breakdownId),
            ],
    });
    if (answer.status === "stored" && isRecord(answer.template))
        return done(answer.template, true);
    if (answer.status !== "making" || typeof answer.job !== "string") {
        return failed("The server's answer about the template could not be read.", json);
    }
    const job = answer.job;
    opts.onJob?.(job);
    const out = progress(opts);
    out.say("Making the template on the member's key. It takes up to six minutes.");
    const ended = await poll(() => deps.get(`${SWIPE_TEMPLATE_PATH}?breakdownId=${encodeURIComponent(breakdownId)}&job=${encodeURIComponent(job)}`), (polled) => {
        if (!polled.ok)
            return { done: { refused: polled } };
        const state = isRecord(polled.data) ? polled.data : {};
        if (state.status === "stored" && isRecord(state.template))
            return { done: { template: state.template } };
        if (state.status === "failed")
            return { done: { error: typeof state.error === "string" ? state.error : "no reason was given.", kindMatch: state.kindMatch } };
        return null;
    }, TEMPLATE_MAX_POLLS, deps);
    const hint = `The template may still be made: exodus video swipe status ${breakdownId}`;
    if ("lost" in ended)
        return failed(`${LOST} ${hint}`, json);
    if ("timedOut" in ended) {
        return failed(`Still making the template after 10 minutes. Waiting costs nothing more. Check later: exodus video swipe status ${breakdownId}`, json);
    }
    const result = ended.done;
    if ("refused" in result)
        return waitRefused(result.refused, hint, json);
    if ("error" in result) {
        const spent = kindMatchLines(result.kindMatch);
        return failed([`The template could not be made: ${result.error}`, ...spent].join(" "), json, { breakdownId, ...(spent.length ? { kindMatch: result.kindMatch } : {}) });
    }
    return done(result.template, false, out.kept);
}
export async function swipeProductsFlow(opts, deps) {
    const res = await deps.get(SWIPE_PRODUCTS_PATH);
    if (!res.ok)
        return swipeError(res, opts.json);
    const products = productsOf(res.data);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, products })] };
    if (products.length === 0)
        return { code: 0, lines: ["This brand has no products yet. Add one in the dashboard first."] };
    const width = Math.max(...products.map((p) => p.id.length));
    return {
        code: 0,
        lines: [
            "The brand's products. Write for one with --product <id>:",
            ...products.map((p) => `  ${p.id.padEnd(width)}  ${p.name}${p.description ? ` — ${p.description}` : ""}`),
        ],
    };
}
const idLines = (rows, tail = () => "") => {
    const width = Math.max(0, ...rows.map((row) => row.id.length));
    return rows.map((row) => `  ${row.id.padEnd(width)}  ${row.name}${tail(row)}`);
};
export async function swipePicksFlow(section, opts, deps) {
    const res = await deps.get(SWIPE_PICKS_PATH);
    if (!res.ok)
        return swipeError(res, opts.json);
    const picks = isRecord(res.data) && isRecord(res.data.picks) ? res.data.picks : null;
    if (!picks)
        return failed("The server did not answer with the picks.", opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, picks })] };
    const shown = (name) => section === null || section === name;
    const groups = [...new Set(picks.actors.types.map((t) => t.group))];
    const families = [...new Set(picks.styles.map((s) => s.family))];
    return {
        code: 0,
        lines: [
            ...(shown("actors")
                ? ["Actor types (--actor <id>, with --actor-look):", ...groups.flatMap((g) => [` ${g}`, ...idLines(picks.actors.types.filter((t) => t.group === g))]), ""]
                : []),
            ...(shown("looks") ? ["Actor looks (--actor-look <id>):", ...idLines(picks.actors.looks), ""] : []),
            ...(shown("styles")
                ? [
                    "Styles (--pick-style <sub-style id>; the kind of look in brackets):",
                    ...families.flatMap((f) => picks.styles
                        .filter((s) => s.family === f)
                        .flatMap((s) => [` ${f}: ${s.name}`, ...idLines(s.substyles, (row) => ` (${row.kind})`)])),
                    "",
                ]
                : []),
            ...(shown("authority")
                ? ["Authority (--authority <id>):", ...idLines(picks.authority), 'Or type who they should be: --authority-as "<words>" --authority-level says|uniform|place', ""]
                : []),
            "Name them on exodus video swipe write <breakdownId> --product <id>.",
        ],
    };
}
export const FIND_READ = 200;
const FIND_MAX = FIND_READ;
const FIND_DEFAULT_LIMIT = 30;
const FIRST_LINE_MAX = 60;
export const FIND_PAID_FLAGS = ["yes", "wait", "file", "url", "ad", "again"];
export const FIND_OTHER_FLAGS = [
    "one-shot",
    "music",
    "mode",
    "closeness",
    "product",
    "look",
    "script",
    "style",
    "pick-style",
    "title",
    "sheet",
    "full",
    "status",
    "persona",
    "retry-refused",
    "kind",
    "max-usd",
];
const TEXT_MAX = 400;
export const FIND_KIND_LINE = "The kind of an ad is known only after it is read.";
export const FIND_EMPTY_LIBRARY = "The swipe library has no ads yet for this brand.";
function textOf(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}
function cut(text, max) {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
export function swipeCandidatesOf(rows, ask) {
    const videos = rows.filter((row) => isRecord(row) && typeof row._id === "string" && row.format === "video" && textOf(row.videoUrl) !== "");
    const advertisers = [];
    for (const row of videos) {
        const name = textOf(row.brandName);
        if (name && !advertisers.some((seen) => seen.toLowerCase() === name.toLowerCase()))
            advertisers.push(name);
    }
    const wanted = ask.brand?.toLowerCase() ?? null;
    const matched = wanted === null ? videos : videos.filter((row) => textOf(row.brandName).toLowerCase().includes(wanted));
    const competitors = new Set(matched.map((row) => textOf(row.brandName).toLowerCase()).filter(Boolean)).size;
    const candidates = matched.slice(0, ask.limit).map((row, i) => {
        const transcript = textOf(row.transcript);
        const first = transcript || textOf(row.headline) || textOf(row.bodyText);
        return {
            n: i + 1,
            id: row._id,
            advertiser: textOf(row.brandName) || null,
            firstLine: first ? cut(first, FIRST_LINE_MAX) : null,
            firstLineFrom: transcript ? "transcript" : first ? "post text" : null,
            words: transcript ? transcript.split(" ").length : null,
            text: transcript ? transcript.slice(0, TEXT_MAX) : null,
        };
    });
    return { read: rows.length, wholeLibrary: rows.length < FIND_READ, videos: matched.length, competitors, candidates, allVideos: videos.length, advertisers };
}
function windowWords(found) {
    if (!found.wholeLibrary) {
        return `the ${found.read} ads looked through in the swipe library (shared across competitors; the library may hold more)`;
    }
    return found.read === 1 ? "the only ad in the swipe library" : `all ${found.read} ads in the swipe library`;
}
function findEmptyLine(found, ask) {
    if (found.read === 0)
        return FIND_EMPTY_LIBRARY;
    if (found.allVideos === 0) {
        return found.read === 1
            ? "The only ad in the swipe library is not a video with a file."
            : `None of ${windowWords(found)} is a video with a file.`;
    }
    if (found.videos === 0) {
        const where = found.wholeLibrary ? "in the swipe library" : "looked through in the swipe library";
        return `None of the ${plural(found.allVideos, "video ad", "video ads")} ${where} is from "${ask.brand}". They are from: ${found.advertisers.join(", ")}.`;
    }
    return null;
}
export async function swipeFindFlow(ask, opts, deps) {
    const { json } = opts;
    const res = await deps.get(`${SWIPE_LIBRARY_PATH}?limit=${FIND_READ}`);
    if (!res.ok) {
        const error = formatApiError(res);
        return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: res.status, error })] : [error] };
    }
    const rows = isRecord(res.data) && Array.isArray(res.data.swipes) ? res.data.swipes : null;
    if (!rows)
        return failed("The server's answer about the swipe library could not be read.", json);
    const found = swipeCandidatesOf(rows, ask);
    const empty = findEmptyLine(found, ask);
    const { read, wholeLibrary, videos, competitors, candidates } = found;
    if (json) {
        return {
            code: 0,
            lines: [
                JSON.stringify({ ok: true, read, wholeLibrary, videos, competitors, shown: candidates.length, candidates, ...(empty ? { empty } : {}) }),
            ],
        };
    }
    if (empty)
        return { code: 0, lines: [empty] };
    const width = Math.max(...candidates.map((c) => c.id.length));
    return {
        code: 0,
        lines: [
            `${plural(videos, "video ad", "video ads")}${ask.brand ? ` matching "${ask.brand}"` : ""}, from ${plural(competitors, "competitor", "competitors")}, newest collected first.`,
            `The counts are of ${windowWords(found)}.`,
            ...candidates.map((c) => {
                const said = c.firstLine ? `${c.firstLineFrom === "post text" ? "post text " : ""}"${c.firstLine}"` : "";
                const tail = c.words === null ? "no transcript yet" : plural(c.words, "word", "words");
                return `${String(c.n).padStart(4)}  ${c.id.padEnd(width)}  ${c.advertiser ?? "(advertiser unknown)"}: ${said ? `${said}  ${tail}` : tail}`;
            }),
            ...(candidates.length < videos ? [`Showing the first ${candidates.length}; --limit <n> shows up to ${FIND_MAX}.`] : []),
            "Read one (paid, on your own OpenRouter and ElevenLabs keys; ask first): exodus video swipe --ad <id> --yes --wait",
            "An ad read before costs nothing to read again, unless that read failed: then reading it again is paid.",
            `${FIND_KIND_LINE} This list holds no results, so it does not rank by them.`,
        ],
    };
}
const WRITE_MAX_POLLS = 180;
const READ_RESENDS = 2;
const READ_RESEND_PAUSE_MS = 10_000;
function choiceLines(ask) {
    const mode = modeOf(ask.mode);
    const lines = [`Mode: ${mode.label}. ${mode.helper}`];
    if (ask.mode !== "their-format") {
        const step = closenessOf(ask.closeness);
        lines.push(`Closeness: ${step.step}, ${step.name}. ${step.line}`);
    }
    if (ask.look)
        lines.push(`New look: ${ask.look}`);
    if (ask.kind)
        lines.push(kindLine(ask.kind));
    if (ask.picks?.actor)
        lines.push(`Actor: ${ask.picks.actor.typeId} (requested in the ${ask.picks.actor.lookId} look; their ad's carried style may set the filmed look).`);
    if (ask.picks?.style)
        lines.push(`Style: ${ask.picks.style.substyleId}.`);
    const authority = ask.picks?.authority;
    if (authority && "typed" in authority) {
        const said = AUTHORITY_LEVEL_SAID[authority.level];
        lines.push(`Authority: ${authority.typed}, ${said.name} (typed: the write makes ${said.makes} from these words).`);
    }
    else if (authority)
        lines.push(`Authority: ${authority.id}.`);
    return lines;
}
function picksDropped(swipe, asked) {
    if (asked === undefined || swipe.picks !== undefined || swipe.outcome.kind === "refused")
        return null;
    return `Swipe ${swipe._id} was written without the picks: this ad's match was made before picks could be kept with it. Nothing was started.`;
}
const kindLine = (kind) => `Kind of ad: ${kind}, in place of the one the template picked.`;
function kindDropped(swipe, asked) {
    if (asked === undefined)
        return null;
    const written = swipe.outcome.kind === "written" ? swipe.outcome.draft.conceit : null;
    if (swipe.kind === asked && (written === null || written === asked))
        return null;
    const how = written === asked ? `as ${asked}, but it did not keep the kind` : `${written ? `as ${written}` : "for the template's kind"}, not ${asked}`;
    return `This server does not take a kind yet: swipe ${swipe._id} was written ${how}. Nothing was started.`;
}
function requestOf(ask, memberScript) {
    switch (ask.mode) {
        case "their-format":
            return { mode: ask.mode, memberScript };
        case "new-look":
            return { mode: ask.mode, closeness: ask.closeness, look: ask.look };
        default:
            return { mode: ask.mode, closeness: ask.closeness };
    }
}
function costLine(swipe) {
    if (swipe.ownWords === true)
        return "It cost nothing: no model was called.";
    const write = swipe.costUsd !== null
        ? `It cost ${usd(swipe.costUsd)} on the member's key.`
        : "What it cost is unknown: the provider reported no usage for it.";
    return [write, ...kindMatchLines(swipe.kindMatch)].join(" ");
}
function sheetStartLine(swipe) {
    const id = swipe._id;
    const first = `read its saved sheet (free): exodus video swipe sheet ${id}, then its price (free): exodus video swipe sheet price ${id}`;
    const start = (again) => `then, on the member's yes (paid), exodus video swipe start ${id}${again} --yes --max-usd <the at most>`;
    if (swipe.workflowRunId && swipe.runHoldsStart === false) {
        return `It started run ${swipe.workflowRunId}, which failed or was cancelled: exodus video status ${swipe.workflowRunId}. To start the swipe again, ${first}; ${start("")}.`;
    }
    if (swipe.workflowRunId) {
        return `It started run ${swipe.workflowRunId}: exodus video status ${swipe.workflowRunId}. A second video from this swipe is paid on its own: ${first}; ${start(" --again")}.`;
    }
    return `Before the video, ${first}; ${start("")}.`;
}
async function holdsSheet(swipeId, deps) {
    try {
        const res = await deps.get(`${SWIPE_SHEET_PATH}?id=${encodeURIComponent(swipeId)}`);
        return res.ok && (sheetOf(res.data)?.sheet.sections.length ?? 0) > 0;
    }
    catch {
        return false;
    }
}
function swipeLines(swipe, after, sheet = false) {
    if (swipe.outcome.kind === "refused") {
        return [
            `The writer refused: ${swipe.outcome.why}`,
            ...(swipe.checksFound?.length ? ["What the checks found:", ...swipe.checksFound.map((p) => `  - ${p}`)] : []),
            `Swipe ${swipe._id} keeps this refusal: exodus video swipe show ${swipe._id}`,
            costLine(swipe),
            "Nothing was started.",
            ...(after === "write" ? ["Writing again is paid too: the same exodus video swipe write line, after the member's yes."] : []),
        ];
    }
    const { draft } = swipe.outcome;
    return [
        `Swipe ${swipe._id} written.`,
        `Kind of ad: ${draft.conceit}`,
        `Look: ${draft.style}`,
        "",
        draft.script,
        "",
        ...(swipe.scriptNote ? [swipe.scriptNote, ""] : []),
        ...(draft.direction.trim() ? [`Direction: ${draft.direction}`] : []),
        `Kept: ${draft.note.kept}`,
        `Changed: ${draft.note.changed}`,
        ...(draft.lengthGap ? [`Length: ours is about ${draft.lengthGap.ours} s, theirs about ${draft.lengthGap.theirs} s.`] : []),
        ...(typeof draft.song?.sentence === "string" && draft.song.sentence.trim() ? [`Song: ${draft.song.sentence}`] : []),
        ...(draft.howClose ? [draft.howClose.sentence] : []),
        costLine(swipe),
        ...(typeof swipe.takenNote === "string" && swipe.takenNote.trim() ? [swipe.takenNote] : []),
        "",
        sheet
            ? sheetStartLine(swipe)
            : swipe.workflowRunId && swipe.runHoldsStart === false
                ? `It started run ${swipe.workflowRunId}, which failed or was cancelled: exodus video status ${swipe.workflowRunId}. Starting the swipe again is paid (ask first): exodus video swipe start ${swipe._id} --yes`
                : swipe.workflowRunId
                    ? `It started run ${swipe.workflowRunId}: exodus video status ${swipe.workflowRunId}. A second video from this swipe is paid on its own and needs --again (ask first): exodus video swipe start ${swipe._id} --again --yes`
                    : `Start the video (paid; ask first): exodus video swipe start ${swipe._id} --yes`,
    ];
}
async function sendWrite(body, opts, deps, onSent) {
    const { json } = opts;
    const res = await deps.post(SWIPES_PATH, body);
    if (!res.ok)
        return { stopped: swipeError(res, json) };
    const job = isRecord(res.data) ? res.data.job : undefined;
    if (typeof job !== "string")
        return { stopped: failed("The server did not say which write it started.", json) };
    opts.onJob?.(job);
    onSent?.();
    const ended = await poll(() => deps.get(`${SWIPES_PATH}?job=${encodeURIComponent(job)}`), (polled) => {
        if (!polled.ok)
            return { done: { refused: polled } };
        const state = isRecord(polled.data) ? polled.data : {};
        if (state.status === "done" && isRecord(state.swipe))
            return { done: { swipe: state.swipe } };
        if (state.status === "failed")
            return { done: { error: typeof state.error === "string" ? state.error : "no reason was given.", readPending: state.readPending === true } };
        return null;
    }, WRITE_MAX_POLLS, deps);
    const hint = "The write may still finish: exodus video swipe list";
    if ("lost" in ended)
        return { stopped: failed(`${LOST} ${hint}`, json) };
    if ("timedOut" in ended) {
        return { stopped: failed("Still writing after 15 minutes. Waiting costs nothing more. See it later: exodus video swipe list", json) };
    }
    const result = ended.done;
    if ("refused" in result)
        return { stopped: waitRefused(result.refused, hint, json) };
    if ("error" in result) {
        return { stopped: failed(`The write stopped: ${result.error} Nothing was started.`, json), ...(result.readPending ? { readPending: true } : {}) };
    }
    return { swipe: result.swipe };
}
export async function swipeWriteFlow(breakdownId, ask, opts, deps) {
    const { json } = opts;
    let memberScript = ask.scriptText;
    if (memberScript === undefined && ask.scriptFile !== undefined) {
        try {
            memberScript = deps.readFile(ask.scriptFile);
        }
        catch {
            return failed(`Can't read --script ${ask.scriptFile}. Check the path.`, json);
        }
    }
    if (memberScript !== undefined && !memberScript.trim())
        return failed(`--script ${ask.scriptFile} is empty.`, json);
    if (!opts.yes)
        return writeNeedsYes(breakdownId, ask, json, deps);
    if (ask.picks) {
        const open = await deps.get(SWIPE_PICKS_PATH);
        if (!open.ok)
            return swipeError(open, json);
    }
    const body = {
        breakdownId,
        productId: ask.productId,
        request: requestOf(ask, memberScript),
        ...(ask.kind ? { kind: ask.kind } : {}),
        ...(ask.peopleMaxUsd !== undefined ? { peopleMostUsd: ask.peopleMaxUsd } : {}),
        ...(ask.picks ? { picks: ask.picks } : {}),
    };
    const out = progress(opts);
    let sent = await sendWrite(body, opts, deps, () => {
        out.say("Writing the brand's version on the member's key. It takes four to nine minutes.");
        if (ask.peopleMaxUsd !== undefined) {
            out.say(`Once the script is stored, the people to pick from are made, or taken from an earlier write of this ad with at most one check of their pictures paid, and the script is read for an animal it puts in the picture, whose picture is drawn when it has one; at most ${usd(ask.peopleMaxUsd)} on the member's keys for all of it.`);
        }
    });
    for (let n = 1; opts.resendWhileRead && "stopped" in sent && sent.readPending && n <= READ_RESENDS; n++) {
        out.say(`Their ad is still being read. Nothing was written and no writer call was made. Trying again by itself (${n} of ${READ_RESENDS}).`);
        await deps.sleep(READ_RESEND_PAUSE_MS);
        sent = await sendWrite({ ...body, resend: true }, opts, deps);
    }
    if ("stopped" in sent)
        return sent.stopped;
    const { swipe } = sent;
    const dropped = kindDropped(swipe, ask.kind);
    if (dropped)
        return failed(dropped, json, { kindDropped: true, swipeId: swipe._id });
    const picksGone = picksDropped(swipe, ask.picks);
    if (picksGone)
        return failed(picksGone, json, { picksDropped: true, swipeId: swipe._id });
    const written = swipe.outcome.kind === "written";
    const people = ask.peopleMaxUsd !== undefined
        ? written
            ? await peopleAfterWrite(swipe._id, ask.peopleMaxUsd, out, deps)
            : NONE_WITH_REFUSAL
        : written && !ask.noPeople
            ? await peopleNotAsked(breakdownId, swipe, deps)
            : null;
    if (json) {
        const answer = written ? { ok: true, swipe, ...(people ? { people: people.json } : {}) } : { ok: false, refused: true, swipe };
        return { code: written ? 0 : 1, lines: [JSON.stringify(answer)] };
    }
    const sheet = written && (await holdsSheet(swipe._id, deps));
    const lines = swipeLines(swipe, "write", sheet);
    const withPeople = !people ? lines : written ? [...lines.slice(0, -1), ...people.lines, "", ...lines.slice(-1)] : [...lines, ...people.lines];
    return { code: written ? 0 : 1, lines: [...out.kept, ...withPeople] };
}
async function writePeopleOf(breakdownId, kind, deps) {
    try {
        const res = await deps.get(`${SWIPE_WRITE_PEOPLE_PATH}?${writePeopleQuery(breakdownId, kind)}`);
        const people = res.ok && isRecord(res.data) && isRecord(res.data.people) ? res.data.people : null;
        if (!people || people.makesPeople !== true || typeof people.mostUsd !== "number" || !Array.isArray(people.lines))
            return null;
        return people;
    }
    catch {
        return null;
    }
}
async function writeNeedsYes(breakdownId, ask, json, deps) {
    const plain = needsYesResult("write", json, choiceLines(ask));
    const people = ask.noPeople ? null : await writePeopleOf(breakdownId, ask.kind, deps);
    if (!people)
        return plain;
    const yes = `--yes --people-max-usd ${mostShown(people.mostUsd)}`;
    if (json)
        return { code: 0, lines: [JSON.stringify({ ...JSON.parse(plain.lines[0]), people: { ...people, yes } })] };
    return {
        code: 0,
        lines: [
            ...plain.lines.slice(0, -1).map((line) => (line === NO_PRICE ? WRITE_NO_PRICE_PEOPLE_PRICED : line)),
            ...people.lines,
            `Ask the member. On their yes, run the same command with ${yes}: people are made only with that figure, and never cost more. --yes alone, or --no-people, writes without them.`,
        ],
    };
}
const WRITE_NO_PRICE_PEOPLE_PRICED = "The CLI prints no price for the script's own write: its text calls on the member's key have no figure before they run. The people's price is below.";
const PEOPLE_MADE_WAIT_POLLS = (5 * 60_000) / POLL_MS;
async function peopleNotAsked(breakdownId, swipe, deps) {
    const kind = swipe.outcome.kind === "written" ? swipe.outcome.draft.conceit : swipe.kind;
    const priceLine = `exodus video swipe sheet people ${swipe._id}`;
    let res;
    try {
        res = await deps.get(`${SWIPE_WRITE_PEOPLE_PATH}?${writePeopleQuery(breakdownId, kind)}`);
    }
    catch {
        res = { ok: false, status: 0, data: null };
    }
    if (!res.ok && (res.status === 0 || res.status >= 500 || res.status === 429)) {
        return {
            lines: [
                `No people to pick from were made with this write: its yes carried no --people-max-usd. Whether this kind of ad makes them could not be read. See their price (free): ${priceLine}`,
            ],
            json: { state: "unknown" },
        };
    }
    const people = res.ok && isRecord(res.data) && isRecord(res.data.people) ? res.data.people : null;
    if (people?.makesPeople !== true)
        return null;
    return {
        lines: [`No people to pick from were made with this write: its yes carried no --people-max-usd. See their price (free): ${priceLine}`],
        json: { state: "not-asked" },
    };
}
const writePeopleQuery = (breakdownId, kind) => `breakdownId=${encodeURIComponent(breakdownId)}${kind ? `&kind=${encodeURIComponent(kind)}` : ""}`;
const NONE_WITH_REFUSAL = { lines: ["No people were made, and nothing was paid for them."], json: { state: "none" } };
const peopleSheetPath = (swipeId) => `${SWIPE_SHEET_PATH}?id=${encodeURIComponent(swipeId)}&${SHEET_SOURCES_QUERY}`;
async function untilPeopleMade(swipeId, deps, waitFor, onWait, polls = PEOPLE_MADE_WAIT_POLLS, untilMs = deps.now() + polls * POLL_MS) {
    let waited = false;
    let last;
    const ended = await poll(() => deps.get(peopleSheetPath(swipeId)), (read) => {
        const sheet = read.ok ? sheetOf(read.data, deps.dashboardUrl) : null;
        if (!sheet)
            return { done: null };
        const who = rowOfSheet(sheet.sheet, "who");
        last = who ?? last;
        if (who?.optionsStatus?.making === true && waitFor(who)) {
            if (!waited)
                onWait(who);
            waited = true;
            return null;
        }
        return { done: { sheet: sheet.sheet, who, waited, dashboardUrl: sheet.dashboardUrl } };
    }, polls, deps, untilMs);
    return "done" in ended ? ended : { ...ended, ...(last ? { last } : {}) };
}
function startFilmsLine(who, swipeId) {
    if (!who || !who.options || who.options.length === 0)
        return null;
    const films = startFilmsOf(who);
    if (films === "picked")
        return `The start films person ${who.value}, your pick.`;
    if (films === "recommended")
        return `A start with no pick films person ${who.value}, the recommended one.`;
    const lead = films === "new-from-your-words" ? "The start films" : "A start with no pick films";
    return `${lead} ${castFrom(who)}, not one of these. To film one of them (free): exodus video swipe sheet set ${swipeId} who=<n>`;
}
function startFilmsOf(who) {
    if (typeof who.value === "number")
        return who.from === "you" ? "picked" : "recommended";
    if (typeof who.value === "string")
        return who.from === "you" ? "new-from-your-words" : "new-from-type";
    return "new-from-script";
}
function startFilmsJson(who) {
    return who?.options && who.options.length > 0 ? { recommended: who.recommended ?? null, films: startFilmsOf(who) } : null;
}
function castFrom(who) {
    if (typeof who.value !== "string")
        return "a new person cast from the script's own words about its speaker";
    return who.from === "you" ? "a new person cast from your words on the person row" : "a new person cast from their speaker's type";
}
async function peopleAfterWrite(swipeId, mostUsd, out, deps) {
    const look = `See them: exodus video swipe sheet ${swipeId}`;
    const askLine = `Ask for them (the price first, free): exodus video swipe sheet people ${swipeId}`;
    const ended = await untilPeopleMade(swipeId, deps, () => true, (who) => out.say(`${who.optionsStatus?.sentence ?? "Making the people."} Waiting for them, up to 5 minutes.`));
    if ("timedOut" in ended) {
        const said = ended.last?.optionsStatus?.sentence?.trim();
        return { lines: [said ? `Still not done after 5 minutes: ${said} ${look}` : `The people are still being made. ${look}`], json: { mostUsd, state: "making" } };
    }
    if ("lost" in ended || ended.done === null) {
        return { lines: [`Where the people stand could not be read. ${look}`], json: { mostUsd, state: "unknown" } };
    }
    const status = ended.done.who?.optionsStatus;
    const people = peopleLines(ended.done.sheet);
    const json = { mostUsd, status: status ?? null, people: (ended.done.who?.options ?? []).map(optionForJson) };
    if (!status || status.noneYet) {
        return { lines: ["No people were made with this write, and nothing was paid for them.", askLine], json: { ...json, state: "none" } };
    }
    if (people.length === 0)
        return { lines: [status.sentence, askLine], json: { ...json, state: "failed" } };
    const films = startFilmsLine(ended.done.who, swipeId);
    const pick = typeof ended.done.who?.value === "number" ? [`Pick another (free): exodus video swipe sheet set ${swipeId} who=<n>`] : [];
    return {
        lines: [status.sentence, "People to pick from:", ...people, ...sectionPageLines("See their faces:", ended.done.dashboardUrl), ...(films ? [films] : []), ...pick],
        json: { ...json, state: status.failed ? "failed" : "made", ...(startFilmsJson(ended.done.who) ?? {}) },
    };
}
export async function swipeShowFlow(swipeId, opts, deps) {
    const res = await deps.get(`${SWIPES_PATH}?id=${encodeURIComponent(swipeId)}`);
    if (!res.ok)
        return swipeError(res, opts.json);
    const swipe = isRecord(res.data) && isRecord(res.data.swipe) ? res.data.swipe : null;
    if (!swipe)
        return failed("The server's answer about this swipe could not be read.", opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, swipe })] };
    const sheet = swipe.outcome.kind === "written" && (await holdsSheet(swipe._id, deps));
    return { code: 0, lines: swipeLines(swipe, "show", sheet) };
}
const writtenAt = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
export async function swipeListFlow(opts, deps) {
    const res = await deps.get(SWIPES_PATH);
    if (!res.ok)
        return swipeError(res, opts.json);
    const swipes = isRecord(res.data) && Array.isArray(res.data.swipes) ? res.data.swipes : [];
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, swipes })] };
    if (swipes.length === 0)
        return { code: 0, lines: ["This brand has no swipes yet."] };
    return {
        code: 0,
        lines: swipes.map((row) => {
            const mode = row.source?.sourceKind === "none" ? { label: "your own words, no ad" } : modeOf(row.request.mode);
            const step = row.request.closeness !== undefined ? closenessOf(row.request.closeness) : undefined;
            const ad = row.source?.sourceUrl ?? row.source?.fileName ?? "an ad";
            return [
                row._id,
                ...(typeof row.createdAt === "number" ? [`written ${writtenAt(row.createdAt)}`] : []),
                `${mode.label}${step ? `, ${step.step} ${step.name}` : ""}`,
                ad,
                ...(row.product !== undefined ? [row.product ? `for ${row.product.name}` : "for a product since deleted"] : []),
                ...(row.workflowRunId ? [`run ${row.workflowRunId}`] : []),
                ...(row.outcome?.kind === "refused"
                    ? [`refused, ${typeof row.costUsd === "number" ? `cost ${usd(row.costUsd)}` : "cost unknown"}, nothing started`]
                    : []),
            ].join("  ");
        }),
    };
}
const FROM_WORDS = { you: "from you", "their-ad": "from their ad", kind: "from the kind of ad", recommended: "recommended" };
export { onOwnDashboard };
export function optionForJson(option) {
    const imageUrl = option.imageUrl;
    return {
        id: option.id,
        label: option.label,
        ...(option.pictureUrl || imageUrl ? { hasPicture: true } : {}),
        ...(option.sampleUrl ? { hasSample: true } : {}),
        ...(typeof option.line === "string" ? { line: option.line } : {}),
        ...(option.price
            ? { price: { aboutUsd: option.price.aboutUsd, mostUsd: option.price.mostUsd, title: option.price.title, line: option.price.line } }
            : {}),
    };
}
export function sheetForJson(sheet) {
    return {
        ...sheet,
        sections: sheet.sections.map((section) => ({
            ...section,
            rows: section.rows.map((row) => (Array.isArray(row.options) ? { ...row, options: row.options.map(optionForJson) } : row)),
        })),
    };
}
function sheetOf(data, own = "") {
    if (!isRecord(data) || !isRecord(data.sheet) || !Array.isArray(data.sheet.sections))
        return null;
    return { sheet: data.sheet, dashboardUrl: onOwnDashboard(typeof data.dashboardUrl === "string" ? data.dashboardUrl : "", own) };
}
const LONG_LIST = 20;
function isLongList(row, above) {
    return (row.options?.length ?? 0) > LONG_LIST && ownerOf(row.options ?? [], above) !== null;
}
function ownerOf(options, above) {
    if (!above || typeof above.value !== "string" || above.value === "")
        return null;
    const code = `${above.value}.`;
    if (!options.every((option) => option.id.startsWith(code)))
        return null;
    return above.options?.find((option) => option.id === above.value)?.label ?? above.value;
}
export function personSectionPage(dashboardUrl, section = "person") {
    if (!dashboardUrl)
        return "";
    const hash = dashboardUrl.indexOf("#");
    const link = hash === -1 ? dashboardUrl : dashboardUrl.slice(0, hash);
    const fragment = hash === -1 ? "" : dashboardUrl.slice(hash);
    const query = link.indexOf("?");
    const params = query === -1 ? [] : link.slice(query + 1).split("&").filter((param) => param !== "" && !/^sheet(=|$)/.test(param));
    return `${query === -1 ? link : link.slice(0, query)}?${[...params, `sheet=${section}`].join("&")}${fragment}`;
}
function optionLines(row, above, swipeId) {
    const lines = [];
    if (row.options === null)
        return lines;
    const options = row.options;
    const pictured = options.some((option) => option.pictureUrl || option.sampleUrl);
    if (pictured) {
        for (const option of options)
            lines.push(`    ${option.id}: ${option.label}`);
    }
    else if (isLongList(row, above)) {
        const cost = row.optionsCostUsd ? `, showing them costs ${usd(row.optionsCostUsd)}` : "";
        const owner = ownerOf(options, above);
        lines.push(`    options (${options.length}${cost} of ${owner}; they follow ${above.id}, and a new ${above.id} alone clears a ${row.label.toLowerCase()} you picked):`, ...options.map((option) => `      ${option.id}: ${option.label}`));
    }
    else if (options.some((option) => option.line)) {
        for (const option of options)
            lines.push(`    ${option.id} (${option.label})${option.line ? `: ${option.line}` : ""}`);
    }
    else if (options.length > 0 || !row.optionsStatus) {
        const cost = row.optionsCostUsd ? ` (showing them costs ${usd(row.optionsCostUsd)})` : "";
        const none = above ? `none until ${above.label.toLowerCase().replace(/^the /, "a ")} is set` : "none";
        const shown = options.length > 0 ? options.map((option) => `${option.id} (${option.label})`).join(", ") : none;
        lines.push(`    options${cost}: ${shown}`);
    }
    if (row.optionsStatus?.sentence)
        lines.push(`    ${row.optionsStatus.sentence}`);
    const noneMade = row.optionsStatus && !row.optionsStatus.making && options.length === 0 && (row.optionsStatus.asksLeft ?? 0) > 0;
    if (row.id === "who" && (row.optionsStatus?.noneYet || noneMade))
        lines.push(`    See the price (free): exodus video swipe sheet people ${swipeId}`);
    if (row.id === "songSample" && row.optionsStatus?.noneYet)
        lines.push(`    See the price (free): exodus video swipe sheet samples ${swipeId}`);
    if (row.id === "cast1" && row.optionsStatus?.noneYet)
        lines.push(`    See the price (free): exodus video swipe sheet cast ${swipeId}`);
    if (row.id === "lyric" && !options.some((option) => option.id === "song"))
        lines.push(`    See the price (free): exodus video swipe sheet lyric ${swipeId}`);
    if (row.id === "voice" && row.value === null)
        lines.push(`    List the voices: exodus video swipe sheet voices ${swipeId}`);
    return lines;
}
const SIZE_ROW_CUT_LINE = "The takes are filmed at this size; the app cuts the finished video at 1080x1920.";
export function sheetLines(sheet, dashboardUrl) {
    const { swipeId } = sheet;
    const page = dashboardUrl ? [`The swipe on the dashboard: ${dashboardUrl}`] : [];
    if (sheet.sections.length === 0) {
        const none = sheet.startRefusal ??
            (sheet.kind
                ? `${sheet.kind.label} (${sheet.kind.key}) has no sheet: swipe ${swipeId} has nothing to set.`
                : `Swipe ${swipeId} has no sheet: nothing to set.`);
        return [none, ...(sheet.run ? [`Its video: run ${sheet.run.id}.`] : []), ...page];
    }
    const rows = sheet.sections.flatMap((section) => section.rows);
    const lines = [`The sheet of swipe ${swipeId}${sheet.kind ? `, ${sheet.kind.label} (${sheet.kind.key})` : ""}:`];
    for (const section of sheet.sections) {
        lines.push("", section.label);
        for (const row of section.rows) {
            const long = isLongList(row, section.rows[section.rows.indexOf(row) - 1]);
            const picked = typeof row.value === "number" || long ? row.options?.find((option) => option.id === String(row.value)) : undefined;
            const none = row.none && row.value === row.none.value ? row.none : undefined;
            const named = row.value !== null && typeof row.valueWords === "string" && row.valueWords !== "" ? row.valueWords : undefined;
            const value = row.value === null
                ? "not set"
                : named
                    ? `${row.value} (${named})`
                    : picked
                        ? `${row.value} (${picked.label})`
                        : none
                            ? `${row.value} (${none.label})`
                            : String(row.value);
            lines.push(`  ${row.id}${row.readOnly ? ", read only" : ""}: ${value}`);
            const fromWords = row.from && Object.prototype.hasOwnProperty.call(FROM_WORDS, row.from) ? FROM_WORDS[row.from] : null;
            if (fromWords)
                lines.push(`    ${fromWords}${row.why ? `: ${row.why}` : ""}`);
            else if (row.why)
                lines.push(`    ${row.why}`);
            if (row.id === "size" && row.value !== null)
                lines.push(`    ${SIZE_ROW_CUT_LINE}`);
            lines.push(...optionLines(row, section.rows[section.rows.indexOf(row) - 1], swipeId));
            lines.push(`    ${row.usedBy ? `read by: ${row.usedBy}` : "no step reads it yet"}`);
        }
    }
    const settable = rows.filter((row) => !row.readOnly).map((row) => row.id);
    lines.push("");
    if (settable.length > 0) {
        lines.push(`Change a row (free): exodus video swipe sheet set ${swipeId} <row>=<value>, or <row>= to clear it. Rows you can set: ${settable.join(", ")}.`);
    }
    lines.push(...page, sheet.run
        ? `Its video, run ${sheet.run.id}, keeps the sheet as it was at its start. A change now is for the next video.`
        : "Starting the video copies this sheet into it; a change after the start is for the next video.");
    return lines;
}
export async function swipeSheetReadFlow(swipeId, opts, deps) {
    const res = await deps.get(`${SWIPE_SHEET_PATH}?id=${encodeURIComponent(swipeId)}&${SHEET_SOURCES_QUERY}`);
    if (!res.ok)
        return swipeError(res, opts.json);
    const read = sheetOf(res.data, deps.dashboardUrl);
    if (!read)
        return failed("The server's answer about this sheet could not be read.", opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, sheet: sheetForJson(read.sheet), dashboardUrl: read.dashboardUrl })] };
    const lines = sheetLines(read.sheet, read.dashboardUrl);
    if (read.sheet.sections.length > 0 || read.sheet.startRefusal || !read.sheet.kind)
        return { code: 0, lines };
    const priced = await noSheetPriceLines(swipeId, deps);
    return { code: 0, lines: [lines[0], ...priced, ...lines.slice(1)] };
}
async function noSheetPriceLines(swipeId, deps) {
    try {
        const res = await deps.get(`${SWIPE_SHEET_PRICE_PATH}?id=${encodeURIComponent(swipeId)}`);
        const price = res.ok ? priceOf(res.data)?.price : undefined;
        if (!price?.priced)
            return [];
        const start = `exodus video swipe start ${swipeId}${price.heldBy ? " --again" : ""}`;
        return [
            `The whole video's price: ${pickedPriceLine(price)}.`,
            ...(price.picked.startRefusal ? [`The start refuses it: ${price.picked.startRefusal}`] : []),
            ...refusalLines(price),
            ...(startRefused(price) ? [] : [`${start} says what it buys; on the member's yes, run it with --yes --max-usd ${price.picked.maxUsd.toFixed(2)}.`]),
        ];
    }
    catch {
        return [];
    }
}
export async function swipeSheetSetFlow(swipeId, picks, opts, deps, peopleMaxUsd) {
    const readAgain = `Whether it was saved is not known. Read the sheet again: exodus video swipe sheet ${swipeId}`;
    let res;
    try {
        res = await deps.post(`${SWIPE_SHEET_PATH}?${SHEET_SOURCES_QUERY}`, { swipeId, picks, ...(peopleMaxUsd !== undefined ? { peopleMostUsd: peopleMaxUsd } : {}) });
    }
    catch (err) {
        const error = `The server could not be reached: ${describeFetchFailure(err)}.`;
        return { code: 1, lines: opts.json ? [JSON.stringify({ ok: false, error, saved: "unknown" })] : [error, readAgain] };
    }
    if (!res.ok) {
        if (res.status === 404)
            return swipeError(res, opts.json);
        const error = swipeErrorLine(res);
        const refused = res.status >= 400 && res.status < 500;
        if (opts.json)
            return { code: 1, lines: [JSON.stringify({ ok: false, status: res.status, error, saved: refused ? false : "unknown" })] };
        if (refused && (/Nothing was (set|saved)\.$/.test(error) || /Nothing was set or paid\./.test(error)))
            return { code: 1, lines: [error] };
        return { code: 1, lines: [error, refused ? "Nothing was saved." : readAgain] };
    }
    const read = sheetOf(res.data, deps.dashboardUrl);
    if (!read)
        return failed("The sheet was saved, but the server's answer could not be read: exodus video swipe sheet " + swipeId, opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, saved: true, sheet: sheetForJson(read.sheet), dashboardUrl: read.dashboardUrl })] };
    const set = Object.keys(picks).filter((row) => picks[row] !== null);
    const cleared = Object.keys(picks).filter((row) => picks[row] === null);
    const rowsNow = read.sheet.sections.flatMap((section) => section.rows);
    const backToDefault = (id) => {
        const row = rowsNow.find((candidate) => candidate.id === id);
        return row?.none && row.value !== null && row.from !== "you" ? row : undefined;
    };
    const plainCleared = cleared.filter((id) => !backToDefault(id));
    const said = [
        ...(set.length > 0 ? [`Saved ${set.join(", ")}.`] : []),
        ...(plainCleared.length > 0 ? [`Cleared ${plainCleared.join(", ")}.`] : []),
        ...cleared.flatMap((id) => {
            const row = backToDefault(id);
            return row?.none ? [`Cleared ${id}, so it is back to its default, ${String(row.value)}; for ${row.none.label}, set ${id}=${row.none.value}.`] : [];
        }),
    ];
    if (read.sheet.notice)
        said.push(read.sheet.notice);
    return { code: 0, lines: [said.join(" "), "", ...sheetLines(read.sheet, read.dashboardUrl)] };
}
function priceOf(data, own = "") {
    if (!isRecord(data) || !isRecord(data.price) || typeof data.price.priced !== "boolean")
        return null;
    const price = data.price;
    if (price.priced && (!isRecord(price.picked) || !Array.isArray(price.options)))
        return null;
    return { price, dashboardUrl: onOwnDashboard(typeof data.dashboardUrl === "string" ? data.dashboardUrl : "", own) };
}
const lineUsd = (value) => (Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 ? usd(value) : `$${value.toFixed(3)}`);
function filmWords(row, scriptTakes, song, part) {
    const each = song ? (song.takesPerClip === 2 ? "twice" : `${song.takesPerClip} times`) : "";
    const calls = filmsCalls(song);
    if (song && part && calls)
        return `${row.size}, the first part only: the video calls of the song's first ${part.firstSec} s, each filmed at most ${each}`;
    if (song && part)
        return `${row.size}, the first part only: up to ${part.mostScenes} of ${scriptTakes === 1 ? "1 clip" : `${scriptTakes} clips`}, each filmed at most ${each}`;
    if (song && calls)
        return `${row.size}, about ${calls.about}, up to ${calls.most} video calls, each filmed at most ${each}`;
    if (song)
        return `${row.size}, ${scriptTakes === 1 ? "1 clip" : `${scriptTakes} clips`}, each filmed at most ${each}`;
    if (row.takes === "first" && scriptTakes > 1)
        return `${row.size}, the first take only`;
    return `${row.size}, ${scriptTakes === 1 ? "its one take" : `all ${scriptTakes} takes`}`;
}
function priceWords(row) {
    if ("why" in row)
        return `no price: ${row.why}`;
    return `about ${usd(row.costUsd)}, at most ${usd(row.maxUsd)}${row.startRefusal ? `. The start refuses it: ${row.startRefusal}` : ""}`;
}
function distinctOptions(price) {
    return price.scriptTakes > 1 ? price.options : price.options.filter((row) => row.takes === "all");
}
function cheaperOption(price) {
    return price.options.some((row) => !("why" in row) && !row.startRefusal && row.costUsd < price.picked.costUsd);
}
const isCastFilm = (price) => price.swipeFilmPath === "several-people";
function pickedPriceLine(price) {
    if (isCastFilm(price))
        return `about ${usd(price.picked.costUsd)}, at most ${usd(price.picked.maxUsd)} (a film of several people at ${price.picked.size}, its checks and the film reviewer's looks included)`;
    if (price.part && price.song && !filmsCalls(price.song)) {
        const each = price.song.takesPerClip === 2 ? "twice" : `${price.song.takesPerClip} times`;
        return `about ${usd(price.picked.costUsd)}, at most ${usd(price.picked.maxUsd)} (${price.picked.size}, the first part only: about ${price.part.aboutScenes} of ${price.scriptTakes} clips, up to ${price.part.mostScenes}, each filmed at most ${each}, as the swipe's sheet stands)`;
    }
    return `about ${usd(price.picked.costUsd)}, at most ${usd(price.picked.maxUsd)} (${filmWords(price.picked, price.scriptTakes, price.song, price.part)}, as the swipe's sheet stands)`;
}
function filmsCalls(song) {
    const calls = song?.calls;
    return isRecord(calls) && typeof calls.about === "number" && typeof calls.most === "number" ? calls : null;
}
const drawsScenePictures = (song) => song?.drawsScenePictures !== false;
const hasSceneRedo = (song) => song?.sceneRedo !== false;
function partLines(price) {
    if (!price.part)
        return [];
    const pictures = !drawsScenePictures(price.song) ? "the sheets, the places" : price.part.picturesBeforeStop === "all" ? "every scene's picture" : "the first part's pictures";
    const filmed = filmsCalls(price.song) ? "the video calls" : "the clips";
    return [
        `First part only: this price is the whole song, the look and characters, ${pictures} and ${filmed} of the song's first ${price.part.firstSec} s.`,
        `Then the video waits for your second yes: the rest is priced at that stop and made only when you say yes to it. The whole video at once: about ${usd(price.part.whole.costUsd)}, at most ${usd(price.part.whole.maxUsd)}.`,
        "This video in all never costs more than the whole video's at most, even when the first part's and the rest's figures add up to more.",
        ...(price.part.wholeWhen ? [`If this is ${price.part.wholeWhen}, the first part is the whole video: it is made at this price, with no second yes.`] : []),
    ];
}
function firstPartLine(price) {
    const offer = price.firstPart;
    if (!offer)
        return [];
    if (offer.canStart === "yes") {
        if (price.part)
            return [`The rest, after your second yes: at most ${usd(offer.rest.maxUsd)}, priced again at that stop.`];
        return [
            `Or film the first ${offer.firstSec} s first, free to pick with exodus video swipe sheet set ${price.swipeId} songPart=first: the first yes about ${usd(offer.first.costUsd)}, at most ${usd(offer.first.maxUsd)}${offer.firstChecks ? `, plus about ${usd(offer.firstChecks.aboutUsd)} of checks on Exodus's key` : ""}; the rest at most ${usd(offer.rest.maxUsd)}, priced again at that stop and made only on a second yes. The two yeses together never cost more than the whole video's at most, ${usd(price.picked.maxUsd)}.`,
        ];
    }
    if (offer.canStart === "team-only" && !price.startRefusals.includes(offer.sentence)) {
        return [`First part only, then the rest after a second yes: ${offer.sentence}`];
    }
    return [];
}
function changeLine(price) {
    if (price.song) {
        if (!price.sizeChoices)
            return "This server offers the kind's own size and one pair of song takes for now: 480p and more pairs are not switched on.";
        const sizes = [...new Set(price.options.map((row) => row.size))];
        return `Change it (free): exodus video swipe sheet set ${price.swipeId} videoSize=<${sizes.join(" or ")}> songTakes=<1, 2 or 3>. The start makes what the sheet says then.`;
    }
    if (!price.sizeChoices)
        return "This server offers the kind's own size and every take for now: 480p, 1080p and the first take only are not switched on.";
    const rows = distinctOptions(price);
    const sizes = [...new Set(rows.map((row) => row.size))];
    const takes = [...new Set(rows.map((row) => row.takes))];
    const parts = [`size=<${sizes.join(" or ")}>`, ...(takes.length > 1 ? [`takes=<${takes.join(" or ")}>`] : [])];
    return `Change it (free): exodus video swipe sheet set ${price.swipeId} ${parts.join(" ")}. The start films what the sheet says then.`;
}
const AT_MOST = "At most: every take and every picture ordered twice, and a picture checked before the stop ordered a third time and checked twice, the most the run orders for one storyboard. A change asked for after the takes are filmed, such as a new voice or the storyboard made again, films them again and is paid on top.";
export const CAST_AT_MOST = "At most: this video's cap, which the run never spends past. It counts every picture at the most it is drawn, a look at each picture, scene call and the finished film, the writing of the film's plan, the voice samples, the music bed, the product's label cut, and retakes of what the reviewer fails, worst first: up to 40% of the scene calls, rounded up (at least 1), and at most 2 for any one scene.";
function atMostLine(price) {
    if (price.song)
        return songAtMost(price.song);
    return isCastFilm(price) ? CAST_AT_MOST : AT_MOST;
}
function songAtMost(song) {
    const filmed = filmsCalls(song) ? "every video call" : "every clip";
    const pictures = drawsScenePictures(song) ? ", every scene's picture redrawn once" : ", every picture drawn at most as its line says";
    const redo = hasSceneRedo(song) ? " A Redo you press is priced on its own." : "";
    return `At most: ${filmed} filmed twice${pictures} and the song at its caps, the most the run orders without you pressing anything.${redo}`;
}
export function songStopCommand(why, swipeId) {
    const set = `exodus video swipe sheet set ${swipeId}`;
    const ways = [];
    if (why.startsWith("The song's sound is not chosen yet:")) {
        if (why.includes("pick one of the samples"))
            ways.push(`${set} songSample=<n> picks a sample`);
        if (why.includes("ask for samples"))
            ways.push(`exodus video swipe sheet samples ${swipeId} asks for samples (the price first)`);
        ways.push(`${set} sound=<code> sets the sound`);
    }
    else if (why.startsWith("Your lines are spoken lines and no lyric was made from them:")) {
        if (why.includes("ask for a lyric"))
            ways.push(`exodus video swipe sheet lyric ${swipeId} asks for a lyric (the price first)`);
        ways.push(`${set} lyric=yours has your lines sung as you wrote them`);
    }
    return ways.length > 0 ? `On the command line: ${ways.join("; ")}.` : null;
}
const startRefusalLines = (price) => price.startRefusals.flatMap((why) => {
    const command = songStopCommand(why, price.swipeId);
    return [`The start would be refused now: ${why}`, ...(command ? [command] : [])];
});
const startRefused = (price) => price.startRefusals.length > 0 || !!price.picked.startRefusal;
function refusalLines(price) {
    return [
        ...startRefusalLines(price),
        ...(price.heldBy ? [`This swipe already has a video, run ${price.heldBy}: a start makes a second, paid video only with --again.`] : []),
    ];
}
const PAYER_KEY = new Map([
    ["kie", "your Kie key"],
    ["elevenlabs", "your ElevenLabs key"],
    ["model", "your model key"],
    ["platform", "Exodus's key"],
]);
function linePaidWords(line) {
    const keys = Array.isArray(line.paidBy) ? [...new Set(line.paidBy.map((share) => PAYER_KEY.get(share?.payer)))] : [];
    const on = keys.length > 0 && keys.every((key) => key !== undefined) ? `, on ${keys.join(" and ")}` : "";
    const when = line.beforeStop === true ? ", paid before the storyboard stop" : line.beforeStop === false ? ", paid after the storyboard stop" : "";
    return on + when;
}
function lineWords(line) {
    return `  ${line.what}: ${line.maxUsd !== undefined ? `about ${lineUsd(line.usd)}, at most ${lineUsd(line.maxUsd)}` : lineUsd(line.usd)}${linePaidWords(line)}`;
}
function checksLines(price) {
    const checks = price.song?.checks;
    return isRecord(checks) && typeof checks.what === "string" && typeof checks.aboutUsd === "number" ? [`${checks.what}: about ${usd(checks.aboutUsd)}.`] : [];
}
function sizeLines(price) {
    if (!price.sizeChoices)
        return [];
    const sizeLine = price.song?.sizeLine;
    if (typeof sizeLine === "string" && sizeLine) {
        const apart = distinctOptions(price).filter((row) => "why" in row || row.startRefusal);
        return [sizeLine, ...apart.map((row) => `  ${filmWords(row, price.scriptTakes, price.song, price.part)}: ${priceWords(row)}`), ""];
    }
    return ["Each size:", ...distinctOptions(price).map((row) => `  ${filmWords(row, price.scriptTakes, price.song, price.part)}: ${priceWords(row)}`), ""];
}
export function priceLines(price, dashboardUrl) {
    const page = dashboardUrl ? [`The swipe on the dashboard: ${dashboardUrl}`] : [];
    if (!price.priced)
        return [`No price for the video of swipe ${price.swipeId}: ${price.why}`, ...page];
    const lines = [
        `The video of swipe ${price.swipeId}${price.kind ? `, ${price.kind.label} (${price.kind.key})` : ""}, before the yes:`,
        `Price: ${pickedPriceLine(price)}.`,
        ...partLines(price),
        ...firstPartLine(price),
        ...(price.picked.startRefusal ? [`The start refuses it: ${price.picked.startRefusal}`] : []),
        ...price.picked.lines.map(lineWords),
        ...checksLines(price),
        "",
        ...sizeLines(price),
        ...price.notes,
        price.leavesOut,
        atMostLine(price),
        ...refusalLines(price),
        ...(isCastFilm(price) ? [] : [changeLine(price)]),
        ...page,
    ];
    return lines.filter((line, i) => !(line === "" && lines[i - 1] === ""));
}
export async function swipeSheetPriceFlow(swipeId, opts, deps) {
    const res = await deps.get(`${SWIPE_SHEET_PRICE_PATH}?id=${encodeURIComponent(swipeId)}`);
    if (!res.ok)
        return swipeError(res, opts.json);
    const read = priceOf(res.data, deps.dashboardUrl);
    if (!read)
        return failed("The server's answer about this price could not be read.", opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, ...read })] };
    return { code: 0, lines: priceLines(read.price, read.dashboardUrl) };
}
export const SONG_WHO_PAYS = "Who pays: the song, the pictures and the clips on your own Kie key, and the song's takes are heard on your ElevenLabs key. The text calls that plan the storyboard and write each picture and clip are on your model key: they are not in the price, and no number is shown for them.";
function beforeStopParts(price) {
    const lines = price.picked.lines;
    if (lines.length === 0 || !lines.every((line) => typeof line.beforeStop === "boolean"))
        return null;
    const before = lines.filter((line) => line.beforeStop === true);
    if (before.length === 0 || !before.every((line) => typeof line.maxUsd === "number"))
        return null;
    return before.map((line) => ({ name: lineName(line.what), maxUsd: line.maxUsd }));
}
function lineName(what) {
    const head = what.split(":")[0];
    return head.charAt(0).toLowerCase() + head.slice(1);
}
const SONG_REVIEW_FIRST = "A storyboard held for a review first gets its song after that approval instead.";
function songStartedStopLines(price) {
    const lines = price.picked.lines;
    const says = lines.length > 0 && lines.every((line) => typeof line.beforeStop === "boolean");
    const before = says ? lines.filter((line) => line.beforeStop === true).map((line) => lineName(line.what)) : [];
    const after = says ? lines.filter((line) => line.beforeStop === false).map((line) => lineName(line.what)) : [];
    const stop = before.length > 0 && after.length > 0
        ? `It stops at the storyboard for the member's yes. Bought before it: ${before.join("; ")}. Bought only after that yes: ${after.join("; ")}.`
        : `It stops at the storyboard for the member's yes. ${filmsCalls(price.song) ? "The video calls are" : "The clips are"} bought only after that yes.`;
    const second = price.part
        ? [`After the first part's ${filmsCalls(price.song) ? "video calls" : "clips"} it waits again, for the member's second yes, which that stop prices, unless the song is short enough that the first part is the whole video.`]
        : [];
    return [stop, ...second, SONG_REVIEW_FIRST];
}
const SONG_CHECK = "(a take with every line sung, else the take that sang the most when it sang at least 85% of the lines)";
const SONG_TOO_FEW_LINES = "When no take sang at least 85% of the lines, the run stops at its song and no clip is made; what was made by then is paid.";
const SONG_STATUS_SAYS = "exodus video status says if the song came out as another kind of music than the sheet's, and which lines a kept take missed.";
function songStartLines(price, step) {
    if (!isRecord(price.song))
        return [];
    const most = usd(price.picked.maxUsd);
    const known = beforeStopParts(price);
    const firstMost = known ? Math.round(known.reduce((sum, part) => sum + part.maxUsd * 100, 0)) / 100 : null;
    const detail = known && `${known.map((part) => `${part.name} ${usd(part.maxUsd)}`).join(", ")}, by the price's own lines; the checks are apart, on Exodus's key`;
    const upTo = known ? `at most ${usd(firstMost)} of the ${most}` : null;
    const pictures = drawsScenePictures(price.song) ? "the scene pictures" : "the sheets and the places";
    const ownLines = drawsScenePictures(price.song) ? "the song's, the scenes' pictures' and the look's" : "the song's, the look's, the sheets' and the places'";
    const filmed = filmsCalls(price.song) ? "the video calls" : "the clips";
    const lines = price.part
        ? [`It buys: the first part only, ${pickedPriceLine(price)}.`, ...partLines(price)]
        : [`It buys: the whole sung video, ${pickedPriceLine(price)}.`];
    if (step === "start-one-shot") {
        lines.push(`With --one-shot nothing waits for you: the song, which the run checks by itself ${SONG_CHECK}, ${drawsScenePictures(price.song) ? "the scene pictures" : "the sheets, the places"} and ${filmed} follow with no stop, and the whole price can be spent.`, `Leave it off to stop at the storyboard first: up to there the song and the pictures are made, ${upTo ? `${upTo} (${detail})` : `for which the price's own lines are ${ownLines}`}, and ${SONG_STATUS_SAYS}`);
        return lines;
    }
    lines.push(`Before you approve anything: the song, which the run checks by itself ${SONG_CHECK}, and ${pictures}; the run stops at the storyboard. ${upTo ? `This part can cost ${upTo}: ${detail}.` : `For this part, the price's own lines are ${ownLines}.`} ${SONG_TOO_FEW_LINES}`, price.part
        ? `Only after you approve the storyboard: the first part's ${filmsCalls(price.song) ? "video calls" : "clips"}. Then the run waits after the first part for your second yes, which the stop prices, unless the song is short enough that the first part is the whole video. At the storyboard, ${SONG_STATUS_SAYS}`
        : `Only after you approve the storyboard: ${filmed} and their checks. At the storyboard, ${SONG_STATUS_SAYS}`, SONG_REVIEW_FIRST);
    return lines;
}
async function startNeedsYes(swipeId, step, json, again, choice, deps) {
    let price = null;
    try {
        const res = await deps.get(`${SWIPE_SHEET_PRICE_PATH}?id=${encodeURIComponent(swipeId)}`);
        price = res.ok ? (priceOf(res.data)?.price ?? null) : null;
    }
    catch {
        price = null;
    }
    if (!price?.priced)
        return needsYesResult(step, json, choice);
    if (price.part && step === "start-one-shot") {
        const refused = "With --one-shot this start would be refused: a first part stops after its clips for your second yes, and a run in one go never stops.";
        const wayOn = `Leave --one-shot off to make the first part and wait at its stop, or film the whole song in one go: exodus video swipe sheet set ${swipeId} songPart=whole.`;
        if (json)
            return { code: 0, lines: [JSON.stringify({ ok: false, refused, wayOn, startRefusals: price.startRefusals })] };
        return {
            code: 0,
            lines: [
                "This step costs money, so nothing was sent.",
                ...choice,
                refused,
                wayOn,
                ...startRefusalLines(price),
            ],
        };
    }
    const { buys, paidBy } = PAID[step];
    if (json)
        return { code: 0, lines: [JSON.stringify({ ok: false, needsYes: true, buys, paidBy, price })] };
    const before = price.picked.lines.filter((line) => line.beforeStop === true);
    const when = step === "start-one-shot"
        ? "paid from the start: the whole video is made with no stop"
        : isCastFilm(price)
            ? "the writing of the film's plan and its pictures paid before the run stops at the storyboard, the rest once the storyboard is approved"
            : before.length > 0
                ? `paid once the storyboard is approved, but for ${listedWords(before.map((line) => `${line.what.charAt(0).toLowerCase()}${line.what.slice(1)} (${lineUsd(line.usd)})`))}, made before the run stops there`
                : "paid once the storyboard is approved: the run stops there first";
    return {
        code: 0,
        lines: [
            "This step costs money, so nothing was sent.",
            ...choice,
            ...(price.song
                ? [...songStartLines(price, step), SONG_WHO_PAYS, ...checksLines(price)]
                : [`It buys: ${buys}`, `Who pays: ${paidBy}`, `The whole video's price: ${pickedPriceLine(price)}, ${when}.`]),
            ...(price.picked.startRefusal ? [`The start refuses it: ${price.picked.startRefusal}`] : []),
            ...(price.song ? [] : [price.leavesOut]),
            atMostLine(price),
            ...startRefusalLines(price),
            ...(price.heldBy && !again ? [`This swipe already has a video, run ${price.heldBy}: this start is refused, and a second, paid video needs --again.`] : []),
            ...(cheaperOption(price) ? [`For less, set the sheet first (free): exodus video swipe sheet price ${swipeId} lists each size.`] : []),
            ...(startRefused(price) ? [] : [`Ask the member. On their yes, run the same command with --yes --max-usd ${price.picked.maxUsd.toFixed(2)}: the start is refused if it can now cost more.`]),
        ],
    };
}
function optionsAnswerOf(data, own = "") {
    const read = sheetOf(data, own);
    if (!read || !isRecord(data) || (data.row !== "who" && data.row !== "voice"))
        return null;
    return { ...data, sheet: read.sheet, dashboardUrl: read.dashboardUrl };
}
const rowOfSheet = (sheet, id) => sheet.sections.flatMap((section) => section.rows).find((row) => row.id === id);
function peopleLines(sheet) {
    const row = rowOfSheet(sheet, "who");
    return (row?.options ?? []).map((option) => `  ${option.id}: ${option.label}`);
}
export function sectionPageLines(lead, dashboardUrl, section) {
    const page = personSectionPage(dashboardUrl, section);
    return page ? [`${lead} ${page}`] : [];
}
const PEOPLE_WAIT_POLLS = (45 * 60_000) / POLL_MS;
const mostShown = (mostUsd) => (Math.ceil(Math.round(mostUsd * 100_000) / 1000) / 100).toFixed(2);
export async function swipeSheetPeopleFlow(swipeId, count, maxUsd, opts, deps) {
    const again = `exodus video swipe sheet people ${swipeId}${count !== null ? ` --count ${count}` : ""}`;
    let res;
    try {
        res = await deps.post(`${SWIPE_SHEET_OPTIONS_PATH}?${SHEET_SOURCES_QUERY}`, {
            swipeId,
            row: "who",
            ...(count !== null ? { count } : {}),
            ...(opts.yes ? { yes: true } : {}),
            ...(maxUsd !== null ? { mostUsd: maxUsd } : {}),
        });
    }
    catch (err) {
        const error = `The server could not be reached: ${describeFetchFailure(err)}.`;
        const look = opts.yes ? `Whether they are being made is not known. Read the sheet before asking again: exodus video swipe sheet ${swipeId}` : "Nothing was made.";
        return { code: 1, lines: opts.json ? [JSON.stringify({ ok: false, error, started: opts.yes ? "unknown" : false })] : [error, look] };
    }
    if (!res.ok) {
        if (res.status === 404)
            return swipeError(res, opts.json);
        const error = swipeErrorLine(res);
        const refused = res.status >= 400 && res.status < 500;
        const look = refused ? "Nothing was made." : `Whether they are being made is not known. Read the sheet before asking again: exodus video swipe sheet ${swipeId}`;
        return { code: 1, lines: opts.json ? [JSON.stringify({ ok: false, status: res.status, error, started: refused ? false : "unknown" })] : [error, look] };
    }
    const answer = optionsAnswerOf(res.data, deps.dashboardUrl);
    if (!answer?.price)
        return failed(`The server's answer about these people could not be read. Read the sheet: exodus video swipe sheet ${swipeId}`, opts.json);
    if (!answer.started) {
        if (opts.json)
            return { code: 0, lines: [JSON.stringify({ ok: true, started: false, price: answer.price, refusal: answer.refusal ?? null })] };
        const most = mostShown(answer.price.mostUsd);
        const next = answer.refusal
            ? [answer.refusal]
            : [`Make them (paid, on your keys, at most $${most}): ${again} --yes --max-usd ${most}`];
        return { code: 0, lines: [...answer.price.lines, "Nothing was made or paid yet.", ...next] };
    }
    const ids = answer.ids ?? [];
    const head = [
        `Making ${ids.length === 1 ? "1 new person" : `${ids.length} new people`}, numbers ${ids.join(", ")}, at most $${mostShown(answer.price.mostUsd)} on your keys.`,
    ];
    if (!opts.wait) {
        const lines = [...head, `See them as they are made: exodus video swipe sheet ${swipeId}`, `Pick one: exodus video swipe sheet set ${swipeId} who=<n>`];
        return { code: 0, lines: opts.json ? [JSON.stringify({ ok: true, started: true, ids, price: answer.price, sheet: sheetForJson(answer.sheet), dashboardUrl: answer.dashboardUrl })] : lines };
    }
    const out = progress(opts);
    for (const line of head)
        out.say(line);
    const ended = await poll(() => deps.get(`${SWIPE_SHEET_PATH}?id=${encodeURIComponent(swipeId)}&${SHEET_SOURCES_QUERY}`), (read) => {
        if (!read.ok)
            return { done: { refused: read } };
        const sheet = sheetOf(read.data, deps.dashboardUrl);
        if (!sheet)
            return null;
        return rowOfSheet(sheet.sheet, "who")?.optionsStatus?.making === true ? null : { done: sheet };
    }, PEOPLE_WAIT_POLLS, deps);
    const stillGoing = `They may still be made: exodus video swipe sheet ${swipeId}`;
    if ("lost" in ended)
        return failed(`${LOST} ${stillGoing}`, opts.json);
    if ("timedOut" in ended)
        return failed(`The people are still being made. ${stillGoing}`, opts.json);
    if ("refused" in ended.done)
        return waitRefused(ended.done.refused, stillGoing, opts.json);
    const { sheet, dashboardUrl } = ended.done;
    const status = rowOfSheet(sheet, "who")?.optionsStatus;
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, started: true, ids, status: status ?? null, sheet: sheetForJson(sheet), dashboardUrl })] };
    const people = peopleLines(sheet);
    return {
        code: status?.failed ? 1 : 0,
        lines: [
            ...out.kept,
            ...(status?.sentence ? [status.sentence] : []),
            ...(people.length > 0
                ? ["People to pick from:", ...people, ...sectionPageLines("See their faces:", dashboardUrl), `Pick one: exodus video swipe sheet set ${swipeId} who=<n>`]
                : []),
        ],
    };
}
export const CUTAWAYS_NO_QUOTE_CODE = "CUTAWAYS_NO_QUOTE";
export const CUTAWAYS_NO_QUOTE_MARK = "so its start needs the price you saw";
export const batchOwnLookNoQuote = (swipeId) => `Swipe ${swipeId} has b-roll, inserts or overlays (in development, untested), and the sheet asks for a different look than ` +
    "the swipe's. Its price can be read only in the swipe's look, and the server starts such a video only with its price, so " +
    `nothing was started. Start it by itself, in the swipe's look, which shows its price first: exodus video swipe start ${swipeId}`;
async function batchQuoteOf(swipeId, swipe, style, deps) {
    if (style !== undefined && swipe.outcome.kind === "written" && style !== swipe.outcome.draft.style)
        return { ownLook: true };
    const cannot = (why) => {
        const said = why.replace(/\s*\n\s*/g, " ").trim();
        return {
            problem: `Swipe ${swipeId}'s price could not be read before its start, so nothing was sent: ${/[.!?]$/.test(said) ? said : `${said}.`} Run the sheet again to try it; if it keeps failing, start it on its own: exodus video swipe start ${swipeId}`,
        };
    };
    try {
        const res = await deps.get(`${SWIPE_SHEET_PRICE_PATH}?id=${encodeURIComponent(swipeId)}`);
        if (missingRouteLine(res, "exodus video swipe sheet price"))
            return {};
        if (!res.ok)
            return cannot(formatApiError(res));
        const read = priceOf(res.data);
        if (!read)
            return cannot("the server's answer could not be read");
        if (!read.price.priced)
            return {};
        const most = read.price.picked.maxUsd;
        if (typeof most !== "number" || !Number.isFinite(most) || most < 0)
            return cannot("the server's answer gave no most in dollars");
        return { maxUsd: most };
    }
    catch (err) {
        return cannot(`the server could not be reached: ${describeFetchFailure(err)}`);
    }
}
async function maxUsdUnsupported(swipeId, maxUsd, deps) {
    const cannot = `so it can't hold this start to ${usd(maxUsd)}, and nothing was started.`;
    try {
        const res = await deps.get(`${SWIPE_SHEET_PRICE_PATH}?id=${encodeURIComponent(swipeId)}`);
        if (missingRouteLine(res, "exodus video swipe start --max-usd"))
            return { unheld: `This server has no price before the yes, ${cannot}`, price: null };
        return { unheld: null, price: res.ok ? (priceOf(res.data)?.price ?? null) : null };
    }
    catch {
        return { unheld: `The server could not be asked whether it holds a start to a price, ${cannot}`, price: null };
    }
}
function recommendedVoiceLines(row) {
    const labelOf = (id) => row.options?.find((option) => option.id === id)?.label ?? id;
    if (row.from === "recommended" && typeof row.value === "number") {
        return [`Recommended: ${row.value} (${labelOf(String(row.value))}).${row.why ? ` ${row.why}` : ""} A start with no pick films it.`];
    }
    if (row.recommended !== undefined && row.from === "you" && row.value !== null) {
        const picked = String(row.value) === row.recommended ? "You picked it, so a start films it." : `You picked ${row.value}, so a start films your pick.`;
        return [`Recommended: ${row.recommended} (${labelOf(row.recommended)}). ${picked}`];
    }
    return row.value === null && row.why ? [row.why] : [];
}
export async function swipeSheetVoicesFlow(swipeId, opts, deps) {
    const res = await deps.post(`${SWIPE_SHEET_OPTIONS_PATH}?${SHEET_SOURCES_QUERY}`, { swipeId, row: "voice" });
    if (!res.ok)
        return swipeError(res, opts.json);
    const answer = optionsAnswerOf(res.data, deps.dashboardUrl);
    if (!answer)
        return failed(`The server's answer about the voices could not be read. Read the sheet: exodus video swipe sheet ${swipeId}`, opts.json);
    const row = rowOfSheet(answer.sheet, "voice");
    if (opts.json) {
        const voices = (row?.options ?? []).map(optionForJson);
        return { code: 0, lines: [JSON.stringify({ ok: true, voices, status: row?.optionsStatus ?? null, sheet: sheetForJson(answer.sheet), dashboardUrl: answer.dashboardUrl })] };
    }
    const voices = (row?.options ?? []).map((option) => `  ${option.id}: ${option.label}`);
    return {
        code: 0,
        lines: [
            ...(row?.optionsStatus?.sentence ? [row.optionsStatus.sentence] : []),
            ...voices,
            ...(voices.length > 0 ? sectionPageLines("Hear them:", answer.dashboardUrl) : []),
            ...(row ? recommendedVoiceLines(row) : []),
            ...(voices.length > 0 ? [`Pick one (free): exodus video swipe sheet set ${swipeId} voice=<n>. The video is then filmed in that voice.`] : []),
        ],
    };
}
const SHEET_LYRIC_LINE = "exodus video swipe sheet lyric <swipeId> [--yes --max-usd <n>] [--json]";
function planSheetLyric(given, occurrences, opts, typedFlag) {
    const usage = (line) => ({ kind: "usage", line });
    const other = typedFlag([...FIND_PAID_FLAGS.filter((flag) => flag !== "yes"), ...FIND_OTHER_FLAGS.filter((flag) => flag !== "max-usd"), "brand", "limit", "count"]);
    if (other)
        return usage(`video swipe sheet lyric takes no --${other}. Its flags: --yes, --max-usd, --json.`);
    const [, swipeId, ...extra] = given;
    if (!swipeId)
        return usage(`video swipe sheet lyric needs a swipe id: ${SHEET_LYRIC_LINE}`);
    if (extra.length > 0)
        return usage(`video swipe sheet lyric takes one swipe id (got "${extra[0]}"): ${SHEET_LYRIC_LINE}`);
    const most = occurrences.filter((o) => o.flag === "max-usd").at(-1);
    const maxUsd = most?.value !== undefined && /^\d+(\.\d+)?$/.test(most.value.trim()) ? Number(most.value.trim()) : most ? Number.NaN : null;
    if (maxUsd !== null && !Number.isFinite(maxUsd))
        return usage(`video swipe sheet lyric --max-usd takes the price's most in dollars, such as 0.42 (got "${most?.value ?? ""}").`);
    if (opts.yes && maxUsd === null)
        return usage("video swipe sheet lyric --yes needs --max-usd <n>, the most the price said. Run it without --yes first to read the price.");
    if (maxUsd !== null && !opts.yes)
        return usage("video swipe sheet lyric --max-usd goes with --yes, after the price.");
    return { kind: "sheet-lyric", swipeId, maxUsd, opts };
}
function lyricAnswerOf(data) {
    const read = sheetOf(data);
    if (!read || !isRecord(data) || data.row !== "lyric" || !isRecord(data.price) || typeof data.price.mostUsd !== "number")
        return null;
    return { ...data, sheet: read.sheet, dashboardUrl: read.dashboardUrl };
}
export const LYRIC_LEFT_OUT_WHY_UNKNOWN = "Why it was left out was not kept for this lyric, made before reasons were kept. Your own lines say it.";
function lyricLines(made) {
    return [
        `The lyric, in the shape ${made.shapeName}:`,
        ...made.lines.map((line, i) => `  ${String(i + 1).padStart(2)}  ${line}`),
        `Its parts: ${made.parts}`,
        ...(made.addedWhy ? [made.addedWhy] : []),
        ...(made.longerWhy ? [made.longerWhy] : []),
        ...(made.leftOut.length > 0 ? [`Left out of your script: ${made.leftOut.join("; ")}`, `  ${made.leftOutWhy ?? LYRIC_LEFT_OUT_WHY_UNKNOWN}`] : []),
    ];
}
export async function swipeSheetLyricFlow(swipeId, maxUsd, opts, deps) {
    let res;
    try {
        res = await deps.post(`${SWIPE_SHEET_LYRIC_PATH}?${SHEET_SOURCES_QUERY}`, { swipeId, ...(opts.yes ? { yes: true } : {}), ...(maxUsd !== null ? { mostUsd: maxUsd } : {}) });
    }
    catch (err) {
        const error = `The server could not be reached: ${describeFetchFailure(err)}.`;
        const look = opts.yes ? `Whether a lyric was written is not known. Read it before asking again: exodus video swipe sheet lyric ${swipeId}` : "Nothing was written.";
        return { code: 1, lines: opts.json ? [JSON.stringify({ ok: false, error, asked: opts.yes ? "unknown" : false })] : [error, look] };
    }
    if (!res.ok)
        return swipeError(res, opts.json);
    const answer = lyricAnswerOf(res.data);
    if (!answer)
        return failed(`The server's answer about the lyric could not be read. Read it again: exodus video swipe sheet lyric ${swipeId}`, opts.json);
    if (opts.json) {
        const { sheet, dashboardUrl, ...rest } = answer;
        return { code: answer.asked && !answer.made ? 1 : 0, lines: [JSON.stringify({ ok: !(answer.asked && !answer.made), ...rest, sheet: sheetForJson(sheet), dashboardUrl })] };
    }
    const set = `exodus video swipe sheet set ${swipeId}`;
    const hint = !answer.made && !answer.sung
        ? []
        : !answer.sung
            ? [`Sing it (free): ${set} lyric=song`]
            : answer.made && answer.made.ask !== answer.sung.ask
                ? [`Sing the newer one (free): ${set} lyric=song`]
                : [`Sing your own lines again (free): ${set} lyric=yours`];
    const sing = answer.made || answer.sung || answer.sentence ? [answer.singing, ...hint] : [];
    if (!answer.asked) {
        const most = mostShown(answer.price.mostUsd);
        const next = answer.refusal ? [answer.refusal] : [`Write it (paid, on your model key, at most $${most}): exodus video swipe sheet lyric ${swipeId} --yes --max-usd ${most}`];
        const paid = answer.spent ? [answer.spent, "This read wrote and paid nothing."] : ["Nothing was written or paid yet."];
        return {
            code: 0,
            lines: [...(answer.made ? lyricLines(answer.made) : []), ...(answer.sentence ? [answer.sentence] : []), ...sing, answer.price.sentence, ...paid, ...next],
        };
    }
    const cost = answer.costUsd !== null ? [`It cost ${answer.costIsBound ? "at most " : ""}$${mostShown(answer.costUsd)} on your model key.`] : [];
    if (!answer.made)
        return { code: 1, lines: [answer.sentence ?? "No lyric was kept.", ...cost, ...sing] };
    return { code: 0, lines: [...lyricLines(answer.made), ...cost, ...sing] };
}
const OWN_LINE = "exodus video swipe new --kind <kind> --product <id> --script <file> [--yes] [--json]";
function planOwn(rest, value, opts, occurrences) {
    const usage = (line) => ({ kind: "usage", line });
    const own = new Set(["kind", "product", "script", "yes", "json", "wait"]);
    const other = occurrences.map((o) => o.flag.replace(/^no-/, "")).find((flag) => !own.has(flag) && [...FIND_PAID_FLAGS, ...FIND_OTHER_FLAGS, "brand", "limit", "count"].includes(flag));
    if (other)
        return usage(`video swipe new takes no --${other}. Its flags: --kind, --product, --script, --yes, --json.`);
    if (rest[1] !== undefined)
        return usage(`video swipe new takes no id (got "${rest[1]}"): ${OWN_LINE}`);
    const kind = value("kind");
    const productId = value("product");
    const scriptFile = value("script");
    if (!kind || !productId || !scriptFile) {
        const missing = [!kind ? "--kind <kind>" : null, !productId ? "--product <id>" : null, !scriptFile ? "--script <file>" : null].filter(Boolean).join(", ");
        return usage(`video swipe new needs ${missing}: ${OWN_LINE}`);
    }
    if (opts.wait)
        return usage("video swipe new writes at once and takes no --wait.");
    return { kind: "new", ask: { kind: kind.trim(), productId: productId.trim(), scriptFile: scriptFile.trim() }, opts };
}
export async function swipeOwnFlow(ask, opts, deps) {
    let script;
    try {
        script = deps.readFile(ask.scriptFile);
    }
    catch {
        return failed(`Can't read --script ${ask.scriptFile}. Check the path.`, opts.json);
    }
    if (!script.trim())
        return failed(`--script ${ask.scriptFile} is empty.`, opts.json);
    const res = await deps.post(SWIPES_OWN_PATH, { kind: ask.kind, productId: ask.productId, script, ...(opts.yes ? { yes: true } : {}) });
    if (!res.ok)
        return swipeError(res, opts.json);
    const answer = isRecord(res.data) ? res.data : {};
    if (opts.json)
        return { code: 0, lines: [JSON.stringify({ ok: true, ...answer })] };
    if (answer.written !== true) {
        const again = `exodus video swipe new --kind ${ask.kind} --product ${ask.productId} --script ${ask.scriptFile} --yes`;
        return {
            code: 0,
            lines: [String(answer.free ?? "Writing your own words as a swipe is free."), ...(typeof answer.partsNote === "string" ? [answer.partsNote] : []), `Write it (free): ${again}`],
        };
    }
    const id = String(answer.swipeId);
    const count = typeof answer.lines === "number" ? answer.lines : 0;
    const page = typeof answer.dashboardUrl === "string" ? ` On the dashboard: ${answer.dashboardUrl}` : " It is set and started from the CLI for now: the dashboard does not open a swipe of your own words yet.";
    return {
        code: 0,
        lines: [
            `${answer.again === true ? "Already written" : "Written"}: swipe ${id}, your own words (${count} ${count === 1 ? "line" : "lines"}), with no ad.${page}`,
            `1. The song's shape (free): see the 26 on its sheet, exodus video swipe sheet ${id}, then pick one, exodus video swipe sheet set ${id} lyricShape=<shape>; or let the lyric ask pick it (one more call in its price).`,
            `2. A lyric of your lines (paid, its price first): exodus video swipe sheet lyric ${id}`,
            `3. ${sheetStartLine({ _id: id, workflowRunId: typeof answer.workflowRunId === "string" ? answer.workflowRunId : null })}`,
            ...(typeof answer.partsNote === "string" ? [answer.partsNote] : []),
        ],
    };
}
function ownReadLines(breakdownId) {
    return [
        `Breakdown ${breakdownId}: your own words, not an ad. No ad was read, so it has no steps and no template.`,
        "Its swipe is listed as your own words: exodus video swipe list. Set it on its sheet: exodus video swipe sheet <swipeId>.",
    ];
}
async function peopleBeforeStart(swipeId, opts, deps, read) {
    const first = read !== undefined ? read : await readSheetForStart(swipeId, deps);
    const who = first ? rowOfSheet(first.sheet, "who") : undefined;
    if (!who)
        return null;
    if (!who.optionsStatus?.making || who.from === "you") {
        const films = startFilmsLine(who, swipeId);
        return films ? { lines: [films], stillMaking: false, waited: false, who } : null;
    }
    const aged = typeof who.optionsStatus.makingForMs === "number";
    const leftMs = PEOPLE_MADE_WAIT_MS - (aged ? Math.max(0, who.optionsStatus.makingForMs ?? 0) : 0);
    if (leftMs <= 0)
        return { lines: [goesOnLine(who, aged)], stillMaking: true, waited: false, who };
    const out = progress(opts);
    out.say(checksOnly(who, aged)
        ? "The pictures of the people to pick from are being checked for this swipe. The start waits for the check, until 5 minutes after it started, so a start with no pick films the one it recommends."
        : `People to pick from are being made for this swipe. The start waits for them, ${aged ? "until 5 minutes after they were asked for" : "up to 5 minutes"}, so a start with no pick films the one a check of their faces recommends.`);
    const ended = await untilPeopleMade(swipeId, deps, (row) => row.from !== "you", () => undefined, Math.ceil(leftMs / POLL_MS), deps.now() + leftMs);
    if ("timedOut" in ended || "lost" in ended || ended.done === null) {
        const last = ("timedOut" in ended || "lost" in ended ? ended.last : undefined) ?? who;
        const why = "timedOut" in ended ? undefined : "Where the people stand could not be read";
        return { lines: [...out.kept, goesOnLine(last, aged, why)], stillMaking: true, waited: true, who: last };
    }
    const sentence = ended.done.who?.optionsStatus?.sentence;
    const films = startFilmsLine(ended.done.who, swipeId);
    return { lines: [...out.kept, ...(sentence ? [sentence] : []), ...(films ? [films] : [])], stillMaking: false, waited: true, who: ended.done.who };
}
const PEOPLE_MADE_WAIT_MS = 5 * 60_000;
async function readSheetForStart(swipeId, deps) {
    try {
        const res = await deps.get(peopleSheetPath(swipeId));
        return res.ok ? sheetOf(res.data) : null;
    }
    catch {
        return null;
    }
}
export const ANIMAL_WAIT_LINE = "The animal the script puts in the picture is being found and drawn for this swipe. The start waits for it, until 5 minutes after the write asked for it, so the video films the one on the sheet and does not pay to find and draw it again.";
export const ANIMAL_GOES_ON_LINE = "The animal is still being found or drawn 5 minutes after the write asked for it, so the start goes on: the video looks for an animal in the script itself and draws one when it finds one.";
async function animalBeforeStart(swipeId, first, opts, deps) {
    const animal = first ? rowOfSheet(first.sheet, "animal") : undefined;
    if (animal?.optionsStatus?.making !== true)
        return { sheet: first, lines: [] };
    const out = progress(opts);
    const leftMs = PEOPLE_MADE_WAIT_MS - Math.max(0, animal.optionsStatus.makingForMs ?? 0);
    if (leftMs <= 0) {
        out.say(ANIMAL_GOES_ON_LINE);
        return { sheet: first, lines: out.kept };
    }
    out.say(ANIMAL_WAIT_LINE);
    let last = first;
    const ended = await poll(() => deps.get(peopleSheetPath(swipeId)), (res) => {
        const sheet = res.ok ? sheetOf(res.data) : null;
        if (!sheet)
            return { done: false };
        last = sheet;
        return rowOfSheet(sheet.sheet, "animal")?.optionsStatus?.making === true ? null : { done: true };
    }, Math.ceil(leftMs / POLL_MS), deps, deps.now() + leftMs);
    if (!("done" in ended) || !ended.done)
        out.say(ANIMAL_GOES_ON_LINE);
    return { sheet: last, lines: out.kept };
}
const checksOnly = (who, aged) => aged && who.optionsStatus?.making === true && typeof who.optionsStatus.count !== "number";
function goesOnLine(who, aged, why) {
    const checking = checksOnly(who, aged);
    why ??= checking
        ? "The check of their pictures is still running 5 minutes after it started"
        : aged
            ? "The people are still being made 5 minutes after they were asked for"
            : "The people are still being made after 5 minutes";
    const films = typeof who.value === "number"
        ? who.from === "you"
            ? `it films person ${who.value}, your pick`
            : `it films person ${who.value}, the recommended one`
        : `it films ${castFrom(who)}, not one of ${checking ? "these" : "the people being made"}`;
    return `${why}, so the start goes on with the sheet as it stands now: ${films}. They stay on the sheet for a next video.`;
}
function withPeopleWait(result, people, json) {
    if (!json)
        return { ...result, lines: [...people.lines, ...result.lines] };
    if (result.lines.length !== 1)
        return result;
    const films = startFilmsJson(people.who);
    try {
        const answer = JSON.parse(result.lines[0]);
        return {
            ...result,
            lines: [JSON.stringify({ ...answer, ...(people.waited || people.stillMaking ? { peopleWait: { stillMaking: people.stillMaking } } : {}), ...(films ? { startFilms: films } : {}) })],
        };
    }
    catch {
        return result;
    }
}
export const SWIPE_ALREADY_STARTED_CODE = "SWIPE_ALREADY_STARTED";
export function alreadyStartedOf(res) {
    if (res.ok || res.status !== 409 || !isRecord(res.data) || !isRecord(res.data.error))
        return null;
    const { code, runId } = res.data.error;
    if (code !== SWIPE_ALREADY_STARTED_CODE || typeof runId !== "string" || !runId)
        return null;
    return { runId };
}
export async function swipeStartFlow(swipeId, ask, opts, deps, again = false, waitPeople = false) {
    const { json } = opts;
    if (!opts.yes) {
        return startNeedsYes(swipeId, ask.oneShot ? "start-one-shot" : "start", json, again, again ? ["With --again: a second video from this swipe, even if it already has one. It is paid on its own."] : [], deps);
    }
    const animal = waitPeople ? await animalBeforeStart(swipeId, await readSheetForStart(swipeId, deps), opts, deps) : null;
    const people = waitPeople ? await peopleBeforeStart(swipeId, opts, deps, animal?.sheet ?? null) : null;
    if (people)
        return withPeopleWait(await swipeStartFlow(swipeId, ask, opts, deps, again), { ...people, lines: [...(animal?.lines ?? []), ...people.lines] }, json);
    if (animal && animal.lines.length > 0) {
        const result = await swipeStartFlow(swipeId, ask, opts, deps, again);
        return json ? result : { ...result, lines: [...animal.lines, ...result.lines] };
    }
    let price = null;
    if (ask.maxUsd !== undefined) {
        const held = await maxUsdUnsupported(swipeId, ask.maxUsd, deps);
        if (held.unheld)
            return failed(held.unheld, json);
        price = held.price;
    }
    const res = await deps.post(SWIPE_RUNS_PATH, {
        swipeId,
        ...(ask.style ? { style: ask.style } : {}),
        ...(ask.title ? { title: ask.title } : {}),
        ...(ask.music ? { music: true } : {}),
        ...(ask.oneShot ? {} : { reviewStoryboard: true }),
        ...(again ? { again: true } : {}),
        ...(ask.maxUsd !== undefined ? { maxUsd: ask.maxUsd } : {}),
        ...(ask.filmFirstSec !== undefined ? { filmFirstSec: ask.filmFirstSec } : {}),
        ...(ask.filmWindows !== undefined ? { filmWindows: ask.filmWindows } : {}),
    });
    const pageOf = (runId) => customerRunPage(deps.dashboardUrl, runId);
    const held = alreadyStartedOf(res);
    if (held) {
        const error = `Swipe ${swipeId} already has a video, so nothing was started: run ${held.runId}.`;
        const heldPage = { runId: held.runId, url: pageOf(held.runId) };
        if (json)
            return { code: 1, lines: [JSON.stringify({ ok: false, status: res.status, error, alreadyStarted: heldPage })] };
        return {
            code: 1,
            lines: [
                error,
                `Watch it: ${heldPage.url}`,
                `A second video from this swipe is paid on its own. Only on the member's yes to a second video: exodus video swipe start ${swipeId} --again --yes`,
            ],
        };
    }
    if (!res.ok) {
        const error = isRecord(res.data) ? res.data.error : undefined;
        const message = typeof error === "string" ? error : isRecord(error) && typeof error.message === "string" ? error.message : "";
        const command = !json && res.status >= 400 && res.status < 500 ? songStopCommand(message, swipeId) : null;
        const said = json && isRecord(error) && error.code === CUTAWAYS_NO_QUOTE_CODE
            ? failed(swipeErrorLine(res), true, { status: res.status, code: CUTAWAYS_NO_QUOTE_CODE })
            : swipeError(res, json);
        return command ? { ...said, lines: [...said.lines, command] } : said;
    }
    const customer = customerAnswer(res.data);
    const data = isRecord(res.data) ? res.data : {};
    const runId = customer?.runId ?? (typeof data.runId === "string" ? data.runId : "");
    if (!runId)
        return failed("The server started the ad but did not say which run it is.", json);
    const url = pageOf(runId);
    const card = isRecord(data.card) ? data.card : null;
    const label = (value) => (isRecord(value) && typeof value.label === "string" ? value.label : null);
    const scriptNote = typeof data.scriptNote === "string" && data.scriptNote ? data.scriptNote : null;
    const head = [
        `Started ad run ${runId} from swipe ${swipeId}`,
        ...(label(card?.conceit) ? [`Kind of ad: ${label(card?.conceit)}`] : []),
        ...(label(card?.style) ? [`Look: ${label(card?.style)}`] : []),
        ...(scriptNote ? [scriptNote] : []),
        `Watch it: ${url}`,
    ];
    if (opts.wait) {
        const waited = await startedThenWait(runId, head, { json, url, onProgressLine: opts.onProgressLine }, deps);
        return json && scriptNote ? withScriptNote(waited, scriptNote) : waited;
    }
    if (json)
        return { code: 0, lines: [JSON.stringify({ ok: true, runId, url, ...(scriptNote ? { scriptNote } : {}) })] };
    return {
        code: 0,
        lines: [
            ...head,
            "",
            ...(ask.oneShot
                ? ["The app approves the storyboard itself if its checks pass. It only stops for you if they find a problem."]
                : price?.priced && price.song
                    ? songStartedStopLines(price)
                    : ["It stops at the storyboard for the member's yes. The voices and clips are bought only after that yes."]),
            `Check in whenever: exodus video status ${runId}`,
        ],
    };
}
function withScriptNote(result, scriptNote) {
    if (result.lines.length !== 1)
        return result;
    try {
        const answer = JSON.parse(result.lines[0]);
        return isRecord(answer) ? { ...result, lines: [JSON.stringify({ ...answer, scriptNote })] } : result;
    }
    catch {
        return result;
    }
}
export const SHEET_FIELDS = [
    "sources",
    "product",
    "personas",
    "mechanism",
    "guidance",
    "mode",
    "closeness",
    "look",
    "script",
    "kind",
    "characters",
    "finish",
    "oneShot",
    "style",
    "title",
    "music",
];
const FINISH_FIELDS = ["captions", "speed", "jumpCuts", "music", "endCard"];
const CAPTION_STYLES = ["auto", "none", "3-word", "by-line"];
export const SHEET_VIDEO_WARNING = 6;
const SHEET_WORDS = {
    who: "In the sheet,",
    flag: (name) => `"${name}"`,
    set: (name, value) => `"${name}": "${value.replace(/^"|"$/g, "")}"`,
};
export const sheetStatePath = (sheetFile) => `${sheetFile}.state.json`;
const personaKey = (persona) => persona?.name ?? "";
const present = (value) => value !== undefined &&
    value !== null &&
    !(typeof value === "string" && !value.trim()) &&
    !(isRecord(value) && Object.keys(value).length === 0);
const quoted = (names) => names.map((name) => `"${name}"`).join(", ");
function inSheetDir(sheetFile, file) {
    return path.isAbsolute(file) ? file : path.join(path.dirname(sheetFile), file);
}
const MEMBER_SCRIPT_MAX_CHARS = 20_000;
const sha256Of = (text) => createHash("sha256").update(text).digest("hex");
function sheetWriteOf(sheetFile, given, scriptName, deps) {
    const write = writeChoicesOf(given, SHEET_WORDS);
    if ("problem" in write)
        return write;
    if (write.ask.scriptFile === undefined)
        return { ask: write.ask, scriptSha256: null };
    const named = write.ask.scriptFile;
    const scriptFile = inSheetDir(sheetFile, named);
    let script;
    try {
        script = deps.readFile(scriptFile);
    }
    catch {
        return { problem: `Can't read ${scriptName(named)}. Check the path.` };
    }
    const capital = (sentence) => sentence.replace(/^./, (c) => c.toUpperCase());
    if (!script.trim())
        return { problem: capital(`${scriptName(named)} is empty.`) };
    if (script.length > MEMBER_SCRIPT_MAX_CHARS) {
        return { problem: capital(`${scriptName(named)} is too long: a script can have at most 20,000 characters.`) };
    }
    return { ask: { ...write.ask, scriptFile, scriptText: script }, scriptSha256: sha256Of(script) };
}
export function readSwipeSheet(sheetFile, deps) {
    let text;
    try {
        text = deps.readFile(sheetFile);
    }
    catch {
        return { problem: `Can't read the sheet ${sheetFile}. Check the path.` };
    }
    let raw;
    try {
        raw = JSON.parse(text);
    }
    catch {
        return { problem: `The sheet ${sheetFile} is not valid JSON.` };
    }
    if (!isRecord(raw))
        return { problem: `The sheet ${sheetFile} must be one JSON object.` };
    if ("persona" in raw) {
        return { problem: 'The sheet has "persona"; a sheet takes "personas" now, a list of {"name": ..., "text": ...}.' };
    }
    const unknown = Object.keys(raw).filter((name) => !SHEET_FIELDS.includes(name));
    if (unknown.length > 0) {
        return { problem: `The sheet has ${quoted(unknown)}, which this command does not know. A sheet takes ${quoted(SHEET_FIELDS)}.` };
    }
    if (!Array.isArray(raw.sources) || raw.sources.length === 0) {
        return { problem: 'The sheet needs "sources": a list of ads, each {"url": ...}, {"ad": ...} or {"file": ...}.' };
    }
    const sources = [];
    const seen = new Map();
    for (const [index, entry] of raw.sources.entries()) {
        const n = index + 1;
        if (!isRecord(entry))
            return { problem: `Source ${n} in the sheet must be {"url": ...}, {"ad": ...} or {"file": ...}.` };
        const extra = Object.keys(entry).filter((name) => !["url", "ad", "file"].includes(name));
        if (extra.length > 0)
            return { problem: `Source ${n} in the sheet has ${quoted(extra)}; a source is only "url", "ad" or "file".` };
        const kinds = ["url", "ad", "file"].filter((name) => entry[name] !== undefined && entry[name] !== null);
        if (kinds.length === 0)
            return { problem: `Source ${n} in the sheet needs one of "url", "ad" or "file".` };
        if (kinds.length > 1) {
            return { problem: `Source ${n} in the sheet has both ${quoted(kinds).replace(", ", " and ")}; give exactly one of "url", "ad" or "file".` };
        }
        const kind = kinds[0];
        const value = entry[kind];
        if (typeof value !== "string" || !value.trim()) {
            return { problem: `Source ${n} in the sheet: "${kind}" needs ${kind === "url" ? "a link" : kind === "ad" ? "an ad id" : "a video file's path"}.` };
        }
        const key = value.trim();
        const before = seen.get(key);
        if (before !== undefined)
            return { problem: `Source ${n} in the sheet is the same ad as source ${before}. List each ad once.` };
        seen.set(key, n);
        if (kind === "url")
            sources.push({ key, given: { url: key }, source: { kind: "url", url: key } });
        else if (kind === "ad")
            sources.push({ key, given: { ad: key }, source: { kind: "ad", swipeAdId: key } });
        else
            sources.push({ key, given: { file: key }, source: { kind: "file", file: inSheetDir(sheetFile, key) } });
    }
    if (present(raw.product) && typeof raw.product !== "string") {
        return { problem: 'In the sheet, "product" must be a product id. exodus video swipe products lists them.' };
    }
    const productId = typeof raw.product === "string" && raw.product.trim() ? raw.product.trim() : null;
    if (raw.kind !== undefined && raw.kind !== null && (typeof raw.kind !== "string" || !raw.kind.trim())) {
        return { problem: `In the sheet, "kind" must be the key of a kind of ad, or null. ${KIND_CHECKED}` };
    }
    const named = typeof raw.kind === "string" ? { kind: raw.kind.trim() } : {};
    const given = (from, name) => {
        const value = from[name];
        if (value === undefined || value === null)
            return undefined;
        const typed = typeof value === "string" ? value : typeof value === "number" ? String(value) : JSON.stringify(value);
        return typed.trim() ? typed : null;
    };
    if (raw.personas !== undefined && raw.personas !== null && !Array.isArray(raw.personas)) {
        return { problem: 'In the sheet, "personas" must be a list of {"name": ..., "text": ...}, or [] for none.' };
    }
    const personas = [];
    for (const [index, entry] of (raw.personas ?? []).entries()) {
        const n = index + 1;
        if (!isRecord(entry) || typeof entry.name !== "string" || !entry.name.trim()) {
            return { problem: `Persona ${n} in the sheet needs a "name".` };
        }
        const name = entry.name.trim();
        const extra = Object.keys(entry).filter((field) => !["name", "text", "script"].includes(field));
        if (extra.length > 0)
            return { problem: `Persona ${name} in the sheet has ${quoted(extra)}; a persona takes "name", "text" and "script".` };
        if (personas.some((persona) => persona.name === name))
            return { problem: `The sheet has the persona ${name} twice. Name each persona once.` };
        if (entry.text !== undefined && entry.text !== null && typeof entry.text !== "string") {
            return { problem: `Persona ${name} in the sheet: "text" must be text.` };
        }
        let write = null;
        let script = null;
        if (entry.script !== undefined && entry.script !== null) {
            if (typeof entry.script !== "string" || !entry.script.trim())
                return { problem: `Persona ${name} in the sheet: "script" needs a file.` };
            script = entry.script.trim();
            const own = sheetWriteOf(sheetFile, { mode: "their-format", closeness: undefined, look: undefined, script }, (file) => `persona ${name}'s script ${file}`, deps);
            if ("problem" in own)
                return own;
            write = { ...own, ask: { ...own.ask, ...named } };
        }
        personas.push({ name, script, write });
    }
    const choiceFields = ["mode", "closeness", "look", "script"];
    const top = { mode: given(raw, "mode"), closeness: given(raw, "closeness"), look: given(raw, "look"), script: given(raw, "script") };
    let write = null;
    let unusedChoices = [];
    if (personas.length === 0 || personas.some((persona) => persona.write === null)) {
        const checked = sheetWriteOf(sheetFile, top, (file) => `the sheet's script ${file}`, deps);
        if ("problem" in checked)
            return checked;
        write = { ...checked, ask: { ...checked.ask, ...named } };
    }
    else {
        const theirFormat = typeof top.mode === "string" && parseSwipeMode(top.mode) === "their-format";
        const checked = writeChoicesOf({ ...top, script: top.script ?? (theirFormat ? "-" : undefined) }, SHEET_WORDS);
        if ("problem" in checked)
            return checked;
        unusedChoices = choiceFields.filter((name) => present(raw[name]));
    }
    const characters = raw.characters;
    if (characters !== undefined && characters !== null) {
        if (!isRecord(characters))
            return { problem: 'In the sheet, "characters" must be {"how": "auto"}, or left out.' };
        const extra = Object.keys(characters).filter((name) => !["how", "picked"].includes(name));
        if (extra.length > 0)
            return { problem: `In the sheet, "characters" has ${quoted(extra)}; it takes "how" and "picked".` };
        const how = characters.how ?? "auto";
        if (!["auto", "saved", "draw"].includes(how)) {
            return { problem: `In the sheet, "characters" "how" must be "auto", "saved" or "draw", not ${JSON.stringify(how)}.` };
        }
        if (characters.picked !== undefined && characters.picked !== null && !Array.isArray(characters.picked)) {
            return { problem: 'In the sheet, "characters" "picked" must be a list.' };
        }
        const picked = characters.picked ?? [];
        if (how !== "auto" || picked.length > 0) {
            const asked = how !== "auto" ? `"how": "${how}"` : "picked characters";
            return {
                problem: `In the sheet, "characters" asks for ${asked}, but characters on a swiped run aren't supported yet: the run casts its own. Use "how": "auto" with no "picked", or leave "characters" out.`,
            };
        }
    }
    const sheetCharacters = [{ index: 0, pick: null }];
    const finish = raw.finish ?? {};
    if (!isRecord(finish))
        return { problem: 'In the sheet, "finish" must be {"captions": ..., "speed": ..., ...}, or left out.' };
    const finishExtra = Object.keys(finish).filter((name) => !FINISH_FIELDS.includes(name));
    if (finishExtra.length > 0)
        return { problem: `In the sheet, "finish" has ${quoted(finishExtra)}; it takes ${quoted(FINISH_FIELDS)}.` };
    const set = (name) => finish[name] !== undefined && finish[name] !== null;
    if (set("captions") && !CAPTION_STYLES.includes(finish.captions)) {
        return { problem: `In the sheet, "finish" "captions" must be "auto", "none", "3-word" or "by-line", not ${JSON.stringify(finish.captions)}.` };
    }
    if (set("speed") && !(typeof finish.speed === "number" && finish.speed > 0)) {
        return { problem: 'In the sheet, "finish" "speed" must be a number, like 1.15.' };
    }
    for (const name of ["jumpCuts", "music", "endCard"]) {
        if (set(name) && typeof finish[name] !== "boolean")
            return { problem: `In the sheet, "finish" "${name}" must be true or false.` };
    }
    for (const name of ["music", "oneShot"]) {
        if (raw[name] !== undefined && raw[name] !== null && typeof raw[name] !== "boolean") {
            return { problem: `In the sheet, "${name}" must be true or false.` };
        }
    }
    const topMusic = typeof raw.music === "boolean" ? raw.music : undefined;
    const finishMusic = typeof finish.music === "boolean" ? finish.music : undefined;
    if (topMusic !== undefined && finishMusic !== undefined && topMusic !== finishMusic) {
        return { problem: 'The sheet has "music" twice, at the top and in "finish", and they differ. Keep the one in "finish".' };
    }
    if (present(raw.style) && typeof raw.style !== "string")
        return { problem: 'In the sheet, "style" must be a look\'s slug, or null.' };
    if (present(raw.title) && typeof raw.title !== "string")
        return { problem: 'In the sheet, "title" must be text, or null.' };
    const start = startChoicesOf({ style: given(raw, "style"), title: given(raw, "title"), music: (finishMusic ?? topMusic) === true, oneShot: raw.oneShot === true }, SHEET_WORDS);
    if ("problem" in start)
        return start;
    if (present(raw.mechanism) && !isRecord(raw.mechanism) && typeof raw.mechanism !== "string") {
        return { problem: 'In the sheet, "mechanism" must be {"name": ..., "text": ...}, or null.' };
    }
    if (present(raw.guidance) && typeof raw.guidance !== "string")
        return { problem: 'In the sheet, "guidance" must be text, or "".' };
    const notUsed = [
        ...["mechanism", "guidance"].filter((name) => present(raw[name])),
        ...FINISH_FIELDS.filter((name) => name !== "music" && set(name)).map((name) => `finish.${name}`),
    ];
    return {
        sheet: {
            sources,
            productId,
            personas,
            write,
            unusedChoices,
            characters: sheetCharacters,
            start: start.ask,
            notUsed,
            moved: topMusic !== undefined ? ["music"] : [],
            kind: typeof raw.kind === "string" ? raw.kind.trim() : null,
        },
    };
}
export function sheetVideos(sheet, only) {
    const all = sheet.personas.length > 0 ? sheet.personas : [null];
    let personas = all;
    if (only !== null) {
        const persona = sheet.personas.find((p) => p.name === only.trim());
        if (!persona) {
            return {
                problem: sheet.personas.length === 0
                    ? `The sheet has no personas, so --persona ${only} has nothing to narrow.`
                    : `The sheet has no persona named ${only}. Its personas: ${sheet.personas.map((p) => p.name).join(", ")}.`,
            };
        }
        personas = [persona];
    }
    const videos = [];
    for (const source of sheet.sources) {
        for (const persona of all) {
            for (const character of sheet.characters)
                videos.push({ n: videos.length + 1, source, persona, character });
        }
    }
    return { videos: videos.filter((video) => personas.includes(video.persona)), personas };
}
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const characterLabel = (character) => (character.pick === null ? "the run's own cast" : `character ${character.index + 1}`);
const videoLabel = (video) => `${video.source.key}, ${video.persona?.name ?? "no persona"}, ${characterLabel(video.character)}`;
function videoListLines(sheet, videos, personas) {
    const personaPart = personas[0] === null ? "1 (no persona)" : plural(personas.length, "persona", "personas");
    const castPart = sheet.characters.every((c) => c.pick === null) ? plural(sheet.characters.length, "cast", "casts") : plural(sheet.characters.length, "character", "characters");
    return [
        `${plural(videos.length, "video", "videos")} = ${plural(sheet.sources.length, "ad", "ads")} × ${personaPart} × ${castPart}:`,
        ...videos.map((video) => `  ${video.n}. ${videoLabel(video)}`),
    ];
}
const writeOf = (sheet, persona) => persona?.write ?? sheet.write;
function writtenWithOf(write, productId) {
    return {
        productId,
        mode: write.ask.mode,
        closeness: write.ask.mode === "their-format" ? null : write.ask.closeness,
        look: write.ask.look ?? null,
        scriptSha256: write.scriptSha256,
        ...(write.ask.kind ? { kind: write.ask.kind } : {}),
    };
}
function changesSince(before, now) {
    const changes = [];
    if (before.productId !== now.productId)
        changes.push(`product ${before.productId}, now ${now.productId}`);
    if (before.mode !== now.mode)
        changes.push(`mode ${modeOf(before.mode).flag}, now ${modeOf(now.mode).flag}`);
    else if (before.closeness !== now.closeness)
        changes.push(`closeness ${before.closeness}, now ${now.closeness}`);
    if (before.look !== now.look)
        changes.push(`look ${before.look ?? "none"}, now ${now.look ?? "none"}`);
    if (before.scriptSha256 !== now.scriptSha256)
        changes.push("the script");
    if ((before.kind ?? null) !== (now.kind ?? null))
        changes.push(`kind ${before.kind ?? "the template's"}, now ${now.kind ?? "the template's"}`);
    return changes;
}
function notUsedOf(sheet, personas) {
    const told = sheet.notUsed.filter((name) => !name.startsWith("finish."));
    const finish = sheet.notUsed.filter((name) => name.startsWith("finish.")).map((name) => name.slice("finish.".length));
    const unscripted = personas.filter((p) => p !== null && p.write === null).map((p) => p.name);
    const lines = [
        ...(told.length > 0
            ? [`In the sheet and not used yet: ${told.join(", ")}. The video writer doesn't read them yet, so the run goes on without them.`]
            : []),
        ...(unscripted.length > 0
            ? [
                `The video writer doesn't read a persona yet: ${unscripted.join(", ")} ${unscripted.length === 1 ? "has" : "have"} no script, so ${unscripted.length === 1 ? "its" : "each one's"} write is the sheet's own request, and ${unscripted.length === 1 ? "its videos differ" : "their videos differ"} from the others only as two writes of the same request differ.`,
            ]
            : []),
        ...(finish.length > 0 ? [`In "finish" and not used yet: ${finish.join(", ")}. A swiped run's start takes only music today.`] : []),
        ...(sheet.unusedChoices.length > 0
            ? [`Every persona has its own script, so the sheet's ${sheet.unusedChoices.join(", ")} ${sheet.unusedChoices.length === 1 ? "is" : "are"} not used.`]
            : []),
    ];
    return {
        lines,
        names: [...told, ...unscripted.map((name) => `persona:${name}`), ...sheet.notUsed.filter((name) => name.startsWith("finish.")), ...sheet.unusedChoices],
    };
}
function sheetHeadLines(sheet, sheetFile, personas, product) {
    const usesSheetWrite = personas.some((persona) => persona === null || persona.write === null);
    return [
        `The sheet ${sheetFile}.`,
        ...(product === null
            ? []
            : [
                product.picked
                    ? `The sheet names no product, so it uses the brand's only one: ${product.name} (${product.id}).`
                    : `Product: ${product.name} (${product.id}).`,
            ]),
        ...(usesSheetWrite && sheet.write ? choiceLines({ productId: "", ...sheet.write.ask }) : []),
        ...personas
            .filter((persona) => persona !== null && persona.script !== null)
            .map((persona) => `Persona ${persona.name}: ${modeOf("their-format").label}, from ${persona.script}.`),
        ...(!usesSheetWrite && sheet.kind ? [kindLine(sheet.kind)] : []),
        sheet.start.oneShot
            ? "One shot: the whole video with no stop. It stops only when a check finds a problem."
            : "It stops at each storyboard for the member's yes (oneShot is false or left out).",
        "Characters: each run casts its own.",
        ...(sheet.moved.includes("music") ? ['"music" is read from the top of the sheet. It has moved into "finish".'] : []),
        ...notUsedOf(sheet, personas).lines,
    ];
}
export const nodeSheetFiles = {
    createNew(file, text) {
        try {
            fs.writeFileSync(file, text, { flag: "wx" });
            return true;
        }
        catch (err) {
            if (err.code === "EEXIST")
                return false;
            throw err;
        }
    },
    remove(file) {
        fs.rmSync(file, { force: true });
    },
    writeAtomic(file, text) {
        const temporary = `${file}.${process.pid}.tmp`;
        fs.writeFileSync(temporary, text, "utf-8");
        fs.renameSync(temporary, file);
    },
    pid: process.pid,
    host: os.hostname(),
    isAlive(pid) {
        try {
            process.kill(pid, 0);
            return true;
        }
        catch (err) {
            return err.code === "EPERM";
        }
    },
    realPath(file) {
        return fs.realpathSync(file);
    },
    listDir(dir) {
        try {
            return fs.readdirSync(dir);
        }
        catch {
            return [];
        }
    },
    onStop(cleanup) {
        const handlers = ["SIGINT", "SIGTERM"].map((signal) => {
            const handler = () => {
                cleanup();
                process.exit(signal === "SIGINT" ? 130 : 143);
            };
            process.once(signal, handler);
            return [signal, handler];
        });
        return () => {
            for (const [signal, handler] of handlers)
                process.off(signal, handler);
        };
    },
};
const sheetFilesOf = (deps) => deps.sheetFiles ?? nodeSheetFiles;
export const sheetLockPath = (sheetFile) => `${sheetStatePath(sheetFile)}.lock`;
const LOCK_SETTLE_MS = 250;
export const sheetTakeoverPath = (sheetFile) => `${sheetLockPath(sheetFile)}.takeover`;
async function takeSheetLock(sheetFile, deps) {
    const files = sheetFilesOf(deps);
    const lockFile = sheetLockPath(sheetFile);
    const token = randomUUID();
    const text = JSON.stringify({ pid: files.pid, host: files.host, at: stamp(deps), token });
    const busy = (holder) => `Another run of this sheet holds ${lockFile} (${holder}). Two at once would buy steps twice, so this one sent nothing. If no run of this sheet is going, deleting ${lockFile} is safe; then run the command again.`;
    const holderOf = () => {
        let holder = {};
        try {
            const parsed = JSON.parse(deps.readFile(lockFile));
            if (isRecord(parsed))
                holder = parsed;
        }
        catch {
        }
        const pid = typeof holder.pid === "number" ? holder.pid : null;
        const host = typeof holder.host === "string" ? holder.host : null;
        const at = typeof holder.at === "string" ? holder.at : "an unknown time";
        return {
            pid,
            host,
            at,
            token: typeof holder.token === "string" ? holder.token : null,
            words: pid === null ? "it can't be read" : `pid ${pid}${host ? ` on ${host}` : ""}, since ${at}`,
        };
    };
    const tryCreate = () => {
        try {
            return files.createNew(lockFile, text);
        }
        catch (err) {
            return err instanceof Error ? err : new Error(String(err));
        }
    };
    let note = null;
    let made = tryCreate();
    if (made === false) {
        const holder = holderOf();
        const stale = holder.pid !== null && holder.host === files.host && !files.isAlive(holder.pid);
        if (!stale)
            return { problem: busy(holder.words) };
        const takeoverFile = sheetTakeoverPath(sheetFile);
        let takeover;
        try {
            takeover = files.createNew(takeoverFile, text);
        }
        catch (err) {
            takeover = err instanceof Error ? err : new Error(String(err));
        }
        if (takeover !== true) {
            return {
                problem: takeover === false
                    ? `Another run of this sheet is taking over the lock ${lockFile} left by a run that is no longer going, so this one sent nothing. If no run of this sheet is going, deleting ${takeoverFile} and ${lockFile} is safe; then run the command again.`
                    : `The lock ${lockFile} could not be taken over (${takeover.message}). Nothing was sent.`,
            };
        }
        try {
            const still = holderOf();
            const same = holder.token !== null ? still.token === holder.token : still.token === null && still.pid === holder.pid && still.at === holder.at;
            if (!same)
                return { problem: busy(still.words) };
            files.remove(lockFile);
            made = tryCreate();
        }
        finally {
            files.remove(takeoverFile);
        }
        note = `A lock left by a run that is no longer going (${holder.words}) was taken.`;
    }
    if (made === false)
        return { problem: busy(holderOf().words) };
    if (made !== true)
        return { problem: `The lock ${lockFile} could not be made (${made.message}). Nothing was sent.` };
    await deps.sleep(LOCK_SETTLE_MS);
    const after = holderOf();
    if (after.token !== token)
        return { problem: busy(after.words) };
    let released = false;
    const release = () => {
        if (released)
            return;
        released = true;
        stopWatching();
        if (holderOf().token === token)
            files.remove(lockFile);
    };
    const stopWatching = files.onStop(release);
    return { release, note };
}
const dict = () => Object.create(null);
function stateFromJson(raw) {
    if (!isRecord(raw) || raw.version !== 3)
        return 'it has no "version": 3';
    if (typeof raw.sheet !== "string")
        return '"sheet" is not text';
    if (!isRecord(raw.sources))
        return '"sources" is not an object';
    const text = (value) => value === null || typeof value === "string";
    const at = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));
    const sources = dict();
    for (const [key, src] of Object.entries(raw.sources)) {
        const where = `the ad ${key}`;
        if (!isRecord(src) || !["url", "ad", "file"].includes(src.kind))
            return `${where} has no "kind"`;
        if (!text(src.breakdownId) || typeof src.templateDone !== "boolean" || !text(src.lastError) || !text(src.updatedAt)) {
            return `${where} has a field of the wrong kind`;
        }
        const sp = src.pending;
        if (sp !== null && !(isRecord(sp) && ["breakdown", "template"].includes(sp.step) && at(sp.at) && (sp.job === undefined || typeof sp.job === "string"))) {
            return `${where} has a "pending" this CLI did not write`;
        }
        if (!isRecord(src.writes))
            return `${where} has no "writes"`;
        const writes = dict();
        for (const [persona, write] of Object.entries(src.writes)) {
            const whereWrite = `${where}, persona "${persona}"`;
            if (!isRecord(write) || !text(write.swipeId) || !text(write.refused) || !text(write.lastError) || !text(write.updatedAt)) {
                return `${whereWrite} has a field of the wrong kind`;
            }
            const choices = (ww) => isRecord(ww) &&
                typeof ww.productId === "string" &&
                ["whole", "hook", "their-format", "new-look"].includes(ww.mode) &&
                (ww.closeness === null || typeof ww.closeness === "number") &&
                text(ww.look) &&
                text(ww.scriptSha256) &&
                (ww.kind === undefined || typeof ww.kind === "string");
            if (write.writtenWith !== null && !choices(write.writtenWith))
                return `${whereWrite} has a "writtenWith" this CLI did not write`;
            if (write.swipeId !== null && write.writtenWith === null)
                return `${whereWrite} has a "swipeId" with no "writtenWith"`;
            const wp = write.pending;
            if (wp !== null &&
                !(isRecord(wp) && at(wp.at) && (wp.job === undefined || typeof wp.job === "string") && (wp.asked === undefined || choices(wp.asked)))) {
                return `${whereWrite} has a "pending" this CLI did not write`;
            }
            if (!isRecord(write.runs))
                return `${whereWrite} has no "runs"`;
            const runs = dict();
            for (const [index, run] of Object.entries(write.runs)) {
                const whereRun = `${whereWrite}, character ${index}`;
                if (!/^\d+$/.test(index) || !isRecord(run) || !text(run.runId) || !text(run.watch) || !text(run.lastError) || !text(run.updatedAt)) {
                    return `${whereRun} has a field of the wrong kind`;
                }
                const rp = run.pending;
                if (rp !== null &&
                    !(isRecord(rp) && at(rp.at) && typeof rp.swipeId === "string" && (rp.serverAt === undefined || (typeof rp.serverAt === "number" && Number.isFinite(rp.serverAt))))) {
                    return `${whereRun} has a "pending" this CLI did not write`;
                }
                runs[index] = { ...run };
            }
            writes[persona] = { ...write, runs };
        }
        sources[key] = { ...src, writes };
    }
    return { version: 3, sheet: raw.sheet, sources };
}
function readSheetState(sheetFile, deps) {
    const file = sheetStatePath(sheetFile);
    let text;
    try {
        text = deps.readFile(file);
    }
    catch (err) {
        if (err.code === "ENOENT") {
            return { state: { version: 3, sheet: path.basename(sheetFile), sources: dict() }, missing: true };
        }
        return {
            problem: `The state file ${file} is there but can't be opened (${err instanceof Error ? err.message : String(err)}). It keeps what this sheet already bought, so nothing was sent. Fix its permissions, then run the command again.`,
        };
    }
    let checked;
    try {
        checked = stateFromJson(JSON.parse(text));
    }
    catch {
        checked = "it is not valid JSON";
    }
    if (typeof checked !== "string")
        return { state: checked, missing: false };
    return {
        problem: `The state file ${file} can't be read: ${checked}. Fix it, or move it away; without it the next run buys every step again, even the ones already bought.`,
    };
}
function sourceStateOf(state, item) {
    const saved = state.sources[item.key];
    if (saved && saved.kind === item.source.kind)
        return saved;
    const fresh = { kind: item.source.kind, breakdownId: null, templateDone: false, pending: null, lastError: null, updatedAt: null, writes: dict() };
    state.sources[item.key] = fresh;
    return fresh;
}
function writeStateOf(source, persona) {
    const key = personaKey(persona);
    source.writes[key] ??= { swipeId: null, writtenWith: null, refused: null, pending: null, lastError: null, updatedAt: null, runs: dict() };
    return source.writes[key];
}
function runStateOf(write, character) {
    const key = String(character.index);
    write.runs[key] ??= { runId: null, watch: null, pending: null, lastError: null, updatedAt: null };
    return write.runs[key];
}
function peekVideo(state, video) {
    const source = state.sources[video.source.key];
    const src = source && source.kind === video.source.source.kind ? source : null;
    const write = src?.writes[personaKey(video.persona)] ?? null;
    const run = write?.runs[String(video.character.index)] ?? null;
    return { src, write, run };
}
function heldIds(state) {
    const runs = new Map();
    const swipes = new Set();
    for (const src of Object.values(state.sources)) {
        for (const write of Object.values(src.writes)) {
            if (write.swipeId)
                swipes.add(write.swipeId);
            for (const run of Object.values(write.runs))
                if (run.runId)
                    runs.set(run.runId, run);
        }
    }
    return { runs, swipes };
}
function productsOf(data) {
    return isRecord(data) && Array.isArray(data.products) ? data.products : [];
}
async function sheetProduct(sheet, deps) {
    const res = await deps.get(SWIPE_PRODUCTS_PATH);
    if (!res.ok)
        return { problem: swipeErrorLine(res) };
    const products = productsOf(res.data);
    if (sheet.productId) {
        const product = products.find((row) => row.id === sheet.productId);
        if (!product)
            return { problem: `The sheet's product ${sheet.productId} is not one of this brand's products. exodus video swipe products lists them.` };
        return { product, picked: false };
    }
    if (products.length === 0)
        return { problem: "This brand has no products yet. Add one in the dashboard first." };
    if (products.length > 1) {
        return { problem: `The sheet names no product, and this brand has ${products.length}. Put one in "product": exodus video swipe products lists them.` };
    }
    return { product: products[0], picked: true };
}
function answerOf(result) {
    try {
        const data = JSON.parse(result.lines[0] ?? "");
        return isRecord(data) ? data : {};
    }
    catch {
        return {};
    }
}
const errorOf = (answer) => [answer.error, answer.mayStillFinish].filter((part) => typeof part === "string").join(" ") || "The server's answer could not be read.";
const postRefused = (answer) => typeof answer.status === "number" && answer.status >= 400 && answer.status < 500 && answer.mayStillFinish === undefined;
const minutesAgo = (ms) => {
    const minutes = Math.max(0, Math.round(ms / 60000));
    return minutes === 1 ? "1 minute" : `${minutes} minutes`;
};
async function plannedSteps(item, videos, state, sheet, productId, retryRefused, deps) {
    const startKey = sheet.start.oneShot ? "start-one-shot" : "start";
    const paid = (step, key, extra = {}) => ({ step, ...extra, buy: true, ...PAID[key] });
    const kept = (step, key, have, note, extra = {}) => ({
        step,
        ...extra,
        buy: false,
        ...PAID[key],
        ...(have ? { have } : {}),
        note,
    });
    const src = peekVideo(state, videos[0]).src;
    const allStarted = videos.every((video) => peekVideo(state, video).run?.runId);
    let breakdownId = src?.breakdownId ?? null;
    let breakdownNote = "Read before. It costs nothing again.";
    let templateDone = src?.templateDone ?? false;
    if (!templateDone && !allStarted) {
        if (!breakdownId && item.source.kind === "url") {
            const earlier = await deps.get(`${SWIPE_BREAKDOWNS_PATH}?url=${encodeURIComponent(item.source.url)}`);
            const found = earlier.ok && isRecord(earlier.data) && isRecord(earlier.data.earlier) ? earlier.data.earlier.breakdownId : undefined;
            if (typeof found === "string") {
                breakdownId = found;
                breakdownNote = "This brand broke this link down before. It costs nothing again.";
            }
        }
        if (breakdownId) {
            const res = await deps.get(`${SWIPE_BREAKDOWNS_PATH}?id=${encodeURIComponent(breakdownId)}`);
            const read = res.ok ? breakdownReadOf(res.data) : null;
            if (read?.breakdown.status === "failed")
                breakdownId = null;
            else if (read && read.breakdown.status !== "done")
                breakdownNote = "Still being read. Nothing more is bought for it.";
            if (read?.template)
                templateDone = true;
        }
    }
    const steps = [
        breakdownId || templateDone ? kept("breakdown", "breakdown", breakdownId, breakdownNote) : paid("breakdown", "breakdown"),
        templateDone ? kept("template", "template", null, "Made before. It costs nothing again.") : paid("template", "template"),
    ];
    const personas = [...new Set(videos.map((video) => video.persona))];
    for (const persona of personas) {
        const who = { persona: persona?.name ?? null };
        const write = src?.writes[personaKey(persona)] ?? null;
        const own = videos.filter((video) => video.persona === persona);
        const starts = own.map((video) => {
            const run = peekVideo(state, video).run;
            if (run?.runId)
                return kept("start", startKey, run.runId, `Started before: run ${run.runId}. Nothing is sent again.`, { video: video.n });
            return paid("start", startKey, {
                video: video.n,
                ...(run?.pending
                    ? { note: `A start was sent before and its answer was not seen. The run reads swipe ${run.pending.swipeId} first and starts nothing if it has a run, or if the start may still be going.` }
                    : {}),
            });
        });
        if (own.every((video) => peekVideo(state, video).run?.runId)) {
            steps.push(kept("write", "write", write?.swipeId ?? null, "Written before.", who), ...starts);
            continue;
        }
        const changes = write?.swipeId && write.writtenWith ? changesSince(write.writtenWith, writtenWithOf(writeOf(sheet, persona), productId)) : [];
        if (write?.swipeId && changes.length > 0) {
            const was = write.refused !== null ? "refused" : "written";
            steps.push(paid("write", "write", { ...who, note: `The sheet changed since swipe ${write.swipeId} was ${was} (${changes.join("; ")}), so it is written again.` }));
        }
        else if (write?.swipeId && write.refused !== null) {
            if (!retryRefused) {
                steps.push(kept("write", "write", write.swipeId, `The writer refused it before: ${write.refused} Nothing is written again without --retry-refused.`, who), ...own.map((video) => kept("start", startKey, null, "Nothing to start: the write was refused.", { video: video.n })));
                continue;
            }
            steps.push(paid("write", "write", { ...who, note: `The writer refused it before: ${write.refused} --retry-refused writes it again.` }));
        }
        else if (write?.swipeId) {
            steps.push(kept("write", "write", write.swipeId, "Written before. It costs nothing again.", who));
        }
        else {
            steps.push(paid("write", "write", {
                ...who,
                ...(write?.pending
                    ? {
                        note: write.pending.asked && changesSince(write.pending.asked, writtenWithOf(writeOf(sheet, persona), productId)).length > 0
                            ? `A write was sent before with the earlier choices (${changesSince(write.pending.asked, writtenWithOf(writeOf(sheet, persona), productId)).join("; ")}). Its swipe is never used. ${write.pending.job
                                ? "Once its job has ended the sheet's choices now are written; while it is still writing, the run stops and writes nothing."
                                : "The sheet's choices now are written once 15 minutes have passed since it was sent; before that, the run stops and writes nothing."}`
                            : "A write was sent before and its end was not seen. The run looks for it first and writes again only when it proves none was made, or finds no trace of it after 15 minutes.",
                    }
                    : {}),
            }));
        }
        steps.push(...starts);
    }
    return steps;
}
function plannedLines(steps) {
    return steps.flatMap((step) => {
        const name = step.step === "write"
            ? `Write${step.persona ? ` for ${step.persona}` : ""}`
            : step.step === "start"
                ? `Start of video ${step.video}`
                : STEP_WORD[step.step];
        if (!step.buy)
            return [`  ${name}${step.have ? ` (${step.have})` : ""}: ${step.note}`];
        return [`  ${name}. It buys: ${step.buys}`, `    Who pays: ${step.paidBy}`, ...(step.note ? [`    ${step.note}`] : [])];
    });
}
const STEP_WORD = { breakdown: "Breakdown", template: "Template", write: "Write", start: "Start" };
class StateNotSaved extends Error {
}
const stamp = (deps) => new Date(deps.now()).toISOString();
const START_PENDING_MS = 35 * 60 * 1000;
const CLOCK_SLACK_MS = 60 * 1000;
async function runSheetSource(item, videos, ctx) {
    const { sheet, state, save, say, deps } = ctx;
    const src = sourceStateOf(state, item);
    const outcomes = new Map(videos.map((video) => [video, { video, runId: null, watch: null, refused: null, stopped: null }]));
    const stopAll = (step, why, among, who = "") => {
        say(`  ${who}Stopped at the ${step}: ${why}`);
        for (const video of among)
            outcomes.get(video).stopped = { step, why };
    };
    const touch = (row) => {
        row.updatedAt = stamp(deps);
        save();
    };
    const ageOf = (pending) => (pending ? deps.now() - Date.parse(pending.at) : 0);
    const unreachable = (err) => {
        if (err instanceof StateNotSaved)
            throw err;
        return `The server could not be reached: ${describeFetchFailure(err)}. Run the sheet again to go on where it stopped.`;
    };
    const done = () => [...outcomes.values()];
    const toRun = videos.filter((video) => {
        const run = runStateOf(writeStateOf(src, video.persona), video.character);
        if (!run.runId)
            return true;
        Object.assign(outcomes.get(video), { runId: run.runId, watch: run.watch });
        say(`  Video ${video.n}: started before, run ${run.runId}. Nothing was sent.`);
        return false;
    });
    if (toRun.length === 0)
        return done();
    let step = "breakdown";
    const stopSource = (why) => {
        src.lastError = why;
        touch(src);
        stopAll(step, why, toRun);
        return done();
    };
    try {
        if (!src.templateDone) {
            if (!src.breakdownId) {
                if (src.pending?.step === "breakdown") {
                    return stopSource(`This file's breakdown was asked for ${minutesAgo(ageOf(src.pending))} ago and its answer was not seen, so the file may already be read. Reading it again is paid: to do it anyway, take this ad's entry out of ${sheetStatePath(ctx.sheetFile)}.`);
                }
                let marked = false;
                const beforePaidAsk = () => {
                    src.pending = { step: "breakdown", at: stamp(deps) };
                    marked = true;
                    touch(src);
                };
                const started = answerOf(await swipeBreakdownFlow(item.source, { json: true, yes: true, wait: false, beforePaidAsk }, deps));
                if (started.ok !== true || typeof started.breakdownId !== "string") {
                    if (marked && postRefused(started))
                        src.pending = null;
                    return stopSource(errorOf(started));
                }
                src.breakdownId = started.breakdownId;
                src.pending = null;
                touch(src);
                say(started.existing === true
                    ? `  This ad already has a breakdown: ${src.breakdownId}. It cost nothing.`
                    : `  Breakdown ${src.breakdownId} started. It reads the ad on your own OpenRouter and ElevenLabs keys, in a few minutes.`);
                say(`  ${pageLine(deps.dashboardUrl, src.breakdownId)}`);
            }
            else {
                say(`  Breakdown ${src.breakdownId}, from before.`);
            }
            const breakdownId = src.breakdownId;
            const waited = await waitForBreakdown(breakdownId, { json: true, yes: true, wait: true }, deps, (line) => say(`  ${line}`));
            const breakdown = isRecord(waited.json.breakdown) ? waited.json.breakdown : null;
            if (breakdown?.status === "failed") {
                src.breakdownId = null;
                return stopSource(`The breakdown failed: ${breakdown.error ?? "no reason was given."} Reading the ad again is paid too.`);
            }
            if (waited.code !== 0 || breakdown?.status !== "done")
                return stopSource(waited.lines.join(" "));
            say("  The breakdown is done.");
            for (const line of spentLines(breakdown))
                say(`  ${line}`);
            step = "template";
            let template = isRecord(waited.json.template) ? waited.json.template : null;
            if (!template && src.pending?.step === "template") {
                const pending = src.pending;
                if (pending.job) {
                    const res = await deps.get(`${SWIPE_TEMPLATE_PATH}?breakdownId=${encodeURIComponent(breakdownId)}&job=${encodeURIComponent(pending.job)}`);
                    const answer = res.ok && isRecord(res.data) ? res.data : null;
                    if (!answer) {
                        return stopSource(`The template asked for ${minutesAgo(ageOf(pending))} ago could not be checked: ${res.ok ? "its answer could not be read" : swipeErrorLine(res)}. Nothing was sent again.${res.status === 404 ? goneJob(`sources[${JSON.stringify(item.key)}].pending`, ctx.sheetFile, "makes the template again") : ""}`);
                    }
                    if (answer.status === "stored" && isRecord(answer.template))
                        template = answer.template;
                    else if (answer.status === "making") {
                        return stopSource("The template asked for before is still being made, so nothing was sent again. Run the sheet again in a few minutes.");
                    }
                    else if (answer.status !== "failed") {
                        return stopSource("The template asked for before could not be checked, so nothing was sent again.");
                    }
                }
                else if (ageOf(pending) < TEMPLATE_MAX_POLLS * POLL_MS) {
                    return stopSource(`The template was asked for ${minutesAgo(ageOf(pending))} ago and its answer was not seen. It may still be being made, so nothing was sent again. Run the sheet again in a few minutes.`);
                }
                else {
                    say(`  No trace of the template asked for ${minutesAgo(ageOf(pending))} ago was found, so it is made again.`);
                }
            }
            if (template) {
                src.templateDone = true;
                src.pending = null;
                src.lastError = null;
                touch(src);
                say(`  ${templateKindLine(template, sheet.kind)} Look: ${template.look.label}. The template was made before, so it cost nothing.`);
                for (const line of sheetOfferedLines(template, sheet))
                    say(line);
            }
            else {
                const at = stamp(deps);
                src.pending = { step: "template", at };
                touch(src);
                say("  Making the template on the member's key. It takes up to six minutes.");
                let jobNamed = false;
                const onJob = (job) => {
                    src.pending = { step: "template", at, job };
                    jobNamed = true;
                    touch(src);
                };
                const made = answerOf(await swipeTemplateFlow(breakdownId, { json: true, yes: true, wait: false, onJob }, deps));
                if (made.ok !== true || !isRecord(made.template)) {
                    if (!jobNamed && postRefused(made))
                        src.pending = null;
                    return stopSource(errorOf(made));
                }
                const view = made.template;
                src.templateDone = true;
                src.pending = null;
                src.lastError = null;
                touch(src);
                say(`  ${templateKindLine(view, sheet.kind)} Look: ${view.look.label}.`);
                for (const line of sheetOfferedLines(view, sheet))
                    say(line);
            }
        }
    }
    catch (err) {
        return stopSource(unreachable(err));
    }
    const breakdownId = src.breakdownId;
    for (const persona of [...new Set(toRun.map((video) => video.persona))]) {
        const own = toRun.filter((video) => video.persona === persona);
        const who = persona ? `${persona.name}: ` : "";
        const write = writeStateOf(src, persona);
        const open = [];
        for (const video of own) {
            const run = runStateOf(write, video.character);
            if (!run.pending) {
                open.push(video);
                continue;
            }
            const settled = await settlePendingStart(video, run, outcomes.get(video), ctx).catch((err) => {
                stopRun(video, run, outcomes.get(video), unreachable(err), ctx);
                return "stopped";
            });
            if (settled === "clear")
                open.push(video);
        }
        if (open.length === 0)
            continue;
        const sheetWrite = writeOf(sheet, persona);
        const writtenWith = writtenWithOf(sheetWrite, ctx.productId);
        const stopWrite = (why) => {
            write.lastError = why;
            touch(write);
            stopAll("write", why, open, who);
        };
        let swipeId;
        try {
            const changes = write.swipeId && write.writtenWith ? changesSince(write.writtenWith, writtenWith) : [];
            if (write.swipeId && write.refused !== null && changes.length === 0 && !ctx.retryRefused) {
                for (const video of open)
                    outcomes.get(video).refused = write.refused;
                stopWrite(`The writer refused it before: ${write.refused} (swipe ${write.swipeId}). Nothing was written again; --retry-refused writes it again, which is paid.`);
                continue;
            }
            if (write.swipeId && write.refused === null && changes.length === 0) {
                swipeId = write.swipeId;
                say(`  ${who}Swipe ${swipeId}, written before.`);
            }
            else {
                if (changes.length > 0) {
                    say(`  ${who}The sheet changed since swipe ${write.swipeId} was ${write.refused !== null ? "refused" : "written"} (${changes.join("; ")}), so it is written again.`);
                }
                else if (write.swipeId && write.refused !== null) {
                    say(`  ${who}The writer refused it before. Writing it again (--retry-refused).`);
                }
                let swipe = null;
                let truth = writtenWith;
                if (write.pending) {
                    const entry = `sources[${JSON.stringify(item.key)}].writes[${JSON.stringify(personaKey(persona))}].pending`;
                    const found = await findPendingWrite(write.pending, breakdownId, writtenWith, ctx, who, entry);
                    if ("stop" in found) {
                        stopWrite(found.stop);
                        continue;
                    }
                    if (found.taken) {
                        swipe = found.taken.swipe;
                        truth = found.taken.writtenWith;
                        say(`  ${who}The write sent before has ended: swipe ${swipe._id}.`);
                    }
                }
                if (!swipe) {
                    const at = stamp(deps);
                    write.pending = { at, asked: writtenWith };
                    touch(write);
                    say(`  ${who}Writing the brand's version on the member's key. It takes four to nine minutes.`);
                    let jobNamed = false;
                    const onJob = (job) => {
                        write.pending = { at, job, asked: writtenWith };
                        jobNamed = true;
                        touch(write);
                    };
                    const wrote = answerOf(await swipeWriteFlow(breakdownId, { productId: ctx.productId, ...sheetWrite.ask, noPeople: true }, { json: true, yes: true, wait: false, onJob }, deps));
                    if (!isRecord(wrote.swipe)) {
                        if (!jobNamed && postRefused(wrote))
                            write.pending = null;
                        stopWrite(errorOf(wrote));
                        continue;
                    }
                    swipe = wrote.swipe;
                }
                write.pending = null;
                write.swipeId = swipe._id;
                const recorded = { ...truth };
                delete recorded.kind;
                if (typeof swipe.kind === "string")
                    recorded.kind = swipe.kind;
                write.writtenWith = recorded;
                if (swipe.outcome.kind === "refused") {
                    write.refused = swipe.outcome.why;
                    for (const video of open)
                        outcomes.get(video).refused = write.refused;
                    stopWrite(`The writer refused: ${swipe.outcome.why} (swipe ${swipe._id}). ${costLine(swipe)}`);
                    continue;
                }
                write.refused = null;
                write.lastError = null;
                touch(write);
                swipeId = swipe._id;
                say(`  ${who}Swipe ${swipeId} written. ${costLine(swipe)}`);
            }
        }
        catch (err) {
            stopWrite(unreachable(err));
            continue;
        }
        for (const video of open) {
            const run = runStateOf(write, video.character);
            await startVideo(video, run, swipeId, outcomes.get(video), ctx).catch((err) => stopRun(video, run, outcomes.get(video), unreachable(err), ctx));
        }
    }
    return done();
}
function stopRun(video, run, outcome, why, ctx) {
    run.lastError = why;
    run.updatedAt = stamp(ctx.deps);
    ctx.save();
    ctx.say(`  Video ${video.n}: stopped at the start: ${why}`);
    outcome.stopped = { step: "start", why };
}
function takeRun(video, run, outcome, runId, watch, ctx) {
    Object.assign(run, { runId, watch, pending: null, lastError: null, updatedAt: stamp(ctx.deps) });
    ctx.save();
    Object.assign(outcome, { runId, watch });
}
async function sayIfFailedAtStart(video, runId, swipeId, ctx) {
    const res = await ctx.deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`).catch(() => null);
    if (!res?.ok || runStateWord(res.data) !== "failed")
        return;
    ctx.say(`  Video ${video.n}: run ${runId} failed at its start. To start this swipe again by hand (paid): exodus video swipe start ${swipeId} --yes`);
}
async function readSwipe(swipeId, deps) {
    const res = await deps.get(`${SWIPES_PATH}?id=${encodeURIComponent(swipeId)}`);
    if (!res.ok)
        return { problem: swipeErrorLine(res) };
    if (!isRecord(res.data) || !isRecord(res.data.swipe))
        return { problem: "Its answer could not be read." };
    const now = res.data.now;
    return { swipe: res.data.swipe, serverNow: typeof now === "number" && Number.isFinite(now) ? now : null };
}
function startAge(pending, serverNow, deps) {
    const local = deps.now() - Date.parse(pending.at);
    return pending.serverAt !== undefined && serverNow !== null ? Math.min(local, serverNow - pending.serverAt) : local;
}
async function settlePendingStart(video, run, outcome, ctx) {
    const pending = run.pending;
    const read = await readSwipe(pending.swipeId, ctx.deps);
    const ago = minutesAgo(startAge(pending, "problem" in read ? null : read.serverNow, ctx.deps));
    if ("problem" in read) {
        stopRun(video, run, outcome, `A start was sent ${ago} ago and its answer was not seen, and swipe ${pending.swipeId} could not be read to check it: ${read.problem} Nothing was sent again.`, ctx);
        return "stopped";
    }
    const runId = read.swipe.workflowRunId;
    if (runId) {
        const holder = heldIds(ctx.state).runs.get(runId);
        if (holder && holder !== run) {
            stopRun(video, run, outcome, `Swipe ${pending.swipeId} has run ${runId}, which is another video's in this sheet. One swipe is one video, so nothing was sent.`, ctx);
            return "stopped";
        }
        takeRun(video, run, outcome, runId, null, ctx);
        ctx.say(`  Video ${video.n}: the start sent ${ago} ago went through: run ${runId}, from swipe ${pending.swipeId}. Nothing was sent again. Check it: exodus video status ${runId}`);
        await sayIfFailedAtStart(video, runId, pending.swipeId, ctx);
        return "taken";
    }
    if (startAge(pending, read.serverNow, ctx.deps) < START_PENDING_MS) {
        stopRun(video, run, outcome, `A start was sent ${ago} ago and its answer was not seen. It may still be starting, so nothing was sent again. Run the sheet again in a few minutes.`, ctx);
        return "stopped";
    }
    run.pending = null;
    ctx.save();
    return "clear";
}
async function startVideo(video, run, swipeId, outcome, ctx) {
    const read = await readSwipe(swipeId, ctx.deps);
    if ("problem" in read) {
        stopRun(video, run, outcome, `Swipe ${swipeId} could not be read to check it has no run yet: ${read.problem} Nothing was sent.`, ctx);
        return;
    }
    const existing = read.swipe.workflowRunId;
    if (existing) {
        const holder = heldIds(ctx.state).runs.get(existing);
        if (holder && holder !== run) {
            stopRun(video, run, outcome, `Swipe ${swipeId} already has run ${existing}, which is another video's in this sheet. One swipe is one video, so nothing was sent.`, ctx);
            return;
        }
        takeRun(video, run, outcome, existing, null, ctx);
        ctx.say(`  Video ${video.n}: swipe ${swipeId} already has run ${existing}; it is this video's run. Nothing was sent. Check it: exodus video status ${existing}`);
        await sayIfFailedAtStart(video, existing, swipeId, ctx);
        return;
    }
    const quoted = await batchQuoteOf(swipeId, read.swipe, ctx.sheet.start.style, ctx.deps);
    if ("problem" in quoted) {
        stopRun(video, run, outcome, quoted.problem, ctx);
        return;
    }
    run.pending = { at: stamp(ctx.deps), swipeId, ...(read.serverNow !== null ? { serverAt: read.serverNow } : {}) };
    run.updatedAt = stamp(ctx.deps);
    ctx.save();
    const ask = quoted.maxUsd !== undefined ? { ...ctx.sheet.start, maxUsd: quoted.maxUsd } : ctx.sheet.start;
    let sent = false;
    const deps = {
        ...ctx.deps,
        post: (path, body) => {
            if (path === SWIPE_RUNS_PATH)
                sent = true;
            return ctx.deps.post(path, body);
        },
    };
    const started = answerOf(await swipeStartFlow(swipeId, ask, { json: true, yes: true, wait: false }, deps));
    const held = isRecord(started.alreadyStarted) && typeof started.alreadyStarted.runId === "string" ? started.alreadyStarted : null;
    if (held) {
        const heldRunId = held.runId;
        const holder = heldIds(ctx.state).runs.get(heldRunId);
        if (holder && holder !== run) {
            stopRun(video, run, outcome, `Swipe ${swipeId} already has run ${heldRunId}, which is another video's in this sheet. One swipe is one video, so nothing was sent again.`, ctx);
            return;
        }
        takeRun(video, run, outcome, heldRunId, typeof held.url === "string" && held.url ? held.url : null, ctx);
        ctx.say(`  Video ${video.n}: swipe ${swipeId} already has run ${heldRunId}; it is this video's run. Nothing more was started. Check it: exodus video status ${heldRunId}`);
        return;
    }
    if (started.ok !== true || typeof started.runId !== "string") {
        if (!sent || postRefused(started))
            run.pending = null;
        const why = errorOf(started);
        const noQuote = quoted.ownLook === true && postRefused(started) && (started.code === CUTAWAYS_NO_QUOTE_CODE || why.includes(CUTAWAYS_NO_QUOTE_MARK));
        stopRun(video, run, outcome, noQuote ? batchOwnLookNoQuote(swipeId) : why, ctx);
        return;
    }
    takeRun(video, run, outcome, started.runId, typeof started.url === "string" && started.url ? started.url : null, ctx);
    ctx.say(`  Video ${video.n}: started ad run ${started.runId}. Watch it: ${outcome.watch ?? `exodus video status ${started.runId}`}`);
}
const goneJob = (entry, sheetFile, again) => ` If it stays not found, remove ${entry} from ${sheetStatePath(sheetFile)}; the next run then ${again}, which is paid.`;
function writtenWithOfSwipe(swipe) {
    const mode = swipe.request.mode;
    const script = swipe.request.memberScript;
    return {
        productId: swipe.productId,
        mode,
        closeness: mode === "their-format" ? null : (swipe.request.closeness ?? null),
        look: swipe.request.look ?? null,
        scriptSha256: mode === "their-format" && typeof script === "string" ? sha256Of(script) : null,
        ...(typeof swipe.kind === "string" ? { kind: swipe.kind } : {}),
    };
}
async function findPendingWrite(pending, breakdownId, want, ctx, who, entry) {
    const { deps } = ctx;
    const ago = minutesAgo(deps.now() - Date.parse(pending.at));
    if (pending.job) {
        const res = await deps.get(`${SWIPES_PATH}?job=${encodeURIComponent(pending.job)}`);
        const answer = res.ok && isRecord(res.data) ? res.data : null;
        if (!answer) {
            return {
                stop: `The write sent ${ago} ago could not be checked: ${res.ok ? "its answer could not be read" : swipeErrorLine(res)}. Nothing was sent again.${res.status === 404 ? goneJob(entry, ctx.sheetFile, "writes it again") : ""}`,
            };
        }
        if (answer.status === "done" && isRecord(answer.swipe)) {
            const swipe = answer.swipe;
            const sameKind = (want.kind ?? null) === (pending.asked?.kind ?? null);
            const dropped = sameKind ? kindDropped(swipe, pending.asked?.kind) : null;
            if (dropped)
                return { stop: dropped };
            const truth = writtenWithOfSwipe(swipe);
            const scriptKnown = truth.mode !== "their-format" || truth.scriptSha256 !== null;
            const changes = changesSince(truth, want);
            if (scriptKnown && changes.length === 0)
                return { taken: { swipe, writtenWith: truth } };
            ctx.say(`  ${who}The write sent ${ago} ago ended as swipe ${swipe._id}, written with the earlier choices (${changes.join("; ") || "a script that can't be checked"}). It is not used; the sheet's choices now are written.`);
            return { taken: null };
        }
        if (answer.status === "writing")
            return { stop: "The write sent before is still writing, so nothing was sent again. Run the sheet again in a few minutes." };
        if (answer.status === "failed") {
            ctx.say(`  ${who}The write sent before stopped without a swipe: ${typeof answer.error === "string" ? answer.error : "no reason was given."}`);
            return { taken: null };
        }
        return { stop: "The write sent before could not be checked, so nothing was sent again." };
    }
    if (want.mode !== "their-format") {
        const listed = await deps.get(SWIPES_PATH);
        if (!listed.ok)
            return { stop: `The write sent ${ago} ago could not be looked for: ${swipeErrorLine(listed)} Nothing was sent again.` };
        const rows = isRecord(listed.data) && Array.isArray(listed.data.swipes) ? listed.data.swipes : [];
        const since = Date.parse(pending.at) - CLOCK_SLACK_MS;
        const held = heldIds(ctx.state).swipes;
        const matching = rows
            .filter((row) => typeof row.createdAt === "number" && row.createdAt >= since && !held.has(row._id))
            .filter((row) => row.breakdownId === breakdownId && row.request.mode === want.mode)
            .filter((row) => want.closeness === null || row.request.closeness === want.closeness)
            .slice(0, 3);
        for (const row of matching) {
            const read = await readSwipe(row._id, deps);
            if ("problem" in read)
                return { stop: `Swipe ${row._id} could not be read to check it is the write sent before: ${read.problem} Nothing was sent again.` };
            if (read.swipe.productId === want.productId && (read.swipe.request.look ?? null) === want.look && (read.swipe.kind ?? null) === (want.kind ?? null)) {
                return { taken: { swipe: read.swipe, writtenWith: writtenWithOfSwipe(read.swipe) } };
            }
        }
    }
    if (deps.now() - Date.parse(pending.at) < WRITE_MAX_POLLS * POLL_MS) {
        return { stop: `A write was sent ${ago} ago and its end was not seen. It may still be writing, so nothing was sent again. Run the sheet again in a few minutes.` };
    }
    ctx.say(`  ${who}No trace of the write sent ${ago} ago was found, so it is written again.`);
    return { taken: null };
}
function runStateWord(data) {
    const customer = customerAnswer(data);
    if (customer) {
        if (customer.stage === "failed" || customer.stage === "cancelled")
            return "failed";
        if (customer.stage === "ready")
            return customer.awaitingSignOff ? "waiting" : "done";
        if (customer.stage === "review")
            return customer.awaitingSignOff ? "waiting" : "storyboard";
        return customerStageIsWorking(customer.stage) ? "running" : "waiting";
    }
    const run = asVideoRun(data);
    if (run.status === "failed" || run.status === "cancelled")
        return "failed";
    if (run.isTerminal)
        return "done";
    if (run.appCut === "making")
        return "running";
    if (run.status === "awaiting-approval" || run.status === "awaiting-review") {
        const parked = run.nodes.find((node) => node.nodeId === run.pausedNodeId);
        return run.pauseReason === undefined && parked && ["scene-frames", "storyboard"].includes(parked.kind) ? "storyboard" : "waiting";
    }
    return "running";
}
const STATE_SENTENCE = {
    "not started": "not started",
    breakdown: "the breakdown is not done yet",
    template: "the template is made; not written yet",
    written: "written; not started yet",
    refused: "refused",
    running: "running",
    storyboard: "at the storyboard, waiting for the member's yes",
    waiting: "waiting for the member",
    done: "done",
    failed: "failed",
    unread: "the run could not be read",
};
function runCostOf(data) {
    if (customerAnswer(data) || !isRecord(data) || typeof data.costUsd !== "number")
        return null;
    return { usd: data.costUsd, soFar: data.costScope === "soFar" };
}
async function sheetStatusFlow(sheet, sheetFile, videos, personas, state, opts, deps) {
    const swipes = new Map();
    const swipeOf = async (swipeId) => {
        if (!swipes.has(swipeId)) {
            const res = await deps.get(`${SWIPES_PATH}?id=${encodeURIComponent(swipeId)}`);
            swipes.set(swipeId, res.ok && isRecord(res.data) && isRecord(res.data.swipe) ? res.data.swipe : null);
        }
        return swipes.get(swipeId) ?? null;
    };
    const breakdowns = new Map();
    const breakdownOf = async (breakdownId) => {
        if (!breakdowns.has(breakdownId)) {
            const res = await deps.get(`${SWIPE_BREAKDOWNS_PATH}?id=${encodeURIComponent(breakdownId)}`);
            breakdowns.set(breakdownId, res.ok ? breakdownReadOf(res.data) : null);
        }
        return breakdowns.get(breakdownId) ?? null;
    };
    const rows = [];
    for (const video of videos) {
        const { src, write, run } = peekVideo(state, video);
        let word = "not started";
        let runCost = null;
        let writeCostUsd = null;
        let note = null;
        if (run?.runId) {
            const res = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(run.runId)}`);
            if (res.ok) {
                word = runStateWord(res.data);
                runCost = runCostOf(res.data);
            }
            else {
                word = "unread";
                note = swipeErrorLine(res);
            }
        }
        else if (write?.swipeId && write.refused !== null) {
            word = "refused";
            note = `The writer refused: ${write.refused}`;
        }
        else if (write?.swipeId) {
            word = "written";
        }
        else if (src?.templateDone) {
            word = "template";
        }
        else if (src?.breakdownId) {
            const read = await breakdownOf(src.breakdownId);
            word = read?.template ? "template" : "breakdown";
            if (read && word === "breakdown")
                note = `Breakdown ${src.breakdownId}: ${STATUS_WORD[read.breakdown.status]}.`;
        }
        if (write?.swipeId)
            writeCostUsd = (await swipeOf(write.swipeId))?.costUsd ?? null;
        const lastError = run?.lastError ?? write?.lastError ?? src?.lastError ?? null;
        rows.push({ video, word, run, write, src, runCost, writeCostUsd, note, lastError });
    }
    if (opts.json) {
        return {
            code: 0,
            lines: [
                JSON.stringify({
                    ok: true,
                    sheet: sheetFile,
                    state: sheetStatePath(sheetFile),
                    videos: rows.map(({ video, word, run, write, src, runCost, writeCostUsd, lastError }) => ({
                        n: video.n,
                        source: video.source.given,
                        persona: video.persona?.name ?? null,
                        character: video.character.index,
                        state: word,
                        breakdownId: src?.breakdownId ?? null,
                        swipeId: write?.swipeId ?? null,
                        refused: write?.refused ?? null,
                        runId: run?.runId ?? null,
                        url: run?.watch ?? null,
                        cost: { writeUsd: writeCostUsd, runUsd: runCost?.usd ?? null, runSoFar: runCost ? runCost.soFar : null },
                        lastError,
                    })),
                }),
            ],
        };
    }
    const lines = [`The sheet ${sheetFile}.`, videoListLines(sheet, videos, personas)[0].replace(/:$/, "."), ""];
    for (const { video, word, run, write, runCost, writeCostUsd, note, lastError } of rows) {
        lines.push(`${video.n}. ${videoLabel(video)}: ${STATE_SENTENCE[word]}.`);
        if (note)
            lines.push(`   ${note}`);
        if (run?.runId)
            lines.push(`   Run ${run.runId}. ${run.watch ? `Watch it: ${run.watch}` : `Check it: exodus video status ${run.runId}`}`);
        else if (write?.swipeId)
            lines.push(`   Swipe ${write.swipeId}.`);
        const costs = [
            ...(writeCostUsd !== null
                ? [`the write ${usd(writeCostUsd)} on the member's key${sheet.characters.length > 1 ? ", shared by this persona's videos of this ad" : ""}`]
                : []),
            ...(run?.runId && word !== "unread"
                ? [runCost ? `the run ${usd(runCost.usd)}${runCost.soFar ? " so far" : ""}` : "the run: not reported"]
                : []),
        ];
        if (costs.length > 0)
            lines.push(`   Cost: ${costs.join("; ")}.`);
        if (lastError && !run?.runId && word !== "refused")
            lines.push(`   Last error: ${lastError}`);
    }
    return { code: 0, lines };
}
export async function swipeSheetFlow(given, opts, deps) {
    const { json } = opts;
    let sheetFile = given;
    try {
        const files = sheetFilesOf(deps);
        const real = files.realPath(given);
        if (real !== path.join(files.realPath(path.dirname(given)), path.basename(given)))
            sheetFile = real;
    }
    catch {
    }
    const read = readSwipeSheet(sheetFile, deps);
    if ("problem" in read)
        return failed(read.problem, json);
    const { sheet } = read;
    const listed = sheetVideos(sheet, opts.persona);
    if ("problem" in listed)
        return failed(listed.problem, json);
    const { videos, personas } = listed;
    if (opts.status || !opts.yes) {
        const stateRead = readSheetState(sheetFile, deps);
        if ("problem" in stateRead)
            return failed(stateRead.problem, json);
        if (opts.status)
            return sheetStatusFlow(sheet, sheetFile, videos, personas, stateRead.state, opts, deps);
        return sheetPaidFlow(sheet, sheetFile, videos, personas, stateRead.state, null, opts, deps, stateRead.missing);
    }
    const lock = await takeSheetLock(sheetFile, deps);
    if ("problem" in lock)
        return failed(lock.problem, json);
    try {
        const stateRead = readSheetState(sheetFile, deps);
        if ("problem" in stateRead)
            return failed(stateRead.problem, json);
        return await sheetPaidFlow(sheet, sheetFile, videos, personas, stateRead.state, lock.note, opts, deps);
    }
    finally {
        lock.release();
    }
}
const LOOKS_PATH = "/api/v2/video/script-runs";
const WHOAMI_PATH = "/api/v2/whoami";
async function startChecks(sheet, deps) {
    const { style, title } = sheet.start;
    if (style) {
        const res = await deps.get(LOOKS_PATH);
        if (!res.ok)
            return `The looks could not be read to check "style": ${swipeErrorLine(res)} Nothing was sent.`;
        const looks = isRecord(res.data) && Array.isArray(res.data.styles) ? res.data.styles : [];
        const slugs = looks.map((look) => look.slug).filter((slug) => typeof slug === "string");
        if (!slugs.includes(style)) {
            return `In the sheet, "style": "${style}" is not a look a swiped run can start on. The looks: ${slugs.join(", ") || "none listed"}.`;
        }
    }
    if (title) {
        const res = await deps.get(WHOAMI_PATH);
        if (!res.ok)
            return `This key could not be checked for "title": ${swipeErrorLine(res)} Nothing was sent.`;
        const role = isRecord(res.data) ? res.data.userRole : undefined;
        if (role !== "admin")
            return 'In the sheet, "title" names the ad, for admins only, and this key is not an admin\'s. Leave "title" out.';
    }
    return null;
}
async function lostProgressLines(sheet, sheetFile, state, missing, planned, deps) {
    const stateName = path.basename(sheetStatePath(sheetFile));
    const lines = [];
    if (missing) {
        const dir = path.dirname(sheetFile);
        const leftBehind = sheetFilesOf(deps)
            .listDir(dir)
            .filter((name) => name.endsWith(".state.json") && name !== stateName)
            .map((name) => ({ name, sheetName: name.slice(0, -".state.json".length) }))
            .filter(({ sheetName }) => sheetName && deps.statFile(path.join(dir, sheetName)) === null);
        for (const { name, sheetName } of leftBehind) {
            lines.push(`A saved progress file, ${name}, is beside this sheet for a sheet named ${sheetName} that is no longer there. If this sheet was renamed from ${sheetName}, rename ${name} to ${stateName} before the yes; without it the yes buys every step below again.`);
        }
        const res = await deps.get(SWIPES_PATH);
        const rows = res.ok && isRecord(res.data) && Array.isArray(res.data.swipes) ? res.data.swipes : [];
        const ours = rows.filter((row) => {
            if (row.outcome?.kind === "refused")
                return false;
            return planned.some(({ item, steps }) => {
                const breakdownId = steps.find((step) => step.step === "breakdown")?.have;
                if (breakdownId && row.breakdownId === breakdownId)
                    return true;
                if (item.source.kind === "url")
                    return row.source?.sourceUrl === item.source.url;
                if (item.source.kind === "file")
                    return row.source?.fileName === path.basename(item.source.file);
                return row.source?.sourceAdId === item.source.swipeAdId;
            });
        });
        if (ours.length > 0) {
            const named = ours.map((row) => (row.workflowRunId ? `${row._id} (video run ${row.workflowRunId})` : `${row._id} (no video yet)`)).join(", ");
            lines.push(`No saved progress was found beside this sheet (${stateName}), but this brand already has swipes of these ads: ${named}. The yes writes and starts them again, which is paid. If this sheet was run before from another folder or under another name, put its saved progress here as ${stateName} first.`);
        }
        return lines;
    }
    const inSheet = new Set(sheet.personas.length > 0 ? sheet.personas.map((persona) => persona.name) : [""]);
    for (const item of sheet.sources) {
        const src = state.sources[item.key];
        if (!src)
            continue;
        for (const [key, write] of Object.entries(src.writes)) {
            if (inSheet.has(key))
                continue;
            const runs = Object.values(write.runs);
            const runIds = runs.map((run) => run.runId).filter((id) => id !== null);
            const unseen = runs.map((run) => run.pending?.swipeId).filter((id) => id !== undefined);
            if (!write.swipeId && !write.pending && runIds.length === 0 && unseen.length === 0)
                continue;
            const who = key ? `persona "${key}"` : "the write with no persona";
            const had = [
                ...(write.swipeId ? [`swipe ${write.swipeId}`] : []),
                ...runIds.map((id) => `video run ${id}`),
            ];
            lines.push([
                `The saved progress for ${item.key} has ${who}, which is no longer in the sheet${had.length > 0 ? ` (${had.join(", ")})` : ""}. If it was renamed, the yes writes and starts it again under its new name, which is paid.`,
                ...unseen.map((id) => `It also has a start for it whose answer was never seen: check exodus video swipe show ${id} before the yes.`),
                ...(write.pending ? ["It also has a write for it whose end was never seen: check exodus video swipe list before the yes."] : []),
            ].join(" "));
        }
    }
    return lines;
}
const shellWord = (word) => (/^[\w./@%+=:,-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`);
async function sheetPaidFlow(sheet, sheetFile, videos, personas, state, lockNote, opts, deps, stateMissing = false) {
    const { json } = opts;
    const stateFile = sheetStatePath(sheetFile);
    for (const [index, item] of sheet.sources.entries()) {
        const src = state.sources[item.key];
        if (item.source.kind !== "file" || (src && src.kind === "file" && (src.breakdownId || src.templateDone)))
            continue;
        const checked = await swipeBreakdownFlow(item.source, { json: true, yes: false, wait: false }, deps);
        if (checked.code !== 0)
            return failed(`Source ${index + 1}: ${errorOf(answerOf(checked))}`, json);
    }
    const chosen = await sheetProduct(sheet, deps);
    if ("problem" in chosen)
        return failed(chosen.problem, json);
    const refusedStart = await startChecks(sheet, deps);
    if (refusedStart)
        return failed(refusedStart, json);
    const product = { id: chosen.product.id, name: chosen.product.name, picked: chosen.picked };
    const head = [...sheetHeadLines(sheet, sheetFile, personas, product), "", ...videoListLines(sheet, videos, personas)];
    const notUsed = notUsedOf(sheet, personas).names;
    const count = { videos: videos.length, ads: sheet.sources.length, personas: personas.filter(Boolean).length, characters: sheet.characters.length };
    const videosJson = videos.map((video) => ({
        n: video.n,
        source: video.source.given,
        persona: video.persona?.name ?? null,
        character: video.character.index,
    }));
    if (!opts.yes) {
        const planned = [];
        for (const item of sheet.sources) {
            const own = videos.filter((video) => video.source === item);
            planned.push({ item, steps: await plannedSteps(item, own, state, sheet, product.id, opts.retryRefused, deps) });
        }
        const needsYes = planned.some(({ steps }) => steps.some((step) => step.buy));
        const warning = videos.length > SHEET_VIDEO_WARNING ? [`That is ${videos.length} videos, more than ${SHEET_VIDEO_WARNING}. Check the count with the member before the yes.`] : [];
        const progressLost = await lostProgressLines(sheet, sheetFile, state, stateMissing, planned, deps);
        if (json) {
            return {
                code: 0,
                lines: [
                    JSON.stringify({
                        ok: true,
                        needsYes,
                        sheet: sheetFile,
                        state: stateFile,
                        product,
                        count,
                        videos: videosJson,
                        ...(warning.length > 0 ? { warning: warning[0] } : {}),
                        ...(progressLost.length > 0 ? { progressLost } : {}),
                        notUsed,
                        moved: sheet.moved,
                        sources: planned.map(({ item, steps }) => ({ source: item.given, steps })),
                        price: null,
                    }),
                ],
            };
        }
        return {
            code: 0,
            lines: [
                ...head,
                ...warning,
                ...progressLost,
                "",
                ...planned.flatMap(({ item, steps }, i) => [`Ad ${i + 1}: ${item.key}`, ...plannedLines(steps)]),
                "",
                ...(needsYes
                    ? [
                        ...(sheet.kind
                            ? [`The sheet's kind, ${sheet.kind}, is checked against each ad at its write, after that ad's breakdown and template are paid.`]
                            : []),
                        "The CLI prints no price for these steps.",
                        "Nothing that costs money was sent. On the member's yes, run the same command with --yes.",
                    ]
                    : ["Every step is done already. Nothing would be bought again."]),
            ],
        };
    }
    const files = sheetFilesOf(deps);
    const writeState = () => files.writeAtomic(stateFile, `${JSON.stringify(state, null, 2)}\n`);
    const reason = (err) => (err instanceof Error ? err.message : String(err));
    try {
        writeState();
    }
    catch (err) {
        return failed(`The state file ${stateFile} can't be written (${reason(err)}), so nothing was sent.`, json);
    }
    const save = () => {
        try {
            writeState();
        }
        catch (err) {
            throw new StateNotSaved(reason(err));
        }
    };
    const out = progress(opts);
    if (lockNote)
        out.say(lockNote);
    for (const line of head)
        out.say(line);
    const ctx = { sheet, sheetFile, state, productId: product.id, retryRefused: opts.retryRefused, save, say: out.say, deps };
    const outcomes = [];
    try {
        for (const [index, item] of sheet.sources.entries()) {
            out.say("");
            out.say(`Ad ${index + 1} of ${sheet.sources.length}: ${item.key}`);
            outcomes.push(...(await runSheetSource(item, videos.filter((video) => video.source === item), ctx)));
        }
    }
    catch (err) {
        if (!(err instanceof StateNotSaved))
            throw err;
        const why = `The state file ${stateFile} could not be saved (${err.message}), so the run stopped: a step it can't keep track of could be bought twice. Once the file can be written, run the same command again; it checks every step sent before and buys none of them twice.`;
        return json ? failed(why, json) : { code: 1, lines: [...out.kept, "", why] };
    }
    let waitsOk = true;
    if (opts.wait) {
        for (const outcome of outcomes) {
            if (!outcome.runId)
                continue;
            out.say("");
            out.say(`Waiting for video ${outcome.video.n}, run ${outcome.runId}.`);
            try {
                const waited = await waitFlow(outcome.runId, { json, ...(outcome.watch ? { url: outcome.watch } : {}), ...(json ? {} : { onProgressLine: opts.onProgressLine }) }, deps);
                if (waited.code !== 0)
                    waitsOk = false;
                if (json)
                    outcome.waited = answerOf(waited);
                else
                    for (const line of waited.lines)
                        out.say(line);
            }
            catch (err) {
                waitsOk = false;
                const why = `The wait stopped: ${describeFetchFailure(err)}. The run goes on: exodus video status ${outcome.runId}`;
                if (json)
                    outcome.waited = { ok: false, error: why };
                else
                    out.say(why);
            }
        }
    }
    const code = outcomes.every((outcome) => outcome.runId !== null) && waitsOk ? 0 : 1;
    if (json) {
        return {
            code,
            lines: [
                JSON.stringify({
                    ok: code === 0,
                    sheet: sheetFile,
                    state: stateFile,
                    product,
                    count,
                    notUsed,
                    moved: sheet.moved,
                    videos: outcomes.map(({ video, runId, watch, refused, stopped, waited }) => {
                        const { src, write } = peekVideo(state, video);
                        return {
                            n: video.n,
                            source: video.source.given,
                            persona: video.persona?.name ?? null,
                            character: video.character.index,
                            breakdownId: src?.breakdownId ?? null,
                            swipeId: write?.swipeId ?? null,
                            runId,
                            url: watch,
                            refused,
                            stopped,
                            ...(waited !== undefined ? { waited } : {}),
                        };
                    }),
                }),
            ],
        };
    }
    const summary = outcomes.map(({ video, runId, watch, stopped }) => runId
        ? `  ${video.n}. ${videoLabel(video)}: run ${runId}. ${watch ? `Watch it: ${watch}` : `Check it: exodus video status ${runId}`}`
        : `  ${video.n}. ${videoLabel(video)}: stopped at the ${stopped?.step ?? "start"}. ${stopped?.why ?? ""}`.trimEnd());
    return {
        code,
        lines: [
            ...out.kept,
            "",
            "Summary:",
            ...summary,
            `Where each video stands is kept in ${stateFile}. Run the same command again to go on where it stopped; no step is bought twice.`,
            `See each video's state: exodus video swipe run --sheet ${shellWord(sheetFile)} --status`,
        ],
    };
}
export async function runSwipePlan(plan, deps, onProgressLine) {
    const opts = { ...plan.opts, ...(onProgressLine ? { onProgressLine } : {}) };
    switch (plan.kind) {
        case "breakdown":
            return swipeBreakdownFlow(plan.source, opts, deps);
        case "status":
            return swipeStatusFlow(plan.breakdownId, opts, deps, plan.full);
        case "template":
            return swipeTemplateFlow(plan.breakdownId, opts, deps);
        case "products":
            return swipeProductsFlow(opts, deps);
        case "write":
            return swipeWriteFlow(plan.breakdownId, plan.ask, { ...opts, resendWhileRead: true }, deps);
        case "show":
            return swipeShowFlow(plan.swipeId, opts, deps);
        case "list":
            return swipeListFlow(opts, deps);
        case "picks":
            return swipePicksFlow(plan.section, opts, deps);
        case "find":
            return swipeFindFlow(plan.ask, opts, deps);
        case "start":
            return swipeStartFlow(plan.swipeId, plan.ask, opts, deps, plan.again, true);
        case "sheet":
            return swipeSheetReadFlow(plan.swipeId, opts, deps);
        case "sheet-set":
            return swipeSheetSetFlow(plan.swipeId, plan.picks, opts, deps, plan.peopleMaxUsd);
        case "sheet-price":
            return swipeSheetPriceFlow(plan.swipeId, opts, deps);
        case "sheet-people":
            return swipeSheetPeopleFlow(plan.swipeId, plan.count, plan.maxUsd, opts, deps);
        case "sheet-voices":
            return swipeSheetVoicesFlow(plan.swipeId, opts, deps);
        case "sheet-samples":
            return swipeSheetSamplesFlow(plan, opts, deps);
        case "sheet-cast":
            return swipeSheetCastFlow(plan, opts, deps);
        case "sheet-lyric":
            return swipeSheetLyricFlow(plan.swipeId, plan.maxUsd, opts, deps);
        case "new":
            return swipeOwnFlow(plan.ask, opts, deps);
        case "run":
            return swipeSheetFlow(plan.sheetFile, { ...opts, retryRefused: plan.retryRefused, status: plan.status, persona: plan.persona }, deps);
    }
}

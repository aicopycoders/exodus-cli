import { ABOUT_FILM, AD_HEADING, CAST, castNames, CUE_LINE, LONE_LABEL, NOTES_PART, SHOUTED_CUE, speakers, SPOKEN_LABEL, timings, turnOf, withoutDirections, } from "./script-labels.js";
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/, RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;
const plain = (line) => line.trim().replace(/^>\s?/, "").replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2");
const labelOf = (line) => { const [, name, number] = SPOKEN_LABEL.exec(line) ?? LONE_LABEL.exec(line) ?? []; return name ? { name: name.toLowerCase(), number } : null; };
function afterFrontMatter(lines) {
    const end = lines[0]?.trim() === "---" ? lines.findIndex((line, at) => at > 0 && line.trim() === "---") : -1;
    return end > 0 && lines.slice(1, end).every((line) => /^\s*(?:[\w -]+:.*|- .*)?$/.test(line)) ? lines.slice(end + 1) : lines;
}
const bare = (line) => HEADING.exec(line)?.[1] ?? line;
const isBody = (label) => !!label?.name.startsWith("body");
function adsIn(lines) {
    const count = (numbers) => new Set(numbers.filter(Boolean)).size;
    const labels = lines.map((line) => labelOf(bare(line)));
    return Math.max(count(lines.map((line) => AD_HEADING.exec(bare(line))?.[1])), count(labels.map((label) => isBody(label) ? label.number : undefined)), labels.some(isBody) ? 0 : count(labels.map((label) => label?.name === "hook" ? label.number : undefined)));
}
const some = (count, one) => count === 1 ? `1 ${one}` : `${count} ${one}s`;
const leftOut = ({ hooks, around, cast, timed, directions, names }) => [
    ...(hooks ? [hooks === 1 ? "the other hook" : `the ${hooks} other hooks`] : []), ...(around ? ["the notes around the script"] : []), ...(cast ? ["the cast list"] : []),
    ...(names.size ? [`the speakers' names (${[...names].join(", ")})`] : []), ...(timed ? ["the timings"] : []),
    ...(directions ? [some(directions, "stage direction")] : []),
];
function spokenParts(lines, tally) {
    const label = (line) => { const title = HEADING.exec(line)?.[1]; return title ? labelOf(title) : null; };
    if (!lines.some((line) => /^(?:hook|body)/.test(label(line)?.name ?? "")))
        return lines;
    let spoken = false;
    return lines.filter((line) => {
        if (HEADING.test(line))
            spoken = label(line) !== null;
        if (RULE.test(line))
            spoken = false;
        if (!spoken && line)
            tally.around = true;
        return spoken;
    });
}
function fromTheHook(lines, tally) {
    const hook = lines.findIndex((line) => labelOf(bare(line))?.name === "hook");
    return lines.filter((line, at) => {
        const about = at < hook && (HEADING.test(line) || ABOUT_FILM.test(line) || AD_HEADING.test(line));
        tally.around ||= about;
        return !about;
    });
}
function firstHook(lines, tally) {
    const labels = lines.map((line) => labelOf(bare(line)));
    const numbers = [...new Set(labels.flatMap((label) => label?.name === "hook" && label.number ? label.number : []))];
    if (numbers.length < 2)
        return lines;
    tally.hooks = numbers.length - 1;
    let at;
    return lines.filter((line, i) => {
        const label = labels[i];
        if (label)
            at = label.name === "hook" ? label.number : undefined;
        return !line || !at || at === numbers[0];
    });
}
function withoutNotes(lines, tally) {
    const cast = [];
    let skip = "";
    const kept = lines.filter((line) => {
        const title = HEADING.exec(line)?.[1];
        if (skip === "blank" && !line)
            skip = "";
        if (title)
            skip = "";
        if (skip) {
            if (tally.cast)
                cast.push(...castNames(line));
            return false;
        }
        if (CAST.test(line)) {
            tally.cast = true;
            cast.push(...castNames(line.replace(CAST, "")));
            skip = "blank";
            return false;
        }
        if (!NOTES_PART.test(title ?? (line.endsWith(":") ? line : "")))
            return true;
        tally.around = true;
        skip = title ? "heading" : "blank";
        return false;
    });
    return { lines: kept, cast };
}
function spokenLine(line, at, tally) {
    const untimed = at.time(line);
    if (untimed !== null)
        tally.timed = true;
    let text = untimed ?? line;
    const title = HEADING.exec(text)?.[1], ad = AD_HEADING.exec(title ?? text);
    if (ad && (title || ABOUT_FILM.test(ad[2] ?? "")))
        return null;
    text = ad ? ad[2] ?? "" : title ?? text;
    if (!text || RULE.test(text) || LONE_LABEL.test(text))
        return null;
    if (CUE_LINE.test(text) || SHOUTED_CUE.test(text))
        return (tally.directions++, null);
    text = text.replace(SPOKEN_LABEL, "");
    const turn = turnOf(text), theirs = turn && at.who.has(turn.name);
    if (theirs) {
        tally.names.add(turn.name);
        if (turn.aside)
            tally.directions++;
        text = turn.said;
    }
    const { line: said, dropped } = withoutDirections(text);
    tally.directions += dropped;
    if (!/[\p{L}\p{N}]/u.test(said))
        return dropped || theirs ? null : said || null;
    return theirs && at.quoted && !/^["“]/.test(said) ? `"${said}"` : said;
}
export function spokenWords(text) {
    const whole = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
    const read = afterFrontMatter(whole.split("\n")).map(plain), ads = adsIn(read);
    if (ads > 1)
        return { words: whole, left: [], ads };
    const tally = { hooks: 0, around: false, cast: false, timed: false, directions: 0, names: new Set() };
    const { lines, cast } = withoutNotes(firstHook(fromTheHook(spokenParts(read, tally), tally), tally), tally);
    const time = timings(lines), clear = lines.filter((line, at) => !(/^\d+$/.test(line) && time(lines[at + 1] ?? "") !== null && lines[at + 1].includes("-->")));
    const said = clear.map((line) => time(line) ?? line), turns = said.map(turnOf).filter((turn) => turn !== null);
    const who = speakers(turns, cast, said.filter(Boolean).length);
    const out = [];
    for (const line of clear) {
        if (!line)
            out.push("");
        else {
            const spoken = spokenLine(line, { time, who, quoted: who.size > 1 }, tally);
            if (spoken !== null)
                out.push(spoken);
        }
    }
    const words = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return words.length < 3 ? { words: whole, left: [] } : { words, left: leftOut(tally) };
}

const NUMBER = String.raw `(?:\s*#?\s*(\d+)(?:\s*\/\s*\d+)?)?`;
const ASIDE = String.raw `(?:\s*[\[(][^\])]*[\])])?`;
const SPOKEN = String.raw `hook|body(?: copy)?|cta|call to action|intro|outro|vo|v\.o\.|voice[- ]?over|narrator|narration|audio|dialogue|spoken|on[- ]screen(?: text)?|text on screen|text overlay|title card|SUPER`;
export const SPOKEN_LABEL = new RegExp(String.raw `^(${SPOKEN})${NUMBER}${ASIDE}\s*:\s*`, "i");
export const LONE_LABEL = new RegExp(String.raw `^(?:(${SPOKEN}|script|open|close)${NUMBER}${ASIDE}|(?:take|scene|shot)\s*#?\s*\d+)\s*:?$`, "i");
const CUE = String.raw `(?:setting|visuals?|b-?roll|sfx|sound(?: effects?| fx)?|music|camera|wardrobe|location|transition|(?:editor'?s? |edit |production |director'?s? )notes?)`;
export const CUE_LINE = new RegExp(String.raw `^(?:${CUE}|(?:scene|shot)\s*#?\s*\d*[^:]{0,40})\s*:`, "i");
export const SHOUTED_CUE = /^(?:(?:INT|EXT)[./]|(?:ACTION|PROPS|CUT TO|SMASH CUT|FADE (?:IN|OUT|TO BLACK))\b|(?:SCENE|SHOT)\s*#?\s*\d+\b)/;
export const NOTES_PART = /^(?:cast|characters|shot ?list|b-?roll|(?:production |director'?s? )?notes|directions?|visuals?|setting|wardrobe|props|music|storyboard|choices|what was sent|the prompt\b.*)\s*:?$/i;
export const CAST = /^(?:cast|characters|talent)\s*:\s*/i;
const MEASURE = String.raw `(?:\d{1,3}\s*(?:s|secs?|seconds|min(?:ute)?s?)|\d{1,2}:\d{1,2})\b`;
export const ABOUT_FILM = new RegExp(String.raw `^(?:length|duration|run ?time|format|aspect(?: ratio)?)\s*:.*\b${MEASURE}|\([^()]*\b${MEASURE}[^()]*\)$`, "i");
export const AD_HEADING = /^(?:ad|script|variant|version)\s*#?\s*(\d+)\b\s*(?:(?::|[.)·–—-](?=\s|$))\s*(.*))?$/i;
const DOES = String.raw `pauses?|beat|laugh|chuckl|sigh|scoff|smil|grin|nod|shrug|whisper|shout|gasp|lean|gestur|deadpan|sarcastic|cuts? (?:to|back)|fades?|zoom|camera|close[- ]?up|wide shot|b-?roll|holds?\b|holding|points?\b|pointing|picks? up|looks? (?:at|to|up|down|into)|turns? to|walks?\b|sits\b|stands\b|music|sfx|sound|vo\b|v\.o|o\.s|off[- ]?screen|on[- ]?screen|to (?:the )?(?:camera|lens)|cont'?d`;
const DIRECTION = new RegExp(String.raw `^(?:${DOES})`, "i");
const SOMEONE_DOES = /^(?:she|he|they|we see|the camera)\b.*[^.!?…]$/i;
const TO_FILL_IN = /^(?=.{1,40}$)(?:your|insert|product|brand|company|name|link|price|offer|discount|city|state|url|number|date|code|age)\b|\b(?:name|link|price|city|url|code|number)$/i;
export function withoutDirections(line) {
    let dropped = 0;
    const drop = (gone, whole) => gone ? (dropped++, " ") : whole;
    const whole = /^[(*]([^()*]+)[)*]$/.exec(line);
    if (whole && (DIRECTION.test(whole[1]) || (line.startsWith("(") && SOMEONE_DOES.test(whole[1]))))
        return { line: "", dropped: 1 };
    const kept = line.replace(/\[([^\]]*)\](?!\()/g, (all, inside) => drop(!TO_FILL_IN.test(inside.trim()), all))
        .replace(/\(([^()]*)\)/g, (all, inside) => drop(DIRECTION.test(inside.trim()), all));
    return { line: dropped ? kept.replace(/\s+/g, " ").replace(/ ([,.!?;:…])/g, "$1").trim() : line, dropped };
}
const TIME = String.raw `\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?`;
const TO = String.raw `\s*(?:-->|-|–|—)\s*`;
const SPAN = String.raw `(?:${TIME}${TO}${TIME}|\d{1,3}${TO}\d{1,3}\s*(?:s|secs?|seconds))`;
const IN_BRACKETS = new RegExp(String.raw `^[\[(]\s*(?:${SPAN}|${TIME}|\d{1,3}\s*(?:s|secs?|seconds))\s*[\])]\s*[:|–—-]?\s*`, "i");
const BARE_SPAN = new RegExp(String.raw `^${SPAN}\s*(?:[:|–—-]\s*|$)`, "i"), ANY_SPAN = new RegExp(String.raw `^${SPAN}\s*[:|–—-]?\s*`, "i");
const BARE_TIME = new RegExp(String.raw `^${TIME}(?:\s+|$)`);
export function timings(lines) {
    const many = (pattern, most) => lines.filter((line) => pattern.test(line)).length >= most;
    const patterns = [IN_BRACKETS, many(ANY_SPAN, 2) ? ANY_SPAN : BARE_SPAN, ...(many(BARE_TIME, 3) ? [BARE_TIME] : [])];
    return (line) => {
        const found = patterns.find((pattern) => pattern.test(line));
        return found ? line.replace(found, "") : null;
    };
}
const LABELLED = /^([A-Z][\w.'’-]*(?: [A-Z0-9][\w.'’-]*){0,2})(\s*[\[(][^\])]*[\])])?\s*:\s*(.*)$/;
const ROLES = /^(?:host|guest|interviewer|interviewee|moderator|reporter|anchor|announcer|expert|doctor|nurse|patient|customer|caller|agent|supervisor|officer|judge|spokesperson|presenter|speaker|actor|creator|man|woman|guy|girl|boy|kid|mom|dad|person)\b/i;
const OF_THE_AD = /^(?:warning|fact|myth|truth|lie|step|day|week|month|year|reason|q|a|question|answer|p\.?p?\.?s\.?|note|before|after|then|now|results?|offer|bonus|price|free|new|update|edit|tip|rule|problem|solution|proof|guarantee|today|tonight|yesterday|tomorrow|morning|night|(?:mon|tues|wednes|thurs|fri|satur|sun)day|me|you|them|they|us|him|her|pros?|cons?|headline|description|subject|from|to|date|ingredients|wanted|lost|found|option|part|chapter|round|level|number)\b/i;
export function turnOf(line) {
    const [, name, aside, said] = LABELLED.exec(line) ?? [];
    return name && !OF_THE_AD.test(name) && !SPOKEN_LABEL.test(line) ? { name, aside: !!aside, said } : null;
}
export const castNames = (line) => [/^[-•*\s]*([A-Z][\w.'’-]*(?: [A-Z][\w.'’-]*)?)/.exec(line)?.[1] ?? [], line.match(/\b[A-Z]{3,}(?: [A-Z]{3,})?\b/g) ?? []].flat();
export function speakers(turns, cast, lineCount) {
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    const times = (name) => turns.filter((turn) => turn.name === name).length;
    const names = [...new Set(turns.map(({ name }) => name))], shouted = (name) => name === name.toUpperCase();
    const takingTurns = (some) => some.length > 1 && some.some((name) => times(name) > 1) &&
        some.reduce((sum, name) => sum + times(name), 0) * 2 >= lineCount;
    const talk = takingTurns(names), shout = takingTurns(names.filter(shouted)) || (names.filter(shouted).length > 1 && names.some((name) => shouted(name) && ROLES.test(name)));
    return new Set(names.filter((name) => cast.some((one) => same(one, name)) || turns.some((turn) => turn.name === name && turn.aside) ||
        (ROLES.test(name) && (shouted(name) || talk || times(name) > 1)) || (shouted(name) && (shout || times(name) > 1)) || talk));
}

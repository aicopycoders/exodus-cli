// The words around a script's words: labels, shots, sounds, timings, and the names of the people who speak. Each pattern
// takes only what no ad would say, because a script that is plain words has to come through untouched (script-words.ts).

const NUMBER = String.raw`(?:\s*#?\s*(\d+)(?:\s*\/\s*\d+)?)?`;
const ASIDE = String.raw`(?:\s*[\[(][^\])]*[\])])?`;
const SPOKEN = String.raw`hook|body(?: copy)?|cta|call to action|intro|outro|vo|v\.o\.|voice[- ]?over|narrator|narration|audio|dialogue|spoken|on[- ]screen(?: text)?|text on screen|text overlay|title card|SUPER`;
/** "HOOK 2 (0-3s): ": the label goes, the words after it stay. */
export const SPOKEN_LABEL = new RegExp(String.raw`^(${SPOKEN})${NUMBER}${ASIDE}\s*:\s*`, "i");
/** A line that is only a label. */
export const LONE_LABEL = new RegExp(String.raw`^(?:(${SPOKEN}|script|open|close)${NUMBER}${ASIDE}|(?:take|scene|shot)\s*#?\s*\d+)\s*:?$`, "i");

const CUE = String.raw`(?:setting|visuals?|b-?roll|sfx|sound(?: effects?| fx)?|music|camera|wardrobe|location|transition|(?:editor'?s? |edit |production |director'?s? )notes?)`;
/** A line about the picture or the sound. What only a script would shout ("ACTION:") counts in capitals alone. */
export const CUE_LINE = new RegExp(String.raw`^(?:${CUE}|(?:scene|shot)\s*#?\s*\d*[^:]{0,40})\s*:`, "i");
export const SHOUTED_CUE = /^(?:(?:INT|EXT)[./]|(?:ACTION|PROPS|CUT TO|SMASH CUT|FADE (?:IN|OUT|TO BLACK))\b|(?:SCENE|SHOT)\s*#?\s*\d+\b)/;

/** A part of the file that is about the script. */
export const NOTES_PART = /^(?:cast|characters|shot ?list|b-?roll|(?:production |director'?s? )?notes|directions?|visuals?|setting|wardrobe|props|music|storyboard|choices|what was sent|the prompt\b.*)\s*:?$/i;
export const CAST = /^(?:cast|characters|talent)\s*:\s*/i;
/** How long the film is or what shape it has: "Length: 45 seconds", "The Mail Carrier (45s, 9:16)". */
const MEASURE = String.raw`(?:\d{1,3}\s*(?:s|secs?|seconds|min(?:ute)?s?)|\d{1,2}:\d{1,2})\b`;
export const ABOUT_FILM = new RegExp(String.raw`^(?:length|duration|run ?time|format|aspect(?: ratio)?)\s*:.*\b${MEASURE}|\([^()]*\b${MEASURE}[^()]*\)$`, "i");
/** The number of an ad, and what stands after it: its name or its first words. "Version 2.0 is here" is neither. */
export const AD_HEADING = /^(?:ad|script|variant|version)\s*#?\s*(\d+)\b\s*(?:(?::|[.)·–—-](?=\s|$))\s*(.*))?$/i;

const DOES = String.raw`pauses?|beat|laugh|chuckl|sigh|scoff|smil|grin|nod|shrug|whisper|shout|gasp|lean|gestur|deadpan|sarcastic|cuts? (?:to|back)|fades?|zoom|camera|close[- ]?up|wide shot|b-?roll|holds?\b|holding|points?\b|pointing|picks? up|looks? (?:at|to|up|down|into)|turns? to|walks?\b|sits\b|stands\b|music|sfx|sound|vo\b|v\.o|o\.s|off[- ]?screen|on[- ]?screen|to (?:the )?(?:camera|lens)|cont'?d`;
const DIRECTION = new RegExp(String.raw`^(?:${DOES})`, "i");
const SOMEONE_DOES = /^(?:she|he|they|we see|the camera)\b.*[^.!?…]$/i;
/** Square brackets a member fills in, or that stand for a word of the ad. */
const TO_FILL_IN = /^(?=.{1,40}$)(?:your|insert|product|brand|company|name|link|price|offer|discount|city|state|url|number|date|code|age)\b|\b(?:name|link|price|city|url|code|number)$/i;

/** The line without what somebody does while they speak, and how many of those there were. */
export function withoutDirections(line: string): { line: string; dropped: number } {
  let dropped = 0;
  const drop = (gone: boolean, whole: string) => gone ? (dropped++, " ") : whole;
  const whole = /^[(*]([^()*]+)[)*]$/.exec(line);
  if (whole && (DIRECTION.test(whole[1]) || (line.startsWith("(") && SOMEONE_DOES.test(whole[1])))) return { line: "", dropped: 1 };
  const kept = line.replace(/\[([^\]]*)\](?!\()/g, (all, inside: string) => drop(!TO_FILL_IN.test(inside.trim()), all))
    .replace(/\(([^()]*)\)/g, (all, inside: string) => drop(DIRECTION.test(inside.trim()), all));
  return { line: dropped ? kept.replace(/\s+/g, " ").replace(/ ([,.!?;:…])/g, "$1").trim() : line, dropped };
}

const TIME = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?`;
const TO = String.raw`\s*(?:-->|-|–|—)\s*`;
const SPAN = String.raw`(?:${TIME}${TO}${TIME}|\d{1,3}${TO}\d{1,3}\s*(?:s|secs?|seconds))`;
const IN_BRACKETS = new RegExp(String.raw`^[\[(]\s*(?:${SPAN}|${TIME}|\d{1,3}\s*(?:s|secs?|seconds))\s*[\])]\s*[:|–—-]?\s*`, "i");
const BARE_SPAN = new RegExp(String.raw`^${SPAN}\s*(?:[:|–—-]\s*|$)`, "i"), ANY_SPAN = new RegExp(String.raw`^${SPAN}\s*[:|–—-]?\s*`, "i");
const BARE_TIME = new RegExp(String.raw`^${TIME}(?:\s+|$)`);

/** Takes the time off the front of a line. A bare one only goes when the file is a list of them: an ad can open on "3:17 AM". */
export function timings(lines: readonly string[]): (line: string) => string | null {
  const many = (pattern: RegExp, most: number) => lines.filter((line) => pattern.test(line)).length >= most;
  const patterns = [IN_BRACKETS, many(ANY_SPAN, 2) ? ANY_SPAN : BARE_SPAN, ...(many(BARE_TIME, 3) ? [BARE_TIME] : [])];
  return (line) => {
    const found = patterns.find((pattern) => pattern.test(line));
    return found ? line.replace(found, "") : null;
  };
}

const LABELLED = /^([A-Z][\w.'’-]*(?: [A-Z0-9][\w.'’-]*){0,2})(\s*[\[(][^\])]*[\])])?\s*:\s*(.*)$/;
const ROLES = /^(?:host|guest|interviewer|interviewee|moderator|reporter|anchor|announcer|expert|doctor|nurse|patient|customer|caller|agent|supervisor|officer|judge|spokesperson|presenter|speaker|actor|creator|man|woman|guy|girl|boy|kid|mom|dad|person)\b/i;
/** Labels an ad says itself. */
const OF_THE_AD = /^(?:warning|fact|myth|truth|lie|step|day|week|month|year|reason|q|a|question|answer|p\.?p?\.?s\.?|note|before|after|then|now|results?|offer|bonus|price|free|new|update|edit|tip|rule|problem|solution|proof|guarantee|today|tonight|yesterday|tomorrow|morning|night|(?:mon|tues|wednes|thurs|fri|satur|sun)day|me|you|them|they|us|him|her|pros?|cons?|headline|description|subject|from|to|date|ingredients|wanted|lost|found|option|part|chapter|round|level|number)\b/i;

export interface Turn { name: string; aside: boolean; said: string }
/** "JENNA [to the lens]: words", whoever turns out to be a speaker. */
export function turnOf(line: string): Turn | null {
  const [, name, aside, said] = LABELLED.exec(line) ?? [];
  return name && !OF_THE_AD.test(name) && !SPOKEN_LABEL.test(line) ? { name, aside: !!aside, said } : null;
}

/** The names in a cast line: "Jenna, the HOST, woman, 30s" is Jenna and HOST. */
export const castNames = (line: string): string[] =>
  [/^[-•*\s]*([A-Z][\w.'’-]*(?: [A-Z][\w.'’-]*)?)/.exec(line)?.[1] ?? [], line.match(/\b[A-Z]{3,}(?: [A-Z]{3,})?\b/g) ?? []].flat();

/** Who speaks in the file. A name counts when the cast has it, when what they do stands beside it, or when people take turns. */
export function speakers(turns: readonly Turn[], cast: readonly string[], lineCount: number): Set<string> {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const times = (name: string) => turns.filter((turn) => turn.name === name).length;
  const names = [...new Set(turns.map(({ name }) => name))], shouted = (name: string) => name === name.toUpperCase();
  const takingTurns = (some: readonly string[]) => some.length > 1 && some.some((name) => times(name) > 1) &&
    some.reduce((sum, name) => sum + times(name), 0) * 2 >= lineCount;
  const talk = takingTurns(names), shout = takingTurns(names.filter(shouted)) || (names.filter(shouted).length > 1 && names.some((name) => shouted(name) && ROLES.test(name)));
  return new Set(names.filter((name) => cast.some((one) => same(one, name)) || turns.some((turn) => turn.name === name && turn.aside) ||
    (ROLES.test(name) && (shouted(name) || talk || times(name) > 1)) || (shouted(name) && (shout || times(name) > 1)) || talk));
}

import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { evidenceLines } from "./idea-list.js";
export const IDEAS_HELP = `exodus script ideas [options]
  Finds new ad ideas for the brand and puts them in its idea list.
    --source <place>         swipes, winners, comments, templates, stories, zeitgeist (news), niches, research or matrix (gaps)
                             Default: saved choices or available brand sources. Ask for stories, niches or gaps explicitly.
                             Stories need facts, niches also need a buyer, and gaps need best ads.
    --evidence <file>        Required for news and research. JSON list of up to 30 items.
                             Each needs source, quote (up to 600 characters) and link.
                             Include date for news. Optional: one line in about.
    --count <n>              1 to 25 ideas in total. Default: 25 with templates, otherwise 12
    --from <place>           Same as --source. Repeat or mix the two to add places.
    --model <id>             Default: the idea writer's own model`;
export const IDEAS_FLAGS = ["from", "source", "evidence", "count", "model", "product", "facts-file", "quote"];
export const IDEA_PLACES = ["swipes", "winners", "comments", "templates", "stories", "zeitgeist", "niches", "research", "matrix"];
export function placesOf(values) {
    if (!values)
        return undefined;
    const places = [...new Set(values.map((value) => value.trim().toLowerCase()))];
    return places.every((place) => IDEA_PLACES.includes(place)) ? places : null;
}
export function ideaLines(ideas) {
    return [
        ...ideas.flatMap(({ key, title, line, from, note, ...evidence }) => [
            `${outsideLine(key)} · ${outsideLine(title)} · from ${outsideLine(note || from)}`,
            ...outsideBlock(line), ...evidenceLines(evidence),
        ]),
        ...(ideas.some((idea) => idea.sourceHook) ? ["For an idea with a hook to follow, save that hook in hook.txt, edit it if needed and add --hook-words @hook.txt."] : []),
        'To make hooks of one, save its title and its line in a file: exodus script hooks --idea @idea.txt. It shows the price first.',
    ];
}

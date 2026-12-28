import { outsideBlock, outsideLine } from "../lib/outside-text.js";
export const IDEAS_HELP = `exodus script ideas [options]
  Finds new ad ideas for the brand and puts them in its idea list.
    --from <place>           swipes, winners or comments. Repeat it for more places. Default: the ones the brand has on
    --model <id>             Default: the idea writer's own model`;
export const IDEAS_FLAGS = ["from", "model", "product", "facts-file", "quote"];
export const IDEA_PLACES = ["swipes", "winners", "comments"];
export function placesOf(values) {
    if (!values)
        return undefined;
    const places = [...new Set(values.map((value) => value.trim().toLowerCase()))];
    return places.every((place) => IDEA_PLACES.includes(place)) ? places : null;
}
export function ideaLines(ideas) {
    return [
        ...ideas.flatMap(({ key, title, line, from, note }) => [
            `${outsideLine(key)} · ${outsideLine(title)} · from ${outsideLine(note || from)}`,
            ...outsideBlock(line),
        ]),
        'To make hooks of one, save its title and its line in a file: exodus script hooks --idea @idea.txt. It shows the price first.',
    ];
}

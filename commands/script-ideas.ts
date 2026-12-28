/**
 * `exodus script ideas`: new ad ideas for the active brand, from its saved ads, its own best ads and the comments under
 * them. The press, the wait and `script show` are script.ts's; this file has its help, its request and its lines.
 */
import { outsideBlock, outsideLine } from "../lib/outside-text.js";

export const IDEAS_HELP = `exodus script ideas [options]
  Finds new ad ideas for the brand and puts them in its idea list.
    --from <place>           swipes, winners or comments. Repeat it for more places. Default: the ones the brand has on
    --model <id>             Default: the idea writer's own model`;
export const IDEAS_FLAGS = ["from", "model", "product", "facts-file", "quote"];
export const IDEA_PLACES = ["swipes", "winners", "comments"];

/** One idea of a run (`ScriptIdeaView` of convex/lib/scriptwriter/wire.ts). */
export interface IdeaLine { key: string; title: string; line: string; from: string; note?: string }

/** The places of `--from`, once each. Null when one of them is no place. */
export function placesOf(values: string[] | undefined): string[] | undefined | null {
  if (!values) return undefined;
  const places = [...new Set(values.map((value) => value.trim().toLowerCase()))];
  return places.every((place) => IDEA_PLACES.includes(place)) ? places : null;
}

/** The ideas a run put in the list, each with the key that picks it. */
export function ideaLines(ideas: IdeaLine[]): string[] {
  return [
    ...ideas.flatMap(({ key, title, line, from, note }) => [
      `${outsideLine(key)} · ${outsideLine(title)} · from ${outsideLine(note || from)}`,
      ...outsideBlock(line),
    ]),
    // The words of an idea stay out of the command: they are not ours, and a shell would read them.
    'To make hooks of one, save its title and its line in a file: exodus script hooks --idea @idea.txt. It shows the price first.',
  ];
}

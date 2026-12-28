/**
 * `exodus script ideas`: new ad ideas for the active brand, from its saved ads, its own best ads and the comments under
 * them. The press, the wait and `script show` are script.ts's; this file has its help, its request and its lines.
 */
import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { evidenceLines, type Evidence } from "./idea-list.js";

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

/** One idea of a run (`ScriptIdeaView` of convex/lib/scriptwriter/wire.ts). */
export interface IdeaLine extends Evidence { part?: number; key: string; title: string; line: string; from: string; note?: string }

/** The places of `--from`, once each. Null when one of them is no place. */
export function placesOf(values: string[] | undefined): string[] | undefined | null {
  if (!values) return undefined;
  const places = [...new Set(values.map((value) => value.trim().toLowerCase()))];
  return places.every((place) => IDEA_PLACES.includes(place)) ? places : null;
}

/** The ideas a run put in the list, each with the key that picks it. */
export function ideaLines(ideas: IdeaLine[]): string[] {
  return [
    ...ideas.flatMap(({ key, title, line, from, note, ...evidence }) => [
      `${outsideLine(key)} · ${outsideLine(title)} · from ${outsideLine(note || from)}`,
      ...outsideBlock(line), ...evidenceLines(evidence),
    ]),
    ...(ideas.some((idea) => idea.sourceHook) ? ["For an idea with a hook to follow, save that hook in hook.txt, edit it if needed and add --hook-words @hook.txt."] : []),
    // The words of an idea stay out of the command: they are not ours, and a shell would read them.
    'To make hooks of one, save its title and its line in a file: exodus script hooks --idea @idea.txt. It shows the price first.',
  ];
}

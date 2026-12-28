import { type Evidence } from "./idea-list.js";
export declare const IDEAS_HELP = "exodus script ideas [options]\n  Finds new ad ideas for the brand and puts them in its idea list.\n    --source <place>         swipes, winners, comments, templates, stories, zeitgeist (news), niches, research or matrix (gaps)\n                             Default: saved choices or available brand sources. Ask for stories, niches or gaps explicitly.\n                             Stories need facts, niches also need a buyer, and gaps need best ads.\n    --evidence <file>        Required for news and research. JSON list of up to 30 items.\n                             Each needs source, quote (up to 600 characters) and link.\n                             Include date for news. Optional: one line in about.\n    --count <n>              1 to 25 ideas in total. Default: 25 with templates, otherwise 12\n    --from <place>           Same as --source. Repeat or mix the two to add places.\n    --model <id>             Default: the idea writer's own model";
export declare const IDEAS_FLAGS: string[];
export declare const IDEA_PLACES: string[];
export interface IdeaLine extends Evidence {
    part?: number;
    key: string;
    title: string;
    line: string;
    from: string;
    note?: string;
}
export declare function placesOf(values: string[] | undefined): string[] | undefined | null;
export declare function ideaLines(ideas: IdeaLine[]): string[];

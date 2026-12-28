export declare const IDEAS_HELP = "exodus script ideas [options]\n  Finds new ad ideas for the brand and puts them in its idea list.\n    --from <place>           swipes, winners or comments. Repeat it for more places. Default: the ones the brand has on\n    --model <id>             Default: the idea writer's own model";
export declare const IDEAS_FLAGS: string[];
export declare const IDEA_PLACES: string[];
export interface IdeaLine {
    key: string;
    title: string;
    line: string;
    from: string;
    note?: string;
}
export declare function placesOf(values: string[] | undefined): string[] | undefined | null;
export declare function ideaLines(ideas: IdeaLine[]): string[];

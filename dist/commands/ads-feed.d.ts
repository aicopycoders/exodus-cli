import { type FlowResult } from "../lib/meta-ads.js";
declare const help: {
    feed: string;
    brands: string;
};
type Action = keyof typeof help;
export declare function subcommandHelp(): string | null;
export declare function browseFind(action: Action): Promise<FlowResult>;
export {};

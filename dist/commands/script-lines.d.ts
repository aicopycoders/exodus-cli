import { type ScriptRunKind } from "../lib/script-kinds.js";
import { type IdeaLine } from "./script-ideas.js";
export declare const COMMAND = "exodus script";
export declare const HOOKS_HELP = "exodus script hooks [options]\n  Writes about ten hooks. Every option can be left out.\n    --for-ad <@file|runId#number>  Get new openings. Leave a blank line after the first paragraph. Your ad stays unchanged.\n                                  Leave out --idea, --structure and --follow-ad.\n    --more <runId>           Ten more like the starred hooks in that chat, with the same bot and product\n    --pick 2,5               With --more, use these numbers in place of stars\n    --notes <text|@file>     With --more, tell the bot what to change\n    --idea <text>            What the ad is about\n    --hook-words <text>      Words to follow, such as a saved idea\u2019s hook in @hook.txt\n    --structure <name>       For example 'Timeline', or 'Timeline > Positive (1st Person)'\n    --awareness <level>      unaware, problem-aware, solution-aware, product-aware, most-aware\n    --funnel <step>          tof, mof or bof\n    --follow-ad <text>       One whole ad to follow in place of a structure\n    --own-rules <text>       Your rules for this run only\n    --bot <name>             Ad Hook Bot (default), Mario or Marcio\n    --model <id>             Default: the bot's own model";
declare const HELP: {
    readonly check: "exodus script check [--product <name>] [--product-id <id>] [--json [--texts]]\n  See what this brand has and what it needs for ideas, hooks, outlines and scripts. Free.\n  Choose a product by name or id. Leave both out to see the choices.\n  Add --texts to --json for saved facts, offers, buyer names and reasons with their stars.";
    readonly save: "exodus script save facts|offers|ad --file <file> --brand <slug> [--product-id <id>] [--json]\n  Free. Facts are one per line. Offers are a JSON list like [{\"name\":\"Pair\",\"text\":\"Two for one\",\"default\":true}].\n  Use the brand from script check. Save only your own ads, one per file.\n  To replace facts or offers, review both versions first, then use the printed command with --replace <mark>.";
    readonly hooks: "exodus script hooks [options]\n  Writes about ten hooks. Every option can be left out.\n    --for-ad <@file|runId#number>  Get new openings. Leave a blank line after the first paragraph. Your ad stays unchanged.\n                                  Leave out --idea, --structure and --follow-ad.\n    --more <runId>           Ten more like the starred hooks in that chat, with the same bot and product\n    --pick 2,5               With --more, use these numbers in place of stars\n    --notes <text|@file>     With --more, tell the bot what to change\n    --idea <text>            What the ad is about\n    --hook-words <text>      Words to follow, such as a saved idea’s hook in @hook.txt\n    --structure <name>       For example 'Timeline', or 'Timeline > Positive (1st Person)'\n    --awareness <level>      unaware, problem-aware, solution-aware, product-aware, most-aware\n    --funnel <step>          tof, mof or bof\n    --follow-ad <text>       One whole ad to follow in place of a structure\n    --own-rules <text>       Your rules for this run only\n    --bot <name>             Ad Hook Bot (default), Mario or Marcio\n    --model <id>             Default: the bot's own model";
    readonly outline: "exodus script outline --hook <text> [--idea <text>] [--notes <text>] [--model <id>]\n  Get editable beats for one ad. Only your OpenRouter or Anthropic key is needed.\n  Edit the beats and pass them to script write with --outline @beats.txt.";
    readonly write: "exodus script write --sheet <id> [--change @file] [--quote <id>] [--no-wait] [--json]\n  Get a price first. Accept it to write and save a script, lyrics or screen words. A requested change is a new purchase.\n\n  exodus script write [options]\n  Writes whole scripts, at most 12 in one run. One ad from flags, or a list of ads from a file.\n  From an idea, start with exodus script hooks and pick a first line before paying for scripts.\n  Go straight to write if you have a first line or want to skip hooks. Each run has its own price.\n    --idea <text>            What the ad is about. An ad needs an idea, a hook, or both\n    --hook <text>            The first line, word for word\n    --outline <text|@file>   Optional beats, one per line. You can write your own\n    --god-tier <1-16>        Apply the format to --idea. Include the cast in the idea.\n    --follow-ad <text>       Follow another ad’s beats only. Use @file instead of --structure.\n    --structure <name>       For example 'Timeline > Positive (1st Person)'\n    --awareness <level>      unaware, problem-aware, solution-aware, product-aware, most-aware\n    --buyer <name>           One of the brand's buyers\n    --mechanism <name>       One of the brand's mechanisms\n    --offer <name>           One of the brand's offers. Without it the one used first goes\n    --bot <name>             Mario, Marcio, Infinite Ad, Ad Script or Maria. Repeat it for more bots\n    --model <id>             Default: each bot's own model. Repeat it for more models\n    --count <n>              Scripts by each bot on each model. Default: 1\n    --ads-file <file>        A JSON list in place of the flags above. Each ad has its own choices:\n                             [{\"idea\": \"...\", \"hook\": \"...\", \"outline\": \"...\", \"structure\": \"...\", \"awareness\": \"...\", \"buyer\": \"...\",\n                               \"mechanism\": \"...\", \"offer\": \"...\", \"bots\": [\"Mario\"], \"models\": [], \"count\": 1}]";
    readonly versions: `exodus script versions (--of <runId>#<number> | --ad @file) --change <id>[=<value>]
  Use a finished script or an ad file. Each --change makes a separate version.
  Repeat --bot <name> or --model <id> for more writers. Default is Mario on his usual model.
  --count <n> makes that many per change, bot and model. Default is 1. At most 12 scripts.
  Give length a value and offer a saved offer name. For other choices leave the value
  out for the bot to decide, or use your own words. Fixed changes take no value.
${string}
  Example: --change length=half --change actor --change angle=@file --change simplify`;
    readonly ideas: "exodus script ideas [options]\n  Finds new ad ideas for the brand and puts them in its idea list.\n    --source <place>         swipes, winners, comments, templates, stories, zeitgeist (news), niches, research or matrix (gaps)\n                             Default: saved choices or available brand sources. Ask for stories, niches or gaps explicitly.\n                             Stories need facts, niches also need a buyer, and gaps need best ads.\n    --evidence <file>        Required for news and research. JSON list of up to 30 items.\n                             Each needs source, quote (up to 600 characters) and link.\n                             Include date for news. Optional: one line in about.\n    --count <n>              1 to 25 ideas in total. Default: 25 with templates, otherwise 12\n    --from <place>           Same as --source. Repeat or mix the two to add places.\n    --model <id>             Default: the idea writer's own model";
    readonly show: "exodus script show <runId> --sheet <id> [--wait] [--json]\n  exodus script show [runId] [--wait] [--brand <slug>] [--open <script number>]\n  Shows every hook, outline, script or idea of a run, and what it cost. Without an id: your newest run on this brand.\n    --wait                   Wait until the run is done\n    --brand <slug>           Use this brand for this call only\n    --open <script number>   Open a script that has a text in the Copy Editor";
};
export declare const helpText: string;
export type Action = keyof typeof HELP;
export declare const isPress: (action: Action) => action is ScriptRunKind;
export declare const isAction: (word: string | undefined) => word is Action;
export declare function subcommandHelp(): string | null;
interface Price {
    usualCents: number;
    highestCents: number;
    runOnCents: number;
}
interface ChatPrice {
    bot: string;
    model: string;
    usualCents: number;
    highestCents: number;
}
type Provider = "openrouter" | "anthropic";
type ChatState = "waiting" | "sending" | "answered" | "finished" | "asked" | "refused" | "uncertain" | "maybe-paid" | "failed";
export interface AdChoices {
    change?: string;
    of?: string;
    outline?: string;
    idea?: string;
    hook?: string;
    followAd?: string;
    godTier?: number;
    structure?: string;
    awareness?: string;
    buyer?: string;
    mechanism?: string;
    offer?: string;
    bots: string[];
    models?: string[];
    count?: number;
}
export interface QuoteAnswer {
    brand: string;
    quote: Price & {
        quoteId: string;
        provider: Provider;
        ads: (Price & {
            scripts: ChatPrice[];
            sends: string[];
            notSent: string[];
        })[];
    };
    missing: string[];
    textsVersion: string;
}
export interface StartAnswer {
    brand: string;
    runId: string;
    repeated: boolean;
}
export interface RunView {
    brand: string;
    run: {
        id: string;
        kind: ScriptRunKind;
        state: "queued" | "running" | "finished" | "failed" | "dead";
        createdAt: number;
        endedAt?: number;
        textsVersion: string;
        ads: AdChoices[];
        quote: Price & {
            provider: Provider;
            ads: Price[];
        };
        costs: {
            paidCents: number;
            maybePaidCents: number;
        };
        error?: string;
        hooks?: HookLine[];
        ideas?: IdeaLine[];
        scripts: {
            number: number;
            ad: number;
            bot: string;
            model?: string;
            state: ChatState;
            text?: string;
            said?: string;
            hook?: string;
            error?: string;
            copyId?: string;
            paidCents: number;
            maybePaidCents: number;
        }[];
    };
}
interface HookLine {
    number: number;
    text: string;
    original?: string;
    starred?: boolean;
}
export interface OpenAnswer {
    brand: string;
    copyId: string;
    repeated: boolean;
}
type Product = {
    id: string;
    name: string;
};
export interface CheckAnswer {
    brand: {
        slug: string;
        name: string;
    };
    product: Product | {
        pick: Product[];
    } | null;
    facts: number | null;
    offers: number | null;
    mechanisms: number;
    buyers: number;
    rules: number;
    bestAds: {
        own: number;
        borrowed: number;
        unknown: number;
    };
    sources: {
        id: string;
        on: boolean;
        has: number;
    }[];
    missing: {
        ideas: string[];
        outline: string[];
        hooksAndScripts: string[];
    };
    next: "product" | "facts" | "key" | null;
    optional: string[];
}
export declare function checkLines(answer: CheckAnswer): string[];
export declare const isOpen: ({ run }: RunView) => boolean;
export declare const showCommand: (runId: string, rest?: string) => string;
export declare function quoteLines(runKind: ScriptRunKind, { brand, quote, missing }: QuoteAnswer, command: string, ads?: AdChoices[]): string[];
export declare function runLines(view: RunView): string[];
export {};

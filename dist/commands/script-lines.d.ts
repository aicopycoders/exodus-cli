import { type IdeaLine } from "./script-ideas.js";
export declare const COMMAND = "exodus script";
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
    idea?: string;
    hook?: string;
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
        kind: "hooks" | "write" | "ideas";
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
export declare const isOpen: ({ run }: RunView) => boolean;
export declare const showCommand: (runId: string, rest?: string) => string;
export declare function quoteLines(kind: RunView["run"]["kind"], { brand, quote, missing }: QuoteAnswer, command: string): string[];
export declare function runLines(view: RunView): string[];
export {};

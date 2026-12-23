import { type FilmView } from "./video-mega-swipe-film-lines.js";
export interface Room {
    pool: string;
    needCents: number;
    usedCents: number;
    maxCents: number;
    waitCents?: number;
    missing?: number;
}
export interface SwipeView {
    swipeId: string;
    at?: string;
    state: string;
    ad: {
        name: string;
        link: string | null;
    };
    product: string;
    steps: {
        id: string;
        n: number;
        title: string;
        state: "done" | "old" | "open" | "running" | "todo";
        version: number | null;
        notes: number;
    }[];
    running: {
        step: string;
        startedAt: number;
    } | null;
    stopped: {
        step: string;
        code: string;
        say: string;
        room: Room | null;
        final: boolean;
    } | null;
    spent: {
        aiCents: number;
        aiMaxCents: number;
        mediaCents: number;
        mediaMaxCents: number;
        earlierCents: number;
        aboveCents: number;
        earlierAboveCents: number;
        fake: boolean;
    } | null;
    next: string | null;
    undo: {
        step: string;
        version: number;
    } | null;
    planned: boolean;
    cannotFilm: string | null;
    filmed?: string | null;
    film?: FilmView;
}
export interface RunView {
    step: string;
    state: "running" | "done" | "failed";
    version: number | null;
    say: string | null;
    room: Room | null;
    waits: boolean;
}
export interface MegaQuote {
    id: string;
    maxCents: number;
    mediaMaxCents: number;
    fake: boolean;
}
export interface WayOn {
    view: SwipeView;
    quote: MegaQuote | null;
    redo: Redo | null;
}
export interface Redo {
    version: number;
    note: string | null;
    more?: {
        person: string;
        look: string;
    } | null;
}
export interface Shown {
    step: string;
    version: number;
    inUse: boolean;
    madeBy: string;
    note: string | null;
    notes: string[];
    text: string;
    result?: string | null;
    files: {
        name: string;
        mime: string;
        url: string;
    }[];
    missing?: number;
    gone?: string[];
    also?: Pick<Shown, "step" | "version" | "files">[];
}
export declare const COMMAND = "exodus video mega-swipe";
export declare const MOST_PRINTED_CHARS = 30000;
export declare const namesLine: (view: SwipeView) => string;
export type Flags = readonly (readonly [name: string, value: string | number])[];
export declare const flagWord: (name: string, value: string) => string;
export declare const commandOf: (verb: string, view: Pick<SwipeView, "swipeId">, flags?: Flags) => string;
export interface More {
    lines: string[];
    facts: object;
}
export interface After extends More {
    error?: string;
    way?: Way;
}
export interface AfterStop extends More {
    verb: "next" | "redo" | "status";
}
export declare const nextCommand: (view: SwipeView, requestId: string) => string;
export declare function offerLines(view: SwipeView, quote: MegaQuote, requestId: string, verb: string, flags: Flags): More;
export declare const redoFlags: ({ version, note, more }: Redo) => Flags;
export declare function wayOnLines(view: SwipeView, step: string, { view: offer, quote, redo }: WayOn, requestId: string): AfterStop;
export declare function choiceLines(view: SwipeView, step: string, say: string): Way;
export declare function wentOnLines(view: SwipeView): AfterStop;
export declare function priceLine(quote: MegaQuote): string;
export declare const CHANGEABLE: string[];
export declare const SAVEABLE: string[];
interface Due {
    verb: "next" | "redo" | "sheet";
    step: string | null;
    why?: string;
    say?: string;
    command?: string;
}
export interface Way extends More {
    verb: Due["verb"] | "status" | null;
}
export declare function wayOf(view: SwipeView, wayOn?: AfterStop | null): Way;
export declare function canDo(view: SwipeView, shown?: Pick<Shown, "step" | "inUse"> | null, { verb }?: Pick<Way, "verb">): string[];
export declare const wayWith: (view: SwipeView, { step, inUse }: Pick<Shown, "step" | "inUse">) => More;
export declare const titleOf: (view: SwipeView, id: string) => string;
export declare function shownLines(view: SwipeView, shown: Shown, saved: string[], allNotes: boolean, way?: Way | null): string[];
export declare function statusLines(view: SwipeView, wayOn?: AfterStop | null): string[];
export declare const stoppedLines: (view: SwipeView, step: string, say: string) => string[];
export declare const workingLines: (view: SwipeView, command: string) => string[];
export declare const safeName: (name: string) => string;
export declare function savePlan(folder: string, view: SwipeView, shown: Shown): {
    folders: string[];
    files: {
        url: string;
        to: string;
    }[];
    text: string | null;
};
export {};

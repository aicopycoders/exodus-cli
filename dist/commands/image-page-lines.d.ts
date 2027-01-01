export declare const STEPS: {
    readonly pick: "Pick an ad";
    readonly image: "Pick an image";
    readonly what: "What to make";
    readonly script: "Script";
    readonly style: "Style";
    readonly who: "Who's in it";
    readonly details: "Details";
    readonly change: "Change it";
    readonly pictures: "Pictures";
};
export type Step = keyof typeof STEPS;
export type Goal = "swipe" | "new" | "change";
interface Named {
    id: string;
    name: string;
}
interface OwnOrNamed {
    id: string | null;
    name: string;
    words?: string;
}
interface Level {
    level: string;
    count: number;
}
export interface Kind {
    type: string;
    id: string;
    name: string;
    count: number;
}
interface WorkAd {
    swipeAdId: string;
    brand: string;
    says: string | null;
    imageUrl: string | null;
    link: string | null;
}
export interface Picks {
    swipeAdId: string | null;
    levels: Level[];
    style: Named | null;
    person: OwnOrNamed | null;
    persona: Named | null;
    mechanism: OwnOrNamed | null;
    direction: string | null;
    shape: string | null;
    model: Named | null;
    references: {
        id: string;
        url: string;
    }[];
    goneReferences: string[];
    usualReferences?: boolean;
    brandInfo: boolean;
    imageId: string | null;
    kinds: Kind[];
    script: {
        name: string;
        words: string;
        from: string;
    } | null;
    phone: "newer" | null;
    realistic: boolean;
}
export interface WorkPicture {
    no: number;
    id: string;
    title: string | null;
    level: string | null;
    group: string | null;
    story: {
        no: number;
        page: number;
    } | null;
    versions: {
        imageId: string;
        runId: string | null;
        request: string | null;
        url: string;
        label: string;
        at: number;
        costCents: number | null;
    }[];
    using: string;
    starred: boolean;
    changing: {
        runId: string;
        request: string | null;
        done: number;
        total: number;
        words: string;
    }[];
    short: {
        runId: string;
        request: string | null;
        asked: number;
        came: number;
        why: string | null;
    }[];
}
type Status = "waiting" | "running" | "done" | "failed" | "stopped";
interface Group {
    key: string;
    type: string;
    id: string;
    name: string;
    total: number;
    done: number;
    status: Status;
    why: string | null;
    note: string | null;
    again?: string;
}
export interface MorePicks {
    kind: "like" | "ideas";
    picture: number;
    count: number;
}
export interface WorkOrder {
    id: string;
    presses: string[];
    groups: Group[];
    script: string | null;
    at: number;
    status: Status;
    total: number;
    done: number;
    why: string | null;
    note: string | null;
    levels: Level[];
    shape: string | null;
    costCents: number | null;
    more: {
        kind: MorePicks["kind"];
        no: number;
        name: string;
    } | null;
    ad: WorkAd | null;
    pictures: WorkPicture[];
}
export interface WorkView {
    id: string;
    goal: Goal;
    name: string;
    picks: Picks;
    ad: WorkAd | null;
    image: WorkPicture | null;
    from: string | null;
    step: Step;
    openPicture: number | null;
    moves: number;
    seen: Step[];
    needs: "pick" | "image" | "what" | "script" | "details" | null;
    orders: WorkOrder[];
    costCents: number;
    updatedAt: number;
}
export interface WorkRow {
    id: string;
    goal: Goal;
    name: string;
    step: Step;
    state: "open" | "making" | "made";
    adImageUrl: string | null;
    pictures: string[];
    count: number;
    versions: number;
    updatedAt: number;
    older?: boolean;
}
export interface Preset {
    id: string;
    goal: "swipe" | "new";
    name: string;
    picks: Omit<Picks, "swipeAdId" | "script" | "imageId">;
    updatedAt: number;
}
export declare const quoted: (words: string, max?: number) => string;
export declare const several: (count: number) => string;
export interface Amount {
    total: number;
    words: string;
}
export declare const amountOf: ({ levels, kinds }: Pick<Picks, "levels" | "kinds">) => Amount;
export declare const moreFrom: ({ kind, no, name }: NonNullable<WorkOrder["more"]>) => string;
export declare const amountOrdered: ({ levels, groups, more, total }: WorkOrder) => Amount;
export declare function picked(picks: Preset["picks"] & Partial<Pick<Picks, "script">>, ad?: WorkAd | null): string;
export declare const changeCommand: ({ using }: WorkPicture) => string;
export declare function closing(work: WorkView, page: string): string[];
export declare const notesOn: ({ note, groups }: WorkOrder) => string[];
export declare const pageLines: (work: WorkView) => string[];
export declare const rowLine: (row: WorkRow) => string;
export {};

export declare const PICTURE_SHAPES: readonly ["1:1", "4:5", "9:16", "16:9"];
export type PictureShape = (typeof PICTURE_SHAPES)[number];
export declare const ADDED_KINDS: readonly ["product", "person", "background"];
export type AddedKind = (typeof ADDED_KINDS)[number];
export declare const MAX_ADDED = 7;
export declare const MAX_VERSIONS = 10;
export declare const SAY_MAX = 4000;
export declare const WHERE_MAX = 500;
export declare const CHANGE_MODEL: {
    id: string;
    name: string;
};
export declare const STYLE_MODEL: {
    id: string;
    name: string;
};
export type ChangeKind = "typed" | "spot" | "erase" | "sketch" | "fit" | "look" | "person";
export interface ChangeAsk {
    say?: string;
    also?: string;
    where?: string;
    marked?: boolean;
    erase?: boolean;
    rubbed?: boolean;
    sketch?: boolean;
    added?: number;
    style?: string;
    person?: string;
    persona?: string;
    mechanism?: string;
    shape?: string;
}
export interface ChangeStep {
    kind: ChangeKind;
    words?: "say" | "also";
    added?: true;
    shape?: true;
}
export declare function changeSteps(ask: ChangeAsk): ChangeStep[] | {
    error: string;
};

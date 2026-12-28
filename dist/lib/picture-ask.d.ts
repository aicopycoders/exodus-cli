import { type ReadWords } from "./image-order-args.js";
import { type AddedKind, type ChangeStep } from "./picture-change.js";
import { type OptionRules } from "./strict-options.js";
export interface AddedPicture {
    picture: string;
    as?: AddedKind;
}
export interface PictureChoices {
    say?: string;
    added: AddedPicture[];
    style?: string;
    person?: string;
    persona?: string;
    mechanism?: string;
    aspectRatio?: string;
    model?: string;
    count: number;
    out?: string;
    request?: string;
    wait: boolean;
    timeoutMs: number;
    price: boolean;
    yes: boolean;
}
export interface EditAsk extends PictureChoices {
    picture: string;
    steps: ChangeStep[];
    also?: string;
    where?: string;
    mark?: string;
    sketch?: string;
    erase: boolean;
}
export interface LikeAsk extends PictureChoices {
    pictures: string[];
    script?: string;
    includeBrandContext?: boolean;
}
type ReadFile = {
    readText: (file: string) => string;
};
type Read = {
    choices: PictureChoices;
    values: Record<string, string>;
    on: Set<string>;
    words: string[];
};
export declare function readChoices(args: readonly string[], rules: OptionRules, read: ReadFile): Read | {
    error: string;
};
export declare function readEditAsk(args: readonly string[], read: ReadFile): EditAsk | {
    error: string;
};
export declare function readLikeAsk(args: readonly string[], read: ReadWords): LikeAsk | {
    error: string;
};
export {};

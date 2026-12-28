import type { OrderKind } from "./image-order-wait.js";
export declare const PICTURE_RUNS_PATH = "/api/v2/image/runs";
interface FromPicture {
    imageId: string;
    label: string | null;
    url: string;
}
interface MadePicture {
    imageId: string;
    url: string;
    label: string | null;
    place: number | null;
    lines: {
        theirs: string;
        ours: string | null;
    }[];
    costCents: number | null;
    from: FromPicture | null;
}
export interface PictureRunView {
    orderId: string;
    kind: "edit" | "like";
    name: string;
    status: string;
    isTerminal: boolean;
    asked: number;
    done: number;
    error: string | null;
    note: string | null;
    costCents: number | null;
    images: MadePicture[];
    from: FromPicture[];
}
export declare const EDITS: OrderKind;
export declare const LIKES: OrderKind;
export {};

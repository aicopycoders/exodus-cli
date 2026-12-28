import { type Answer, type OrderKind } from "./image-order-wait.js";
import { type PictureDeps } from "./library-picture.js";
import { type Sent } from "./named-pictures.js";
import type { PictureChoices } from "./picture-ask.js";
export interface FromPictures {
    kind: OrderKind;
    ask: PictureChoices;
    pictures: string[];
    as: string;
    drawn?: string;
    decides: object;
    body: (sent: Sent, more: object) => object;
    name: string;
    total: number;
    what: (total: number, brand?: string | null) => string;
    costs?: (cents: number) => string;
    aside?: string;
    beside?: boolean;
    needs?: {
        field: string;
        without: string;
    };
}
export declare function orderFromPictures(order: FromPictures, json: boolean, deps: PictureDeps): Promise<Answer>;

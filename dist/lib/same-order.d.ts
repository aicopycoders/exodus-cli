import { type Home, type OrderFolder } from "./image-order-folder.js";
import type { ImageOrderDeps } from "./image-order-wait.js";
import { type PictureOrder } from "./place-order.js";
type Placed = Pick<PictureOrder, "kind" | "request" | "out" | "mark">;
type Meant<Named> = {
    named: Named;
    placed: Placed;
};
export declare function sameOrder<Named>(mean: (without?: string) => Meant<Named> | {
    error: string;
}, { kind, request, out }: Omit<Placed, "mark">, home: Home, on: Pick<ImageOrderDeps, "cwd">): Meant<Named> & {
    earlier?: OrderFolder;
} | {
    error: string;
};
export {};

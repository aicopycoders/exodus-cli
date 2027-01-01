import { type Answer, type OrderKind } from "../lib/image-order-wait.js";
import type { ReadOptions } from "../lib/strict-options.js";
import { type PageDeps } from "./image-page-door.js";
import { type Amount, type WorkView } from "./image-page-lines.js";
export declare const PRESS_OPTIONS: {
    takes: string[];
    switches: string[];
};
export interface Press {
    door: "make" | "more";
    ask?: object;
    amount: Amount;
    kind: OrderKind;
    note?: string;
    changed: string;
    costs: (cents: number) => string;
    paid: (cents: number) => string;
}
export declare function pressOn(options: ReadOptions, verb: Press["door"], own: string, pressOf: (work: WorkView, on: PageDeps) => Press | {
    error: string;
}, json: boolean, deps: PageDeps): Promise<Answer>;
export declare const PLAIN_PRICE: Pick<Press, "costs" | "paid">;

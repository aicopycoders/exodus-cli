import { type OrderType } from "./image-order-lines.js";
export declare function readMake(text: string): {
    type: OrderType;
    count: number;
}[] | {
    error: string;
};

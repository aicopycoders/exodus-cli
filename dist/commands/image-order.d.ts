import { type Answer, type ImageOrderDeps } from "../lib/image-order-wait.js";
export type { ImageOrderDeps };
export declare function imageOrder(args: readonly string[], deps: ImageOrderDeps): Promise<Answer>;
export declare const UNANSWERED = "The dashboard didn't answer. The order goes on without it. Try again in a minute.";
export declare function imageResult(args: readonly string[], deps: ImageOrderDeps, unsure?: boolean): Promise<Answer>;
export declare function printImageOrder(flow: typeof imageOrder, args: readonly string[]): Promise<void>;

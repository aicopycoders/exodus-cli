import type { ImageOrderDeps, OrderKind } from "./image-order-wait.js";
import type { WinnerOrder } from "./winner-orders.js";
export declare const winnerPictures: (name: WinnerOrder, on: Pick<ImageOrderDeps, "cwd" | "dashboardUrl">) => OrderKind;

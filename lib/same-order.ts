// The order this very command already started. Its first pictures are in the folder by the time it is typed again, so the
// numbers in it are looked up as if that order had made nothing: "7" means what it meant, and not the version it made.
import { savedOrders, type Home, type OrderFolder } from "./image-order-folder.js";
import type { ImageOrderDeps } from "./image-order-wait.js";
import { earlierOrder, type PictureOrder } from "./place-order.js";
import { isError } from "./text-flag.js";

type Placed = Pick<PictureOrder, "kind" | "request" | "out" | "mark">;
/** What a command names, and what that makes its order. */
type Meant<Named> = { named: Named; placed: Placed };

/** `mean` says what the command means now, or without the pictures of one order (its request id). */
export function sameOrder<Named>(
  mean: (without?: string) => Meant<Named> | { error: string }, { kind, request, out }: Omit<Placed, "mark">, home: Home, on: Pick<ImageOrderDeps, "cwd">,
): Meant<Named> & { earlier?: OrderFolder } | { error: string } {
  const now = mean();
  for (const earlier of savedOrders(on.cwd, isError(now) ? out : now.placed.out, home, kind.name)) {
    const { requestId, fingerprint, finishedAt } = earlier.record;
    if (request ? requestId !== request : finishedAt) continue;
    const then = mean(requestId);
    if (!isError(then) && then.placed.mark === fingerprint && earlierOrder(then.placed, home, on)?.record.requestId === requestId) return { ...then, earlier };
  }
  return isError(now) ? now : { ...now, earlier: earlierOrder(now.placed, home, on) };
}

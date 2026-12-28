import { savedOrders } from "./image-order-folder.js";
import { earlierOrder } from "./place-order.js";
import { isError } from "./text-flag.js";
export function sameOrder(mean, { kind, request, out }, home, on) {
    const now = mean();
    for (const earlier of savedOrders(on.cwd, isError(now) ? out : now.placed.out, home, kind.name)) {
        const { requestId, fingerprint, finishedAt } = earlier.record;
        if (request ? requestId !== request : finishedAt)
            continue;
        const then = mean(requestId);
        if (!isError(then) && then.placed.mark === fingerprint && earlierOrder(then.placed, home, on)?.record.requestId === requestId)
            return { ...then, earlier };
    }
    return isError(now) ? now : { ...now, earlier: earlierOrder(now.placed, home, on) };
}

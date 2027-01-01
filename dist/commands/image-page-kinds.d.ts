import type { PageDeps } from "./image-page-door.js";
import type { Kind } from "./image-page-lines.js";
import { type KindAsk, type KindChange } from "./image-page-new.js";
export declare function changedKinds(picked: readonly Kind[], { kinds, format, withFormat, add, drop }: KindChange, isNew: boolean, deps: Pick<PageDeps, "get">): Promise<{
    kinds: KindAsk[];
} | {
    kindCounts: KindAsk[];
} | {
    error: string;
}>;

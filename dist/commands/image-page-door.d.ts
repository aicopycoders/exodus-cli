import { type ApiResponse } from "../lib/client.js";
import { type Answer } from "../lib/image-order-wait.js";
import { type SwipeAdDeps } from "../lib/swipe-door.js";
import { type WorkView } from "./image-page-lines.js";
export declare const WORK_PATH = "/api/v2/image/work";
export declare const workPath: (id: string) => string;
export interface PageDeps extends SwipeAdDeps {
    patch: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
    remove: (path: string) => Promise<ApiResponse<unknown>>;
}
export declare const defaultPageDeps: () => PageDeps;
export declare const pageOf: ({ dashboardUrl }: Pick<PageDeps, "dashboardUrl">, id?: string) => string;
export declare const OLDER = "This dashboard doesn't have the images page yet.";
export declare const workIn: (res: ApiResponse<unknown> | null) => WorkView | null;
interface Refused {
    since?: string;
    uploaded?: string;
    older?: string;
}
export declare function noWork(res: ApiResponse<unknown> | null, json: boolean, { since, uploaded, older }?: Refused): Answer;
export declare function noPageHere(deps: Pick<PageDeps, "get">, json: boolean): Promise<Answer | null>;
export declare function withWork({ code, lines }: Answer, work: WorkView, page: string, json: boolean, more?: object): Answer;
export declare function said(res: ApiResponse<unknown> | null, json: boolean, deps: PageDeps, { lines, ...why }?: Refused & {
    lines?: (work: WorkView) => string[];
}): Answer;
export declare const NO_PAGE = " No page was made.";
export {};

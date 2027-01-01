// The images page's doors on the dashboard (/api/v2/image/work), as the CLI knocks on them.
import { apiDeleteDashboard, apiPatchDashboard, type ApiResponse } from "../lib/client.js";
import { failed, olderDashboard, refusal, type Answer } from "../lib/image-order-wait.js";
import { cutOrFault, isRecord } from "../lib/post-and-wait.js";
import { defaultSwipeAdDeps, type SwipeAdDeps } from "../lib/swipe-door.js";
import { closing, type WorkView } from "./image-page-lines.js";

export const WORK_PATH = "/api/v2/image/work";
export const workPath = (id: string) => `${WORK_PATH}/${encodeURIComponent(id)}`;

export interface PageDeps extends SwipeAdDeps {
  patch: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
  /** DELETE, which has no body: what goes is named in the address. */
  remove: (path: string) => Promise<ApiResponse<unknown>>;
}
export const defaultPageDeps = (): PageDeps => ({ ...defaultSwipeAdDeps(), patch: apiPatchDashboard, remove: apiDeleteDashboard });

export const pageOf = ({ dashboardUrl }: Pick<PageDeps, "dashboardUrl">, id?: string) => `${dashboardUrl}/images${id === undefined ? "" : `/${encodeURIComponent(id)}`}`;

const NOT_SUPPORTED = "NOT_SUPPORTED";
export const OLDER = "This dashboard doesn't have the images page yet.";
/** Read by Claude: the skills have the chat's way, and a member who never had the page needn't hear of it. */
const OFF = "No images page on this account: do it in the chat, and don't mention the page.";
const SILENT = "The dashboard didn't answer. Try again in a minute.";

/** The work an answer holds, or null when it holds none. */
export const workIn = (res: ApiResponse<unknown> | null): WorkView | null =>
  res?.ok && isRecord(res.data) && isRecord(res.data.work) && isRecord(res.data.work.picks) ? res.data.work as unknown as WorkView : null;

/** `since` follows the server's reason, except when there is no page for this member at all. `uploaded` is their own file in the library, which they always hear of. */
interface Refused { since?: string; uploaded?: string; older?: string }
/** Why there is no work in an answer. */
export function noWork(res: ApiResponse<unknown> | null, json: boolean, { since = "", uploaded, older = OLDER }: Refused = {}): Answer {
  const kept = uploaded ? ` Your picture is in the library as ${uploaded}: use that id in place of the file.` : "";
  if (res && olderDashboard(res)) return failed(json, `${older}${kept}`, { code: NOT_SUPPORTED });
  if (!res || cutOrFault(res) || res.ok) return failed(json, `${SILENT}${kept}`);
  const code = isRecord(res.data) && typeof res.data.code === "string" ? res.data.code : undefined;
  return failed(json, code === "IMAGES_PAGE_OFF" ? `${OFF}${kept}` : `${refusal(res)}${since}${kept}`, code ? { code } : {});
}

/** Asked before a file goes to the library: why this member can't have a page, or null when they can. */
export async function noPageHere(deps: Pick<PageDeps, "get">, json: boolean): Promise<Answer | null> {
  const res = await deps.get(WORK_PATH).catch(() => null);
  // A web page or an empty answer can come with a good status too.
  return res?.ok && isRecord(res.data) && Array.isArray(res.data.works) ? null : noWork(res, json, { since: NO_PAGE });
}

/** An answer with the work behind it. `more` is for --json. */
export function withWork({ code, lines }: Answer, work: WorkView, page: string, json: boolean, more: object = {}): Answer {
  return { code, lines: json ? [JSON.stringify({ ...JSON.parse(lines[0]), ...more, page, work })] : [...lines, ...closing(work, page)] };
}

/** What a command says of the work in an answer. `lines` go above what every answer ends with, and `why` behind the reason why there is none. */
export function said(res: ApiResponse<unknown> | null, json: boolean, deps: PageDeps, { lines = () => [], ...why }: Refused & { lines?: (work: WorkView) => string[] } = {}): Answer {
  const work = workIn(res);
  return work ? withWork({ code: 0, lines: json ? ['{"ok":true}'] : lines(work) }, work, pageOf(deps, work.id), json) : noWork(res, json, why);
}

export const NO_PAGE = " No page was made.";

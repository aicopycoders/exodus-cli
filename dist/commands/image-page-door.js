import { apiDeleteDashboard, apiPatchDashboard } from "../lib/client.js";
import { failed, olderDashboard, refusal } from "../lib/image-order-wait.js";
import { cutOrFault, isRecord } from "../lib/post-and-wait.js";
import { defaultSwipeAdDeps } from "../lib/swipe-door.js";
import { closing } from "./image-page-lines.js";
export const WORK_PATH = "/api/v2/image/work";
export const workPath = (id) => `${WORK_PATH}/${encodeURIComponent(id)}`;
export const defaultPageDeps = () => ({ ...defaultSwipeAdDeps(), patch: apiPatchDashboard, remove: apiDeleteDashboard });
export const pageOf = ({ dashboardUrl }, id) => `${dashboardUrl}/images${id === undefined ? "" : `/${encodeURIComponent(id)}`}`;
const NOT_SUPPORTED = "NOT_SUPPORTED";
export const OLDER = "This dashboard doesn't have the images page yet.";
const OFF = "No images page on this account: do it in the chat, and don't mention the page.";
const SILENT = "The dashboard didn't answer. Try again in a minute.";
export const workIn = (res) => res?.ok && isRecord(res.data) && isRecord(res.data.work) && isRecord(res.data.work.picks) ? res.data.work : null;
export function noWork(res, json, { since = "", uploaded, older = OLDER } = {}) {
    const kept = uploaded ? ` Your picture is in the library as ${uploaded}: use that id in place of the file.` : "";
    if (res && olderDashboard(res))
        return failed(json, `${older}${kept}`, { code: NOT_SUPPORTED });
    if (!res || cutOrFault(res) || res.ok)
        return failed(json, `${SILENT}${kept}`);
    const code = isRecord(res.data) && typeof res.data.code === "string" ? res.data.code : undefined;
    return failed(json, code === "IMAGES_PAGE_OFF" ? `${OFF}${kept}` : `${refusal(res)}${since}${kept}`, code ? { code } : {});
}
export async function noPageHere(deps, json) {
    const res = await deps.get(WORK_PATH).catch(() => null);
    return res?.ok && isRecord(res.data) && Array.isArray(res.data.works) ? null : noWork(res, json, { since: NO_PAGE });
}
export function withWork({ code, lines }, work, page, json, more = {}) {
    return { code, lines: json ? [JSON.stringify({ ...JSON.parse(lines[0]), ...more, page, work })] : [...lines, ...closing(work, page)] };
}
export function said(res, json, deps, { lines = () => [], ...why } = {}) {
    const work = workIn(res);
    return work ? withWork({ code: 0, lines: json ? ['{"ok":true}'] : lines(work) }, work, pageOf(deps, work.id), json) : noWork(res, json, why);
}
export const NO_PAGE = " No page was made.";

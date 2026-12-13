import { getApiUrl } from "./client.js";
import { serverName } from "./server-notice.js";
import { getChannel } from "./channel.js";
export function isSemanticApiError(data) {
    if (typeof data !== "object" || data === null)
        return false;
    const record = data;
    const topCode = record.code;
    if (typeof topCode === "string" && topCode.length > 0)
        return true;
    const err = record.error;
    if (typeof err !== "object" || err === null)
        return false;
    const nestedCode = err.code;
    return typeof nestedCode === "string" && nestedCode.length > 0;
}
export function missingRouteLine(res, verb, channel = getChannel()) {
    if (res.status !== 404)
        return undefined;
    if (isSemanticApiError(res.data))
        return undefined;
    return (`this server does not support ${verb} yet — ` +
        `your backend has not been updated (channel: ${channel})`);
}
const OLD_NO_PRODUCT_LINE = "The job has no product: name one of this brand's products.";
export function olderServerWords(res, apiUrl) {
    const err = res.data?.error;
    if (typeof err !== "object" || err === null)
        return undefined;
    const { code, message } = err;
    if (code !== "NO_PRODUCT" || message !== OLD_NO_PRODUCT_LINE)
        return undefined;
    return `This product is not one of this brand's products on this server (${serverName(apiUrl ?? getApiUrl())}). If you copied it from another server, check EXODUS_API_URL in your folder's .env.`;
}

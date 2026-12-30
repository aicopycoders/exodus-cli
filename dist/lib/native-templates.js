import { isPlainNative } from "./image-order-lines.js";
import { refusal } from "./image-order-wait.js";
import { cutOrFault, isRecord } from "./post-and-wait.js";
export const IMAGE_CHOICES = "/api/v2/image/options";
export const beforeNatives = ({ status, data }) => status === 400 && isRecord(data) && /^kind must be /.test(String(data.error));
export async function cantDraw({ kinds, phone }, on) {
    const templates = kinds.some((kind) => kind.type === "native" && !isPlainNative(kind));
    if (!templates && !phone)
        return null;
    const res = await on.get(`${IMAGE_CHOICES}?kind=natives`).catch(() => null);
    if (!res || cutOrFault(res))
        return "The dashboard didn't answer. Try again in a minute.";
    if (!beforeNatives(res))
        return res.ok ? null : refusal(res);
    const [cant, leave] = templates ? ["doesn't have native templates", "--format out for plain native pictures"] : ["can't pick the phone", "--phone out"];
    return `This dashboard ${cant} yet. Leave ${leave}, or try again after its next update.`;
}

// Native templates and the phone, asked for before an order that has them goes out. A dashboard from before they were
// there leaves both out without a word, and would make plain native pictures that are paid for.
import type { ApiResponse } from "./client.js";
import { isPlainNative, type KindOrdered } from "./image-order-lines.js";
import { refusal, type ImageOrderDeps } from "./image-order-wait.js";
import { cutOrFault, isRecord } from "./post-and-wait.js";

export const IMAGE_CHOICES = "/api/v2/image/options";

/** It says which lists it has, and native templates isn't one of them. */
export const beforeNatives = ({ status, data }: ApiResponse<unknown>): boolean =>
  status === 400 && isRecord(data) && /^kind must be /.test(String(data.error));

/** Why this dashboard can't draw the native pictures as they were asked for, or null. An order without either isn't looked into. */
export async function cantDraw({ kinds, phone }: { kinds: readonly KindOrdered[]; phone?: string }, on: Pick<ImageOrderDeps, "get">): Promise<string | null> {
  const templates = kinds.some((kind) => kind.type === "native" && !isPlainNative(kind));
  if (!templates && !phone) return null;
  const res = await on.get(`${IMAGE_CHOICES}?kind=natives`).catch(() => null);
  if (!res || cutOrFault(res)) return "The dashboard didn't answer. Try again in a minute.";
  if (!beforeNatives(res)) return res.ok ? null : refusal(res);
  const [cant, leave] = templates ? ["doesn't have native templates", "--format out for plain native pictures"] : ["can't pick the phone", "--phone out"];
  return `This dashboard ${cant} yet. Leave ${leave}, or try again after its next update.`;
}

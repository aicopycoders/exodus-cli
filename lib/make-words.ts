// `--make "8 native, 4 templates and 2 memes"`, read as kinds of picture and how many of each.
import { ORDER_TYPES, orderType, type OrderType } from "./image-order-lines.js";
import { closest } from "./strict-options.js";

const LIKE = 'like "8 native, 2 meme"', MOST = 50;
const KINDS = `${ORDER_TYPES.slice(0, -1).join(", ")} or ${ORDER_TYPES.at(-1)}`;
const NUMBER_FIRST = /^(\d+)\s*[x×]?\s*(.*)$/i, NUMBER_LAST = /^(.*?)\s*[x×:=]?\s*(\d+)$/i;

/** "Copy derived pictures" is copy-derived. */
function kindNamed(words: string): OrderType | undefined {
  const name = words.toLowerCase().replace(/\s+(?:pictures?|images?|pics?|ads?|statics?)$/, "").trim().replace(/[\s_]+/g, "-");
  return orderType(name) ?? orderType(name.replace(/s$/, ""));
}

function unknown(words: string): string {
  if (/^swipe.*\bstor(?:y|ies)\b/i.test(words)) return 'A swipe-through story is a template: --make "1 template" --format swipe-story.';
  if (/^swipes?\b/i.test(words)) return '--make is for pictures from your script. To remake an ad, add --swipe "<their ad>" for each one.';
  if (/^ref/i.test(words)) return "Pictures like ones in your library are an order of their own: exodus image --type ref-match --refs <ids>.";
  const meant = closest(words.toLowerCase(), ORDER_TYPES);
  return `--make doesn't know "${words}". The kinds are ${KINDS}.${meant ? ` Did you mean ${meant}?` : ""}`;
}

/** In the order they were named. A kind named twice is added up. */
export function readMake(text: string): { type: OrderType; count: number }[] | { error: string } {
  const parts = text.split(/[,;+&\n]|\band\b/i).flatMap((part) => /^\s*\d/.test(part) ? part.trim().split(/\s+(?=\d)/) : part.trim()).filter(Boolean);
  if (!parts.length) return { error: `--make needs kinds and numbers, ${LIKE}.` };
  const counts = new Map<OrderType, number>();
  for (const part of parts) {
    const first = NUMBER_FIRST.exec(part), last = first ? null : NUMBER_LAST.exec(part);
    const words = (first ? first[2] : last ? last[1] : part).trim(), count = Number(first?.[1] ?? last?.[2]);
    if (!words) return { error: `--make needs a kind for "${part}", ${LIKE}.` };
    const type = kindNamed(words);
    if (!type) return { error: unknown(words) };
    if (!first && !last) return { error: `--make needs a number for "${part}", ${LIKE}.` };
    counts.set(type, (counts.get(type) ?? 0) + count);
  }
  const made = [...counts].map(([type, count]) => ({ type, count }));
  return made.some(({ count }) => count < 1 || count > MOST) ? { error: `--make takes 1 to ${MOST} of each kind.` } : made;
}

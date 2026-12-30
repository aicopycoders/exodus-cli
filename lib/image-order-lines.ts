// The kinds of picture `exodus image` orders, and what a member asked for as the lines of one order.

export const ORDER_TYPES = ["native", "copy-derived", "template", "meme", "visual-format"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

/** Other words a member or an agent uses for a type. */
const ALSO: Record<string, OrderType> = {
  reptile: "native", templates: "template", memes: "meme", format: "visual-format", formats: "visual-format", visual: "visual-format", "visual-formats": "visual-format",
};
export const orderType = (typed: string): OrderType | undefined => ORDER_TYPES.find((type) => type === typed) ?? ALSO[typed];

const ONE: Record<OrderType, string> = {
  native: "native picture", "copy-derived": "copy-derived picture", template: "template picture", meme: "meme", "visual-format": "visual format",
};
export const counted = (type: OrderType, total: number) => `${total} ${ONE[type]}${total === 1 ? "" : "s"}`;

/** Said by a dashboard from before this order door. */
export const OLDER: Record<OrderType, string> = {
  native: `This dashboard doesn't have image orders yet. Start the pictures with exodus creative native --ad "<the ad's words>", or make them on the dashboard.`,
  "copy-derived": `This dashboard doesn't have image orders yet. Start the pictures with exodus creative copy-derived --ad "<the ad's words>", or make them on the dashboard.`,
  template: `This dashboard doesn't have image orders yet. Start the pictures with exodus template run --input "<the ad's words>", or make them on the dashboard.`,
  meme: `This dashboard doesn't have image orders yet. Make them with exodus meme run --brief "<the ad's words>", or on the dashboard.`,
  "visual-format": `This dashboard doesn't have image orders yet. Make them with exodus meme run --brief "<the ad's words>" --formats <ids>, or on the dashboard.`,
};

/** Every one of these is drawn as another format, picked by the dashboard. */
const ANY: Partial<Record<OrderType, string>> = { meme: "auto", "visual-format": "auto-visual-format" };

/** `count` is how many in each shape. A template order has none when nobody said: the dashboard counts the pasted ads. */
export interface KindOrdered { type: OrderType; count?: number; formats: string[]; style?: string }
export interface Ordered extends KindOrdered { aspects: string[] }

/** Written from the ad alone: it takes no persona and no direction. A native template takes both, for its story is somebody's. */
export const isPlainNative = ({ type, formats }: KindOrdered): boolean => type === "native" && !formats.length;

/** One entry of the plan the order door takes. */
export interface OrderLine {
  key: string;
  engine: "reptile" | "copy-derived" | "template" | "meme";
  adType?: string; memeFormat?: string; nativeKind?: string; count?: number; aspects: string[]; style?: string;
}

export function linesOf({ type, count, aspects, formats, style }: Ordered): OrderLine[] {
  /** The count shared out over the names, the first ones getting what is left over. */
  const share = (at: number) => count === undefined ? undefined : Math.floor(count / formats.length) + (at < count % formats.length ? 1 : 0);
  if (type === "template") {
    const kinds = formats.length ? formats.map((adType, at) => ({ adType, count: share(at) })) : [{ adType: "auto", count }];
    // A template line is drawn in one shape, so each shape has lines of its own.
    return aspects.flatMap((shape) => kinds.map((kind, at) =>
      ({ key: `template-${at + 1}-${shape.replace(":", "x")}`, engine: "template" as const, ...kind, aspects: [shape], style })));
  }
  const any = ANY[type];
  if (any) {
    return Array.from({ length: count ?? 1 }, (_, at) =>
      ({ key: `${type}-${at + 1}`, engine: "meme" as const, memeFormat: formats[at % formats.length] ?? any, count: 1, aspects, style }));
  }
  if (type === "native" && formats.length) {
    return formats.map((nativeKind, at) => ({ key: `native-${at + 1}`, engine: "reptile", nativeKind, count: share(at), aspects, style }));
  }
  return [{ key: type, engine: type === "copy-derived" ? type : "reptile", count, aspects, style }];
}

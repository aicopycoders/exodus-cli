export const ORDER_TYPES = ["native", "copy-derived", "template", "meme", "visual-format"];
const ALSO = {
    reptile: "native", templates: "template", memes: "meme", format: "visual-format", formats: "visual-format", visual: "visual-format", "visual-formats": "visual-format",
};
export const orderType = (typed) => ORDER_TYPES.find((type) => type === typed) ?? ALSO[typed];
const ONE = {
    native: "native picture", "copy-derived": "copy-derived picture", template: "template picture", meme: "meme", "visual-format": "visual format",
};
export const counted = (type, total) => `${total} ${ONE[type]}${total === 1 ? "" : "s"}`;
export const OLDER = {
    native: `This dashboard doesn't have image orders yet. Start the pictures with exodus creative native --ad "<the ad's words>", or make them on the dashboard.`,
    "copy-derived": `This dashboard doesn't have image orders yet. Start the pictures with exodus creative copy-derived --ad "<the ad's words>", or make them on the dashboard.`,
    template: `This dashboard doesn't have image orders yet. Start the pictures with exodus template run --input "<the ad's words>", or make them on the dashboard.`,
    meme: `This dashboard doesn't have image orders yet. Make them with exodus meme run --brief "<the ad's words>", or on the dashboard.`,
    "visual-format": `This dashboard doesn't have image orders yet. Make them with exodus meme run --brief "<the ad's words>" --formats <ids>, or on the dashboard.`,
};
const ANY = { meme: "auto", "visual-format": "auto-visual-format" };
export const isPlainNative = ({ type, formats }) => type === "native" && !formats.length;
export function linesOf({ type, count, aspects, formats, style }) {
    const share = (at) => count === undefined ? undefined : Math.floor(count / formats.length) + (at < count % formats.length ? 1 : 0);
    if (type === "template") {
        const kinds = formats.length ? formats.map((adType, at) => ({ adType, count: share(at) })) : [{ adType: "auto", count }];
        return aspects.flatMap((shape) => kinds.map((kind, at) => ({ key: `template-${at + 1}-${shape.replace(":", "x")}`, engine: "template", ...kind, aspects: [shape], style })));
    }
    const any = ANY[type];
    if (any) {
        return Array.from({ length: count ?? 1 }, (_, at) => ({ key: `${type}-${at + 1}`, engine: "meme", memeFormat: formats[at % formats.length] ?? any, count: 1, aspects, style }));
    }
    if (type === "native" && formats.length) {
        return formats.map((nativeKind, at) => ({ key: `native-${at + 1}`, engine: "reptile", nativeKind, count: share(at), aspects, style }));
    }
    return [{ key: type, engine: type === "copy-derived" ? type : "reptile", count, aspects, style }];
}

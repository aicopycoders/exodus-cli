export function orderItem(o) {
    switch (o.tool) {
        case "picture": return { what: o.subject ? o.subject + "s" : "props", count: 1, refs: o.refs.length, drawn: !!(o.look || o.styleId) };
        case "clip": return { what: "clip seconds", count: o.seconds ?? 0 };
        case "song": return { what: o.instrumental ? "music tracks" : "songs", count: 1 };
        case "voice": return o.design ? { what: "designed voices", count: 1, designLetters: o.lines?.length } : { what: "characters", count: o.lines?.length || 1 };
        default: return { what: o.tool, count: 1 };
    }
}
export function estimate(items, prices) {
    const lines = items.filter(item => item.count).map(({ what, count, refs = 0, drawn, designLetters }) => {
        const cast = what === "actors" || what === "locations";
        const rate = prices[cast ? drawn ? "drawn" : "real" : what];
        const cents = rate == null ? null : what === "characters" ? Math.max(prices.minimum, Math.ceil(count * rate / 1000))
            : designLetters && prices.designPerThousand != null ? Math.ceil(designLetters * prices.designPerThousand / 1000) + (count - 1) * rate
                : count * rate + refs * (cast && drawn ? prices.castReference : cast ? 0 : prices.reference);
        return { count, what, cents };
    });
    const totalCents = lines.reduce((sum, line) => sum === null || line.cents === null ? null : sum + line.cents, 0);
    return { lines, totalCents };
}

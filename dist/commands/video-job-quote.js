import { consoleDot } from "../lib/console-dot.js";
const QUALITY_ORDER = ["480p", "720p", "1080p"];
const TIER_ORDER = [
    ["light", "Light"],
    ["ultra", "Ultra"],
];
export const money = (cents) => `$${(cents / 100).toFixed(2)}`;
const fmtSeconds = (seconds) => (Number.isInteger(seconds) ? `${seconds} s` : `${seconds.toFixed(1)} s`);
function byQualityLine(byQuality) {
    if (!byQuality)
        return null;
    const parts = [];
    for (const key of QUALITY_ORDER) {
        const cents = byQuality[key];
        if (typeof cents === "number" && Number.isFinite(cents)) {
            parts.push(`${key} at most ${money(cents)}`);
        }
    }
    return parts.length > 0 ? `By quality: ${parts.join(", ")}.` : null;
}
function byTierLine(byTier) {
    if (!byTier)
        return null;
    const parts = [];
    for (const [key, label] of TIER_ORDER) {
        const cents = byTier[key];
        if (typeof cents === "number" && Number.isFinite(cents)) {
            parts.push(`${label} at most ${money(cents)}`);
        }
    }
    return parts.length > 0 ? `By video model: ${parts.join(", ")}.` : null;
}
export function quoteLines(quote, again) {
    const lines = [
        `${consoleDot(quote.line)}.${quote.fake ? " This price is fake: no real call is paid." : ""}`,
        ...(quote.fake ? [] : ["This is the most it can cost if every step is retried. You pay only what your providers bill."]),
    ];
    if (quote.theirAdSeconds !== undefined && quote.plannedSeconds !== undefined) {
        lines.push(`Length: their ad is ${fmtSeconds(quote.theirAdSeconds)}; planned film is about ${fmtSeconds(quote.plannedSeconds)}.`);
    }
    else if (quote.theirAdSeconds !== undefined) {
        lines.push(`Length: their ad is ${fmtSeconds(quote.theirAdSeconds)}.`);
    }
    else if (quote.plannedSeconds !== undefined) {
        lines.push(`Length: planned film is about ${fmtSeconds(quote.plannedSeconds)}.`);
    }
    if (quote.warnings && quote.warnings.length > 0) {
        for (const warning of quote.warnings)
            lines.push(`Warning: ${warning}`);
    }
    const quality = byQualityLine(quote.byQuality);
    if (quality)
        lines.push(quality);
    const tier = byTierLine(quote.byTier);
    if (tier)
        lines.push(tier);
    if (quote.formatSets && quote.formatSets.length > 0) {
        lines.push("The format sets:", ...quote.formatSets.map((line) => `  ${line}`));
    }
    lines.push(`To press it: ${again("--quote", quote.quoteId)}`);
    return lines;
}

import { apiGet, MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE } from "../lib/client.js";
import { memberText } from "../lib/redact-links.js";
import { outsideLine as one } from "../lib/outside-text.js";
const fields = {
    status: ["brand", "account", "needsSetup", "hasBrandFacts", "starterList", "followDone", "scheduling",
        "connected", "cadence", "autoScheduleEnabled", "gate", "passed", "completedManualRuns", "requiredRuns",
        "reason", "feed", "followingCount", "checkedAt", "warmup", "active", "endsAt", "lastRunAt", "nextDueAt"],
    settings: ["brand", "available", "autoScheduleEnabled", "cadence", "levers", "outlierMultiplier",
        "minPostsForBaseline", "absoluteViewBar", "viewFloor", "expansionMultiplier", "velocityViewsPerHour",
        "autoCorroborate", "readLanguages", "autoPromote", "autoPromoteCap"],
    cards: ["brand", "cards", "cursor", "limit", "id", "capturedAt", "creatorHandle", "hookSpoken",
        "hookOnScreen", "hookCaption", "hookPattern", "viralScore", "validationStatus", "lifecycle", "extractStatus", "verdict"],
};
function display(view) {
    const lines = [`Scout for ${one(view.brand)}`];
    if (view.needsSetup)
        lines.push("Finish Scout setup in the dashboard.");
    if (view.available === false)
        lines.push("Scout settings are unavailable. Check the research account in the dashboard.");
    if (view.cards) {
        if (view.limit)
            lines.push(`Newest first, up to ${view.limit} cards per page.`);
        if (!view.cards.length)
            lines.push("No cards on this page.");
        for (const card of view.cards) {
            lines.push("", `${one(card.id)}  @${one(card.creatorHandle)}  ${one(card.lifecycle)}`);
            if (card.viralScore != null)
                lines.push(`Score  ${Number(card.viralScore)}×`);
            if (card.verdict)
                lines.push(`Verdict  ${one(card.verdict)}`);
            if (card.hookSpoken)
                lines.push(`Spoken  ${one(card.hookSpoken)}`);
            if (card.hookOnScreen)
                lines.push(`On screen  ${one(card.hookOnScreen)}`);
            if (card.hookCaption)
                lines.push(`Caption  ${one(card.hookCaption)}`);
            if (card.hookPattern)
                lines.push(`Pattern  ${one(card.hookPattern)}`);
            if (card.validationStatus)
                lines.push(`Validation  ${one(card.validationStatus)}`);
            if (card.extractStatus)
                lines.push(`Extraction  ${one(card.extractStatus)}`);
        }
        if (view.cursor)
            lines.push("", `More cards  exodus hooks scout cards --cursor ${one(view.cursor)}`);
    }
    if (view.levers) {
        lines.push(`Schedule  ${view.autoScheduleEnabled ? "on" : "off"} (${view.cadence})`);
        for (const [key, value] of Object.entries(view.levers)) {
            const label = key.replace(/[A-Z]/g, letter => " " + letter.toLowerCase());
            lines.push(`${label}  ${Array.isArray(value) ? value.join(", ") : value}`);
        }
    }
    const schedule = view.scheduling;
    if (schedule) {
        const { gate, feed, warmup } = schedule;
        const date = (ms) => ms == null ? "none" : new Date(ms).toISOString();
        lines.push(`Research account  ${view.account ?? "not connected"}`, `Brand facts  ${view.hasBrandFacts ? "ready" : "missing"}`, `Starter list  ${view.starterList ?? "not built"}`, `Following  ${view.followDone ? "ready" : "not verified"}`, `Last feed check  ${feed ? feed.followingCount + " follows at " + date(feed.checkedAt) : "none"}`, `Manual runs  ${gate.completedManualRuns} of ${gate.requiredRuns} required`, `Automatic runs  ${schedule.autoScheduleEnabled ? "on" : "off"}${schedule.cadence ? ` (${schedule.cadence})` : ""}`, `Last run  ${date(schedule.lastRunAt)}`, `Next due  ${date(schedule.nextDueAt)}`);
        if (warmup?.active)
            lines.push(`Warming up until ${date(warmup.endsAt)}`);
        if (gate.reason)
            lines.push(gate.reason);
    }
    return lines;
}
export async function scoutFlow(args) {
    const json = args.includes("--json");
    const [, action, ...flags] = args.filter(word => word !== "--json");
    const rest = flags.flatMap(word => word.startsWith("--cursor=") ? ["--cursor", word.slice(9)] : [word]);
    const fail = (error) => ({ code: 1, lines: [json ? JSON.stringify({ ok: false, error }) : error] });
    const page = action === "cards" && rest.length === 2 && rest[0] === "--cursor" && rest[1].trim()
        && !rest[1].startsWith("--");
    if ((action !== "status" && action !== "cards" && action !== "settings") || (rest.length && !page)) {
        return fail("Use exodus hooks scout status, cards or settings [--json].");
    }
    const suffix = page ? "?cursor=" + encodeURIComponent(rest[1]) : "";
    try {
        const res = await apiGet("/api/v2/member/hooks/scout/" + action + suffix, { redirect: "error" });
        const setupError = res.data?.error;
        if (res.status === 0 && (setupError === SETUP_REQUIRED_MESSAGE || setupError === MISSING_API_KEY_MESSAGE)) {
            return fail(setupError);
        }
        if (res.status === 400 && page)
            return fail("Use the cursor from this brand’s cards or start again without --cursor.");
        if (res.status === 401)
            return fail("Use your personal Exodus key.");
        if (res.status === 403)
            return fail("Choose a brand you manage with Scout access.");
        if (res.status === 404)
            return fail("This server lacks Scout reads. Open Scout in the dashboard.");
        if (!res.ok)
            return fail("Could not read Scout. Check your connection and try again.");
        if (typeof res.data?.brand !== "string")
            return fail("Could not read Scout. Try again in the dashboard.");
        const view = JSON.parse(JSON.stringify(res.data, fields[action]), (key, value) => {
            if (typeof value !== "string")
                return value;
            if (key === "id" || key === "cursor") {
                if (memberText(value) !== value)
                    throw new Error("Invalid Scout reference");
                return value;
            }
            return memberText(value, true);
        });
        return { code: 0, lines: json ? [JSON.stringify(view)] : display(view).map((line) => memberText(line, true)) };
    }
    catch {
        return fail("Could not read Scout. Try again in the dashboard.");
    }
}

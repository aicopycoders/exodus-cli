import { apiPost } from "../lib/client.js";
import { boardText } from "../lib/redact-links.js";
export const boardsHelp = `Saved boards (free, active brand, personal key, add --json for scripts):
  exodus swipe boards list
  exodus swipe boards search "<ad words>" [--offset N]
  exodus swipe boards search --name "<board words>"
  exodus swipe boards show <id> [--offset N]
  exodus swipe boards new --name "<name>"
  exodus swipe boards rename <id> --from "<reviewed name>" --name "<new name>"
  exodus swipe boards add|remove <id> --ad <id from board search or show>
  exodus swipe boards delete <id> [--yes --from "<reviewed name>" --count N]
Preview delete without flags. To confirm, repeat with --yes and the name and saved count
from that preview. If either changed, preview again. The ads stay in the feed.
Open /inspiration/boards for names with hidden details. Public sharing is off.`;
function parse(args) {
    const words = [];
    const options = new Map();
    let yes = false;
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === "--json")
            continue;
        if (arg === "--yes" && !yes) {
            yes = true;
            continue;
        }
        if (!arg.startsWith("--")) {
            words.push(arg);
            continue;
        }
        const key = arg.slice(2).split("=")[0];
        const value = arg.includes("=") ? arg.slice(key.length + 3) : args[++i];
        if (!value?.trim() || (!arg.includes("=") && value.startsWith("--")) || options.has(key))
            throw new BoardError(boardsHelp);
        options.set(key, value);
    }
    const [action, id] = words;
    const name = options.get("name");
    const ad = options.get("ad");
    const expectedName = options.get("from");
    const offset = options.has("offset") ? Number(options.get("offset")) : undefined;
    if (offset !== undefined && (!Number.isSafeInteger(offset) || offset < 0))
        throw new BoardError(boardsHelp);
    if (yes && action !== "delete")
        throw new BoardError(boardsHelp);
    const fields = (...allowed) => [...options.keys()].every(k => allowed.includes(k));
    if (words.length === 1) {
        if (action === "list" && fields())
            return { action, body: {}, yes };
        if ((action === "new" || action === "search") && name && fields("name"))
            return { action, body: { name }, yes };
    }
    if (words.length === 2 && id.trim()) {
        if (action === "search" && fields("offset"))
            return { action, body: { q: id, offset }, yes };
        if (action === "show" && fields("offset"))
            return { action, body: { id, offset }, yes };
        if (action === "delete") {
            if (!yes && fields())
                return { action, body: { id }, yes };
            const count = options.get("count");
            if (yes && fields("from", "count") && expectedName && count && /^\d+$/.test(count) && Number.isSafeInteger(Number(count))) {
                return { action, body: { id, yes, expectedName, expectedCount: Number(count) }, yes };
            }
            throw new BoardError("Preview delete first, then repeat with --yes --from \"<reviewed name>\" --count N.");
        }
        if (action === "rename" && fields("name", "from") && name && expectedName)
            return { action, body: { id, name, expectedName }, yes };
        if ((action === "add" || action === "remove") && fields("ad") && ad)
            return { action, body: { id, ad }, yes };
    }
    throw new BoardError(boardsHelp);
}
function board({ id, name, nameHidden, visibility, isDefault, itemCount, itemCountIsFloor, updatedAt }) {
    const shown = boardText(name);
    return { id, name: shown, nameHidden: nameHidden || shown !== name || undefined, visibility,
        isDefault, itemCount, itemCountIsFloor, updatedAt, dashboard: "/inspiration/boards/" + encodeURIComponent(id) };
}
function ad({ id, brandName, headline, bodyText, media, daysRunning, isActive }) {
    const copy = (value) => value && boardText(value);
    return { id, brandName: copy(brandName), headline: copy(headline), bodyText: copy(bodyText), media, daysRunning, isActive };
}
function label(row) {
    return row.id + " " + row.name + " (" + row.itemCount + (row.itemCountIsFloor ? "+" : "") + " saved) " + row.dashboard;
}
class BoardError extends Error {
}
const retry = "Check the board on /inspiration/boards before retrying.";
async function request(action, body, pinned) {
    const response = await apiPost("/api/v2/member/boards/" + action, body, pinned ? { activeBrandOverride: pinned } : undefined);
    if (response.status === 404)
        throw new BoardError("This server does not support boards yet. Open /inspiration/boards.");
    if (!response.ok) {
        switch (response.data?.error?.code) {
            case "UNAUTHORIZED": throw new BoardError("Use your personal Exodus key.");
            case "FORBIDDEN": throw new BoardError("Choose a brand you manage with access to Inspiration.");
            case "CHANGED": throw new BoardError("The board changed. Review it again before retrying.");
            case "BAD_NAME": throw new BoardError("Use a board name of 1 to 80 characters.");
            case "MISSING_BOARD": throw new BoardError("Board not found.");
            case "MISSING_AD": throw new BoardError("Ad not found. Use an id from swipe boards search.");
            case "BAD_REQUEST": throw new BoardError("Check the board fields and include the previous name for rename.");
            default: throw Error(retry);
        }
    }
    const data = response.data;
    if (!data?.brand || boardText(data.brand) !== data.brand || (pinned && pinned !== data.brand))
        throw Error(retry);
    return { ...data, board: data.board && board(data.board), boards: data.boards?.map(board), ads: data.ads?.map(ad) };
}
export async function runBoards(args) {
    if (args.includes("--help") || args.includes("-h"))
        return console.log(boardsHelp);
    const json = args.includes("--json");
    try {
        const { action, body, yes } = parse(args);
        let result = await request(action, body);
        const { brand } = result;
        if (action === "list" || (action === "search" && "name" in body)) {
            if (!Array.isArray(result.boards))
                throw Error(retry);
            const boards = [...result.boards];
            const seen = new Set();
            while (result.cursor) {
                if (seen.has(result.cursor))
                    throw Error(retry);
                seen.add(result.cursor);
                result = await request(action, { ...body, cursor: result.cursor }, brand);
                if (!Array.isArray(result.boards))
                    throw Error(retry);
                boards.push(...result.boards);
            }
            result = { ...result, brand, boards: boards.sort((a, b) => Number(b.isDefault) - Number(a.isDefault)) };
        }
        const lines = [];
        let warning;
        if ("id" in body && body.id && result.board?.id !== body.id)
            throw Error(retry);
        if (action === "delete") {
            const row = result.board;
            if (!row || result.deleted !== yes)
                throw Error(retry);
            warning = (yes ? "Deleted " : "Delete ") + row.name + " and its " + row.itemCount + " saved items. Ads stay in the feed.";
            if (!yes) {
                if (row.nameHidden) {
                    warning += " Review the full name and delete this board on the dashboard at " + row.dashboard + ".";
                }
                else {
                    const quotedName = "'" + row.name.replaceAll("'", "'\\''") + "'";
                    warning += " Repeat with --yes --from=" + quotedName + " --count " + row.itemCount + " to confirm.";
                }
            }
            lines.push(warning);
        }
        const { boards, board: row, ads, total, totalIsFloor, nextOffset, added, removed, deleted } = result;
        if (!boards && !row && !ads)
            throw Error(retry);
        if (boards)
            lines.push(...(boards.length ? boards.map(label) : ["No matching boards."]));
        if (row && !deleted)
            lines.push(label(row));
        if (added !== undefined)
            lines.push(added ? "Ad saved." : "Already saved.");
        if (removed !== undefined)
            lines.push(removed ? "Ad removed." : "Already absent.");
        if (ads) {
            lines.push(total + " feed results" + (totalIsFloor ? " (limited dashboard results)" : ""));
            for (const a of ads)
                lines.push([a.id, a.brandName, a.headline || a.bodyText].filter(Boolean).join(" "));
            if (nextOffset !== undefined)
                lines.push("Continue with --offset " + nextOffset);
        }
        if (json)
            console.log(JSON.stringify({ ok: true, brand, boards, board: row,
                ads, total, totalIsFloor, nextOffset, added, removed, deleted, warning }));
        else
            for (const line of lines)
                console.log(line.replace(/\p{Cc}/gu, c => JSON.stringify(c).slice(1, -1)));
    }
    catch (e) {
        const error = e instanceof BoardError ? e.message : retry;
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
}

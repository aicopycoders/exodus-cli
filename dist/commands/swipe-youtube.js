import fs from "node:fs";
import { apiGet, apiPost } from "../lib/client.js";
import { memberError } from "../lib/crash-scrub.js";
import { hasPrivateText, memberText } from "../lib/redact-links.js";
import { readBytes } from "../lib/read-bytes.js";
const base = "/api/v2/member/channels";
export const youtubeHelp = `  exodus swipe youtube list|show [id] [--json]           Your saved YouTube channels, stats and videos
  exodus swipe youtube edit <id> --file data.json        Preview a channelName or category change, then add --yes --revision <revision>
  exodus swipe youtube remove <id>                       Preview deletion, then add --yes --revision <revision>
  exodus swipe youtube add <handle>                      Unavailable until the server can price the scrape`;
export function youtubeArgs(args) {
    const index = args.findIndex(arg => arg !== "--json");
    if (args[index] === "youtube")
        return [...args.slice(0, index), ...args.slice(index + 1)];
}
class ChannelError extends Error {
}
function read(file, edit) {
    try {
        if (!file || /^(?:[a-z][a-z0-9+.-]+:|[\\/]{2})/i.test(file.trim()))
            throw Error();
        const stat = fs.lstatSync(file);
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024)
            throw Error();
        const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        try {
            const current = fs.fstatSync(fd);
            if (!current.isFile() || current.nlink !== 1 || current.dev !== stat.dev || current.ino !== stat.ino ||
                current.size !== stat.size)
                throw Error();
            const bytes = readBytes(fd, stat.size);
            if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size))
                throw Error();
            const data = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
            const allowed = edit ? ["channelName", "category"] : ["channelUrl", "category"];
            if (!data || typeof data !== "object" || Array.isArray(data) ||
                Object.keys(data).some(k => !allowed.includes(k) || typeof data[k] !== "string") || hasPrivateText(data))
                throw Error();
            if (edit ? (data.channelName?.trim() === "" || (data.category === undefined && data.channelName === undefined))
                : !data.channelUrl?.trim())
                throw Error();
            return data;
        }
        finally {
            fs.closeSync(fd);
        }
    }
    catch {
        throw new ChannelError("Use a regular local JSON file up to 1 MiB. " + (edit
            ? "Include channelName or category." : "Include channelUrl."));
    }
}
function checked(res) {
    if (res.status === 404)
        throw new ChannelError("This server lacks channel commands. Use YouTube on the dashboard.");
    if (!res.ok) {
        const error = res.data?.error;
        const message = typeof error === "string" ? error : error?.message;
        if (res.status >= 400 && res.status < 500 && message && !message.startsWith("Non-JSON")) {
            throw new ChannelError(terminal(memberError(message)));
        }
        throw new ChannelError("Check the channel list before retrying.");
    }
    if (typeof res.data?.brand !== "string" || !res.data.brand || hasPrivateText(res.data.brand)) {
        throw new ChannelError("Could not verify the brand.");
    }
    return res.data;
}
const fields = ["id", "channelName", "channelId", "channelUrl", "category", "addedAt", "subscriberCount", "videoCount",
    "description", "lastScrapedAt"];
const videoFields = ["id", "youtubeVideoId", "title", "description", "publishedAt", "duration", "viewCount",
    "likeCount", "commentCount", "transcriptStatus", "scrapedAt"];
function pick(row, keys) {
    const result = {};
    for (const [key, value] of Object.entries(row)) {
        if (!keys.includes(key))
            continue;
        if (typeof value === "string")
            result[key] = memberText(value, true);
        else if (typeof value === "number")
            result[key] = value;
    }
    return result;
}
function terminal(value) {
    return String(value ?? "").replace(/\p{Cc}/gu, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}
const revision = /^[a-f0-9]{64}$/;
function summary(data) {
    const lines = ["Brand " + terminal(data.brand)];
    if (data.preview)
        lines.push(data.preview);
    const stats = data.stats;
    if (stats)
        lines.push(stats.totalChannels + (stats.totalChannels === 1 ? " channel, " : " channels, ") +
            stats.totalVideos + (stats.totalVideos === 1 ? " saved video, " : " saved videos, ") +
            stats.transcribed + " transcribed, " + stats.pending + " pending");
    for (const row of data.channels ?? (data.channel ? [data.channel] : [])) {
        lines.push(terminal(row.id) + "  " + terminal(row.channelName) + (row.category ? "  " + terminal(row.category) : ""));
    }
    for (const [key, value] of Object.entries(data.changes ?? {})) {
        lines.push("  " + key + ": " + terminal(data.channel?.[key]) + " -> " + terminal(value));
    }
    for (const video of data.videos ?? [])
        lines.push("  " + terminal(video.youtubeVideoId ?? video.id) + "  " +
            terminal(video.title) + "  " + terminal(video.transcriptStatus));
    if (data.removed)
        lines.push("Removed " + terminal(data.removed));
    else if (data.warning)
        lines.push(data.warning);
    if (data.confirm)
        lines.push(data.confirm);
    return lines.join("\n");
}
function counts(stats) {
    return pick(stats, ["totalChannels", "totalVideos", "pending", "transcribed"]);
}
export async function youtube(args) {
    const json = args.includes("--json");
    const print = (data) => console.log(json ? JSON.stringify({ ok: true, ...data }) : summary(data));
    try {
        const [action, ...words] = args.filter(a => a !== "--json");
        if (!action || action === "help" || action === "--help")
            return console.log(youtubeHelp);
        if (action === "list" && !words.length) {
            const { brand, channels, stats } = checked(await apiGet(base));
            if (!Array.isArray(channels) || !stats)
                throw new ChannelError("Could not read the channels.");
            return print({ brand, channels: channels.map(row => pick(row, fields)), stats: counts(stats) });
        }
        const id = words[0];
        if (action === "add" && id && (!id.startsWith("-") || id === "--file") && (words.length === 1 || (id === "--file" && words.length === 2))) {
            if (id !== "--file" && hasPrivateText(id))
                throw new ChannelError("Use a public channel handle.");
            const data = id === "--file" ? read(words[1], false) : { channelUrl: id };
            checked(await apiPost(base + "/add", data));
            throw new ChannelError("No scrape price available. Check the channel list.");
        }
        if (!id || id.startsWith("-") || hasPrivateText(id))
            throw new ChannelError(youtubeHelp);
        if (action === "show" && words.length === 1) {
            const { brand, channel, stats, videos } = checked(await apiPost(base + "/show", { id }));
            if (channel?.id !== id || !stats || !Array.isArray(videos) || videos.length !== stats.totalVideos) {
                throw new ChannelError("Could not verify the saved channel and videos.");
            }
            return print({ brand, channel: pick(channel, fields), stats: counts(stats), videos: videos.map(v => pick(v, videoFields)) });
        }
        const edit = action === "edit";
        if (!edit && action !== "remove")
            throw new ChannelError(youtubeHelp);
        const rest = edit && words[1] === "--file" ? words.slice(3) : words.slice(1);
        if (edit && (words[1] !== "--file" || !words[2]))
            throw new ChannelError(youtubeHelp);
        const confirmed = rest.length === 3 && rest[0] === "--yes" && rest[1] === "--revision" && revision.test(rest[2]);
        if (rest.length && !confirmed)
            throw new ChannelError(youtubeHelp);
        const input = { id, ...(edit ? read(words[2], true) : {}) };
        const route = base + (edit ? "/edit" : "/remove");
        if (confirmed) {
            const result = checked(await apiPost(route, { ...input, yes: true, expectedRevision: rest[2] }));
            if (edit) {
                if (result.preview || result.channel?.id !== id)
                    throw new ChannelError("Check the channel list before retrying.");
                return print({ brand: result.brand, channel: pick(result.channel, fields) });
            }
            if (result.preview || result.removed !== id)
                throw new ChannelError("Check the channel list before retrying.");
            return print({ brand: result.brand, removed: id });
        }
        const preview = checked(await apiPost(route, input));
        const { brand, channel, stats, videos, changes, tagsToRemove: tags } = preview;
        if (!preview.preview || channel?.id !== id || !revision.test(preview.revision ?? "")) {
            throw new ChannelError("Could not verify the preview.");
        }
        const confirm = "Run again with --yes --revision " + preview.revision;
        if (edit) {
            if (!changes || typeof changes !== "object" || !Object.keys(changes).length)
                throw new ChannelError("Could not verify the preview.");
            return print({ brand, channel: pick(channel, fields), changes: pick(changes, ["channelName", "category"]),
                preview: "Edit preview", revision: preview.revision, confirm });
        }
        if (!stats || !Array.isArray(videos) || videos.length !== stats.totalVideos || !Number.isSafeInteger(tags) || tags < 0) {
            throw new ChannelError("Could not verify the saved channel and videos.");
        }
        const warning = "Permanently deletes this channel and its saved videos (" + stats.totalVideos +
            "), including transcripts. Removes " + tags + (tags === 1 ? " channel tag" : " channel tags") +
            " from other brands’ videos. Those videos and their transcripts stay.";
        return print({ brand, channel: pick(channel, fields), stats: counts(stats), videos: videos.map(v => pick(v, videoFields)),
            tagsToRemove: tags, preview: "Removal preview", warning, revision: preview.revision, confirm });
    }
    catch (e) {
        const error = e instanceof ChannelError ? e.message : "Channel command failed. Check the dashboard before retrying.";
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
}

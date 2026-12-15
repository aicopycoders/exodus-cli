import { isLocalPath } from "../lib/read-bytes.js";
import os from "node:os";
import path from "node:path";
import { safeText } from "../lib/meta-ads.js";
import { BREAKDOWNS_PATH, adLinkDeps, adLinkRef } from "./video-job-ad.js";
import { defaultDeps } from "./video-job-deps.js";
import { one } from "./video-job-edit.js";
import { MAX_VIDEO_FILE_BYTES, VIDEO_MIME_BY_EXT, defaultDownloadVideo, isRecord, safeNonEmpty, sameCommandResumeText, uploadBytesAndRead, waitForBreakdown, } from "./video-job-upload.js";
export { MAX_VIDEO_FILE_BYTES, defaultDownloadVideo };
const TOP_ADS_PATH = "/api/v2/top-ads";
const SWIPE_LIBRARY_GET_PATH = "/api/v2/swipe-library/get";
export function validateVideoFileFlag(rawPath, statFile = defaultDeps.statFile) {
    const raw = safeNonEmpty(rawPath);
    if (!raw)
        return { usage: "--video-file needs a path to a local video file (MP4, MOV, M4V, WebM, or MKV)." };
    const filePath = raw.startsWith("~/") || raw.startsWith("~\\") ? path.join(os.homedir(), raw.slice(2)) : raw;
    if (!isLocalPath(filePath)) {
        return { usage: '--video-file takes a local video file on this computer, not a web link. Use --ad-link "<url>" for a link.' };
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = VIDEO_MIME_BY_EXT[ext];
    if (!contentType) {
        return { usage: `--video-file supports MP4, MOV, M4V, WebM, and MKV video files (got "${ext || "no extension"}").` };
    }
    const stat = statFile(filePath);
    if (!stat)
        return { usage: `Video file not found: ${filePath}` };
    if (stat.size <= 0)
        return { usage: `That video file is empty: ${filePath}` };
    if (stat.size > MAX_VIDEO_FILE_BYTES) {
        return { usage: `That video file is too big (${(stat.size / (1024 * 1024)).toFixed(1)} MB). Pick a video of at most 300 MB.` };
    }
    return { filePath, fileName: path.basename(filePath), contentType, size: stat.size };
}
export function validateSourceIdFlag(flag, raw) {
    const id = safeNonEmpty(raw);
    const sourceCmd = flag === "top-ad" ? "exodus top-ads list" : "exodus video find";
    if (!id || /\s/.test(id))
        return { usage: `--${flag} needs an ad id from ${sourceCmd}.` };
    if (/^https?:\/\//i.test(id)) {
        return { usage: `--${flag} takes an ad id from ${sourceCmd}, not a web link. Use --ad-link "<url>" for a link.` };
    }
    return { id };
}
export function replaceSourceFlag(args, fromFlag, fromVal, toFlag, newVal) {
    const out = [];
    const exact = `--${fromFlag}`;
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === exact && args[i + 1] === fromVal) {
            out.push(toFlag, newVal);
            i++;
        }
        else if (arg === `${exact}=${fromVal}`) {
            out.push(toFlag, newVal);
        }
        else {
            out.push(arg);
        }
    }
    return out;
}
function isFreeMetaDownloadFailure(lines) {
    return (lines[0]?.startsWith("Reading their ad failed:") ?? false) && lines[1] === "Spent: $0.00.";
}
export async function resolveVideoFileSource(fileInfo, make, withMake, deps, errorLine) {
    if (!make) {
        return {
            kind: "stop",
            lines: [
                `This video file (${fileInfo.fileName}) has not been read in Exodus yet, so it has no price yet. Nothing was uploaded and nothing was paid.`,
                "Reading the video goes shot by shot: it writes down every word and takes a picture of each shot, in a few minutes, on your own OpenRouter and ElevenLabs keys.",
                `To upload and read it first, then quote: ${withMake}`,
            ],
        };
    }
    let bytes;
    try {
        bytes = deps.readFileBytes(fileInfo.filePath);
    }
    catch (err) {
        return { kind: "stop", lines: [`Could not read ${fileInfo.filePath}: ${err instanceof Error ? err.message : String(err)}`, "Spent: $0.00."] };
    }
    if (bytes.length === 0)
        return { kind: "stop", lines: [`That video file is empty: ${fileInfo.filePath}`, "Spent: $0.00."] };
    if (bytes.length > MAX_VIDEO_FILE_BYTES) {
        return { kind: "stop", lines: ["That video file is too big. Pick a video of at most 300 MB.", "Spent: $0.00."] };
    }
    const done = await uploadBytesAndRead({ bytes, contentType: fileInfo.contentType, fileName: fileInfo.fileName }, deps, errorLine);
    if (done.kind === "stop")
        return done;
    return { kind: "ref", source: "upload", ref: done.ref, rewriteFlag: "--upload" };
}
export async function resolveCompetitorAdSource(swipeAdId, make, withMake, deps, errorLine) {
    if (!make) {
        const check = await deps.post(SWIPE_LIBRARY_GET_PATH, { ids: [swipeAdId] });
        if (!check.ok)
            return { kind: "stop", lines: [errorLine(check)] };
        const swipes = isRecord(check.data) && Array.isArray(check.data.swipes) ? check.data.swipes : [];
        const ad = isRecord(swipes[0]) ? swipes[0] : null;
        if (!ad) {
            return {
                kind: "stop",
                lines: [
                    `Competitor ad "${swipeAdId}" was not found in this brand's library.`,
                    "Run `exodus video find` to list this brand's mined competitor video ads.",
                ],
            };
        }
        const format = safeNonEmpty(ad.format);
        if (format && format.toLowerCase() !== "video") {
            return {
                kind: "stop",
                lines: [
                    `That competitor ad is not a video ad (it is ${format}).`,
                    "Pick a video ad from `exodus video find`, or use the swipe skill for image ads.",
                ],
            };
        }
        const brand = safeText(ad.brandName) || "this competitor";
        return {
            kind: "stop",
            lines: [
                `Ready to read the competitor video ad from ${brand} in Exodus. Nothing was sent and nothing was paid.`,
                "If this brand already has a finished read of this ad, Exodus reuses it for free; otherwise reading it goes shot by shot on your own OpenRouter and ElevenLabs keys.",
                `To read it (or reuse an earlier read) and quote: ${withMake}`,
            ],
        };
    }
    const made = await deps.post(BREAKDOWNS_PATH, { swipeAdId });
    if (!made.ok)
        return { kind: "stop", lines: [errorLine(made), ...(made.status >= 400 && made.status < 500 ? ["Spent: $0.00."] : [])] };
    const id = isRecord(made.data) ? safeNonEmpty(made.data.breakdownId) : null;
    if (!id) {
        return { kind: "stop", lines: ["The server did not say which ad read it started. Run the same command again: it finds it, at no new cost."] };
    }
    const existing = isRecord(made.data) && made.data.existing === true;
    const done = await waitForBreakdown(id, deps, errorLine, !existing, sameCommandResumeText);
    if (done.kind === "stop")
        return done;
    return { kind: "ref", source: "ad-library", ref: done.ref, rewriteFlag: "--ad-library" };
}
export async function resolveTopAdSource(topAdId, make, withMake, deps, errorLine) {
    const topRes = await deps.get(`${TOP_ADS_PATH}/${encodeURIComponent(topAdId)}`);
    if (!topRes.ok)
        return { kind: "stop", lines: [errorLine(topRes)] };
    const ad = isRecord(topRes.data) && isRecord(topRes.data.ad) ? topRes.data.ad : null;
    if (!ad)
        return { kind: "stop", lines: [`Top ad "${topAdId}" was not found.`] };
    const adLibraryUrl = safeNonEmpty(ad.adLibraryUrl);
    const videoUrl = safeNonEmpty(ad.videoUrl);
    if (!adLibraryUrl && !videoUrl) {
        return { kind: "stop", lines: [`Top ad "${topAdId}" has no video link to read.`] };
    }
    if (!make) {
        if (adLibraryUrl) {
            const found = await deps.get(`${BREAKDOWNS_PATH}?url=${encodeURIComponent(adLibraryUrl)}`);
            if (!found.ok)
                return { kind: "stop", lines: [errorLine(found)] };
            const earlier = isRecord(found.data) && isRecord(found.data.earlier) ? safeNonEmpty(found.data.earlier.breakdownId) : null;
            if (earlier) {
                const done = await waitForBreakdown(earlier, deps, errorLine, false, sameCommandResumeText);
                if (done.kind === "stop")
                    return done;
                return { kind: "ref", source: "link", ref: done.ref, rewriteFlag: "--ad-link" };
            }
        }
        return {
            kind: "stop",
            lines: [
                "This Top ad has not been read in this brand yet, so it has no price yet. Nothing was sent and nothing was paid.",
                "Reading their ad goes shot by shot: it writes down every word and takes a picture of each shot, in a few minutes, on your own OpenRouter and ElevenLabs keys.",
                ...(adLibraryUrl && videoUrl
                    ? ["If Meta no longer hands over the video, the saved Top ads copy is read instead. Meta's try costs nothing, so you pay for one read."]
                    : []),
                `To read it first, then quote: ${withMake}`,
            ],
        };
    }
    if (adLibraryUrl) {
        const viaMeta = await adLinkRef(adLibraryUrl, true, withMake, deps, errorLine);
        if (viaMeta.kind === "ref") {
            return { kind: "ref", source: "link", ref: viaMeta.ref, rewriteFlag: "--ad-link" };
        }
        if (!videoUrl || !isFreeMetaDownloadFailure(viaMeta.lines))
            return viaMeta;
        deps.say("Reading it through Meta Ad Library failed with nothing spent. Falling back to the saved Top Ads video...");
    }
    if (!videoUrl) {
        return { kind: "stop", lines: ["This Top ad has no saved video file to fall back to.", "Spent: $0.00."] };
    }
    let downloaded;
    try {
        downloaded = await deps.downloadVideo(videoUrl, `top-ad-${topAdId}`);
    }
    catch (err) {
        return {
            kind: "stop",
            lines: [
                `Could not download the saved Top Ads video: ${err instanceof Error ? err.message : String(err)}`,
                "Spent: $0.00.",
            ],
        };
    }
    const done = await uploadBytesAndRead(downloaded, deps, errorLine);
    if (done.kind === "stop")
        return done;
    return { kind: "ref", source: "upload", ref: done.ref, rewriteFlag: "--upload" };
}
export async function resolvePrepSource(p, hasQuote, withMake, jobPath, deps, errorLine) {
    const flag = ["top-ad", "competitor-ad", "video-file"].find((name) => p.flags.has(name));
    if (!flag)
        return { kind: "none" };
    if ((p.flags.get(flag)?.length ?? 0) > 1) {
        return { kind: "usage", line: `--${flag} may only be given once.` };
    }
    if (hasQuote) {
        return { kind: "usage", line: `--${flag} cannot be used with --quote: run the exact To press it command from the quote.` };
    }
    const sourceDeps = {
        ...adLinkDeps(deps),
        statFile: deps.statFile ?? defaultDeps.statFile,
        readFileBytes: deps.readFileBytes ?? defaultDeps.readFileBytes,
        uploadBytes: deps.uploadBytes ?? defaultDeps.uploadBytes,
        downloadVideo: deps.downloadVideo ?? defaultDownloadVideo,
    };
    const fileInfo = flag === "video-file" ? validateVideoFileFlag(one(p, "video-file"), sourceDeps.statFile) : null;
    if (fileInfo && "usage" in fileInfo)
        return { kind: "usage", line: fileInfo.usage };
    const idInfo = flag === "top-ad" || flag === "competitor-ad" ? validateSourceIdFlag(flag, one(p, flag)) : null;
    if (idInfo && "usage" in idInfo)
        return { kind: "usage", line: idInfo.usage };
    const open = await deps.get(`${jobPath}/products`);
    if (!open.ok)
        return { kind: "api-error", res: open };
    const make = p.bools.has("make-breakdown");
    const resolved = flag === "video-file"
        ? await resolveVideoFileSource(fileInfo, make, withMake, sourceDeps, errorLine)
        : flag === "competitor-ad"
            ? await resolveCompetitorAdSource(idInfo.id, make, withMake, sourceDeps, errorLine)
            : await resolveTopAdSource(idInfo.id, make, withMake, sourceDeps, errorLine);
    if (resolved.kind === "stop")
        return resolved;
    return { kind: "ref", source: resolved.source, ref: resolved.ref, fromFlag: flag, rewriteFlag: resolved.rewriteFlag };
}

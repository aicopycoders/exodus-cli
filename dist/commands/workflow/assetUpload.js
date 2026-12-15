import { isLocalPath, isRemotePath } from "../../lib/read-bytes.js";
import path from "node:path";
import { formatApiError } from "../../lib/format.js";
import { missingRouteLine } from "../../lib/route-support.js";
import { ASSET_UPLOAD_URL_PATH, ASSETS_PATH } from "./deps.js";
const MB = 1024 * 1024;
export const ASSET_UPLOAD_POLICY = {
    image: {
        mimeByExtension: {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
            ".gif": "image/gif",
        },
        maxBytes: 15 * MB,
        accepts: "PNG, JPEG, WebP, GIF",
    },
    video: {
        mimeByExtension: {
            ".mp4": "video/mp4",
            ".m4v": "video/mp4",
            ".mov": "video/quicktime",
            ".webm": "video/webm",
        },
        maxBytes: 200 * MB,
        accepts: "MP4, MOV, WebM",
    },
    audio: {
        mimeByExtension: {
            ".mp3": "audio/mpeg",
            ".m4a": "audio/mp4",
            ".wav": "audio/wav",
            ".ogg": "audio/ogg",
        },
        maxBytes: 50 * MB,
        accepts: "MP3, M4A, WAV, OGG",
    },
    document: {
        mimeByExtension: {
            ".pdf": "application/pdf",
            ".txt": "text/plain",
            ".md": "text/markdown",
            ".doc": "application/msword",
            ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
        maxBytes: 25 * MB,
        accepts: "PDF, TXT, Markdown, DOC, DOCX",
    },
};
const MEDIA_FAMILIES = ["image", "video", "audio", "document"];
export function sizeLabel(bytes) {
    return `${(bytes / MB).toFixed(1)}MB`;
}
function capLabel(bytes) {
    return `${Math.round(bytes / MB)}MB`;
}
function assetMimeFor(filePath, assetType) {
    const ext = path.extname(filePath).toLowerCase();
    if (!ext)
        return null;
    for (const family of assetType ? [assetType] : MEDIA_FAMILIES) {
        const mime = ASSET_UPLOAD_POLICY[family].mimeByExtension[ext];
        if (mime)
            return { mime, family };
    }
    return null;
}
export function acceptedLabel(assetType) {
    if (assetType) {
        const policy = ASSET_UPLOAD_POLICY[assetType];
        return `${assetType} files (${policy.accepts}, up to ${capLabel(policy.maxBytes)})`;
    }
    return MEDIA_FAMILIES.map((family) => `${family} (${ASSET_UPLOAD_POLICY[family].accepts})`).join(", ");
}
export function looksLikePath(value) {
    if (value.includes("/") || value.includes("\\"))
        return true;
    if (value.startsWith("~"))
        return true;
    return /\.[A-Za-z0-9]{1,8}$/.test(value);
}
export function planAssetUpload(field, filePath, size, assetType, deps) {
    const name = path.basename(filePath);
    const picked = assetMimeFor(filePath, assetType);
    if (!picked) {
        throw new Error(`--input ${field}: can't tell what kind of file "${name}" is — ${field} takes ${acceptedLabel(assetType)}`);
    }
    const { maxBytes } = ASSET_UPLOAD_POLICY[picked.family];
    if (size > maxBytes) {
        throw new Error(`--input ${field}: "${name}" is ${sizeLabel(size)} — over the ${capLabel(maxBytes)} limit for ${picked.family} uploads`);
    }
    if (!deps.readFileBytes || !deps.uploadBytes) {
        throw new Error(`--input ${field}: cannot upload files here (no file access)`);
    }
    return { field, filePath, name, size, mime: picked.mime, family: picked.family };
}
export async function pushAssetFile(plan, deps) {
    const { field, name } = plan;
    const mint = await deps.post(ASSET_UPLOAD_URL_PATH, {});
    if (!mint.ok) {
        throw new Error(missingRouteLine(mint, "workflow file inputs") ?? formatApiError(mint));
    }
    const minted = mint.data;
    if (!minted.uploadUrl) {
        throw new Error(`--input ${field}: the server did not return an upload URL for "${name}"`);
    }
    if (!minted.receiptId) {
        throw new Error(`--input ${field}: the server did not return an upload receipt for "${name}"`);
    }
    let bytes;
    try {
        bytes = deps.readFileBytes(plan.filePath);
    }
    catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`--input ${field}: could not read file "${plan.filePath}": ${msg}`);
    }
    const put = await deps.uploadBytes(minted.uploadUrl, plan.mime, bytes);
    if (!put.ok || !put.storageId) {
        const detail = put.body ? `: ${put.body.slice(0, 200)}` : "";
        throw new Error(`--input ${field}: upload of "${name}" failed (HTTP ${put.status})${detail}`);
    }
    const registered = await deps.post(ASSETS_PATH, {
        storageId: put.storageId,
        receiptId: minted.receiptId,
        filename: name,
    });
    if (!registered.ok) {
        throw new Error(missingRouteLine(registered, "workflow file inputs") ?? formatApiError(registered));
    }
    const data = registered.data;
    if (!data.assetId) {
        throw new Error(`--input ${field}: the server did not return an asset id for "${name}"`);
    }
    return { assetId: data.assetId, mediaType: data.mediaType ?? plan.family };
}
export function looksLikeFileArgument(value, deps) {
    if (value.startsWith("@@"))
        return false;
    if (value.startsWith("@"))
        return true;
    if (/^https?:\/\//i.test(value))
        return false;
    if (!isLocalPath(value))
        return isRemotePath(value);
    if ((deps.statFile?.(value) ?? null) !== null)
        return true;
    if (/\s/.test(value))
        return false;
    return looksLikePath(value);
}

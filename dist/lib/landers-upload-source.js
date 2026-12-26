import JSZip from "jszip";
import { inspectUploadZip, LanderUploadError, selectUploadPage, UPLOAD_LIMITS, UPLOAD_PATH_DIAGNOSTIC, UPLOAD_WORDS, uploadPageChoices, uploadPath, } from "./landers-upload-archive.js";
const archiveMaxBytes = UPLOAD_LIMITS.archiveBytes;
const tooBig = (what) => new LanderUploadError(`${what} is over ${archiveMaxBytes / 1024 / 1024} MB, the most Landers takes in one upload. Make it smaller and try again.`);
export async function prepareUploadSource(files, folder, limit) {
    if (folder)
        return prepareUploadFolder(files.map(file => ({ path: file.webkitRelativePath, file })), limit);
    const first = files[0];
    if (!first || files.length !== 1)
        throw new LanderUploadError("Choose one HTML file, ZIP, or folder.");
    if (/\.html?$/i.test(first.name)) {
        const pages = uploadPageChoices([{ path: uploadPath(first.name), size: first.size }]);
        selectUploadPage(pages, undefined, limit);
        return { format: "html", file: first, pages, name: first.name.replace(/\.html?$/i, ""),
            filename: first.name, size: first.size, fileCount: 1 };
    }
    if (!/\.zip$/i.test(first.name))
        throw new LanderUploadError("Choose an HTML file or ZIP archive.");
    if (first.size > archiveMaxBytes)
        throw tooBig("The ZIP");
    const bytes = await first.arrayBuffer();
    const entries = inspectUploadZip(new Uint8Array(bytes)).filter(entry => !entry.directory);
    const pages = uploadPageChoices(entries);
    if (pages.length === 1)
        selectUploadPage(pages, undefined, limit);
    return { format: "zip", bytes, entries, pages, name: first.name.replace(/\.zip$/i, ""),
        filename: first.name, size: first.size, fileCount: entries.length };
}
export function uploadFolderLimits() {
    const utf8 = new TextEncoder();
    let files = 0, packaged = 22, cssBytes = 0;
    return (path, size) => {
        if (++files > UPLOAD_LIMITS.assets + 1)
            throw new LanderUploadError(UPLOAD_WORDS.assetCount);
        const length = utf8.encode(path).length;
        packaged += size + 76 + 2 * (length + (length === path.length ? 0 : 9 + length));
        if (packaged > archiveMaxBytes)
            throw tooBig("The folder");
        if (/\.css$/i.test(path) && (cssBytes += size) > UPLOAD_LIMITS.previewCssBytes)
            throw new LanderUploadError(UPLOAD_WORDS.cssSize);
    };
}
export function prepareUploadFolder(files, limit) {
    if (!files.length)
        throw new LanderUploadError("Choose a folder that contains an HTML page.");
    if (files.length > UPLOAD_LIMITS.assets + 1)
        throw new LanderUploadError(UPLOAD_WORDS.assetCount);
    const firstPath = files[0].path;
    const slash = firstPath.indexOf("/");
    if (slash < 1)
        throw new LanderUploadError("Choose a folder, not single files.");
    const root = firstPath.slice(0, slash);
    uploadPath(root);
    const names = new Set();
    const countFile = uploadFolderLimits();
    let size = 0;
    const entries = files.map(({ path: relativePath, file }) => {
        if (!relativePath.startsWith(`${root}/`))
            throw new LanderUploadError("Every file must be inside the chosen folder.");
        const path = uploadPath(relativePath.slice(slash + 1));
        const key = path.toLowerCase();
        if (names.has(key))
            throw new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.duplicate}${path}`);
        names.add(key);
        countFile(path, file.size);
        size += file.size;
        return { path, file };
    });
    const pages = uploadPageChoices(entries.map(({ path, file }) => ({ path, size: file.size })));
    if (pages.length === 1)
        selectUploadPage(pages, undefined, limit);
    return { format: "folder", entries, pages, name: root, filename: root, size, fileCount: entries.length };
}
export async function uploadPacket(source) {
    if (source.format === "html")
        return source.file.arrayBuffer();
    if (source.format === "zip")
        return source.bytes;
    const zip = new JSZip();
    const date = new Date("1980-01-01T00:00:00Z");
    for (const { path, file } of [...source.entries].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)) {
        zip.file(path, file.arrayBuffer(), { createFolders: false, date });
    }
    const bytes = await zip.generateAsync({ type: "arraybuffer", compression: "STORE" });
    inspectUploadZip(new Uint8Array(bytes));
    return bytes;
}

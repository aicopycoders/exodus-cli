import { createHash } from 'node:crypto';
import { lstat, opendir } from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { parseFragment } from 'parse5';
import { apiPostDashboard, getApiUrl } from './client.js';
import { context, follow } from './landers-api.js';
import { localFileName, readLocalBytes } from './landers-local-file.js';
import { savedVersion } from './landers-download.js';
import { LanderUploadError, selectUploadPage, UPLOAD_LIMITS, UPLOAD_WORDS, uploadFailureWords, uploadFileType, uploadPath } from './landers-upload-archive.js';
import { prepareUploadFolder, prepareUploadSource, uploadPacket } from './landers-upload-source.js';
async function readLocalFile(filename, limit) {
    return new File([new Uint8Array(await readLocalBytes(filename, limit, { allowEmpty: true, tooBig: 'The selected file or folder exceeds the Landers upload limit.' }))], path.basename(filename));
}
async function localSource(selected) {
    const root = path.resolve(localFileName(selected)), stat = await lstat(root);
    if (stat.isSymbolicLink())
        throw new Error('Choose the actual page or folder, not a symbolic link.');
    if (!stat.isDirectory()) {
        const html = /\.html?$/i.test(root);
        if (!html && !/\.zip$/i.test(root))
            throw new Error('Choose an HTML file, ZIP archive or folder.');
        return prepareUploadSource([await readLocalFile(root, html ? UPLOAD_LIMITS.htmlBytes : UPLOAD_LIMITS.archiveBytes)], false);
    }
    const files = [];
    let remaining = UPLOAD_LIMITS.archiveBytes;
    async function walk(relative) {
        const dir = await opendir(path.join(root, relative));
        for await (const item of dir) {
            const member = relative ? relative + '/' + item.name : item.name;
            uploadPath(member);
            if (item.isDirectory())
                await walk(member);
            else {
                if (!item.isFile())
                    throw new Error('Folders must contain regular files, not links or special files.');
                if (files.length >= UPLOAD_LIMITS.assets + 1)
                    throw new Error(UPLOAD_WORDS.assetCount);
                const file = await readLocalFile(path.join(root, member), remaining);
                remaining -= file.size;
                files.push({ path: path.basename(root) + '/' + member, file });
            }
        }
    }
    await walk('');
    return prepareUploadFolder(files);
}
function pageName(bytes, fallback) {
    let markup;
    try {
        markup = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    catch {
        throw new Error(UPLOAD_WORDS.htmlEncoding);
    }
    if (!markup.trim())
        throw new Error(UPLOAD_WORDS.emptyHtml);
    const nodes = parseFragment(markup).childNodes.reverse();
    let title;
    while (nodes.length) {
        const node = nodes.pop();
        if (!('childNodes' in node))
            continue;
        if (node.tagName === 'title' && node.namespaceURI === 'http://www.w3.org/1999/xhtml') {
            title = node.childNodes.map(child => 'value' in child ? child.value : '').join('').replace(/[\s\p{Cc}]+/gu, ' ').trim();
            break;
        }
        for (let i = node.childNodes.length - 1; i >= 0; i--)
            nodes.push(node.childNodes[i]);
    }
    return (title || fallback).slice(0, 120) || 'Uploaded page';
}
async function packetFor(selected, requested) {
    const source = await localSource(selected);
    const main = requested || source.pages.length === 1 ? [] : source.pages.filter(page => /^index\.html?$/i.test(page.path) && page.size > 0 && page.size <= UPLOAD_LIMITS.htmlBytes);
    if (!requested && source.pages.length > 1 && main.length !== 1)
        throw new Error('Choose which HTML page to open with --entry EXACT/PAGE.html.');
    const entryPath = selectUploadPage(source.pages, requested ?? main[0]?.path);
    const bytes = await uploadPacket(source);
    let page;
    if (source.format === 'html')
        page = new Uint8Array(bytes);
    else if (source.format === 'folder')
        page = new Uint8Array(await source.entries.find(e => e.path === entryPath).file.arrayBuffer());
    else {
        const entry = source.entries.find(e => e.path === entryPath);
        const compressed = new Uint8Array(bytes, entry.start, entry.compressed);
        try {
            page = entry.method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: entry.size });
        }
        catch {
            throw new Error(UPLOAD_WORDS.malformed);
        }
        if (page.length !== entry.size)
            throw new Error(UPLOAD_WORDS.malformed);
    }
    return { bytes, intent: { name: pageName(page, source.name), format: source.format, entryPath, size: bytes.byteLength,
            sha256: createHash('sha256').update(new Uint8Array(bytes)).digest('hex') } };
}
export async function uploadPage(selected, entry, brand) {
    const { workspaceId } = await context();
    if (brand !== undefined && brand !== workspaceId)
        throw new Error('This request belongs to another brand.');
    const { bytes, intent } = await packetFor(selected, entry).catch(error => {
        if (error instanceof LanderUploadError)
            throw new Error(uploadFailureWords(error.message) ?? 'Choose a supported file or folder.');
        throw error;
    });
    const request = { ...intent, workspaceId };
    const submit = async () => {
        const res = await apiPostDashboard('/api/v2/landers/upload', request);
        if (!res.ok || 'error' in res.data) {
            throw new Error('error' in res.data && !('httpStatus' in res.data) ? res.data.error : `Upload request refused (HTTP ${res.status}).`);
        }
        return res.data;
    };
    let next = await submit();
    if ('uploadUrl' in next) {
        let url;
        try {
            url = new URL(next.uploadUrl);
        }
        catch {
            throw new Error('Invalid Landers upload destination.');
        }
        if (url.origin !== new URL(getApiUrl()).origin || url.pathname !== '/landers/upload' || url.username || url.password ||
            !url.searchParams.get('fileId') || !url.searchParams.get('token') || (url.protocol !== 'https:' &&
            !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))))
            throw new Error('Invalid Landers upload destination.');
        const res = await fetch(url, { method: 'POST', body: bytes, redirect: 'error', credentials: 'omit',
            headers: { 'Content-Type': uploadFileType(intent.format).contentType } }).catch(() => { throw new Error('Upload interrupted. Retry the same import.'); });
        if (!res.ok)
            throw new Error(`File transfer refused (HTTP ${res.status}). Retry the same import.`);
        const receipt = await res.json().catch(() => null);
        if (receipt?.ok !== true || receipt.file?.sha256 !== intent.sha256)
            throw new Error('File verification failed. Retry the same import.');
        next = await submit();
    }
    if (!('jobId' in next))
        throw new Error('File transfer was not confirmed. Retry the same import.');
    const job = await follow(next.jobId);
    if (!job.pageId || !job.versionId)
        throw new Error('The upload did not return a saved page and version.');
    await savedVersion(job.pageId, job.versionId);
    return { jobId: job.jobId, status: job.status, pageId: job.pageId, versionId: job.versionId };
}

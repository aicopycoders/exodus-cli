import { requireLocalPath } from './read-bytes.js';
import { parseCliModelOverrides } from './landers-model-flags.js';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { readLocalJson } from './landers-local-file.js';
import { readPrivateReceipt } from './landers-private-receipt.js';
import { apiPostDashboard } from './client.js';
import { formatBrandFlagHint } from './command-brand.js';
const quoted = ['view', 'request-key', 'out', 'json'];
export const wordsProgressSwitches = { 'words-write': quoted, 'words-edit': [...quoted, 'change'], 'words-approve': ['view', 'request-key', 'yes', 'json'],
    'words-place': [...quoted, 'image-model'], 'words-confirm': ['quote', 'yes', 'max-spend', 'json'] };
export const wordsProgressHelp = `  exodus landers words-write --view MANUSCRIPT --request-key UUID --out QUOTE [--json]
  exodus landers words-edit --view MANUSCRIPT --change CHANGE.json --request-key UUID --out QUOTE [--json]
  exodus landers words-approve --view MANUSCRIPT --request-key UUID --yes [--json]
  exodus landers words-place --view APPROVED_MANUSCRIPT --request-key UUID --out QUOTE [--image-model auto|flare|nano-banana-pro|seedream] [--json]
  exodus landers words-confirm --quote QUOTE --yes --max-spend USD [--json]
Save words-open --json to a file and review its document before approving. Approval never starts placement.
Writing, changing and placement quote the Dashboard job ceiling; confirm only the original saved quote to start or recover its job.`;
function value(flags, key) {
    const v = flags[key];
    if (typeof v !== 'string' || !v.trim())
        throw Error(`Provide --${key}.`);
    return v;
}
const hash = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
async function post(path, body) {
    const res = await apiPostDashboard('/api/v2/landers/words/' + path, body);
    if (!res.ok || res.data?.error)
        throw Error(res.data?.error || `Words request failed (HTTP ${res.status}).`);
    return res.data;
}
const jsonFile = (path) => readLocalJson(path, 1024 * 1024);
export async function wordsProgressCommand(command, flags, limit, extraPositional) {
    if (extraPositional !== undefined)
        throw Error('Use the saved --view or --quote, not a session ID.');
    if (command === 'words-confirm') {
        const q = await readPrivateReceipt(value(flags, 'quote'), 64n * 1024n, 'Use the original private Words quote saved by this CLI.');
        if (!q || !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros <= 0 || q.currency !== 'USD' || !q.quoteToken)
            throw Error('Use the saved Words quote.');
        if (flags.yes !== true || limit === undefined)
            throw Error('Nothing started. Supply --yes and --max-spend USD.');
        if (limit < q.maxCostMicros)
            throw Error('Quote exceeds --max-spend. Nothing started.');
        const result = await post('confirm', q);
        if (result.sessionId !== q.sessionId || result.workspaceId !== q.workspaceId || result.requestKey !== q.requestKey)
            throw Error('The returned job is for another Words request.');
        return flags.json ? JSON.stringify(result) : [`Job ${result.jobId}: ${result.status}`, ...(result.delivery === 'unconfirmed' ? ['Delivery unconfirmed. Repeat this command with the original saved quote.'] : []),
            ...(result.page ? [`Saved page ${result.page.pageId} · version ${result.page.versionId}`] : [`Check: exodus landers status ${result.jobId}${formatBrandFlagHint()}`, `Read: exodus landers words-open ${result.sessionId} --brand ${result.workspaceId}`])].join('\n');
    }
    const view = await jsonFile(value(flags, 'view')), requestKey = value(flags, 'request-key');
    if (!view || !view.workspaceId || !view.sessionId || !Number.isSafeInteger(view.revision) || view.revision < 1 || !hash(view.fileHash) ||
        !hash(view.manifestHash) || view.contentHash !== null && !hash(view.contentHash) || !view.document || view.finalized)
        throw Error('Use the current manuscript saved by words-open --json.');
    const { workspaceId, sessionId, revision, manifestHash, contentHash, fileHash } = view;
    const documentHash = createHash('sha256').update(JSON.stringify(view.document)).digest('hex');
    const pin = { workspaceId, sessionId, revision, manifestHash, contentHash, fileHash, documentHash, requestKey };
    if (command === 'words-approve') {
        if (flags.yes !== true)
            throw Error('Read the manuscript and use --yes to approve exactly these words.');
        const saved = await post('approve', pin);
        if (saved.sessionId !== sessionId || saved.revision !== revision || saved.contentHash !== contentHash)
            throw Error('The approval is for another manuscript.');
        return flags.json ? JSON.stringify(saved) : `Approved revision ${revision}. No placement started. Reopen the approved manuscript to quote placement.`;
    }
    const out = requireLocalPath(value(flags, 'out'));
    const step = command === 'words-write' ? 'write' : command === 'words-place' ? 'place' : 'edit';
    const { imageModel } = parseCliModelOverrides(flags);
    const q = await post(step, { ...pin, imageModel, ...(step === 'edit' && { change: await jsonFile(value(flags, 'change')) }) });
    if (!q || q.requestKey !== requestKey || q.workspaceId !== workspaceId || q.sessionId !== sessionId || q.step !== step || q.revision !== revision ||
        imageModel && q.imageModel !== imageModel ||
        q.manifestHash !== manifestHash || q.contentHash !== contentHash || q.documentHash !== documentHash || q.fileHash !== fileHash || !q.quoteToken ||
        !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros <= 0 || q.currency !== 'USD')
        throw Error('Unexpected Words quote. Nothing started.');
    await writeFile(out, JSON.stringify(q) + '\n', { flag: 'wx', mode: 0o600 });
    return flags.json ? JSON.stringify({ ...pin, step, quoteFile: out, maxCostMicros: q.maxCostMicros, currency: q.currency, standInOnly: q.standInOnly }) :
        `${step} · revision ${revision}: up to $${q.maxCostMicros / 1_000_000} USD.${q.standInOnly ? ' Offline stand-in only.' : ''} Nothing started. Quote saved to ${out}.`;
}

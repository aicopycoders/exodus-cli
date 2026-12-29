import { createHash, randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { apiPost, getDashboardUrl } from './client.js';
import { formatBrandFlagHint, isLandersBrandPinActive, resetCommandBrandState, setLandersBrandPinActive, } from './command-brand.js';
import { ensurePinnedLandersBrand } from './landers-brand-pin.js';
import * as api from './landers-api.js';
import { createLocalFile, readLocalBytes, readLocalJson } from './landers-local-file.js';
import { CLI_IMAGE_MODEL_HELP, parseCliImageModel } from './landers-model-flags.js';
import { expectedImageFormatForPath, probeImageBytes } from './landers-image-probe.js';
import { usd } from './landers-money.js';
import { buildSlotIdempotencyKey, buildSlotRequestBody, cliPicturePriceMicros, computePicturePlanHash, directPictureAspect, defaultDownloadImage, defaultPollRun, extractApiErrorMessage, LANDER_PICTURE_ASPECTS, LANDER_PICTURE_KIE_SLUGS, LANDER_PICTURE_KINDS, pictureOrderModel, loadExistingLedger, parsePictureSlotsSpec, persistLedger, resolveSafeOutFile, } from './landers-picture-quote-io.js';
import { checkFolders, requireLocalPath } from './read-bytes.js';
export { buildSlotIdempotencyKey, buildSlotRequestBody, computePicturePlanHash, extractApiErrorMessage, LANDER_PICTURE_ASPECTS, LANDER_PICTURE_KIE_SLUGS, LANDER_PICTURE_KINDS, parsePictureSlotsSpec, resolveSafeOutFile, };
export const pictureQuoteSwitches = {
    'picture-quote': ['spec', 'out', 'brand', 'image-model', 'yes', 'max-spend', 'request-key', 'replacement-token', 'timeout', 'json'],
};
export const pictureQuoteHelp = `  exodus landers picture-quote --spec IMAGES.json [--out DIR] [--brand ID] [--image-model ${CLI_IMAGE_MODEL_HELP}] [--yes --max-spend USD --request-key KEY] [--timeout SECONDS] [--json]
      See the maximum price for all the images before you order.
      Generates nothing until --yes and a sufficient --max-spend are passed (zero ad-template chrome).
      After a failed render, quote again with the same key. Confirm the new total with --replacement-token CODE.
      Downloads each finished image to its outFile and saves picture-quote-progress.json after every image.`;
export const LANDER_PICTURE_ROUTE_OVERHEAD_MICROS = 0;
const DEFAULT_POLL_TIMEOUT_MS = 300_000;
export function quoteLanderPictureSlots(slots, imageModel = 'flare') {
    const priced = slots.map(s => ({ id: s.id, kind: s.kind, aspect: directPictureAspect(s.aspect, imageModel),
        maxCostMicros: cliPicturePriceMicros(imageModel, s.refs?.length ?? 0),
        ...(s.outFile ? { outFile: s.outFile } : {}) }));
    const perSlot = Math.max(0, ...priced.map(s => s.maxCostMicros));
    const total = priced.reduce((sum, slot) => sum + slot.maxCostMicros, 0);
    return {
        imageModel, slotCount: slots.length, perSlotMaxCostMicros: perSlot,
        renderCapMicros: perSlot, routeOverheadMicros: LANDER_PICTURE_ROUTE_OVERHEAD_MICROS,
        maxCostMicros: total, maxCostUsd: usd(total), currency: 'USD',
        slots: priced,
    };
}
export async function runPictureQuote(options) {
    const parsedJson = await readLocalJson(options.specPath, 1024 * 1024).catch((error) => {
        throw new api.LandersCliError(error.message, { code: 'INVALID_PICTURE_SPEC' });
    });
    const safePath = path.resolve(options.specPath);
    const outRoot = options.outDir ? path.resolve(requireLocalPath(options.outDir)) : path.dirname(safePath);
    const slots = parsePictureSlotsSpec(parsedJson);
    const outputs = new Map();
    const progressPath = path.join(outRoot, 'picture-quote-progress.json');
    for (const slot of slots) {
        if (!slot.outFile)
            continue;
        const dest = resolveSafeOutFile(outRoot, slot.outFile);
        if (dest === progressPath || outputs.has(dest))
            throw new Error(`Choose a different outFile for "${slot.id}".`);
        outputs.set(dest, slot.id);
    }
    const imageModel = parseCliImageModel(options.imageModel) ?? 'flare';
    const quote = quoteLanderPictureSlots(slots, imageModel);
    const requestKey = options.requestKey?.trim() ?? randomUUID();
    if (!/^[\w-]{8,100}$/.test(requestKey)) {
        throw new api.LandersCliError('--request-key must be 8–100 letters, digits, underscores or hyphens.', { code: 'INVALID_REQUEST_KEY' });
    }
    const planHash = computePicturePlanHash(slots, imageModel);
    try {
        checkFolders(outRoot);
        for (const dest of outputs.keys())
            checkFolders(path.dirname(dest));
    }
    catch {
        throw new Error('Choose a local image folder without symbolic links.');
    }
    const existing = await loadExistingLedger(progressPath, requestKey);
    if (existing && (existing.planHash !== planHash || existing.imageModel !== imageModel)) {
        throw new api.LandersCliError(`--request-key "${requestKey}" was already used with a different image plan (changed images, prompts, aspects, or model). Quote again and pass a fresh --request-key.`, { code: 'REQUEST_KEY_PLAN_MISMATCH', requestKey });
    }
    const failedCap = existing?.failedCapMicros ?? 0;
    const failed = existing && Object.values(existing.slots).filter(s => s.status === 'failed' && s.runId);
    if (failedCap)
        quote.failedCapMicros = failedCap;
    if (failed?.length)
        quote.replacementToken = existing?.replacementToken ?? createHash('sha256').update(JSON.stringify([
            requestKey, planHash, existing?.workspaceId, failedCap, failed.map(s => [s.slotId, s.runId]),
        ])).digest('hex');
    quote.maxCostMicros += failedCap;
    quote.maxCostUsd = usd(quote.maxCostMicros);
    const maxUsdPlain = quote.maxCostUsd.slice(1);
    const brandHint = formatBrandFlagHint(options.brand);
    const confirmHint = `exodus landers picture-quote --spec ${options.specPath}${options.outDir ? ` --out ${options.outDir}` : ''}${brandHint} --image-model ${imageModel} --yes --max-spend ${maxUsdPlain} --request-key ${options.requestKey ? requestKey : '<KEY>'}`
        + (quote.replacementToken ? ` --replacement-token ${quote.replacementToken}` : '');
    if (options.yes !== true || options.maxSpendMicros === undefined) {
        return { started: false, quotedOnly: true, quote, confirmHint };
    }
    if (options.replacementToken && !failedCap)
        throw Error('Open the original failed order with its request key and output folder. Nothing started.');
    if (quote.replacementToken && (options.replacementToken !== quote.replacementToken || options.maxSpendMicros !== quote.maxCostMicros)) {
        throw new api.LandersCliError(`Replacing failed images is a new purchase. To approve the new total including earlier attempts, use ${confirmHint}. Nothing started.`, { code: 'PICTURE_RETRY_APPROVAL_REQUIRED', requestKey });
    }
    if (options.maxSpendMicros < quote.maxCostMicros) {
        throw new api.LandersCliError(`--max-spend ${usd(options.maxSpendMicros)} is below the quoted ceiling ${quote.maxCostUsd} USD for ${quote.slotCount} ${imageModel} image(s). Nothing started.`, { code: 'MAX_SPEND_TOO_LOW' });
    }
    const ownsBrandPin = !isLandersBrandPinActive();
    if (ownsBrandPin && !options.resolveWorkspaceId) {
        setLandersBrandPinActive(true);
    }
    try {
        const activeWorkspaceId = options.resolveWorkspaceId
            ? await options.resolveWorkspaceId()
            : (await ensurePinnedLandersBrand(options.brand)).workspaceId;
        if (existing?.workspaceId && existing.workspaceId !== activeWorkspaceId) {
            throw new api.LandersCliError(`--request-key "${requestKey}" in ${progressPath} belongs to brand "${existing.workspaceId}", not active brand "${activeWorkspaceId}". Refusing to reuse another brand's image progress — use a separate output folder and a fresh --request-key.`, { code: 'REQUEST_KEY_BRAND_MISMATCH', requestKey });
        }
        const ledger = existing
            ? { ...existing, workspaceId: existing.workspaceId ?? activeWorkspaceId, maxSpendMicros: options.maxSpendMicros }
            : {
                schemaVersion: 1, workspaceId: activeWorkspaceId, requestKey, planHash, imageModel, maxSpendMicros: options.maxSpendMicros,
                specPath: safePath, outRoot, updatedAt: new Date().toISOString(), slots: {},
            };
        if (quote.replacementToken)
            ledger.replacementToken = quote.replacementToken;
        const pollTimeoutMs = options.timeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;
        const dispatch = options.dispatchSlot ?? (async (payload, slot) => {
            const res = await apiPost('/api/creative-suite/run', payload, { ccCommand: 'exodus landers picture-quote' });
            if (!res.ok || !res.data?.runId) {
                throw new api.LandersCliError(extractApiErrorMessage(res.data, `Could not make image "${slot.id}" (HTTP ${res.status}).`), { code: 'PICTURE_DISPATCH_FAILED', requestKey });
            }
            return { runId: res.data.runId, dashboardUrl: `${getDashboardUrl()}/creative-suite/runs/${encodeURIComponent(res.data.runId)}` };
        });
        const pollRun = options.pollRun ?? defaultPollRun;
        const downloadImage = options.downloadImage ?? defaultDownloadImage;
        const saved = new Set();
        for (const [dest, id] of outputs) {
            const held = lstatSync(dest, { throwIfNoEntry: false });
            if (!held)
                continue;
            const previous = ledger.slots[id];
            if (previous?.status !== 'completed' || previous.savedPath !== dest || !held.isFile() || previous.bytes !== held.size ||
                previous.sha256 !== createHash('sha256').update(await readLocalBytes(dest, 25 * 1024 * 1024)).digest('hex')) {
                throw new Error(`${path.basename(dest)} already exists. Choose a new outFile; nothing was replaced.`);
            }
            saved.add(id);
        }
        let committedCapMicros = Object.values(ledger.slots)
            .filter(s => s.status === 'completed' || s.status === 'dispatched')
            .reduce((sum, s) => sum + s.capMicros, failedCap);
        const runs = [];
        const failedSlots = [];
        for (const [index, slot] of slots.entries()) {
            const { maxCostMicros: slotCap, aspect } = quote.slots[index];
            const model = pictureOrderModel(imageModel, slot.refs?.length ?? 0);
            const destPath = slot.outFile ? resolveSafeOutFile(outRoot, slot.outFile) : undefined;
            const prev = ledger.slots[slot.id];
            const replace = prev?.status === 'failed' && prev.runId;
            const idempotencyKey = replace
                ? buildSlotIdempotencyKey(requestKey, `${slot.id}:${prev.runId}`)
                : prev?.idempotencyKey ?? buildSlotIdempotencyKey(requestKey, slot.id);
            if (prev?.status === 'completed' && prev.runId && (!destPath || saved.has(slot.id))) {
                runs.push({
                    slotId: slot.id, idempotencyKey: prev.idempotencyKey, runId: prev.runId,
                    dashboardUrl: prev.dashboardUrl ?? `${getDashboardUrl()}/creative-suite/runs/${encodeURIComponent(prev.runId)}`,
                    aspect, model: prev.model || model, imageModel,
                    ...(prev.imageUrl ? { imageUrl: prev.imageUrl } : {}), ...(slot.outFile ? { outFile: slot.outFile } : {}),
                    ...(destPath ? { savedPath: destPath } : prev.savedPath ? { savedPath: prev.savedPath } : {}),
                    ...(prev.bytes !== undefined ? { bytes: prev.bytes } : {}), ...(prev.sha256 ? { sha256: prev.sha256 } : {}),
                    reused: true,
                });
                continue;
            }
            let slotRunId = replace ? undefined : prev?.runId;
            let slotDashboardUrl = replace ? undefined : prev?.dashboardUrl;
            let slotImageUrl = replace ? undefined : prev?.imageUrl;
            let terminalFailure = false;
            try {
                let runId = slotRunId;
                let dashboardUrl = slotDashboardUrl;
                let imageUrl = slotImageUrl;
                if (!runId) {
                    const remainingCapMicros = options.maxSpendMicros - committedCapMicros;
                    if (remainingCapMicros < slotCap) {
                        throw new api.LandersCliError(`Remaining --max-spend budget (${usd(Math.max(0, remainingCapMicros))}) is below image "${slot.id}" cap (${usd(slotCap)}). Stopping before ordering.`, { code: 'MAX_SPEND_EXCEEDED', requestKey });
                    }
                    const payload = buildSlotRequestBody(slot, {
                        workspaceId: activeWorkspaceId, imageModel, requestKey,
                        perSlotCapMicros: slotCap, remainingCapMicros,
                    });
                    payload.idempotencyKey = idempotencyKey;
                    const started = await dispatch(payload, slot);
                    runId = started.runId;
                    slotRunId = runId;
                    dashboardUrl = started.dashboardUrl ?? `${getDashboardUrl()}/creative-suite/runs/${encodeURIComponent(runId)}`;
                    slotDashboardUrl = dashboardUrl;
                    imageUrl = 'imageUrl' in started ? started.imageUrl : undefined;
                    slotImageUrl = imageUrl;
                    committedCapMicros += slotCap;
                    ledger.slots[slot.id] = {
                        slotId: slot.id, idempotencyKey, status: 'dispatched', runId, dashboardUrl, aspect, model,
                        ...(imageUrl ? { imageUrl } : {}), ...(slot.outFile ? { outFile: slot.outFile } : {}),
                        capMicros: slotCap, updatedAt: new Date().toISOString(),
                    };
                    await persistLedger(progressPath, ledger);
                }
                if (!imageUrl && (destPath || options.pollRun)) {
                    const polled = await pollRun(runId, pollTimeoutMs);
                    if (polled.status === 'failed' || polled.status === 'error' || polled.status === 'cancelled' || polled.status === 'canceled') {
                        terminalFailure = polled.isTerminal !== false;
                        if (terminalFailure) {
                            ledger.failedCapMicros = (ledger.failedCapMicros ?? 0) + slotCap;
                            delete ledger.replacementToken;
                        }
                        throw new api.LandersCliError(polled.errorMessage || `Could not make image "${slot.id}".`, { code: 'PICTURE_RUN_FAILED', requestKey });
                    }
                    imageUrl = polled.images?.[0]?.url;
                    slotImageUrl = imageUrl;
                }
                let savedPath, bytes, sha256;
                if (destPath) {
                    if (!imageUrl)
                        throw new api.LandersCliError(`Image run ${runId} for image "${slot.id}" completed without an image link to download.`, { code: 'PICTURE_MISSING_URL', requestKey });
                    const imgBytes = await downloadImage(imageUrl);
                    const expectedFmt = expectedImageFormatForPath(destPath);
                    const actualInfo = probeImageBytes(imgBytes);
                    if (expectedFmt && actualInfo && actualInfo.format !== expectedFmt) {
                        const actualExt = actualInfo.format === 'jpeg' ? 'jpg' : actualInfo.format;
                        throw new api.LandersCliError(`Image "${slot.id}" arrived as ${actualInfo.format.toUpperCase()} but outFile "${slot.outFile}" expects ${expectedFmt.toUpperCase()}. Change ONLY outFile to .${actualExt} and re-run with the SAME --request-key (nothing will be ordered twice), then convert to WebP (<= 1536px) before upload.`, { code: 'PICTURE_FORMAT_MISMATCH', requestKey });
                    }
                    await mkdir(path.dirname(destPath), { recursive: true });
                    await createLocalFile(destPath, imgBytes);
                    savedPath = destPath;
                    bytes = imgBytes.byteLength;
                    sha256 = createHash('sha256').update(imgBytes).digest('hex');
                }
                ledger.slots[slot.id] = {
                    slotId: slot.id, idempotencyKey, status: 'completed', runId, dashboardUrl, aspect, model,
                    ...(imageUrl ? { imageUrl } : {}), ...(slot.outFile ? { outFile: slot.outFile } : {}),
                    ...(savedPath ? { savedPath } : {}), ...(bytes !== undefined ? { bytes } : {}), ...(sha256 ? { sha256 } : {}),
                    capMicros: slotCap, updatedAt: new Date().toISOString(),
                };
                await persistLedger(progressPath, ledger);
                runs.push({
                    slotId: slot.id, idempotencyKey, runId,
                    dashboardUrl: dashboardUrl ?? `${getDashboardUrl()}/creative-suite/runs/${encodeURIComponent(runId)}`,
                    aspect, model, imageModel,
                    ...(imageUrl ? { imageUrl } : {}), ...(slot.outFile ? { outFile: slot.outFile } : {}),
                    ...(savedPath ? { savedPath } : {}), ...(bytes !== undefined ? { bytes } : {}), ...(sha256 ? { sha256 } : {}),
                });
            }
            catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                ledger.slots[slot.id] = replace && !slotRunId ? prev : {
                    slotId: slot.id, idempotencyKey, status: terminalFailure || !slotRunId ? 'failed' : 'dispatched',
                    runId: slotRunId, dashboardUrl: slotDashboardUrl, imageUrl: slotImageUrl,
                    aspect, model, ...(slot.outFile ? { outFile: slot.outFile } : {}),
                    capMicros: slotRunId ? slotCap : 0, updatedAt: new Date().toISOString(), error: msg,
                };
                await persistLedger(progressPath, ledger);
                failedSlots.push({ slotId: slot.id, idempotencyKey, error: msg });
            }
        }
        if (failedSlots.length > 0) {
            const completedSummary = Object.values(ledger.slots)
                .filter(s => s.status === 'completed')
                .map(s => `${s.slotId}${s.savedPath ? ` -> ${s.savedPath}` : ''}`);
            const failedSummary = failedSlots.map(f => `${f.slotId}: ${f.error}`);
            const replacement = (ledger.failedCapMicros ?? 0) - failedCap;
            const parts = [
                `${failedSlots.length} of ${slots.length} image(s) failed: ${failedSummary.join('; ')}`,
                completedSummary.length > 0
                    ? `Completed (${completedSummary.length}): ${completedSummary.join(', ')}`
                    : 'Completed (0): none',
                `Progress saved at: ${progressPath}. Re-run with the same --request-key "${requestKey}"${brandHint} to resume without re-buying completed images.`,
                ...(replacement ? [`Replacing failed images costs up to ${usd(replacement)} extra. Quote again with the same key before approving --max-spend ${usd(quote.maxCostMicros + replacement).slice(1)} and its new --replacement-token.`] : []),
            ];
            throw new api.LandersCliError(parts.join('\n'), { code: 'PICTURE_PARTIAL_FAILURE', requestKey });
        }
        return { started: true, quotedOnly: false, quote, requestKey, progressPath, runs };
    }
    finally {
        if (ownsBrandPin && !options.resolveWorkspaceId) {
            resetCommandBrandState();
        }
    }
}

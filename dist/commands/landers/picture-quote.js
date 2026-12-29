import * as api from '../../lib/landers-api.js';
import { micros } from '../../lib/landers-money.js';
import { pictureQuoteHelp, runPictureQuote } from '../../lib/landers-picture-quote.js';
import { option } from './build-actions.js';
export async function runPictureQuoteCommand(flags) {
    const specPath = option(flags, 'spec');
    if (!specPath) {
        throw new api.LandersCliError(`Usage:\n${pictureQuoteHelp}`, { code: 'INVALID_USAGE' });
    }
    const capRaw = option(flags, 'max-spend');
    const maxSpendMicros = capRaw !== undefined ? micros(capRaw) : undefined;
    const timeoutRaw = option(flags, 'timeout');
    const timeoutMs = timeoutRaw !== undefined ? Math.max(5, Number(timeoutRaw)) * 1_000 : undefined;
    const result = await runPictureQuote({
        specPath,
        outDir: option(flags, 'out'),
        brand: option(flags, 'brand'),
        imageModel: option(flags, 'image-model'),
        yes: flags.yes === true,
        maxSpendMicros,
        replacementToken: option(flags, 'replacement-token'),
        requestKey: option(flags, 'request-key'),
        ...(timeoutMs !== undefined && Number.isFinite(timeoutMs) ? { timeoutMs } : {}),
    });
    if (flags.json === true)
        return JSON.stringify(result);
    const { quote } = result;
    const roundedCeiling = `$${(Math.ceil(quote.maxCostMicros / 10_000) / 100).toFixed(2)}`;
    const exactMaxSpend = quote.maxCostUsd.replace(/^\$/, '');
    if (!result.started) {
        return [
            `Image Quote — ${quote.slotCount} image(s) on ${quote.imageModel}`,
            `Upper spending ceiling: at most ${roundedCeiling} USD (you pay only actual provider cost; keep --max-spend at ${exactMaxSpend}).`,
            ...quote.slots.map((s, i) => `  ${i + 1}. ${s.id} (${s.kind}, ${s.aspect})${s.outFile ? ` -> ${s.outFile}` : ''}`),
            '',
            'Nothing started. Confirm explicitly to generate:',
            `  ${result.confirmHint}`,
            'Note: changing prompts, aspects, refs, or model requires a new --request-key (changing only outFile to match a returned image extension keeps the same --request-key so nothing is ordered twice).',
        ].join('\n');
    }
    return [
        `Completed ${result.runs.length} image(s) on ${quote.imageModel} (ceiling ${roundedCeiling} USD).`,
        `Request key: ${result.requestKey}`,
        `Progress ledger: ${result.progressPath}`,
        ...result.runs.map(r => `  • ${r.slotId} (${r.aspect}, ${r.model}${r.reused ? ', resumed' : ''}): ${r.savedPath ? `${r.savedPath} (${r.bytes ?? 0} B)` : r.runId} — ${r.dashboardUrl}`),
    ].join('\n');
}

import * as api from '../../lib/landers-api.js';
import { isSwipePullUrl, runSwipePull, swipePullHelp } from '../../lib/landers-swipe-pull.js';
import { toCopy } from '../../lib/outside-text.js';
import { option } from './build-actions.js';
import { assertCliPublicSwipeUrl } from './swipe-profile.js';
export async function runSwipePullCommand(target, flags) {
    if (!target || target.startsWith('-')) {
        throw new api.LandersCliError(`Usage:\n${swipePullHelp}`, { code: 'INVALID_USAGE' });
    }
    const outDir = option(flags, 'out');
    if (!outDir) {
        throw new api.LandersCliError('Provide --out FOLDER to save the local reference kit.', { code: 'MISSING_OUT' });
    }
    if (isSwipePullUrl(target)) {
        assertCliPublicSwipeUrl(target);
    }
    const result = await runSwipePull(target, {
        outDir,
        brand: option(flags, 'brand'),
        productId: option(flags, 'product'),
        persona: option(flags, 'persona'),
        mechanism: option(flags, 'mechanism'),
        omitBrandImages: flags['brand-photos'] === false,
        requestKey: option(flags, 'request-key'),
        pollOpts: api.followOptionsFromFlags(flags),
    });
    if (flags.json === true)
        return JSON.stringify(result);
    return [
        `Saved local reference kit to ${result.outDir}`,
        `Source: ${result.sourceUrl}`,
        `Capture: ${result.captureJobId} (page ${result.pageId}, version ${result.versionId})`,
        `Desktop tiles: ${result.desktopTiles.length} (${result.desktopTiles.join(', ') || 'none'})`,
        `Mobile tiles: ${result.mobileTiles.length} (${result.mobileTiles.join(', ') || 'none'})`,
        `Files: telemetry.json, tokens.json, copy.md, images.json, meta.json`,
        `When uploading your finished page, pass: --capture ${result.captureJobId} --source-url ${toCopy(result.sourceUrl, "the source above")}`,
    ].join('\n');
}

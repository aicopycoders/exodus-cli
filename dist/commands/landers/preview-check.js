import * as api from '../../lib/landers-api.js';
import { previewCheckHelp, runPreviewCheck } from '../../lib/landers-preview-check.js';
import { option } from './build-actions.js';
export async function runPreviewCheckCommand(target, flags) {
    if (!target || target.startsWith('-')) {
        throw new api.LandersCliError(`Usage:\n${previewCheckHelp}`, { code: 'INVALID_USAGE' });
    }
    const result = await runPreviewCheck(target, {
        entry: option(flags, 'entry'),
        refDir: option(flags, 'ref'),
        outDir: option(flags, 'out'),
        writerMode: option(flags, 'writer-mode'),
        skipBrowser: flags.browser === false,
    });
    if (flags.json === true)
        return JSON.stringify(result);
    const lines = [
        `Preview Check: ${result.verdict} (${result.folder}/${result.entryPath})`,
        `Original HTML: untouched (always upload your original ${result.entryPath}, never preview-sanitized.html)`,
        ...(result.preflight
            ? [`Pre-Flight Score: ${result.preflight.score}/100 (first-screen ${(result.preflight.totalBytes / 1024).toFixed(1)} KB, est. mobile LCP ~${(result.preflight.estimatedMobileLcpMs / 1000).toFixed(1)}s)`]
            : []),
        `Page Check: ${result.audit.score}/100 (Grade ${result.audit.grade}) — ${result.audit.summary}`,
        `Buy/CTA links in original HTML: ${result.warnings.buyLinkCount}`,
    ];
    if (result.warnings.messages.length) {
        lines.push('', 'Preview Sanitizer Warnings:');
        for (const msg of result.warnings.messages)
            lines.push(`  ! ${msg}`);
    }
    else {
        lines.push('Preview Sanitizer: clean (0 stripped elements, 0 blocked external assets)');
    }
    const overlap = result.browser.overlap;
    lines.push(`Overlap: ${overlap?.issues.length ? 'needs fixes' : overlap?.checked ? 'passed' : 'not checked'}`);
    for (const issue of overlap?.issues ?? [])
        lines.push(`  ! ${issue}`);
    if (overlap && !overlap.checked) {
        lines.push(result.browser.tabletTiles
            ? 'Overlap check could not finish. Run preview-check again.'
            : 'Tablet check could not finish. Run preview-check again.');
    }
    if (result.browser.rendered) {
        lines.push('', `Browser: ${result.browser.browserSource ?? 'chromium'} (desktop ${result.browser.desktopHeightPx ?? 0}px${result.browser.tabletHeightPx !== undefined ? `, tablet ${result.browser.tabletHeightPx}px` : ''}, phone ${result.browser.mobileHeightPx ?? 0}px; fixed/sticky bars flattened for clean tile capture)`, `Desktop pieces (1280x1500): ${result.browser.desktopTiles.length}`, ...result.browser.desktopTiles.map(t => `  • [${t.yStart}-${t.yEnd}px] ${t.path}`), ...(result.browser.tabletTiles
            ? [
                `Tablet pieces (768x1400): ${result.browser.tabletTiles.length}`,
                ...result.browser.tabletTiles.map(t => `  • [${t.yStart}-${t.yEnd}px] ${t.path}`),
                `Tablet horizontal overflow: ${result.browser.tabletOverflowPx ?? 0}px`,
            ]
            : []), `Phone pieces (390x1400): ${result.browser.mobileTiles.length}`, ...result.browser.mobileTiles.map(t => `  • [${t.yStart}-${t.yEnd}px] ${t.path}`), `Mobile horizontal overflow: ${result.browser.mobileOverflowPx ?? 0}px`, `Broken images: ${result.browser.brokenImages.length}${result.browser.brokenImages.length ? ` (${result.browser.brokenImages.join(', ')})` : ''}`);
    }
    else if (result.browser.installHint) {
        lines.push('', `Page was not looked at (no local Chromium found). Install with:\n  ${result.browser.installHint}`);
    }
    else if (result.browser.error) {
        lines.push('', `Page was not looked at — browser error: ${result.browser.error}`);
    }
    else {
        lines.push('', 'Page was not looked at (--no-browser passed).');
    }
    if (result.audit.failedChecks.length) {
        lines.push('', 'Page Check Issues:');
        for (const f of result.audit.failedChecks)
            lines.push(`  ✗ ${f}`);
    }
    if (result.audit.warnChecks.length) {
        lines.push('', 'Page Check Warnings:');
        for (const w of result.audit.warnChecks)
            lines.push(`  ! ${w}`);
    }
    if (result.refComparison) {
        lines.push('', `Reference height pairs (${result.refComparison.refDir}):`);
        for (const p of result.refComparison.desktopPairs) {
            lines.push(`  desktop #${p.index} [${p.yStart}-${p.yEnd}px]: page=${p.pageTile ?? '(none)'} | ref=${p.refTile ?? '(none)'}`);
        }
        for (const p of result.refComparison.mobilePairs) {
            lines.push(`  phone #${p.index} [${p.yStart}-${p.yEnd}px]: page=${p.pageTile ?? '(none)'} | ref=${p.refTile ?? '(none)'}`);
        }
    }
    lines.push('', `Run record: ${result.runRecordPath}`);
    return lines.join('\n');
}

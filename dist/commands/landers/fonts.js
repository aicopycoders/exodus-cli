import * as api from '../../lib/landers-api.js';
import { exportPackagedFonts, fontsHelp } from '../../lib/landers-fonts.js';
import { option } from './build-actions.js';
export async function runFontsCommand(flags) {
    const outDir = option(flags, 'out');
    if (!outDir) {
        throw new api.LandersCliError(`Usage:\n${fontsHelp}`, { code: 'MISSING_OUT' });
    }
    const families = option(flags, 'families');
    const result = await exportPackagedFonts(outDir, families);
    if (flags.json === true)
        return JSON.stringify(result);
    return [
        `Copied ${result.files.length} font assets (WOFF2 + OFL.txt + fonts.css) to ${result.outDir}`,
        `Families: ${result.families.join(', ')}`,
        `Link in your page <head>: <link rel="stylesheet" href="assets/fonts/fonts.css">`,
    ].join('\n');
}

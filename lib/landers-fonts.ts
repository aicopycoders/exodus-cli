import { existsSync } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireLocalPath } from './read-bytes.js';

export const fontsSwitches = { fonts: ['out', 'families', 'json'] };
export const fontsHelp = `  exodus landers fonts --out FOLDER [--families "Inter,Playfair Display"] [--json]
      Copy Exodus's packaged open-source WOFF2 web fonts, SIL OFL license (OFL.txt), and local fonts.css
      into FOLDER so landing pages render cleanly under Exodus preview CSP without external font CDNs.
      Pass --families to copy only the font families your page actually uses (omitting it copies all families).`;

export interface LocalFontDescriptor {
  readonly file: string;
  readonly family: string;
  readonly weight: number;
  readonly maxWeight?: number;
  readonly style: 'normal' | 'italic';
}

export const PACKAGED_LANDER_FONTS: readonly LocalFontDescriptor[] = [
  { file: 'fraunces-600.woff2', family: 'Fraunces', weight: 600, style: 'normal' },
  { file: 'fraunces-700.woff2', family: 'Fraunces', weight: 700, style: 'normal' },
  { file: 'instrument-serif-400.woff2', family: 'Instrument Serif', weight: 400, style: 'normal' },
  { file: 'playfair-display-600.woff2', family: 'Playfair Display', weight: 600, style: 'normal' },
  { file: 'playfair-display-700.woff2', family: 'Playfair Display', weight: 700, style: 'normal' },
  { file: 'inter-400.woff2', family: 'Inter', weight: 400, style: 'normal' },
  { file: 'inter-600.woff2', family: 'Inter', weight: 600, style: 'normal' },
  { file: 'inter-700.woff2', family: 'Inter', weight: 700, style: 'normal' },
  { file: 'dm-sans-500.woff2', family: 'DM Sans', weight: 500, style: 'normal' },
  { file: 'dm-sans-700.woff2', family: 'DM Sans', weight: 700, style: 'normal' },
  { file: 'plus-jakarta-sans-600.woff2', family: 'Plus Jakarta Sans', weight: 600, style: 'normal' },
  { file: 'plus-jakarta-sans-700.woff2', family: 'Plus Jakarta Sans', weight: 700, style: 'normal' },
  { file: 'space-grotesk-500.woff2', family: 'Space Grotesk', weight: 500, style: 'normal' },
  { file: 'space-grotesk-700.woff2', family: 'Space Grotesk', weight: 700, style: 'normal' },
  { file: 'oswald-600.woff2', family: 'Oswald', weight: 600, style: 'normal' },
  { file: 'oswald-700.woff2', family: 'Oswald', weight: 700, style: 'normal' },
  { file: 'ibm-plex-mono-500.woff2', family: 'IBM Plex Mono', weight: 500, style: 'normal' },
  { file: 'inter-variable.woff2', family: 'Inter', weight: 100, maxWeight: 900, style: 'normal' },
  { file: 'inter-italic.woff2', family: 'Inter', weight: 100, maxWeight: 900, style: 'italic' },
  { file: 'source-sans-3-variable.woff2', family: 'Source Sans 3', weight: 200, maxWeight: 900, style: 'normal' },
  { file: 'source-sans-3-italic.woff2', family: 'Source Sans 3', weight: 200, maxWeight: 900, style: 'italic' },
  { file: 'oswald-variable.woff2', family: 'Oswald', weight: 200, maxWeight: 700, style: 'normal' },
  { file: 'playfair-display-variable.woff2', family: 'Playfair Display', weight: 400, maxWeight: 900, style: 'normal' },
  { file: 'playfair-display-italic.woff2', family: 'Playfair Display', weight: 400, maxWeight: 900, style: 'italic' },
  { file: 'instrument-serif-italic.woff2', family: 'Instrument Serif', weight: 400, style: 'italic' },
  { file: 'dancing-script-variable.woff2', family: 'Dancing Script', weight: 400, maxWeight: 700, style: 'normal' },
  { file: 'paytone-one-400.woff2', family: 'Paytone One', weight: 400, style: 'normal' },
  { file: 'courier-prime-400.woff2', family: 'Courier Prime', weight: 400, style: 'normal' },
  { file: 'courier-prime-700.woff2', family: 'Courier Prime', weight: 700, style: 'normal' },
];

export function resolveBundledFontsDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../assets/fonts'), // dist/lib -> package/assets/fonts
    path.resolve(here, '../assets/fonts'), // exodus/lib -> exodus/assets/fonts
    path.resolve(here, '../../scout/src/landers/v2/assets/fonts'), // monorepo fallback
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'inter-400.woff2')) && existsSync(path.join(dir, 'OFL.txt'))) {
      return dir;
    }
  }
  throw new Error('Bundled Landers font assets were not found. Reinstall @aicopycoders/exodus or run npm --prefix exodus run bundle-assets.');
}

export function buildLocalFontsCss(fonts: readonly LocalFontDescriptor[] = PACKAGED_LANDER_FONTS): string {
  return fonts.map(font => {
    const weight = font.maxWeight ? `${font.weight} ${font.maxWeight}` : String(font.weight);
    return `@font-face {\n  font-family: '${font.family}';\n  src: url('./${font.file}') format('woff2');\n  font-weight: ${weight};\n  font-style: ${font.style};\n  font-display: swap;\n}`;
  }).join('\n\n') + '\n';
}

export type ExportFontsResult = {
  outDir: string;
  cssPath: string;
  licensePath: string;
  families: string[];
  files: string[];
};

function normalizeFamilyKey(name: string): string {
  return name.trim().replace(/^["']+|["']+$/g, '').replace(/\s+/g, ' ').toLowerCase();
}

export function selectPackagedFonts(familiesRaw?: string): readonly LocalFontDescriptor[] {
  if (!familiesRaw || !familiesRaw.trim()) return PACKAGED_LANDER_FONTS;
  const availableFamilies = [...new Set(PACKAGED_LANDER_FONTS.map(f => f.family))];
  const canonicalByKey = new Map(availableFamilies.map(fam => [normalizeFamilyKey(fam), fam]));
  const requestedRaw = familiesRaw.split(',').map(part => part.trim()).filter(Boolean);
  if (requestedRaw.length === 0) return PACKAGED_LANDER_FONTS;
  const unknown: string[] = [];
  const selectedKeys = new Set<string>();
  for (const item of requestedRaw) {
    const key = normalizeFamilyKey(item);
    if (!canonicalByKey.has(key)) unknown.push(item);
    else selectedKeys.add(key);
  }
  if (unknown.length > 0) {
    throw new Error(
      `Unknown font ${unknown.length === 1 ? 'family' : 'families'}: ${unknown.join(', ')}. Available packaged families: ${availableFamilies.join(', ')}.`,
    );
  }
  return PACKAGED_LANDER_FONTS.filter(font => selectedKeys.has(normalizeFamilyKey(font.family)));
}

export async function exportPackagedFonts(outDirRaw: string, familiesRaw?: string): Promise<ExportFontsResult> {
  const outDir = path.resolve(requireLocalPath(outDirRaw));
  const selectedFonts = selectPackagedFonts(familiesRaw);
  const srcDir = resolveBundledFontsDir();
  await mkdir(outDir, { recursive: true });
  const files: string[] = [];
  for (const font of selectedFonts) {
    const src = path.join(srcDir, font.file);
    if (!existsSync(src)) throw new Error(`Missing bundled font file: ${font.file}`);
    await copyFile(src, path.join(outDir, font.file));
    files.push(font.file);
  }
  const licensePath = path.join(outDir, 'OFL.txt');
  await copyFile(path.join(srcDir, 'OFL.txt'), licensePath);
  files.push('OFL.txt');
  const cssPath = path.join(outDir, 'fonts.css');
  await writeFile(cssPath, buildLocalFontsCss(selectedFonts), 'utf8');
  files.push('fonts.css');
  return {
    outDir,
    cssPath,
    licensePath,
    families: [...new Set(selectedFonts.map(f => f.family))],
    files,
  };
}

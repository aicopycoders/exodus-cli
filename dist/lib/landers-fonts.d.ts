export declare const fontsSwitches: {
    fonts: string[];
};
export declare const fontsHelp = "  exodus landers fonts --out FOLDER [--families \"Inter,Playfair Display\"] [--json]\n      Copy Exodus's packaged open-source WOFF2 web fonts, SIL OFL license (OFL.txt), and local fonts.css\n      into FOLDER so landing pages render cleanly under Exodus preview CSP without external font CDNs.\n      Pass --families to copy only the font families your page actually uses (omitting it copies all families).";
export interface LocalFontDescriptor {
    readonly file: string;
    readonly family: string;
    readonly weight: number;
    readonly maxWeight?: number;
    readonly style: 'normal' | 'italic';
}
export declare const PACKAGED_LANDER_FONTS: readonly LocalFontDescriptor[];
export declare function resolveBundledFontsDir(): string;
export declare function buildLocalFontsCss(fonts?: readonly LocalFontDescriptor[]): string;
export type ExportFontsResult = {
    outDir: string;
    cssPath: string;
    licensePath: string;
    families: string[];
    files: string[];
};
export declare function selectPackagedFonts(familiesRaw?: string): readonly LocalFontDescriptor[];
export declare function exportPackagedFonts(outDirRaw: string, familiesRaw?: string): Promise<ExportFontsResult>;

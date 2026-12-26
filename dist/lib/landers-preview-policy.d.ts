export declare function previewAssetPathLocal(reference: string, from: string): string | null;
export type PreviewSanitizerWarnings = {
    strippedSvgCount: number;
    strippedScriptCount: number;
    strippedBaseCount: number;
    strippedIframeCount: number;
    strippedEventHandlerCount: number;
    buyLinkCount: number;
    blockedExternalStylesheets: string[];
    blockedExternalFonts: string[];
    blockedExternalImages: string[];
    missingLocalAssets: string[];
    messages: string[];
};
export type LocalPreviewProjection = {
    html: string;
    usedAssets: Set<string>;
    stylesIncomplete: boolean;
    warnings: PreviewSanitizerWarnings;
};
export declare function projectPreviewLocal(html: string, entryPath: string, assets: ReadonlyMap<string, string>, styles?: ReadonlyMap<string, string>): LocalPreviewProjection;

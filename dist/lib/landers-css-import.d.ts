export declare function maskCssComments(source: string): string;
export declare const mayHaveCssImport: (css: string) => boolean;
export declare function scanCssImports(css: string): Generator<{
    start: number;
    end: number;
    active: boolean;
    reference: string;
    referenceStart: number;
    conditions: string;
}, void, unknown>;
export declare function wrapCssImportRules(imported: string, conditions: string): string | undefined;
export declare function styleElementText(css: string): string;

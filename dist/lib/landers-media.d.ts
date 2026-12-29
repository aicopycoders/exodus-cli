export declare const CLI_MOTION_MEDIA_KINDS: readonly ["gif", "mp4", "youtube", "vimeo", "wistia", "loom"];
export type CliMotionMediaKind = (typeof CLI_MOTION_MEDIA_KINDS)[number];
export declare const CLI_MOTION_MEDIA_MODES: readonly ["loop", "vsl"];
export type CliMotionMediaMode = (typeof CLI_MOTION_MEDIA_MODES)[number];
export declare const CLI_MOTION_MEDIA_ASPECTS: readonly ["16:9", "9:16", "4:5", "1:1"];
export type CliMotionMediaAspect = (typeof CLI_MOTION_MEDIA_ASPECTS)[number];
export type ParsedCliMotionMedia = {
    kind: CliMotionMediaKind;
    embedUrl: string;
    sourceUrl: string;
    providerLabel: string;
    isVideoTag: boolean;
    defaultMode: CliMotionMediaMode;
};
export type CliMotionMediaHtmlSpec = {
    media: ParsedCliMotionMedia;
    mode?: CliMotionMediaMode;
    aspect?: CliMotionMediaAspect;
    posterUrl?: string;
    caption?: string;
    title?: string;
};
export type CliMotionMediaInjectResult = {
    html: string;
    replaced: boolean;
    slotIndex: number;
    totalSlots: number;
    replacedTag?: string;
    embedHtml: string;
};
export type CliMotionMediaInjectFileOptions = {
    filePath: string;
    outPath?: string;
    slotIndex?: number;
    url: string;
    mode?: CliMotionMediaMode;
    aspect?: CliMotionMediaAspect;
    posterUrl?: string;
    caption?: string;
    title?: string;
};
export type CliMotionMediaInjectReceipt = {
    action: 'injected';
    filePath: string;
    outPath: string;
    inPlace: boolean;
    slotIndex: number;
    totalSlots: number;
    replacedTag: string;
    media: ParsedCliMotionMedia;
    mode: CliMotionMediaMode;
    aspect: CliMotionMediaAspect;
    posterUrl?: string;
    caption?: string;
    embedHtml: string;
    bytesWritten: number;
};
export declare function normalizeCliMotionMediaMode(raw: string | undefined): CliMotionMediaMode | undefined;
export declare function normalizeCliMotionMediaAspect(raw: string | undefined): CliMotionMediaAspect | undefined;
export declare function parseCliMotionMediaUrl(rawUrl: string): ParsedCliMotionMedia | {
    error: string;
};
export declare function buildCliMotionMediaHtml(spec: CliMotionMediaHtmlSpec): string;
export declare function injectCliMotionMediaIntoHtml(html: string, options: CliMotionMediaHtmlSpec & {
    slotIndex?: number;
}): CliMotionMediaInjectResult;
export declare function injectCliMotionMediaIntoFile(options: CliMotionMediaInjectFileOptions): Promise<CliMotionMediaInjectReceipt>;
export declare const mediaSwitches: Record<string, string[]>;
export declare const mediaHelp = "  exodus landers media (--video LINK | --gif LINK) [--file PATH.html [--slot N] [--out PATH.html]]\n      [--mode loop|vsl] [--aspect 16:9|9:16|4:5|1:1] [--poster LINK] [--caption TEXT] [--json]\n      Generate mobile-safe GIF, looping MP4/WebM, or YouTube/Vimeo/Wistia/Loom VSL embed HTML.";
export declare const mediaSubcommandHelp: string;
type Flags = Record<string, string | boolean>;
export declare function mediaCommand(flags: Flags): Promise<string>;
export {};

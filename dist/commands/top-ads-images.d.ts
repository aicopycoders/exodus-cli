import { type FlowResult, type TopLibraryDeps } from "../lib/top-library.js";
export declare const IMAGES_USAGE = "exodus top-ads list --images [--list top500|new|trending] [--sort top|newest|longest] [--brand \"<name>\"] [--limit n] [--json]";
interface TopImageAd {
    id?: string;
    metaAdId?: string | null;
    adLibraryUrl?: string | null;
    rank?: number | null;
    brand?: string;
    page?: string | null;
    oneLine?: string;
    why?: string | null;
    daysRunning?: number | null;
    imageUrl?: string | null;
    width?: number | null;
    height?: number | null;
    title?: string | null;
    body?: string | null;
    cta?: string | null;
    landingPage?: string | null;
}
type ImageShow = {
    format?: string;
    weekLabel?: string;
    ad?: TopImageAd;
};
export declare const isImageAnswer: (data: unknown) => data is {
    format: "image";
};
export declare function imagesRefusal(sub: string, filtered: boolean): string | null;
export declare function listImagesFlow(query: string, json: boolean, deps: TopLibraryDeps): Promise<FlowResult>;
export declare function imageShowLines({ weekLabel, ad }: ImageShow): string[];
export declare function savedFlow<Video>(sub: "saved" | "save" | "unsave", args: readonly string[], videosTable: (ads: Video[]) => string, deps: Pick<TopLibraryDeps, "get">): Promise<FlowResult>;
export {};

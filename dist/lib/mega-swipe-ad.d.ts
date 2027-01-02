export declare const MOST_AD_BYTES = 16000000;
export declare const MOST_AD_SECONDS = 100;
export declare const AD_TOO_LARGE = "This ad is over 16 MB. Use a smaller MP4 file.";
export declare const AD_NOT_MP4 = "This file is not an MP4 video that we can read.";
export declare const AD_TOO_LONG = "This ad is 100 seconds or longer. Use a shorter ad.";
export declare function storedAdFault({ size, contentType }: {
    size: number;
    contentType?: string;
}, limit?: number): string | null;

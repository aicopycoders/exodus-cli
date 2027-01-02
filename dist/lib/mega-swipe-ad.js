export const MOST_AD_BYTES = 16_000_000;
export const MOST_AD_SECONDS = 100;
export const AD_TOO_LARGE = "This ad is over 16 MB. Use a smaller MP4 file.";
export const AD_NOT_MP4 = "This file is not an MP4 video that we can read.";
export const AD_TOO_LONG = "This ad is 100 seconds or longer. Use a shorter ad.";
const NOT_MP4 = ["video/webm", "video/x-matroska"];
export function storedAdFault({ size, contentType }, limit = MOST_AD_BYTES) {
    if (size > limit)
        return limit === MOST_AD_BYTES ? AD_TOO_LARGE : "Choose a file up to 100 MB.";
    return contentType && NOT_MP4.includes(contentType) ? AD_NOT_MP4 : null;
}

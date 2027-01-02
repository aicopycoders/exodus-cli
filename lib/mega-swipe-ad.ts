// What a swipe takes as their ad (`exodus video mega-swipe`), and its words for one that it cannot take. The CLI checks a
// file before the upload, the server checks at the start what it knows of the video, and step 1 measures the video itself.

export const MOST_AD_BYTES = 16_000_000;
/** An ad must be shorter than this. */
export const MOST_AD_SECONDS = 100;

export const AD_TOO_LARGE = "This ad is over 16 MB. Use a smaller MP4 file.";
export const AD_NOT_MP4 = "This file is not an MP4 video that we can read.";
export const AD_TOO_LONG = "This ad is 100 seconds or longer. Use a shorter ad.";

/** The video types that Exodus stores and step 1 cannot read. It reads a MOV as an MP4. */
const NOT_MP4 = ["video/webm", "video/x-matroska"];

/** Why step 1 would stop at this stored video, as far as the store knows it. */
export function storedAdFault({ size, contentType }: { size: number; contentType?: string }, limit = MOST_AD_BYTES): string | null {
  if (size > limit) return limit === MOST_AD_BYTES ? AD_TOO_LARGE : "Choose a file up to 100 MB.";
  return contentType && NOT_MP4.includes(contentType) ? AD_NOT_MP4 : null;
}

export const swipePageLimit = { bytes: 8 * 1024 * 1024, words: 'Choose an HTML page up to 8 MB.' };
const pdfLimitMiB = 25;
export const swipeFileLimits = { 'application/pdf': pdfLimitMiB * 1024 * 1024, 'text/html': swipePageLimit.bytes };
export const pdfTooBig = `Choose a PDF up to ${pdfLimitMiB} MB.`;
export function swipeFileProblem(contentType, size) {
    if (contentType !== 'application/pdf' && contentType !== 'text/html')
        return 'Upload a saved HTML page or PDF.';
    if (!Number.isSafeInteger(size) || size <= 0 || size > swipeFileLimits[contentType]) {
        return contentType === 'application/pdf' ? pdfTooBig : swipePageLimit.words;
    }
}

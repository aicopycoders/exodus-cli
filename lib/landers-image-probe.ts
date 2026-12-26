/**
 * Zero-dependency binary image format & pixel-dimension probe for Exodus CLI.
 * Supports WebP (VP8 / VP8L / VP8X), PNG (IHDR), JPEG (SOF0..SOF15), and GIF.
 * Keeps `preview-check` and `picture-quote` aligned with Landers' 1536px download gate
 * without adding native dependencies to the standalone CLI package.
 */

export type ProbedImageFormat = 'webp' | 'png' | 'jpeg' | 'gif';

export type ProbedImageInfo = {
  format: ProbedImageFormat;
  width: number;
  height: number;
};

/** Shared with scout/landers/lib/engine/features/lander-prep/lander-prep.policy.ts (`prepLimits.maxEdge`). */
export const DOWNLOAD_IMAGE_MAX_EDGE = 1536;

export function expectedImageFormatForPath(filePath: string): ProbedImageFormat | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.webp')) return 'webp';
  if (lower.endsWith('.png')) return 'png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'jpeg';
  if (lower.endsWith('.gif')) return 'gif';
  return null;
}

function parseWebp(buf: Uint8Array): ProbedImageInfo | null {
  if (buf.byteLength < 20) return null;
  if (
    buf[0] !== 0x52 || buf[1] !== 0x49 || buf[2] !== 0x46 || buf[3] !== 0x46 || // RIFF
    buf[8] !== 0x57 || buf[9] !== 0x45 || buf[10] !== 0x42 || buf[11] !== 0x50 // WEBP
  ) {
    return null;
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const riffSize = view.getUint32(4, true);
  if (riffSize < 12 || riffSize + 8 > buf.byteLength) return null;
  const riffEnd = riffSize + 8;

  let offset = 12;
  let vp8xDims: { width: number; height: number } | null = null;
  let hasBitstream = false;

  while (offset + 8 <= riffEnd) {
    const chunk = String.fromCharCode(buf[offset]!, buf[offset + 1]!, buf[offset + 2]!, buf[offset + 3]!);
    const chunkSize = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    if (dataStart + chunkSize > riffEnd) return null;

    if (chunk === 'VP8X') {
      if (chunkSize < 10) return null;
      const width = 1 + (buf[dataStart + 4]! | (buf[dataStart + 5]! << 8) | (buf[dataStart + 6]! << 16));
      const height = 1 + (buf[dataStart + 7]! | (buf[dataStart + 8]! << 8) | (buf[dataStart + 9]! << 16));
      if (width <= 0 || height <= 0) return null;
      vp8xDims = { width, height };
    } else if (chunk === 'VP8 ') {
      // Keyframe start code 0x9d 0x01 0x2a at bytes 3..5
      if (chunkSize < 10 || buf[dataStart + 3] !== 0x9d || buf[dataStart + 4] !== 0x01 || buf[dataStart + 5] !== 0x2a) {
        return null;
      }
      const width = view.getUint16(dataStart + 6, true) & 0x3fff;
      const height = view.getUint16(dataStart + 8, true) & 0x3fff;
      if (width <= 0 || height <= 0) return null;
      hasBitstream = true;
      if (!vp8xDims) return { format: 'webp', width, height };
    } else if (chunk === 'VP8L') {
      if (chunkSize < 5 || buf[dataStart] !== 0x2f) return null;
      const b0 = buf[dataStart + 1]!, b1 = buf[dataStart + 2]!, b2 = buf[dataStart + 3]!, b3 = buf[dataStart + 4]!;
      const width = 1 + (b0 | ((b1 & 0x3f) << 8));
      const height = 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
      if (width <= 0 || height <= 0) return null;
      hasBitstream = true;
      if (!vp8xDims) return { format: 'webp', width, height };
    } else if (chunk === 'ANMF') {
      if (chunkSize < 16) return null;
      hasBitstream = true;
    }

    offset = dataStart + chunkSize + (chunkSize & 1);
  }
  return vp8xDims && hasBitstream ? { format: 'webp', ...vp8xDims } : null;
}

function parsePng(buf: Uint8Array): ProbedImageInfo | null {
  if (buf.byteLength < 24) return null;
  if (
    buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47 ||
    buf[4] !== 0x0d || buf[5] !== 0x0a || buf[6] !== 0x1a || buf[7] !== 0x0a
  ) {
    return null;
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return width > 0 && height > 0 ? { format: 'png', width, height } : null;
}

function parseGif(buf: Uint8Array): ProbedImageInfo | null {
  if (buf.byteLength < 10) return null;
  if (buf[0] !== 0x47 || buf[1] !== 0x49 || buf[2] !== 0x46 || buf[3] !== 0x38) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const width = view.getUint16(6, true);
  const height = view.getUint16(8, true);
  return width > 0 && height > 0 ? { format: 'gif', width, height } : null;
}

function parseJpeg(buf: Uint8Array): ProbedImageInfo | null {
  if (buf.byteLength < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let offset = 2;
  while (offset + 4 <= buf.byteLength) {
    while (offset < buf.byteLength && buf[offset] === 0xff) offset++;
    if (offset >= buf.byteLength) break;
    const marker = buf[offset++]!;
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker >= 0xd0 && marker <= 0xd7) continue; // RSTn
    if (offset + 2 > buf.byteLength) break;
    const segLen = view.getUint16(offset, false);
    if (segLen < 2 || offset + segLen > buf.byteLength) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && segLen >= 7) {
      const height = view.getUint16(offset + 3, false);
      const width = view.getUint16(offset + 5, false);
      return width > 0 && height > 0 ? { format: 'jpeg', width, height } : null;
    }
    offset += segLen;
  }
  return null;
}

export function probeImageBytes(buf: Uint8Array): ProbedImageInfo | null {
  if (!buf || buf.byteLength < 8) return null;
  return parseWebp(buf) ?? parsePng(buf) ?? parseJpeg(buf) ?? parseGif(buf);
}

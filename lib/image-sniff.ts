// Magic-byte sniffing for brand-identity image uploads (DEV-2). The upload
// path trusts file CONTENT, never the extension — a text file renamed .png
// must be rejected before any bytes leave the machine.

/** Per-file size cap for brand images (route + CLI agree on this). */
export const BRAND_IMAGE_MAX_BYTES = 15 * 1024 * 1024;

export interface SniffedImageType {
  ext: "png" | "jpg" | "webp";
  mime: "image/png" | "image/jpeg" | "image/webp";
}

/**
 * Identify png / jpeg / webp from leading magic bytes. Returns null for
 * anything else — the accepted set matches what the image pipelines consume.
 */
export function sniffImageType(buf: Uint8Array): SniffedImageType | null {
  if (buf.length >= 8) {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (png.every((b, i) => buf[i] === b)) {
      return { ext: "png", mime: "image/png" };
    }
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && // "RIFF"
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50 // "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export interface SniffedBrollType {
  media: "video" | "image";
  mime: "video/mp4" | "video/quicktime" | "video/webm" | SniffedImageType["mime"];
}

const pngCrc = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

/** Require image data and the end of the container before accepting an element photo. */
export function elementPhotoType(bytes: Uint8Array): SniffedImageType | null {
  return photoType(bytes, false);
}

/** Check the header locally before sending a checkpoint picture and again before storing it. */
export function workflowPictureType(bytes: Uint8Array): SniffedImageType | null {
  return photoType(bytes, true);
}

function photoType(bytes: Uint8Array, checkHeader: boolean): SniffedImageType | null {
  const type = sniffImageType(bytes);
  if (!type || bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (type.ext === "jpg") {
    let frame = false;
    // Walk segment by segment: an EXIF preview inside APP1 carries its own
    // scan and end markers, which a plain byte search would accept.
    for (let i = 2; i + 4 <= bytes.length;) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      if (marker === 0xff) { i++; continue; }
      const length = view.getUint16(i + 2);
      if (length < 2) return null;
      if (checkHeader && marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        if (length < 11 || i + 2 + length > bytes.length || length !== 8 + 3 * bytes[i + 9] ||
            !view.getUint16(i + 5) || !view.getUint16(i + 7) || !bytes[i + 4]) return null;
        frame = true;
      }
      if (marker === 0xda) {
        if (checkHeader && (!frame || length < 8 || length !== 6 + 2 * bytes[i + 4] || i + 2 + length >= bytes.length - 2)) return null;
        for (let j = i + 2 + length; j < bytes.length - 1; j++) if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) return type;
        return null;
      }
      i += 2 + length;
    }
    return null;
  }
  const png = type.ext === "png";
  if (png && (view.getUint32(12) !== 0x49484452 || !view.getUint32(16) || !view.getUint32(20))) return null;
  if (checkHeader && png) {
    const depths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
    if (view.getUint32(8) !== 13 || !depths[bytes[25]]?.includes(bytes[24]) || bytes[26] || bytes[27] || bytes[28] > 1)
      return null;
  }
  if (!png && view.getUint32(4, true) + 8 !== bytes.length) return null;
  let data = false;
  for (let i = png ? 8 : 12; i + 8 <= bytes.length;) {
    const size = view.getUint32(png ? i : i + 4, !png);
    const tag = String.fromCharCode(...bytes.subarray(png ? i + 4 : i, png ? i + 8 : i + 4));
    const start = i;
    i += size + (png ? 12 : 8 + size % 2);
    if (i > bytes.length) return null;
    if (checkHeader && !png) {
      const offset = start + 8;
      if (start === 12 && !["VP8 ", "VP8L", "VP8X"].includes(tag)) return null;
      if (tag === "VP8X" && (size !== 10 || start !== 12 || bytes[offset] & 0xc1 ||
          bytes[offset + 1] || bytes[offset + 2] || bytes[offset + 3])) return null;
      if (tag === "VP8 " && (size <= 10 || bytes[offset] & 1 || bytes[offset + 3] !== 0x9d ||
          bytes[offset + 4] !== 1 || bytes[offset + 5] !== 0x2a ||
          !(view.getUint16(offset + 6, true) & 0x3fff) || !(view.getUint16(offset + 8, true) & 0x3fff))) return null;
      if (tag === "VP8L" && (size <= 5 || bytes[offset] !== 0x2f || bytes[offset + 4] & 0xe0)) return null;
      if (tag === "ANMF" && (size <= 24 || !(bytes[20] & 2))) return null;
    }
    if (png) {
      let crc = 0xffffffff;
      for (let j = start + 4; j < i - 4; j++) crc = pngCrc[(crc ^ bytes[j]) & 255] ^ (crc >>> 8);
      if ((~crc >>> 0) !== view.getUint32(i - 4)) return null;
    }
    if (png && tag === "IEND") return data && size === 0 ? type : null;
    if (size && (png ? tag === "IDAT" : ["VP8 ", "VP8L", "ANMF"].includes(tag))) data = true;
  }
  return !png && data ? type : null;
}

/** Per-file size caps for B-roll kit uploads (#3918), matching the server's. */
export const BROLL_KIT_MAX_BYTES = { video: 200 * 1024 * 1024, image: BRAND_IMAGE_MAX_BYTES } as const;

/**
 * Identify a B-roll kit file (#3918) from its leading bytes: mp4 / mov
 * (an ISO "ftyp" box, "qt  " brand for QuickTime), webm (an EBML header
 * whose doctype is webm), or one of the brand-image types.
 */
export function sniffBrollType(buf: Uint8Array): SniffedBrollType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to));
  if (buf.length >= 12 && ascii(4, 8) === "ftyp") {
    return { media: "video", mime: ascii(8, 12) === "qt  " ? "video/quicktime" : "video/mp4" };
  }
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return ascii(0, Math.min(buf.length, 64)).includes("webm") ? { media: "video", mime: "video/webm" } : null;
  }
  const image = sniffImageType(buf);
  return image ? { media: "image", mime: image.mime } : null;
}

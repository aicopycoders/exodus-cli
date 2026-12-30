// How big a picture is, read from the first bytes of its file: no image library, because every format we render or take
// says so within its first few dozen bytes. The app measures a picture behind a link with it (src/lib/creative-suite/
// remote-image-size.ts) and the command line one on the member's computer.

export interface ImageSize {
  width: number;
  height: number;
}

function sized(width: number, height: number): ImageSize | null {
  // A zero (or absurd) dimension is a parse that went wrong, not a real image.
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, i) => bytes[offset + i] === byte);
}

/** PNG: 8-byte signature, then an IHDR chunk carrying width + height as
 *  big-endian uint32s at offsets 16 and 20. */
function pngSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  if (!startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return null;
  if (bytes.length < 24) return null;
  if (!startsWith(bytes, [0x49, 0x48, 0x44, 0x52], 12)) return null; // "IHDR"
  return sized(view.getUint32(16), view.getUint32(20));
}

/** GIF: "GIF87a"/"GIF89a" then the logical screen descriptor's little-endian
 *  uint16 width + height. */
function gifSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  if (!startsWith(bytes, [0x47, 0x49, 0x46])) return null; // "GIF"
  if (bytes.length < 10) return null;
  return sized(view.getUint16(6, true), view.getUint16(8, true));
}

/** WebP: a RIFF container with a "WEBP" form type and one of three chunk
 *  layouts (lossy VP8, lossless VP8L, extended VP8X), each storing its size
 *  differently. */
function webpSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  if (!startsWith(bytes, [0x52, 0x49, 0x46, 0x46])) return null; // "RIFF"
  if (!startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return null; // "WEBP"

  // "VP8 " — lossy. 14-bit width/height at the end of the frame header.
  if (startsWith(bytes, [0x56, 0x50, 0x38, 0x20], 12)) {
    if (bytes.length < 30) return null;
    if (!startsWith(bytes, [0x9d, 0x01, 0x2a], 23)) return null; // start code
    return sized(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
  }
  // "VP8L" — lossless. 14-bit width-1/height-1 packed into 32 bits after the
  // 0x2f signature byte.
  if (startsWith(bytes, [0x56, 0x50, 0x38, 0x4c], 12)) {
    if (bytes.length < 25 || bytes[20] !== 0x2f) return null;
    const packed = view.getUint32(21, true);
    return sized((packed & 0x3fff) + 1, ((packed >> 14) & 0x3fff) + 1);
  }
  // "VP8X" — extended. 24-bit width-1/height-1, little-endian.
  if (startsWith(bytes, [0x56, 0x50, 0x38, 0x58], 12)) {
    if (bytes.length < 30) return null;
    const width = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1;
    const height = (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1;
    return sized(width, height);
  }
  return null;
}

/** JPEG: SOI, then a chain of length-prefixed marker segments. Dimensions live
 *  in whichever SOFn frame header comes first, so we walk the chain rather than
 *  reading a fixed offset — a file with an EXIF or ICC preamble puts the SOF
 *  hundreds or thousands of bytes in. */
function jpegSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  if (!startsWith(bytes, [0xff, 0xd8])) return null; // SOI
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1; // resync past fill bytes / padding
      continue;
    }
    const marker = bytes[offset + 1];
    // Standalone markers (no length payload): padding, RSTn, SOI, EOI.
    if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      offset += 2;
      continue;
    }
    const length = view.getUint16(offset + 2);
    if (length < 2) return null; // malformed — don't loop forever on it
    // SOF0–SOF15, excluding the non-frame markers in that range (DHT 0xc4,
    // JPG 0xc8, DAC 0xcc). The frame header is: precision(1), height(2), width(2).
    const isFrameHeader =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrameHeader) {
      if (offset + 9 > bytes.length) return null; // header truncated by our read
      return sized(view.getUint16(offset + 7), view.getUint16(offset + 5));
    }
    // Start of scan — the pixel data begins; there is no SOF ahead of us.
    if (marker === 0xda) return null;
    offset += 2 + length;
  }
  return null;
}

/** JPEG: how the picture is turned when shown, from the Orientation tag (0x0112) phones write in the EXIF block, which
 *  sits in an APP1 segment ahead of the frame header. 1 (as stored) when there is none. */
function jpegOrientation(bytes: Uint8Array, view: DataView): number {
  if (!startsWith(bytes, [0xff, 0xd8])) return 1;
  // Only the APPn (0xe0-0xef) and comment (0xfe) segments at the front can hold or precede it.
  for (let at = 2; bytes[at] === 0xff && ((bytes[at + 1] & 0xf0) === 0xe0 || bytes[at + 1] === 0xfe); at += 2 + view.getUint16(at + 2)) {
    if (bytes[at + 1] !== 0xe1 || !startsWith(bytes, [0x45, 0x78, 0x69, 0x66, 0, 0], at + 4)) continue; // "Exif\0\0"
    const tiff = at + 10;
    const little = view.getUint16(tiff) === 0x4949; // "II", else "MM"
    const directory = tiff + view.getUint32(tiff + 4, little);
    for (let entry = 0; entry < view.getUint16(directory, little); entry++) {
      const tag = directory + 2 + entry * 12;
      if (view.getUint16(tag, little) === 0x0112) return view.getUint16(tag + 8, little);
    }
    return 1;
  }
  return 1;
}

/** `imageSizeFromBytes`, as the picture is shown: a phone photo stored on its side (orientation 5 to 8) has its width
 *  and height swapped. An orientation that can't be read leaves the stored size. */
export function shownImageSizeFromBytes(bytes: Uint8Array): ImageSize | null {
  const size = imageSizeFromBytes(bytes);
  if (!size) return null;
  let orientation = 1;
  try {
    orientation = jpegOrientation(bytes, new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  } catch {
    // A malformed EXIF block that points past the end of the file.
  }
  return orientation >= 5 && orientation <= 8 ? { width: size.height, height: size.width } : size;
}

/**
 * Pixel dimensions from an image file's leading bytes, or null when they can't
 * be read — an unknown format, a header cut short by our bounded read, or a
 * malformed file. Never throws and never guesses.
 */
export function imageSizeFromBytes(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    return (
      pngSize(bytes, view) ??
      jpegSize(bytes, view) ??
      gifSize(bytes, view) ??
      webpSize(bytes, view)
    );
  } catch {
    // A DataView read past the end of a deliberately-odd file. Unknown, not fatal.
    return null;
  }
}

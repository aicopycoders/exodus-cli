function sized(width, height) {
    if (!Number.isFinite(width) || !Number.isFinite(height))
        return null;
    if (width <= 0 || height <= 0)
        return null;
    return { width, height };
}
function startsWith(bytes, signature, offset = 0) {
    if (bytes.length < offset + signature.length)
        return false;
    return signature.every((byte, i) => bytes[offset + i] === byte);
}
function pngSize(bytes, view) {
    if (!startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        return null;
    if (bytes.length < 24)
        return null;
    if (!startsWith(bytes, [0x49, 0x48, 0x44, 0x52], 12))
        return null;
    return sized(view.getUint32(16), view.getUint32(20));
}
function gifSize(bytes, view) {
    if (!startsWith(bytes, [0x47, 0x49, 0x46]))
        return null;
    if (bytes.length < 10)
        return null;
    return sized(view.getUint16(6, true), view.getUint16(8, true));
}
function webpSize(bytes, view) {
    if (!startsWith(bytes, [0x52, 0x49, 0x46, 0x46]))
        return null;
    if (!startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
        return null;
    if (startsWith(bytes, [0x56, 0x50, 0x38, 0x20], 12)) {
        if (bytes.length < 30)
            return null;
        if (!startsWith(bytes, [0x9d, 0x01, 0x2a], 23))
            return null;
        return sized(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
    }
    if (startsWith(bytes, [0x56, 0x50, 0x38, 0x4c], 12)) {
        if (bytes.length < 25 || bytes[20] !== 0x2f)
            return null;
        const packed = view.getUint32(21, true);
        return sized((packed & 0x3fff) + 1, ((packed >> 14) & 0x3fff) + 1);
    }
    if (startsWith(bytes, [0x56, 0x50, 0x38, 0x58], 12)) {
        if (bytes.length < 30)
            return null;
        const width = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1;
        const height = (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1;
        return sized(width, height);
    }
    return null;
}
function jpegSize(bytes, view) {
    if (!startsWith(bytes, [0xff, 0xd8]))
        return null;
    let offset = 2;
    while (offset + 3 < bytes.length) {
        if (bytes[offset] !== 0xff) {
            offset += 1;
            continue;
        }
        const marker = bytes[offset + 1];
        if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
            offset += 2;
            continue;
        }
        const length = view.getUint16(offset + 2);
        if (length < 2)
            return null;
        const isFrameHeader = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
        if (isFrameHeader) {
            if (offset + 9 > bytes.length)
                return null;
            return sized(view.getUint16(offset + 7), view.getUint16(offset + 5));
        }
        if (marker === 0xda)
            return null;
        offset += 2 + length;
    }
    return null;
}
function jpegOrientation(bytes, view) {
    if (!startsWith(bytes, [0xff, 0xd8]))
        return 1;
    for (let at = 2; bytes[at] === 0xff && ((bytes[at + 1] & 0xf0) === 0xe0 || bytes[at + 1] === 0xfe); at += 2 + view.getUint16(at + 2)) {
        if (bytes[at + 1] !== 0xe1 || !startsWith(bytes, [0x45, 0x78, 0x69, 0x66, 0, 0], at + 4))
            continue;
        const tiff = at + 10;
        const little = view.getUint16(tiff) === 0x4949;
        const directory = tiff + view.getUint32(tiff + 4, little);
        for (let entry = 0; entry < view.getUint16(directory, little); entry++) {
            const tag = directory + 2 + entry * 12;
            if (view.getUint16(tag, little) === 0x0112)
                return view.getUint16(tag + 8, little);
        }
        return 1;
    }
    return 1;
}
export function shownImageSizeFromBytes(bytes) {
    const size = imageSizeFromBytes(bytes);
    if (!size)
        return null;
    let orientation = 1;
    try {
        orientation = jpegOrientation(bytes, new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    }
    catch {
    }
    return orientation >= 5 && orientation <= 8 ? { width: size.height, height: size.width } : size;
}
export function imageSizeFromBytes(bytes) {
    if (bytes.length < 8)
        return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    try {
        return (pngSize(bytes, view) ??
            jpegSize(bytes, view) ??
            gifSize(bytes, view) ??
            webpSize(bytes, view));
    }
    catch {
        return null;
    }
}

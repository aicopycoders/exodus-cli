import fs from "node:fs";
export function readBytes(fd, size) {
    const bytes = Buffer.alloc(size);
    for (let read = 0, got = 1; read < size; read += got) {
        got = fs.readSync(fd, bytes, read, size - read, read);
        if (!got)
            throw Error("Could not read the file.");
    }
    return bytes;
}

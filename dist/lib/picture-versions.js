import fs from "node:fs";
import path from "node:path";
import { holding } from "./folder-lock.js";
import { addFile, everyOrder, numberOf, ordersIn, savePicture, saveRecord } from "./image-order-folder.js";
import { sniffImageType } from "./image-sniff.js";
export const versionNumber = ({ version }) => version ?? 1;
export const picturesOf = (orders) => orders.flatMap(({ dir, record }) => [...(record.from ? [record.from] : []), ...record.pictures].map((picture) => ({ ...picture, dir })));
function stem(picture) {
    const name = path.parse(picture.file).name;
    return picture.version ? name.replace(/-v\d+$/, "") : name;
}
export async function saveVersion(start, picture, bytes, on) {
    const { imageId, label, versionOf: source, place = 1 } = picture;
    if (!source)
        return savePicture(start, imageId, label, bytes, picture.place);
    const type = sniffImageType(bytes);
    if (!type)
        throw Error("That wasn't a picture.");
    const inFolder = () => picturesOf(ordersIn(start.dir)).find((one) => one.imageId === source.imageId);
    const original = inFolder() ? null : await on.download(source.url);
    const named = original && picturesOf(everyOrder(on.cwd, undefined, start.record)).find((one) => one.imageId === source.imageId);
    return holding(start.dir, () => {
        const folder = inFolder() || !original ? saveRecord(start, {})
            : savePicture(start, source.imageId, named ? stem(named).replace(/^\d+-/, "") : source.label, original, undefined, undefined, true);
        const row = picturesOf(ordersIn(folder.dir)), { pictures } = folder.record, from = row.find((one) => one.imageId === source.imageId);
        if (pictures.some((one) => one.imageId === imageId))
            return folder;
        const same = row.filter(({ file }) => numberOf(file) === numberOf(from.file)), taken = same.map(versionNumber);
        const saved = same.find((one) => one.imageId === imageId);
        if (saved)
            return saveRecord(folder, { pictures: [...pictures, { file: saved.file, imageId, label, version: versionNumber(saved), size: saved.size, digest: saved.digest }] });
        const versionsFrom = folder.record.versionsFrom ?? Math.max(...taken) + 1, fileOf = (version) => `${stem(from)}-v${version}.${type.ext}`;
        let version = versionsFrom + place - 1;
        while (taken.includes(version) || fs.lstatSync(path.join(folder.dir, fileOf(version)), { throwIfNoEntry: false }))
            version++;
        return addFile(saveRecord(folder, { versionsFrom }), { file: fileOf(version), imageId, label, version }, bytes);
    });
}

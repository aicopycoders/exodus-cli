import { apiPostDashboard } from './client.js';
import { transferLanderFile } from './landers-upload-transfer.js';
export async function postBuild(path, order, options) {
    const local = order.memberPictures;
    if (!local?.length)
        return apiPostDashboard(path, order, options);
    const metadata = local.map(({ sha256, contentType, size }) => ({ sha256, contentType, size }));
    const send = () => apiPostDashboard(path, { ...order, memberPictures: metadata.length ? metadata : undefined }, options);
    let response = await send();
    const room = response.data?.pictureRoom;
    if (response.ok && room !== undefined && Number.isInteger(room) && room >= 0 && room < metadata.length) {
        console.error(`This page has room for ${room} images. The rest won't be used.`);
        metadata.length = room;
        response = await send();
    }
    if (!response.ok || !response.data?.memberUploads)
        return response;
    for (const { index, uploadUrl } of response.data.memberUploads) {
        const picture = metadata[index];
        if (!picture)
            throw Error('Invalid image transfer request. Nothing started.');
        await transferLanderFile(uploadUrl, local[index].bytes, picture.contentType, picture.sha256);
    }
    return send();
}

import { apiPostDashboard } from './client.js';
import type { memberImages } from './landers-input.js';
import { transferLanderFile } from './landers-upload-transfer.js';

type LocalImages = Awaited<ReturnType<typeof memberImages>>;
type Claims = { memberUploads?: { index: number; uploadUrl: string }[]; pictureRoom?: number };

/** The dashboard receives metadata only, even when the order has twelve 10 MB files. */
export async function postBuild<T>(path: string, order: object, options?: { activeBrandOverride?: string }) {
  const local = (order as { memberPictures?: LocalImages }).memberPictures;
  if (!local?.length) return apiPostDashboard<T>(path, order, options);
  const metadata = local.map(({ sha256, contentType, size }) => ({ sha256, contentType, size }));
  const send = () => apiPostDashboard<T & Claims>(path, { ...order, memberPictures: metadata.length ? metadata : undefined }, options);
  let response = await send();
  const room = response.data?.pictureRoom;
  if (response.ok && room !== undefined && Number.isInteger(room) && room >= 0 && room < metadata.length) {
    console.error(`This page has room for ${room} images. The rest won't be used.`);
    metadata.length = room;
    response = await send();
  }
  if (!response.ok || !response.data?.memberUploads) return response;
  for (const { index, uploadUrl } of response.data.memberUploads) {
    const picture = metadata[index];
    if (!picture) throw Error('Invalid image transfer request. Nothing started.');
    await transferLanderFile(uploadUrl, local[index]!.bytes, picture.contentType, picture.sha256);
  }
  return send();
}

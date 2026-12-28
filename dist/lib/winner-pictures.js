import { everyOrder } from "./image-order-folder.js";
import { outsideLine } from "./outside-text.js";
import { LIKES } from "./picture-edits-order.js";
import { picturesOf } from "./picture-versions.js";
const and = (names) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
function orderOf(raw, { cwd, dashboardUrl }) {
    const { orderId, name, status, isTerminal, asked, done, error, note, costCents, workspaceId, from, images } = raw;
    const here = images.length ? picturesOf(everyOrder(cwd, undefined, { dashboard: dashboardUrl, workspaceId })) : [];
    const fileOf = (imageId) => here.find((picture) => picture.imageId === imageId)?.file ?? null;
    const called = (imageId) => fileOf(imageId) ?? (outsideLine(from.find((picture) => picture.imageId === imageId)?.label ?? "", 80) || imageId);
    return {
        orderId, name, status, isTerminal, asked, done, notes: [], costCents, runs: [{ runId: orderId, engine: "edit", status, asked, done, error, note }],
        images: images.map(({ imageId, url, label, costCents: cents, from: winners }) => ({
            imageId, url, label,
            about: {
                lines: [`From ${and(winners.map(called))}`],
                json: { from: winners.map((id) => ({ imageId: id, file: fileOf(id) })), costCents: cents },
            },
        })),
    };
}
export const winnerPictures = (name, on) => ({
    ...LIKES, name, path: "/api/v2/image/loopback", read: (answer) => orderOf(answer, on), work: "Making",
    older: "This dashboard can't make new pictures from winners on the command line yet. Use Loopback on the dashboard for now.",
});

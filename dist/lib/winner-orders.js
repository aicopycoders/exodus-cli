export const WINNER_ORDERS = {
    more: { from: { least: 1, most: 45 }, most: 20, usual: 4 },
    blend: { from: { least: 2, most: 8 }, most: 10, usual: 1 },
};
export function wrongNumber(kind, pictures) {
    const { least, most } = WINNER_ORDERS[kind].from;
    if (pictures >= least && pictures <= most)
        return null;
    if (kind === "blend")
        return `A blend takes ${least} to ${most} different pictures.`;
    return pictures ? `At most ${most} pictures can be read at once.` : "Which pictures do you want more like?";
}

// What Loopback takes from the command line: more like one or more winners, or a blend of several. `exodus image more`
// and `exodus image blend` check it before a file is uploaded, and the dashboard's door before anything is made. No imports.

export const WINNER_ORDERS = {
  /** `from`: how many pictures it can start from. `most` and `usual`: how many new ones it makes. */
  more: { from: { least: 1, most: 45 }, most: 20, usual: 4 },
  blend: { from: { least: 2, most: 8 }, most: 10, usual: 1 },
} as const;
export type WinnerOrder = keyof typeof WINNER_ORDERS;

/** Why it can't start from this many different pictures, or null. */
export function wrongNumber(kind: WinnerOrder, pictures: number): string | null {
  const { least, most } = WINNER_ORDERS[kind].from;
  if (pictures >= least && pictures <= most) return null;
  if (kind === "blend") return `A blend takes ${least} to ${most} different pictures.`;
  return pictures ? `At most ${most} pictures can be read at once.` : "Which pictures do you want more like?";
}

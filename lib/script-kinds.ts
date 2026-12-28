/** Shared with the server, worker and page. The CLI must be able to ship this file on its own. */
export const SCRIPT_RUN_KINDS = ["hooks", "write", "ideas", "outline", "versions"] as const;
export type ScriptRunKind = (typeof SCRIPT_RUN_KINDS)[number];

export const outputOf = {
  hooks: "hooks", write: "scripts", ideas: "ideas", outline: "outline", versions: "scripts",
} as const satisfies Record<ScriptRunKind, string>;
export const needsGenesis = (kind: ScriptRunKind) => kind === "hooks" || outputOf[kind] === "scripts";
export const takesOffer = (kind: ScriptRunKind) => kind === "write";

/** Public labels in the order of the server's lists. */
export const versionChoices = [
  { id: "concept", name: "Idea" },
  { id: "angle", name: "Buyer" },
  { id: "actor", name: "Teller", labels: ["Partner", "Doctor", "Pharmacist", "Founder", "Customer", "Friend"] },
  { id: "length", name: "Length", labels: ["Half", "Double", "150 words", "300 words", "600 words", "30 seconds", "60 seconds"] },
  { id: "order", name: "Opening order", labels: ["Reason first", "Result first", "Start midway"] },
  { id: "emotion", name: "Emotion", labels: ["Anger", "Shame", "Fear", "Hope"] },
  { id: "situation", name: "Situation", labels: ["Partner", "Work", "Friends", "Family", "Alone"] },
  { id: "simplify", name: "Simpler words", fixed: true },
  { id: "rehooks", name: "More hooks in the body", fixed: true },
  { id: "loops", name: "Open questions", fixed: true },
  { id: "offer", name: "Offer" },
].map(({ labels, ...choice }) => ({
  ...choice, options: (labels ?? []).map(name => ({ name, id: name.toLowerCase().replaceAll(" ", "-") })),
}));

export function changeName(change: string) {
  const [id, value] = change.split(/=(.*)/s);
  const choice = versionChoices.find(c => c.id === id);
  const label = choice?.options.find(o => o.id === value)?.name ?? value;
  return [choice?.name ?? id, label || (!choice?.fixed && "bot decides")].filter(Boolean).join(" · ");
}

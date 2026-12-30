// What is asked of a finished picture, as the steps it is made in, and what doesn't go together. `exodus image edit` asks
// here before a file is uploaded, the edit panel for the list it shows, and the dashboard's door before anything is made.
// No imports: the browser may read it too.

export const PICTURE_SHAPES = ["1:1", "4:5", "9:16", "16:9"] as const;
export type PictureShape = (typeof PICTURE_SHAPES)[number];
/** What an added picture shows. */
export const ADDED_KINDS = ["product", "person", "background"] as const;
export type AddedKind = (typeof ADDED_KINDS)[number];
/** The most pictures that go along with the one being changed. */
export const MAX_ADDED = 7;
/** The most versions of one change. */
export const MAX_VERSIONS = 10;
export const SAY_MAX = 4000;
export const WHERE_MAX = 500;
/** Every change but a typed one and a style is drawn on this model: it is the one they were tested on. A person is too, unless the picture is an everyday photo. */
export const CHANGE_MODEL = { id: "nano-banana-3", name: "Nano Banana 3" };
/** A style is put on by this one: on the other it hardly showed. So is a person in an everyday photo, which the dashboard sees when it looks at the picture. */
export const STYLE_MODEL = { id: "gpt-image-2.6-flare", name: "GPT Image 2.6 Flare" };

export type ChangeKind = "typed" | "spot" | "erase" | "sketch" | "fit" | "look" | "person";

/** What was asked, as far as it decides the steps. */
export interface ChangeAsk {
  /** What has to change: in the spot or in the drawing when there is one, else on the whole picture. */
  say?: string;
  /** What else has to change on the rest of the picture, beside a spot or a drawing. */
  also?: string;
  /** The spot in words. */
  where?: string;
  /** The spot as a file: a mask, or a copy someone drew on. */
  marked?: boolean;
  /** That spot is taken out. */
  erase?: boolean;
  /** Something is taken out that was shown by itself, so the spot is free for a change. */
  rubbed?: boolean;
  sketch?: boolean;
  added?: number;
  style?: string;
  person?: string;
  persona?: string;
  mechanism?: string;
  shape?: string;
}

/** One step. Each is made on the picture the one before it gave. */
export interface ChangeStep {
  kind: ChangeKind;
  /** Which of the member's words it follows. */
  words?: "say" | "also";
  /** The added pictures go in here. */
  added?: true;
  /** The new shape is made here. */
  shape?: true;
}

/**
 * Everything that was asked, in the order it is made, or a whole sentence that says what doesn't work about it. What is
 * marked goes first, while the marks still fit the picture. A style goes last, so it covers everything before it.
 */
export function changeSteps(ask: ChangeAsk): ChangeStep[] | { error: string } {
  const { say, also, erase, rubbed, sketch, style, person, persona, mechanism, added, shape } = ask;
  const shown = Boolean(ask.where || ask.marked), spot = shown && !erase, fits = Boolean(persona || mechanism);
  if (ask.where && ask.marked) return { error: "Say where the spot is, or mark it on the picture. One of the two is enough." };
  if (erase && !shown) return { error: "What has to go? Say where it is, or mark it on the picture." };
  if (erase && rubbed) return { error: "Say only once what has to go." };
  if (spot && sketch) return { error: "A change in one spot and a drawing made real can't go in one order. Make the first one, then change the picture that comes back." };
  if (spot && !say) return { error: "What has to change in that spot?" };
  if (also && !spot && !sketch) return { error: "Words for the rest of the picture go beside a change in one spot. Without a spot, say everything at once." };

  const words = spot || sketch ? also && "also" : say && "say", adds = Boolean(added) && !spot;
  const typed = (adds && !fits) || (Boolean(shape) && !style) || (Boolean(words) && !fits && !person && !style);
  if (adds && !fits && !words) return { error: "What has to happen with the added picture?" };

  const wordsGoTo = fits ? "fit" : typed ? "typed" : person ? "person" : "look";
  const step = (kind: ChangeKind, more: Omit<ChangeStep, "kind"> = {}): ChangeStep => ({ kind, ...(words && kind === wordsGoTo ? { words } : {}), ...more });
  const steps = [
    ...(erase || rubbed ? [step("erase")] : []),
    ...(spot ? [step("spot", { words: "say", ...(added ? { added: true } : {}) })] : []),
    ...(sketch ? [step("sketch", say ? { words: "say" } : {})] : []),
    ...(typed ? [step("typed", { ...(adds && !fits ? { added: true } : {}), ...(shape && !style ? { shape: true } : {}) })] : []),
    ...(fits ? [step("fit", adds ? { added: true } : {})] : []),
    ...(person ? [step("person")] : []),
    ...(style ? [step("look", shape ? { shape: true } : {})] : []),
  ];
  return steps.length ? steps : { error: "What has to change on the picture?" };
}

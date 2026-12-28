export const PICTURE_SHAPES = ["1:1", "4:5", "9:16", "16:9"];
export const ADDED_KINDS = ["product", "person", "background"];
export const MAX_ADDED = 7;
export const MAX_VERSIONS = 10;
export const SAY_MAX = 4000;
export const WHERE_MAX = 500;
export const CHANGE_MODEL = { id: "nano-banana-3", name: "Nano Banana 3" };
export const STYLE_MODEL = { id: "gpt-image-2.6-flare", name: "GPT Image 2.6 Flare" };
export function changeSteps(ask) {
    const { say, also, erase, rubbed, sketch, style, person, persona, mechanism, added, shape } = ask;
    const shown = Boolean(ask.where || ask.marked), spot = shown && !erase, fits = Boolean(persona || mechanism);
    if (ask.where && ask.marked)
        return { error: "Say where the spot is, or mark it on the picture. One of the two is enough." };
    if (erase && !shown)
        return { error: "What has to go? Say where it is, or mark it on the picture." };
    if (erase && rubbed)
        return { error: "Say only once what has to go." };
    if (spot && sketch)
        return { error: "A change in one spot and a drawing made real can't go in one order. Make the first one, then change the picture that comes back." };
    if (spot && !say)
        return { error: "What has to change in that spot?" };
    if (also && !spot && !sketch)
        return { error: "Words for the rest of the picture go beside a change in one spot. Without a spot, say everything at once." };
    const words = spot || sketch ? also && "also" : say && "say", adds = Boolean(added) && !spot;
    const typed = (adds && !fits) || (Boolean(shape) && !style) || (Boolean(words) && !fits && !person && !style);
    if (adds && !fits && !words)
        return { error: "What has to happen with the added picture?" };
    const wordsGoTo = fits ? "fit" : typed ? "typed" : person ? "person" : "look";
    const step = (kind, more = {}) => ({ kind, ...(words && kind === wordsGoTo ? { words } : {}), ...more });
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

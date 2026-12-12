/**
 * Member-facing sentences for video engine job notes (mirrors `video/engine/noteWords.ts` and
 * `video/lib/checks/member-words-engine.ts`). Kept inside `exodus/` because `@aicopycoders/exodus` builds and
 * publishes standalone without `video/`; a parity test in `exodus/commands/__tests__/video-job-lines.test.ts` checks
 * every `NOTE_CODES` entry one-to-one against `video/engine/noteWords.ts`.
 */

export interface CliNoteWords {
  readonly title: string;
  readonly text: string;
}

const PRICE = 'this press\'s "at most" price';

const COULD_NOT_MAKE_SURE: CliNoteWords = {
  title: "We could not make sure of everything here.",
  text: "Something here may not be right.",
};

/** Plain member words for every known job note code (`video/engine/leg.ts` `NOTE_CODES`). */
export const CLI_NOTE_WORDS: Readonly<Record<string, CliNoteWords>> = {
  "not-made-past-price": {
    title: "This shot was not made.",
    text: `Making it would have cost more than ${PRICE}.`,
  },
  "redo-skipped-past-price": {
    title: "This shot was not made again.",
    text: `Making it again would have cost more than ${PRICE}, so the film keeps the shot it has, and it may still have a fault.`,
  },
  missing: {
    title: "This shot did not come out.",
    text: "The film waits for it. You can make it again, or cut the film without it.",
  },
  "left-out": {
    title: "This shot was left out.",
    text: "It did not come out, so the film goes on without it.",
  },
  "no-maker": {
    title: "This shot was left out.",
    text: "We cannot make this kind of shot yet.",
  },
  "check-fault-kept": {
    title: "This shot may still have a fault.",
    text: "Each time it was made it may have had a fault, so the film uses the best one.",
  },
  "check-note": COULD_NOT_MAKE_SURE,
  "not-checked": COULD_NOT_MAKE_SURE,
  "step-not-made": {
    title: "A part of the preparation did not come out.",
    text: "The video waits for it.",
  },
  "step-past-price": {
    title: "A part of the preparation was not made.",
    text: `Making it would have cost more than ${PRICE}.`,
  },
  "cut-past-price": {
    title: "The film was not cut.",
    text: `Cutting it would have cost more than ${PRICE}. Your shots are kept.`,
  },
  "cut-not-made": {
    title: "The film did not come out.",
    text: "Your shots are kept. You can cut the film again.",
  },
  "cut-left-out": {
    title: "This shot is not in the film.",
    text: "The cut goes on without it.",
  },
  "billed-past-hold": {
    title: 'This press may have cost more than its "at most" price.',
    text: "A paid service billed one step for more than we set aside for it.",
  },
  "edit-no-music": {
    title: "The film has no music.",
    text: "The music could not be made, so the film is finished without it.",
  },
  "plan-plain": {
    title: "The shots were planned simply.",
    text: "We could not make a plan of the shots that held, so each take says the script's lines in order, with no extra clips.",
  },
  "script-too-long": {
    title: "The script may be too long for its takes.",
    text: "It is filmed as written, so some lines may be said fast or cut short.",
  },
  "script-resumed": {
    title: "The script may not be its last version.",
    text: "The writing stopped before its end, so the film uses the last script it kept. Read it on the sheet before you film.",
  },
  "voice-nearest": {
    title: "A voice may not fit its person.",
    text: "None of your voices fits the person, so the film uses the closest one you have. Add a voice that fits to change it.",
  },
  "take-no-words": {
    title: "This take has no captions.",
    text: "We could not make out its words, so the film shows no captions and no extra clips over it.",
  },
  "audience-as-written": {
    title: "The script may not speak to the right person.",
    text: "We could not decide who their ad is for, so the script is written for your audience words as you typed them.",
  },
  "script-too-short": {
    title: "The script may be too short.",
    text: "It has fewer words than their ad, also after two more tries, so the film may be shorter than theirs.",
  },
  "script-line-noted": {
    title: "This line may need a change.",
    text: "It may say something your product sheet does not back, or it may lack your product's name or the speaker's role. Read it and change it if it is wrong.",
  },
  "script-format-off": {
    title: "The script may not keep to its format.",
    text: "After two more tries it still differs from its format: in its length, in how many people speak, an ask before its last line, or a script that never says your product's name (your brand's, when your product's name is more than 4 words).",
  },
  "script-level-off": {
    title: "The script may not keep to the closeness you picked.",
    text: "After two more tries it still differs from the closeness you picked: in its length, in how many of their words it keeps, an added ask, or how many people speak.",
  },
  "script-checks-unfinished": {
    title: "The script's claims were not all read.",
    text: "We could not finish reading its claims against your product sheet, so a line may say more than your sheet backs.",
  },
};

/**
 * Formats one job note in plain member words, naming the shot or prep step it is about ("This shot was not made."
 * needs it), and falls back to the raw code when a newer server sends an unknown code.
 */
export function jobNoteLine(note: { code: string; item: string }): string {
  const words = Object.hasOwn(CLI_NOTE_WORDS, note.code) ? CLI_NOTE_WORDS[note.code] : undefined;
  if (!words) return `Note: ${note.code} (${note.item}).`;
  return `Note on ${note.item}: ${words.title} ${words.text}`;
}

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
  "cast-adult": {
    title: "The person cast is an adult.",
    text: "Your audience or the ad names young people, and only adults are cast, so the person on screen is 18 or older.",
  },
  "first-voice-unavailable": {
    title: "The opening had no clear voice sample.",
    text: "This take used the voice choice from the opening because the first take had no clear stretch of speech to reuse.",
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
    text: "It may say a deal, launch, or claim your product sheet does not back, use wording your brand avoids, keep a name or detail from their ad, name the wrong container, repeat a line, mention a website you have not listed, or have a wording or grammar slip. Read it and change it if it is wrong.",
  },
  "script-format-off": {
    title: "The script may not keep to its format.",
    text: "After two more tries it still differs from its format: in its length, in how many people speak, an ask before its last line, or a script that never says your product's name (your brand's, when your product's name is more than 4 words).",
  },
  "script-level-off": {
    title: "The script may not keep to what you asked for.",
    text: "After two more tries it still misses something you asked for: your product's name, how your product works, its length, how many of their words it keeps, an added ask, or how many people speak. Read the script on the sheet before you film.",
  },
  "script-checks-unfinished": {
    title: "The script's claims were not all read.",
    text: "We could not finish reading its claims against your product sheet, so a line may say more than your sheet backs.",
  },
};

const NOTE_REASON_WORDS: Readonly<Record<string, string>> = {
  "too-many-speakers":
    "This format films one speaker per take. Swipe an ad with one speaker.",
  "too-many-people":
    "This plan has more people or places than takes, so casting cannot run. Swipe an ad with fewer people or locations.",
  "under-18": "The person cast was under 18. Only adults are cast, so no face was drawn. Redo the step to cast someone else.",
};

/** Plain member words for check faults carried on `check-note` (`video/lib/checks/member-words-shot.ts`, R-F10). */
export const CLI_CHECK_FAULT_WORDS: Readonly<Record<string, CliNoteWords>> = {
  "cut-green": { title: "A green background may still show.", text: "Check the small window around the speaker." },
  "cut-emoji": { title: "An emoji was left out.", text: "The video could not display it." },
  "cut-length": { title: "The runtime differs by more than 5%.", text: "Compare the length with the original ad." },
  "cut-pace": { title: "The cutting pace may differ.", text: "The detected cuts per minute differ from the original by more than 15%." },
  "cut-motion": { title: "Check the movement.", text: "The video has less than 80% of the original motion or looks frozen for at least 3% of the time." },
  "cut-opening": { title: "Check the opening.", text: "Watch the first second for a dark frame, a still picture or a late start to the sound or speech." },
  "cut-text": { title: "Check the on-screen text.", text: "A label or caption may be missing, hard to read or out of time." },
  "cut-product": { title: "Check the product.", text: "A take may show the wrong product, a missing pack or lettering that reads backwards." },
  "cut-continuity": { title: "Check the joins.", text: "A shot may be missing or the people, clothes or room may change." },
  "cut-words": { title: "Check the spoken lines.", text: "A take may skip, change or repeat words." },
  "cut-unverified": { title: "Some checks were inconclusive.", text: "Compare the finished video with the original before using it." },
  "place-car-wrong": {
    title: "The car in the place may look wrong.",
    text: "The picture of the place may show a car whose seats, steering wheel or windshield are in the wrong place.",
  },
  "place-light-wrong": {
    title: "The light in the place picture does not match their ad.",
    text: "The light in the place picture looks different from their ad (for example harder, softer, warmer, cooler or from another side). Look at the place picture before you shoot.",
  },
};

/** Codes whose words say the job waits for the item; true only while the job waits on something missing. */
const WAIT_NOTE_CODES: ReadonlySet<string> = new Set(["step-not-made", "missing"]);

/** The job as the note sees it: its state, and what it waits for (null when it waits for nothing named). */
export type NoteJob = { state: string; wait: { reason: string } | null };

/**
 * A wait note read against the job now: once the job does not wait for the item, the note is history, so it says the
 * job no longer waits. It never claims the item is being made again: the note cannot know.
 */
function noteText(note: { code: string; item: string }, text: string, job: NoteJob | undefined): string {
  if (!job || !WAIT_NOTE_CODES.has(note.code)) return text;
  const { wait } = job;
  // One stop can leave notes on several steps at once, so any note counts while the job waits on something missing.
  const waitingNow = job.state === "waiting" && (wait === null || wait.reason === "missing");
  if (waitingNow) return text;
  return text.replace(/^(The (?:video|film)) waits for it\..*$/, "$1 no longer waits for it.");
}

/**
 * Formats one job note in plain member words, naming the shot or prep step it is about ("This shot was not made."
 * needs it), and falls back to the raw code when a newer server sends an unknown code.
 */
export function jobNoteLine(
  note: { code: string; item: string; reason?: string; faults?: readonly string[] },
  canRetryWrite = false,
  job?: NoteJob,
): string {
  if (note.code === "check-note" && note.faults && note.faults.length > 0) {
    const known = note.faults
      .filter((fault) => Object.hasOwn(CLI_CHECK_FAULT_WORDS, fault))
      .map((fault) => CLI_CHECK_FAULT_WORDS[fault]);
    if (known.length > 0) {
      return `Note on ${note.item}: ${known.map((words) => `${words.title} ${words.text}`).join(" ")}`;
    }
  }
  const words = Object.hasOwn(CLI_NOTE_WORDS, note.code) ? CLI_NOTE_WORDS[note.code] : undefined;
  if (!words) return `Note: ${note.code} (${note.item}).`;
  const line = `Note on ${note.item}: ${words.title} ${noteText(note, words.text, job)}`;
  if (canRetryWrite && note.item === "write" && note.reason === "too-many-speakers") {
    return `${line} This format films one speaker per take. You can try writing the script again on this job.`;
  }
  return note.reason && Object.hasOwn(NOTE_REASON_WORDS, note.reason) ? `${line} ${NOTE_REASON_WORDS[note.reason]}` : line;
}

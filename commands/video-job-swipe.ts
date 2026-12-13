/**
 * Swipe choices for `exodus video job prep`: --audience, --mechanism and --closeness flags so a swipe needs no file,
 * merged with --swipe-file (which still carries actor, style, authority or a segment audience). Closeness is checked
 * before anything is sent, flag and file alike.
 */
import { CLOSENESS_FAULT, CLOSENESS_LEVELS, closenessFault, swipeFileFault } from "./video-job-ad.js";
import { one, type Parsed } from "./video-job-edit.js";

export { CLOSENESS_FAULT, CLOSENESS_LEVELS, closenessFault };

export const SWIPE_USAGE = `    For a swipe (--ad-link, --ad-library, --upload): pass --audience "<who>" (a persona, 1 to 400 characters) and --mechanism "<how our product works>" (1 to 800 characters), plus optional --closeness <mirror|close|retold|same-bones|same-idea> (defaults to mirror). Or put choices in --swipe-file <choices.json> (needed for actor, style, authority or a segment audience); a choice given both ways is refused, and only audience and mechanism are needed:
    {"audience": {"kind": "persona", "words": "Dog owners whose old dog wakes at night"},
     "mechanism": "Calms the gut so the dog sleeps through",
     "closeness": {"levelId": "mirror"},
     "actor": {"pick": "person", "words": "a woman in her 40s at home"},
     "style": {"pick": "real-video"},
     "authority": {"role": "veterinarian", "level": "says-it"}}
    audience kind: segment or persona. actor: {"pick":"actor","typeId":"...","lookId":"..."} or {"pick":"person","words":"..."}. A baby or toddler actor takes an optional "voice" of "own" (default) or "grown-up". style: {"pick":"style","substyleId":"..."} or {"pick":"real-video"}. authority level: says-it, wears-it or is-there.
    A sung swipe keeps its recorded lyric. Leave --script-file out for that job.
    Use --first-take or --cut-without only when job get offers it. Narrated, words-on-screen and sung swipes need every shot.`;

const inRange = (value: string, most: number) => value.trim().length > 0 && value.trim().length <= most;

/** True when any of the three swipe shortcut flags was passed. */
export function hasSwipeFlags(p: Parsed): boolean {
  return p.flags.has("audience") || p.flags.has("mechanism") || p.flags.has("closeness");
}

/** Builds and validates a swipe's choices from flags and/or --swipe-file before any breakdown or quote call. */
export function swipeOf(p: Parsed, readFile: (path: string) => string): Record<string, unknown> | string {
  const audienceFlag = one(p, "audience");
  const mechanismFlag = one(p, "mechanism");
  const closenessFlag = one(p, "closeness");
  const swipeFile = one(p, "swipe-file");

  let fromFile: Record<string, unknown> = {};
  if (swipeFile) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFile(swipeFile));
    } catch (err) {
      return `--swipe-file could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return "--swipe-file holds one JSON object: the swipe's choices.";
    }
    fromFile = parsed as Record<string, unknown>;
  }

  if (audienceFlag !== undefined && fromFile.audience !== undefined) return "--audience is also in --swipe-file: keep one.";
  if (mechanismFlag !== undefined && fromFile.mechanism !== undefined) return "--mechanism is also in --swipe-file: keep one.";
  if (closenessFlag !== undefined && fromFile.closeness !== undefined) return "--closeness is also in --swipe-file: keep one.";

  if (audienceFlag !== undefined && !inRange(audienceFlag, 400)) return "--audience is 1 to 400 characters.";
  if (mechanismFlag !== undefined && !inRange(mechanismFlag, 800)) return "--mechanism is 1 to 800 characters.";
  if (closenessFlag !== undefined && !(CLOSENESS_LEVELS as readonly string[]).includes(closenessFlag)) {
    return CLOSENESS_FAULT;
  }

  // Leave a missing level out so the server can mark its recommended level as the default.
  const merged: Record<string, unknown> = {
    ...fromFile,
    ...(audienceFlag !== undefined ? { audience: { kind: "persona", words: audienceFlag } } : {}),
    ...(mechanismFlag !== undefined ? { mechanism: mechanismFlag } : {}),
    ...(closenessFlag !== undefined ? { closeness: { levelId: closenessFlag } } : {}),
  };

  if (merged.audience === undefined || merged.mechanism === undefined) {
    return 'A swipe needs --audience "<who the ad is for>" and --mechanism "<how our product works>" (or both in --swipe-file).';
  }

  const fault = swipeFileFault(merged);
  return fault ?? merged;
}

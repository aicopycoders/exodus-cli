/**
 * Swipe choices for `exodus video job prep`: --audience, --mechanism, --closeness, --actor / --actor-type+--actor-look,
 * --style, and --authority / --authority-preset+--authority-level flags so a swipe needs no file, merged with
 * --swipe-file (which also carries a segment audience). Every choice is optional and validated before anything is sent.
 */
import { requireLocalPath } from "../lib/read-bytes.js";
import { CLOSENESS_FAULT, CLOSENESS_LEVELS, closenessFault, swipeFileFault } from "./video-job-ad.js";
import { one, type Parsed } from "./video-job-edit.js";

export { CLOSENESS_FAULT, CLOSENESS_LEVELS, closenessFault };

export const AUTHORITY_LEVELS = ["says-it", "wears-it", "is-there"] as const;
const ID_RE = /^[A-Za-z0-9][\w-]*$/;

export const SWIPE_USAGE = `    For a swipe (--ad-link, --top-ad, --competitor-ad, --video-file, --ad-library, --upload): all swipe flags are optional — pass --mechanism "<how our product works>" (1 to 800 characters; omit for no mechanism so the script uses the product's own info/use), --audience "<who>" (a persona, 1 to 400 characters; omit to swipe for your brand primer without forcing a persona), --closeness <mirror|rewrite> (defaults to mirror). Mirror follows the ad line by line. Rewrite uses new lines and examples in the same order on supported versions. Existing close, retold, same-bones and same-idea requests still work. Choose --actor "<who>" (1 to 120 characters) or --actor-type <typeId> --actor-look <lookId>, --style <real-video|substyleId>, and --authority "<role>" or --authority-preset <id> [--authority-level says-it|wears-it|is-there] (defaults to says-it). Or put choices in --swipe-file <choices.json> (also needed for a segment audience); a choice given both ways is refused:
    {"audience": {"kind": "persona", "words": "Dog owners whose old dog wakes at night"},
     "mechanism": "Calms the gut so the dog sleeps through",
     "closeness": {"levelId": "mirror"},
     "actor": {"pick": "person", "words": "a woman in her 40s at home"},
     "style": {"pick": "real-video"},
     "authority": {"role": "veterinarian", "level": "says-it"}}
    audience kind: segment or persona. actor: {"pick":"actor","typeId":"...","lookId":"..."} or {"pick":"person","words":"..."}. style: {"pick":"style","substyleId":"..."} or {"pick":"real-video"}. authority: {"role":"...","level":"..."} or {"preset":"...","level":"..."} (level: says-it, wears-it or is-there).
    A sung swipe keeps its recorded lyric. Leave --script-file out for that job.
    Use --first-take or --cut-without only when job get offers it. Narrated, words-on-screen and sung swipes need every shot.`;

const inRange = (value: string, most: number) => value.trim().length > 0 && value.trim().length <= most;
const isId = (value: string, most: number) => value.length > 0 && value.length <= most && ID_RE.test(value);

/** True when any swipe shortcut flag was passed. */
export function hasSwipeFlags(p: Parsed): boolean {
  return (
    p.flags.has("audience") ||
    p.flags.has("mechanism") ||
    p.flags.has("closeness") ||
    p.flags.has("actor") ||
    p.flags.has("actor-type") ||
    p.flags.has("actor-look") ||
    p.flags.has("style") ||
    p.flags.has("authority") ||
    p.flags.has("authority-preset") ||
    p.flags.has("authority-level")
  );
}

function actorFromFlags(p: Parsed): { value?: Record<string, unknown>; fault?: string } {
  const actorWords = one(p, "actor");
  const actorType = one(p, "actor-type");
  const actorLook = one(p, "actor-look");
  const hasPreset = actorType !== undefined || actorLook !== undefined;
  if (actorWords !== undefined && hasPreset) {
    return { fault: "Use --actor or --actor-type with --actor-look, not both." };
  }
  if (actorWords !== undefined) {
    if (!inRange(actorWords, 120)) return { fault: "--actor is 1 to 120 characters." };
    return { value: { pick: "person", words: actorWords.trim() } };
  }
  if (!hasPreset) return {};
  if (!actorType || !actorLook) {
    return { fault: "--actor-type and --actor-look go together (see exodus video starts picks --format ugc-one-take)." };
  }
  if (!isId(actorType.trim(), 64)) return { fault: "--actor-type must be a valid actor id (1 to 64 letters, digits, _ or -)." };
  if (!isId(actorLook.trim(), 64)) return { fault: "--actor-look must be a valid look id (1 to 64 letters, digits, _ or -)." };
  return { value: { pick: "actor", typeId: actorType.trim(), lookId: actorLook.trim() } };
}

function styleFromFlags(p: Parsed): { value?: Record<string, unknown>; fault?: string } {
  const styleFlag = one(p, "style");
  if (styleFlag === undefined) return {};
  const trimmed = styleFlag.trim();
  if (trimmed === "real-video") return { value: { pick: "real-video" } };
  if (!isId(trimmed, 120)) {
    return { fault: "--style is real-video or a substyle id from exodus video starts picks --format ugc-one-take." };
  }
  return { value: { pick: "style", substyleId: trimmed } };
}

function authorityFromFlags(p: Parsed): { value?: Record<string, unknown>; fault?: string } {
  const roleFlag = one(p, "authority");
  const presetFlag = one(p, "authority-preset");
  const levelFlag = one(p, "authority-level");
  if (roleFlag !== undefined && presetFlag !== undefined) {
    return { fault: "Use --authority or --authority-preset, not both." };
  }
  if (roleFlag === undefined && presetFlag === undefined) {
    if (levelFlag !== undefined) return { fault: "--authority-level goes with --authority or --authority-preset." };
    return {};
  }
  const level = levelFlag ?? "says-it";
  if (!(AUTHORITY_LEVELS as readonly string[]).includes(level)) {
    return { fault: `--authority-level is one of ${AUTHORITY_LEVELS.join(", ")}.` };
  }
  if (roleFlag !== undefined) {
    if (!inRange(roleFlag, 80)) return { fault: "--authority is 1 to 80 characters." };
    return { value: { role: roleFlag.trim(), level } };
  }
  const preset = presetFlag!.trim();
  if (!isId(preset, 64)) return { fault: "--authority-preset must be a valid preset id (1 to 64 letters, digits, _ or -)." };
  return { value: { preset, level } };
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
      parsed = JSON.parse(readFile(requireLocalPath(swipeFile)));
    } catch (err) {
      return `--swipe-file could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return "--swipe-file holds one JSON object: the swipe's choices.";
    }
    fromFile = parsed as Record<string, unknown>;
  }

  const actor = actorFromFlags(p);
  if (actor.fault) return actor.fault;
  const style = styleFromFlags(p);
  if (style.fault) return style.fault;
  const authority = authorityFromFlags(p);
  if (authority.fault) return authority.fault;

  if (audienceFlag !== undefined && fromFile.audience !== undefined) return "--audience is also in --swipe-file: keep one.";
  if (mechanismFlag !== undefined && fromFile.mechanism !== undefined) return "--mechanism is also in --swipe-file: keep one.";
  if (closenessFlag !== undefined && fromFile.closeness !== undefined) return "--closeness is also in --swipe-file: keep one.";
  if (actor.value !== undefined && fromFile.actor !== undefined) return "--actor is also in --swipe-file: keep one.";
  if (style.value !== undefined && fromFile.style !== undefined) return "--style is also in --swipe-file: keep one.";
  if (authority.value !== undefined && fromFile.authority !== undefined) return "--authority is also in --swipe-file: keep one.";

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
    ...(actor.value !== undefined ? { actor: actor.value } : {}),
    ...(style.value !== undefined ? { style: style.value } : {}),
    ...(authority.value !== undefined ? { authority: authority.value } : {}),
  };

  const fault = swipeFileFault(merged);
  return fault ?? merged;
}

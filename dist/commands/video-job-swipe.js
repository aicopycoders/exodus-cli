import { CLOSENESS_FAULT, CLOSENESS_LEVELS, closenessFault, swipeFileFault } from "./video-job-ad.js";
import { one } from "./video-job-edit.js";
export { CLOSENESS_FAULT, CLOSENESS_LEVELS, closenessFault };
export const SWIPE_USAGE = `    For a swipe (--ad-link, --ad-library, --upload): pass --audience "<who>" (a persona, 1 to 400 characters) and --mechanism "<how our product works>" (1 to 800 characters), plus optional --closeness <mirror|close|retold|same-bones|same-idea> (defaults to close). Or put choices in --swipe-file <choices.json> (needed for actor, style, authority or a segment audience); a choice given both ways is refused, and only audience and mechanism are needed:
    {"audience": {"kind": "persona", "words": "Dog owners whose old dog wakes at night"},
     "mechanism": "Calms the gut so the dog sleeps through",
     "closeness": {"levelId": "close"},
     "actor": {"pick": "person", "words": "a woman in her 40s at home"},
     "style": {"pick": "real-video"},
     "authority": {"role": "veterinarian", "level": "says-it"}}
    audience kind: segment or persona. actor: {"pick":"actor","typeId":"...","lookId":"..."} or {"pick":"person","words":"..."}. style: {"pick":"style","substyleId":"..."} or {"pick":"real-video"}. authority level: says-it, wears-it or is-there.`;
const inRange = (value, most) => value.trim().length > 0 && value.trim().length <= most;
export function hasSwipeFlags(p) {
    return p.flags.has("audience") || p.flags.has("mechanism") || p.flags.has("closeness");
}
export function swipeOf(p, readFile) {
    const audienceFlag = one(p, "audience");
    const mechanismFlag = one(p, "mechanism");
    const closenessFlag = one(p, "closeness");
    const swipeFile = one(p, "swipe-file");
    let fromFile = {};
    if (swipeFile) {
        let parsed;
        try {
            parsed = JSON.parse(readFile(swipeFile));
        }
        catch (err) {
            return `--swipe-file could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`;
        }
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
            return "--swipe-file holds one JSON object: the swipe's choices.";
        }
        fromFile = parsed;
    }
    if (audienceFlag !== undefined && fromFile.audience !== undefined)
        return "--audience is also in --swipe-file: keep one.";
    if (mechanismFlag !== undefined && fromFile.mechanism !== undefined)
        return "--mechanism is also in --swipe-file: keep one.";
    if (closenessFlag !== undefined && fromFile.closeness !== undefined)
        return "--closeness is also in --swipe-file: keep one.";
    if (audienceFlag !== undefined && !inRange(audienceFlag, 400))
        return "--audience is 1 to 400 characters.";
    if (mechanismFlag !== undefined && !inRange(mechanismFlag, 800))
        return "--mechanism is 1 to 800 characters.";
    if (closenessFlag !== undefined && !CLOSENESS_LEVELS.includes(closenessFlag)) {
        return CLOSENESS_FAULT;
    }
    const merged = {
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

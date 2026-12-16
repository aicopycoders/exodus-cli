/**
 * `exodus video job edit`: builds the edit body from the CLI flags and the job's current sheet settings
 * (moved out of video-job.ts, COP-632).
 */
import { requireLocalPath } from "../lib/read-bytes.js";
import type { ApiResponse } from "../lib/client.js";
import type { JobView } from "./video-job-lines.js";
import type { VideoDeps } from "./video-job-deps.js";
import { VIDEO_TIER_CLI, notesFault } from "../lib/video-job-flags.js";

export interface Parsed {
  positional: string[];
  flags: Map<string, string[]>;
  bools: Set<string>;
}

export const one = (p: Parsed, name: string): string | undefined => p.flags.get(name)?.at(-1);

/** How the edit treats the pauses inside a take, by today's cut's names (the engine's `EDIT_PAUSES`, copied: the CLI ships on its own). */
const EDIT_PAUSES: readonly string[] = ["keep", "trim", "light", "medium", "hard"];
/** Luke's three caption looks (the engine's `CAPTION_LOOKS`, copied: the CLI ships on its own). */
const EDIT_CAPTION_LOOKS: readonly string[] = ["bubble", "yellow", "purple-box"];
const EDIT_CAPTION_WORDS_MOST = 8;
/** Supported film qualities (matches `video/engine/videoModels.ts` VIDEO_QUALITIES; CLI ships on its own). */
const EDIT_QUALITIES: readonly string[] = ["480p", "720p", "1080p"];

function onOff(p: Parsed, name: string): boolean | undefined | string {
  const value = one(p, name);
  if (value === undefined) return undefined;
  return value === "on" || value === "off" ? value === "on" : `--${name} takes on or off.`;
}

/** `--face <castId>=<faceId>` and `--voice <castId>=<voiceId>`: the pairs, or a usage line. */
function pairs(p: Parsed, name: string, right: string): Array<[string, string]> | string {
  const out: Array<[string, string]> = [];
  for (const flag of p.flags.get(name) ?? []) {
    const [castId, value] = flag.split("=", 2);
    if (!castId || !value) return `--${name} takes <castId>=<${right}>.`;
    out.push([castId, value]);
  }
  return out;
}

const cutNumber = (raw: string) => (/^\d+$/.test(raw) && Number(raw) >= 1 ? Number(raw) : null);

/** `--cut <n>=<action>` and `--safe-cut <n>`: a stopped plan's draft only, the server refuses them on a sheet (#7255). */
function draftCuts(p: Parsed): Array<{ cut: number; action: string } | { cut: number; safe: true }> | string {
  const out: Array<{ cut: number; action: string } | { cut: number; safe: true }> = [];
  for (const flag of p.flags.get("cut") ?? []) {
    const [raw, action] = flag.split(/=(.*)/s, 2);
    const cut = cutNumber(raw);
    if (cut === null || !action?.trim()) return "--cut takes <cut>=<new action>.";
    out.push({ cut, action });
  }
  for (const flag of p.flags.get("safe-cut") ?? []) {
    const cut = cutNumber(flag);
    if (cut === null) return "--safe-cut takes a cut number.";
    out.push({ cut, safe: true });
  }
  return out;
}

export type EditBody = { kind: "body"; edit: Record<string, unknown> } | { kind: "usage"; line: string } | { kind: "refused"; res: ApiResponse<unknown> };

export async function editOf(p: Parsed, jobId: string, version: number, deps: Pick<VideoDeps, "get" | "readFile">, jobPath: string): Promise<EditBody> {
  const usage = (line: string): EditBody => ({ kind: "usage", line });
  const edit: Record<string, unknown> = { version };
  const settings = ["captions", "caption-look", "caption-words", "music", "speed", "pauses", "ending"].filter((name) => p.flags.has(name));
  if (settings.length > 0) {
    // The sheet holds the whole edit settings: the ones not named keep the sheet's value.
    const res = await deps.get(`${jobPath}?jobId=${encodeURIComponent(jobId)}`);
    if (!res.ok) return { kind: "refused", res };
    const now = (res.data as { job?: JobView } | null)?.job?.sheet?.edit;
    if (!now) return usage("The job has no sheet yet.");
    const [captions, music] = [onOff(p, "captions"), onOff(p, "music")];
    for (const value of [captions, music]) if (typeof value === "string") return usage(value);
    const captionLookFlag = one(p, "caption-look");
    if (captionLookFlag !== undefined && !EDIT_CAPTION_LOOKS.includes(captionLookFlag)) return usage(`--caption-look is one of ${EDIT_CAPTION_LOOKS.join(", ")}.`);
    const captionWordsRaw = one(p, "caption-words");
    const captionWordsFlag = captionWordsRaw === undefined ? undefined : Number(captionWordsRaw);
    if (captionWordsRaw !== undefined && (captionWordsRaw.trim() === "" || !Number.isInteger(captionWordsFlag) || captionWordsFlag! < 1 || captionWordsFlag! > EDIT_CAPTION_WORDS_MOST)) {
      return usage(`--caption-words must be a whole number from 1 to ${EDIT_CAPTION_WORDS_MOST}.`);
    }
    const pauses = one(p, "pauses");
    if (pauses !== undefined && !EDIT_PAUSES.includes(pauses)) return usage(`--pauses is one of ${EDIT_PAUSES.join(", ")}.`);
    const speed = one(p, "speed") === undefined ? now.speed : Number(one(p, "speed"));
    if (!Number.isFinite(speed)) return usage("--speed must be a number.");
    const captionLook = captionLookFlag ?? now.captionLook;
    const captionWords = captionWordsFlag ?? now.captionWords;
    edit.edit = {
      captions: captions ?? now.captions,
      ...(captionLook !== undefined ? { captionLook } : {}),
      ...(captionWords !== undefined ? { captionWords } : {}),
      music: music ?? now.music,
      speed,
      pauses: pauses ?? now.pauses,
      ending: one(p, "ending") ?? now.ending,
    };
  }
  if (p.bools.has("clear-notes")) edit.notes = null;
  else if (one(p, "notes") !== undefined) {
    const badNotes = notesFault(one(p, "notes"));
    if (badNotes) return usage(badNotes);
    edit.notes = one(p, "notes");
  }
  const faces = pairs(p, "face", "faceId");
  const voices = pairs(p, "voice", "voiceId");
  if (typeof faces === "string") return usage(faces);
  if (typeof voices === "string") return usage(voices);
  if (faces.length > 0) edit.faces = faces.map(([castId, faceId]) => ({ castId, faceId }));
  if (voices.length > 0) edit.voices = voices.map(([castId, voiceId]) => ({ castId, voiceId }));
  const scriptFile = one(p, "script-file");
  if (scriptFile) {
    try {
      edit.script = JSON.parse(deps.readFile(requireLocalPath(scriptFile))) as unknown;
    } catch (err) {
      return usage(`--script-file could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const cuts = draftCuts(p);
  if (typeof cuts === "string") return usage(cuts);
  if (cuts.length > 0) edit.cuts = cuts;
  const quality = one(p, "quality");
  if (quality !== undefined) {
    if (!EDIT_QUALITIES.includes(quality)) return usage(`--quality is one of ${EDIT_QUALITIES.join(", ")}.`);
    edit.quality = quality;
  }
  const tier = one(p, "tier");
  if (tier !== undefined) {
    if (!(VIDEO_TIER_CLI as readonly string[]).includes(tier)) return usage(`--tier is one of ${VIDEO_TIER_CLI.join(", ")}.`);
    edit.tier = tier;
  }
  if (Object.keys(edit).length === 1) return usage("video job edit needs something to change: --quality, --tier, an edit setting, --notes, --clear-notes, --face, --voice, --script-file, --cut or --safe-cut.");
  return { kind: "body", edit };
}

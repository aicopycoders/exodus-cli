import { boardText } from "./redact-links.js";

// Saved answers and Playbook text can include copied links or settings.
// Use the same fields for the HTTP reply and for both CLI output formats.
export function guideText(value: string) {
  return boardText(value);
}

type Clean = (text: string) => string;
type Entry = {
  entryId?: string; kind?: string; heading: string; body: string; steps: string[]; path: string;
  subcategory?: string; timeSensitive?: boolean; muxPlaybackId?: string | null; callDate?: string | null;
};
type Citation = {
  id: string; documentKey: string; documentTitle: string; date: string; section?: string;
  speakers: string[]; startTimestamp?: string; endTimestamp?: string; excerpt: string; citedText?: string;
};
type Turn = {
  id: string; question: string; answer?: string; status?: string; createdAt?: number; citations?: Citation[];
};
type Release = { version: string; markdown: string };
export type Reply = {
  entries?: Entry[]; history?: Turn[]; hasMore?: boolean; releases?: Release[];
  id?: string; seen?: boolean; path?: string;
};

function optional(value: string | undefined, clean: Clean) {
  return value === undefined ? undefined : clean(value);
}

export function guideEntry(entry: Entry, clean: Clean): Entry {
  return {
    entryId: optional(entry.entryId, clean), kind: optional(entry.kind, clean), heading: clean(entry.heading),
    body: clean(entry.body), steps: entry.steps.map(clean), path: clean(entry.path),
    subcategory: optional(entry.subcategory, clean), timeSensitive: typeof entry.timeSensitive === "boolean" ? entry.timeSensitive : undefined,
    muxPlaybackId: entry.muxPlaybackId === null ? null : optional(entry.muxPlaybackId, clean),
    callDate: entry.callDate === null ? null : optional(entry.callDate, clean),
  };
}

export function guideTurn(turn: Turn, clean: Clean): Turn {
  return {
    id: clean(turn.id), question: clean(turn.question), answer: optional(turn.answer, clean),
    status: optional(turn.status, clean), createdAt: typeof turn.createdAt === "number" ? turn.createdAt : undefined,
    citations: turn.citations?.map(c => ({
      id: clean(c.id), documentKey: clean(c.documentKey), documentTitle: clean(c.documentTitle),
      date: clean(c.date), section: optional(c.section, clean), speakers: c.speakers.map(clean),
      startTimestamp: optional(c.startTimestamp, clean), endTimestamp: optional(c.endTimestamp, clean),
      excerpt: clean(c.excerpt), citedText: optional(c.citedText, clean),
    })),
  };
}

export function guideRelease(release: Release, clean: Clean): Release {
  return { version: clean(release.version), markdown: clean(release.markdown) };
}

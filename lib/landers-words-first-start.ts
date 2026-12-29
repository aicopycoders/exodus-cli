import { brandFlags, brandHelp, selectionFromFlags } from './landers-brand-choices.js';
import { requireLocalPath } from './read-bytes.js';
import { readLocalJson } from './landers-local-file.js';
import { dirname, resolve } from 'node:path';
import { apiPostDashboard } from './client.js';
import { formatBrandFlagHint } from './command-brand.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import { answerFor } from './landers-input.js';

type Flags = Record<string, string | boolean>;
export const wordsFirstSwitches = {
  'words-setup': ['brand', 'template', 'private', 'json'],
  'words-start': [...brandFlags, 'brand', 'setup', 'request-key', 'json'],
  'words-open': ['brand', 'revision', 'json'],
};
export const wordsFirstHelp = `  exodus landers words-setup --brand ID --template ID [--private] [--json]
  exodus landers words-start --brand ID --setup FILE --request-key UUID [--json]
${brandHelp}
  exodus landers words-open PROJECT --brand ID [--revision N] [--json]
The setup JSON takes source, templateId, version (from words-setup), name, fields and optional brandSelection.
Use the field names shown by words-setup. For an image field, use {"file":"photo.jpg"} relative to the setup file.
Starting only prepares the draft. Retry with the same key and unchanged setup if the response is lost.`;

type Question = { label: string; fields: string[]; destination: string; required: boolean; choices?: { value: string; label: string }[]; hint?: string };
type Setup = { templateId: string; source: string; version: string | number; questions: Question[] };
type Started = { sessionId: string; revision: number; jobId: string; status: string };
type Opened = { sessionId: string; revision: number; status: string; document: {
  openings: { label: string; sectionIds: string[] }[];
  sections: { id: string; name: string; omitted: boolean; blocks: ({ kind: 'text'; text: string } | { kind: 'picture'; pictureId: string })[] }[];
  pictures: { id: string; n: number; brief: string; source: string }[]; missingMedia: string[];
} };
function required(flags: Flags, key: string) {
  const v = flags[key];
  if (typeof v !== 'string' || !v.trim()) throw new Error(`Provide --${key} with a value.`);
  return v;
}
async function post<T>(path: string, body: object) {
  const res = await apiPostDashboard<T & { error?: string }>(`/api/v2/landers/words/${path}`, body);
  if (!res.ok || res.data?.error) throw new Error(res.data?.error || `Words-first request failed (HTTP ${res.status}).`);
  return res.data;
}

export async function runWordsFirst(sub: keyof typeof wordsFirstSwitches, flags: Flags, sessionId?: string): Promise<void> {
  const rawBrand = required(flags, 'brand');
  if (sub === 'words-setup') {
    if (flags.private !== undefined && typeof flags.private !== 'boolean') throw new Error('--private does not take a value.');
    const templateId = required(flags, 'template');
    const workspaceId = await resolveBrandWorkspaceId(rawBrand);
    const result = await post<Setup>('setup', { workspaceId, templateId, source: flags.private ? 'private' : 'bundled' });
    console.log(flags.json ? JSON.stringify(result) : [`${result.source} template ${result.templateId} · version ${result.version}`,
      ...result.questions.map(q => `${q.label}${q.required ? ' (required)' : ''}: ${q.fields.join(', ')}${q.choices ? ` [${q.choices.map(c => c.value).join(' | ')}]` : ''}${q.hint ? ` — ${q.hint}` : ''}`)].join('\n'));
    return;
  }
  if (sub === 'words-start') {
    const path = required(flags, 'setup'), requestKey = required(flags, 'request-key');
    const setup = await readLocalJson(path, 1024 * 1024) as (Record<string, unknown> & { fields?: Record<string, unknown> }) | null;
    if (!setup || typeof setup !== 'object' || Array.isArray(setup) || 'requestKey' in setup || 'workspaceId' in setup ||
        !setup.fields || typeof setup.fields !== 'object' || Array.isArray(setup.fields)) throw new Error('Provide a setup object with fields; pass brand and request key separately.');
    for (const [key, value] of Object.entries(setup.fields)) {
      if (typeof value === 'string') continue;
      if (!value || typeof value !== 'object' || !('file' in value) || typeof value.file !== 'string' || !value.file.trim() || Object.keys(value).length !== 1) {
        throw new Error(`Use text or {"file":"path"} for ${key}.`);
      }
      setup.fields[key] = await answerFor({ kind: 'picture', field: key, label: key, upload: { ask: key } }, resolve(dirname(path), requireLocalPath(value.file)));
    }
    const workspaceId = await resolveBrandWorkspaceId(rawBrand);
    const picks = await selectionFromFlags(flags, setup.brandSelection);
    if (picks) setup.brandSelection = picks;
    const result = await post<Started>('start', { ...setup, workspaceId, requestKey });
    console.log(flags.json ? JSON.stringify(result) : `Request ${result.jobId}: ${result.status}\nCheck: exodus landers status ${result.jobId}${formatBrandFlagHint()}\nOpen after completion: exodus landers words-open ${result.sessionId} --brand ${workspaceId} --revision ${result.revision}`);
    return;
  }
  const raw = flags.revision === undefined ? undefined : required(flags, 'revision');
  if (!sessionId || sessionId.startsWith('-') || raw !== undefined && (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < 1)) {
    throw new Error('Provide the Copy First project ID and, if selected, a positive --revision.');
  }
  const workspaceId = await resolveBrandWorkspaceId(rawBrand);
  const result = await post<Opened>('open', { workspaceId, sessionId, ...(raw !== undefined && { revision: Number(raw) }) });
  if (flags.json) { console.log(JSON.stringify(result)); return; }
  const doc = result.document, sections = new Map(doc.sections.map(s => [s.id, s])), pictures = new Map(doc.pictures.map(p => [p.id, p]));
  const lines = [`Manuscript ${result.sessionId} · revision ${result.revision} · ${result.status}`];
  if (result.status === 'prepared') lines.push('Setup saved. No copy yet.');
  for (const opening of doc.openings) {
    lines.push(opening.label);
    for (const id of opening.sectionIds) {
      const section = sections.get(id);
      if (!section || section.omitted) continue;
      lines.push(section.name);
      for (const block of section.blocks) {
        if (block.kind === 'text') lines.push(block.text);
        else { const p = pictures.get(block.pictureId); if (p) lines.push(`Image ${p.n} (${p.source}): ${p.brief}`); }
      }
    }
  }
  console.log([...lines, ...doc.missingMedia].join('\n'));
}

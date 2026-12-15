import { stripVTControlCharacters } from 'node:util';
import { apiGetDashboard, apiPostDashboard, type ApiResponse } from './client.js';

export const librarySwitches = {
  'library-list': ['brand', 'search', 'door', 'winners', 'archived', 'limit', 'cursor', 'json'],
  'library-mark': ['brand', 'winner', 'archived', 'json'],
};
export const libraryHelp = `  exodus landers library-list [--brand ID] [--search TEXT] [--door DOOR] [--winners] [--archived]
      [--limit 1..20] [--cursor CURSOR] [--json]
  exodus landers library-mark PAGE --brand ID (--winner on|off | --archived on|off) [--json]
Lists current saved versions on the active brand. DOOR: template, copy, swipe, upload, edit, iterate or funnel.
Default: unarchived pages, 12 sessions per window. --archived means archived only; --winners works in either view.
A filtered window may be empty. Keep the filters and pass the returned cursor for the next window.
Marks set the state you asked for, even on retry. Archiving hides a page; it does not delete it.`;

type Flags = Record<string, string | boolean>;
type Page = { pageId: string; name: string; versionId: string; sequence: number; winner: boolean; archived: boolean };
type Window = { pages: Page[]; nextCursor: string | null };
type Receipt = { pageId: string; mark: 'winner' | 'archived'; enabled: boolean };
const root = '/api/v2/landers/library';
function result<T>(res: ApiResponse<T & { error?: string }>): T {
  if (!res.ok || res.data?.error) throw new Error(res.data?.error || `Library request failed (HTTP ${res.status}).`);
  return res.data;
}
function text(flags: Flags, key: string) {
  const value = flags[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim()) throw new Error(`--${key} needs a value.`);
  return value;
}

/** The later registrar validates command switches and prints this single result. */
export async function libraryCommand(command: keyof typeof librarySwitches, pageId: string | undefined, flags: Flags): Promise<string> {
  if (command === 'library-list') {
    const params = new URLSearchParams();
    for (const key of ['brand', 'search', 'door', 'limit', 'cursor']) {
      const value = text(flags, key);
      if (value !== undefined) params.set(key === 'brand' ? 'workspaceId' : key, value);
    }
    for (const key of ['winners', 'archived']) {
      if (flags[key] === undefined) continue;
      if (typeof flags[key] !== 'boolean') throw new Error(`--${key} does not take a value.`);
      params.set(key, String(flags[key]));
    }
    const window = result(await apiGetDashboard<Window & { error?: string }>(params.size ? `${root}?${params}` : root));
    if (flags.json) return JSON.stringify(window);
    const lines = window.pages.map(p => {
      const name = stripVTControlCharacters(p.name).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');
      return `${p.pageId}\t${name}\tv${p.sequence} (${p.versionId})\t${p.archived ? 'archived' : 'active'}${p.winner ? ', winner' : ''}`;
    });
    if (!lines.length) lines.push('No matching saved pages in this window.');
    if (window.nextCursor !== null) lines.push(`Next cursor: ${window.nextCursor}`);
    return lines.join('\n');
  }
  const workspaceId = text(flags, 'brand');
  if (!workspaceId || !pageId || pageId.startsWith('-') || (flags.winner === undefined) === (flags.archived === undefined)) {
    throw new Error('Usage: exodus landers library-mark PAGE --brand ID (--winner on|off | --archived on|off)');
  }
  const mark = flags.winner === undefined ? 'archived' : 'winner', state = flags[mark];
  if (state !== 'on' && state !== 'off') throw new Error(`--${mark} requires on or off.`);
  const receipt = result(await apiPostDashboard<Receipt & { error?: string }>(`${root}/mark`, { workspaceId, pageId, mark, enabled: state === 'on' }));
  return flags.json ? JSON.stringify(receipt) : `${receipt.pageId}: ${receipt.mark} ${receipt.enabled ? 'on' : 'off'}.`;
}

import { stripVTControlCharacters } from 'node:util';
import { apiGetDashboard, apiPostDashboard, type ApiResponse } from './client.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';

export const librarySwitches = {
  'library-list': ['brand', 'search', 'door', 'winners', 'archived', 'oldest', 'funnels', 'limit', 'cursor', 'json'],
  'library-rename': ['brand', 'name', 'json'], 'library-delete': ['brand', 'version', 'yes', 'json'],
  'template-rename': ['brand', 'name', 'json'], 'template-delete': ['brand', 'yes', 'json'],
  'library-mark': ['brand', 'winner', 'archived', 'json'],
};
export const libraryHelp = `  exodus landers library-list [--brand ID] [--search TEXT] [--door DOOR] [--winners] [--archived]
      [--funnels] [--oldest] [--limit 1..20] [--cursor CURSOR] [--json]
  exodus landers library-rename PAGE --brand ID --name TEXT [--json]
  exodus landers library-delete PAGE --brand ID --version CURRENT --yes [--json]
  exodus landers template-rename TEMPLATE --brand ID --name TEXT [--json]
  exodus landers template-delete TEMPLATE --brand ID --yes [--json]
  exodus landers library-mark PAGE --brand ID (--winner on|off | --archived on|off) [--json]
Lists current saved versions on the active brand. DOOR: template, copy, swipe, upload, edit, iterate or funnel.
Default: unarchived pages, 12 projects at a time. --archived means archived only; --winners works in either view.
A filtered window may be empty. Keep the filters and pass the returned cursor for the next window.
Marks set the state you asked for, even on retry. Archiving hides a page; it does not delete it.`;

type Flags = Record<string, string | boolean>;
type Page = { pageId: string; parentPageId?: string; name: string; versionId: string; sequence: number; winner: boolean; archived: boolean };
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
    for (const key of ['winners', 'archived', 'oldest', 'funnels']) {
      if (flags[key] === undefined) continue;
      if (typeof flags[key] !== 'boolean') throw new Error(`--${key} does not take a value.`);
      params.set(key, String(flags[key]));
    }
    const window = result(await apiGetDashboard<Window & { error?: string }>(params.size ? `${root}?${params}` : root));
    if (flags.json) return JSON.stringify(window);
    const lines = window.pages.map(p => {
      const name = stripVTControlCharacters(p.name).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');
      return `${p.pageId}\t${name}\tv${p.sequence} (${p.versionId})\t${p.archived ? 'archived' : 'active'}${p.winner ? ', winner' : ''}${p.parentPageId ? `, variation of ${p.parentPageId}` : ''}`;
    });
    if (!lines.length) lines.push('No matching saved pages in this window.');
    if (window.nextCursor !== null) lines.push(`Next cursor: ${window.nextCursor}`);
    return lines.join('\n');
  }
  const workspaceId = text(flags, 'brand');
  if (command !== 'library-mark') {
    if (!workspaceId || !pageId || pageId.startsWith('-')) throw Error('Choose one saved ID and --brand ID.');
    const page = command.startsWith('library-'), removing = command.endsWith('-delete');
    const name = text(flags, 'name')?.trim(), versionId = text(flags, 'version');
    if (!removing && (!name || name.length > 120)) throw Error('Give --name up to 120 characters.');
    if (removing && page && !versionId) throw Error('Use --version with the current version from library-list.');
    if (removing && flags.yes !== true) throw Error(page ? 'Deleting removes this page from funnels too. Confirm with --yes or archive it instead.' : 'Deleting removes the template but keeps its pages. Confirm with --yes.');
    const change = { ...(page ? { pageId } : { templateId: pageId }), ...(removing ? { delete: true, versionId } : { name }) };
    const saved = result(await apiPostDashboard<typeof change & { error?: string }>(`${root}/manage`,
      { workspaceId: await resolveBrandWorkspaceId(workspaceId), change }));
    return flags.json ? JSON.stringify(saved) : `${page ? 'Page' : 'Template'} ${pageId} ${removing ? 'deleted' : 'renamed'}.`;
  }
  if (!workspaceId || !pageId || pageId.startsWith('-') || (flags.winner === undefined) === (flags.archived === undefined)) {
    throw new Error('Usage: exodus landers library-mark PAGE --brand ID (--winner on|off | --archived on|off)');
  }
  const mark = flags.winner === undefined ? 'archived' : 'winner', state = flags[mark];
  if (state !== 'on' && state !== 'off') throw new Error(`--${mark} requires on or off.`);
  const receipt = result(await apiPostDashboard<Receipt & { error?: string }>(`${root}/mark`, { workspaceId, pageId, mark, enabled: state === 'on' }));
  return flags.json ? JSON.stringify(receipt) : `${receipt.pageId}: ${receipt.mark} ${receipt.enabled ? 'on' : 'off'}.`;
}

import { readFirstDraw } from '../../lib/landers-first-draw.js';
import * as api from '../../lib/landers-api.js';
import { apiGetDashboard } from '../../lib/client.js';
import { downloadPage, savedVersion } from '../../lib/landers-download.js';
import { runCheckCommand } from '../../lib/landers-checks.js';
import { restoreVersion } from '../../lib/landers-history.js';
import { outsideLine as one } from '../../lib/outside-text.js';
import { runMultiply } from './multiply.js';
import { option, report, required, type Flags } from './build-actions.js';

export function isVariationCommand(sub: string | undefined): sub is 'variation' | 'iterate' | 'variations' | 'multiply' {
  return sub === 'variation' || sub === 'iterate' || sub === 'variations' || sub === 'multiply';
}

export async function runSavedAction(sub: string, positionals: string[], flags: Flags): Promise<void> {
  const id = positionals[0];
  if (!id || id.startsWith('-')) throw new Error(`Usage: exodus landers ${sub} <${sub === 'status' ? 'job' : 'page'}>`);
  if (sub === 'status') {
    const job = await api.status(id);
    report(job, flags);
    if (flags['fail-on-error'] === true && (job.status === 'failed' || job.status === 'cancelled')) process.exitCode = 1;
    return;
  }
  if (sub === 'versions') {
    if (flags['first-draw'] === true) {
      const version = option(flags, 'version') ?? await savedVersion(id);
      return readFirstDraw(id, version, option(flags, 'file'), option(flags, 'out'), flags.json === true);
    }
    if (flags['first-draw'] !== undefined || flags.version || flags.file || flags.out) throw Error('Use --first-draw to read build review files.');
    const list = await api.versions(id);
    console.log(flags.json ? JSON.stringify(list) : list.versions.map(v => `${Number(v.sequence)}: ${one(v.id)}${v.id === list.currentVersionId ? ' (current)' : ''}`).join('\n') || 'No saved versions.');
    return;
  }
  if (sub === 'pictures') {
    const version = option(flags, 'version') ?? await savedVersion(id);
    const { ok, status, data } = await apiGetDashboard<{ versionId: string; targets: { slot: number; label: string }[] }>(
      `/api/v2/landers/pages/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/pictures`);
    if (!ok) throw new Error(`Pictures are unavailable for this saved version (HTTP ${status}).`);
    console.log(flags.json ? JSON.stringify(data) : data.targets.map(t => `${Number(t.slot)}\t${one(t.label)}`).join('\n') || 'No selectable pictures.');
    return;
  }
  if (sub === 'edit-targets') {
    const version = required(flags, 'version');
    if (flags.variations) {
      if (positionals.length !== 1 || Object.keys(flags).some(k => !['version', 'variations', 'brand', 'json'].includes(k))) {
        throw new Error('Use edit-targets PAGE --version CURRENT --variations [--json].');
      }
      const { ok, status, data } = await apiGetDashboard<{ versionId: string; pictures: { sliceId: string; imageId: string; label: string }[] }>(
        `/api/v2/landers/pages/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/variation-pictures`);
      if (!ok || data?.versionId !== version) throw new Error(`Ordinary Variation pictures are unavailable for this saved version (HTTP ${status}).`);
      console.log(flags.json ? JSON.stringify(data) : data.pictures.map(p => `--picture-section ${one(p.sliceId)} --picture ${one(p.imageId)}\t${one(p.label)}`).join('\n') || 'No supported ordinary Variation pictures.');
      return;
    }
    const { ok, status, data } = await apiGetDashboard<{ versionId: string; sections: {
      section: string | null; label: string; pictures: { slot: number; label: string }[];
    }[] }>(`/api/v2/landers/pages/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/edit-targets`);
    if (!ok) throw new Error(`Editor targets are unavailable for this saved version (HTTP ${status}).`);
    console.log(flags.json ? JSON.stringify(data) : data.sections.flatMap(({ section, label, pictures }) => [
      `${one(section) || '-'}\t${one(label)}`, ...pictures.map(p => `  ${Number(p.slot)}\t${one(p.label)}`),
    ]).join('\n') || 'No selectable sections.');
    return;
  }
  if (sub === 'variation-sections') {
    const version = required(flags, 'version');
    const { ok, status, data } = await apiGetDashboard<{ versionId: string; sections: { id: string; label: string }[]; error?: string }>(
      `/api/v2/landers/pages/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/variation-sections`);
    if (!ok || data.error) throw new Error(data.error || `Landers request failed (HTTP ${status}).`);
    console.log(flags.json ? JSON.stringify(data) : data.sections.map(section => `${one(section.id)}\t${one(section.label)}`).join('\n') || 'No saved sections.');
    return;
  }
  if (sub === 'restore') {
    const version = required(flags, 'version'), head = required(flags, 'expected-head');
    const result = await restoreVersion((await api.context()).workspaceId, id, version, head);
    console.log(flags.json ? JSON.stringify(result) : `Restored ${version} as new version ${result.versionId} on page ${result.pageId}.`);
    return;
  }
  if (isVariationCommand(sub)) return runMultiply(id, flags);
  const { workspaceId } = await api.context();
  if (sub === 'check') {
    console.log(await runCheckCommand(workspaceId, id, flags));
    return;
  }
  const versionId = await savedVersion(id, option(flags, 'version'));
  const result = await downloadPage(workspaceId, id, versionId, option(flags, 'out') ?? '.');
  console.log(flags.json ? JSON.stringify(result) : `Downloaded ${result.file}`);
}

import { brandFlags, brandHelp, selectionFromFlags } from './landers-brand-choices.js';
import { apiGetDashboard, apiPostDashboard, type ApiResponse } from './client.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import {
  AD_IN_FRONT_FLAGS,
  appendCliAdInFrontNote,
  formatCliAdInFrontNote,
  formatCliAdInFrontSummary,
  parseCliAdInFrontFlags,
  resolveCliAd,
} from './landers-ad-in-front.js';

export const funnelSwitches = {
  'funnel-list': ['json'], 'funnel-open': ['json'],
  'funnel-accept': ['hop', 'revision', 'version', 'json'],
  'funnel-start': [...brandFlags, 'brand', 'request-key', 'preset', 'roles', 'name', 'brand-selection', 'ad', 'ad-id', ...AD_IN_FRONT_FLAGS, 'json'],
};
export const funnelHelp = `  exodus landers funnel-list [--json]                  Saved funnels, available presets and custom pages
  exodus landers funnel-start --brand ID --request-key KEY (--preset ID | --roles ROLE,ROLE[,ROLE])
${brandHelp}
      [--name TEXT] [--brand-selection JSON] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc] [--json]
      [--ad-id ID | --ad "LINK OR COPY"]
  exodus landers funnel-open ROUTE [--json]             Current step status, accepted versions, candidates and onward links
  exodus landers funnel-accept ROUTE --hop STEP --revision REV --version VERSION [--json]
      Accept this existing Build version. Does not start a build or spend money.
Start saves a draft on the active brand; it does not buy or build a page. Retry the same choices with the same key.
Use 8–100 letters, digits, underscores or hyphens for KEY. Use the ordered role names from funnel-list.
Brand selection accepts productIds, knowledgeBaseIds, personaId, mechanismId, primer and imageStorageIds; omit for no explicit picks.`;

type Flags = Record<string, string | boolean>;
type Summary = { routeId: string; name: string; revision: number; presetId?: string };
type PageVersion = { pageId: string; versionId: string };
type Hop = { hopId: string; role: string; templateId?: string; position: number; current: {
  status: string; waitingForPrior: boolean; accepted?: PageVersion; candidate?: PageVersion;
  links: Partial<Record<'next' | 'result' | 'decline', PageVersion & { hopId: string; href: string }>>;
} };
type List = { funnels: Summary[]; presets: { id: string; name: string; hops: Pick<Hop, 'role' | 'templateId'>[] }[];
  templates: { id: string; name: string; roles: string[] }[] };
const root = '/api/v2/landers/funnels';
function value(flags: Flags, key: string) {
  const text = flags[key];
  if (text === undefined) return undefined;
  if (typeof text !== 'string' || !text.trim()) throw new Error(`--${key} needs a value.`);
  return text;
}
function result<T>(response: ApiResponse<T & { error?: string }>): T {
  if (!response.ok || response.data?.error) throw new Error(response.data?.error || `Funnel request failed (HTTP ${response.status}).`);
  return response.data;
}

/** The command registry validates switches, then prints the returned single terminal result. */
export async function funnelCommand(command: keyof typeof funnelSwitches, routeId: string | undefined, flags: Flags): Promise<string> {
  if (command === 'funnel-list') {
    const list = result(await apiGetDashboard<List & { error?: string }>(root));
    if (flags.json) return JSON.stringify(list);
    return ['Saved funnels:', ...list.funnels.map(f => `${f.routeId}\t${f.name} (r${f.revision})`), 'Available presets:',
      ...list.presets.map(p => `${p.id}\t${p.name}: ${p.hops.map(h => h.templateId ?? h.role).join(' → ')}`), 'Custom pages and roles:',
      ...list.templates.map(t => `${t.id}\t${t.name}: ${t.roles.join(', ')}`)].join('\n');
  }
  if (command === 'funnel-open') {
    if (!routeId || routeId.startsWith('-')) throw new Error('Usage: exodus landers funnel-open ROUTE [--json]');
    const route = result(await apiGetDashboard<Summary & { hops: Hop[]; error?: string }>(`${root}/${encodeURIComponent(routeId)}`));
    if (flags.json) return JSON.stringify(route);
    return [`${route.name} (${route.routeId}, r${route.revision})`,
      ...route.hops.flatMap(({ position, role, templateId, hopId, current }) => {
        const { status, waitingForPrior, accepted, candidate, links } = current;
        const lines = [`${position + 1}. ${role}: ${templateId ?? (role === 'page' ? 'uploaded' : 'no template selected')} (${hopId}) — ${status}${waitingForPrior ? '; waiting for the previous page' : ''}`];
        if (accepted) lines.push(`   Accepted: page ${accepted.pageId}, version ${accepted.versionId}`);
        if (candidate && candidate.versionId !== accepted?.versionId) lines.push(`   Candidate: page ${candidate.pageId}, version ${candidate.versionId}`);
        for (const [edge, target] of Object.entries(links)) {
          lines.push(`   ${edge} → step ${target.hopId}, page ${target.pageId}, version ${target.versionId}: ${target.href}`);
        }
        return lines;
      })].join('\n');
  }
  if (command === 'funnel-accept') {
    const hopId = value(flags, 'hop'), rev = value(flags, 'revision'), versionId = value(flags, 'version');
    const revision = Number(rev);
    if (!routeId || routeId.startsWith('-') || !hopId || !versionId || !rev || !/^[1-9]\d*$/.test(rev) || !Number.isSafeInteger(revision))
      throw new Error('Usage: exodus landers funnel-accept ROUTE --hop STEP --revision REV --version VERSION [--json]');
    const accepted = result(await apiPostDashboard<{ routeId: string; hopId: string; revision: number; versionId: string; error?: string }>(
      `${root}/${encodeURIComponent(routeId)}/accept`, { hopId, revision, versionId }));
    if (accepted?.routeId !== routeId || accepted.hopId !== hopId || accepted.revision !== revision || accepted.versionId !== versionId)
      throw new Error('Acceptance was not confirmed. Retry only the same funnel, step, revision and version.');
    return flags.json ? JSON.stringify({ routeId, hopId, revision, versionId }) : `Accepted version ${versionId} for step ${hopId} of funnel ${routeId} (r${revision}).`;
  }
  const rawBrand = value(flags, 'brand'), requestKey = value(flags, 'request-key');
  const presetId = value(flags, 'preset'), roles = value(flags, 'roles')?.split(',').map(role => role.trim());
  if (!rawBrand || !requestKey || Boolean(presetId) === Boolean(roles)) {
    throw new Error('Provide --brand and --request-key and choose either --preset or --roles. See exodus landers --help.');
  }
  const workspaceId = await resolveBrandWorkspaceId(rawBrand);
  const selection = value(flags, 'brand-selection');
  let brandSelection: unknown = await selectionFromFlags(flags, selection);
  if (selection !== undefined) {
    try { brandSelection = JSON.parse(selection); } catch { throw new Error('--brand-selection must be a JSON object.'); }
  }
  const adInFront = parseCliAdInFrontFlags(flags);
  const ad = await resolveCliAd(flags, workspaceId);
  if (ad) {
    if (selection && (!brandSelection || typeof brandSelection !== 'object' || Array.isArray(brandSelection))) throw Error('--brand-selection must be a JSON object.');
    brandSelection = { ...(brandSelection ?? {}), adInFront: ad };
  }
  const draft = result(await apiPostDashboard<{ routeId: string; error?: string }>(root + '/start', {
    workspaceId, requestKey, name: value(flags, 'name'), presetId, roles, brandSelection,
  }));
  if (!adInFront) {
    return flags.json ? JSON.stringify(draft) : `Saved funnel ${draft.routeId}. No pages were built.`;
  }

  const adNote = formatCliAdInFrontNote(adInFront);
  type SavedDraftShape = {
    name: string;
    concept: string;
    copyDirection: string;
    endpoint?: { kind: string; url: string };
    hops: Record<string, unknown>[];
  };
  let savedRevision: number | undefined;
  try {
    const progress = result(await apiPostDashboard<{ revision?: number; draft?: SavedDraftShape; error?: string }>(
      root + '/progress',
      { workspaceId, routeId: draft.routeId, expectedRevision: 1 },
    ));
    if (!progress.draft) {
      throw new Error('Funnel draft could not be loaded.');
    }
    const existingDirection = progress.draft.copyDirection ?? '';
    const updatedDirection = existingDirection.includes(adNote)
      ? existingDirection
      : (appendCliAdInFrontNote(existingDirection, adInFront) ?? adNote);
    if (updatedDirection !== existingDirection) {
      const saved = result(await apiPostDashboard<{ revision?: number; error?: string }>(
        root + '/save',
        {
          workspaceId,
          routeId: draft.routeId,
          expectedRevision: progress.revision ?? 1,
          draft: { ...progress.draft, copyDirection: updatedDirection },
        },
      ));
      savedRevision = saved.revision;
    } else {
      savedRevision = progress.revision;
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Funnel ${draft.routeId} was created, but attaching Ad in Front failed: ${reason}`);
  }

  if (flags.json) {
    return JSON.stringify({
      ...draft,
      adInFront,
      copyDirection: adNote,
      ...(savedRevision !== undefined ? { revision: savedRevision } : {}),
    });
  }
  return [
    `Saved funnel ${draft.routeId}. No pages were built.`,
    `Ad in Front attached to funnel copy direction: ${formatCliAdInFrontSummary(adInFront)}`,
  ].join('\n');
}

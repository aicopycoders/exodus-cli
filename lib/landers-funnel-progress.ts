import { readLocalText } from './landers-local-file.js';
import { apiPostDashboard } from './client.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import type { Job } from './landers-api.js';
import { MODEL_OVERRIDE_FLAGS, parseCliModelOverrides } from './landers-model-flags.js';

const scope = ['brand', 'revision', 'json'];
export const funnelProgressSwitches = {
  'funnel-progress': scope, 'funnel-save': [...scope, 'draft', 'sends-to', 'offer-url'],
  'funnel-build': [...scope, 'hop', 'pins', 'request-key', 'yes', 'max-spend', 'wait', 'timeout', ...MODEL_OVERRIDE_FLAGS],
  'funnel-adopt': [...scope, 'hop', 'pins', 'version', 'page'],
  'funnel-replay': [...scope, 'hop', 'version', 'from'],
};
export const funnelProgressHelp = `  exodus landers funnel-progress ROUTE --brand ID --revision N [--json]
  exodus landers funnel-save ROUTE --brand ID --revision N --draft FILE [--sends-to vsl|pdp|checkout|quiz --offer-url LINK] [--json]
  exodus landers funnel-build ROUTE --brand ID --revision N --hop H --pins JSON --request-key UUID --yes --max-spend USD [--json]
  exodus landers funnel-adopt ROUTE --brand ID --revision N --hop H --pins JSON --page P --version V [--json]
  exodus landers funnel-replay ROUTE --brand ID --revision N --hop H --version V [--from JSON] [--json]
Edit the draft object from funnel-progress, keeping IDs on retained steps. fields lists the current template's inputs.
If a save response is lost, reopen the route for its revision and compare funnel-progress's saved draft before changing it again.
Use that step's exact pins object. A lost build response is safe to resume with the same UUID and original pins; do not rotate it.
Before adopting an upsell or downsell, mark Yes with data-route-target="endpoint" and No thanks with data-route-target="next".
Yes keeps its checkout address; only No thanks goes to the decline step or, if none, the next step.
Adopt an uploaded result after accepting the quiz. Changing the accepted quiz clears the result.
Replay reads actual approved controls without opening them. To follow a step supply --from '{"hopId":"…","versionId":"…","linkRevision":1,"edge":"next"}' (next, result or decline).`;

type Flags = Record<string, string | boolean>;
type BuildOrder = { kind: 'funnel-build'; workspaceId: string; routeId: string; expectedRevision: number; hopId: string; pins: unknown; requestKey: string };
type Approval = (order: BuildOrder, flags: Flags, guided: false) => Promise<Job | undefined>;
function value(flags: Flags, key: string) {
  const s = flags[key];
  if (typeof s !== 'string' || !s.trim()) throw Error(`Provide --${key} with a value.`);
  return s;
}
function jsonObject(text: string, label: string): unknown {
  try {
    const result: unknown = JSON.parse(text);
    if (result && typeof result === 'object' && !Array.isArray(result)) return result;
  } catch { /* Report the member-facing input, not the file's contents. */ }
  throw Error(`${label} must contain a JSON object.`);
}

/** Pass the registry's native approval routine: it quotes via /quote, requires --yes and a cap, then calls /start. */
export async function funnelProgressCommand(command: keyof typeof funnelProgressSwitches, routeId: string | undefined, flags: Flags, approve: Approval) {
  if (!routeId || routeId.startsWith('-')) throw Error(`Provide the saved route ID after ${command}.`);
  const rawRevision = value(flags, 'revision'), expectedRevision = Number(rawRevision);
  if (!/^[1-9]\d*$/.test(rawRevision) || !Number.isSafeInteger(expectedRevision)) throw Error('--revision needs a positive whole number.');
  const rawBrand = value(flags, 'brand');
  const workspaceId = await resolveBrandWorkspaceId(rawBrand);
  const base = { workspaceId, routeId, expectedRevision };
  const op = command.slice('funnel-'.length);
  let body: object = base;
  if (command === 'funnel-save') {
    const draft = jsonObject(await readLocalText(value(flags, 'draft'), 1024 * 1024), '--draft') as Record<string, unknown>;
    if (flags['sends-to'] !== undefined || flags['offer-url'] !== undefined) {
      const kind = value(flags, 'sends-to');
      if (!['vsl', 'pdp', 'checkout', 'quiz'].includes(kind)) throw Error('--sends-to takes vsl, pdp, checkout or quiz.');
      draft.endpoint = { kind, url: value(flags, 'offer-url') };
    }
    body = { ...base, draft };
  }
  if (command === 'funnel-replay') body = { ...base, hopId: value(flags, 'hop'), versionId: value(flags, 'version'),
    ...(flags.from !== undefined && { from: jsonObject(value(flags, 'from'), '--from') }) };
  if (command === 'funnel-build' || command === 'funnel-adopt') {
    const pinned = { ...base, hopId: value(flags, 'hop'), pins: jsonObject(value(flags, 'pins'), '--pins') };
    if (command === 'funnel-build') {
      const requestKey = value(flags, 'request-key');
      const modelOverrides = parseCliModelOverrides(flags);
      const job = await approve({ ...pinned, kind: 'funnel-build', requestKey, ...modelOverrides }, flags, false);
      if (!job) throw Error('No funnel build started.');
      return flags.json ? JSON.stringify(job) : `Request ${job.jobId}: ${job.status}${job.versionId ? ` (version ${job.versionId})` : ''}`;
    }
    body = { ...pinned, versionId: value(flags, 'version'), adoptPageId: value(flags, 'page') };
  }
  const result = await apiPostDashboard<{ error?: string }>(`/api/v2/landers/funnels/${op}`, body);
  if (!result.ok || result.data?.error) throw Error(result.data?.error || `Funnel request failed (HTTP ${result.status}).`);
  return JSON.stringify(result.data, null, flags.json ? undefined : 2);
}

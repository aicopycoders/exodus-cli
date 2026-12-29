import { apiPostDashboard } from './client.js';
import { parseCliModelOverrides } from './landers-model-flags.js';
import { context, follow } from './landers-api.js';

/** The most one chat edit proposal can charge; the dashboard's chatProposalCapMicros (lockstep test in landers.test.ts). */
export const CHAT_EDIT_CAP_MICROS = 1_500_000;

export const chatEditSwitches = {
  edit: ['image-model', 'version', 'style', 'aim', 'section', 'slot', 'max-spend', 'yes', 'json'], 'edit-review': ['version', 'proposal', 'json'],
  'edit-apply': ['version', 'proposal', 'review', 'as-variation', 'confirm-pictures', 'max-spend', 'yes', 'json'], 'edit-dismiss': ['version', 'proposal', 'review', 'json'],
};
export const chatEditHelp = `  exodus landers edit PAGE --version V "instruction" [--aim page | --section ID | --slot N] [--yes --max-spend USD] [--json]
  exodus landers edit-review PAGE --version V --proposal REQUEST [--json]
  exodus landers edit-apply PAGE --version V --proposal REQUEST --review CODE [--as-variation] [--confirm-pictures --max-spend USD --yes] [--json]
  exodus landers edit-dismiss PAGE --version V --proposal REQUEST --review CODE [--json]`;
type Reply = { jobId?: string; proposalJobId?: string; versionId?: string; pageId?: string; status?: string; review?: string; before?: string; after?: string; note?: string; decision?: string; error?: string };
type PictureQuote = { maxCostMicros: number; pictures: { sliceId: string; imageId: string; instruction: string; style: string }[] };
const digest = /^[a-f0-9]{64}$/;

export async function chatEditCommand(command: keyof typeof chatEditSwitches, args: string[], flags: Record<string, string | boolean>,
  micros: (value: string) => number, usd: (micros: number) => string) {
  const value = (key: string) => { const v = flags[key]; if (typeof v !== 'string' || !v.trim()) throw Error(`Provide --${key}.`); return v; };
  if (command === 'edit' && flags.style !== undefined) throw Error('You can’t switch styles on a saved page with edit. Use --style with build to make a new page.');
  const positional = args.filter((v, i) => !v.startsWith('--') && !(i && args[i-1]!.startsWith('--') && args[i-1] !== '--json' && args[i-1] !== '--yes'));
  if (positional.length !== (command === 'edit' ? 2 : 1) || args[0] !== positional[0]) throw Error(chatEditHelp);
  const pageId = positional[0]!, versionId = value('version');
  let workspaceId: string | undefined;
  const request = async (options: object) => {
    workspaceId ??= (await context()).workspaceId;
    const res = await apiPostDashboard<Reply & { pictureQuote?: PictureQuote; summary?: string }>('/api/v2/landers/chat-edit', { workspaceId, pageId, versionId, ...options });
    if (!res.ok || !res.data || res.data.error) throw Error(res.data?.error ?? `Landers request failed (HTTP ${res.status}).`);
    return res.data;
  };
  let proposalJobId: string;
  if (command === 'edit') {
    const aim = flags.aim !== undefined ? value('aim') : undefined;
    if (aim !== undefined && aim !== 'page') throw Error('Use --aim page to aim at the whole page.');
    if ([aim, flags.section, flags.slot].filter(v => v !== undefined).length > 1) throw Error('Choose one of --aim page, --section ID or --slot N.');
    const section = flags.section !== undefined ? value('section') : undefined;
    const slot = flags.slot !== undefined ? value('slot') : undefined;
    if (slot && !/^[1-9]\d{0,2}$|^1000$/.test(slot)) throw Error('Choose a numbered image from edit-targets.');
    if ((flags['max-spend'] !== undefined) !== (flags.yes === true)) throw Error('For live writing, provide both --yes and --max-spend USD.');
    if (flags.yes !== true) {
      const cap = usd(CHAT_EDIT_CAP_MICROS);
      const message = `This edit costs up to ${cap} USD on your own AI key; you pay the actual cost. Nothing started.\nRun it again with --yes --max-spend ${cap.slice(1)} to write the proposal.`;
      if (flags.json === true) {
        return JSON.stringify({ ok: false, started: false, maxCostMicros: CHAT_EDIT_CAP_MICROS, currency: 'USD', message });
      }
      return message;
    }
    const maxCostMicros = micros(value('max-spend'));
    const result = await request({ operation: 'propose', ...parseCliModelOverrides(flags), instruction: positional[1], aim, section, slot: slot ? Number(slot) : undefined, maxCostMicros });
    if (!result.jobId) throw Error('The proposal was not confirmed. Repeat the unchanged edit command.');
    proposalJobId = result.jobId;
    await follow(proposalJobId);
  } else proposalJobId = value('proposal');
  if (command === 'edit-apply' || command === 'edit-dismiss') {
    const review = value('review');
    if (!digest.test(review)) throw Error('Read the full proposal and use its review code.');
    let operation = command === 'edit-apply' ? 'apply' : 'dismiss';
    let maxSpendMicros: number | undefined;
    if (flags['confirm-pictures'] !== undefined || flags['max-spend'] !== undefined || flags.yes !== undefined) {
      if (command !== 'edit-apply' || flags['confirm-pictures'] !== true || flags.yes !== true || flags['max-spend'] === undefined)
        throw Error('To confirm the reviewed image order, provide --confirm-pictures --max-spend USD --yes.');
      operation = 'confirm-pictures';
      maxSpendMicros = micros(value('max-spend'));
    }
    if (flags['as-variation'] !== undefined && flags['as-variation'] !== true) throw Error('Use --as-variation without a value.');
    const asVariation = flags['as-variation'] === true;
    const decision = await request({ operation, proposalJobId, review, maxSpendMicros, ...(asVariation && { asVariation }) });
    if (command === 'edit-dismiss') {
      if (decision.proposalJobId !== proposalJobId || decision.status !== 'dismissed') throw Error('Dismissal was not confirmed.');
      return flags.json ? JSON.stringify(decision) : `Dismissed proposal ${proposalJobId}. No version was saved.`;
    }
    if (!decision.jobId) throw Error('Apply was not confirmed. Repeat the unchanged decision.');
    const job = await follow(decision.jobId);
    if (!job.pageId || (asVariation ? job.pageId === pageId : job.pageId !== pageId) || !job.versionId || job.versionId === versionId)
      throw Error('The saved version could not be confirmed.');
    return flags.json ? JSON.stringify({ pageId: job.pageId, versionId: job.versionId, proposalJobId, jobId: decision.jobId }) :
      asVariation ? `Saved version ${job.pageId}, version ${job.versionId}. Original page unchanged.` : `Saved version ${job.versionId} on page ${pageId}.`;
  }
  const shown = await request({ operation: 'review', proposalJobId });
  if (shown.proposalJobId !== proposalJobId || shown.versionId !== versionId || shown.pageId !== pageId || !shown.decision && !digest.test(shown.review ?? '')) throw Error('Could not confirm the review of this saved version.');
  if (flags.json) return JSON.stringify(shown);
  const safe = (s: string) => s.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '');
  const passages = shown.note ?? `Before:\n${safe(shown.before!)}\n\nAfter:\n${safe(shown.after!)}`;
  const target = `${pageId} --version ${versionId} --proposal ${proposalJobId} --review ${shown.review}`;
  const quote = shown.pictureQuote;
  const pictures = quote ? `\n\n${safe(shown.summary ?? '')}\nImages:\n` +
    quote.pictures.map(p => `${safe(p.sliceId)} · ${safe(p.imageId)} (${safe(p.style)}): ${safe(p.instruction)}`).join('\n') +
    `\nImage spending limit: ${usd(quote.maxCostMicros)} USD.` : '';
  const consent = quote ? ` --confirm-pictures --max-spend ${usd(quote.maxCostMicros).slice(1)} --yes` : '';
  return `Proposal ${proposalJobId}\n${passages}${pictures}\n\n` + (shown.decision ? `Already ${shown.decision}.` :
    `Nothing applied. Choose one:\nexodus landers edit-apply ${target}${consent}\nexodus landers edit-apply ${target} --as-variation${consent}\nexodus landers edit-dismiss ${target}`);
}

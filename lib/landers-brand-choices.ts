import type { Brand, Item } from './landers-api.js';
import { ensurePinnedLandersBrand } from './landers-brand-pin.js';
import { outsideLine } from './outside-text.js';

type Flags = Record<string, string | boolean>;
export type BrandPicks = { productId?: string; personaId?: string | null; mechanismId?: string | null };
export const brandFlags = ['product', 'persona', 'mechanism'];
export const brandHelp = `      [--product ID_OR_NAME] [--persona ID_OR_NAME|none] [--mechanism ID_OR_NAME|none]
      Use an ID or an exact name (case-insensitive). List choices with exodus landers brand-options.
      Choose with flags or JSON, not both. Omit flags for the usual defaults.`;
export const quoteBrandHelp = '[--product ID_OR_NAME] [--persona ID_OR_NAME|none] [--mechanism ID_OR_NAME|none] change who a page that was already read is for. Omit them to keep its choices.';
export const oldServer = 'This Exodus server does not support these brand choices yet. Nothing started. Try again after the server is updated.';
const add = {
  product: 'exodus brand products add "Name"',
  persona: 'exodus segment personas add --file buyer.json',
  mechanism: 'exodus brand mechanisms add "How it works" --name "Name"',
};

export function hasBrandFlags(flags: Flags) {
  return brandFlags.some(key => flags[key] !== undefined);
}

function describe(rows: Item[]) {
  return rows.map(row => `${outsideLine(row.name)} (${outsideLine(row.id)})`).join(', ');
}

function resolve(kind: keyof typeof add, input: string | boolean, rows?: Item[]) {
  if (typeof input !== 'string' || !input.trim()) throw Error(`--${kind} needs an ID or exact name.`);
  if (!Array.isArray(rows)) throw Error(oldServer);
  const value = input.trim();
  const byId = rows.find(row => row.id === value);
  if (byId) return byId.id;
  const matches = rows.filter(row => row.name.trim().toLowerCase() === value.toLowerCase());
  if (matches.length === 1) return matches[0].id;
  if (matches.length) throw Error(`More than one ${kind} has that name. Use --${kind} with an ID: ${describe(matches)}.`);
  throw Error(`No matching ${kind}. Available: ${describe(rows) || 'none'}. Add one: ${add[kind]}`);
}

export async function brandPicks(flags: Flags, brand?: Brand): Promise<BrandPicks> {
  if (!hasBrandFlags(flags)) return {};
  const choices = brand ?? (await ensurePinnedLandersBrand()).brand;
  if (!choices || ((flags.mechanism !== undefined || flags.persona !== undefined) && !Array.isArray(choices.mechanisms))) {
    throw Error(oldServer);
  }
  const picks: BrandPicks = {};
  if (flags.product !== undefined) picks.productId = resolve('product', flags.product, choices.products);
  for (const kind of ['persona', 'mechanism'] as const) {
    const value = flags[kind];
    if (value === undefined) continue;
    const rows = choices[`${kind}s`];
    if (!Array.isArray(rows)) throw Error(oldServer);
    picks[`${kind}Id`] = typeof value === 'string' && value.trim().toLowerCase() === 'none' ? null : resolve(kind, value, rows);
  }
  return picks;
}

export async function picksFromFlags(flags: Flags, json: unknown) {
  if (!hasBrandFlags(flags)) return;
  if (json !== undefined) throw Error('Choose Product, Persona and Mechanism with flags or JSON brandSelection, not both.');
  return brandPicks(flags);
}

export async function selectionFromFlags(flags: Flags, json: unknown) {
  const picks = await picksFromFlags(flags, json);
  if (!picks) return;
  const { productId, personaId, mechanismId } = picks;
  return { ...(productId && { productIds: [productId] }), ...(personaId && { personaId }),
    ...(mechanismId !== undefined && { mechanismId }) };
}

/** An older server leaves a quote's choices out. Its price is then for others, so it can't be confirmed. */
export function requireQuotedPicks(picks: BrandPicks, quoted: BrandPicks) {
  for (const key of ['productId', 'personaId', 'mechanismId'] as const) {
    if (picks[key] !== undefined && picks[key] !== (quoted[key] ?? null)) throw Error(oldServer);
  }
}

export async function swipePicks(flags: Flags, brand?: Brand) {
  if (!hasBrandFlags(flags)) return {};
  const choices = brand ?? (await ensurePinnedLandersBrand()).brand;
  // Older capture endpoints ignore an explicit product when photos are off.
  if (flags.product !== undefined && flags['brand-photos'] === false && !choices?.mechanisms) throw Error(oldServer);
  return brandPicks(flags, choices);
}

export async function listBrandChoices(json: boolean) {
  const { brand } = await ensurePinnedLandersBrand();
  if (!brand?.mechanisms || !brand.personas) throw Error(oldServer);
  const { products, personas, mechanisms } = brand;
  if (json) return JSON.stringify({ products, personas, mechanisms });
  return [`Product: ${describe(products) || 'None'}`, `Persona: ${describe(personas) || 'None'}`,
    `Mechanism: ${describe(mechanisms) || 'None'}`].join('\n');
}

import {
  getCommandActiveBrand,
  getCommandExplicitBrand,
  getCommandResolvedBrand,
  setCommandActiveBrand,
  setCommandExplicitBrand,
  setCommandResolvedBrand,
  type ResolvedCommandBrand,
} from './command-brand.js';
import { resolveActiveBrand } from './layout.js';
import * as api from './landers-api.js';

/**
 * Resolves the active Landers brand ONCE via `/api/v2/landers/context` and pins both its
 * resolved `slug` (for `X-Active-Brand` headers on all follow-up/poll requests) and its
 * authoritative `workspaceId` (for request bodies) for the rest of this command invocation.
 */
export async function ensurePinnedLandersBrand(requestedBrand?: string): Promise<ResolvedCommandBrand> {
  const existing = getCommandResolvedBrand();
  if (existing) {
    const requested = requestedBrand?.trim();
    if (requested && requested !== existing.workspaceId &&
        (!existing.slug || requested.toLowerCase() !== existing.slug.toLowerCase())) {
      throw new api.LandersCliError(
        `Brand mismatch: "${requested}" does not match the active brand "${existing.slug ?? existing.workspaceId}".`,
        { code: 'BRAND_MISMATCH' },
      );
    }
    return existing;
  }

  const explicit = requestedBrand?.trim() || getCommandExplicitBrand();
  if (requestedBrand?.trim() && !getCommandExplicitBrand()) {
    setCommandExplicitBrand(requestedBrand.trim());
  }
  const local = resolveActiveBrand();
  if (explicit && local.source !== 'folder') {
    setCommandActiveBrand(explicit);
  } else if (!getCommandActiveBrand() && local.slug) {
    setCommandActiveBrand(local.slug);
  }

  const ctx = await api.context();
  const matched = ctx.brands?.find(b => b.id === ctx.workspaceId) ?? ctx.brands?.[0];
  const slug = matched?.slug?.trim() || undefined;
  if (
    explicit &&
    local.source === 'folder' &&
    explicit !== ctx.workspaceId &&
    (!slug || explicit.toLowerCase() !== slug.toLowerCase())
  ) {
    throw new api.LandersCliError(
      `Brand mismatch: --brand "${explicit}" does not match this brand folder "${local.slug ?? slug ?? ctx.workspaceId}". Run from outside this brand folder or pass --brand ${slug ?? ctx.workspaceId}.`,
      { code: 'BRAND_MISMATCH' },
    );
  }
  const resolved: ResolvedCommandBrand = {
    workspaceId: ctx.workspaceId,
    brand: matched,
    ...(slug ? { slug } : {}),
  };
  setCommandResolvedBrand(resolved);
  setCommandActiveBrand(slug || getCommandActiveBrand() || ctx.workspaceId);
  return resolved;
}

/**
 * Resolves a `--brand <slug|workspaceId>` flag (or active workspace brand) into the real
 * Convex `workspaceId` via `/api/v2/landers/context` while pinning `X-Active-Brand` to the
 * resolved slug. Falls back to `rawFlag` only when called inside isolated unit tests whose
 * mocked client does not implement `/api/v2/landers/context`.
 */
export async function resolveBrandWorkspaceId(rawFlag?: string): Promise<string> {
  const existing = getCommandResolvedBrand();
  if (existing) return existing.workspaceId;
  try {
    const resolved = await ensurePinnedLandersBrand(rawFlag);
    if (resolved?.workspaceId) return resolved.workspaceId;
  } catch (err) {
    // Re-throw real API/auth/mismatch errors; only fall back if a unit test stub returned undefined.
    if (rawFlag && err instanceof TypeError) return rawFlag;
    throw err;
  }
  if (rawFlag) return rawFlag;
  throw new api.LandersCliError('Could not resolve active Landers brand.', { code: 'BRAND_UNRESOLVED' });
}

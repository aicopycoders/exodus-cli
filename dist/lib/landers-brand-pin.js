import { getCommandActiveBrand, getCommandExplicitBrand, getCommandResolvedBrand, setCommandActiveBrand, setCommandExplicitBrand, setCommandResolvedBrand, } from './command-brand.js';
import { resolveActiveBrand } from './layout.js';
import * as api from './landers-api.js';
export async function ensurePinnedLandersBrand(requestedBrand) {
    const existing = getCommandResolvedBrand();
    if (existing) {
        const requested = requestedBrand?.trim();
        if (requested && requested !== existing.workspaceId &&
            (!existing.slug || requested.toLowerCase() !== existing.slug.toLowerCase())) {
            throw new api.LandersCliError(`Brand mismatch: "${requested}" does not match the active brand "${existing.slug ?? existing.workspaceId}".`, { code: 'BRAND_MISMATCH' });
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
    }
    else if (!getCommandActiveBrand() && local.slug) {
        setCommandActiveBrand(local.slug);
    }
    const ctx = await api.context();
    const matched = ctx.brands?.find(b => b.id === ctx.workspaceId) ?? ctx.brands?.[0];
    const slug = matched?.slug?.trim() || undefined;
    if (explicit &&
        local.source === 'folder' &&
        explicit !== ctx.workspaceId &&
        (!slug || explicit.toLowerCase() !== slug.toLowerCase())) {
        throw new api.LandersCliError(`Brand mismatch: --brand "${explicit}" does not match this brand folder "${local.slug ?? slug ?? ctx.workspaceId}". Run from outside this brand folder or pass --brand ${slug ?? ctx.workspaceId}.`, { code: 'BRAND_MISMATCH' });
    }
    const resolved = {
        workspaceId: ctx.workspaceId,
        brand: matched,
        ...(slug ? { slug } : {}),
    };
    setCommandResolvedBrand(resolved);
    setCommandActiveBrand(slug || getCommandActiveBrand() || ctx.workspaceId);
    return resolved;
}
export async function resolveBrandWorkspaceId(rawFlag) {
    const existing = getCommandResolvedBrand();
    if (existing)
        return existing.workspaceId;
    try {
        const resolved = await ensurePinnedLandersBrand(rawFlag);
        if (resolved?.workspaceId)
            return resolved.workspaceId;
    }
    catch (err) {
        if (rawFlag && err instanceof TypeError)
            return rawFlag;
        throw err;
    }
    if (rawFlag)
        return rawFlag;
    throw new api.LandersCliError('Could not resolve active Landers brand.', { code: 'BRAND_UNRESOLVED' });
}

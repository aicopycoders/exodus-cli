import { brandFlags, brandHelp, hasBrandFlags, selectionFromFlags } from './landers-brand-choices.js';
import { createHash, randomUUID } from 'node:crypto';
import { apiGetDashboard, apiPostDashboard, getDashboardUrl } from './client.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import * as api from './landers-api.js';
import { AD_IN_FRONT_FLAGS, appendCliAdInFrontNote, formatCliAdInFrontNote, parseCliAdInFrontFlags } from './landers-ad-in-front.js';
import { readLocalText } from './landers-local-file.js';
import { CLI_IMAGE_MODEL_HELP, MODEL_OVERRIDE_FLAGS, parseCliModelOverrides } from './landers-model-flags.js';
import { micros, usd } from './landers-money.js';
import { opt, unwrap } from './landers-funnel-requests.js';
import { resolveCliAd } from './landers-ad-in-front.js';
import { parseStyleId } from './landers-style.js';
export const funnelRunSwitches = {
    'funnel-run': [
        'brand',
        ...brandFlags,
        'brand-photos',
        'brand-selection',
        'preset',
        'roles',
        'templates',
        'style',
        'name',
        'brief',
        'concept',
        'copy-direction',
        'offer-url',
        'endpoint-kind',
        'draft',
        'ad',
        'ad-id',
        ...AD_IN_FRONT_FLAGS,
        ...MODEL_OVERRIDE_FLAGS,
        'request-key',
        'yes',
        'max-spend',
        'timeout',
        'json',
    ],
};
export const funnelRunHelp = `  exodus landers funnel-run [ROUTE] [--brand ID] (--preset ID | --roles ROLE,ROLE[,ROLE])
      [--name TEXT] [--brief|--concept TEXT] [--copy-direction TEXT] [--offer-url LINK] [--endpoint-kind checkout|pdp|sales-page|vsl|quiz|other]
      [--templates ID,ID,...] [--style STYLE_ID] [--no-brand-photos] [--brand-selection JSON] [--draft FILE]
${brandHelp}
      [--ad LINK_OR_COPY | --ad-id ID] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc]
      [--writer-model opus-5.6|sonnet-5.6|haiku-5.5|fable-5.2] [--image-model ${CLI_IMAGE_MODEL_HELP}]
      --yes --max-spend USD [--request-key KEY] [--timeout SECONDS] [--json]
      Creates or resumes the funnel, saves settings, then quotes, builds and accepts each page.
      --max-spend counts page builds for this funnel, including earlier and unfinished builds. Separate edits and image orders don’t count.`;
const root = '/api/v2/landers/funnels';
export function deterministicHopUuid(baseKey, hopIndex) {
    const hex = createHash('sha256').update(`landers-funnel-run:${baseKey}:hop:${hopIndex}`).digest('hex');
    const v4 = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, '0')}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
    return v4;
}
export async function funnelRunCommand(existingRouteId, flags) {
    const styleId = parseStyleId(flags.style);
    const cap = opt(flags, 'max-spend');
    const limit = cap === undefined ? undefined : micros(cap);
    const baseKeyRaw = opt(flags, 'request-key');
    if (baseKeyRaw !== undefined && !/^[\w-]{8,100}$/.test(baseKeyRaw)) {
        throw new api.LandersCliError('--request-key must be 8–100 letters, digits, underscores or hyphens.', { code: 'INVALID_REQUEST_KEY' });
    }
    const baseKey = baseKeyRaw ?? randomUUID();
    if (flags.yes !== true || limit === undefined) {
        throw new api.LandersCliError('Nothing started. Scripts must supply --yes and --max-spend USD.', {
            code: 'APPROVAL_REQUIRED',
            requestKey: baseKey,
        });
    }
    const modelOverrides = parseCliModelOverrides(flags);
    const followOpts = api.followOptionsFromFlags(flags);
    const workspaceId = await resolveBrandWorkspaceId(opt(flags, 'brand'));
    let routeId = existingRouteId && !existingRouteId.startsWith('-') ? existingRouteId : undefined;
    if (routeId && hasBrandFlags(flags))
        throw Error('Choose brand options when starting a new funnel.');
    if (routeId && (flags.ad !== undefined || flags['ad-id'] !== undefined)) {
        throw new api.LandersCliError('This funnel already has its ad. Start a new funnel to use another one.', { code: 'INVALID_USAGE', requestKey: baseKey });
    }
    if (!routeId) {
        const presetId = opt(flags, 'preset');
        const rolesRaw = opt(flags, 'roles');
        const roles = rolesRaw ? rolesRaw.split(',').map(r => r.trim()).filter(Boolean) : undefined;
        if (Boolean(presetId) === Boolean(roles?.length)) {
            throw new api.LandersCliError('Provide ROUTE to resume, or choose either --preset or --roles to start a funnel.', {
                code: 'INVALID_USAGE',
                requestKey: baseKey,
            });
        }
        const rawSelection = opt(flags, 'brand-selection');
        const picks = await selectionFromFlags(flags, rawSelection);
        let brandSelection = picks ?? {};
        if (rawSelection) {
            try {
                const parsed = JSON.parse(rawSelection);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
                    throw new Error();
                brandSelection = { ...parsed };
            }
            catch {
                throw new api.LandersCliError('--brand-selection must be a JSON object.', { code: 'INVALID_BRAND_SELECTION', requestKey: baseKey });
            }
        }
        if (flags['brand-photos'] === false) {
            brandSelection.omitBrandImages = true;
        }
        const ad = await resolveCliAd(flags, workspaceId);
        if (ad)
            brandSelection.adInFront = ad;
        const startKey = baseKey.slice(0, 100);
        const created = unwrap(await apiPostDashboard(`${root}/start`, {
            workspaceId,
            requestKey: startKey,
            name: opt(flags, 'name'),
            ...(presetId ? { presetId } : { roles }),
            ...(picks || Object.keys(brandSelection).length > 0 ? { brandSelection } : {}),
        }), 'FUNNEL_START_FAILED', 'Funnel start failed', baseKey);
        routeId = created.routeId;
        console.error(`Funnel draft ready: ${routeId} (request key: ${baseKey})`);
    }
    let { revision } = unwrap(await apiGetDashboard(`${root}/${encodeURIComponent(routeId)}`), 'FUNNEL_OPEN_FAILED', 'Funnel open failed', baseKey);
    const fetchProgress = async (rev, checkStyle = false) => unwrap(await apiPostDashboard(`${root}/progress`, { workspaceId, routeId, expectedRevision: rev, ...(checkStyle && styleId && { styleId }) }), 'FUNNEL_PROGRESS_FAILED', 'Funnel progress failed', baseKey);
    let progress = await fetchProgress(revision);
    revision = progress.revision;
    const brief = opt(flags, 'concept') ?? opt(flags, 'brief');
    const copyDirectionFlag = opt(flags, 'copy-direction');
    const offerUrl = opt(flags, 'offer-url');
    const endpointKindFlag = opt(flags, 'endpoint-kind');
    const templatesFlag = opt(flags, 'templates');
    const draftFile = opt(flags, 'draft');
    const nameFlag = opt(flags, 'name');
    const adInFront = parseCliAdInFrontFlags(flags);
    let draftPatch;
    if (draftFile) {
        try {
            const parsed = JSON.parse(await readLocalText(draftFile, 1024 * 1024));
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
                throw new Error();
            draftPatch = parsed;
        }
        catch {
            throw new api.LandersCliError('--draft must contain a JSON object.', { code: 'INVALID_DRAFT', requestKey: baseKey });
        }
    }
    const needsSave = Boolean(brief !== undefined ||
        copyDirectionFlag !== undefined ||
        offerUrl !== undefined ||
        endpointKindFlag !== undefined ||
        templatesFlag !== undefined ||
        draftPatch !== undefined ||
        adInFront !== undefined ||
        (existingRouteId && nameFlag !== undefined));
    if (needsSave) {
        const draft = {
            ...progress.draft,
            ...(draftPatch ?? {}),
            name: nameFlag ?? draftPatch?.name ?? progress.draft.name,
            concept: brief ?? draftPatch?.concept ?? progress.draft.concept,
            copyDirection: copyDirectionFlag ?? draftPatch?.copyDirection ?? progress.draft.copyDirection,
            hops: (draftPatch?.hops ?? progress.draft.hops).map(h => ({ ...h })),
        };
        if (adInFront) {
            const adNote = formatCliAdInFrontNote(adInFront);
            if (!draft.copyDirection.includes(adNote)) {
                draft.copyDirection = appendCliAdInFrontNote(draft.copyDirection, adInFront) ?? adNote;
            }
        }
        if (templatesFlag) {
            const templateIds = templatesFlag.split(',').map(t => t.trim());
            if (templateIds.length !== draft.hops.length) {
                throw new api.LandersCliError(`--templates has ${templateIds.length} entries, but this funnel has ${draft.hops.length} steps.`, { code: 'INVALID_TEMPLATES', requestKey: baseKey });
            }
            for (let i = 0; i < draft.hops.length; i++) {
                if (templateIds[i])
                    draft.hops[i].templateId = templateIds[i];
            }
        }
        const defaultEndpointKind = endpointKindFlag ?? progress.endpointKinds?.[0] ?? 'checkout';
        if (offerUrl) {
            draft.endpoint = { kind: defaultEndpointKind, url: offerUrl };
            for (let i = 0; i < draft.hops.length; i++) {
                const hop = draft.hops[i];
                const yesKinds = progress.hops[i]?.fields?.yesLinkKinds;
                if (yesKinds?.length && !hop.accept) {
                    hop.accept = { kind: yesKinds.includes(defaultEndpointKind) ? defaultEndpointKind : yesKinds[0], url: offerUrl };
                }
            }
        }
        const saved = unwrap(await apiPostDashboard(`${root}/save`, { workspaceId, routeId, expectedRevision: revision, draft }), 'FUNNEL_SAVE_FAILED', 'Funnel save failed', baseKey);
        revision = saved.revision;
        progress = await fetchProgress(revision);
        revision = progress.revision;
    }
    const blockingIssues = (progress.issues ?? []).filter(issue => issue.message);
    if (blockingIssues.length > 0) {
        throw new api.LandersCliError(`Funnel ${routeId} draft is incomplete before building: ${blockingIssues.map(i => (i.position !== undefined ? `Step ${i.position + 1}: ${i.message}` : i.message)).join('; ')}`, { code: 'FUNNEL_DRAFT_INCOMPLETE', requestKey: baseKey });
    }
    let totalQuotedMicros = progress.spendMicros;
    const completedHops = [];
    for (let i = 0; i < progress.hops.length; i++) {
        progress = await fetchProgress(revision, true);
        revision = progress.revision;
        const hop = progress.hops[i];
        totalQuotedMicros = progress.spendMicros;
        if (hop.accepted) {
            console.error(`Step ${i + 1}/${progress.hops.length} (${hop.role}): already accepted (${hop.accepted.pageId} / ${hop.accepted.versionId}).`);
            completedHops.push({
                position: i + 1,
                hopId: hop.id,
                role: hop.role,
                templateId: hop.template,
                pageId: hop.accepted.pageId,
                versionId: hop.accepted.versionId,
                accepted: true,
                reused: true,
            });
            continue;
        }
        let pageId = hop.pageId;
        let versionId = hop.candidate?.versionId;
        let jobId = hop.jobId;
        let hopMaxCostMicros;
        if (hop.status === 'ready' && versionId && pageId) {
            console.error(`Step ${i + 1}/${progress.hops.length} (${hop.role}): accepting ready version ${versionId}...`);
        }
        else if ((hop.status === 'queued' || hop.status === 'running') && jobId) {
            console.error(`Step ${i + 1}/${progress.hops.length} (${hop.role}): following in-flight request ${jobId}...`);
            const done = await api.follow(jobId, followOpts);
            if (!done.pageId || !done.versionId) {
                throw new api.LandersCliError(`Step ${i + 1} request ${jobId} finished without a saved page/version.`, {
                    code: 'FUNNEL_HOP_INCOMPLETE',
                    jobId,
                    requestKey: baseKey,
                });
            }
            pageId = done.pageId;
            versionId = done.versionId;
        }
        else {
            if (!hop.canBuild) {
                throw new api.LandersCliError(`Step ${i + 1} (${hop.role}) cannot be built right now (status: ${hop.status}).`, { code: 'FUNNEL_HOP_BLOCKED', requestKey: baseKey });
            }
            if (totalQuotedMicros === null || !Number.isSafeInteger(totalQuotedMicros) || totalQuotedMicros < 0) {
                throw new api.LandersCliError('Could not check earlier spending on this funnel. No new page was started.', {
                    code: 'FUNNEL_SPEND_UNKNOWN', requestKey: baseKey,
                });
            }
            const hopRequestKey = deterministicHopUuid(baseKey, i);
            const q = await api.quote({
                kind: 'funnel-build',
                workspaceId,
                routeId,
                expectedRevision: revision,
                hopId: hop.id,
                pins: hop.pins,
                requestKey: hopRequestKey,
                ...(styleId && { styleId }),
                ...modelOverrides,
            });
            hopMaxCostMicros = q.maxCostMicros;
            if (totalQuotedMicros + q.maxCostMicros > limit) {
                throw new api.LandersCliError(`Step ${i + 1} (${hop.role}) quote ${usd(q.maxCostMicros)} USD brings funnel total to ${usd(totalQuotedMicros + q.maxCostMicros)} USD, exceeding --max-spend ${usd(limit)} USD. Nothing started for step ${i + 1}.`, { code: 'SPEND_CAP_EXCEEDED', requestKey: baseKey });
            }
            totalQuotedMicros += q.maxCostMicros;
            console.error(`Step ${i + 1}/${progress.hops.length} (${hop.role}, ${hop.template ?? 'default'}): ceiling ${usd(q.maxCostMicros)} USD (running total ${usd(totalQuotedMicros)} / ${usd(limit)} USD). Starting...`);
            const started = await api.start(workspaceId, hopRequestKey, q);
            const done = await api.follow(started.jobId, followOpts);
            if (!done.pageId || !done.versionId) {
                throw new api.LandersCliError(`Step ${i + 1} request ${done.jobId} finished without a saved page/version.`, {
                    code: 'FUNNEL_HOP_INCOMPLETE',
                    jobId: done.jobId,
                    requestKey: baseKey,
                });
            }
            jobId = done.jobId;
            pageId = done.pageId;
            versionId = done.versionId;
        }
        const accepted = unwrap(await apiPostDashboard(`${root}/${encodeURIComponent(routeId)}/accept`, { hopId: hop.id, revision, versionId }), 'FUNNEL_ACCEPT_FAILED', `Accepting step ${i + 1} failed`, baseKey);
        if (accepted.versionId !== versionId) {
            throw new api.LandersCliError(`Step ${i + 1} acceptance returned unexpected version.`, {
                code: 'FUNNEL_ACCEPT_MISMATCH',
                jobId,
                requestKey: baseKey,
            });
        }
        completedHops.push({
            position: i + 1,
            hopId: hop.id,
            role: hop.role,
            templateId: hop.template,
            ...(jobId ? { jobId } : {}),
            pageId: pageId,
            versionId,
            accepted: true,
            ...(hopMaxCostMicros !== undefined ? { maxCostMicros: hopMaxCostMicros } : {}),
        });
    }
    const baseUrl = getDashboardUrl() + '/landers/';
    const links = [
        `${baseUrl}funnels/${encodeURIComponent(routeId)}`,
        ...completedHops.map(h => `${baseUrl}pages/${encodeURIComponent(h.pageId)}`),
    ];
    const summary = {
        ok: true,
        routeId,
        revision,
        workspaceId,
        requestKey: baseKey,
        totalQuotedMicros,
        ...(modelOverrides.writerModel ? { writerModel: modelOverrides.writerModel } : {}),
        ...(modelOverrides.imageModel ? { imageModel: modelOverrides.imageModel } : {}),
        hops: completedHops,
        links,
    };
    if (flags.json === true)
        return JSON.stringify(summary);
    return [
        `Funnel ${routeId} (r${revision}) complete — ${completedHops.length} steps built and accepted.`,
        ...completedHops.map(h => `  ${h.position}. ${h.role} (${h.templateId ?? 'template'}): page ${h.pageId}, version ${h.versionId}${h.jobId ? ` (request ${h.jobId})` : ''}`),
        ...links,
    ].join('\n');
}

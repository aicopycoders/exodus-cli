import { hasBrandFlags, listBrandChoices } from '../lib/landers-brand-choices.js';
import { liveCommand, liveSwitches } from './landers/live.js';
import { readCommand } from './landers/read.js';
import { readLocalBytes } from "../lib/landers-local-file.js";
import { captureFields } from "../lib/landers-capture-fields.js";
import * as api from "../lib/landers-api.js";
import { apiPostDashboard } from "../lib/client.js";
import { formatBrandFlagHint, resetCommandBrandState, setCommandActiveBrand, setCommandExplicitBrand, setLandersBrandPinActive, } from "../lib/command-brand.js";
import { resolveBrandWorkspaceId } from "../lib/landers-brand-pin.js";
import { resolveActiveBrand } from "../lib/layout.js";
import { parseLandersInvocation, text } from "../lib/landers-input.js";
import { promptYesNo } from "../lib/prompts.js";
import { savedVersion } from "../lib/landers-download.js";
import { runUploadCommand } from "../lib/landers-upload.js";
import { runUploadFunnel } from "./landers/upload-funnel.js";
import { runFinishReviewCommand } from "../lib/landers-finish-review.js";
import { chatEditCommand } from "../lib/landers-chat-edit.js";
import { compoundEditCommand } from "../lib/landers-compound-edit.js";
import { compoundVariationCommand } from "../lib/landers-compound-variation.js";
import { formatVariationCommand } from "../lib/landers-format-variation.js";
import { ordinaryVariationCommand } from "../lib/landers-ordinary-variation.js";
import { runBuildFunnel } from "./landers/build-funnel.js";
import { funnelCommand } from "../lib/landers-funnel-start.js";
import { funnelProgressCommand } from "../lib/landers-funnel-progress.js";
import { funnelRunCommand } from "../lib/landers-funnel-run.js";
import { guidedProgressCommand } from "../lib/landers-guided-progress.js";
import { guidedStartCommand } from "../lib/landers-guided-start.js";
import { savedTemplatesCommand } from "../lib/landers-saved-templates.js";
import { savedBuild } from "../lib/landers-saved-build.js";
import { runWordsFirst } from "../lib/landers-words-first-start.js";
import { wordsProgressCommand } from "../lib/landers-words-progress.js";
import { approveSavedVersion } from "../lib/landers-approve.js";
import { imagePlanCommand } from "../lib/landers-image-plan.js";
import { micros, usd } from "../lib/landers-money.js";
import { libraryCommand } from "../lib/landers-library-marks.js";
import { outsideLine } from "../lib/outside-text.js";
import { copyLibraryVersion } from "../lib/landers-library-copy.js";
import { pictureWorkCommand } from "../lib/landers-picture-work.js";
import { swipeCaptureCommand, swipeChoicesCommand } from "../lib/landers-swipe-capture.js";
import { auditCommand } from "../lib/landers-audit.js";
import { imageIdeasCommand } from "../lib/landers-image-ideas.js";
import { mediaCommand } from "../lib/landers-media.js";
import { publishCommand } from "../lib/landers-publish.js";
import { assertCliPublicSwipeUrl } from "./landers/swipe-profile.js";
import { isVariationCommand, runSavedAction } from "./landers/saved-actions.js";
import { runGuidedQuoteWithParity } from "./landers/guided-quote.js";
import { buildLandersSwitches, fullHelpText, helpText } from "./landers/help.js";
import { approve, QuotedLimit, build, option, orderKey, report, required, resultActions, runTemplatesCommand, vary, } from "./landers/build-actions.js";
import { runSwipeRemakeWithLevels } from "./landers/swipe-actions.js";
import { swipeFunnelCommand } from "./landers/swipe-funnel.js";
import { runSwipeRun } from "./landers/swipe-run.js";
import { runSwipePullCommand } from "./landers/swipe-pull.js";
import { runPreviewCheckCommand } from "./landers/preview-check.js";
import { runPictureQuoteCommand } from "./landers/picture-quote.js";
import { runFontsCommand } from "./landers/fonts.js";
export * from "./landers/swipe-profile.js";
export * from "./landers/swipe-inputs.js";
export * from "./landers/depth-and-mood.js";
export { fullHelpText, helpText, subcommandHelp } from "./landers/help.js";
export async function run(rawFlags, incomingOccurrences) {
    const { sub, positionals, flags, occurrences, rawAfterSub } = parseLandersInvocation(process.argv.slice(3), rawFlags, incomingOccurrences);
    const brandFlag = typeof flags.brand === "string" && flags.brand.trim() ? flags.brand.trim() : undefined;
    const localActive = resolveActiveBrand();
    setCommandExplicitBrand(brandFlag);
    setCommandActiveBrand(brandFlag && localActive.source !== "folder" ? brandFlag : (localActive.slug ?? undefined));
    setLandersBrandPinActive(true);
    try {
        await runLanders(sub, positionals, flags, occurrences, rawAfterSub);
    }
    catch (err) {
        if (flags.json === true) {
            const message = err instanceof Error ? err.message : String(err);
            const meta = err instanceof api.LandersCliError ? err : undefined;
            const conflict = err;
            console.log(JSON.stringify({
                ok: false,
                error: message,
                ...(err instanceof QuotedLimit && { status: 'preview', currency: 'USD', ...err.plan,
                    ...(err.code === 'APPROVAL_REQUIRED' && { needsApproval: true }) }),
                ...(meta?.code ? { code: meta.code } : {}),
                ...(meta?.errorCode ? { errorCode: meta.errorCode } : {}),
                ...(meta?.jobId ? { jobId: meta.jobId } : {}),
                ...(meta?.requestKey ? { requestKey: meta.requestKey } : {}),
                ...(meta?.httpStatus ? { httpStatus: meta.httpStatus } : {}),
                ...(conflict.currentVersionId !== undefined ? { currentVersionId: conflict.currentVersionId } : {}),
                ...(conflict.dashboardUrl ? { dashboardUrl: conflict.dashboardUrl } : {}),
            }));
            process.exitCode = 1;
            return;
        }
        throw err;
    }
    finally {
        resetCommandBrandState();
    }
}
async function runLanders(sub, positionals, flags, occurrences, rawAfterSub) {
    if (!sub && flags.all === true && Object.keys(flags).length === 1) {
        console.log(fullHelpText);
        return;
    }
    if (sub === 'show' || sub === 'jobs') {
        console.log(await readCommand(sub, rawAfterSub, flags.json === true));
        return;
    }
    const arg0 = positionals[0];
    const switches = buildLandersSwitches();
    if (sub && Object.hasOwn(liveSwitches, sub) && Object.keys(flags).some(key => /token|api-key|credential/i.test(key))) {
        throw Error('Connect Cloudflare only in the dashboard: Landers → open a page → Publish. Never paste credentials in chat.');
    }
    for (const [key, value] of Object.entries(flags)) {
        if (!sub || !Object.hasOwn(switches, sub) || !switches[sub].includes(key))
            throw new Error(`Unsupported option --${key}. See exodus landers --help.`);
        if (['json', 'yes', 'fill-gaps', 'brand-photos', 'run', 'all-sections', 'wait', 'fail-on-error', 'browser'].includes(key) && typeof value !== 'boolean')
            throw new Error(`--${key} does not take a value.`);
        if (key === 'variations' && value !== true)
            throw new Error('Use --variations without a value.');
    }
    if (sub === 'build-funnel') {
        if (positionals.length)
            throw Error('Use --file ORDER.json, --status KEY or --resume KEY.');
        return runBuildFunnel(flags);
    }
    if (sub && Object.hasOwn(liveSwitches, sub)) {
        console.log(await liveCommand(sub, positionals, flags));
        return;
    }
    if (sub === 'brand-options') {
        console.log(await listBrandChoices(flags.json === true));
        return;
    }
    if (sub === 'ads') {
        if (positionals.length)
            throw Error('Use exodus landers ads [--brand ID] [--json].');
        console.log(await listCliAds(await resolveBrandWorkspaceId(typeof flags.brand === 'string' ? flags.brand : undefined), flags.json === true));
        return;
    }
    if (sub === 'templates') {
        console.log(await runTemplatesCommand(flags));
        return;
    }
    if ((sub === 'build' || sub === 'page') && (flags['template-id'] !== undefined || flags['quote-token'] !== undefined)) {
        if (flags.options !== undefined)
            throw Error('Saved template Build does not take bundled purchase options.');
        if (captureFields(flags))
            throw Error('Saved template Build does not take signup fields.');
        const result = await savedBuild(flags, key => required(flags, key), micros, occurrences);
        if ('jobId' in result)
            report(result, flags);
        else
            console.log(flags.json ? JSON.stringify(result) : `Nothing started. Template ${result.templateId} v${result.version}, ceiling ${usd(result.maxCostMicros)} USD.${flags['review-image-plan'] ? ' Plan First includes writing and images.' : ''}\nConfirm: exodus landers build${formatBrandFlagHint(required(flags, 'brand'))} --template-id ${result.templateId} --quote-token ${result.quoteToken} --yes --max-spend ${usd(result.maxCostMicros).slice(1)}`);
        return;
    }
    if ((sub === 'build' || sub === 'page') && flags['review-image-plan'] !== undefined && flags['review-image-plan'] !== true) {
        throw new Error('Use --review-image-plan with --request-key UUID for a private reviewed Build.');
    }
    if (sub === 'preflight' || sub === 'publish-status' || sub === 'publish-target') {
        console.log(await publishCommand(sub, arg0, flags));
        return;
    }
    if (sub === 'tidy' || sub === 'visual-review') {
        console.log(await runFinishReviewCommand(sub, (await api.context()).workspaceId, arg0, flags, micros));
        return;
    }
    if (sub === 'edit' || sub === 'edit-review' || sub === 'edit-apply' || sub === 'edit-dismiss') {
        console.log(await chatEditCommand(sub, positionals, flags, micros, usd));
        return;
    }
    if (sub === 'approve') {
        if (!arg0 || arg0.startsWith('-'))
            throw new Error('Usage: exodus landers approve PAGE --version ID [--json]');
        const saved = await approveSavedVersion(arg0, required(flags, 'version'));
        console.log(flags.json ? JSON.stringify(saved) : `Version ${saved.versionId} is approved.`);
        return;
    }
    if (sub === 'pictures-make' || sub === 'picture-redraw') {
        const cap = option(flags, 'max-spend');
        console.log(await pictureWorkCommand(sub, arg0, flags, cap === undefined ? undefined : micros(cap)));
        return;
    }
    if (sub === 'compound-edit-propose' || sub === 'compound-edit-open' || sub === 'compound-edit-apply' || sub === 'compound-edit-dismiss') {
        console.log(await compoundEditCommand(sub, arg0, flags));
        return;
    }
    if (sub === 'image-ideas' || sub === 'concepts' || sub === 'ideas') {
        console.log(imageIdeasCommand(flags));
        return;
    }
    if (sub === 'media') {
        console.log(await mediaCommand(flags));
        return;
    }
    if (sub === 'image-plan-read' || sub === 'image-plan-open' || sub === 'image-plan-prepare' || sub === 'image-plan-resume' || sub === 'image-plan-choose' || sub === 'image-plan-steer' || sub === 'image-plan-confirm') {
        console.log(await imagePlanCommand(sub, arg0, flags));
        return;
    }
    if (sub === 'variation-propose' || sub === 'variation-inspect' || sub === 'variation-confirm' || sub === 'variation-retry') {
        console.log(await ordinaryVariationCommand(sub, arg0 ?? '', flags, { positionals, occurrences }));
        return;
    }
    if (isVariationCommand(sub) && flags.ai !== undefined && (flags.ai !== false || flags.read !== true ||
        flags.status || flags.resume || flags.template !== undefined || flags.file !== undefined)) {
        throw Error('Use --no-ai with --read only.');
    }
    if (isVariationCommand(sub) && (flags.template !== undefined || flags.file !== undefined) && hasBrandFlags(flags)) {
        throw Error('Choose brand options on a Multiply order without --template or --file.');
    }
    if (isVariationCommand(sub) && flags.template !== undefined) {
        console.log(await formatVariationCommand(arg0 ?? '', flags, { positionals, occurrences }));
        return;
    }
    if (isVariationCommand(sub) && flags.file !== undefined) {
        console.log(await compoundVariationCommand(arg0 ?? '', flags));
        return;
    }
    if (sub === 'templates-list' || sub === 'template-save') {
        console.log(await savedTemplatesCommand(sub, arg0, flags));
        return;
    }
    if (sub === 'words-setup' || sub === 'words-start' || sub === 'words-open') {
        return runWordsFirst(sub, flags, arg0);
    }
    if (sub === 'words-write' || sub === 'words-edit' || sub === 'words-approve' || sub === 'words-place' || sub === 'words-confirm') {
        const limit = option(flags, 'max-spend');
        console.log(await wordsProgressCommand(sub, flags, limit === undefined ? undefined : micros(limit), arg0));
        return;
    }
    if (sub === 'guided-quote') {
        console.log(await runGuidedQuoteWithParity(flags));
        return;
    }
    if (sub === 'guided-options' || sub === 'guided-open' || sub === 'guided-start') {
        console.log(await guidedStartCommand(sub, arg0, flags));
        return;
    }
    if (sub === 'guided-follow' || sub === 'guided-accept' || sub === 'guided-step-quote' || sub === 'guided-step-confirm' || sub === 'guided-finish') {
        console.log(await guidedProgressCommand(sub, arg0, flags));
        return;
    }
    if (sub === 'swipe-run') {
        console.log(await runSwipeRun(arg0, flags));
        return;
    }
    if (sub === 'swipe-pull') {
        console.log(await runSwipePullCommand(arg0, flags));
        return;
    }
    if (sub === 'preview-check') {
        console.log(await runPreviewCheckCommand(arg0, flags));
        return;
    }
    if (sub === 'picture-quote') {
        console.log(await runPictureQuoteCommand(flags));
        return;
    }
    if (sub === 'fonts') {
        console.log(await runFontsCommand(flags));
        return;
    }
    if (sub === 'swipe-funnel') {
        console.log(await swipeFunnelCommand(positionals, flags));
        return;
    }
    if (sub === 'swipe-capture' || sub === 'swipe') {
        if (arg0 && !arg0.startsWith('-'))
            assertCliPublicSwipeUrl(arg0);
        console.log(await swipeCaptureCommand(arg0, flags));
        return;
    }
    if (sub === 'audit') {
        console.log(await auditCommand(arg0 && !arg0.startsWith('-') ? arg0 : undefined, flags));
        return;
    }
    if (sub === 'swipe-choices') {
        console.log(await swipeChoicesCommand([...positionals, ...(flags.json === true ? ['--json'] : [])]));
        return;
    }
    if (sub === 'swipe-remake') {
        console.log(await runSwipeRemakeWithLevels(arg0, flags));
        return;
    }
    if (sub === 'library-copy') {
        if (!arg0 || arg0.startsWith('--'))
            throw new Error('Provide the library page ID.');
        const receipt = await copyLibraryVersion(arg0, required(flags, 'version'), required(flags, 'request-key'), option(flags, 'name'));
        console.log(flags.json ? JSON.stringify(receipt) : `Copied ${receipt.sourceVersionId} to page ${receipt.pageId}, version ${receipt.versionId}.`);
        return;
    }
    if (sub === 'library-list' || sub === 'library-mark' || sub === 'library-rename' || sub === 'library-delete' || sub === 'template-rename' || sub === 'template-delete') {
        if (positionals.length > 1)
            throw Error('Choose just one saved ID.');
        console.log(await libraryCommand(sub, arg0, flags));
        return;
    }
    if (sub === 'funnel-list' || sub === 'funnel-start' || sub === 'funnel-open' || sub === 'funnel-accept') {
        console.log(await funnelCommand(sub, arg0, flags));
        return;
    }
    if (sub === 'funnel-progress' || sub === 'funnel-save' || sub === 'funnel-build' || sub === 'funnel-adopt' || sub === 'funnel-replay') {
        console.log(await funnelProgressCommand(sub, arg0, flags, approve));
        return;
    }
    if (sub === 'funnel-run') {
        console.log(await funnelRunCommand(arg0, flags));
        return;
    }
    if (sub === 'upload-funnel')
        return runUploadFunnel(positionals, flags);
    if (sub === 'upload') {
        console.log(await runUploadCommand(arg0, flags, orderKey));
        return;
    }
    if (sub === 'swap-picture') {
        if (!arg0 || arg0.startsWith('-'))
            throw new Error('Provide the saved page ID.');
        const versionId = required(flags, 'version'), number = required(flags, 'slot'), path = required(flags, 'file'), alt = flags.alt;
        if (!/^[1-9]\d*$/.test(number) || Number(number) > 1_000)
            throw new Error('Use an image number from edit-targets.');
        if (alt !== undefined && (typeof alt !== 'string' || alt.length > 10_000))
            throw new Error('--alt needs text (up to 10,000 characters).');
        const followOpts = api.followOptionsFromFlags(flags);
        const requestKey = orderKey(flags);
        const base64 = (await readLocalBytes(path, 2_000_000)).toString('base64');
        const { ok, data, status } = await apiPostDashboard('/api/v2/landers/swap-picture', { pageId: arg0, versionId, slot: Number(number), alt, base64 });
        if (!ok)
            throw new api.LandersCliError(data?.error || `Image swap unavailable (HTTP ${status}).`, { code: 'SWAP_PICTURE_FAILED', requestKey, httpStatus: status || undefined });
        if (flags.wait === false) {
            report({ ...data, status: data.status ?? 'queued', requestKey }, flags);
            return;
        }
        return report(await api.follow(data.jobId, followOpts), flags);
    }
    if (sub === 'status' || sub === 'versions' || sub === 'pictures' || sub === 'edit-targets' || sub === 'variation-sections' || isVariationCommand(sub) || sub === 'download' || sub === 'restore' || sub === 'check') {
        return runSavedAction(sub, positionals, flags);
    }
    const guided = sub === undefined && !!process.stdin.isTTY;
    if (!guided && sub !== 'build' && sub !== 'page')
        throw new Error(helpText);
    const { job, workspaceId } = await build(flags, guided, occurrences, positionals);
    if (!job)
        return;
    if (flags['review-image-plan'] === true) {
        console.log(flags.json ? JSON.stringify(job) : `Plan First${'requiredMicros' in job && typeof job.requiredMicros === 'number' ? ` (ceiling ${usd(job.requiredMicros)})` : ''}: ${job.pageId ? `page ${job.pageId}, version ${job.versionId}` : job.status}.\nOriginal request: ${job.jobId}. Request key: ${flags['request-key']}.`);
        if (!flags.json && job.pageId && job.versionId && (!('pendingImagePlan' in job) || job.pendingImagePlan))
            console.log(`Review copy and images: exodus landers image-plan-read ${job.pageId} --version ${job.versionId}`);
        else if (!flags.json && (job.status === 'queued' || job.status === 'running'))
            console.log(`Follow with: exodus landers status ${job.jobId}`);
        return;
    }
    report(job, flags);
    if (!guided || flags.wait === false)
        return;
    const pageId = await resultActions(workspaceId, job);
    if (pageId && await promptYesNo('Create a new version of the copy?')) {
        const versionId = await savedVersion(pageId, job.versionId);
        const direction = await text('Direction: what should change in the wording?');
        const variation = await vary(workspaceId, pageId, versionId, direction, flags, true);
        if (variation) {
            report(variation, flags);
            await resultActions(workspaceId, variation);
        }
    }
}
export async function listCliAds(workspaceId, json) {
    const { ok, data } = await apiPostDashboard('/api/v2/landers/ad-in-front', { workspaceId, list: true });
    if (!ok || !Array.isArray(data?.items))
        throw Error(outsideLine(data?.error || 'Could not load your ads.'));
    const items = data.items.map(({ id, name, video }) => ({ id, name: outsideLine(name), video }));
    if (json)
        return JSON.stringify({ items });
    return items.length ? [...items.map(item => `${item.id}	${item.video ? 'Video' : 'Image'}	${item.name}`),
        'Use --ad-id ID on your build or swipe quote.'].join('\n') : 'No ads yet. Use --ad with a link or the ad’s copy.';
}

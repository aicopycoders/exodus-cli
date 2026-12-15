import { readCommand } from './landers/read.js';
import { readLocalBytes } from "../lib/landers-local-file.js";
import { readFirstDraw } from "../lib/landers-first-draw.js";
import { captureFields } from "../lib/landers-capture-fields.js";
import * as api from "../lib/landers-api.js";
import { apiGetDashboard, apiPostDashboard } from "../lib/client.js";
import { text } from "../lib/landers-input.js";
import { promptYesNo } from "../lib/prompts.js";
import { downloadPage, savedVersion } from "../lib/landers-download.js";
import { uploadPage } from "../lib/landers-upload.js";
import { runCheckCommand } from "../lib/landers-checks.js";
import { runFinishReviewCommand } from "../lib/landers-finish-review.js";
import { chatEditCommand } from "../lib/landers-chat-edit.js";
import { compoundEditCommand } from "../lib/landers-compound-edit.js";
import { compoundVariationCommand } from "../lib/landers-compound-variation.js";
import { formatVariationCommand } from "../lib/landers-format-variation.js";
import { ordinaryVariationCommand } from "../lib/landers-ordinary-variation.js";
import { funnelCommand } from "../lib/landers-funnel-start.js";
import { funnelProgressCommand } from "../lib/landers-funnel-progress.js";
import { guidedProgressCommand } from "../lib/landers-guided-progress.js";
import { guidedStartCommand } from "../lib/landers-guided-start.js";
import { savedTemplatesCommand } from "../lib/landers-saved-templates.js";
import { savedBuild } from "../lib/landers-saved-build.js";
import { runWordsFirst } from "../lib/landers-words-first-start.js";
import { wordsProgressCommand } from "../lib/landers-words-progress.js";
import { restoreVersion } from "../lib/landers-history.js";
import { approveSavedVersion } from "../lib/landers-approve.js";
import { imagePlanCommand } from "../lib/landers-image-plan.js";
import { micros, usd } from "../lib/landers-money.js";
import { libraryCommand } from "../lib/landers-library-marks.js";
import { copyLibraryVersion } from "../lib/landers-library-copy.js";
import { pictureWorkCommand } from "../lib/landers-picture-work.js";
import { swipeCaptureCommand, swipeChoicesCommand } from "../lib/landers-swipe-capture.js";
import { auditCommand } from "../lib/landers-audit.js";
import { imageIdeasCommand } from "../lib/landers-image-ideas.js";
import { mediaCommand } from "../lib/landers-media.js";
import { publishCommand } from "../lib/landers-publish.js";
import { outsideLine as one } from "../lib/outside-text.js";
import { assertCliPublicSwipeUrl } from "./landers/swipe-profile.js";
import { buildCliVariationInstruction, parseCliVariationChange, } from "./landers/depth-and-mood.js";
import { buildLandersSwitches, helpText } from "./landers/help.js";
import { approve, build, option, report, required, resultActions, runGuidedQuoteWithParity, runTemplatesCommand, vary, } from "./landers/build-actions.js";
import { runSwipeRemakeWithLevels, } from "./landers/swipe-actions.js";
export * from "./landers/swipe-profile.js";
export * from "./landers/swipe-inputs.js";
export * from "./landers/depth-and-mood.js";
export { helpText, subcommandHelp } from "./landers/help.js";
export async function run(flags) {
    const sub = process.argv[3];
    const read = sub === '--json' ? process.argv[4] : sub;
    if (read === 'show' || read === 'jobs') {
        const args = process.argv.slice(sub === '--json' ? 5 : 4);
        console.log(await readCommand(read, args, sub === '--json' || args.includes('--json')));
        return;
    }
    const switches = buildLandersSwitches();
    for (const [key, value] of Object.entries(flags)) {
        if (!sub || !Object.hasOwn(switches, sub) || !switches[sub].includes(key))
            throw new Error(`Unsupported option --${key}. See exodus landers --help.`);
        if (['json', 'yes', 'fill-gaps', 'run', 'all-sections'].includes(key) && typeof value !== 'boolean')
            throw new Error(`--${key} does not take a value.`);
        if (key === 'variations' && value !== true)
            throw new Error('Use --variations without a value.');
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
        const result = await savedBuild(flags, key => required(flags, key), micros);
        if ('jobId' in result)
            report(result, flags);
        else
            console.log(flags.json ? JSON.stringify(result) : `Nothing started. Template ${result.templateId} v${result.version}, ceiling ${usd(result.maxCostMicros)} USD. Confirm with --quote-token ${result.quoteToken} --yes --max-spend ${result.maxCostMicros / 1e6}.`);
        return;
    }
    if ((sub === 'build' || sub === 'page') && flags['review-image-plan'] !== undefined && flags['review-image-plan'] !== true) {
        throw new Error('Use --review-image-plan with --request-key UUID for a private reviewed Build.');
    }
    if (sub === 'preflight' || sub === 'publish' || sub === 'publish-status' || sub === 'publish-target') {
        const targetArg = process.argv[4];
        console.log(await publishCommand(sub, targetArg?.startsWith('--') ? undefined : targetArg, flags));
        return;
    }
    if (sub === 'tidy' || sub === 'visual-review') {
        console.log(await runFinishReviewCommand(sub, (await api.context()).workspaceId, process.argv[4], flags, micros));
        return;
    }
    if (sub === 'edit' || sub === 'edit-review' || sub === 'edit-apply' || sub === 'edit-dismiss') {
        console.log(await chatEditCommand(sub, process.argv.slice(4), flags, micros, usd));
        return;
    }
    if (sub === 'approve') {
        const pageId = process.argv[4];
        if (!pageId || pageId.startsWith('-'))
            throw new Error('Usage: exodus landers approve PAGE --version ID [--json]');
        const saved = await approveSavedVersion(pageId, required(flags, 'version'));
        console.log(flags.json ? JSON.stringify(saved) : `Version ${saved.versionId} is approved.`);
        return;
    }
    if (sub === 'pictures-make' || sub === 'picture-redraw') {
        const cap = option(flags, 'max-spend');
        console.log(await pictureWorkCommand(sub, process.argv[4], flags, cap === undefined ? undefined : micros(cap)));
        return;
    }
    if (sub === 'compound-edit-propose' || sub === 'compound-edit-open' || sub === 'compound-edit-apply' || sub === 'compound-edit-dismiss') {
        console.log(await compoundEditCommand(sub, process.argv[4], flags));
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
        console.log(await imagePlanCommand(sub, process.argv[4], flags));
        return;
    }
    if (sub === 'variation-propose' || sub === 'variation-inspect' || sub === 'variation-confirm' || sub === 'variation-retry') {
        console.log(await ordinaryVariationCommand(sub, process.argv[4], flags));
        return;
    }
    if (sub === 'variation' && flags.template !== undefined) {
        console.log(await formatVariationCommand(process.argv[4], flags));
        return;
    }
    if (sub === 'variation' && flags.file !== undefined) {
        console.log(await compoundVariationCommand(process.argv[4], flags));
        return;
    }
    if (sub === 'templates-list' || sub === 'template-save') {
        console.log(await savedTemplatesCommand(sub, process.argv[4], flags));
        return;
    }
    if (sub === 'words-setup' || sub === 'words-start' || sub === 'words-open') {
        return runWordsFirst(sub, flags, process.argv[4]);
    }
    if (sub === 'words-write' || sub === 'words-edit' || sub === 'words-approve' || sub === 'words-place' || sub === 'words-confirm') {
        const limit = option(flags, 'max-spend');
        console.log(await wordsProgressCommand(sub, flags, limit === undefined ? undefined : micros(limit)));
        return;
    }
    if (sub === 'guided-quote') {
        console.log(await runGuidedQuoteWithParity(flags));
        return;
    }
    if (sub === 'guided-options' || sub === 'guided-open' || sub === 'guided-start') {
        console.log(await guidedStartCommand(sub, process.argv[4], flags));
        return;
    }
    if (sub === 'guided-follow' || sub === 'guided-accept' || sub === 'guided-step-quote' || sub === 'guided-step-confirm') {
        const first = process.argv[4];
        console.log(await guidedProgressCommand(sub, first?.startsWith('--') ? undefined : first, flags));
        return;
    }
    if (sub === 'swipe-capture' || sub === 'swipe') {
        const sourceUrl = process.argv[4];
        if (sourceUrl && !sourceUrl.startsWith('-')) {
            assertCliPublicSwipeUrl(sourceUrl);
        }
        console.log(await swipeCaptureCommand(sourceUrl, flags));
        return;
    }
    if (sub === 'audit') {
        const targetArg = process.argv[4];
        console.log(await auditCommand(targetArg && !targetArg.startsWith('-') ? targetArg : undefined, flags));
        return;
    }
    if (sub === 'swipe-choices') {
        console.log(await swipeChoicesCommand(process.argv.slice(4)));
        return;
    }
    if (sub === 'swipe-remake') {
        console.log(await runSwipeRemakeWithLevels(process.argv[4], flags));
        return;
    }
    if (sub === 'library-copy') {
        const pageId = process.argv[4];
        if (!pageId || pageId.startsWith('--'))
            throw new Error('Provide the library page ID.');
        const receipt = await copyLibraryVersion(pageId, required(flags, 'version'), required(flags, 'request-key'), option(flags, 'name'));
        console.log(flags.json ? JSON.stringify(receipt) : `Copied ${receipt.sourceVersionId} to page ${receipt.pageId}, version ${receipt.versionId}.`);
        return;
    }
    if (sub === 'library-list' || sub === 'library-mark') {
        console.log(await libraryCommand(sub, process.argv[4], flags));
        return;
    }
    if (sub === 'funnel-list' || sub === 'funnel-start' || sub === 'funnel-open' || sub === 'funnel-accept') {
        console.log(await funnelCommand(sub, process.argv[4], flags));
        return;
    }
    if (sub === 'funnel-progress' || sub === 'funnel-save' || sub === 'funnel-build' || sub === 'funnel-adopt' || sub === 'funnel-replay') {
        console.log(await funnelProgressCommand(sub, process.argv[4], flags, approve));
        return;
    }
    if (sub === 'upload') {
        const file = process.argv[4];
        if (!file || file.startsWith('-'))
            throw new Error('Usage: exodus landers upload <HTML, ZIP or folder> [--entry PAGE]');
        const job = await uploadPage(file, option(flags, 'entry'), option(flags, 'brand'));
        console.log(flags.json ? JSON.stringify(job) : `Imported page ${job.pageId}, version ${job.versionId} (job ${job.jobId}).`);
        return;
    }
    if (sub === 'swap-picture') {
        const pageId = process.argv[4];
        if (!pageId || pageId.startsWith('-'))
            throw new Error('Provide the saved page ID.');
        const versionId = required(flags, 'version'), number = required(flags, 'slot'), path = required(flags, 'file'), alt = flags.alt;
        if (!/^[1-9]\d*$/.test(number) || Number(number) > 1_000)
            throw new Error('Use a picture number from edit-targets.');
        if (alt !== undefined && (typeof alt !== 'string' || alt.length > 10_000))
            throw new Error('--alt needs text (up to 10,000 characters).');
        const base64 = (await readLocalBytes(path, 2_000_000)).toString('base64');
        const { ok, data, status } = await apiPostDashboard('/api/v2/landers/swap-picture', { pageId, versionId, slot: Number(number), alt, base64 }, { activeBrandOverride: '' });
        if (!ok)
            throw new Error(data?.error || `Picture swap unavailable (HTTP ${status}).`);
        return report(await api.follow(data.jobId), flags);
    }
    if (sub === 'status' || sub === 'versions' || sub === 'pictures' || sub === 'edit-targets' || sub === 'variation-sections' || sub === 'variation' || sub === 'iterate' || sub === 'variations' || sub === 'download' || sub === 'restore' || sub === 'check') {
        const id = process.argv[4];
        if (!id || id.startsWith('-'))
            throw new Error(`Usage: exodus landers ${sub} <${sub === 'status' ? 'job' : 'page'}>`);
        if (sub === 'status')
            return report(await api.status(id), flags);
        if (sub === 'versions') {
            if (flags['first-draw'] === true) {
                const version = option(flags, 'version') ?? await savedVersion(id);
                return readFirstDraw(id, version, option(flags, 'file'), option(flags, 'out'), flags.json === true);
            }
            if (flags['first-draw'] !== undefined || flags.version || flags.file || flags.out)
                throw Error('Use --first-draw to read build review files.');
            const list = await api.versions(id);
            console.log(flags.json ? JSON.stringify(list) : list.versions.map(v => `${Number(v.sequence)}: ${one(v.id)}${v.id === list.currentVersionId ? ' (current)' : ''}`).join('\n') || 'No saved versions.');
            return;
        }
        if (sub === 'pictures') {
            const version = required(flags, 'version');
            const { ok, status, data } = await apiGetDashboard(`/api/v2/landers/pages/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/pictures`, { activeBrandOverride: '' });
            if (!ok)
                throw new Error(`Pictures are unavailable for this saved version (HTTP ${status}).`);
            console.log(flags.json ? JSON.stringify(data) : data.targets.map(t => `${Number(t.slot)}\t${one(t.label)}`).join('\n') || 'No selectable pictures.');
            return;
        }
        if (sub === 'edit-targets') {
            const version = required(flags, 'version');
            if (flags.variations) {
                if (process.argv.length !== (flags.json === undefined ? 8 : 9))
                    throw new Error('Use edit-targets PAGE --version CURRENT --variations [--json].');
                const { ok, status, data } = await apiGetDashboard(`/api/v2/landers/pages/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/variation-pictures`, { activeBrandOverride: '' });
                if (!ok || data?.versionId !== version)
                    throw new Error(`Ordinary Variation pictures are unavailable for this saved version (HTTP ${status}).`);
                console.log(flags.json ? JSON.stringify(data) : data.pictures.map(p => `--picture-section ${one(p.sliceId)} --picture ${one(p.imageId)}\t${one(p.label)}`).join('\n') || 'No supported ordinary Variation pictures.');
                return;
            }
            const { ok, status, data } = await apiGetDashboard(`/api/v2/landers/pages/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/edit-targets`, { activeBrandOverride: '' });
            if (!ok)
                throw new Error(`Editor targets are unavailable for this saved version (HTTP ${status}).`);
            console.log(flags.json ? JSON.stringify(data) : data.sections.flatMap(({ section, label, pictures }) => [
                `${one(section) || '-'}\t${one(label)}`, ...pictures.map(p => `  ${Number(p.slot)}\t${one(p.label)}`),
            ]).join('\n') || 'No selectable sections.');
            return;
        }
        if (sub === 'variation-sections') {
            const version = required(flags, 'version');
            const { ok, status, data } = await apiGetDashboard(`/api/v2/landers/pages/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/variation-sections`);
            if (!ok || data.error)
                throw new Error(data.error || `Landers request failed (HTTP ${status}).`);
            console.log(flags.json ? JSON.stringify(data) : data.sections.map(section => `${one(section.id)}\t${one(section.label)}`).join('\n') || 'No saved sections.');
            return;
        }
        if (sub === 'restore') {
            const version = required(flags, 'version'), head = required(flags, 'expected-head');
            const result = await restoreVersion((await api.context()).workspaceId, id, version, head);
            console.log(flags.json ? JSON.stringify(result) : `Restored ${version} as new version ${result.versionId} on page ${result.pageId}.`);
            return;
        }
        const sections = option(flags, 'sections')?.split(',').map(section => section.trim());
        const pinned = sections ? required(flags, 'version') : undefined;
        if (sections) {
            if (sections.some(id => !id) || new Set(sections).size !== sections.length)
                throw new Error('--sections needs distinct, nonempty IDs.');
            if (flags.yes !== true || flags['max-spend'] === undefined)
                throw new Error('Nothing started. Scripts must supply --yes and --max-spend USD.');
        }
        let changePreset;
        let resolvedDirection;
        if (sub === 'variation' || sub === 'iterate' || sub === 'variations') {
            changePreset = parseCliVariationChange(option(flags, 'change'));
            const rawDirection = option(flags, 'direction');
            const rawNotes = option(flags, 'notes');
            if (!changePreset && !rawDirection) {
                throw new Error('Provide --change <match-ads|new-angle|fix-weak-spot|visual-refresh|headlines|pictures|both> or --direction <text>.');
            }
            resolvedDirection = buildCliVariationInstruction({ changePreset, direction: rawDirection, notes: rawNotes });
            if (!resolvedDirection.trim() || resolvedDirection.length > 2000) {
                throw new Error('Direction must be 1–2,000 characters.');
            }
        }
        const { workspaceId } = await api.context();
        if (sub === 'check') {
            console.log(await runCheckCommand(workspaceId, id, flags));
            return;
        }
        const versionId = pinned ?? await savedVersion(id, option(flags, 'version'));
        if (sub === 'variation' || sub === 'iterate' || sub === 'variations') {
            const job = await vary(workspaceId, id, versionId, resolvedDirection, flags, false, sections, changePreset);
            if (job)
                report(job, flags);
            return;
        }
        const result = await downloadPage(workspaceId, id, versionId, option(flags, 'out') ?? '.');
        console.log(flags.json ? JSON.stringify(result) : `Downloaded ${result.file}`);
        return;
    }
    const guided = sub === undefined && !!process.stdin.isTTY;
    if (!guided && sub !== 'build' && sub !== 'page')
        throw new Error(helpText);
    const { job, workspaceId } = await build(flags, guided);
    if (!job)
        return;
    if (flags['review-image-plan'] === true) {
        console.log(flags.json ? JSON.stringify(job) : `Reviewed Build${'requiredMicros' in job && typeof job.requiredMicros === 'number' ? ` (ceiling ${usd(job.requiredMicros)})` : ''}: page ${job.pageId}, version ${job.versionId}.\nOriginal job: ${job.jobId}. Request key: ${flags['request-key']}.`);
        return;
    }
    report(job, flags);
    if (!guided)
        return;
    const pageId = await resultActions(workspaceId, job);
    if (pageId && await promptYesNo('Create one wording variation?')) {
        const versionId = await savedVersion(pageId, job.versionId);
        const direction = await text('Direction: what should change in the wording?');
        const variation = await vary(workspaceId, pageId, versionId, direction, flags, true);
        if (variation) {
            report(variation, flags);
            await resultActions(workspaceId, variation);
        }
    }
}

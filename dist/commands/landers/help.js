import { liveHelp, liveSwitches } from './live.js';
import { captureFlags } from "../../lib/landers-capture-fields.js";
import { checkHelp } from "../../lib/landers-checks.js";
import { finishReviewHelp, finishReviewSwitches } from "../../lib/landers-finish-review.js";
import { chatEditHelp, chatEditSwitches } from "../../lib/landers-chat-edit.js";
import { compoundEditHelp, compoundEditSwitches } from "../../lib/landers-compound-edit.js";
import { compoundVariationHelp } from "../../lib/landers-compound-variation.js";
import { formatVariationHelp } from "../../lib/landers-format-variation.js";
import { ordinaryVariationHelp, ordinaryVariationSwitches } from "../../lib/landers-ordinary-variation.js";
import { funnelHelp, funnelSwitches } from "../../lib/landers-funnel-start.js";
import { funnelProgressHelp, funnelProgressSwitches } from "../../lib/landers-funnel-progress.js";
import { funnelRunHelp, funnelRunSwitches } from "../../lib/landers-funnel-run.js";
import { MODEL_OVERRIDE_FLAGS } from "../../lib/landers-model-flags.js";
import { guidedProgressHelp, guidedProgressSwitches } from "../../lib/landers-guided-progress.js";
import { guidedStartHelp, guidedStartSwitches } from "../../lib/landers-guided-start.js";
import { savedTemplatesHelp, savedTemplatesSwitches } from "../../lib/landers-saved-templates.js";
import { wordsFirstHelp, wordsFirstSwitches } from "../../lib/landers-words-first-start.js";
import { wordsProgressHelp, wordsProgressSwitches } from "../../lib/landers-words-progress.js";
import { checkoutBuildHelp, checkoutBuildOptions } from "../../lib/landers-checkout-build.js";
import { imagePlanHelp, imagePlanSwitches } from "../../lib/landers-image-plan.js";
import { libraryHelp, librarySwitches } from "../../lib/landers-library-marks.js";
import { pictureWorkHelp, pictureWorkSwitches } from "../../lib/landers-picture-work.js";
import { swipeCaptureHelp, swipeCaptureSwitches, swipeChoicesHelp } from "../../lib/landers-swipe-capture.js";
import { swipeRemakeHelp, swipeRemakeSwitches } from "../../lib/landers-swipe-remake.js";
import { AD_IN_FRONT_FLAGS } from "../../lib/landers-ad-in-front.js";
import { auditHelp, auditSwitches } from "../../lib/landers-audit.js";
import { imageIdeasHelp, imageIdeasSubcommandHelp, imageIdeasSwitches } from "../../lib/landers-image-ideas.js";
import { mediaHelp, mediaSubcommandHelp, mediaSwitches } from "../../lib/landers-media.js";
import { publishHelp, publishSwitches } from "../../lib/landers-publish.js";
import { swipePullHelp, swipePullSwitches } from "../../lib/landers-swipe-pull.js";
import { previewCheckHelp, previewCheckSwitches } from "../../lib/landers-preview-check.js";
import { pictureQuoteHelp, pictureQuoteSwitches } from "../../lib/landers-picture-quote.js";
import { fontsHelp, fontsSwitches } from "../../lib/landers-fonts.js";
import { swipeFunnelHelp, swipeFunnelSwitches } from "./swipe-funnel.js";
import { isVariationCommand } from "./saved-actions.js";
export function buildLandersSwitches() {
    const buildSwitches = ['brand', 'product', 'brand-photos', 'template', 'template-id', 'template-path', 'style', 'quote-token', 'name', 'brief', 'offer-url', 'cta-text', 'mood', 'from-ad', 'questions', 'outcomes', 'calc-metric', 'calendar-link', 'count', 'items', 'video-url', 'video-reveal', 'member-picture', 'options', 'decline-url', 'answer', 'copy', 'fill-gaps', ...MODEL_OVERRIDE_FLAGS, 'yes', 'max-spend', 'wait', 'timeout', 'json', 'review-image-plan', 'request-key', ...checkoutBuildOptions, ...captureFlags];
    buildSwitches.push('page-look', 'redesign', 'sends-to');
    const variationSwitches = ['change', 'direction', 'notes', 'version', 'sections', 'count', 'picture-ids', 'read', 'resume', 'status',
        ...MODEL_OVERRIDE_FLAGS, 'yes', 'max-spend', 'wait', 'timeout', 'file', 'template', 'quote-id', 'request-key', 'json'];
    const switches = {
        build: buildSwitches,
        page: buildSwitches,
        templates: ['form', 'template', 'json'],
        ...publishSwitches,
        ...liveSwitches,
        ...imagePlanSwitches,
        ...imageIdeasSwitches,
        ...mediaSwitches,
        ...compoundEditSwitches,
        ...chatEditSwitches,
        show: ['cursor', 'json'], jobs: ['json'],
        status: ['json', 'fail-on-error'], versions: ['json', 'first-draw', 'version', 'file', 'out'], approve: ['version', 'json'], download: ['version', 'out', 'json'],
        pictures: ['version', 'json'], 'edit-targets': ['version', 'variations', 'json'],
        ...pictureWorkSwitches,
        'swap-picture': ['version', 'slot', 'file', 'alt', 'wait', 'timeout', 'request-key', 'json'],
        upload: ['entry', 'brand', 'page', 'expected-version', 'name', 'product', 'source-url', 'capture', 'wait', 'timeout', 'request-key', 'json'],
        restore: ['version', 'expected-head', 'json'], check: ['version', 'run', 'request-key', 'json'],
        ...auditSwitches,
        ...finishReviewSwitches,
        ...funnelSwitches,
        ...funnelProgressSwitches,
        ...funnelRunSwitches,
        ...guidedStartSwitches,
        'guided-quote': [...guidedStartSwitches['guided-quote'], 'sends-to', 'questions', 'outcomes', 'calc-metric', 'calendar-link', 'count', 'items'],
        ...guidedProgressSwitches,
        ...savedTemplatesSwitches,
        ...wordsFirstSwitches,
        ...wordsProgressSwitches,
        ...librarySwitches,
        'library-copy': ['version', 'name', 'request-key', 'json'],
        'swipe-capture': swipeCaptureSwitches['swipe-capture'],
        'swipe-choices': swipeCaptureSwitches['swipe-choices'],
        ...swipePullSwitches,
        ...previewCheckSwitches,
        ...pictureQuoteSwitches,
        ...fontsSwitches,
        swipe: swipeCaptureSwitches['swipe-capture'],
        'swipe-funnel': swipeFunnelSwitches,
        'swipe-remake': [
            ...swipeRemakeSwitches['swipe-remake'],
            'swipe-level',
            'depth',
            'picks',
            'items',
            'questions',
            'outcomes',
            'video-url',
            'offer-note',
            'angle',
            ...AD_IN_FRONT_FLAGS,
            ...MODEL_OVERRIDE_FLAGS,
        ],
        'swipe-run': [
            'source',
            'entry',
            'brand',
            'product',
            'brand-photos',
            'offer',
            'offer-url',
            'mode',
            'level',
            'swipe-level',
            'depth',
            'angle',
            'notes',
            'picks',
            'items',
            'questions',
            'outcomes',
            'video-url',
            'offer-note',
            ...AD_IN_FRONT_FLAGS,
            ...MODEL_OVERRIDE_FLAGS,
            ...captureFlags,
            'max-spend',
            'yes',
            'wait',
            'timeout',
            'request-key',
            'json',
        ],
        'build-funnel': ['file', 'yes', 'max-spend', 'request-key', 'status', 'resume', 'wait', 'timeout', 'json'],
        'variation-sections': ['version', 'json'],
        ...ordinaryVariationSwitches,
        multiply: variationSwitches,
        variation: variationSwitches,
        iterate: variationSwitches,
        variations: variationSwitches,
    };
    const offlineOnly = new Set(['audit', 'preview-check', 'fonts', 'image-ideas', 'concepts', 'ideas', 'swipe-funnel']);
    for (const [sub, list] of Object.entries(switches)) {
        if (!offlineOnly.has(sub) && !list.includes('brand')) {
            switches[sub] = [...list, 'brand'];
        }
    }
    return switches;
}
const buildFunnelHelp = `  exodus landers build-funnel --file ORDER.json [--brand ID] [--yes --max-spend USD --request-key UUID] [--no-wait] [--timeout SECONDS] [--json]
  exodus landers build-funnel --status UUID | --resume UUID [--json]
      Quote 2–6 pages together. Repeat with the printed key and maximum to build. Resume builds only missing pages.
      JSON: {"name":"Winter layers","templateLook":"brand","pictures":"auto","offerUrl":"https://example.com/shop","sendsTo":"pdp",
        "pages":[{"source":"bundled","templateId":"advertorial/n-reasons-listicle","count":5,"brief":"Why layer up?"},
                 {"source":"private","templateId":"SAVED_ID","ownCopy":"Your copy here"}]}
      First page can be {"source":"existing","pageId":"PAGE","versionId":"VERSION"} at no charge.
      Use templateLook brand, template or fresh; pictures plan for individual reviews before drawing.
      Optional shared fields: writerModel, imageModel, productId, personaId, omitBrandImages, redesign.`;
const showHelp = '  exodus landers show PAGE [--cursor SEQUENCE] [--json]';
const jobsHelp = '  exodus landers jobs [PAGE] [--json]';
const swipeRunHelp = `  exodus landers swipe-run URL [--brand ID] [--product ID] [--brand-photos|--no-brand-photos] [--level 1-5|L1-L5] [--mode copy|images|both]
      [--source HTML-OR-ZIP-OR-FOLDER-OR-PDF] [--entry EXACT/PAGE.html]
      [--offer|--offer-url URL] [--angle TEXT] [--notes TEXT] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc]
      [--picks LIST] [--items N] [--questions N] [--outcomes N] [--video-url URL] [--offer-note TEXT]
      [--writer-model sonnet|opus|opus-5.5|opus-5.6] [--image-model auto|flare|nano-banana-pro|seedream]
      --yes --max-spend USD [--request-key KEY] [--no-wait] [--timeout SECONDS] [--json]`;
const buildHelp = `  exodus landers build|page --brand ID --template ID (--brief TEXT | --copy FILE) --offer-url URL
      [--sends-to vsl|pdp|checkout|quiz]
      [--page-look template|brand|fresh (default brand)] [--redesign "Red and black with bold type" (required for fresh)]
      [--template-path frozen (use the original template instead of remaking a reference)]
      [--product ID] [--name TEXT] [--style STYLE_ID] [--cta-text TEXT] [--video-url URL [--video-reveal SECONDS]]
      [--mood raw-ugc|editorial|clinical|bold-dr|clean-editorial|clinical-studio|warm-lifestyle|high-contrast-dr] [--from-ad AD_ID]
      [--questions 3-12] [--outcomes 2-5] [--calc-metric TEXT] [--calendar-link URL] [--count|--items N]
      [--member-picture PATH[,PATH...]] [--no-brand-photos] [--answer TEXT-OR-PICTURE-PATH]
      [--writer-model sonnet|opus|opus-5.5|opus-5.6] [--image-model auto|flare|nano-banana-pro|seedream]
      [--decline-url URL (post-purchase offers only)]
      [--options '[{"id":"option-1","label":"Get 1 kit · $39","url":"https://shop.example/one"},...]']
      [--capture-action HTTPS --capture-email FIELD [--capture-name FIELD] [--capture-consent FIELD] [--capture-hidden 'list=weekly']]
      --yes --max-spend USD [--request-key UUID] [--no-wait] [--timeout SECONDS] [--json]
      After a lost reply, repeat with the printed --request-key so the same order resumes instead of paying again.
  exodus landers build --brand ID --template-id SAVED_ID (--brief TEXT | --copy FILE) --offer-url URL [--product ID] [--name TEXT]
      [--sends-to vsl|pdp|checkout|quiz] [--image-model auto|flare|nano-banana-pro|seedream]
      [--review-image-plan] [--request-key UUID] [--json]
  exodus landers build --brand ID --template-id SAVED_ID --quote-token TOKEN --yes --max-spend USD [--no-wait] [--timeout SECONDS] [--json]`;
const variationHelp = `  exodus landers multiply PAGE --read [--version ID] [--json]  (current angle, concept and picture IDs)
  exodus landers multiply PAGE [--change concept|angle|style|headlines|images|demographic|template|custom|match-ads|fix-weak-spot]
      [--direction TEXT] [--notes TEXT] [--version ID [--sections ID[,ID…]] [--picture-ids ID[,ID…]]] [--count 1-50]
      [--writer-model MODEL] [--image-model auto|flare|nano-banana-pro|seedream] [--yes --version ID --quote-id ID --max-spend USD] [--request-key UUID] [--no-wait] [--timeout SECONDS] [--json]
      Omit --yes for the total, then repeat with the printed version, quote and key. If either changed, nothing starts and you get a new total. Images defaults to all pictures. Versions arrive one by one.
  exodus landers multiply PAGE --status UUID | --resume UUID [--json]
      Aliases: variation, iterate, variations.`;
export function subcommandHelp(subArg) {
    const argvRest = process.argv.slice(3);
    const sub = subArg ?? argvRest.find(arg => !arg.startsWith('-'));
    if (sub === '--all' || (!sub && argvRest.includes('--all')))
        return fullHelpText;
    if (!sub)
        return null;
    if (Object.hasOwn(liveSwitches, sub))
        return liveHelp;
    if (sub === 'show')
        return showHelp + '\nSee approval, download check, current assets and version history.';
    if (sub === 'jobs')
        return jobsHelp + '\nSee In progress or page work in the latest 50 session jobs.';
    if (sub === 'build-funnel')
        return `Usage:\n${buildFunnelHelp}`;
    if (sub === 'build' || sub === 'page')
        return `Usage:\n${buildHelp}`;
    if (sub === 'edit')
        return `Usage:\n${chatEditHelp}`;
    if (isVariationCommand(sub))
        return `Usage:\n${variationHelp}`;
    if (sub === 'swipe-funnel')
        return `Usage:\n${swipeFunnelHelp}`;
    if (sub === 'funnel-run') {
        return [
            'Usage:',
            funnelRunHelp,
            '',
            'exodus landers --help shows everything.',
        ].join('\n');
    }
    if (sub === 'swipe-run') {
        return [
            'Usage:',
            swipeRunHelp,
            '',
            'One-command VIP Swipe: captures a public URL, opens and quotes the remake, and starts it.',
            'Omit --brand to use the active brand. --no-brand-photos freezes the capture with no workspace product photos and no default product photo; --brand-photos is the default. Use --no-wait to submit and exit immediately with jobId + requestKey.',
            '',
            'exodus landers --help shows everything.',
        ].join('\n');
    }
    if (sub === 'swipe' || sub === 'swipe-capture') {
        return [
            'Usage:',
            '  exodus landers swipe URL --brand ID --request-key KEY [--product ID] [--brand-photos|--no-brand-photos] [--no-wait] [--timeout SECONDS] [--json]',
            swipeCaptureHelp,
            '',
            'To match the page to the ad in front of it, pass --ad-hook, --ad-angle and --ad-format to swipe-remake quote or swipe-run.',
            '',
            'exodus landers --help shows everything.',
        ].join('\n');
    }
    if (sub === 'swipe-pull')
        return `Usage:\n${swipePullHelp}`;
    if (sub === 'preview-check')
        return `Usage:\n${previewCheckHelp}`;
    if (sub === 'picture-quote')
        return `Usage:\n${pictureQuoteHelp}`;
    if (sub === 'fonts')
        return `Usage:\n${fontsHelp}`;
    if (sub === 'audit') {
        return [
            'Usage:',
            auditHelp,
            '',
            'The audit runs offline on a local HTML file. To audit a saved page, download it first: exodus landers download PAGE.',
            'Pass optional --ad-hook / --ad-angle / --ad-format to include an objective Ad-to-Page Congruence score (0-100, Grade A-D).',
            '',
            'exodus landers --help shows everything.',
        ].join('\n');
    }
    if (sub === 'image-ideas' || sub === 'concepts' || sub === 'ideas') {
        return imageIdeasSubcommandHelp;
    }
    if (sub === 'media') {
        return mediaSubcommandHelp;
    }
    return null;
}
export const helpText = `exodus landers — Build a landing page or vary a saved version
  exodus landers                          Guided Build It (interactive terminal)
  exodus landers templates [--form FORM] [--template ID] [--json]
      List offered templates and their template-specific inputs (--questions, --outcomes, --calc-metric, --count/--items).
${buildHelp}
${buildFunnelHelp}
  exodus landers status JOB [--fail-on-error] [--json]
${showHelp}
${jobsHelp}
  exodus landers versions PAGE [--json]
  exodus landers versions PAGE --first-draw [--version ID] [--file SHA256 --out PATH] [--json]
  exodus landers approve PAGE --version ID [--json]
  exodus landers pictures PAGE --version ID [--json]
${imageIdeasHelp}
${mediaHelp}
${pictureWorkHelp}
  exodus landers edit-targets PAGE --version CURRENT [--variations] [--json]
${chatEditHelp}
  exodus landers swap-picture PAGE --version CURRENT --slot NUMBER --file PATH [--alt TEXT] [--no-wait] [--timeout SECONDS] [--request-key UUID] [--json]
  exodus landers restore PAGE --version ID --expected-head ID [--json]
  ${checkHelp}
${previewCheckHelp}
${fontsHelp}
${auditHelp}
${pictureQuoteHelp}
${publishHelp}
${liveHelp}
${finishReviewHelp}
  exodus landers variation-sections PAGE --version ID [--json]
${variationHelp}
  exodus landers download PAGE [--version ID] [--out FOLDER] [--json]
  exodus landers upload HTML-OR-ZIP-OR-FOLDER [--entry EXACT/PAGE.html] [--brand ID] [--page ID [--expected-version ID]]
      [--name TEXT] [--product ID] [--source-url URL] [--capture JOB] [--no-wait] [--timeout SECONDS] [--request-key UUID] [--json]
      Free. Use --page to save a new version with optimistic head checking (409 on conflict). Prints direct Exodus dashboard URL.
${funnelHelp}
${funnelProgressHelp}
${funnelRunHelp}
${libraryHelp}
  exodus landers library-copy PAGE --version ID [--name TEXT] --request-key UUID [--json]
${swipeRunHelp}
      One-command VIP Swipe: captures the URL, quotes, and starts the remake in one step.
${swipeFunnelHelp}
${swipeCaptureHelp}
  (Alias: exodus landers swipe URL --brand ID --request-key KEY [--product ID] [--brand-photos|--no-brand-photos] [--no-wait] [--timeout SECONDS] [--json])
${swipePullHelp}
${swipeChoicesHelp}
${swipeRemakeHelp}
  Whole-lander swipe depth (copy + layout + images): --swipe-level|--depth|--level <1-5|L1-L5> (default L3; --level also accepts rhythm|new-angle for directed writing).
  Page-aware swipe inputs (quote/swipe-run): [--picks LIST] [--items N] [--questions N] [--outcomes N] [--video-url URL] [--offer-note TEXT] [--angle TEXT] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc].
${guidedStartHelp}
  Guided quote also accepts [--questions 3-12] [--outcomes 2-5] [--calc-metric TEXT] [--calendar-link URL] [--count|--items N].
${guidedProgressHelp}
${savedTemplatesHelp}
${wordsFirstHelp}
${wordsProgressHelp}

The dashboard supplies brand/product/template IDs. Omit --product for No product.
The quoted amount for an ordinary build or wording variation is an upper spending limit. Scripts must supply --yes and a sufficient --max-spend for quoted jobs.
Use --no-wait on job-starting commands to submit and exit 0 immediately with jobId + requestKey; --timeout SECONDS caps polling (default 1500s).
Progress and quotes go to stderr; --json writes the final result (or structured error) to stdout.
Use exodus landers --help --all to include private $0 stand-in harness subcommands.`;
export const fullHelpText = `${helpText}

Private $0 Stand-In Harness Subcommands (internal):
${imagePlanHelp}
${checkoutBuildHelp}
${compoundEditHelp}
  ${compoundVariationHelp}
  ${formatVariationHelp}
${ordinaryVariationHelp}`;

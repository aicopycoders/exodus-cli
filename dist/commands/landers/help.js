import { brandFlags, brandHelp } from '../../lib/landers-brand-choices.js';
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
import { CLI_IMAGE_MODEL_HELP, MODEL_OVERRIDE_FLAGS } from "../../lib/landers-model-flags.js";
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
import { uploadFunnelHelp } from "./upload-funnel.js";
import { isVariationCommand } from "./saved-actions.js";
export function buildLandersSwitches() {
    const buildSwitches = ['brand', ...brandFlags, 'brand-photos', 'template', 'template-id', 'template-path', 'style', 'quote-token', 'name', 'brief', 'offer-url', 'cta-text', 'mood', 'from-ad', 'questions', 'outcomes', 'calc-metric', 'calendar-link', 'count', 'items', 'video-url', 'video-reveal', 'member-picture', 'options', 'decline-url', 'answer', 'copy', 'fill-gaps', ...MODEL_OVERRIDE_FLAGS, 'yes', 'max-spend', 'wait', 'timeout', 'json', 'review-image-plan', 'with-image-count', 'request-key', ...checkoutBuildOptions, ...captureFlags];
    buildSwitches.push('page-look', 'redesign', 'sends-to', 'ad', 'ad-id');
    const variationSwitches = [...brandFlags, 'change', 'direction', 'notes', 'version', 'sections', 'count', 'picture-ids', 'read', 'resume', 'status',
        'ai', 'destination-url', 'page-look', 'redesign',
        ...MODEL_OVERRIDE_FLAGS, 'yes', 'max-spend', 'wait', 'timeout', 'file', 'template', 'quote-id', 'request-key', 'json'];
    const switches = {
        build: buildSwitches,
        page: buildSwitches,
        templates: ['form', 'template', 'json'],
        ads: ['brand', 'json'],
        'brand-options': ['brand', 'json'],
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
        upload: ['check', 'allow-missing', 'persona', 'mechanism', 'template', 'variation-of', 'entry', 'brand', 'page', 'expected-version', 'name', 'product', 'source-url', 'capture', 'wait', 'timeout', 'request-key', 'json'],
        'upload-funnel': ['check', 'json'],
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
            ...brandFlags,
            'brand-photos',
            'offer',
            'offer-url',
            'sends-to',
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
            'ad', 'ad-id',
            ...MODEL_OVERRIDE_FLAGS,
            ...captureFlags,
            'max-spend',
            'yes',
            'wait',
            'timeout',
            'request-key',
            'json',
        ],
        'build-funnel': [...brandFlags, 'file', 'ad', 'ad-id', 'yes', 'max-spend', 'request-key', 'status', 'resume', 'wait', 'timeout', 'json'],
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
${brandHelp}
      Ad in Front: [--ad-id ID | --ad "LINK OR COPY"]
  exodus landers build-funnel --status UUID | --resume UUID [--json]
      Quote 2–6 pages together. Repeat with the printed key and maximum to build. Resume builds only missing pages.
      JSON: {"name":"Winter layers","templateLook":"brand","pictures":"auto","offerUrl":"https://example.com/shop","sendsTo":"pdp",
        "pages":[{"source":"bundled","templateId":"advertorial/n-reasons-listicle","count":5,"brief":"Why layer up?"},
                 {"source":"private","templateId":"SAVED_ID","ownCopy":"Your copy here"}]}
      First page can be {"source":"existing","pageId":"PAGE","versionId":"VERSION"} at no charge.
      Page Look: set templateLook to brand, template or fresh. Set "pictures":"plan" for Plan First on each new page.
      Slice by Slice: set "mode":"guided". The price covers the first new page's first slice. Keep or redo each slice in the browser, or use guided-finish.
      Approve each page’s images within its quoted limit. Own files are for single pages.
      Optional shared fields: writerModel, imageModel, productId, personaId, mechanismId, omitBrandImages, redesign.`;
const showHelp = '  exodus landers show PAGE [--cursor SEQUENCE] [--json]';
const jobsHelp = '  exodus landers jobs [PAGE] [--json]';
const swipeRunHelp = `  exodus landers swipe-run LINK [--brand ID] [--brand-photos|--no-brand-photos] [--level 1-5|L1-L5] [--mode copy|images|both]
${brandHelp}
      [--source HTML-OR-ZIP-OR-FOLDER-OR-PDF] [--entry EXACT/PAGE.html]
      [--offer|--offer-url LINK] [--angle TEXT] [--notes TEXT] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc]
      [--sends-to vsl|pdp|checkout|quiz] [--ad-id ID | --ad "LINK OR COPY"]
      [--picks LIST] [--items N] [--questions N] [--outcomes N] [--video-url LINK] [--offer-note TEXT]
      [--writer-model opus-5.6|sonnet-5.6|haiku-5.5|fable-5.2] [--image-model ${CLI_IMAGE_MODEL_HELP}]
      [--yes --max-spend USD] [--request-key KEY] [--no-wait] [--timeout SECONDS] [--json]`;
const buildHelp = `  exodus landers build|page --brand ID --template ID (--brief TEXT | --copy FILE) --offer-url LINK
${brandHelp}
      [--sends-to vsl|pdp|checkout|quiz]
      Page Look: Original (template), My Brand (brand), Custom (fresh). [--page-look template|brand|fresh (default brand)] [--redesign "Red and black with bold type" (required for fresh)]
      [--template-path frozen (use the original template instead of remaking a reference)]
      [--name TEXT] [--style STYLE_ID] [--cta-text TEXT] [--video-url LINK [--video-reveal SECONDS]]
      [--mood raw-ugc|editorial|clinical|bold-dr|clean-editorial|clinical-studio|warm-lifestyle|high-contrast-dr] [--from-ad AD_ID]
      Ad in Front: [--ad-id ID | --ad "LINK OR COPY"]
      [--questions 3-12] [--outcomes 2-5] [--calc-metric TEXT] [--calendar-link LINK] [--count|--items N]
      [--member-picture PATH[,PATH...]] [--no-brand-photos] [--answer TEXT-OR-IMAGE-PATH]
      Repeat --member-picture for up to 12 local images (JPEG, PNG, WebP, AVIF or GIF, up to 10 MB each).
      [--writer-model opus-5.6|sonnet-5.6|haiku-5.5|fable-5.2] [--image-model ${CLI_IMAGE_MODEL_HELP}]
      [--decline-url LINK (post-purchase offers only)]
      [--options '[{"id":"option-1","label":"Get 1 kit · $39","url":"https://shop.example/one"},...]']
      [--capture-action HTTPS --capture-email FIELD [--capture-name FIELD] [--capture-consent FIELD] [--capture-hidden 'list=weekly']]
      [--yes --max-spend USD] [--request-key UUID] [--no-wait] [--timeout SECONDS] [--json]
      Omit --yes to see the total first. One Shot makes the copy and images together.
      After a lost reply, repeat with the printed --request-key so the same order resumes instead of paying again.
      Plan First: use --review-image-plan --request-key UUID for writing now and images after approval, both within one limit.
      For a bundled Plan First quote, add --with-image-count --json to include the template’s image limit.
  exodus landers build --brand ID --template-id SAVED_ID (--brief TEXT | --copy FILE) --offer-url LINK [--name TEXT]
${brandHelp}
      [--sends-to vsl|pdp|checkout|quiz] [--writer-model MODEL] [--image-model ${CLI_IMAGE_MODEL_HELP}]
      [--page-look template|brand|fresh] [--redesign TEXT] [--no-brand-photos] [--ad-id ID | --ad LINK_OR_COPY]
      [--member-picture PATH[,PATH...]] [--review-image-plan] [--request-key UUID] [--json]
  exodus landers build --brand ID --template-id SAVED_ID --quote-token CODE --yes --max-spend USD [--no-wait] [--timeout SECONDS] [--json]`;
const variationHelp = `  exodus landers multiply PAGE --read [--no-ai] [--version ID] [--json]  (choices, sections and images; --no-ai never calls a model)
  exodus landers multiply PAGE [--change product|persona|mechanism|hero|page-look|concept|angle|headlines|images|template|custom|style|demographic|match-ads|fix-weak-spot]
${brandHelp}
      Product needs --product and --destination-url HTTPS for the new checkout. Other changes keep the product.
      Persona needs --persona. Mechanism needs --mechanism. Choose a different one from the same brand.
      Page Look: --page-look editorial-magazine|clean-clinical|bold-direct-response|warm-minimal gives the whole page that design.
      Custom look: --page-look fresh --redesign "New York editorial, cream and black" (any look or vibe, up to 400 characters).
      Kept for older orders: --page-look brand|template. Without --page-look you get brand.
      [--direction TEXT] [--notes TEXT] [--version ID [--sections ID[,ID…]] [--picture-ids ID[,ID…]]] [--count 1-50]
      [--writer-model MODEL] [--image-model ${CLI_IMAGE_MODEL_HELP}] [--yes --version ID --quote-id ID --max-spend USD] [--request-key UUID] [--no-wait] [--timeout SECONDS] [--json]
      Omit --yes for the total, then repeat with the printed version, quote and key. If either changed, nothing starts and you get a new total. Versions arrive one by one.
      Hero changes the main headline and the line under it. Headlines changes every headline.
      Page Look keeps the copy and images. Style changes image style. Images starts with every image selected.
      Template changes the part named by --read (for example, Top 5), not the page layout. Custom can target sections.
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
    if (sub === 'brand-options')
        return 'exodus landers brand-options [--brand ID] [--json]  List Product, Persona and Mechanism names and IDs.';
    if (sub === 'guided-quote' || sub === 'guided-start')
        return guidedStartHelp;
    if (sub === 'words-start')
        return wordsFirstHelp;
    if (sub === 'funnel-start')
        return funnelHelp;
    if (sub === 'ads')
        return 'exodus landers ads [--brand ID] [--json]  Ad in Front: pick an Exodus ad for --ad-id.';
    if (Object.hasOwn(librarySwitches, sub))
        return libraryHelp;
    if (sub === 'show')
        return showHelp + '\nSee approval, download check, current assets and version history.';
    if (sub === 'jobs')
        return jobsHelp + '\nSee In progress or page work in the latest 50 requests.';
    if (Object.hasOwn(imagePlanSwitches, sub))
        return `Usage:\n${imagePlanHelp}`;
    if (sub === 'build-funnel')
        return `Usage:\n${buildFunnelHelp}`;
    if (sub === 'upload-funnel')
        return uploadFunnelHelp;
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
            'Capture a public page and quote the remake. Repeat with --yes and the quoted --max-spend to start.',
            'Omit --brand to use the active brand. --no-brand-photos excludes photos but keeps an explicit --product; --brand-photos is the default. Use --no-wait to submit and exit immediately with jobId + requestKey.',
            '',
            'exodus landers --help shows everything.',
        ].join('\n');
    }
    if (sub === 'swipe' || sub === 'swipe-capture') {
        return [
            'Usage:',
            '  exodus landers swipe LINK --brand ID --request-key KEY [--brand-photos|--no-brand-photos] [--no-wait] [--timeout SECONDS] [--json]',
            swipeCaptureHelp,
            '',
            'For swipe-remake quote, swipe-run or swipe-funnel, pass --ad-id ID or --ad LINK_OR_WORDS. --ad-hook, --ad-angle and --ad-format still work.',
            '',
            'exodus landers --help shows everything.',
        ].join('\n');
    }
    if (sub === 'swipe-remake')
        return swipeRemakeHelp;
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
            'Page Check runs offline on a local HTML file. To check a saved page, download it first: exodus landers download PAGE.',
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
  exodus landers ads [--brand ID] [--json]  Ad in Front: pick an Exodus ad for --ad-id.
  exodus landers brand-options [--brand ID] [--json]  Product, Persona and Mechanism names and IDs.
${buildHelp}
${buildFunnelHelp}
  exodus landers upload-funnel PLAN.json [--check] [--json]  Save 2–6 local pages together. See upload-funnel --help.
  exodus landers status REQUEST [--fail-on-error] [--json]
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
      [--name TEXT] [--product P] [--persona P] [--mechanism M] [--template TEMPLATE_ID] [--variation-of PAGE]
      [--source-url LINK] [--capture REQUEST] [--no-wait] [--timeout SECONDS] [--request-key UUID] [--json]
      Product, Persona and Mechanism take an ID, exact name or none. --check runs locally and sends nothing.
      Use --allow-missing to go on without missing files or links.
      Free. Use --page to save a new version. If the page has changed, check the latest version first. Returns a dashboard link.
${funnelHelp}
${funnelProgressHelp}
${funnelRunHelp}
${libraryHelp}
  exodus landers library-copy PAGE --version ID [--name TEXT] --request-key UUID [--json]
${swipeRunHelp}
      Read the link, check the price and start the remake with one command.
${swipeFunnelHelp}
${swipeCaptureHelp}
  (Alias: exodus landers swipe LINK --brand ID --request-key KEY [--brand-photos|--no-brand-photos] [--no-wait] [--timeout SECONDS] [--json])
${swipePullHelp}
${swipeChoicesHelp}
${swipeRemakeHelp}
  Whole-lander swipe depth (copy + layout + images): --swipe-level|--depth|--level <1-5|L1-L5> (default L3; --level also accepts rhythm|new-angle for directed writing).
  Page-aware swipe inputs (quote/swipe-run): [--picks LIST] [--items N] [--questions N] [--outcomes N] [--video-url LINK] [--offer-note TEXT] [--angle TEXT] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc].
${guidedStartHelp}
  Guided quote also accepts [--questions 3-12] [--outcomes 2-5] [--calc-metric TEXT] [--calendar-link LINK] [--count|--items N].
${guidedProgressHelp}
${savedTemplatesHelp}
${wordsFirstHelp}
${wordsProgressHelp}

The dashboard supplies brand and template IDs. Use brand-options to see available choices.
The quoted amount for a One Shot build or new version of the copy is an upper spending limit. Scripts must supply --yes and a sufficient --max-spend for paid requests.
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

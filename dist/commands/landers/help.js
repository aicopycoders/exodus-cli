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
export function buildLandersSwitches() {
    const buildSwitches = ['brand', 'product', 'template', 'template-id', 'quote-token', 'name', 'brief', 'offer-url', 'cta-text', 'mood', 'from-ad', 'questions', 'outcomes', 'calc-metric', 'calendar-link', 'count', 'items', 'video-url', 'video-reveal', 'member-picture', 'options', 'decline-url', 'answer', 'copy', 'fill-gaps', 'yes', 'max-spend', 'json', 'review-image-plan', 'request-key', ...checkoutBuildOptions, ...captureFlags];
    const variationSwitches = ['change', 'direction', 'notes', 'version', 'sections', 'yes', 'max-spend', 'file', 'template', 'request-key', 'json'];
    return {
        build: buildSwitches,
        page: buildSwitches,
        templates: ['form', 'template', 'json'],
        ...publishSwitches,
        ...imagePlanSwitches,
        ...imageIdeasSwitches,
        ...mediaSwitches,
        ...compoundEditSwitches,
        ...chatEditSwitches,
        show: ['cursor', 'json'], jobs: ['json'],
        status: ['json'], versions: ['json', 'first-draw', 'version', 'file', 'out'], approve: ['version', 'json'], download: ['version', 'out', 'json'],
        pictures: ['version', 'json'], 'edit-targets': ['version', 'variations', 'json'],
        ...pictureWorkSwitches,
        'swap-picture': ['version', 'slot', 'file', 'alt', 'json'],
        upload: ['entry', 'brand', 'json'],
        restore: ['version', 'expected-head', 'json'], check: ['version', 'run', 'request-key', 'json'],
        ...auditSwitches,
        ...finishReviewSwitches,
        ...funnelSwitches,
        ...funnelProgressSwitches,
        ...guidedStartSwitches,
        'guided-quote': [...guidedStartSwitches['guided-quote'], 'questions', 'outcomes', 'calc-metric', 'calendar-link', 'count', 'items'],
        ...guidedProgressSwitches,
        ...savedTemplatesSwitches,
        ...wordsFirstSwitches,
        ...wordsProgressSwitches,
        ...librarySwitches,
        'library-copy': ['version', 'name', 'request-key', 'json'],
        'swipe-capture': swipeCaptureSwitches['swipe-capture'],
        'swipe-choices': swipeCaptureSwitches['swipe-choices'],
        swipe: swipeCaptureSwitches['swipe-capture'],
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
        ],
        'variation-sections': ['version', 'json'],
        ...ordinaryVariationSwitches,
        variation: variationSwitches,
        iterate: variationSwitches,
        variations: variationSwitches,
    };
}
const showHelp = '  exodus landers show PAGE [--cursor SEQUENCE] [--json]';
const jobsHelp = '  exodus landers jobs [PAGE] [--json]';
export function subcommandHelp(subArg) {
    const sub = subArg ?? process.argv.slice(3).find(arg => !arg.startsWith('-'));
    if (!sub)
        return null;
    if (sub === 'show')
        return showHelp + '\nSee approval, download check, current assets and version history.';
    if (sub === 'jobs')
        return jobsHelp + '\nSee In progress or page work in the latest 50 session jobs.';
    if (sub === 'swipe' || sub === 'swipe-capture') {
        return [
            'Usage:',
            '  exodus landers swipe URL --brand ID --request-key KEY [--product ID] [--json]',
            '  exodus landers swipe-capture URL --brand ID --request-key KEY [--product ID] [--json]',
            '',
            'Capture a public page as a private reference. No remake is started. Omit --product to use the dashboard default.',
            'To match the page to the ad in front of it, pass --ad-hook, --ad-angle and --ad-format to swipe-remake quote.',
            '',
            'exodus landers --help shows everything.',
        ].join('\n');
    }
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
  exodus landers build|page --brand ID --template ID --brief TEXT --offer-url URL
      [--product ID] [--name TEXT] [--cta-text TEXT] [--video-url URL [--video-reveal SECONDS]]
      [--mood raw-ugc|editorial|clinical|bold-dr|clean-editorial|clinical-studio|warm-lifestyle|high-contrast-dr] [--from-ad AD_ID]
      [--questions 3-12] [--outcomes 2-5] [--calc-metric TEXT] [--calendar-link URL] [--count|--items N]
      [--member-picture PATH[,PATH...]] [--answer TEXT-OR-PICTURE-PATH] [--copy FILE] [--no-fill-gaps]
      [--decline-url URL (post-purchase offers only)]
      [--options '[{"id":"option-1","label":"Get 1 kit · $39","url":"https://shop.example/one"},...]']
      [--capture-action HTTPS --capture-email FIELD [--capture-name FIELD] [--capture-consent FIELD] [--capture-hidden 'list=weekly']]
      --yes --max-spend USD [--request-key UUID] [--json]
      After a lost reply, repeat with the printed --request-key so the same order resumes instead of paying again.
  exodus landers build --brand ID --template-id SAVED_ID --brief TEXT --offer-url URL [--product ID] [--name TEXT]
      [--copy FILE] [--no-fill-gaps] [--review-image-plan] [--request-key UUID] [--json]
  exodus landers build --brand ID --template-id SAVED_ID --quote-token TOKEN --yes --max-spend USD [--json]
${imagePlanHelp}
${checkoutBuildHelp}
  exodus landers status JOB [--json]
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
${compoundEditHelp}
  exodus landers swap-picture PAGE --version CURRENT --slot NUMBER --file PATH [--alt TEXT] [--json]
  exodus landers restore PAGE --version ID --expected-head ID [--json]
  ${checkHelp}
${auditHelp}
${publishHelp}
${finishReviewHelp}
  exodus landers variation-sections PAGE --version ID [--json]
  exodus landers variation|iterate|variations PAGE [--change match-ads|new-angle|fix-weak-spot|visual-refresh|headlines|pictures|both]
      [--direction TEXT] [--notes TEXT] [--version ID [--sections ID[,ID…]]] --yes --max-spend USD [--request-key UUID] [--json]
  ${compoundVariationHelp}
  ${formatVariationHelp}
${ordinaryVariationHelp}
  exodus landers download PAGE [--version ID] [--out FOLDER] [--json]
  exodus landers upload HTML-OR-ZIP-OR-FOLDER [--entry EXACT/PAGE.html] [--brand ID] [--json]
      Free. Choose --entry for a package with several HTML pages. Rerun the same import to resume it.
${funnelHelp}
${funnelProgressHelp}
${libraryHelp}
  exodus landers library-copy PAGE --version ID [--name TEXT] --request-key UUID [--json]
${swipeCaptureHelp}
  (Alias: exodus landers swipe URL --brand ID --request-key KEY [--product ID] [--json])
${swipeChoicesHelp}
${swipeRemakeHelp}
  Whole-lander swipe depth (copy + layout + images): --swipe-level|--depth|--level <1-5|L1-L5> (default L3; --level also accepts rhythm|new-angle for directed writing).
  Page-aware swipe inputs (quote): [--picks LIST] [--items N] [--questions N] [--outcomes N] [--video-url URL] [--offer-note TEXT] [--angle TEXT] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc].
${guidedStartHelp}
  Guided quote also accepts [--questions 3-12] [--outcomes 2-5] [--calc-metric TEXT] [--calendar-link URL] [--count|--items N].
${guidedProgressHelp}
${savedTemplatesHelp}
${wordsFirstHelp}
${wordsProgressHelp}

The dashboard supplies brand/product/template IDs. Omit --product for No product.
The quoted amount for an ordinary build or wording variation is an upper spending limit. Scripts must supply --yes and a sufficient --max-spend for quoted jobs.
Progress and quotes go to stderr; --json writes the final result to stdout.`;

import { dirname, resolve } from 'node:path';
import { localFileName, readLocalJson } from '../../lib/landers-local-file.js';
import { ensurePinnedLandersBrand } from '../../lib/landers-brand-pin.js';
import { resumeFunnel, saveFunnel } from '../../lib/landers-upload-funnel.js';
import { outsideLine } from '../../lib/outside-text.js';
export const uploadFunnelHelp = `Usage: exodus landers upload-funnel PLAN.json [--check] [--json]
  Save 2–6 local page folders as one funnel. No writing, image generation or charge.
  Example PLAN.json (replace winter with your active brand slug or ID):
  {
    "name": "Winter Layers", "brand": "winter",
    "product": "none", "persona": "none", "mechanism": "none",
    "steps": [
      {"folder":"story", "name":"Story", "template":"advertorial/n-reasons-listicle",
       "button":"next", "noThanks":"https://shop.example/skip"},
      {"folder":"offer", "name":"Offer", "button":"https://shop.example/buy"}
    ]
  }
  Put index.html and its images in each folder beside PLAN.json. Folders resolve from the plan.
  Mark each button <a data-cta href="#">Continue</a>. To use noThanks, add
  <a data-no-thanks href="#">No thanks</a>. A real address must match the plan.
  data-route-target="next" also marks a button; paired with an "endpoint" Yes link it means No thanks.
  Use next or a full https:// link. At least one choice leads to next except on the last page, which uses links only.
  template is optional: use an ID from exodus landers templates. Product, Persona and Mechanism take
  an ID, an exact name from exodus landers brand-options, or none (also used when omitted).
  --check checks local files and shows your choices without sending anything. Images marked
  data-placeholder-image="what belongs here" make that page a draft.
  Keep PLAN.json.progress.json beside the plan and repeat the same command to continue.
  Optional requestKey: a unique UUID for this funnel. Without it the first save makes one for you.
  For a different funnel use a new plan file and a new key.`;
function fields(value, names) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error('Use a JSON object for the plan and each step.');
    const unknown = Object.keys(value).find(key => !names.includes(key));
    if (unknown)
        throw Error(`Remove the unrecognized field “${unknown}” from the plan.`);
    return value;
}
function text(value, key, limit = 120) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > limit)
        throw Error(`Enter ${key} using 1 to ${limit} characters.`);
    return value.trim();
}
function destination(value, key, last) {
    const link = text(value, key, 2000);
    if (link === 'next' && !last)
        return link;
    if (/^https:\/\/[^/\\\s?#]/i.test(link) && !/[\\\s]/.test(link) && URL.canParse(link)) {
        const url = new URL(link);
        if (!url.username && !url.password)
            return link;
    }
    throw Error(`Use ${last ? '' : 'next or '}a full https:// link for ${key}.`);
}
function step(value, base, last) {
    const row = fields(value, ['folder', 'name', 'template', 'button', 'noThanks']);
    const button = destination(row.button, 'button', last);
    const noThanks = row.noThanks === undefined ? undefined : destination(row.noThanks, 'noThanks', last);
    if (!last && button !== 'next' && noThanks !== 'next')
        throw Error('Send the button or No thanks to next so the following page can open.');
    const folder = resolve(base, localFileName(text(row.folder, 'folder', 4096)));
    const template = row.template === undefined ? undefined : text(row.template, 'template', 256);
    return { folder, name: text(row.name, 'the page name'), template, button, noThanks };
}
async function execute(args, check, explicitBrand) {
    const state = { ordinal: 1, prior: 0, pages: [] };
    try {
        if (args.length !== 1)
            throw Error('Choose one PLAN.json file with exodus landers upload-funnel PLAN.json.');
        const path = resolve(localFileName(args[0]));
        const raw = fields(await readLocalJson(path, 1024 * 1024), ['requestKey', 'name', 'brand', 'product', 'persona', 'mechanism', 'steps']);
        const name = text(raw.name, 'the funnel name'), brand = text(raw.brand, 'the brand');
        if (explicitBrand !== undefined) {
            if (typeof explicitBrand !== 'string' || !explicitBrand.trim()) {
                throw Error('Use the same brand in --brand and the funnel plan.');
            }
            const explicit = explicitBrand.trim();
            if (explicit.toLowerCase() !== brand.toLowerCase()) {
                if (check)
                    throw Error('Use the same brand in --brand and the funnel plan.');
                const active = await ensurePinnedLandersBrand(explicit);
                const matchesActive = (value) => value === active.workspaceId || value.toLowerCase() === active.slug?.toLowerCase();
                if (!matchesActive(explicit) || !matchesActive(brand)) {
                    throw Error('Use the same brand in --brand and the funnel plan.');
                }
            }
        }
        const pick = (key) => raw[key] === undefined ? 'none' : text(raw[key], key, 256);
        const choices = { product: pick('product'), persona: pick('persona'), mechanism: pick('mechanism') };
        const requestKey = raw.requestKey === undefined ? undefined : text(raw.requestKey, 'requestKey');
        if (requestKey && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestKey))
            throw Error('Use a unique UUID for requestKey or leave it out.');
        const prior = check ? undefined : await resumeFunnel(path, brand, requestKey, state);
        if (!Array.isArray(raw.steps) || raw.steps.length < 2 || raw.steps.length > 6)
            throw Error('List 2 to 6 pages in steps, in funnel order.');
        const steps = raw.steps.map((row, i, rows) => {
            state.ordinal = i + 1;
            return step(row, dirname(path), i === rows.length - 1);
        });
        state.ordinal = 1;
        return await saveFunnel({ path, name, brand, choices, requestKey, steps }, state, check, prior);
    }
    catch (error) {
        const message = outsideLine(error instanceof Error ? error.message : '', 400) || 'Could not save this page.';
        const reminder = state.prior > state.pages.length ? '; earlier pages are saved, so keep the same plan and progress file' : '';
        return { status: 'partial', pages: state.pages, failedOrdinal: state.ordinal,
            error: message.replace(/\.\s+(?=[A-Z])/g, '; ').replace(/[.; ]*$/, '') + reminder + '.', links: state.pages.map(p => p.dashboardUrl) };
    }
}
export async function runUploadFunnel(args, flags) {
    if (flags.check !== undefined && flags.check !== true)
        throw Error('--check does not take a value.');
    const reply = await execute(args, flags.check === true, flags.brand);
    if (reply.status === 'partial')
        process.exitCode = 1;
    if (flags.json)
        return console.log(JSON.stringify(reply));
    if (reply.status === 'checked') {
        console.log(`Local check only. Brand: ${outsideLine(reply.brand)} · Product: ${outsideLine(reply.product)} · Persona: ${outsideLine(reply.persona)} · Mechanism: ${outsideLine(reply.mechanism)}`);
    }
    else if (reply.status === 'done')
        console.log(`Open funnel: ${reply.dashboardUrl}`);
    for (const page of reply.pages) {
        console.log(`${page.ordinal}. ${outsideLine(page.name)}${page.draft ? ' · Draft · Images Missing' : ''}${'dashboardUrl' in page ? `: ${page.dashboardUrl}` : ''}`);
        if ('parentPageId' in page && page.parentPageId)
            console.log(`Variation of page ${page.parentPageId}.`);
        if (page.removedMetadata)
            console.log(`Removed on download: ${outsideLine(page.removedMetadata.join(', '))}`);
    }
    if (reply.status === 'partial')
        console.log(`Page ${reply.failedOrdinal}: ${reply.error}\nRun the same command to continue.`);
}

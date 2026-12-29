import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import JSZip from 'jszip';
import { apiGetDashboard, apiPostDashboard, getDashboardUrl } from './client.js';
import { catalog, follow, LandersCliError, versions, type Job } from './landers-api.js';
import { brandPicks } from './landers-brand-choices.js';
import { ensurePinnedLandersBrand } from './landers-brand-pin.js';
import { unwrap, type ProgressResponse } from './landers-funnel-requests.js';
import { createLocalFile, readLocalJson, replaceLocalText } from './landers-local-file.js';
import { packetFor, uploadPage, landerVersionDashboardUrl } from './landers-upload.js';
import { parse, type DefaultTreeAdapterTypes as Dom } from 'parse5';
import { UPLOAD_LIMITS, UPLOAD_WORDS, uploadFailureWords } from './landers-upload-archive.js';

export type FunnelStep = { folder: string; name: string; template?: string; button: string; noThanks?: string };
type Plan = { path: string; name: string; brand: string; choices: { product: string; persona: string; mechanism: string };
  requestKey?: string; steps: FunnelStep[] };
type Pin = { pageId: string; versionId: string };
type Summary = { name: string; draft?: boolean; removedMetadata?: string[] };
export type SavedPage = Pin & Summary & { ordinal: number; dashboardUrl: string; parentPageId?: string };
type State = { ordinal: number; prior: number; pages: SavedPage[] };
const root = '/api/v2/landers/funnels';

// Keep the author's HTML (including quiz code) intact outside the marked attributes.
// Conversion tracking and the route to the next page are independent on a Yes/No offer.
function bindings(html: string, step: FunnelStep) {
  const anchors: { start: number; end: number; href: string; next: boolean; decline: boolean }[] = [];
  const edits: { start: number; end: number; value: string }[] = [];
  let paired = false;
  function visit(node: Dom.Element, template: boolean) {
    const loc = node.sourceCodeLocation;
    const attr = (key: string) => node.attrs.find(a => a.name === key)?.value.trim();
    const marked = attr('data-no-thanks') !== undefined || attr('data-route-target') !== undefined ||
      (attr('data-cta') ?? 'false').toLowerCase() !== 'false';
    if (node.tagName === 'form' && attr('action') === '#') throw Error('Give the form a real submission address instead of #.');
    if (node.tagName === 'area' && attr('href') === '#') throw Error('Add a destination to the image map link.');
    if (node.tagName === 'button' && marked) throw Error('Use an <a> link instead of a marked <button> for a funnel choice.');
    if (node.tagName !== 'a' || !loc?.startTag) return;
    if (template && (marked || attr('href') === '#')) throw Error('Move the funnel link out of the template and onto the page.');
    const target = attr('data-route-target')?.toLowerCase();
    const href = attr('href');
    const decline = attr('data-no-thanks') !== undefined;
    const cta = attr('data-cta');
    if (!decline && target !== 'endpoint' && target !== 'next' && (cta === undefined || cta.toLowerCase() === 'false')) {
      if (href === '#') throw Error('Mark the empty link with data-cta or data-no-thanks.');
      return;
    }
    if (!href || attr('disabled') !== undefined || attr('aria-disabled') === 'true' || attr('onclick') !== undefined) {
      throw Error('Use a working link with href="#" or the planned address for each button.');
    }
    paired ||= target === 'endpoint';
    for (const key of ['data-cta', 'data-no-thanks', 'data-route-target', 'data-route-link']) {
      const range = loc.attrs?.[key];
      if (range) edits.push({ start: range.startOffset, end: range.endOffset, value: '' });
    }
    const range = loc.attrs!.href;
    anchors.push({ start: range.startOffset, end: range.endOffset, href, next: target === 'next', decline });
  }
  // parse5 keeps inert template contents outside childNodes. They may be shown by the quiz later.
  const stack: { node: Dom.Node; template: boolean }[] = [{ node: parse(html, { sourceCodeLocationInfo: true }), template: false }];
  while (stack.length) {
    const { node, template } = stack.pop()!;
    if ('tagName' in node) visit(node, template);
    if ('content' in node) stack.push({ node: node.content, template: true });
    if ('childNodes' in node) for (const child of node.childNodes) stack.push({ node: child, template });
  }
  let buttons = 0, declines = 0;
  for (const link of anchors) {
    const decline = link.decline || (paired && link.next);
    if (decline) declines++; else buttons++;
    const destination = decline ? step.noThanks : step.button;
    if (!destination) throw Error('Add noThanks to this step or remove its No thanks marker.');
    if (link.href !== '#' && link.href !== destination) {
      throw Error(`The ${decline ? 'No thanks' : 'button'} address “${link.href}” does not match “${destination}” in the plan.`);
    }
    const marker = decline ? 'data-no-thanks data-cta="false"' : 'data-cta="true" data-route-target="endpoint"';
    const value = destination === 'next' ? (decline ? 'decline' : 'next')
      : `${marker} href="${destination.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`;
    edits.push({ start: link.start, end: link.end, value });
  }
  if (!buttons) throw Error('Mark the main link with data-cta and href="#".');
  if (step.noThanks && !declines) throw Error('Mark the No thanks link with data-no-thanks and href="#".');
  edits.sort((a, b) => a.start - b.start);
  return (next: string, key: string) => {
    let at = 0, out = '';
    for (const edit of edits) {
      const marker = edit.value === 'decline' ? 'data-no-thanks' : edit.value === 'next' ? 'data-cta="true"' : null;
      out += html.slice(at, edit.start) + (marker
        ? `${marker} data-route-target="next" data-route-link href="${next.replaceAll('&', '&amp;')}"` : edit.value);
      at = edit.end;
    }
    // Upload also identifies a file by its bytes. Keep identical last pages in distinct funnels separate.
    return out + html.slice(at) + `<!-- exodus-funnel-step:${key} -->`;
  };
}

async function checkStep(step: FunnelStep, ordinal: number) {
  const stat = await lstat(step.folder).catch(() => undefined);
  if (!stat?.isDirectory()) throw Error(`Choose a local page folder for “${step.name}”.`);
  const { bytes, intent, report } = await packetFor(step.folder).catch(error => {
    if (!(error instanceof Error)) throw error;
    if (error.message.includes('--entry') || error.message === UPLOAD_WORDS.choosePage || error.message === UPLOAD_WORDS.noHtml) {
      throw Error(`Put one index.html in the “${basename(step.folder)}” folder.`);
    }
    throw Error(uploadFailureWords(error.message) ?? error.message);
  });
  const missing = [...report.missing, ...report.missingLinks.filter(link => link !== '#')];
  if (missing.length) throw Error(`Missing files or links: ${missing.join(', ')}.`);
  const zip = await JSZip.loadAsync(bytes);
  const entry = zip.file(report.page)!;
  const html = await entry.async('string');
  let render: (next: string, key: string) => string;
  try { render = bindings(html, step); }
  catch (error) { throw Error(`Page ${ordinal} (${step.name}): ${error instanceof Error ? error.message : 'Check the links.'}`); }
  const size = Buffer.byteLength(render('/landers/funnels/' + 'x'.repeat(64) + '?rev=1&hop=' + 'x'.repeat(64), 'x'.repeat(64)));
  if (size > UPLOAD_LIMITS.htmlBytes || bytes.byteLength + size - Buffer.byteLength(html) > UPLOAD_LIMITS.archiveBytes) {
    throw Error('This page is too large with its funnel links.');
  }
  const summary = { ordinal, name: step.name, ...(report.placeholderImages.length && { draft: true }),
    ...(report.removedMetadata && { removedMetadata: report.removedMetadata }) };
  return { summary, digest: intent.sha256, async stage(file: string, next: string, key: string) {
    zip.file(report.page, render(next, key), { date: entry.date, createFolders: false });
    await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }), { flag: 'wx' });
  } };
}

async function post<T>(action: string, body: object) {
  const result = await apiPostDashboard<T & { error?: string }>(`${root}/${action}`, body);
  return unwrap<T>(result, 'FUNNEL_UPLOAD', 'Could not confirm the saved funnel');
}

function hash(...values: unknown[]) {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

// A workspace may share version history across accounts. Only the request-key lookup
// is scoped to the person who placed this upload, so never adopt from a sidecar alone.
async function receipt(key: string, expected?: Pin) {
  const query = encodeURIComponent(`cli-upload:${key}`);
  const result = await apiGetDashboard<Job>(`/api/v2/landers/jobs?requestKey=${query}`);
  if (!result.ok) {
    if (result.status === 404 && !expected) return;
    if (result.status === 404) throw Error('Could not find this saved page on your account.');
    if (!result.status) throw Error('The connection dropped while confirming the saved page.');
    throw Error(`Exodus could not confirm the saved page (HTTP ${result.status}).`);
  }
  const job = result.data;
  if (!expected && !job.pageId && (job.status === 'failed' || job.status === 'cancelled')) {
    return { retry: true as const };
  }
  const done = job.status === 'queued' || job.status === 'running' ? await follow(job.jobId) : job;
  if (done.status !== 'done' || !done.pageId || !done.versionId ||
    expected && (done.pageId !== expected.pageId || done.versionId !== expected.versionId)) {
    throw Error('This page does not match the confirmed upload.');
  }
  return { pin: { pageId: done.pageId, versionId: done.versionId } };
}

type Progress = { requestKey: string; scope: string; routeId?: string; keys: string[]; pages: Pin[]; retries: Record<number, number>;
  summaries?: Summary[] };

async function confirmPage(pin: Pin, summary: Summary, state: State) {
  if (state.pages.some(page => page.pageId === pin.pageId)) throw Error('Exodus did not confirm a separate page for this step.');
  const current = await versions(pin.pageId);
  if (current.pageId !== pin.pageId || current.currentVersionId !== pin.versionId) throw Error(`Saved page ${state.ordinal} changed in Exodus; open it before continuing.`);
  state.pages.push({ ordinal: state.ordinal, name: summary.name, ...(summary.draft && { draft: true }),
    ...(current.parentPageId && { parentPageId: current.parentPageId }),
    ...(summary.removedMetadata && { removedMetadata: summary.removedMetadata }),
    pageId: pin.pageId, versionId: pin.versionId, dashboardUrl: landerVersionDashboardUrl(pin.pageId, pin.versionId) });
}

// Confirm earlier pages before checking new input. Even a broken step or a missing
// local folder must not make a partially saved funnel look like a brand new one.
export async function resumeFunnel(path: string, brand: string, requestKey: string | undefined, state: State) {
  const file = `${path}.progress.json`;
  const exists = await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!exists) return;
  const saved = await readLocalJson(file, 64 * 1024).catch(() => {
    throw Error(`Cannot read ${basename(file)}; restore the original progress file before continuing.`);
  }) as Progress;
  if (!saved?.requestKey || requestKey && requestKey !== saved.requestKey || !saved.scope ||
    !saved.retries || !Array.isArray(saved.keys) || !Array.isArray(saved.pages) || saved.pages.length > saved.keys.length) {
    throw Error(`Keep ${basename(file)} with its original plan and brand; restore the original file before continuing.`);
  }
  state.prior = saved.pages.length;
  if (!saved.keys.length) return saved;
  const active = await ensurePinnedLandersBrand(brand);
  if (brand !== active.workspaceId && brand.toLowerCase() !== active.slug?.toLowerCase()) throw Error('This funnel belongs to another brand.');
  for (const [i, key] of saved.keys.entries()) {
    state.ordinal = i + 1;
    const attempt = saved.retries[i];
    const found = await receipt(attempt ? hash(key, attempt) : key, saved.pages[i]);
    if (!found && !saved.pages[i]) {
      // Server confirmed 404 for an unconfirmed pending step: clear its stale key so the step can be fixed and retried.
      saved.keys.length = i;
      break;
    }
    if (found?.retry) {
      // A terminal failure with no page is safe to correct; a lost reply is not.
      saved.keys.length = i;
      saved.retries[i] = (attempt ?? 0) + 1;
    }
    if (!found?.pin) break;
    saved.pages[i] = found.pin;
    state.prior = saved.pages.length;
    await confirmPage(found.pin, saved.summaries?.[i] ?? { name: `Page ${i + 1}` }, state);
  }
  state.ordinal = 1;
  return saved;
}

export async function saveFunnel(plan: Plan, state: State, check: boolean, prior?: Progress) {
  const checked = [];
  for (const [i, step] of plan.steps.entries()) {
    state.ordinal = i + 1;
    checked.push(await checkStep(step, state.ordinal));
  }
  if (check) return { status: 'checked' as const, brand: plan.brand, ...plan.choices, pages: checked.map(c => c.summary) };
  state.ordinal = 1;
  const { workspaceId, brand, slug } = await ensurePinnedLandersBrand(plan.brand);
  if (!brand || brand.id !== workspaceId || plan.brand !== workspaceId && plan.brand.toLowerCase() !== slug?.toLowerCase()) {
    throw Error('This funnel belongs to another brand.');
  }
  const { product, persona, mechanism } = plan.choices;
  const picks = await brandPicks({ ...(product.toLowerCase() !== 'none' && { product }), persona, mechanism }, brand);
  const options = { productId: picks.productId ?? 'none', personaId: picks.personaId ?? 'none', mechanismId: picks.mechanismId ?? 'none' };
  if (plan.steps.some(s => s.template)) {
    const templates = new Set((await catalog()).forms.flatMap(f => f.templates.map(t => t.id)));
    for (const [i, step] of plan.steps.entries()) if (step.template && !templates.has(step.template)) {
      state.ordinal = i + 1;
      throw Error(`Choose a template from exodus landers templates instead of “${step.template}”.`);
    }
  }
  const file = `${plan.path}.progress.json`;
  const scope = hash(getDashboardUrl(), workspaceId, plan.name, options, plan.steps.length);
  const saved: Progress = prior ?? { requestKey: plan.requestKey ?? randomUUID(), scope, keys: [], pages: [], retries: {} };
  if (saved.scope !== scope) throw Error('This progress file belongs to a different plan or brand; use the original plan to continue.');
  if (!prior) {
    try { await createLocalFile(file, JSON.stringify(saved)); }
    catch (error) {
      if (error instanceof Error && error.message.includes('already exists')) {
        throw Error(`Another save started with ${basename(file)}; wait for it to finish and run the same plan again.`);
      }
      throw error;
    }
  }
  const persist = () => replaceLocalText(file, JSON.stringify(saved));
  const keys = checked.map(({ digest }, i) => {
    const { folder: _, ...details } = plan.steps[i];
    return hash(saved.requestKey, scope, i, details, digest);
  });
  for (const [i, key] of saved.keys.entries()) {
    state.ordinal = i + 1;
    if (keys[i] !== key) throw Error(`Page ${state.ordinal} changed after saving started; restore its original files and choices to continue.`);
  }
  state.ordinal = 1;
  if (!saved.routeId) {
    const { routeId } = await post<{ routeId: string }>('start', { workspaceId, name: plan.name, requestKey: `upload-${saved.requestKey}`,
      roles: plan.steps.map((_, i) => i === plan.steps.length - 1 ? 'offer' : 'presell'),
      brandSelection: { productIds: picks.productId ? [picks.productId] : [], ...(picks.personaId && { personaId: picks.personaId }), mechanismId: picks.mechanismId } });
    if (!routeId) throw Error('Exodus did not confirm the funnel.');
    saved.routeId = routeId;
    await persist();
  }
  const routeId = saved.routeId;
  const scopeArgs = { workspaceId, routeId, expectedRevision: 1 };
  const board = await post<ProgressResponse>('progress', scopeArgs);
  if (board.revision !== 1 || board.hops.length !== checked.length) throw Error('The saved funnel changed; open it in Exodus before continuing.');
  const dir = await mkdtemp(join(tmpdir(), 'exodus-funnel-'));
  try {
    for (const [i, page] of checked.entries()) {
      state.ordinal = i + 1;
      const step = plan.steps[i], key = keys[i], next = board.hops[i + 1];
      const expected = board.hops[i].accepted;
      if (saved.pages[i]) {
        if (expected && (expected.pageId !== saved.pages[i].pageId || expected.versionId !== saved.pages[i].versionId)) {
          throw Error('The saved funnel now uses a different page or version.');
        }
        continue;
      }
      const attempt = saved.retries[i] ?? 0;
      const requestKey = attempt ? hash(key, attempt) : key;
      let pin = expected ? (await receipt(requestKey, expected))?.pin : undefined;
      if (!pin) {
        const path = join(dir, `${i}.zip`);
        await page.stage(path, next ? `/landers/funnels/${routeId}?rev=1&hop=${next.id}` : '', requestKey);
        saved.keys[i] = key;
        (saved.summaries ??= [])[i] = page.summary;
        await persist();
        // All original references were checked above. Upload treats the new, server-issued
        // dashboard path as a missing local file; it is the only non-file link we introduced.
        const result = await uploadPage(path, undefined, workspaceId, { ...options, name: step.name,
          templateId: step.template, requestKey, allowMissing: !!next }).catch(async error => {
          // Only a definite input refusal unlocks the pending step. On a disconnect,
          // keep the original digest so a retry must find the first request.
          if (error instanceof LandersCliError && error.requestKey === requestKey && (error.httpStatus === 400 || error.httpStatus === 422)) {
            saved.keys.length = i;
            await persist();
          }
          throw error;
        });
        if (!('versionId' in result)) throw Error('Exodus did not confirm the saved page.');
        state.prior = i + 1;
        pin = (await receipt(requestKey, { pageId: result.pageId, versionId: result.versionId }))?.pin;
      }
      if (!pin) throw Error('Exodus did not confirm a separate page for this step.');
      saved.keys[i] = key;
      saved.pages.push(pin);
      state.prior = saved.pages.length;
      await persist();
      await confirmPage(pin, page.summary, state);
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
  for (const [i, hop] of board.hops.entries()) {
    state.ordinal = i + 1;
    const { pageId, versionId } = saved.pages[i];
    if (hop.accepted) continue;
    const pins = { ...hop.pins, previousVersionId: saved.pages[i - 1]?.versionId ?? null };
    const result = await post<{ acceptedVersionId: string }>('adopt', { ...scopeArgs, hopId: hop.id, pins, adoptPageId: pageId, versionId });
    if (result.acceptedVersionId !== versionId) throw Error('Exodus did not confirm the link to this page.');
  }
  const dashboardUrl = `${getDashboardUrl()}/landers/funnels/${encodeURIComponent(routeId)}`;
  return { status: 'done' as const, routeId, dashboardUrl, pages: state.pages, links: [dashboardUrl, ...state.pages.map(p => p.dashboardUrl)] };
}

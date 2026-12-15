import { apiGet } from '../../lib/client.js';
import { redactEmails } from '../../lib/redact-emails.js';
import { privateLabel } from '../../lib/redact-links.js';
import { terminalText } from '../brand/info.js';
const label = (text) => redactEmails(privateLabel(text));
function project(action, data) {
    if (action === 'jobs' && data.jobs)
        return { more: data.more,
            jobs: data.jobs.map(({ id, pageId, name, status, kind, next, reason, updatedAt }) => ({ id, pageId, name: name && label(name), status, kind, next, reason: reason && label(reason), updatedAt })) };
    if (action === 'show' && data.name !== undefined && data.versions && data.assets) {
        const { pageId, name, versionId, status, check, moreChecks, approved, cursor } = data;
        return { pageId, name: label(name), versionId, status, check, moreChecks, approved, cursor,
            versions: data.versions.map(({ id, sequence, operation, createdAt, pendingImagePlan }) => ({ id, sequence, operation, createdAt, pendingImagePlan })),
            assets: data.assets.map(({ type, bytes }) => ({ type: label(type), bytes })) };
    }
    throw Error();
}
function lines(data) {
    const out = [];
    if (data.versions) {
        out.push(`${data.pageId}  ${data.name}  ${data.status}  ${data.approved ? 'approved' : 'not approved'}  Download check: ${data.check}`);
        if (data.moreChecks)
            out.push('Only the latest 50 checks were searched. Older checks exist.');
        for (const v of data.versions)
            out.push(`v${v.sequence}  ${v.id}  ${v.operation}${v.id === data.versionId ? '  current' : ''}${v.pendingImagePlan ? '  picture review' : ''}`);
        out.push('Current assets');
        for (const a of data.assets ?? [])
            out.push(`${a.type}  ${a.bytes} bytes`);
    }
    for (const j of data.jobs ?? [])
        out.push([j.id, j.pageId, j.name, j.kind, j.status, j.next, j.reason].filter(Boolean).join('  '));
    if (!out.length)
        out.push('No items in this view.');
    if (data.more)
        out.push('This view may omit older items.');
    if (data.cursor)
        out.push('Continue with --cursor ' + data.cursor);
    return out;
}
export async function readCommand(action, args, json) {
    const params = new URLSearchParams();
    const invalid = 'Check the page and options with exodus landers --help.';
    const fail = (error) => {
        process.exitCode = 1;
        return json ? JSON.stringify({ error }) : error;
    };
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--json')
            continue;
        if (action === 'show' && arg === '--cursor' && !params.has('cursor')) {
            const cursor = args[++i];
            if (!/^[1-9]\d*$/.test(cursor) || !Number.isSafeInteger(Number(cursor)))
                return fail(invalid);
            params.set('cursor', cursor);
        }
        else if (!params.has('page') && /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,127}$/.test(arg)) {
            params.set('page', arg);
        }
        else
            return fail(invalid);
    }
    if (action === 'show' && !params.has('page'))
        return fail(invalid);
    const path = '/api/v2/member/landers/' + action + (params.size ? '?' + params : '');
    try {
        const res = await apiGet(path, { redirect: 'error' });
        if (res.status === 404 && res.data?.error?.code === 'PAGE_NOT_FOUND')
            return fail('Page not found.');
        if (!res.ok)
            return fail(res.status === 401 ? 'Use a personal Exodus key.'
                : res.status === 403 ? 'Check Landers access and the active brand in the dashboard.'
                    : 'Check the page and active brand. An older server may need an update to support Landers.');
        const data = project(action, res.data);
        return json ? JSON.stringify(data) : lines(data).map(line => terminalText(line).replaceAll('\n', '\\n').replaceAll('\t', '\\t')).join('\n');
    }
    catch {
        return fail('Could not read Landers. Check the page and active brand.');
    }
}

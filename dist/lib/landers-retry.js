import { apiGetDashboard } from './client.js';
import * as api from './landers-api.js';
const ALREADY_ADMITTED_RE = /already in use|already exists|already been requested|already pending|already admitted|delivery is unconfirmed/i;
export function isAlreadyAdmittedMessage(status, message) {
    return status === 409 || (typeof message === 'string' && ALREADY_ADMITTED_RE.test(message));
}
export function isAlreadyAdmittedError(err) {
    if (!err || typeof err !== 'object')
        return false;
    const msg = err instanceof Error ? err.message : String(err);
    const status = 'httpStatus' in err && typeof err.httpStatus === 'number'
        ? err.httpStatus
        : undefined;
    return isAlreadyAdmittedMessage(status, msg);
}
export function isSwipeOpenAlreadyAdmitted(status, message) {
    return isAlreadyAdmittedMessage(status, message)
        || (status === 404 && typeof message === 'string' && /capture or its choices changed/i.test(message));
}
const normalizeWriter = (choice) => choice?.trim() || 'opus-5.6';
function describeOrderMismatch(existing, expected) {
    const existingKind = existing.kind || existing.command?.kind;
    if (existingKind !== expected.kind) {
        return `existing request is "${existingKind ?? 'unknown'}", not "${expected.kind}"`;
    }
    const existingWriter = normalizeWriter(existing.writerModel ?? existing.modelOverrides?.writerModel);
    const expectedWriter = normalizeWriter(expected.writerModel);
    if (existingWriter !== expectedWriter) {
        return `existing request uses writer "${existingWriter}", not "${expectedWriter}"`;
    }
    if (expected.imageModel && expected.imageModel !== (existing.modelOverrides?.imageModel ?? 'flare')) {
        return `existing request uses a different image model, not "${expected.imageModel}"`;
    }
    if (expected.kind === 'remake' || expected.kind === 'iterate') {
        const existingPage = existing.basePageId ?? existing.pageId;
        if (existingPage && existingPage !== expected.pageId) {
            return `existing request targets page ${existingPage}, not ${expected.pageId}`;
        }
        if (expected.versionId && existing.sourceVersionId && existing.sourceVersionId !== expected.versionId) {
            return `existing request targets version ${existing.sourceVersionId}, not ${expected.versionId}`;
        }
        if (expected.kind === 'remake' && expected.mode && existing.command?.mode && existing.command.mode !== expected.mode) {
            return `existing request uses mode "${existing.command.mode}", not "${expected.mode}"`;
        }
        if (expected.kind === 'iterate' && expected.scope && existing.command?.scope && existing.command.scope !== expected.scope) {
            return `existing request uses scope "${existing.command.scope}", not "${expected.scope}"`;
        }
    }
    else if (expected.kind === 'build' && expected.templateId && existing.command?.templateId && existing.command.templateId !== expected.templateId) {
        return `existing request uses template "${existing.command.templateId}", not "${expected.templateId}"`;
    }
    return null;
}
export function expectedRetryOrder(order) {
    if (order.kind === 'variation' && order.pageId) {
        return {
            kind: 'iterate',
            pageId: order.pageId,
            versionId: order.versionId,
            writerModel: order.writerModel,
            imageModel: order.imageModel,
            scope: order.sections?.length ? 'slices' : 'page',
        };
    }
    if (order.kind === 'page') {
        return { kind: 'build', templateId: order.templateId, writerModel: order.writerModel, imageModel: order.imageModel };
    }
    return null;
}
export async function lookupJobByRequestKey(lookupKey, displayKey, expected) {
    const res = await apiGetDashboard(`/api/v2/landers/jobs?requestKey=${encodeURIComponent(lookupKey)}`);
    if (!res.ok || !res.data?.jobId)
        return null;
    const mismatch = describeOrderMismatch(res.data, expected);
    if (mismatch) {
        throw new api.LandersCliError(`Request key ${displayKey} belongs to a different order (${mismatch}). Use a new --request-key for a new order.`, { code: 'REQUEST_KEY_MISMATCH', jobId: res.data.jobId, requestKey: displayKey });
    }
    return res.data;
}
export async function resumeAdmittedOrder(order, err, opts) {
    if (!opts.explicitKey || !isAlreadyAdmittedError(err))
        return null;
    const expected = expectedRetryOrder(order);
    if (!expected)
        return null;
    const existing = await lookupJobByRequestKey(order.requestKey, order.requestKey, expected);
    if (!existing)
        return null;
    if (existing.status === 'queued' && !existing.dispatched) {
        throw new api.LandersCliError(`Request ${existing.jobId} was accepted for --request-key ${order.requestKey} but was never dispatched (nothing was charged). Cancel that request and retry with a new --request-key.`, { code: 'JOB_NOT_DISPATCHED', jobId: existing.jobId, requestKey: order.requestKey });
    }
    console.error(`Resuming existing request ${existing.jobId} (${existing.status}) for --request-key ${order.requestKey}.`);
    if (!opts.wait) {
        return {
            jobId: existing.jobId,
            status: existing.status,
            requestKey: order.requestKey,
            resumed: true,
            ...(opts.maxCostMicros !== undefined ? { maxCostMicros: opts.maxCostMicros } : {}),
        };
    }
    const done = await api.follow(existing.jobId, opts.followOpts);
    return { ...done, resumed: true };
}

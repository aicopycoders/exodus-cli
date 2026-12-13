const PROD_BACKEND = "accomplished-tapir-106";
const DEV_BACKEND = "good-cod-360";
const PLACEHOLDER_MARK = "YOUR-EXODUS-BACKEND";
export function isPlaceholderApiUrl(apiUrl) {
    return !apiUrl || apiUrl.includes(PLACEHOLDER_MARK);
}
function hostLabel(apiUrl) {
    try {
        return new URL(apiUrl).host;
    }
    catch {
        return apiUrl || "(no EXODUS_API_URL set)";
    }
}
export function describeServer(apiUrl) {
    const host = hostLabel(apiUrl);
    if (isConvexHostOf(host, PROD_BACKEND))
        return "live (xo.copycoders.ai)";
    if (isConvexHostOf(host, DEV_BACKEND))
        return "dev (dev.xo.copycoders.ai)";
    if (/\.convex\.(site|cloud)$/i.test(host))
        return "custom Exodus server";
    return host;
}
function isConvexHostOf(host, deployment) {
    return host === `${deployment}.convex.site` || host === `${deployment}.convex.cloud`;
}
export function auth401Hint(apiUrl) {
    const server = describeServer(apiUrl);
    return [
        `This API key was rejected by the Exodus server (${server}, HTTP 401).`,
        `Keys are environment-bound — this key may belong to another Exodus environment.`,
        `Run \`exodus init\` and paste your .env block from Settings → Claude Code on the dashboard you signed up on (xo.copycoders.ai or dev.xo.copycoders.ai).`,
        `Then re-run \`exodus whoami\`.`,
    ].join("\n");
}

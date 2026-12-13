// Stable infra identifiers for the two Exodus stacks. Mirrors the dev marker
// in client.ts's DEV_BACKEND_DASHBOARDS; kept local so this module stays a
// dependency-free pure helper that doctor + whoami can both import.
const PROD_BACKEND = "accomplished-tapir-106";
const DEV_BACKEND = "good-cod-360";
const PLACEHOLDER_MARK = "YOUR-EXODUS-BACKEND";

/** True when EXODUS_API_URL is unset or still the shipped placeholder. */
export function isPlaceholderApiUrl(apiUrl: string): boolean {
  return !apiUrl || apiUrl.includes(PLACEHOLDER_MARK);
}

function hostLabel(apiUrl: string): string {
  try {
    return new URL(apiUrl).host;
  } catch {
    return apiUrl || "(no EXODUS_API_URL set)";
  }
}

/** #3237: which server a command talks to, in plain dashboard terms without internal deployment names. */
export function describeServer(apiUrl: string): string {
  const host = hostLabel(apiUrl);
  if (isConvexHostOf(host, PROD_BACKEND)) return "live (xo.copycoders.ai)";
  if (isConvexHostOf(host, DEV_BACKEND)) return "dev (dev.xo.copycoders.ai)";
  if (/\.convex\.(site|cloud)$/i.test(host)) return "custom Exodus server";
  return host;
}

function isConvexHostOf(host: string, deployment: string): boolean {
  return host === `${deployment}.convex.site` || host === `${deployment}.convex.cloud`;
}

/**
 * Actionable message for an auth failure. A bare "HTTP 401" sent a prior
 * operator chasing a "dead key"; the real cause is almost always a key sent
 * to the wrong (environment-bound) backend. Name the environment without
 * exposing internal deployment names.
 */
export function auth401Hint(apiUrl: string): string {
  const server = describeServer(apiUrl);
  return [
    `This API key was rejected by the Exodus server (${server}, HTTP 401).`,
    `Keys are environment-bound — this key may belong to another Exodus environment.`,
    `Run \`exodus init\` and paste your .env block from Settings → Claude Code on the dashboard you signed up on (xo.copycoders.ai or dev.xo.copycoders.ai).`,
    `Then re-run \`exodus whoami\`.`,
  ].join("\n");
}

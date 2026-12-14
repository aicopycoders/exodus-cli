/**
 * Local loopback-only fake-Sentry crash relay demo (zero external network, COP-863).
 *
 * Run with: npx tsx exodus/scripts/demo-cli-crash.ts
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { ActionCtx } from "../../convex/_generated/server.js";
import * as cliCrashNs from "../../convex/http/cliCrash.js";
import { CLI_CRASH_SENT_NOTICE, reportCliCrash } from "../lib/crash-report.js";

const cliCrashMod = (
  "default" in cliCrashNs ? (cliCrashNs as { default: typeof cliCrashNs }).default : cliCrashNs
) as typeof cliCrashNs;
const { handleCliCrashRequest } = cliCrashMod;

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => { data += chunk; });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

async function main() {
  const receivedEnvelopes: string[] = [];

  // 1. Fake Sentry receiver on 127.0.0.1
  const fakeSentry = http.createServer(async (req, res) => {
    if (req.method === "POST" && req.url === "/api/1/envelope/") {
      receivedEnvelopes.push(await readBody(req));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((r) => fakeSentry.listen(0, "127.0.0.1", r));
  const sentryPort = (fakeSentry.address() as AddressInfo).port;
  const fakeDsn = `http://0000000000000000@127.0.0.1:${sentryPort}/1`;

  // 2. Local relay stub running the real Convex handleCliCrashRequest handler
  const fakeRelay = http.createServer(async (req, res) => {
    const raw = await readBody(req);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === "string") headers.set(k, v);
    }
    const webReq = new Request(`http://127.0.0.1${req.url ?? "/"}`, {
      method: req.method,
      headers,
      body: req.method === "POST" ? raw : undefined,
    });
    const fakeCtx: Pick<ActionCtx, "runMutation" | "runQuery"> = {
      runMutation: async () => ({ allowed: true, remaining: 9, retryAfterSeconds: 0 }),
      runQuery: async () => false,
    };
    const reply = await handleCliCrashRequest(fakeCtx as ActionCtx, webReq, {
      env: { SENTRY_DSN: fakeDsn, SENTRY_ENVIRONMENT: "dev" },
      allowLoopback: true,
      authenticate: async (_ctx, r) =>
        r.headers.get("authorization") === "Bearer vad_demo_fake_key_0000"
          ? { userId: "user_2demoClerkId0001", workspaceId: "ws_demo0001" as never, role: "member" }
          : null,
    });
    res.writeHead(reply.status, Object.fromEntries(reply.headers.entries()));
    res.end(await reply.text());
  });
  await new Promise<void>((r) => fakeRelay.listen(0, "127.0.0.1", r));
  const relayPort = (fakeRelay.address() as AddressInfo).port;

  try {
    const fakeErr = new TypeError("Cannot read properties of undefined (reading 'parts')");
    fakeErr.stack = [
      "TypeError: Cannot read properties of undefined (reading 'parts')",
      "    at runVideoJob (/home/member/projects/exodus/dist/commands/video.js:42:11)",
      "    at main (/home/member/projects/exodus/dist/bin/exodus.js:210:5)",
    ].join("\n");

    const result = await reportCliCrash(fakeErr, { switchedOn: true,
      command: "video",
      pkgRoot: "/home/member/projects/exodus",
      env: {
        EXODUS_API_URL: `http://127.0.0.1:${relayPort}`,
        EXODUS_API_KEY: "vad_demo_fake_key_0000",
        OPENAI_API_KEY: "sk-demo-never-leaves-machine-123456",
      },
      version: "2026.12.800-beta.16",
    });

    console.log("CLI crash report result:", JSON.stringify(result));
    if (result.reported) console.log("Member sees:", CLI_CRASH_SENT_NOTICE);
    const envelopeLines = (receivedEnvelopes[0] ?? "").split("\n");
    const eventPayload = envelopeLines[2] ? JSON.parse(envelopeLines[2]) : null;
    console.log("Fake Sentry received event:", JSON.stringify(eventPayload, null, 2));
  } finally {
    fakeRelay.close();
    fakeSentry.close();
  }
}

void main();

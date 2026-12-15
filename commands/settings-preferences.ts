import { apiGet, apiPost } from "../lib/client.js";
import { memberText } from "../lib/redact-links.js";
import { MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE } from "../lib/client-errors.js";

type Account = {
  accountId: string; name: string; lastStatus?: string; lastStartedAt?: number; lastFinishedAt?: number;
  lifetimePulledAt?: number; adsSynced?: number; importing?: { adsSoFar: number };
};
type Reply = {
  value: string | null; proposed?: string; revision?: string; saved?: boolean; changed?: boolean;
  firingCap: number; override?: number;
  accounts: Account[]; canRefresh: boolean; reconnectNeeded: boolean; nextRefreshAllowedAt?: number;
  error?: string | { code: string };
};

const hash = /^[a-f0-9]{64}$/;
function number(value?: number) {
  if (value !== undefined && !Number.isFinite(value)) throw Error();
  return value;
}

function meta(data: Reply) {
  const { canRefresh, reconnectNeeded, nextRefreshAllowedAt } = data;
  if (typeof canRefresh !== "boolean" || typeof reconnectNeeded !== "boolean") throw Error();
  const accounts = data.accounts.map(a => {
    if (a.lastStatus !== undefined && !["running", "continuing", "succeeded", "failed"].includes(a.lastStatus)) throw Error();
    return {
      accountId: memberText(a.accountId), name: memberText(a.name), lastStatus: a.lastStatus,
      lastStartedAt: number(a.lastStartedAt), lastFinishedAt: number(a.lastFinishedAt), adsSynced: number(a.adsSynced),
      lifetimePulledAt: number(a.lifetimePulledAt),
      importing: a.importing && { adsSoFar: number(a.importing.adsSoFar ?? NaN) },
    };
  });
  const lines = accounts.map(a => JSON.stringify(a.name) + " — " + (a.lastStatus ?? "no sync yet") +
    (a.lastStatus === "succeeded" && a.lastFinishedAt !== undefined ? " at " + new Date(a.lastFinishedAt).toISOString() : "") +
    (a.importing ? ", importing (" + a.importing.adsSoFar + " so far)" :
      a.adsSynced === undefined ? "" : ", " + a.adsSynced + " ads synced"));
  if (reconnectNeeded) lines.push("Reconnect Meta in Settings.");
  return { output: { accounts, canRefresh, reconnectNeeded, nextRefreshAllowedAt: number(nextRefreshAllowedAt) },
    text: lines.join("\n") || "No Meta ad accounts connected." };
}

function choice(name: string, value: string | null) {
  if (name === "drive-folder" ? value !== null && value !== "custom" : value !== "on" && value !== "off") throw Error();
  return value;
}

export async function preferences(args: string[], json: boolean, fail: (message: string) => void) {
  const [name, action, input, ...flags] = args;
  const route = "/api/v2/member/settings/" + (name === "meta" ? "meta/status" : name);
  const usage = () => fail("Check exodus settings --help. Preview a set before using --yes --revision <hash>.");
  const print = (output: unknown, text: string) => console.log(json ? JSON.stringify(output) : text);
  const setting = name === "context" || name === "drive-folder";
  const set = setting && action === "set";
  let revision: string | undefined;
  if (set) {
    if (!input?.trim() || input.startsWith("--") || (name === "context" && !["on", "off"].includes(input))) return usage();
    if (flags.length) {
      const index = flags.indexOf("--revision");
      if (flags.length !== 3 || index < 0 || !flags.includes("--yes") || !hash.test(flags[index + 1])) return usage();
      revision = flags[index + 1];
    }
  } else if (name === "image-limits" ? args.length !== 1 :
    args.length !== 2 || action !== (setting ? "show" : "status")) return usage();

  try {
    const response = set
      ? await apiPost<Reply>(route, revision ? { value: input, yes: true, revision } : { value: input })
      : await apiGet<Reply>(route, { redirect: "error" });
    const { data, status } = response;
    if (status === 0 && (data.error === MISSING_API_KEY_MESSAGE || data.error === SETUP_REQUIRED_MESSAGE)) return fail(data.error);
    if (status === 401) return fail("Use your personal Exodus key.");
    if (status === 403 && typeof data.error === "object" && data.error?.code === "DRIVE") return fail("Connect Google Drive in Settings.");
    if (status === 403) return fail("Check access and select the same brand in Settings and the CLI.");
    if (status === 404 && typeof data.error === "object" && data.error?.code === "FOLDER_NOT_FOUND") {
      return fail("No folder with that ID in your connected Google Drive. Use a folder Exodus made.");
    }
    if (status === 404) return fail("This server doesn't support this command yet. Use Settings in the dashboard.");
    if (status === 409) return fail("The setting or requested change differs. Preview it again.");
    if (status === 400 && name === "drive-folder") return fail("Check your folder ID and saved folder in Settings.");
    if (status === 400) return usage();
    if (!response.ok) throw Error();
    if (name === "meta") {
      const result = meta(data);
      return print(result.output, result.text);
    }
    if (name === "image-limits") {
      if (!Number.isInteger(data.firingCap)) throw Error();
      return print({ firingCap: data.firingCap, override: number(data.override) }, "Image batch limit: " + data.firingCap);
    }
    const value = choice(name, data.value);
    const text = name === "context" ? "New Studio chat context: " + value :
      "Google Drive across brands: " + (value ? "Your folder" : "The top of your Google Drive");
    if (!set) return print({ value }, text);
    if (revision) {
      if (data.saved !== true || !value) throw Error();
      return print({ value, saved: true }, "Saved. " + text);
    }
    const proposed = choice(name, data.proposed ?? null);
    if (!proposed || typeof data.revision !== "string" || !hash.test(data.revision)) throw Error();
    const confirm = "\nTo save, repeat with --yes --revision " + data.revision;
    if (name === "drive-folder") {
      if (typeof data.changed !== "boolean") throw Error();
      const change = !data.changed ? "This folder is already selected." :
        value ? "Replace your saved folder across brands." : "Use the supplied folder across brands.";
      return print({ value, proposed, changed: data.changed, revision: data.revision }, text + "\n" + change + confirm);
    }
    return print({ value, proposed, revision: data.revision }, text + " → " + proposed + confirm);
  } catch {
    fail("Could not verify the Settings response. Check the current setting before retrying.");
  }
}

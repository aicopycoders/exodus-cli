import { apiDeleteDashboard, apiGetDashboard, apiPatchDashboard, apiPostDashboard } from "../../lib/client.js";
import { failBrand } from "../../lib/brand-list-json.js";
export const MECHANISMS_HELP = `
  exodus brand mechanisms [list] [--json]
                                Show the brand's mechanisms (the same list as the web Mechanism tab)
  exodus brand mechanisms add "<text>" [--name "<short name>"] [--json]
                                Save a mechanism; the same one twice is kept once
  exodus brand mechanisms edit <id> [--text "<text>"] [--name "<name>"] [--json]
                                Change one (--name "" clears the name; ids come from list)
  exodus brand mechanisms remove <id> [--json]
                                Remove one
  exodus brand mechanisms read-primer [--yes] [--again] [--json]
                                Read the brand's Default primer for mechanisms, as the web tab does.
                                One AI call on your own OpenRouter key: without --yes it shows the
                                price and stops. --again reads a primer that was read already.
                                It replaces the mechanisms an earlier read saved that nobody edited.`;
const realDeps = {
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
};
export const READ_WAIT_MS = 5 * 60 * 1000;
const POLL_MS = 3000;
const ROUTE = "/api/brands/mechanisms";
export function mechanismsFailure(res, fallback) {
    const error = res.data?.error;
    if (res.status === 404 && (error === undefined || error.startsWith("Non-JSON"))) {
        return "This Exodus server has no brand mechanisms yet, so nothing was read or changed.";
    }
    return error ?? fallback;
}
const nameOf = (m) => (m.label ? `${m.label}: ` : "");
function printJson(value) {
    console.log(JSON.stringify(value, null, 2));
}
async function runList(flags) {
    const json = flags["json"] === true;
    const res = await apiGetDashboard(ROUTE);
    if (!res.ok)
        failBrand(mechanismsFailure(res, `HTTP ${res.status}`), json);
    const { brand, mechanisms } = res.data;
    if (json)
        return printJson({ brand, mechanisms });
    console.log(`brand: ${brand}`);
    console.log(`Mechanisms: ${mechanisms.length}`);
    for (const m of mechanisms)
        console.log(`  ${m._id}  ${nameOf(m)}${m.text}`);
    if (mechanisms.length === 0) {
        console.log('Add one: exodus brand mechanisms add "<text>" [--name "<short name>"]');
        console.log("Or read them from the brand primer: exodus brand mechanisms read-primer (shows the price first)");
    }
}
async function runAdd(words, flags) {
    const json = flags["json"] === true;
    const text = words.join(" ").trim();
    if (!text)
        failBrand('brand mechanisms add requires the text: exodus brand mechanisms add "<text>"', json);
    const name = flags["name"];
    const res = await apiPostDashboard(ROUTE, { text, ...(typeof name === "string" ? { label: name } : {}) });
    if (!res.ok)
        failBrand(mechanismsFailure(res, `HTTP ${res.status} saving the mechanism`), json);
    const { brand, mechanism, created } = res.data;
    if (json)
        return printJson({ brand, mechanism, created });
    console.log(created
        ? `✓ added to ${brand}'s mechanisms: ${nameOf(mechanism)}${mechanism.text} (${mechanism._id})`
        : `${brand} already has this mechanism: ${nameOf(mechanism)}${mechanism.text} (${mechanism._id}). Nothing changed.`);
}
async function runEdit(id, flags) {
    const json = flags["json"] === true;
    if (!id)
        failBrand("brand mechanisms edit requires an id (see brand mechanisms list)", json);
    const text = flags["text"];
    const name = flags["name"];
    if (typeof text !== "string" && typeof name !== "string") {
        failBrand('brand mechanisms edit needs --text "<text>" or --name "<name>" (--name "" clears it)', json);
    }
    const res = await apiPatchDashboard(ROUTE, { id, ...(typeof text === "string" ? { text } : {}), ...(typeof name === "string" ? { label: name } : {}) });
    if (!res.ok)
        failBrand(mechanismsFailure(res, `HTTP ${res.status} changing the mechanism`), json);
    const { brand, mechanism, was } = res.data;
    if (json)
        return printJson({ brand, mechanism, was });
    console.log(`✓ changed in ${brand}'s mechanisms: ${nameOf(mechanism)}${mechanism.text}`);
    console.log(`  was: ${nameOf(was)}${was.text}`);
}
async function runRemove(id, flags) {
    const json = flags["json"] === true;
    if (!id)
        failBrand("brand mechanisms remove requires an id (see brand mechanisms list)", json);
    const res = await apiDeleteDashboard(`${ROUTE}?id=${encodeURIComponent(id)}`);
    if (!res.ok)
        failBrand(mechanismsFailure(res, `HTTP ${res.status} removing the mechanism`), json);
    const { brand, mechanism } = res.data;
    if (json)
        return printJson({ brand, removed: mechanism });
    console.log(`✓ removed from ${brand}'s mechanisms: ${nameOf(mechanism)}${mechanism.text}`);
}
async function readState(json) {
    const res = await apiGetDashboard(`${ROUTE}/read`, { poll: true });
    if (!res.ok)
        failBrand(mechanismsFailure(res, `HTTP ${res.status}`), json);
    return res.data;
}
const NOT_CLAIMED = {
    running: "A read of this brand's primer is running already. Wait a few minutes, then run list.",
    done: "This primer was read already. To read it again (it costs the same again): add --again.",
    "no-primer": "This brand has no Default primer to read. Add one: exodus primer add --name <name> --file <path>, then exodus primer set.",
};
async function runReadPrimer(flags, deps) {
    const json = flags["json"] === true;
    const again = flags["again"] === true;
    const state = await readState(json);
    const { estimate } = state;
    if (!state.hasPrimer || !estimate)
        failBrand(NOT_CLAIMED["no-primer"], json);
    if (flags["yes"] !== true) {
        const already = !state.needsPull && !again;
        if (json) {
            return printJson({
                brand: state.brand,
                primerName: state.primerName,
                estimate,
                key: state.key,
                alreadyRead: !state.needsPull,
                latest: state.latest,
                ran: false,
                run: `exodus brand mechanisms read-primer --yes${already ? " --again" : ""}`,
            });
        }
        console.log(`Read ${state.primerName ? `"${state.primerName}", ` : ""}${state.brand}'s Default primer for mechanisms.`);
        console.log(`Price: ${estimate.words} (an estimate, not a cap), one ${estimate.model} call on your own OpenRouter key.`);
        console.log("It saves the mechanisms it finds and replaces the ones an earlier read saved that nobody edited.");
        if (already)
            console.log("This primer was read already: a second read costs the same again.");
        console.log(`To run it: exodus brand mechanisms read-primer --yes${already ? " --again" : ""}`);
        return;
    }
    const res = await apiPostDashboard(`${ROUTE}/read`, {
        ...(again ? { force: true } : {}),
    });
    if (!res.ok)
        failBrand(mechanismsFailure(res, `HTTP ${res.status} starting the read`), json);
    if (res.status !== 202 || !res.data.pullId) {
        const status = res.data.status ?? "unknown";
        failBrand(NOT_CLAIMED[status] ?? `The read did not start (${status}).`, json);
    }
    if (!json)
        console.log(`Reading the primer (${estimate.words}, on your OpenRouter key)…`);
    const deadline = deps.now() + READ_WAIT_MS;
    let latest = null;
    while (deps.now() < deadline) {
        await deps.sleep(POLL_MS);
        const res = await apiGetDashboard(`${ROUTE}/read`, { poll: true });
        if (!res.ok)
            continue;
        latest = res.data.latest;
        if (latest && latest.status !== "running")
            break;
    }
    if (!latest || latest.status === "running") {
        failBrand("The read is still running after 5 minutes. Run exodus brand mechanisms list later.", json);
    }
    if (latest.status === "failed")
        failBrand(`The read failed: ${latest.error ?? "no reason given"}`, json);
    if (json)
        return printJson({ brand: state.brand, ran: true, read: latest });
    console.log(`✓ read: ${latest.found} found, ${latest.added} saved. See them: exodus brand mechanisms list`);
}
export async function runMechanisms(args, flags, deps = realDeps) {
    const sub = args[0];
    if (sub === "list" || sub === undefined)
        return runList(flags);
    if (sub === "add")
        return runAdd(args.slice(1), flags);
    if (sub === "edit")
        return runEdit(args[1], flags);
    if (sub === "remove")
        return runRemove(args[1], flags);
    if (sub === "read-primer")
        return runReadPrimer(flags, deps);
    failBrand(`mechanisms: unknown subcommand "${sub}" (use list | add | edit | remove | read-primer)`, flags["json"] === true);
}

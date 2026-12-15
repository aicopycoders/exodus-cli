import { runMemberEdit } from "./member-edits.js";
import { defaultDeps } from "./workflow/deps.js";
export { resolveWorkflowId } from "./workflow/shared.js";
import { listFlow, describeFlow } from "./workflow/describe.js";
export { formatWorkflowList, deliveryTypeWord, deliveryContractLines, formatDescribe, listFlow, describeFlow } from "./workflow/describe.js";
import { botsFlow } from "./workflow/bots.js";
export { formatBotsList, formatBotDetail, botsFlow } from "./workflow/bots.js";
import { templatesListFlow, templatesExportFlow, schemaFlow } from "./workflow/templatesSchema.js";
import { exportFlow, parseVersionFlag, versionsFlow, importFlow, validateFlow } from "./workflow/importExport.js";
export { workflowFilenameSlug, saveDeliveries } from "./workflow/deliveries.js";
import { statusFlow } from "./workflow/status.js";
export { formatRecentRuns, formatWorkflowRun, statusFlow } from "./workflow/status.js";
import { parseRawInputFlags, rejectTerminalFlag, parseAutoApproveFlag, parseRigOverridesFlag, parseVoicesFlag, parseVoiceTreatmentFlag, parseFillFlag } from "./workflow/runFlags.js";
export { parseRawInputFlags, parseInputFlags, rejectTerminalFlag, parseAutoApproveFlag, parseRigOverridesFlag, parseVoicesFlag, parseVoiceTreatmentFlag, parseFillFlag } from "./workflow/runFlags.js";
export { ASSET_UPLOAD_POLICY } from "./workflow/assetUpload.js";
export { NO_DELIVERIES_WARNING, noDeliveriesWarning, serverWarningsToPrint } from "./workflow/prepareInputs.js";
import { runFlow } from "./workflow/run.js";
import { triggersListFlow, triggersSetEnabledFlow, triggersFireFlow } from "./workflow/triggers.js";
import { inboxFlow } from "./workflow/inbox.js";
export { formatAge, parkBadge, invocationBadge, formatInbox, inboxFlow, INBOX_TRUNCATED } from "./workflow/inbox.js";
import { cancelRunFlow, repairFlow, parseSlotFlags, answerFlow } from "./workflow/parkActions.js";
export { cancelRunFlow, repairFlow, parseSlotFlags, answerFlow } from "./workflow/parkActions.js";
import { checkpointShowFlow } from "./workflow/checkpointShow.js";
export { checkpointShowFlow } from "./workflow/checkpointShow.js";
import { checkpointApproveFlow, checkpointEditFlow, checkpointRetryFlow, checkpointCancelFlow } from "./workflow/checkpointActions.js";
export { parseRejectItems, checkpointApproveFlow, checkpointEditFlow, checkpointRetryFlow, checkpointCancelFlow } from "./workflow/checkpointActions.js";
import { presetsFlow } from "./workflow/presets.js";
import { recoveryFlow } from "./workflow/recovery.js";
import { helpText, RETIRED_GATE_VERB_POINTER } from "./workflow/help.js";
export { helpText };
import { workflowDoc } from "./workflow/doc.js";
import { organize } from "./workflow/organization.js";
export { triggerExpect, formatTriggers, triggersListFlow, triggersSetEnabledFlow, triggersFireFlow } from "./workflow/triggers.js";
export { runFlow } from "./workflow/run.js";
export { formatWorkflowVersions, formatImportSummary, exportFlow, parseVersionFlag, versionsFlow, importFlow, validateFlow } from "./workflow/importExport.js";
export { formatTemplatesList, formatSchema, templatesListFlow, templatesExportFlow, schemaFlow } from "./workflow/templatesSchema.js";
export { formatRulesLine, boardDrawsThePlaceFirst, pauseAheadLine, formatPauseNotice, voiceTreatmentLine } from "./workflow/pause.js";
const VALUE_FLAGS = new Set([
    "id",
    "input",
    "out",
    "category",
    "slug",
    "update",
    "terminal",
    "fill",
    "text",
    "kind",
    "face",
    "version",
    "file",
    "reason",
    "slot",
    "reject",
    "rig-overrides",
    "voices",
    "voice-treatment",
    "note",
]);
function flagString(flags, name) {
    const v = flags[name];
    return typeof v === "string" ? v : undefined;
}
function parsePositional(args = process.argv.slice(3)) {
    const out = [];
    let i = 0;
    while (i < args.length) {
        const arg = args[i];
        if (arg.startsWith("--")) {
            const key = arg.slice(2).split("=", 1)[0] ?? "";
            if (!arg.includes("=") && VALUE_FLAGS.has(key))
                i += 2;
            else
                i++;
            continue;
        }
        out.push(arg);
        i++;
    }
    return out;
}
async function printResult(result) {
    for (const line of result.lines)
        console.log(line);
    if (result.code !== 0)
        process.exit(result.code);
}
async function readAllStdin() {
    const chunks = [];
    for await (const chunk of process.stdin)
        chunks.push(chunk);
    return Buffer.concat(chunks).toString("utf-8");
}
async function maybeReadStdin(flags) {
    if (flagString(flags, "text") !== undefined || flagString(flags, "file") !== undefined) {
        return undefined;
    }
    if (process.stdin.isTTY)
        return undefined;
    const raw = await readAllStdin();
    if (raw.length === 0)
        return undefined;
    return raw.endsWith("\n") ? raw.slice(0, -1) : raw;
}
export async function run(flags, occurrences) {
    const [sub, ...rest] = parsePositional();
    if (sub === "delete")
        return (await import("./member-actions.js")).memberAction();
    if (["inspect", "rename", "archive", "restore"].includes(sub)) {
        return runMemberEdit("workflow/" + sub, process.argv.slice(3));
    }
    const json = !!flags["json"];
    if (!sub)
        return console.log(helpText);
    if (sub === "doc")
        return workflowDoc(process.argv.slice(process.argv.indexOf("doc", 3) + 1), json);
    if (["folder", "starters", "init"].includes(sub))
        return organize(json);
    if (sub === "presets")
        return printResult(await presetsFlow(process.argv.slice(4)));
    if (sub === "retry" || (sub === "checkpoint" && rest[1] === "replace")) {
        return printResult(await recoveryFlow(process.argv.slice(3)));
    }
    if (sub === "list")
        return printResult(await listFlow(json, defaultDeps));
    if (sub === "describe") {
        const workflowRef = rest[0];
        if (!workflowRef) {
            console.error("Error: workflow describe requires <workflowId|name>.");
            console.log("Usage: exodus workflow describe <workflowId|name> [--json]");
            process.exit(1);
        }
        return printResult(await describeFlow(workflowRef, { json }, defaultDeps));
    }
    if (sub === "bots") {
        return printResult(await botsFlow({ category: flagString(flags, "category"), slug: flagString(flags, "slug"), json }, defaultDeps));
    }
    if (sub === "templates") {
        const action = rest[0];
        if (!action || action === "list") {
            return printResult(await templatesListFlow(json, defaultDeps));
        }
        if (action === "export") {
            const key = rest[1];
            if (!key) {
                console.error("Error: workflow templates export requires <key>.");
                console.log("Usage: exodus workflow templates export <key> [--out <file>] [--json]");
                process.exit(1);
            }
            return printResult(await templatesExportFlow(key, { out: flagString(flags, "out"), json }, defaultDeps));
        }
        console.error(`Unknown templates action: "${action}"`);
        console.log("Usage: exodus workflow templates [list] | exodus workflow templates export <key>");
        process.exit(1);
    }
    if (sub === "schema") {
        return printResult(await schemaFlow({ json, kind: flagString(flags, "kind"), face: flagString(flags, "face") }, defaultDeps));
    }
    if (sub === "validate") {
        const file = rest[0];
        if (!file) {
            console.error("Error: workflow validate requires <file>.");
            console.log("Usage: exodus workflow validate <file> [--update <workflowId>] [--json]");
            process.exit(1);
        }
        return printResult(await validateFlow(file, { json, update: flagString(flags, "update") }, defaultDeps));
    }
    if (sub === "run") {
        const workflowRef = rest[0];
        if (!workflowRef) {
            console.error("Error: workflow run requires <workflowId|name>.");
            console.log("Usage: exodus workflow run <workflowId|name> [--fill <name>] [--input key=value ...] [--input <fileField>=./path/to/file ...] [--rig-overrides <json|@file>] [--voices <json|@voices.json>] [--voice-treatment <name|json|@file>] [--auto-approve] [--wait] [--json]");
            process.exit(1);
        }
        let inputs;
        let fill;
        let autoApprove;
        let imageRigOverrides;
        let voices;
        let voiceTreatment;
        try {
            inputs = parseRawInputFlags(occurrences);
            rejectTerminalFlag(occurrences);
            fill = parseFillFlag(occurrences);
            autoApprove = parseAutoApproveFlag(process.argv.slice(3));
            imageRigOverrides = parseRigOverridesFlag(occurrences, defaultDeps.readFile);
            voices = parseVoicesFlag(occurrences, defaultDeps.readFile);
            voiceTreatment = parseVoiceTreatmentFlag(occurrences, defaultDeps.readFile);
        }
        catch (e) {
            console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
            process.exit(1);
        }
        return printResult(await runFlow(workflowRef, {
            inputs,
            fill,
            autoApprove,
            imageRigOverrides,
            voices,
            voiceTreatment,
            wait: flags["wait"] === true,
            json,
            out: flagString(flags, "out"),
            onProgressLine: (line) => console.log(line),
            onWarningLine: (line) => console.error(line),
        }, defaultDeps));
    }
    if (sub === "status") {
        return printResult(await statusFlow({ id: flagString(flags, "id"), json, out: flagString(flags, "out") }, defaultDeps));
    }
    if (sub === "versions") {
        const workflowRef = rest[0];
        if (!workflowRef) {
            console.error("Error: workflow versions requires <workflowId|name>.");
            console.log("Usage: exodus workflow versions <workflowId|name> [--json]");
            process.exit(1);
        }
        return printResult(await versionsFlow(workflowRef, { json }, defaultDeps));
    }
    if (sub === "export") {
        const workflowRef = rest[0];
        if (!workflowRef) {
            console.error("Error: workflow export requires <workflowId|name>.");
            console.log("Usage: exodus workflow export <workflowId|name> [--out <file>] [--version <n>]");
            process.exit(1);
        }
        let version;
        try {
            version = parseVersionFlag(flags);
        }
        catch (e) {
            console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
            process.exit(1);
        }
        return printResult(await exportFlow(workflowRef, { out: flagString(flags, "out"), json, version }, defaultDeps));
    }
    if (sub === "import") {
        const file = rest[0];
        if (!file) {
            console.error("Error: workflow import requires <file>.");
            console.log("Usage: exodus workflow import <file> [--update <workflowId>] [--dry-run] [--json]");
            process.exit(1);
        }
        return printResult(await importFlow(file, { dryRun: flags["dry-run"] === true, json, update: flagString(flags, "update") }, defaultDeps));
    }
    if (sub === "inbox") {
        return printResult(await inboxFlow(json, defaultDeps));
    }
    if (sub === "gate") {
        console.error(RETIRED_GATE_VERB_POINTER);
        process.exit(1);
    }
    if (sub === "checkpoint") {
        const runId = rest[0];
        if (!runId) {
            console.error("Error: workflow checkpoint requires <runId>.");
            console.log('Usage: exodus workflow checkpoint <runId> [show | edit <n> | approve [--reject <n,..>] | retry | cancel]');
            process.exit(1);
        }
        const action = rest[1];
        if (!action || action === "show") {
            return printResult(await checkpointShowFlow(runId, { json }, defaultDeps));
        }
        if (action === "edit") {
            const n = parseTriggerIndex(rest[2]);
            if (n === undefined) {
                console.error("Error: checkpoint edit needs a 1-based output number <n>.");
                console.log(`Usage: exodus workflow checkpoint <runId> edit <n> [--text "..." | --file <path> | (stdin)]`);
                process.exit(1);
            }
            const stdin = await maybeReadStdin(flags);
            return printResult(await checkpointEditFlow(runId, n, { text: flagString(flags, "text"), file: flagString(flags, "file"), stdin }, { json }, defaultDeps));
        }
        if (action === "approve") {
            return printResult(await checkpointApproveFlow(runId, {
                wait: flags["wait"] === true,
                json,
                onProgressLine: (line) => console.log(line),
                ...(flags["reject"] !== undefined
                    ? { reject: flagString(flags, "reject") ?? "" }
                    : {}),
            }, defaultDeps));
        }
        if (action === "retry") {
            return printResult(await checkpointRetryFlow(runId, {
                wait: flags["wait"] === true,
                json,
                ...(flags["note"] !== undefined
                    ? { note: flagString(flags, "note") }
                    : {}),
                onProgressLine: (line) => console.log(line),
            }, defaultDeps));
        }
        if (action === "cancel") {
            return printResult(await checkpointCancelFlow(runId, { reason: flagString(flags, "reason"), json }, defaultDeps));
        }
        console.error(`Error: unknown checkpoint action "${action}" (expected show, edit, approve, retry, or cancel).`);
        process.exit(1);
    }
    if (sub === "cancel") {
        const runId = rest[0];
        if (!runId) {
            console.error("Error: workflow cancel requires <runId>.");
            console.log('Usage: exodus workflow cancel <runId> [--reason "..."] [--json]');
            process.exit(1);
        }
        return printResult(await cancelRunFlow(runId, { reason: flagString(flags, "reason"), json }, defaultDeps));
    }
    if (sub === "repair") {
        const runId = rest[0];
        if (!runId) {
            console.error("Error: workflow repair requires <runId>.");
            console.log("Usage: exodus workflow repair <runId> retry|skip|kill [--wait]");
            process.exit(1);
        }
        const action = rest[1];
        if (action !== "retry" && action !== "skip" && action !== "kill") {
            console.error(`Error: workflow repair needs an action (retry, skip, or kill)${action ? ` — got "${action}"` : ""}.`);
            console.log("Usage: exodus workflow repair <runId> retry|skip|kill [--wait]");
            process.exit(1);
        }
        return printResult(await repairFlow(runId, action, { wait: flags["wait"] === true, json, onProgressLine: (line) => console.log(line) }, defaultDeps));
    }
    if (sub === "answer") {
        const runId = rest[0];
        if (!runId) {
            console.error("Error: workflow answer requires <runId>.");
            console.log("Usage: exodus workflow answer <runId> --slot key=value [--slot key=value ...]");
            process.exit(1);
        }
        let values;
        try {
            values = parseSlotFlags(occurrences);
        }
        catch (e) {
            console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
            process.exit(1);
        }
        return printResult(await answerFlow(runId, values, { json }, defaultDeps));
    }
    if (sub === "triggers") {
        const workflowRef = rest[0];
        if (!workflowRef) {
            console.error("Error: workflow triggers requires <workflowId|name>.");
            console.log("Usage: exodus workflow triggers <workflowId|name> [enable|disable <n> | fire [<n>]] [--json]");
            process.exit(1);
        }
        const action = rest[1];
        if (!action)
            return printResult(await triggersListFlow(workflowRef, { json }, defaultDeps));
        if (action === "enable" || action === "disable") {
            const n = parseTriggerIndex(rest[2]);
            if (n === undefined) {
                console.error(`Error: workflow triggers ${action} requires a 1-based trigger number <n>.`);
                console.log(`Usage: exodus workflow triggers <workflowId|name> ${action} <n>`);
                process.exit(1);
            }
            return printResult(await triggersSetEnabledFlow(workflowRef, n, action === "enable", { json }, defaultDeps));
        }
        if (action === "fire") {
            let n;
            if (rest[2] !== undefined) {
                n = parseTriggerIndex(rest[2]);
                if (n === undefined) {
                    console.error(`Error: trigger number must be a positive integer (got "${rest[2]}").`);
                    process.exit(1);
                }
            }
            let fireOverrides;
            let fireVoices;
            try {
                fireOverrides = parseRigOverridesFlag(occurrences, defaultDeps.readFile);
                fireVoices = parseVoicesFlag(occurrences, defaultDeps.readFile);
            }
            catch (e) {
                console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
                process.exit(1);
            }
            return printResult(await triggersFireFlow(workflowRef, {
                n,
                text: flagString(flags, "text"),
                imageRigOverrides: fireOverrides,
                voices: fireVoices,
                wait: flags["wait"] === true,
                json,
                onProgressLine: (line) => console.log(line),
            }, defaultDeps));
        }
        console.error(`Error: unknown triggers action "${action}" (expected enable, disable, or fire).`);
        console.log("Usage: exodus workflow triggers <workflowId|name> [enable|disable <n> | fire [<n>]] [--json]");
        process.exit(1);
    }
    console.error(`Unknown subcommand: "${sub}"\n`);
    console.log(helpText);
    process.exit(1);
}
function parseTriggerIndex(raw) {
    if (raw === undefined)
        return undefined;
    if (!/^\d+$/.test(raw))
        return undefined;
    const n = Number(raw);
    return n >= 1 ? n : undefined;
}

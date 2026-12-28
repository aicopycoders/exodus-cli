import { apiGet, apiPost } from "../lib/client.js";
import { readMemberText } from "../lib/member-file.js";
import { outsideLine } from "../lib/outside-text.js";
import { expandInputValue } from "./workflow/runFlags.js";
import { formatApiError, formatError } from "../lib/format.js";
import { formatCcCommand } from "../lib/cc-command.js";
import { captureReelAndWrite } from "../lib/reel-write.js";
import { listLines } from "./idea-list.js";
import { BANK_KEYS, resolveIdeaAction, runsWillPauseAtHooks } from "./idea-action.js";
import { IDEA_PLACES } from "./script-ideas.js";
export { parseKeys, resolveIdeaAction, runsWillPauseAtHooks } from "./idea-action.js";
export const helpText = `
exodus idea — capture, curate, and write from your brand-agnostic Idea Bank

The Idea Bank holds formed ideas (a hook + a short concept) you can curate and
escalate to the Genesis writer. Capture ideas three ways, add one directly, or
write from the ones you like.

Usage:
  exodus script ideas [--count 1..25]     Find ideas for this brand (price first). News and research need --evidence <file>.
  exodus idea feedback "<words>" [--source all|${IDEA_PLACES.join("|")}]
      Save a free note for future ideas for this brand. Default is all sources.
      Use @file for the words. Up to 30 notes, 500 characters each.
  exodus idea feedback list [--json]
  exodus idea feedback remove <id>
  exodus idea gambit "<brain-dump>"       Split a freeform dump into discrete ideas
  exodus idea organic "<url> ..." [--write]   Pull one idea from each reel (--write: bank AND write now)
  exodus idea swipe [--limit n]           Extract concepts from your saved swipe library
  exodus idea add "<hook>" [--desc "<concept>"] [--source gambit|organic|swipe] [--ref "<x>"] [--notes "<x>"]
  exodus idea list [--source ${Object.keys(BANK_KEYS).join("|")}] [--since YYYY-MM-DD] [--status raw|writing|written|archived] [--starred] [--limit n]
  exodus idea note <KEY> "<notes>"        Attach persistent steering to an idea
  exodus idea edit <KEY> "<new concept>"  Edit an idea's description
  exodus idea write <KEYS> [--awareness <level>] [--passes n] [--stop-at-hooks|--auto-hooks]   Fire-and-forget; one run per key (default 1 pass = 2 variants)
  exodus idea rm <KEY> [--hard]           Archive (or hard-delete with --hard)

Use the key as listed, one or two letters and a number. Add --json to list for all fields.

Hook gate (write paths): --stop-at-hooks pauses each run for in-Claude-Code hook
review; --auto-hooks auto-picks and writes straight through. Omit both to use your
saved default (exodus genesis hook-pref). Applies to write and organic --write.

Examples:
  exodus idea gambit "joint pain at 40, sleep angle, grounding vs pills"
  exodus idea organic "https://www.instagram.com/reel/abc https://www.tiktok.com/@x/video/123"
  exodus idea organic "https://www.instagram.com/reel/abc" --write --awareness solution-aware
  exodus idea swipe --limit 10
  exodus idea list --source gambit --status raw
  exodus idea write G1,S4 --awareness solution-aware
`.trim();
async function fetchSavedHookPref() {
    const res = await apiGet("/api/v2/genesis/hook-pref");
    return res.ok ? (res.data.preference ?? null) : null;
}
function printHookPauseHint(dispatched) {
    if (dispatched.length === 0)
        return;
    console.log("");
    console.log("Hooks are gated (manual) — each run paused for hook selection. Review and write:");
    for (const d of dispatched) {
        console.log(`  exodus genesis hooks --id ${d.runId}    then  exodus genesis continue --id ${d.runId} --hooks 1,3,5`);
    }
}
function parsePositional() {
    const args = process.argv.slice(3);
    const out = [];
    let i = 0;
    while (i < args.length) {
        const a = args[i];
        if (a.startsWith("--")) {
            const next = args[i + 1];
            i += next !== undefined && !next.startsWith("--") ? 2 : 1;
            continue;
        }
        out.push(a);
        i++;
    }
    return out;
}
export async function run(flags, occurrences) {
    const cc = formatCcCommand(process.argv.slice(2));
    const action = resolveIdeaAction(parsePositional(), flags, occurrences);
    switch (action.kind) {
        case "error":
            console.error(`Error: ${action.message}`);
            process.exit(1);
            return;
        case "feedback": {
            const { input } = action;
            if ("text" in input) {
                try {
                    input.text = expandInputValue("note", input.text, file => readMemberText(file));
                }
                catch {
                    console.error("Could not read the note. Check the file or put the words in quotes.");
                    process.exit(1);
                }
            }
            const res = await apiPost("/api/v2/member/script/feedback", input);
            if (!res.ok) {
                console.error(formatApiError(res));
                process.exit(1);
            }
            if (flags.json)
                console.log(JSON.stringify(res.data));
            else if ("list" in input) {
                const notes = res.data.feedback ?? [];
                if (!notes.length)
                    console.log("No notes for future ideas yet.");
                for (const note of notes)
                    console.log(`${note.id}  ${new Date(note.date).toISOString().slice(0, 10)}  ${note.source}  ${outsideLine(note.text)}`);
            }
            else
                console.log("remove" in input ? "Note removed." : "Note saved for future ideas.");
            return;
        }
        case "gambit": {
            const res = await apiPost("/api/v2/idea-bank/ideate", { source: "gambit", input: action.dump }, { ccCommand: cc });
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            console.log("Splitting your dump into ideas — fire-and-forget.");
            console.log("They'll appear in the bank as the run completes:  exodus idea list --source gambit");
            return;
        }
        case "organic": {
            if (action.write) {
                console.log(`Transcribing ${action.urls.length} reel(s) → ideas → Genesis…`);
                const result = await captureReelAndWrite(action.urls, { awarenessLevel: action.awarenessLevel, variantCount: action.variantCount, stopAtHooks: action.stopAtHooks }, { cc });
                for (const f of result.bankedFailed) {
                    console.error(`  ✗ couldn't pull an idea from ${f} (private, region-locked, or no transcript?)`);
                }
                if (result.dispatched.length === 0) {
                    console.error("No reel produced a usable idea — nothing written.");
                    process.exit(1);
                }
                for (const d of result.dispatched)
                    console.log(`  ✓ banked ${d.key} → Genesis run ${d.runId}`);
                const willPause = runsWillPauseAtHooks(action.stopAtHooks, action.stopAtHooks === undefined ? await fetchSavedHookPref() : null);
                if (willPause)
                    printHookPauseHint(result.dispatched);
                console.log("");
                console.log("Track them:  exodus idea list   (status flips to 'written' with a doc link)");
                return;
            }
            const res = await apiPost("/api/v2/idea-bank/ideate", { source: "organic", urls: action.urls }, { ccCommand: cc });
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            console.log(`Pulling ideas from ${action.urls.length} link(s) — fire-and-forget.`);
            console.log("They'll appear in the bank as the run completes:  exodus idea list --source organic");
            return;
        }
        case "swipe": {
            const res = await apiPost("/api/v2/idea-bank/ideate", { source: "swipe", limit: action.limit }, { ccCommand: cc });
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            console.log("Extracting concepts from your saved swipes — fire-and-forget.");
            console.log("They'll appear in the bank as the run completes:  exodus idea list --source swipe");
            return;
        }
        case "add": {
            const res = await apiPost("/api/v2/idea-bank", {
                source: action.source,
                hook: action.hook,
                description: action.description,
                sourceRef: action.sourceRef,
                notes: action.notes,
            }, { ccCommand: cc });
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            console.log(`Banked ${res.data.key ?? "(idea)"}: ${action.hook}`);
            return;
        }
        case "list": {
            const params = new URLSearchParams();
            if (action.source)
                params.set("source", action.source);
            if (action.since)
                params.set("since", action.since);
            if (action.status)
                params.set("status", action.status);
            if (action.starred)
                params.set("starred", "true");
            if (action.limit)
                params.set("limit", String(action.limit));
            const qs = params.toString();
            const res = await apiGet(`/api/v2/idea-bank${qs ? `?${qs}` : ""}`);
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            if (flags.json && !(action.starred && res.data.ideas?.some((idea) => idea.starred === undefined))) {
                console.log(JSON.stringify(res.data));
                return;
            }
            for (const line of listLines(Array.isArray(res.data.ideas) ? res.data.ideas : [], action.starred))
                console.log(line);
            return;
        }
        case "note": {
            const res = await apiPost("/api/v2/idea-bank/notes", { key: action.key, notes: action.notes }, { ccCommand: cc });
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            console.log(`Notes set on ${action.key}.`);
            return;
        }
        case "edit": {
            const res = await apiPost("/api/v2/idea-bank/update", { key: action.key, description: action.description }, { ccCommand: cc });
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            console.log(`Updated ${action.key}.`);
            return;
        }
        case "write": {
            const res = await apiPost("/api/v2/idea-bank/dispatch", { keys: action.keys, awarenessLevel: action.awarenessLevel, variantCount: action.variantCount, stopAtHooks: action.stopAtHooks }, { ccCommand: cc });
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            const dispatched = res.data.dispatched ?? [];
            const skipped = res.data.skipped ?? [];
            const willPause = runsWillPauseAtHooks(action.stopAtHooks, action.stopAtHooks === undefined ? await fetchSavedHookPref() : null);
            console.log(willPause
                ? `Dispatched ${dispatched.length} run(s).`
                : `Dispatched ${dispatched.length} run(s) — fire-and-forget.`);
            for (const d of dispatched)
                console.log(`  ${d.key} → run ${d.runId}`);
            for (const s of skipped)
                console.log(`  skipped ${s.key}: ${s.reason}`);
            if (willPause)
                printHookPauseHint(dispatched);
            console.log("");
            console.log("Track them:  exodus idea list   (status flips to 'written' with a doc link)");
            return;
        }
        case "rm": {
            const res = await apiPost("/api/v2/idea-bank/delete", { key: action.key, hard: action.hard }, { ccCommand: cc });
            if (!res.ok) {
                console.log(formatError(res));
                process.exit(1);
            }
            console.log(`${action.hard ? "Deleted" : "Archived"} ${action.key}.`);
            return;
        }
    }
}

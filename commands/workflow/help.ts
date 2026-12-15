/** Workflow CLI help text. Moved from exodus/commands/workflow.ts. */

export const helpText = `
exodus workflow — List, describe, run, inspect, import, and export saved workflows

Usage:
  exodus workflow starters [--json]                 List built-ins and, for admins, saved starters
  exodus workflow init <starter> --name <text> [--json]   Create a copy with triggers off. Choose an unused name.
  exodus workflow folder <id> <folder|--none> [--json]   Add a folder or clear all folders with --none
  exodus workflow list [--json]
  exodus workflow inspect <run> [--node <id>] [--json]
    Without --node, lists the steps. With --node, shows that step's transcript and rejected draft.
  exodus workflow rename <id> --name <text> --expected-updated-at <updatedAt from list --json> [--json]
  exodus workflow delete <id> [--yes --revision <hash>] [--json]
  exodus workflow archive <id> [--json]
  exodus workflow restore <id> [--version <n> [--apply <preview>]] [--json]
    Restore alone unarchives. With --version, review the preview before repeating with --apply.
  exodus workflow presets list|show|save|edit [id] --kind fill|brief|schema [--file config.json] [--yes] [--json]
  exodus workflow presets remove <id> --kind fill|schema [--yes --updated-at <updatedAt>] [--json]
    Use exodus presets for saved image rigs. Cast values are unavailable here. Save a name and fields array for a brief or schema, or a name, workflowId and string values map for a fill.
    For edit, include only changes and expectedUpdatedAt copied from the reviewed preset's updatedAt. Fields and values replace the whole array or map.
    Only fills and schemas can be removed. Removal is permanent; repeat it with --yes and the --updated-at the preview printed. Use the dashboard to edit masked fields.
    Preview save, edit or remove first. Review the brand and changes before repeating with --yes.
  exodus workflow describe <workflowId|name> [--json]
  exodus workflow bots [--category <cat>] [--slug <slug>] [--json]
  exodus workflow templates [list] [--json]
  exodus workflow templates export <key> [--out <file>] [--json]
  exodus workflow schema [--kind <kind>] [--face <face>] [--json]
  exodus workflow run <workflowId|name> [--fill <name>] [--input key=value ...] [--input <fileField>=<path> ...] [--rig-overrides <json|@file>] [--voices <json|@voices.json>] [--voice-treatment <name|json|@file>] [--auto-approve] [--wait] [--out <dir>] [--json]
  exodus workflow doc <runId> [--yes --revision <hash>] [--json]  Preview, then export copy to Google Docs
  exodus workflow status [--json]
  exodus workflow status --id <runId> [--out <dir>] [--json]
  exodus workflow cancel <runId> [--reason "..."] [--json]
  exodus workflow versions <workflowId|name> [--json]
  exodus workflow export <workflowId|name> [--version <n>] [--out <file>] [--json]
  exodus workflow validate <file> [--update <workflowId>] [--json]
  exodus workflow import <file> [--update <workflowId>] [--dry-run] [--json]
  exodus workflow triggers <workflowId|name> [--json]
  exodus workflow triggers <workflowId|name> enable <n> [--json]
  exodus workflow triggers <workflowId|name> disable <n> [--json]
  exodus workflow triggers <workflowId|name> fire [<n>] [--text "..."] [--rig-overrides <json|@file>] [--voices <json|@voices.json>] [--wait] [--json]
  exodus workflow inbox [--json]
  exodus workflow retry <runId> [--quote | --yes --revision <hash>] [--json]
    Preview the steps or use --quote for an estimate. There is no cap or hold.
    After approval, use --yes with the revision from that estimate to start the retry.
  exodus workflow checkpoint <runId> replace <n> --file <path> [--revision <id>] [--json]
    Count pictures from 1 at the first held checkpoint. Preview before replacing.
    With JSON or pipes, review the output and repeat with its revision. The run stays paused.
  exodus workflow checkpoint <runId> [show] [--json]
  exodus workflow checkpoint <runId> edit <n> [--text "..." | --file <path> | (stdin)] [--json]
  exodus workflow checkpoint <runId> approve [--reject <n[,n..]>] [--wait] [--json]
  exodus workflow checkpoint <runId> retry [--note "..."] [--wait] [--json]
  exodus workflow checkpoint <runId> cancel [--reason "..."] [--json]
  exodus workflow repair <runId> retry|skip|kill [--wait] [--json]
  exodus workflow answer <runId> --slot key=value [--slot key=value ...] [--json]

Flags:
  --json                 Machine-readable JSON output
  --category <cat>       (bots) Filter the catalog to one category id
  --slug <slug>          (bots) Show a single bot's full port + param spec
  --input key=value      Repeatable workflow run input; values may contain "="
                         --input key=@path loads the value from a file (path is
                         resolved from the current directory); --input key=@@text
                         keeps a leading "@" as a literal character.
                         FILE fields (an Asset Input — "workflow describe" shows
                         them as source "asset") take a local file path instead:
                         --input hero=./photos/hero.png. The CLI uploads the file
                         and sends the stored asset in its place; a leading "@"
                         is accepted and ignored. An http(s) URL is accepted too
                         (--input hero=https://example.com/hero.png) — the server
                         fetches and registers it at launch. Pass an asset id
                         from an earlier upload to reuse it. Accepted files:
                         image PNG, JPEG, WebP, GIF (≤15MB) · video MP4, MOV,
                         WebM (≤200MB) · audio MP3, M4A, WAV, OGG (≤50MB) ·
                         document PDF, TXT, MD, DOC, DOCX (≤25MB).
                         MULTI-CHOICE fields (describe tags them "multi-select")
                         take several picks in ONE value, comma-separated:
                         --input tone=casual,punchy.
  --fill <name>          (run) Launch from a saved fill — a named set of inputs
                         saved on THIS brand's copy of the workflow. Its values
                         become the run's inputs; any --input you also pass wins
                         for that one key, so a fill is a starting point, not a
                         lock. Names are exact (case-sensitive); an unknown one
                         is rejected before the run starts. Fills are created and
                         named in the dashboard's run dialog.
  --rig-overrides <json> (run, triggers fire) Change what an Image Rig box fires
                         for THIS ONE run, without editing the saved workflow —
                         a different number of images, a different meme format,
                         a different model. Takes a JSON object keyed by the
                         box's node id, or @path to a .json file holding one:
                           --rig-overrides '{"rig_1":{"lines":{"line_1":{"count":3}}}}'
                         Add "confirmLargeRun": true beside "lines" to allow a
                         run over the brand's image safety cap — the same
                         acknowledgement the tick-box in the app asks for. A box
                         or line name the workflow doesn't have is refused
                         before anything runs, and the error names it. On
                         "triggers fire" it REPLACES the schedule's own
                         overrides for that one test fire.
  --voices <json>        (run, triggers fire) Give the ad's characters their
                         voices at the moment the run starts, instead of at the
                         storyboard review. Keyed by the names the SCRIPT uses for its
                         speakers ("HOST 1") — the planner's character ids
                         (C1, C2) do not exist yet when a run starts. Takes a
                         JSON object, or @path to a .json file holding one:
                           --voices @voices.json
                           --voices '{"HOST 1":"<voiceId>"}'
                         Same file "exodus video voices <run> --from" reads at
                         the review, so a brand keeps ONE voices.json for both.
                         A speaker the script does not have, the same speaker
                         named twice, or a voice ElevenLabs does not have stops
                         the launch before the run is created — nothing is
                         spent, and the message says which one. A workflow whose
                         script is written by a bot (so nobody knows the speaker
                         names at the start) is told to use "exodus video voices
                         <run>" at the storyboard review instead. Voice ids
                         belong to the brand's own folder — never put them in a
                         shared workflow or template.
                         A schedule can carry the same map in its YAML
                         ("voices:" beside the schedule), so a weekly ad arrives
                         already voiced. On "triggers fire" this flag REPLACES
                         the schedule's own voices for that one test fire. A
                         schedule whose voice has been deleted, or whose
                         ElevenLabs key is missing or refused, does not start at
                         all: it leaves a failed run saying which speaker and
                         what to fix, and spends nothing.
  --voice-treatment <v>  (run) Say HOW this run makes its voices. Two kinds of
                         answer. A name on its own picks a way of working that
                         uses voices you already have:
                           --voice-treatment sts-revoice
                           --voice-treatment lipsync-retarget --voices @voices.json
                         The other kind has the video model speak the lines
                         itself, in a voice you WRITE instead of one you pick.
                         Those need a description for every speaker in your
                         script, so they take a JSON object, or @path to a .json
                         file holding one:
                           --voice-treatment @voice-treatment.json
                           --voice-treatment '{"path":"native-prompt","describe":{"HOST 1":"Dry, tired baritone."}}'
                         Written voices and --voices are never used together:
                         the video model owns the voice on those runs, so
                         ElevenLabs voices would be paid for and never heard,
                         and asking for both stops the launch. Anything the run
                         could not actually do — a treatment this stack has not
                         switched on, a Video step on a model that cannot do it,
                         a missing key, a rig that shows every line as on-screen
                         text — stops the launch before the run is created, and
                         the message says which. Descriptions are chosen HERE,
                         at the start: "exodus video voices <run>" shows them at
                         the review but cannot change them.
  --auto-approve         (run) Deliberately unattended launch: every Checkpoint
                         box this run stops at is approved automatically, with
                         whatever it was holding left exactly as it is, and the
                         run record marks each stop as auto-approved so you can
                         see nobody looked. Default is to park and wait for a
                         person's verdict. This is a choice you make for ONE
                         launch — it is never a setting on the workflow itself.
  --wait                 Poll until the workflow run reaches a terminal status.
                         A video workflow's storyboard gate and final watch END
                         the wait too (exit 0): the run is parked on a decision
                         only you can make, so the command prints the same
                         "Parked: …" block and next commands "exodus video
                         status" prints. A Checkpoint / repair / slots park
                         prints its pause notice once and keeps polling so a
                         resolve from another shell carries the run on.
                         (checkpoint retry) Re-runs the step feeding the
                         Checkpoint box and waits until its fresh output is
                         ready and the run parks again — that IS its finish
                         line; a redo never runs the workflow to completion.
  --id <runId>           (status) One run's full detail. LEAVE IT OFF and status
                         prints the brand's recent runs instead — workflow name,
                         status, when it started, and the run id — which is how
                         you find the id of a run that started in the background
                         (a trigger fired it, or a promoted winner did) and
                         never stopped to ask you anything.
  --out <file>           Write the export to a file instead of stdout
  --out <dir>            (run --wait / status --id) Save every delivered output
                         of the finished run into this directory (created if
                         missing) and print the paths — text as .md, storyboards
                         and frame sets as .json, images/video/audio downloaded.
                         Unfulfilled slots are reported, never written.
  --version <n>          (export) Export a saved historical version instead of the
                         current head. <n> is the real 1-based version id from
                         "workflow versions" (a positive integer). A version
                         export intentionally carries NO triggers/description —
                         those aren't versioned, so a rollback leaves them
                         unchanged; head exports remain the only place triggers
                         appear.
  --json                 (export) Emit the legacy JSON contract body instead of
                         the default canonical YAML (escape hatch for tools that
                         still parse the old JSON export byte-for-byte)
  --update <workflowId>  (import/validate) Update this existing workflow in place
                         instead of creating a new one. Sends the contract's
                         updatedAt as an optimistic-concurrency guard — if it
                         409s, re-export the workflow, reapply edits, and retry.
  --dry-run              Preview import (validate + resolve refs) without writing.
                         Same server-side check as "workflow validate <file>" —
                         use validate as the standalone front door.
  --text "..."           (triggers fire) The input an EVENT trigger's run carries.
                         Required for event triggers; rejected for cron triggers.
                         (checkpoint edit) The replacement copy for one output.
  --file <path>          (checkpoint edit) Load the replacement copy from a file.
  --reason "..."         (cancel, checkpoint cancel) Optional reason recorded on
                         the cancel, so the run's history says why it stopped.
  --note "..."           (checkpoint retry) Optional correction for the redo
                         ("make the hook punchier"). Steps that call a model
                         follow it on the re-run; deterministic steps only
                         record it on the run's review trail.
  --reject <n[,n..]>     (checkpoint approve) Only for a Checkpoint box that is
                         reviewing a Splitter fan-out item by item. Drops those
                         ITEM numbers (the "Item N of M" headings in the show
                         listing, 1-based) and approves the rest. Rejecting is
                         filtering, not failing — the run carries on with the
                         survivors. Rejecting every item is refused: cancel
                         instead.
  --slot key=value       (answer) Repeatable. One answer per pending slot.
  --kind <kind>          (schema) Print just one node kind's ports + config rules
  --face <face>          (schema) Print just one transform face's spec

Examples:
  exodus workflow describe "Launch Flow"
  exodus workflow bots
  exodus workflow bots --category writing
  exodus workflow bots --slug new-hook-bot
  exodus workflow templates
  exodus workflow templates export complete-ad-set --out my.yaml
  exodus workflow schema
  exodus workflow schema --kind transform
  exodus workflow schema --kind splitter
  exodus workflow schema --kind collector
  exodus workflow schema --kind checkpoint
  exodus workflow schema --face collector
  exodus workflow run "Launch Flow" --input brief="new offer" --wait
  exodus workflow run "Launch Flow" --input brief=@brief.txt
  exodus workflow run "Product Shots" --input hero=./photos/hero.png --wait
  exodus workflow run "Product Shots" --input hero=https://example.com/hero.png
  exodus workflow run "Launch Flow" --fill "Weekly promo" --wait
  exodus workflow run "Launch Flow" --fill "Weekly promo" --input brief="new offer"
  exodus workflow run "Launch Flow" --auto-approve --wait
  exodus workflow run "Product Shots" --rig-overrides '{"rig_1":{"lines":{"line_1":{"count":3}}}}'
  exodus workflow run "Product Shots" --rig-overrides @rig.json --wait
  exodus workflow run "Podcast Ad" --input script=@script.txt --voices @voices.json --wait
  exodus workflow run "Podcast Ad" --input script=@script.txt --voice-treatment @voice-treatment.json --wait
  exodus workflow run "Launch Flow" --wait --out ./deliverables
  exodus workflow status                      # recent runs + their ids
  exodus workflow status --id wr_123
  exodus workflow status --id wr_123 --out ./deliverables
  exodus workflow cancel wr_123 --reason "wrong brief"
  exodus workflow versions "Launch Flow"
  exodus workflow export "Launch Flow" --out workflow.yaml
  exodus workflow export "Launch Flow" --version 3 --out v3.yaml
  exodus workflow export "Launch Flow" --json --out workflow.json
  exodus workflow validate my.yaml
  exodus workflow import workflow.yaml --dry-run
  exodus workflow import workflow.json --update wf_123
  exodus workflow triggers "Winner Flywheel"
  exodus workflow triggers "Winner Flywheel" enable 1
  exodus workflow triggers "Winner Flywheel" fire 1 --text "new offer" --wait
  exodus workflow inbox
  exodus workflow checkpoint wr_123
  exodus workflow checkpoint wr_123 edit 1 --text "tighter opener"
  exodus workflow checkpoint wr_123 approve --wait
  exodus workflow checkpoint wr_123 approve --reject 2,5 --wait
  exodus workflow checkpoint wr_123 retry --note "make the hook punchier" --wait
  exodus workflow checkpoint wr_123 cancel --reason "wrong direction"
  exodus workflow repair wr_123 retry --wait
  exodus workflow answer wr_123 --slot tone=casual --slot length=short

  # Diff two saved versions:
  exodus workflow export X --version 3 --out v3.yaml && exodus workflow export X --version 5 --out v5.yaml && diff v3.yaml v5.yaml
  # Roll a workflow back to an earlier version:
  exodus workflow export X --version 3 --out v3.yaml && exodus workflow import v3.yaml --update <id>

Notes:
  workflow describe prints the ENTRY CONTRACT — every input the workflow asks
  for, whether it's required or optional, the shape it accepts (a dropdown and
  its choices, a number, a true/false toggle; a plain text box shows no tag),
  and the author's help text. Supply those keys with --input; a value the
  contract can't accept is rejected before the run starts, naming the field.
  It also prints the EXIT contract under "Delivers" — the named results a
  finished run hands back, in the author's order: the slot's label, its key (the
  name --out files and a webhook key off), what kind of thing it is (text /
  structured data / file / set of files), and the author's note. A workflow with
  no Output node says so plainly ("Delivers: nothing — no Output node."), and
  "workflow run" repeats that as a warning before it spends the run. Against a
  backend too old to report deliveries the section is omitted entirely.
  "workflow run --fill <name>" launches from a saved fill instead of typing the
  inputs again — the fill's values fill the contract, and any --input you pass
  alongside it overrides just that key.
  Cold-start is a template, not a blank file: "workflow templates" lists the
  starters (incl. Winner Flywheel), "workflow templates export <key> --out f.yaml"
  writes the server-rendered YAML verbatim — edit it, then "workflow import f.yaml".
  "workflow schema" prints the LIVE graph vocabulary (node kinds, ports, config
  rules, transform faces, collector policy, wiring rules) from the backend you're
  deployed against, so what you author matches what will validate; --kind/--face
  narrow it, --json is the machine payload. "workflow validate <file>" checks a
  file against the live backend (it IS import --dry-run under its own door).
  "workflow run --rig-overrides" re-aims an Image Rig box for ONE run without
  touching the saved workflow: how many images a line fires, which meme format,
  which model. Node ids and line keys come from "workflow export" (or the box's
  panel in the app); anything you name that isn't there stops the launch and the
  message says which key was wrong. A trigger can carry the same payload in its
  YAML ("imageRigOverrides:" beside its schedule), so a Monday schedule and a
  Friday one can fire the same workflow at different sizes. A trigger can carry
  "voices:" the same way — the same map "workflow run --voices" takes — so a run
  that starts on a schedule arrives at the storyboard already voiced.
  "workflow run --voices" hands a video run its voices at the start, so a brand
  that always uses the same hosts stops choosing them by hand on every run. The
  file is keyed by the names the script uses for its speakers, because that is
  all that exists before the planner has run — it is the SAME voices.json
  "exodus video voices <run> --from" reads at the storyboard review, so one file
  per brand serves both moments. A speaker the script does not have, the same
  speaker named twice, or a voice ElevenLabs does not have stops the launch
  before the run exists and nothing is spent. When the storyboard is planned,
  each named speaker's character already has their voice, and "exodus video
  voices <run>" shows them set. A workflow whose script is written by a bot has
  no speaker names to key on at the start, so it is refused with a pointer at
  the review-time command. Keep voice ids in the brand's own folder, never in a
  shared workflow or template. (#1846)
  "workflow run --voice-treatment" says HOW a run makes its voices. Some ways of
  working play a voice you picked (that is today's behaviour, and it still takes
  --voices); others have the video model speak the CAST's lines itself, in voices
  you describe in words. A described voice needs one description per speaker,
  because a speaker nobody described gets a voice the model invents afresh on
  every clip, and the drift only shows up once the clips are paid for. Written
  voices and --voices are refused together, since the ElevenLabs voices would
  never be heard. Everything the run could not do — a way of working this stack
  has not switched on, a Video step whose model cannot do it, a missing key, a
  rig that shows every line as on-screen text — stops the launch before the run
  is created. The ways of working beyond the two shipped ones are switched on
  only on the test stack while they are being tried out, so a live run refuses
  them by name. Both the launch receipt and "workflow status" say which way a
  run took, and "exodus video voices <run>" shows each written voice. (#1869)
  workflow triggers are addressed by 1-based position — a trigger carries no id,
  so the CLI reads the live list from the export contract and sends a fingerprint
  of the trigger's fields as the guard; a concurrent edit fails loud rather than
  flipping the wrong trigger. Add or remove triggers by editing the YAML export.
  workflow export writes canonical YAML by default (human-diffable, key order
  fixed so equal workflows dump byte-identically); pass --json for the legacy
  JSON contract body. workflow import accepts either a YAML export or a legacy
  JSON file — same downstream, so YAML files work against the deployed API.
  workflow versions lists a workflow's saved history newest-first (up to 50);
  version numbers are real 1-based ids you pass to export --version. A version
  export intentionally carries NO triggers/description (they aren't versioned),
  so rolling back with import --update leaves them unchanged — head exports
  remain the only place triggers appear.
  workflow bots --json emits the FULL catalog response verbatim (--category /
  --slug filters are ignored in that mode). workflow bots --slug <slug> --json
  emits just that one bot's catalog JSON.
  workflow status with no --id lists the brand's recent runs — name, status,
  when it started, and the run id — and that list is the ONLY place a run that
  never stopped to ask you anything shows up. "workflow inbox" is a different
  list: it holds runs waiting on a person, so a background run whose workflow
  has no approval step finishes without ever appearing there. Take an id from
  the run list, then read it with "workflow status --id <runId>". (#933/#934)
  workflow cancel <runId> stops a run that has not finished — queued, running,
  or parked, all of it. The run stops for good and any child workflow it started
  is cancelled with it; a stop is also sent to the step still running, though
  that last part is best-effort. --reason records why on the run's history.
  A run that already finished is refused (nothing to cancel). The older
  "workflow checkpoint <runId> cancel" is the same action under its old name and
  keeps working. (#1231)
  workflow inbox lists every run parked waiting on you, badged by park kind
  (checkpoint/repair/slots/gate/legacy) and how it started (bg / trig:<event>).
  A run parked at a Checkpoint box is resolved with the "checkpoint" verbs: show
  what is waiting there, edit one output in place (edit 1 --text ...), approve
  (resume), retry (re-run the step feeding the box), or cancel. A Checkpoint is
  its own box on the canvas, sitting on a wire between two steps, so the diagram
  shows exactly where a run will stop. A require-all collector that stalled
  on a dead input is a "repair" park — retry it, skip the dead input, or kill the
  run. A run whose worker stopped partway is also a "repair" park, with nothing
  dead in it: retry carries it on from where it stopped and keeps every finished
  step, and skip is refused. (#3820) A nested sub-workflow waiting on inputs is a
  "slots" park — answer it with repeatable --slot key=value flags (run "answer"
  with no --slot to list the slot ids it wants). The "gate" verbs retired in 2.0 along with the Gate node — the
  command now prints a pointer at "checkpoint" and exits 1.
`.trim();

/**
 * The one-line pointer every retired-Gate surface prints (#1012). Kept as a
 * single constant so the CLI verb, the pause banner, and the docs never drift.
 */
export const RETIRED_GATE_VERB_POINTER =
  "The Gate node retired in 2.0 — runs now pause at a Checkpoint box on the canvas. " +
  "Use: exodus workflow checkpoint <runId> [approve|edit|retry|cancel]";

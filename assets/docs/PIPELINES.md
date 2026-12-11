# Pipelines Cheat Sheet

In Claude Code you don't click buttons. You say **"exodus"** plus what you want — "exodus, write me some ads" — and the `exodus` hub skill routes you to the right pipeline. You can also invoke a specific skill directly with a slash command: `/exodus-write`, `/exodus-image`, etc.

> This doc is the CLI/skill invocation reference for the active brand workspace. For the dashboard's clickable pipeline list, see the dashboard's Creative Suite. Every paid step across these skills shows a cost ceiling (or notes that no live quote is available and provider rates apply) and waits for your explicit yes before running.

## All skills at a glance

| Skill | What it does |
|-------|--------------|
| exodus-write | The front door for copy — routes brand → primer → brief → Genesis → Doc. Start here. |
| exodus-genesis | Brief → Ad Copy (two voices; 1 pass = 2 variants, scalable via `--passes`; hook gate + swipe support) |
| exodus-image | All static image ads — native, copy-derived, ref-match, and 102 structured ad-type formats (`creative` + `template` engines). Start here for "make me images / statics". |
| exodus-meme | Meme Ad Generator — recommend formats, one batched server-side run (`exodus workflow status --id <runId>` to poll) |
| exodus-workflow | Run/build saved multi-node workflows, resolve inbox checkpoint/repair parks, continue sessions, fire triggers, read banks + promote winners |
| exodus-hooks | Read the Scout library of hook cards — composable filters, one-card detail, pattern matches, CSV export (read-only) |
| swipe | Swipe one ad's words, its picture, or both for the brand at L1 (near-clone) to L5 (idea only): `exodus swipe text / image / whole / add / result`, the same swipe as the dashboard's Swipe pop-up, on your own keys |
| exodus-video | Swipe a competitor's ad from a link, Ad Library id, or video file, or start a video from a format or song (`exodus video products`, `exodus video job prep|get|edit|shoot|cancel|redo|recut`). Prep -> web sheet (`/make/<jobId>`) -> edit -> shoot. Admins only for now. |
| ugc-ads | UGC talking-to-camera ad scripts, no video ("write me a UGC script", "swipe this UGC ad's script", "use a UGC template") — swipe, 19 templates, or write from scratch in one skill; calls the UGC bots on Genesis with your own `GENESIS_API_KEY` plus a provider key. Turning a script or ad link into a video is `exodus-video` |
| timeline-ad-factory | Animated timeline video ads ("Day 1... Week 2...") made on your own Kie.ai key, not on Exodus ("make me a timeline ad", "turn this winning ad into timeline ads"); explicit STOP gates before every paid stage (images, VO, voice test, video, re-renders, music). The Exodus video engine has no skeleton timeline format, so this kit is the way to make them |
| exodus-primer | Build, list, add, or steer brand primers (`primer status|list|show|set|add|headlines|steering`) and fall back to legacy `foundation` fields when a brand has no winning ads |
| exodus-brand | List, create, switch, or delete brands, set business type (`brand show|set`), and manage brand images, B-roll kit clips, and pronunciation dictionary |
| exodus-setup | Check identity (`whoami`), check/sync keys (`keys status|pull`), run health checks (`doctor`), refresh skills (`update`/`init`), and migrate legacy single-brand folders (`migrate`) — all free |
| exodus-mining | Manage the competitor watchlist behind the Mining page (`swipe brands list|add|bulk-import|toggle|remove`), scrape competitors (`swipe mine`), and trigger/poll the weekly Swipe pipeline (`swipe run|status|latest|history`) |
| exodus-ideas | Capture, curate, annotate, and write ads from the Idea Bank (`exodus idea add|list|note|edit|rm|gambit|organic|swipe|write`) |
| exodus-ads | Read your own synced Meta ads, spend/CTR/CPR metrics, redacted ad comments, and winner definitions (read-only; no Meta MCP needed) |
| exodus-top-ads | Browse Top ads, Top brands, and Ad templates across other brands (read-only) |
| exodus-winners | Mine your own Meta ad account for winners and import them into Exodus (reads synced Meta data straight from Exodus when Meta integration is connected; Meta Ads MCP only needed for unconnected brands) |
| exodus-browse | View history and surface the right past run |
| exodus-drive | Google Drive, Docs, Sheets via the dashboard's OAuth (`status`, `get-doc`, `get-sheet`, `list-files`, `create-doc`, `batch-update`) |

---

## Method skills (Luke's thinking)

Not pipelines. These run as a conversation and shape the thinking before a pipeline fires. Call one by name or describe the job.

| Skill | Say things like |
|-------|-----------------|
| thinking-vs-build | (loads at session start) "let's think", "basic list", "just the outcomes" vs "build it", "let it rip" |
| positioning-spiral | "who do we sell this to and what's the story", "are we positioned right" |
| odf | "map the segments", "build personas from the comments", "aim this winner at a new segment", "export/import my segment map" |
| mechanism | "what's the mechanism", "which ingredient leads", "name the problem" |
| find-competitors | "who's scaling in this niche", "build me a watch list" |
| patterns-and-gaps | "what patterns do you see", "what are they doing that we aren't" |
| anatomy-of-ads | "break this ad down", "tag these ads", "write me a brief" |
| copy-instincts | "make this hit harder", "what's wrong with this ad", "find the big idea" |
| bot-builder | "build me a bot that…", "turn this into a prompt", "make a node for the workflow" |
| remember-that | "remember that", "never do that again", "lock that in" |
| handoff | "handoff", "wrap up", "what did we do today", "handoff review" |

They read `STANDARDS.md` (your taste, at the workspace root) before producing anything. `remember-that` adds to it mid-session; `handoff` proposes additions at the end and writes session files to `workflow/sessions/`.

## exodus-write (start here for copy)

**What it does:** The guided front door for copywriting. Say "exodus" plus what you want and `exodus-write` checks brand and primer readiness, shapes the brief and awareness level, and hands off to `exodus-genesis` for hook-gate setup, cost confirmation, and the writing pass.

```operator-guide
No command — say "exodus" plus what you want (or /exodus-write). It sequences
brand, primer, genesis, browse, and read-doc for you.

Say things like:
  "exodus, I want to write some ads: <your idea>"
  "exodus, turn this winning ad into copy: <paste>"
  "exodus, set up a new brand and write my first ad"
  "exodus, make a variant of that last run"

Routing:
  new brand / no primer  → exodus-primer (or legacy foundation fallback if no winning ads)
  brief or idea in hand  → shape brief + awareness, then hand off to exodus-genesis
  rerun / tweak          → exodus-browse + the editing menu
```

---

## exodus-genesis

**What it does:** Take a brief through Luke's full Genesis writing process — two voices (Mario × Brand + Infeed × Brand). Default is 1 pass per bot = 2 variants; add `--passes` to widen coverage (pass 2 brings in the Top-Ads-biased primer). Also accepts per-run seeds or a saved swipe id.

```operator-guide
Inputs:
  --brief <file|"text"> (required for run) — path to a text file OR an inline brief string
  --stop-at-hooks | --auto-hooks — required unless a default is saved via `genesis hook-pref`
Optional:
  --seeds <file|"text"> — per-run creative seeds (file: one per line or JSON array; inline: one string)
  --awareness — unaware | problem-aware (default) | solution-aware | product-aware | most-aware
  --passes <n> — writing passes per bot (1–5, default 1). 1 pass = 2 variants
                 (1 Mario×Brand + 1 Infeed×Brand); pass 2 adds the Top-Ads-biased primer
  --variants <n> — advanced: raw total count (1–10) that overrides --passes
  --ad-account <id> — Meta ad account for the top-ads-biased track (defaults to first active account)
  --no-wait — return immediately with the run ID
Hook gate & swipes:
  exodus genesis hook-pref [manual|auto]
  exodus genesis hooks --id <runId>
  exodus genesis continue --id <runId> --hooks 1,3,5
  exodus genesis regenerate --id <runId> [--steering "<text>"]
  exodus genesis reject --id <runId> [--superseded-by <newRunId>]
  exodus genesis --list-swipes [--limit <n>] | --show-swipe <id> [--json] | --swipe <id>
Returns: Google Doc URL printed to stdout when the run completes
Examples:
  exodus genesis run --brief brief.txt --seeds seeds.txt --stop-at-hooks
  exodus genesis run --brief "Morning stiffness at 40" --awareness problem-aware --passes 2 --auto-hooks
```

---

## exodus-image (start here for statics)

**What it does:** All static image ad generation in one skill — covering the creative-suite engines (`native`, `copy-derived`, `ref-match`) and the 102 structured ad-type formats (`template run`). Say "exodus" plus what you want and `exodus-image` selects the right engine, shows the cost ceiling (noting no live quote; provider rates apply), and waits for yes before firing.

```operator-guide
Guided / creative-suite engines:
  exodus image --type native|copy-derived --ad "<text>" [--variations N] [--aspect 1:1|4:5|9:16] [--steer "<text>"]
  exodus creative native --ad "<text>" [options]
  exodus creative copy-derived --ad "<text>" [options]
  exodus creative ref-match --refs <id,id,...> [--subject "<text>"] [--objects <id,id,...>] [options]
  exodus creative status --id <runId>

102 ad-type template formats:
  exodus template run --input "<text>" [options]
  exodus template status --id <runId>
  exodus template resume --id <runId>
  exodus template ad-types                        Print all 102 AD_TYPES
  exodus template reptile-triggers                Print the 13 reptile triggers

Template run options:
  --mode auto|manual                              Generation mode (default: auto)
  --render-mode images|prompts                    prompts = skip render, return LLM prompts only (default: images)
  --aspect 1:1|9:16                               Image aspect ratio (default: 1:1)
  --model gpt-image-2.5|gpt-image-2.5-sunburst|gpt-image-2|nano-banana-pro|nano-banana-2-1
                                                  Kie.ai model (default: gpt-image-2.5)
  --realism off|realistic                         Realism enforcement (default: off)
  --quantities "slug:N,slug:N"                    manual-mode per-type counts (e.g. "testimonial:3,hero:2")
  --requested-count N                             auto-mode total render target (optional)

Returns: runId + dashboard URL (/creative-suite/runs/<runId> or /creative-suite/template/sessions/<runId>).
Library: /creative-suite/library.
```

---

## exodus-meme

**What it does:** Generate meme-style ad creative for the active brand — recommends meme formats for a brief, then renders the whole batch server-side in one run (AI image memes via Kie.ai, classic Imgflip-template memes on the member's Imgflip login).

```operator-guide
Subcommands:
  exodus meme recommend --brief "<text>" [--avatar "<text>"]
  exodus meme run --brief "<text>" --formats '<json>' [--avatar "<text>"] [--name "<label>"]
  exodus meme regenerate --brief "<text>" --layer 1|2|3 <format fields> [--hint "<text>"] [--id <runId>]

Typical flow:
  1. recommend  → { recommendations: [...] } — 15 picks (5 per layer) with
                  name, layer, reasoning, ad_angle. Layer 1 = classic Imgflip
                  templates; layers 2/3 = AI-image formats.
  2. run        → confirm picks and cost ceiling first, then pass the picked
                  recommendation objects into --formats (JSON array, 1–50).
  3. poll       → exodus workflow status --id <runId>
                  (terminal: succeeded | succeeded-with-warnings | failed | cancelled)
  4. regenerate → confirm cost first, then re-render a single miss (layer 1:
                  --template-id --template-name --boxes; layer 2/3: --format [--hint]).

Keys (Settings → API Keys, strict BYOK): classic memes need your Imgflip login;
AI memes need your Kie.ai key; captions always need an LLM key.
Returns: runId + dashboard URL /runs/<runId> (results land in the library).
```

---

## exodus-workflow

**What it does:** Run, chain, build, and edit saved multi-node Exodus Workflows from the CLI — the automations that wire Genesis bots, primers, briefs, and image nodes together on the dashboard canvas. Also resolves runs that park at a checkpoint or repair step (from the inbox), continues bot chat sessions, enables/fires triggers, reads copy banks, and promotes a winner (checking enabled `winner-promoted` triggers before firing).

```operator-guide
Say something like:
  "exodus, run my launch workflow"
  "exodus, what does this workflow need"
  "exodus, check my workflow inbox"
  "exodus, review that checkpoint" / "exodus, approve the run"
  "exodus, continue that session"
  "exodus, promote this winner"

Representative commands:
  exodus workflow list
  exodus workflow run <wf> [--rig-overrides <json|@file>] --wait
  exodus workflow triggers <wf> | enable | disable | fire
  exodus workflow inbox
  exodus workflow checkpoint <runId> show | edit <n> | approve [--reject <n[,n..]>] | retry [--note "..."] | cancel [--reason "..."]
  exodus workflow repair <runId> retry | skip | kill
  exodus session list | show | chat
  exodus bank list | show <key> | promote <key>
Every workflow/session/bank verb takes --json — that output is the machine API.
For new video ads, use `exodus-video` rather than legacy video-rig workflows.
```

---

## exodus-hooks

**What it does:** Reads the Scout library — the brand's pool of hook cards captured from Instagram outliers. Filters compose, so one query answers "10×+, on-screen hooks, Spanish, under 14 days". Read-only; promoting a card is a dashboard act.

```operator-guide
Commands:
  exodus hooks list [filters] [--limit n] [--json]      the filtered slice
  exodus hooks show <ref> [--json]                      one full card
  exodus hooks find-similar <ref> [--json]              cards sharing the hook pattern
  exodus hooks explain-score <ref>                      the evidence behind the score
  exodus hooks export --csv|--json [filters] [--out f]  the whole filtered corpus
Filters (compose):
  --min-score N · --lane relative|absolute|velocity|evergreen
  --status unproven|corroborated|cross-validated|saturated|virgin-market
  --lifecycle new|reviewed|promoted|tested|killed · --creator <handle>
  --language xx · --market xx · --via paste|seed|expansion|spotter · --days N
  --extract pending|complete|partial|failed|skipped · --has spoken|onscreen|caption
  --pattern "text" · --limit N (default 50, max 200)
<ref>: card id, Instagram shortcode, or post URL
Returns: a table, --json data, or an exported CSV/JSON file
```

---

## exodus-video

**What it does:** Swipes a competitor's ad (link, Ad Library id, or video file) or starts a video from a format or song on the new video engine. Every paid press is two steps: run without `--quote` for the free maximum cost and quote id, then rerun with `--quote <id>` after confirming. Every job also opens on the web at `/make/<jobId>`. Admins only for now.

```operator-guide
Products (free):
  exodus video products                                                list the brand's products (id, name, pack photo)
Swipe or start a job (free quote first, then run the printed "To press it:" command after yes):
  exodus video job prep --name "<name>" --product <productId> \
    (--ad-link "<url>" [--make-breakdown] | --ad-library <id> | --upload <ref>) \
    (--audience "<who>" --mechanism "<how it works>" [--closeness mirror|close|retold|same-bones|same-idea] [--swipe-file <overrides.json>] | --swipe-file <choices.json>) \
    [--one-shot] [--notes "..."] [--quote <id>] [--json]
  exodus video job prep --name "<name>" --product <productId> \
    --format <ugc-one-take|suno-song> [--choices-file <choices.json>] [--lines-file <lines.json>] [--quote <id>] [--json]
Read, wait, edit (free):
  exodus video job get [<jobId>] [--json]                              list jobs, or read one job (prints /make/<jobId>)
  exodus video job get <jobId> --wait [--json]                         wait for one job to leave prepping/shooting/editing
  exodus video job edit <jobId> --version <n> [--captions on|off] [--caption-look bubble|yellow|purple-box] \
    [--caption-words 1-8] [--music on|off] [--speed <x>] [--pauses keep|trim|light|medium|hard] \
    [--ending end-card|none] [--notes "..." | --clear-notes] [--face <castId>=<faceId>] \
    [--voice <castId>=<voiceId>] [--script-file <script.json>] [--json]
Shoot, redo, recut, cancel:
  exodus video job shoot <jobId> --version <n> [--first-take] [--quote <id>] [--request <id>] [--json]
  exodus video job redo <jobId> (--shots <id,id> | --step <step> | --plan | --cut-without | --check-again) [--quote <id>] [--json]
  exodus video job recut <jobId> [--quote <id>] [--json]
  exodus video job cancel <jobId> [--confirm <id>] [--json]            two-step confirm; deletes work and film for good
Returns: web sheet link (/make/<jobId>), sheet rows with sources, and Next: commands.
```

---

## exodus-setup, exodus-brand, and exodus-primer

**What they do:** Workspace diagnostics and key sync (`exodus-setup`), brand lifecycle and media/B-roll/pronunciation assets (`exodus-brand`), and primer builds, multi-primer management, headline bank, per-lane steering, and legacy no-ads foundation fallback (`exodus-primer`).

```operator-guide
Setup (all free):
  exodus whoami | keys status | keys pull | doctor | migrate
  npx @aicopycoders/exodus@latest update | init

Brand (all free):
  exodus brand list | current | use <slug> | clear | create "<name>" | delete <slug>
  exodus brand show | set --sells <type> --promise <body|money|neither>
  exodus brand images list | add <files...> --kind founder|product|reference
  exodus brand broll list | add <file> --kind <kind> --what "<desc>" [--permission] | remove <id>
  exodus brand dictionary list [--json] | add "<word>" --say "<pronunciation>" | remove "<word>"

Primer (reads and direct saves are free; bot builds require yes first):
  exodus primer status | list | show | steering show
  exodus primer set|add|headlines|steering ...
  exodus primer --file <path|-> --yes [--name "<n>"]          (paid build)
  exodus foundation status | save <path|-> | set <field> ...  (legacy no-ads fallback)
```

---

## exodus-mining and exodus-ideas

**What they do:** Competitor watchlist management and weekly Swipe pipeline (`exodus-mining`) and the brand's Idea Bank (`exodus-ideas`).

```operator-guide
Mining (confirm cost before add, bulk-import, mine, and run):
  exodus swipe brands list | toggle <id> | remove <id>
  exodus swipe brands add "<Name>" [--fb <pageId>] [--ig <handle>] [--cat <cat>]
  exodus swipe brands bulk-import <csvFile>
  exodus swipe mine [--batch <n>] [--json]
  exodus swipe run [--json] | status <runId> | latest | history [--limit <n>]

Idea Bank (confirm cost before gambit, organic, swipe, and write):
  exodus idea add "<hook>" [--desc "..."] [--source gambit|organic|swipe] [--ref "..."] [--notes "..."]
  exodus idea list [--source ..] [--since YYYY-MM-DD] [--status raw|writing|written|archived] [--limit <n>]
  exodus idea note <KEY> "<notes>" | edit <KEY> "<new concept>" | rm <KEY> [--hard]
  exodus idea gambit "<dump>" | organic "<url> ..." [--write] | swipe [--limit <n>]
  exodus idea write <KEYS> [--awareness <level>] [--passes <n>] [--stop-at-hooks|--auto-hooks]
```

---

## exodus-browse

**What it does:** View past pipeline runs and pull outputs from previous sessions.

```operator-guide
Inputs:
  none required — defaults to recent runs across all pipelines
Flags:
  --limit (default: 20) — max runs to list
  --agent — filter by agent: genesis | creative | template | meme
Returns: terminal table of recent runs with timestamps, agents, statuses, and Doc URLs
```

---

## exodus-drive

**What it does:** Read and write Google Drive / Docs / Sheets via the dashboard's existing OAuth, using `npx @aicopycoders/exodus drive` subcommands.

```operator-guide
Subcommands (use the one that matches intent):
  status                      Check Google Drive connection status
  get-doc <docId>             Read a Google Doc by ID
  get-sheet <sheetId>         Read a spreadsheet range
  list-files                  Search/list Drive files
  create-doc <title>          Create a new Google Doc
  batch-update <docId>        Apply Docs API requests (insertText, etc.)
For pipeline-run docs, use:
  npx @aicopycoders/exodus read-doc <runId> — walks every tab, renders to markdown
Returns: structured JSON forwarded from Google's APIs (or markdown for read-doc)
```

---

## exodus-ads, exodus-top-ads, and exodus-winners

**What they do:** Read your own synced Meta ads and redacted comments (`exodus-ads`, read-only), browse Top ads, Top brands, and Ad templates (`exodus-top-ads`, read-only), and mine/import your winning Meta ads into Exodus (`exodus-winners`). When the brand's Meta ad account is connected in **Settings → Meta integration**, `exodus-winners` reads its ads and winner definition straight from Exodus (`exodus ads` and `exodus winners definition`) without needing the Meta Ads MCP; only an unconnected brand needs the Meta Ads MCP.

```operator-guide
Own ads (read-only):
  exodus ads list [--sort cost-per-result|spend|ctr] [--account <id>] | ads show <adId>
  exodus comments list | exodus winners definition [--account <id>]

Top ads (read-only):
  exodus top-ads list | top-ads search "<words>" | top-ads show <id>
  exodus top-brands list | exodus ad-templates list | show | search

Winners import (confirm Scrape Creators spend between --dry-run and live push):
  exodus winners import <file.json | -> [--dry-run] [--no-wait] [--json]
  exodus winners status <importId>
  exodus winners list

Requires: your Scrape Creators key in Settings → API Keys for the own-page match
scrape on `winners import`.
```

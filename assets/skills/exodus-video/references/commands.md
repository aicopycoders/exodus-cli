# Exodus video command reference

A sung swipe keeps its recorded lyric. Leave `--script-file` out. Use `--first-take` or `--cut-without` only when `job get` offers it. Narrated, words-on-screen and sung swipes need every shot. Redoing a voice source also remakes shots that use its voice, including kept shots. A first-take preview still covers only the first shot.


All commands run via `npx @aicopycoders/exodus` (shortened to `exodus` below). Every video job command accepts `--json`.

## Free brand reads (for product, audience, and mechanism options)

```bash
# All setup data in one free call: active brand, available brands, products (pack photo yes/no),
# saved personas, segment map, and brand primer. Use this first.
npx @aicopycoders/exodus video setup-context [--json]

# Individual free reads when only one piece is needed:
npx @aicopycoders/exodus video products [--json]
npx @aicopycoders/exodus segment personas [--json]
npx @aicopycoders/exodus segment show [--json]
npx @aicopycoders/exodus primer show

# The brand's saved mechanisms (the web Mechanism tab's list). Free.
npx @aicopycoders/exodus brand mechanisms list --json
# Save, change or remove one. Free.
npx @aicopycoders/exodus brand mechanisms add "<how it works>" [--name "<short name>"]
npx @aicopycoders/exodus brand mechanisms edit <id> [--text "<how it works>"] [--name "<name>"]
npx @aicopycoders/exodus brand mechanisms remove <id>

# Read the brand primer for mechanisms: one AI call on the member's own OpenRouter key.
# Without --yes it only prints the price ("estimate.words" in --json) and starts nothing.
# Run with --yes only after the member's yes; add --again when the primer was read already.
npx @aicopycoders/exodus brand mechanisms read-primer [--json]
npx @aicopycoders/exodus brand mechanisms read-primer --yes [--again]
```

Also check `state/brand-profile.md` inside the active brand folder when present (free local read).

## Free ad discovery (Top ads, Top brands, and competitor video ads)

```bash
# Browse this brand's mined competitor video ads (free). Pass any id to --competitor-ad.
npx @aicopycoders/exodus video find [--brand "<name>"] [--limit <n>] [--json]

# Browse or search Top ads and Top brands (free). Use top-ads show <id> for the watchable Video link,
# then swipe with --top-ad <id> (tries Meta first, falls back to the saved Top ads video if Meta dropped it).
npx @aicopycoders/exodus top-ads list [--list top500|new|trending] [--sort top|newest|longest] [--brand "<name>"] [--filter "<value>"] [--limit <n>] [--json]
npx @aicopycoders/exodus top-ads search "<words>" [--list top500|new|trending] [--limit <n>] [--json]
npx @aicopycoders/exodus top-ads show <id> [--json]
npx @aicopycoders/exodus top-brands list [--limit <n>] [--json]

# Free catalog of preset actor types, actor looks, visual styles, authority presets, and levels:
npx @aicopycoders/exodus video starts [--product <productId> --ad <topAdId>] [--json]
npx @aicopycoders/exodus video starts picks --format ugc-one-take [--json]
```

## Video job commands

```bash
# First omit both --make-breakdown and --quote. Before --make-breakdown, show the ad read price (at most 2 USD) and wait for a clear yes.
# Show the prep maximum and wait for a separate yes before running the printed "To press it:" command.
# Mirror follows the ad line by line by default. Rewrite uses new lines and examples in the same order.
# Use Rewrite when both the CLI and server support it. Existing close, retold, same-bones and same-idea requests still work.
# All swipe choices are optional (omit --mechanism for No mechanism; omit --audience to use brand/product info).
# Give each choice once, by flag or in --swipe-file. Mode: --guided (default: stops on the pre-production sheet) or --one-shot (one quote covers prep, shoot, and edit).
npx @aicopycoders/exodus video job prep --name "<name>" --product <productId> \
  (--ad-link "<url>" [--make-breakdown] | --top-ad <id> [--make-breakdown] | --competitor-ad <id> [--make-breakdown] | --video-file "<path>" [--make-breakdown] | --ad-library <id> | --upload <ref>) \
  [--audience "<who>"] [--mechanism "<how it works>"] [--closeness <mirror|rewrite>] \
  [--actor "<who>" | --actor-type <typeId> --actor-look <lookId>] \
  [--style real-video|<substyleId>] \
  [--authority "<role>" | --authority-preset <id> [--authority-level says-it|wears-it|is-there]] \
  [--swipe-file <choices.json>] \
  [--quality 480p|720p|1080p] [--tier light|ultra] [--guided | --one-shot] [--notes "..."] [--quote <id>] [--request <id>] [--json]

# Format or song start. Show the free quote and wait for a clear yes before "To press it:".
npx @aicopycoders/exodus video job prep --name "<name>" --product <productId> \
  --format <ugc-one-take|suno-song> [--choices-file <choices.json>] [--lines-file <lines.json>] \
  [--quality 480p|720p|1080p] [--tier light|ultra] [--one-shot (not on a song)] [--notes "..."] [--quote <id>] [--request <id>] [--json]

# List jobs or read one job. Free.
npx @aicopycoders/exodus video job get [<jobId>] [--json]
# Wait for one job to leave prepping/shooting/editing (requires <jobId>; default timeout 30m). Free.
npx @aicopycoders/exodus video job get <jobId> --wait [--timeout <minutes>] [--json]

# Edit the sheet (creates a new version). Free.
npx @aicopycoders/exodus video job edit <jobId> --version <n> \
  [--quality 480p|720p|1080p] [--tier light|ultra] [--captions on|off] [--caption-look bubble|yellow|purple-box] [--caption-words 1-8] \
  [--music on|off] [--speed <x>] [--pauses keep|trim|light|medium|hard] [--ending end-card|none] \
  [--notes "..." | --clear-notes] [--face <castId>=<faceId>] [--voice <castId>=<voiceId>] \
  [--script-file <script.json>] [--cut <n>=<action>]... [--safe-cut <n>]... [--json]
# A stopped plan's draft (`get` prints "Draft <n> of the plan"): --version <draft number>, then --cut <n>="<action>" rewrites a flagged cut and --safe-cut <n> keeps its "Safe version", both free.

# For each shoot, paid redo or recut, omit --quote first. Show the quoted maximum and wait for a fresh yes through the question tool before "To press it:".
# --first-take films shot 1 only.
npx @aicopycoders/exodus video job shoot <jobId> --version <n> [--first-take] [--quote <id>] [--request <id>] [--json]

# Only --check-again is free. Other redos need a quote and approval.
npx @aicopycoders/exodus video job redo <jobId> \
  (--shots <id,id> | --step <study-ad|write|record-voice|plan-shots|cast-and-locations|direct> | --plan | --cut-without | --check-again) \
  [--quote <id>] [--request <id>] [--json]

# Recut kept takes with the newest edit settings after price approval.
npx @aicopycoders/exodus video job recut <jobId> [--quote <id>] [--request <id>] [--json]

# Cancel (two-step confirm): deletes work, versions, pictures, and any finished film for good.
npx @aicopycoders/exodus video job cancel <jobId> [--confirm <id>] [--json]
```

## Quick actions on an existing job

| What the member wants | Command | Paid? |
|---|---|---|
| List jobs or read a sheet | `exodus video job get` or `exodus video job get <jobId> [--wait]` | Free |
| Edit captions, music, speed, pauses, ending, quality or tier (before shooting), notes, face, voice, or script | `exodus video job edit <jobId> --version <n> ...` | Free |
| Update the plan after a script or voice edit (or engine bump) | `exodus video job redo <jobId> --plan` | Quote first, ask yes |
| Film shot 1 only or shoot the whole film | `exodus video job shoot <jobId> --version <n> [--first-take]` | Quote first, ask yes |
| Redo one or more bad shots, or a failed prep step | `exodus video job redo <jobId> --shots <id,id>` or `--step <step>` | Quote first, ask yes |
| Cut the film without a missing shot | `exodus video job redo <jobId> --cut-without` | Quote first, ask yes |
| Recover a lost receipt when `get` shows `check-bill` | `exodus video job redo <jobId> --check-again` | Free |
| Recut kept takes after changing captions, music, speed, pauses, or ending | `exodus video job recut <jobId>` | Quote first, ask yes |
| Cancel and delete the job | `exodus video job cancel <jobId>` | Free (two-step confirm) |

## Sheet edits and CLI vs web sheet

Always pass `--version <n>` from the latest `get`.

| What changed | Command flags | Marks plan out of date? |
|---|---|---|
| Captions, music, speed, pauses, ending | `--captions`, `--caption-look`, `--caption-words`, `--music`, `--speed`, `--pauses`, `--ending` | No (ready to shoot or recut) |
| Film quality (when enabled on this brand; 1080p when switched on) | `--quality 480p\|720p\|1080p` (default `480p`; locked once Shoot it starts or on `--one-shot`) | No (re-quotes Shoot it) |
| Video model tier (when Light and Ultra are offered on this brand) | `--tier light\|ultra` (locked once Shoot it starts or on `--one-shot`) | No (re-quotes Shoot it) |
| Pick a drawn face | `--face <castId>=<faceId>` (the plain `get` lines hide face ids; read them from the `person <castId>` row of `video job get <jobId> --json`) | No (already drawn) |
| Member notes (any job) | `--notes "..."` or `--clear-notes` | Marks a song's plan out of date; on other jobs, marks nothing |
| Script or voice (`v1` to `v6`) | `--script-file <script.json>`, `--voice <castId>=<voiceId>` | Yes: run `redo <jobId> --plan` first |

Some sheet edits exist only in the browser. Direct the member to `/make/<jobId>` or `/make/pick` instead of hunting for a missing CLI flag:

| Edit | Where it happens |
|---|---|
| Captions, music, speed, pauses, ending, quality, tier (before shooting), notes | CLI (`exodus video job edit`) or web sheet |
| Pick a drawn face (`--face`), pick voice (`--voice`), edit script (`--script-file`) | CLI (`exodus video job edit`) or web sheet |
| Swap a place/location, upload a custom face or place photo, draw more faces | Web sheet (`/make/<jobId>`) only |
| Pick preset actor, style, or authority before prep | CLI (`exodus video starts picks --format ugc-one-take --json` + prep flags / `--swipe-file`) or dashboard set-up (`/make/pick`) |

`--script-file <script.json>` format (keep `lineId` and `speaker` from `get`):

```json
{
  "lines": [
    { "lineId": "l1", "speaker": "JEN", "text": "Edited spoken line." }
  ]
}
```

## `--swipe-file` JSON shape

Never duplicate a choice in both a flag and `--swipe-file` (the CLI refuses duplicates). Mix distinct choices freely; every choice is optional (omit `mechanism` for **No mechanism** and omit `audience` to use brand/product info). Two examples follow.

1. **Optional overrides merged with CLI flags** (or pass `--actor`, `--actor-type`/`--actor-look`, `--style`, `--authority`/`--authority-preset`/`--authority-level` directly without a file):

```json
{
  "actor": { "pick": "person", "words": "woman in her 40s at home" },
  "style": { "pick": "real-video" },
  "authority": { "role": "vet tech", "level": "says-it" }
}
```

2. **File only.** Use `{"closeness":{"levelId":"rewrite"}}` for Rewrite. Omit `closeness` for Mirror or set its `levelId` to `"mirror"`. Always use an object for `closeness`. A segment needs `audience` in the file, such as `{"kind":"segment","words":"Dog owners"}`. Use `"persona"` for a persona. The other fields are optional, including `mechanism`, `actor`, `style` and `authority`. Omit `mechanism` for No mechanism.

- `authority` takes either `{"role": "...", "level": "..."}` or `{"preset": "<presetId>", "level": "..."}` where `level` is `"says-it"`, `"wears-it"`, or `"is-there"`.
- `exodus video starts picks --format <format> --json` (for example `--format ugc-one-take`) lists available `actors`, `looks`, `styles`, `authority` presets, and levels. Locked choices give empty lists. Use `{"pick": "person", "words": "..."}` and `{"pick": "real-video"}`, or leave them out so they match their ad. For a preset use `{"pick":"actor","typeId":"...","lookId":"..."}` or `{"pick":"style","substyleId":"..."}`.

## Other starts: formats and songs

The engine ships two format slugs: `ugc-one-take` and `suno-song`. Any other slug is refused by the server.

- **Format start (`--format ugc-one-take`):** `exodus video job prep --name "<name>" --product <productId> --format ugc-one-take [--choices-file <choices.json>]`. The quote lists what the format sets under `The format sets:`, marked `(locked)` or `(you can change it)`. `--choices-file` can set `style`, `actor`, `authority`, `closeness`, or `place` (a locked one is refused with `LOCKED_CHOICE`), and on `ugc-one-take` may also set `"language": "Spanish"` (default English) and `"audience": {"kind": "persona"|"segment", "words": "..."}`.
- **Song start (`--format suno-song`):** `exodus video job prep --name "<name>" --product <productId> --format suno-song --lines-file <lines.json>`. Supply lines once, either there or in the `script` field of `--choices-file`. The server refuses `--one-shot` on a song (`ONE_SHOT_NOT_YET`): a song always stops on the sheet. Only a song takes `--lines-file`: `{"lines": [{"speaker": "SINGER", "text": "My dog sleeps all night now"}]}` (1 to 60 lines, up to 300 characters each).

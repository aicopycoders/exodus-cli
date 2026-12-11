---
name: exodus-video
description: Swipe a competitor's ad into a video or make a video ad in Exodus with `exodus video job` and `exodus video products`. Load this skill first whenever the user wants to swipe, copy, or remake an ad given as a link (Meta Ad Library, TikTok, Instagram, YouTube), an Ad Library id, or a video file, including bare asks like "swipe this ad <link> for my brand", with or without the word "exodus". Also handles checking, waiting on, editing, shooting, redoing, recutting, or cancelling an Exodus video job, and format or song starts (`--format`). Not for pasted ad copy or static image swipes (`swipe`), UGC talking-head scripts with no video (`ugc-ads`), or animated timeline ads (`timeline-ad-factory`).
---

# Exodus video: swipe an ad or run a video job

The video engine makes a film in three steps: **Prep it** (writes the script, plans shots, draws faces and places), review and edit the pre-production sheet (here or on the web at `/make/<jobId>`), and **Shoot it** (films takes and cuts the finished video).

## Rules and done criteria

A swipe is done when the film is ready on `/make/<jobId>`, the member declines a quote, or they hit a stop they must fix on the dashboard.

- **Ask before reading their ad.** `--make-breakdown` runs on the member's own OpenRouter and ElevenLabs keys (capped at $2). Never pass `--make-breakdown` without an explicit yes.
- **Ask before every paid press.** `prep`, `shoot`, `recut`, and `redo` (except `--check-again`) are two-step commands. Running without `--quote` prints the maximum cost ("at most $X") and a `To press it: ...` command, spending nothing. Run the `To press it:` command only after the member says yes to that exact quote. Each quote covers that single press, never later steps (prep is separate from shooting), except `--one-shot`: its one quote is the whole film (prep, every shot and the edit), and it shoots on that press with no later quote.
- **Never fetch ad links yourself.** Pass the link directly to `exodus video job prep --ad-link "<url>"`. Always quote URLs in bash/zsh so `?` does not expand.
- **Ad Library numbers.** `--ad-library <id>` and `--upload <ref>` take the id of a finished breakdown on this brand, never a Meta Ad Library number. For a bare Ad Library number, pass its page as the link: `--ad-link "https://www.facebook.com/ads/library/?id=<number>"`.
- **Video file uploads.** The CLI does not upload a file. Ask for the ad's link. Or the member uploads the file on the dashboard under Video, Ad breakdowns, New breakdown (`/video/breakdowns/new`); when that breakdown is done, pass its id (the last part of its page address) as `--upload <id>`.
- **Share the web sheet link, never a file address.** Every job answer prints `Open the sheet: <dashboard>/make/<jobId>`. Give that dashboard page to the member every time. Never paste a raw file address (including the `Film: <url>` address `get` prints) into chat. Only when the member asks for the video file itself, save it to disk, name the local path, and note in one line that a file link opens for anyone who holds it.
- **Hand off non-video asks.** If the member only wants ad copy or a static image, or the link turns out to be a static image ad, tell them and hand off to the `swipe` skill.
- **Admins only for now.** If the server refuses with an engine-off or unsupported error, tell the member plainly and stop. Do not retry.

## Commands

All commands run via `npx @aicopycoders/exodus` (shortened to `exodus` below). Every command accepts `--json`.

```bash
# List the active brand's products (id, name, pack photo yes/no). Free.
npx @aicopycoders/exodus video products

# Swipe an ad: free quote first (omit --quote), then run the printed "To press it:" command after yes.
# Pass EITHER flags (with optional --swipe-file holding only actor/style/authority) OR a full --swipe-file with no flags.
npx @aicopycoders/exodus video job prep --name "<name>" --product <productId> \
  (--ad-link "<url>" [--make-breakdown] | --ad-library <id> | --upload <ref>) \
  (--audience "<who>" --mechanism "<how it works>" [--closeness mirror|close|retold|same-bones|same-idea] [--swipe-file <overrides.json>] | --swipe-file <choices.json>) \
  [--one-shot] [--notes "..."] [--quote <id>] [--request <id>] [--json]

# Format or song start (shipped slugs: ugc-one-take, suno-song): free quote first, then "To press it:".
npx @aicopycoders/exodus video job prep --name "<name>" --product <productId> \
  --format <ugc-one-take|suno-song> [--choices-file <choices.json>] [--lines-file <lines.json>] \
  [--one-shot (not on a song)] [--notes "..."] [--quote <id>] [--request <id>] [--json]

# List jobs or read one job. Free.
npx @aicopycoders/exodus video job get [<jobId>] [--json]
# Wait for one job to leave prepping/shooting/editing (requires <jobId>). Free.
npx @aicopycoders/exodus video job get <jobId> --wait [--json]

# Edit the sheet (creates a new version). Free.
npx @aicopycoders/exodus video job edit <jobId> --version <n> \
  [--captions on|off] [--caption-look bubble|yellow|purple-box] [--caption-words 1-8] \
  [--music on|off] [--speed <x>] [--pauses keep|trim|light|medium|hard] [--ending end-card|none] \
  [--notes "..." | --clear-notes] [--face <castId>=<faceId>] [--voice <castId>=<voiceId>] \
  [--script-file <script.json>] [--json]

# Shoot it: free quote first, then "To press it:". --first-take films shot 1 only.
npx @aicopycoders/exodus video job shoot <jobId> --version <n> [--first-take] [--quote <id>] [--request <id>] [--json]

# Redo shots, a prep step, Update the plan, cut without a missing shot, or check a lost bill (free).
npx @aicopycoders/exodus video job redo <jobId> \
  (--shots <id,id> | --step <study-ad|write|record-voice|plan-shots|cast-and-locations|direct> | --plan | --cut-without | --check-again) \
  [--quote <id>] [--request <id>] [--json]

# Recut kept takes with the newest edit settings: free quote first, then "To press it:".
npx @aicopycoders/exodus video job recut <jobId> [--quote <id>] [--request <id>] [--json]

# Cancel (two-step confirm): deletes work, versions, pictures, and any finished film for good.
npx @aicopycoders/exodus video job cancel <jobId> [--confirm <id>] [--json]
```

### Quick actions on an existing job

When a member returns to a job already in progress or finished, jump straight to the matching command:

| What the member wants | Command | Paid? |
|---|---|---|
| List jobs or read a sheet | `exodus video job get [<jobId>] [--wait]` | Free |
| Edit captions, music, speed, pauses, ending, notes, face, voice, or script | `exodus video job edit <jobId> --version <n> ...` | Free |
| Update the plan after a script or voice edit (or engine bump) | `exodus video job redo <jobId> --plan` | Quote first, ask yes |
| Film shot 1 only (first-take test) or shoot the whole film | `exodus video job shoot <jobId> --version <n> [--first-take]` | Quote first, ask yes |
| Redo one or more bad shots, or a failed prep step | `exodus video job redo <jobId> --shots <id,id>` or `--step <step>` | Quote first, ask yes |
| Cut the film without a missing shot | `exodus video job redo <jobId> --cut-without` | Quote first, ask yes |
| Recover a lost receipt when `get` shows `check-bill` | `exodus video job redo <jobId> --check-again` | Free |
| Recut kept takes after changing captions, music, speed, pauses, or ending | `exodus video job recut <jobId>` | Quote first, ask yes |
| Cancel and delete the job | `exodus video job cancel <jobId>` | Free (two-step confirm) |

## Swipe recipe

Follow these steps in order. Do not skip a confirmation gate.

### 1. Check the brand's products (free)

Run `npx @aicopycoders/exodus video products` first.

- If the member named a product, match its id. If the brand has one product, propose it. If it has several, list them with their pack-photo status.
- A product needs at least one pack photo (`pack photo: yes`) before Exodus can price a film. If none exist or the chosen product has no pack photo, tell the member to add one in the dashboard under Library -> Materials -> Brand info, then stop.

### 2. Gather choices in Luke's order

Ask once for whatever is missing, in this exact order:

1. **Product** (from step 1, if not already clear).
2. **Audience (`--audience`)**: who this ad speaks to, in plain words (up to 400 characters). `--audience` sends a persona; if the member explicitly wants a segment audience, put all choices in `--swipe-file` instead.
3. **Mechanism (`--mechanism`)**: how the product works, using only real claims the product sheet backs (up to 800 characters). Never invent claims.
4. **Closeness (`--closeness`, default `close`)**:
   - `mirror` (1): their ad line for line; only what must be ours changes.
   - `close` (2, default): their ad, with their hook rewritten a little.
   - `retold` (3): their beats, story, and people; their turn and one best line stay close, every other line is new.
   - `same-bones` (4): their beats, with a new story and none of their lines.
   - `same-idea` (5): only their idea; a new ad.
5. **Optional character picks** (default: matched to their ad automatically; leave out unless the member asks to change them): **actor**, **style**, and **authority** (levels: `says-it`, `wears-it`, `is-there`). Never put the same choice in both a flag and `--swipe-file` (the CLI refuses duplicates). With flags, put only `actor`, `style`, or `authority` in `--swipe-file`; otherwise pass `--audience`, `--mechanism`, and `--closeness` flags with no file.
6. **Mode** (default: Guided, stops on the sheet before filming; `--one-shot` shoots automatically). Keep Guided unless the member asks for one-shot.

If you still need answers from the member before running `prep`, also ask in the same message for their yes to read their ad (OpenRouter and ElevenLabs keys, capped at $2) in case Exodus has not broken it down yet.

### 3. Read their ad (free check, ask before paying)

Once you have product, audience, and mechanism:

- If the member has **not** approved reading their ad yet, run `exodus video job prep` **without `--make-breakdown` and without `--quote`**. This is free:
  - If a finished breakdown already exists on this brand, it reuses it at $0 and prints the prep quote immediately (jump to step 4).
  - If a breakdown is already running, it waits for it at $0 and then prints the quote.
  - If no breakdown exists, it stops with nothing spent and prints the `--make-breakdown` command. Tell the member reading their ad takes a few minutes on their own OpenRouter and ElevenLabs keys (capped at $2) and wait for their yes.
- Once the member says yes to reading their ad, run `exodus video job prep` with `--make-breakdown` and **still without `--quote`**. It reads their ad, prints the breakdown cost, and prints the prep quote.
- Stopping a breakdown mid-run (Ctrl-C) is safe: rerunning picks it up at no new cost.

### 4. Show the quote and stop

`prep` without `--quote` prints the maximum cost (`Swipe it · at most $X` or `Prep it · at most $X`) and a `To press it: <command>` line. Nothing has been charged for the prep.

Show the member:
- What they spent so far (e.g. breakdown cost, or $0 if reused).
- The exact choices going into the prep.
- The maximum prep price, noting that this covers prep only (building the script and pre-production sheet) and filming is quoted separately after they review the sheet. With `--one-shot` say instead that this one price is the whole film and it films right after prep with no sheet review.
- Ask for an explicit yes before pressing. Stop and wait.

### 5. Press prep and wait for the sheet

Only after the member says yes to that quote:

1. Run the exact command printed after `To press it:` (it omits `--make-breakdown`, which the CLI refuses alongside `--quote`). Keep the printed `Request id: <id>` (retrying with `--request <id>` guarantees one press).
2. Run `npx @aicopycoders/exodus video job get <jobId> --wait`. It polls every 10 seconds and prints each step once until the job leaves `prepping`.
3. Give the member the `Open the sheet: <dashboard>/make/<jobId>` link printed by the CLI.

### 6. Read the sheet back

When `get` shows `on-sheet` and `Version <n>`, present:
- The web link (`Open the sheet: <dashboard>/make/<jobId>`).
- Every sheet row with its value and source (`your call`, `matched to their ad`, `set by the format`, `the default`, `picked by the prep`, and `locked` if set by a format).
- The full script (`lineId`, speaker, text). Flag any claim the product sheet may not back so the member can fix it before filming.
- The shots (`itemId`, kind, seconds, people, place), any b-roll, any `still needs:` items, and any notes.
- Follow the `Next:` commands printed by `get`.

### 7. Edit the sheet (free) and Update the plan (if needed)

Always pass `--version <n>` from the latest `get`.

| What changed | Command flags | Marks plan out of date? |
|---|---|---|
| Captions, music, speed, pauses, ending | `--captions`, `--caption-look`, `--caption-words`, `--music`, `--speed`, `--pauses`, `--ending` | No (ready to shoot or recut) |
| Pick a drawn face | `--face <castId>=<faceId>` | No (already drawn) |
| Member notes (any job) | `--notes "..."` or `--clear-notes` | Marks a song's plan out of date; on other jobs, marks nothing |
| Script or voice (`v1` to `v6`) | `--script-file <script.json>`, `--voice <castId>=<voiceId>` | Yes: run `redo <jobId> --plan` first |

#### CLI vs web sheet (`/make/<jobId>`)

Some sheet edits only exist in the browser. Tell the member directly when an edit needs `/make/<jobId>` instead of hunting for a CLI flag that does not exist:

| Edit | Where it happens |
|---|---|
| Captions, music, speed, pauses, ending, notes | CLI (`exodus video job edit`) or web sheet |
| Pick a drawn face (`--face`), pick voice (`--voice`), edit script (`--script-file`) | CLI (`exodus video job edit`) or web sheet |
| Swap a place, upload a custom face or place photo, draw more faces | Web sheet (`/make/<jobId>`) only |
| Pick preset actor or style cards when starting a swipe | Dashboard set-up (`/make/pick`) only |

When `get` prints `The plan is out of date: update it before Shoot it.`, run `npx @aicopycoders/exodus video job redo <jobId> --plan` (quote first, show the price, wait for yes, then run `To press it:` and wait with `get <jobId> --wait`).

`--script-file <script.json>` format (keep the `lineId` and `speaker` from `get`):

```json
{
  "lines": [
    { "lineId": "l1", "speaker": "JEN", "text": "Edited spoken line." }
  ]
}
```

### 8. Shoot it and hand back the film

1. Run `npx @aicopycoders/exodus video job shoot <jobId> --version <n>` (add `--first-take` if the member wants to film only shot 1 first). This prints the shoot quote and spends nothing.
2. Show the maximum shoot cost and wait for the member's yes.
3. On yes, run the printed `To press it:` command, then run `npx @aicopycoders/exodus video job get <jobId> --wait`.
4. When `get` shows `done`, tell the member the film is ready and give them the dashboard page (`Open the sheet: <dashboard>/make/<jobId>`), plus any notes (such as `Note: edit-no-music`). Never paste the raw `Film: <url>` file address into chat; save the video file to disk and name the path only when the member asks for the file.

## `--swipe-file` JSON shape

Never duplicate a choice in both a flag and `--swipe-file` (the CLI refuses duplicates). Use one of two forms:

1. **With `--audience`, `--mechanism`, and `--closeness` flags:** put only the optional overrides (`actor`, `style`, `authority`) in `--swipe-file`:

```json
{
  "actor": { "pick": "person", "words": "woman in her 40s at home" },
  "style": { "pick": "real-video" },
  "authority": { "role": "vet tech", "level": "says-it" }
}
```

2. **Full file with no swipe flags (required for a `"segment"` audience):** omit `--audience`, `--mechanism`, and `--closeness` flags and include `"audience": {"kind": "segment"|"persona", "words": "..."}`, `"mechanism": "..."`, `"closeness": {"levelId": "mirror"|"close"|"retold"|"same-bones"|"same-idea"}` (always an object, never a bare string or number), plus any optional `actor`, `style`, `authority`.

- `authority.level` is `"says-it"`, `"wears-it"`, or `"is-there"`.
- Preset actor types and sub-styles are not listed in the CLI. Use `{"pick": "person", "words": "..."}` and `{"pick": "real-video"}`, or leave them out so they match their ad. To use a preset, start the swipe on the dashboard at `/make/pick`.

## Cancel, redo, and recut

- **Cancel (`cancel <jobId>`):** first command prints what is deleted and a `To confirm:` command. Wait for the member's yes before confirming. Cancelling deletes all work, versions, pictures, and any finished film for good; only the money rows stay.
- **Redo (`redo <jobId>`):** `--shots <id,id>`, `--step <prep step>`, `--plan`, and `--cut-without` all print a quote first; wait for yes before running `To press it:`. `--check-again` is free and presses immediately when a job waits on `check-bill`.
- **Recut (`recut <jobId>`):** on a `done` job, first edit settings with `edit <jobId> --version <n> ...` (free), then run `recut <jobId>` (quote first, ask, then run `To press it:`).

## Stops

| CLI line or error | What to tell the member | Next step |
|---|---|---|
| Engine off, admin-only, or `does not support exodus video job yet` | The new video engine is for admins only for now (or the API key / active brand is missing). | Run `exodus doctor` or `exodus brand current` if setup looks wrong; otherwise stop. |
| `NO_PRODUCT` or no pack photo | Exodus needs a saved product with at least one pack photo. | Add it in Library -> Materials -> Brand info; if a product changed after prep, start a new job. |
| `It is blocked: <why>` (the plain line prints the sentence; blocker codes such as `no-key`, `ad-unreadable`, `no-product`, `no-format` appear only in `--json`) | Relay the blocker. For key or 401/402/403 errors, check OpenRouter, Kie, and ElevenLabs keys and credit in Settings -> API Keys (`/settings?tab=pipeline-keys`). | Blocked jobs cannot resume; offer `cancel` or a new job. |
| Breakdown failed (profile/search link, other site, or 3 running) | Relay the server's exact sentence. | For profile/search links, ask for one ad's own link (do not retry); for 3 running, wait. |
| `QUOTE_CHANGED` | The price changed since that quote. | Re-quote, show the new maximum, and ask again. |
| `STALE_VERSION` | The sheet was updated since you read it (for example on the web). | Run `exodus video job get <jobId>` and retry on the newest version. |
| `LOCKED_CHOICE` | This format locks that choice. | Drop the choice or pick another format; do not retry with another value. |
| `The plan is out of date: update it before Shoot it.` (`OUT_OF_DATE`) | The plan is out of date after an edit or engine update. | Run `exodus video job redo <jobId> --plan` (quote, ask, `To press it:`) before `shoot`. |
| `It waits: missing (<item>).` | A shot or prep step did not come out. | Show the `Next:` commands from `get` (`redo --shots`, `redo --step`, `redo --cut-without`, or `cancel`) and ask before any paid press. |
| `It waits: check-bill (<item>).` | A paid call's receipt was lost. | Run `exodus video job redo <jobId> --check-again` (free) before any other redo. |
| `Note: edit-no-music (<item>).` | The film finished without music (often ElevenLabs out of credit). | Point to Settings -> API Keys if they want to top up and `recut`. |
| `This price is fake: no real call is paid.` / `These prices are fake: no real call is paid.` | This environment returned a fake quote; no real call is billed. | Warn the member before pressing. |

## Retired commands

The old video engine's commands are gone. For one CLI release each prints one line that names the `exodus video job` command doing its work now, and stops. Do not run them: use the job commands above. The old commands: `template`, `shows`, `start`, `swipe`, `broll`, `voices`, `status`, `checks`, `review`, `song`, `storyboard`, `wait`, `picks`, `map`, `move`, `pick`, `director`, `quote`, `approve`, `flag`, `retry-frame`, `retry-clip`, `keep-going`, `stop-here`, `drop-shot`, `drop-card`, `drop-item`, `keep`, `revoice`, `pull`, `upload`.

## Other starts: formats and songs

The engine currently ships two format slugs: `ugc-one-take` and `suno-song`. Any other slug is refused by the server.

- **Format start (`--format ugc-one-take`):** `npx @aicopycoders/exodus video job prep --name "<name>" --product <productId> --format ugc-one-take [--choices-file <choices.json>]`. The quote lists what the format sets under `The format sets:`, marked `(locked)` or `(you can change it)`. `--choices-file` can set `style`, `actor`, `authority`, `closeness`, or `place` (a locked one is refused with `LOCKED_CHOICE`), and on `ugc-one-take` may also set `"language": "Spanish"` (default English) and `"audience": {"kind": "persona"|"segment", "words": "..."}`.
- **Song start (`--format suno-song`):** `npx @aicopycoders/exodus video job prep --name "<name>" --product <productId> --format suno-song --lines-file <lines.json>`. Without `--lines-file`, the server refuses a song start, and it refuses `--one-shot` on a song (`ONE_SHOT_NOT_YET`): a song always stops on the sheet. Only a song takes `--lines-file`: `{"lines": [{"speaker": "SINGER", "text": "My dog sleeps all night now"}]}` (1 to 60 lines, up to 300 characters each).

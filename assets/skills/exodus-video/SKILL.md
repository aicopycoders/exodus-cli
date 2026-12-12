---
name: exodus-video
description: Swipe a competitor's ad into a video or make a video ad in Exodus with `exodus video job` and `exodus video products`. Load this skill first whenever the user wants to swipe, copy, or remake an ad given as a link (Meta Ad Library, TikTok, Instagram, YouTube), an Ad Library id, or a video file, including bare asks like "swipe this ad <link> for my brand", with or without the word "exodus". Also handles checking, waiting on, editing, shooting, redoing, recutting, or cancelling an Exodus video job, and format or song starts (`--format`). Not for pasted ad copy or static image swipes (`swipe`), UGC talking-head scripts with no video (`ugc-ads`), or animated timeline ads (`timeline-ad-factory`).
---

# Exodus video: swipe an ad or run a video job

Exodus makes a film in three steps: **Prep it** (script, shots, faces, places), review and edit the sheet (`/make/<jobId>`), and **Shoot it** (film takes and cut the video). All commands run via `npx @aicopycoders/exodus` (shortened to `exodus` below).

Read [`references/commands.md`](references/commands.md) when you need full CLI syntax, `--swipe-file` or `--script-file` JSON shapes, the CLI vs web edit matrix, quick actions on an existing job, or format and song starts (`ugc-one-take`, `suno-song`).

## How to answer

- Outside a question call, write at most 5 short lines (except the ready-sheet summary in Step 5). Lead with the result.
- Never use headings in replies, never recap choices the member already gave or confirmed, and never list the commands you ran.
- Show raw ids only when the member needs them. The sheet link (`<dashboard>/make/<jobId>`) is enough.
- Say one short line while a step runs (`--make-breakdown` or `--wait`).
- On a stop or error, write 2 sentences: what happened, and what to do.

Good reply (followed directly by `confirm-prep`):

```text
Prep quote is ready: at most $<X> (their ad was reused, no breakdown cost).
This covers prep only; filming is quoted after you review the sheet.
```

Bad reply:

```text
## What I did
Ran `exodus video products` (`prod_123`), `exodus segment personas`, and `exodus video job prep`.
## Choices
Product: Calm Paws Chews (`prod_123`) | Audience: Dog owners | Closeness: close
## Next step
Do you want me to press prep on `q_8a91c` for at most $<X>? Reply yes or no.
```

## How to ask questions

Use the question tool of your client when your tool list has one (`AskUserQuestion` in Claude Code); when it has none, ask the same questions as one short numbered list.

- Limits: 1 to 4 questions per call, 2 to 4 options per question, header at most 12 characters. Never add an `"Other"` option (the tool lets the member type their own answer). Put a recommended option first with `(Recommended)` in its label.
- **Spend and cancel gates:** Every spend confirmation (`read-ad`, `confirm-prep`, `confirm-shoot`, `confirm-redo`, `confirm-recut`) and destructive cancel (`confirm-cancel`) goes alone in its own single-question call, never mixed with another question. Never put `(Recommended)` on a spend or cancel option. Option labels carry the exact `"at most $X"` from the free quote (or `"at most 2 USD"` for reading their ad).
- **No yes means no press.** Never run `--make-breakdown`, `--quote`, or `--confirm` without a clear yes. If a typed answer is not a clear yes, do not press: ask again or stop.
- **Plain-text fallback:** With no question tool, send the exact same questions, options, and single-question spend gates as one short numbered list and wait.

## Money rules and done criteria

A swipe is done when the film is ready on `/make/<jobId>`, the member declines a quote, or they hit a stop to fix on the dashboard.

- **Ask before reading their ad.** `--make-breakdown` bills the member's own OpenRouter and ElevenLabs keys (capped at 2 USD). Never pass it without a clear yes to `read-ad`.
- **Ask before every paid press.** `prep`, `shoot`, `recut`, and `redo` (except `--check-again`) are two-step: run without `--quote` for a free quote (`at most $X` and `To press it: ...`), ask alone, and run the exact `To press it:` command only after a clear yes. Each quote covers that single press only (prep is separate from shooting), except `--one-shot` (one quote covers prep, every shot, and the edit, and shoots with no later quote).
- **Never fetch ad links yourself.** Pass the link directly to `exodus video job prep --ad-link "<url>"` and quote URLs in bash/zsh so `?` does not expand.
- **Ad Library numbers.** `--ad-library <id>` and `--upload <ref>` take a finished breakdown id on this brand, never a Meta Ad Library number. Wrap a bare Meta Ad Library number as `--ad-link "https://www.facebook.com/ads/library/?id=<number>"`.
- **Video file uploads.** The CLI does not upload a file. Ask for the ad's link, or have the member upload it under Video -> Ad breakdowns -> New breakdown (`/video/breakdowns/new`) and pass its finished breakdown id (last part of the URL) as `--upload <id>`.
- **Web sheet link only.** Always share `Open the sheet: <dashboard>/make/<jobId>`. Never paste a raw file address (including `Film: <url>`). Only if the member asks for the video file itself, save it to disk, name the local path, and note in one line that a file link opens for anyone who holds it.
- **Non-video asks.** For ad copy, static images, or a link that turns out to be a static image ad, hand off to `swipe`.
- **Admins only for now.** On an engine-off or unsupported error, tell the member plainly and stop; do not retry.

## Swipe flow

### 1. Gather free brand data first

Run before asking the member anything:

1. `exodus video products` (free: id, name, `pack photo: yes/no`).
   - 0 products with `pack photo: yes` (or the chosen product has `pack photo: no`): stop in 2 sentences and point to Brand -> Products (/brand/products) on the dashboard.
   - 1 product with `pack photo: yes`: use it automatically and skip the Product question.
   - 2 to 4 products with `pack photo: yes`: show all of them.
   - More than 4: show the first 3 listed by `exodus video products` plus `"Show more products"` as option 4 (if picked, show the next 3 plus `"Show more products"` until done).
2. Only when Audience or Mechanism is missing, run the free brand reads: `exodus segment personas` (active saved personas; ignore `[archived]`), `exodus segment show`, `exodus primer show`, and read local `state/brand-profile.md` if present.
   - **Audience:** Use up to 4 active personas from `segment personas` (if more than 4, show the 3 closest to the ad plus `"Show more personas"`). If none exist, offer 2 to 3 proposals drawn only from `primer show`, `state/brand-profile.md`, or `segment show`, each marked `(proposal)`. If fewer than 2 real options exist (or no saved brand data), ask in plain words without inventing or padding options. (`--audience` sends a persona up to 400 chars; for a segment audience, use `--swipe-file` in `references/commands.md`.)
   - **Mechanism:** No CLI command prints a standalone product sheet (`video products` returns id, name, and pack photo only). Offer 2 to 3 proposals drawn only from `primer show` and `state/brand-profile.md`, each marked `(proposal)` (up to 800 chars; never invent a claim). If fewer than 2 real options exist (or no saved facts for the product), ask in plain words without inventing or padding options.

### 2. Ask missing choices in Luke's order

Ask in one call only what is still missing, in this order: Product, Audience, Mechanism, Closeness. Skip anything the member already gave. When product, audience, and mechanism are all already given and closeness was not mentioned, use the default (`close`) and go straight to Step 3 instead of asking an extra round. Leave out actor, style, authority (`says-it`, `wears-it`, `is-there`), and Mode (Guided is default; `--one-shot` shoots automatically) unless the member brings them up.

```question-block
id: swipe-setup | spend: false
Q: Product | Which product is this ad for?
- <Product 1> | From `exodus video products` (pack photo: yes).
- <Product 2> | From `exodus video products` (pack photo: yes).
Q: Audience | Who is this ad for?
- <Persona 1 or Proposal 1 (proposal)> | Saved persona, or a proposal from brand data.
- <Persona 2 or Proposal 2 (proposal)> | Saved persona, or a proposal from brand data.
Q: Mechanism | How does the product work in this ad?
- <Mechanism 1 (proposal)> | Proposal drawn only from the brand primer or brand profile.
- <Mechanism 2 (proposal)> | Proposal drawn only from the brand primer or brand profile.
Q: Closeness | How close should we stay to their ad?
- Close (Recommended) | their ad, with their hook rewritten a little.
- Mirror | their ad line for line; only what must be ours changes.
- Retold | their beats, story, and people; their turn and one best line stay close, every other line is new.
- Looser (same-bones / same-idea) | pick same-bones (same beats, new story) or same-idea (only their idea, new ad).
```

If the member picks `"Looser (same-bones / same-idea)"`, ask this follow-up before quoting:

```question-block
id: closeness-looser | spend: false
Q: Closeness | Which looser level do you want?
- Same bones | their beats, with a new story and none of their lines.
- Same idea | only their idea; a new ad.
```

### 3. Check their ad (free) and ask before reading it

Once you have product, audience, and mechanism, run `exodus video job prep --name "<short name>" --product <productId> --ad-link "<url>" --audience "<who>" --mechanism "<how>" --closeness <level>` **without `--make-breakdown` and without `--quote`** (free):
- Finished breakdown exists: reuses it for free and prints the prep quote (go to Step 4).
- Breakdown already running: waits for free and prints the prep quote (go to Step 4).
- No breakdown yet: stops with nothing spent. Ask `read-ad` alone:

```question-block
id: read-ad | spend: true
Q: Read ad | Exodus has not read this ad yet. Read it on your OpenRouter and ElevenLabs keys?
- Yes, read their ad (at most 2 USD) | Takes a few minutes on your own keys. Nothing else starts yet.
- No, stop | Stop without spending.
```

On a clear yes, run `prep` with `--make-breakdown` and still without `--quote` (say one short line while it runs; Ctrl-C is safe and rerunning picks it up for free). It prints breakdown cost and the prep quote.

### 4. Confirm prep (alone) and wait

In 1 to 2 short lines above the call, state what was spent so far (breakdown cost, or free if reused), mention any choice filled automatically without asking (such as a single product or defaulted `close`), and state that this covers prep only (filming is quoted after the sheet), or for `--one-shot` that this single quote covers the whole film and shoots with no sheet review. Then ask `confirm-prep` alone:

```question-block
id: confirm-prep | spend: true
Q: Press prep | Press prep on this quote?
- Yes, press it (at most $<X>) | Runs the exact To press it command from this quote.
- No, stop | Stop without pressing.
```

Only on a clear yes: run the exact `To press it:` command (omits `--make-breakdown`), keep `Request id: <id>` (retrying with `--request <id>` guarantees one press), and say one short line while `exodus video job get <jobId> --wait` runs.

### 5. Present the ready sheet and ask what is next

When `get` shows `on-sheet` and `Version <n>`: share `Open the sheet: <dashboard>/make/<jobId>` first, then give a concise summary with no headings (sheet rows with source such as `your call`, `matched to their ad`, `set by the format`, `the default`, `picked by the prep`, `locked`; script lines with any unbacked claim flagged; shots, b-roll, `still needs:`, and notes; follow `Next:` from `get`), and ask `sheet-next`:

```question-block
id: sheet-next | spend: false
Q: Next step | The sheet is ready. What do you want to do next?
- Shoot it | Get the free shoot quote for the full film.
- Film shot 1 only first | Get the free quote to test shot 1 alone first.
- Change something | Edit settings, face, voice, or script before filming.
- Stop here | Keep the sheet as is and stop for now.
```

For `Change something`, use `exodus video job edit <jobId> --version <n> ...` (free) or `/make/<jobId>` for web-only edits (see [`references/commands.md`](references/commands.md)). If `get` shows `The plan is out of date: update it before Shoot it.`, quote `redo <jobId> --plan`, ask `confirm-redo`, press `To press it:`, and wait with `exodus video job get <jobId> --wait` before shooting.

### 6. Quality (when offered) and shoot

Run `exodus video job shoot <jobId> --version <n> [--first-take]` for the free quote (add `--json` to check whether `quote.byQuality` is present). `--quality 480p|720p|1080p` exists on `prep` and `edit` (default `480p`, locked once Shoot it starts or on `--one-shot`). Before confirming a full shoot, ask `pick-quality` only when `quote.byQuality` is returned and quality is not locked yet. `quote.byQuality` holds whole cents: divide each value by 100 and show `$X.XX` in its label. Offer every quality that is a key in `byQuality`. If the member picks a different quality than the current one, run free `exodus video job edit <jobId> --version <n> --quality <picked>` and re-quote `shoot` on the new version. If `edit --quality 1080p` is refused with `"1080p is switched off for this workspace."`, tell the member in 2 sentences and ask `pick-quality` again with `480p` and `720p` only. If `quote.byQuality` is absent, skip `pick-quality`.

```question-block
id: pick-quality | spend: false
Q: Quality | Which video quality do you want to shoot in?
- 480p (at most $<X480>) | Default quality.
- 720p (at most $<X720>) | Higher sharpness.
- 1080p (at most $<X1080>) | Highest sharpness.
```

Then ask `confirm-shoot` alone:

```question-block
id: confirm-shoot | spend: true
Q: Shoot it | Press shoot on this quote?
- Yes, press it (at most $<X>) | Runs the exact To press it command from this quote.
- No, stop | Stop without filming.
```

On a clear yes, run `To press it:`, say one short line while `get <jobId> --wait` runs, and when `done` share `Open the sheet: <dashboard>/make/<jobId>` plus any `Note on <item>:` lines. Never paste `Film: <url>`.

### 7. Redo, recut, and cancel

- **Redo (`redo <jobId>`):** `--shots`, `--step`, `--plan`, and `--cut-without` quote first; ask `confirm-redo` alone, then on clear yes run `To press it:` and wait with `exodus video job get <jobId> --wait`. `--check-again` is free and runs immediately on `check-bill`.
- **Recut (`recut <jobId>`):** on a `done` job, run free `edit` first, then `recut` quote, ask `confirm-recut` alone, and on clear yes run `To press it:` and wait with `exodus video job get <jobId> --wait`.
- **Cancel (`cancel <jobId>`):** run free `cancel` first, then ask `confirm-cancel` alone. Deletes all work, versions, pictures, and any finished film for good; only the money rows stay.

```question-block
id: confirm-redo | spend: true
Q: Press redo | Press redo on this quote?
- Yes, press it (at most $<X>) | Runs the exact To press it command from this quote.
- No, stop | Stop without spending.
```

```question-block
id: confirm-recut | spend: true
Q: Press recut | Press recut on this quote?
- Yes, press it (at most $<X>) | Runs the exact To press it command from this quote.
- No, stop | Stop without recutting.
```

```question-block
id: confirm-cancel | spend: false | destructive: true
Q: Cancel job | Delete this job and all of its work, versions, pictures, and any finished film for good?
- Yes, delete for good | Runs the exact To confirm command. Only the money rows stay.
- No, keep it | Keep the job as is.
```

## Stops

| CLI line or error | What to tell the member (2 sentences) | Next step |
|---|---|---|
| Engine off, admin-only, or `does not support exodus video job yet` | The new video engine is for admins only for now (or the API key or active brand is missing). | Run `exodus doctor` or `exodus brand current` if setup looks wrong; otherwise stop. |
| `NO_PRODUCT` or no pack photo | Exodus needs a saved product with at least one pack photo. | Add it in Brand -> Products (/brand/products); if a product changed after prep, start a new job. |
| `It is blocked: <why>` (`no-key`, `ad-unreadable`, `no-product`, `no-format` in `--json`) | Relay the blocker; for key or 401/402/403 errors, check OpenRouter, Kie, and ElevenLabs keys and credit in Settings -> API Keys (`/settings?tab=pipeline-keys`). | Blocked jobs cannot resume; offer `cancel` or a new job. |
| Breakdown failed (profile/search link, other site, or 3 running) | Relay the server's exact sentence. | For profile/search links, ask for one ad's own link (do not retry); for 3 running, wait. |
| `QUOTE_CHANGED` | The price changed since that quote. | Re-quote, show the new maximum, and ask again. |
| `STALE_VERSION` | The sheet was updated since you read it (for example on the web). | Run `exodus video job get <jobId>` and retry on the newest version. |
| `LOCKED_CHOICE` | This format locks that choice. | Drop the choice or pick another format; do not retry with another value. |
| `The plan is out of date: update it before Shoot it.` (`OUT_OF_DATE`) | The plan is out of date after an edit or engine update. | Quote `redo <jobId> --plan`, ask `confirm-redo`, press `To press it:`, and wait with `get <jobId> --wait` before `shoot`. |
| `It waits: missing (<item>).` | A shot or prep step did not come out. | Offer the `Next:` commands from `get` (`redo --shots`, `redo --step`, `redo --cut-without`, or `cancel`) and ask alone before any paid press or cancel. |
| `It waits: check-bill (<item>).` | A paid call's receipt was lost. | Run `exodus video job redo <jobId> --check-again` (free) before any other redo. |
| `Note on <item>: The film has no music.` | The film finished without music (often ElevenLabs out of credit). | Point to Settings -> API Keys if they want to top up and `recut`. |
| `This price is fake: no real call is paid.` / `These prices are fake: no real call is paid.` | This environment returned a fake quote; no real call is billed. | Warn the member before pressing. |

## Retired commands

The old video engine's commands are gone. Do not run them; use `exodus video job` instead. The old commands: `template`, `shows`, `start`, `swipe`, `broll`, `voices`, `status`, `checks`, `review`, `song`, `storyboard`, `wait`, `picks`, `map`, `move`, `pick`, `director`, `quote`, `approve`, `flag`, `retry-frame`, `retry-clip`, `keep-going`, `stop-here`, `drop-shot`, `drop-card`, `drop-item`, `keep`, `revoice`, `pull`, `upload`.

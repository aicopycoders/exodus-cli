---
name: exodus-image
description: Make static image ads in Exodus across every image engine: native, copy-derived, ref-match (matching reference images already in the brand library), and Template (102 structured ad-type formats). Guides the member through open choices, shows the exact render count and cost ceiling, and waits for an explicit yes before running anything paid. Invoke when the user says "exodus" with an image request ("exodus, turn this copy into images", "exodus, make me statics", "exodus template ads", "exodus native creative", "exodus, ref-match this library image"), names this skill or `/exodus-image`, runs `npx @aicopycoders/exodus image|creative|template`, or when the `exodus` hub routes here. Never claim generic image asks without Exodus context. For meme ads use `exodus-meme`. For swiping a competitor's image ad (remaking their picture for this brand), use `swipe` (`exodus swipe image`).
---

```operator-guide
Check a saved scrape without starting another one. Use the dashboard run ID and a personal key as owner or admin.
  npx @aicopycoders/exodus image scrape status <id> [--json]
Saved images and Loopback history (free)
  npx @aicopycoders/exodus image collected <run-id> --json
  npx @aicopycoders/exodus image loopback list --json
  npx @aicopycoders/exodus image loopback delete <id> --json
Images saved in Exodus open from the dashboard link in the reply. Loopback lists up to 15 recent analyses, newest first.
Show the preview and ask before deleting. Only after confirmation, repeat the delete with --yes --revision <hash> from that preview. Deletion is immediate. If anything changes, preview again and ask again.

Custom styles and ad types:
  npx @aicopycoders/exodus image styles list --json
  npx @aicopycoders/exodus image types list --json
  If limited is true, the list shows only the newest ad types.
  Use show <id> in place of list to check the name and any recipe status and picture IDs.
  Use the dashboard to create a style or ad type. Creation can cost money.
  To remove one, use remove <id> --json first. Show the brand, item and warning to the member.
  Only after approval repeat remove <id> with --yes --revision <revision> from that preview.
  If the item changed, preview again and get fresh approval. Never substitute a newer revision.

For Library images, get IDs from `results.images` in `exodus runs show <image-run-id> --json`.
Preview `exodus files send <id> --to drive|canva` or `exodus files remove <id,id,...>`.
Show the member the brand, IDs, count and destination or permanent deletion. Wait for explicit approval.
Repeat the command within ten minutes with `--yes --revision <hash>` from that preview.
After a failure, check the Library or destination before previewing again.
Only the owner or an admin with a personal key can do this. Connect your own account in Settings → Connections.

Front door (native / copy-derived):
  npx @aicopycoders/exodus image --type native|copy-derived --ad "<copy>" [--variations N] [--aspect 1:1|4:5|9:16] [--steer "<direction>"] [--name "<label>"]
  npx @aicopycoders/exodus image --type native --steer "<direction>" [--variations N] [--aspect 1:1|4:5|9:16]   No-copy visual direction

Library images (personal key, brand owner or admin)
  exodus files library list --page 1 --json    or    exodus files library search "words" --json
  Use next for --page with the same filters. Generated shows up to 400 recent images or 60 search hits.
  exodus files library get <id,id,...> --out "folder" --json    One image or a ZIP. Use Library ids here.
  exodus files library upload "image.png" --json    Save a local picture. Workflow file inputs use exodus files add.

Creative-suite engines direct (native / copy-derived / ref-match):
  npx @aicopycoders/exodus creative native --ad "<copy>" [--variations N] [--aspect 1:1|4:5|9:16] [--name "<label>"] [--ad-group <id>]
  npx @aicopycoders/exodus creative copy-derived --ad "<copy>" [--variations N] [--aspect 1:1|4:5|9:16] [--name "<label>"] [--ad-group <id>]
  npx @aicopycoders/exodus creative ref-match --refs <id,id,...> [--subject "<text>"] [--objects <id,id,...>] [--variations N] [--aspect 1:1|4:5|9:16] [--name "<label>"] [--ad-group <id>]
  npx @aicopycoders/exodus creative status --id <runId>

Template (102 structured ad-type formats):
  npx @aicopycoders/exodus template run --input "<copy or numbered list>" [--mode auto|manual] [--quantities "slug:N,slug:N"] [--requested-count N] [--aspect 1:1|9:16] [--model gpt-image-2.5|gpt-image-2.5-sunburst|gpt-image-2|nano-banana-pro|nano-banana-2-1] [--realism off|realistic] [--render-mode images|prompts]
  npx @aicopycoders/exodus template status --id <runId>
  npx @aicopycoders/exodus template resume --id <runId>
  npx @aicopycoders/exodus template ad-types
  npx @aicopycoders/exodus template reptile-triggers

Billing:
  Every image render bills the member's Kie.ai key plus LLM prompt credits (OpenRouter or Anthropic).
  `template status`, `template ad-types`, `template reptile-triggers`, and `creative status` are free.
  Dashboard library: /creative-suite/library (and /creative-suite/runs/<runId>, /creative-suite/template/sessions/<runId>).
```

# Image: Static Image Ads in Exodus

This skill is the single entry point for every static image engine in Exodus:

- **Native (`exodus image --type native` or `exodus creative native`)**: renders straight from finished ad copy, or from a pure visual direction (`--steer` with no `--ad`).
- **Copy-Derived (`exodus image --type copy-derived` or `exodus creative copy-derived`)**: generates variations worked off finished ad copy.
- **Ref-Match (`exodus creative ref-match --refs <ids>`)**: matches the visual style of reference images already uploaded to the brand library (`/creative-suite/library`).
- **Template (`exodus template run`)**: spreads one brief or a numbered list of finished ads across 102 structured ad-type formats (testimonial, hero, UGC, infographic, and more), with manual format picking, model choice, realism enforcement, and a prompts-only smoke test.

**Swiping a competitor's image ad is not this skill.** If the member wants a competitor's picture remade for this brand (L1 near-clone to L5 idea only), hand off to the `swipe` skill (`exodus swipe image`).

## Edit a picture or preview a saved rig

- Run `exodus image edit <id> --prompt "<change>" --json` for the free price of one new picture. Show the brand, change and maximum in dollars (`maxCents` divided by 100). Only after an explicit yes, repeat with `--quote <quoteId>` within 30 minutes. Keep the same quote on retry. The original stays in the Library.
- `exodus image rig <id> --file "inputs.json" --json` previews a saved rig. Use a local JSON object with `adCopy` and optional `steering` or `name`. It shows the count and exits 1 because the full price is unavailable. Even with a quote it starts nothing.

## Hard rule: show the cost and wait for yes on every paid run

Every kickoff (`exodus image`, `exodus creative native|copy-derived|ref-match`, `exodus template run`, `exodus template resume`) spends money on the member's provider keys (Kie.ai for images, OpenRouter or Anthropic for prompt generation, and Genesis for `native`/`copy-derived`).

Before running any paid command, including one-off visual directions, single-engine requests, and prompts-only template runs:

1. Show the exact spec: engine, ad count, aspect ratio(s), model (if chosen), total image count, and which keys it bills.
2. State the upper-bound price: `at most $X` (use ~$0.15 per rendered image as a conservative ceiling across Kie image models plus ~$0.10 per ad for LLM prompt generation, or ~$0.10 per ad for `--render-mode prompts` with zero image renders). For a picture edit use the server quote above. The other image engines do not return a live quote.
3. Ask for an explicit **yes** and stop. Run nothing paid until the member confirms. There is no "just do it" shortcut that skips confirmation.

## Choose the right path

Read the request first. Pre-fill anything the member already specified and ask only for what is still open. Use `AskUserQuestion` for choices (max 4 options per question, max 4 questions per call; rely on "Other" for custom values).

- **Open request ("make me statics from these ads")**: walk the guided waves below.
- **One engine named ("10 copy-derived statics, 1:1")**: skip the engine question. For Native or Copy-Derived, still ask the steering question if not given, then show the cost summary and wait for yes.
- **Pure visual direction ("make a dramatic woman-in-red image")**: skip the multi-engine waves, propose `exodus image --type native --steer "<direction>"` with aspect and variation count, show the cost (`at most $X` on their Kie.ai and LLM keys), and wait for yes before running.
- **Reference match ("match this library image")**: use `exodus creative ref-match --refs <ids>`. If the member hands over a local file, save it with `exodus files library upload "image.png" --json` and use the returned id. Show the render count and `at most $X` cost, then wait for yes.

## Steering is always on the table for Native engines

Whenever Native or Copy-Derived is in the run, ask the steering question before confirming. Steering (`--steer "<direction>"`) is the visual direction every image leans into ("moody, clinical", "aggressive, unfiltered"). Never invent steering silently and never skip asking.

## Guided waves (when choices are still open)

### Wave 0: Read the ads

If the member gave ad copy, number each ad with a 2 to 4 word label (for example, "Ad #1: sleep angle", "Ad #2: science mechanism"). State a one-line read and tell them nothing runs until they confirm the final count and price. `--ad` takes no file, so each ad's copy goes in single quotes, never double quotes (the member guide's "Every command" line says how a `'` inside it is written and what stays off a Windows command line).

### Wave 1: Basics

Ask only the open questions:

- **Which ads?** "All N ads" or a subset.
- **Which engines?** Multi-select: Native, Copy-Derived, Template (or Ref-Match if they have library image ids).
- **Aspect ratio(s)?** `1:1`, `4:5`, or `9:16`. Note that Template supports `1:1` and `9:16` only (`4:5` applies to Native, Copy-Derived, and Ref-Match only).
- **How many variations per Native / Copy-Derived / Ref-Match run?** (for example, 4 for a test batch or 10).

### Wave 2: Engine configuration

- **Native / Copy-Derived**: ask steering (one direction for all, per-ad steering, or none). If per-ad, propose 2 to 3 concrete directions derived from each ad's angle in a follow-up question.
- **Template**: ask mode (`auto` = pipeline picks formats up to `--requested-count`; `manual` = member picks formats and counts via `--quantities`), realism (`off` or `realistic`), optional Kie model (`gpt-image-2.5` default, `gpt-image-2.5-sunburst`, `gpt-image-2`, `nano-banana-pro`, `nano-banana-2-1`), and whether to run a cheaper prompts-only check first (`--render-mode prompts`).

### Wave 3: Template formats (only when Template + Manual)

Exodus ships **102** ad-type formats. Present choices as buckets rather than dumping all 102 slugs in chat:

- **Smart pick (recommended)**: high-converting DR set fitting the ads (such as `testimonial`, `founder-note`, `before-after`, `comparison`, `scientific`, `statistics`, `cost-of-inaction`, `problem-solution`).
- **Pick categories**: multi-select from the top-pick buckets below.
- **Specific formats**: member names slugs, or run `npx @aicopycoders/exodus template ad-types` (free) to browse all 102 slugs.

Top-pick starter buckets (valid `--quantities` slugs; run `exodus template ad-types` for all 102):

| Bucket | Starter slugs |
|---|---|
| Social proof | `testimonial`, `multi-testimonial`, `ugc`, `comment`, `happy-avatar` |
| Authority / story | `founder-note`, `handwritten`, `holding-sign`, `writing-on-body` |
| News | `native-news`, `breaking-news`, `screenshot` |
| Data / science | `scientific`, `statistics`, `infographic`, `comparison`, `before-after` |
| Listicle / steps | `step-by-step`, `carousel`, `quiz-interactive`, `post-it-notes` |
| Problem framing | `problem-solution`, `cost-of-inaction` |
| Product | `product-breakdown`, `hero`, `receipt` |
| Bold / graphic | `bold`, `headline`, `meme`, `collage`, `lofi`, `animation`, `sale-promotional-offer` |

### Wave 4: Confirm counts and max cost, then wait for yes

Show a compact summary before firing anything:

```text
Engine              Per ad   x N ads   Images   Keys billed
Native (steered)       4        2         8     Kie.ai, Genesis, OpenRouter/Anthropic
Template (manual)      8        2        16     Kie.ai, OpenRouter/Anthropic
                                       ──────
Total                                    24 images (at most ~$3.80)
```

**Template 50-image cap:** a single `exodus template run` tops out at 50 images in both `auto` and `manual` modes. If the requested count exceeds 50, tell the member plainly and trim or split across runs before confirming.

Wait for an explicit **yes** before running any command.

## Running the commands (only after yes)

Use `npx @aicopycoders/exodus` for every call.

### Native and Copy-Derived

One invocation per ad and aspect ratio:

```bash
npx @aicopycoders/exodus image --type native --ad "<ad copy>" --variations 4 --aspect 1:1 --steer "<direction>"
npx @aicopycoders/exodus image --type copy-derived --ad "<ad copy>" --variations 4 --aspect 1:1 --steer "<direction>"
# Pure visual direction (no copy):
npx @aicopycoders/exodus image --type native --steer "<direction>" --variations 4 --aspect 1:1
```

Direct `creative` equivalents (supports `--ad-group <id>` when attaching to an ad group):

```bash
npx @aicopycoders/exodus creative native --ad "<ad copy>" --variations 4 --aspect 1:1 [--name "<label>"] [--ad-group <id>]
npx @aicopycoders/exodus creative copy-derived --ad "<ad copy>" --variations 4 --aspect 9:16 [--name "<label>"] [--ad-group <id>]
```

### Ref-Match

Requires `creativeSuiteImages` ids already uploaded to `/creative-suite/library`:

```bash
npx @aicopycoders/exodus creative ref-match --refs <id1,id2> --subject "<subject hint>" [--objects <id3>] --variations 4 --aspect 1:1
```

### Template

Use `exodus template run` so mode, quantities, model, realism, and render-mode are explicit. Supported modes are `--mode auto` and `--mode manual`:

```bash
# Manual: explicit format slugs and per-format counts
npx @aicopycoders/exodus template run --input "<ad copy>" --mode manual \
  --quantities "testimonial:2,founder-note:2,before-after:2,comparison:2" \
  --aspect 1:1 --model gpt-image-2.5 --realism realistic

# Auto: pipeline picks formats up to --requested-count
npx @aicopycoders/exodus template run --input "<ad copy or numbered list>" --mode auto \
  --requested-count 16 --aspect 1:1 --realism off

# Prompts-only smoke test (LLM cost only, no Kie image renders)
npx @aicopycoders/exodus template run --input "<ad copy>" --mode auto \
  --requested-count 10 --render-mode prompts
```

To inspect all 102 slugs or the 13 reptile triggers (free):

```bash
npx @aicopycoders/exodus template ad-types
npx @aicopycoders/exodus template reptile-triggers
```

## Status, recovery, and reporting

Kickoffs return a `runId` and dashboard URL immediately and render asynchronously. Do not claim images are done off the kickoff line. Surface the dashboard URL and a 1 to 2 line take, then stop unless asked to poll.

Check status (free):

```bash
npx @aicopycoders/exodus creative status --id <runId>   # native, copy-derived, ref-match (/creative-suite/runs/<runId>)
npx @aicopycoders/exodus template status --id <runId>   # template (/creative-suite/template/sessions/<runId>)
```

Recover an orphaned or stalled Template run (paid if unfinished renders remain; confirm with the member first):

```bash
npx @aicopycoders/exodus template resume --id <runId>
```

Finished images land in the dashboard at `/creative-suite/library`. Never echo internal render prompts or bot system prompts in chat.

## Failure handling

- **`--mode manual` without `--quantities`** or **unknown ad-type slug**: run `npx @aicopycoders/exodus template ad-types` and pass exact slugs.
- **`ref-match` without `--refs`** or **reference id not found**: upload the image at `/creative-suite/library` and pass its real `creativeSuiteImages` id.
- **Invalid `--aspect`**: Native, Copy-Derived, and Ref-Match accept `1:1`, `4:5`, `9:16`. Template accepts `1:1`, `9:16` only.
- **Missing provider key or auth failure**: run `npx @aicopycoders/exodus doctor` and direct the member to **Settings -> Developers -> Your model keys** (`/settings/developers#keys`).
- **"variance" (L1 to L5) is not an engine here**: for competitor image swipes by closeness level, hand off to `swipe` (`exodus swipe image`).

## What this skill does not do

- It does not write ad copy. With no copy and no clear visual direction, route to `exodus-write` first.
- It does not swipe a competitor's image ad. Route those to `swipe` (`exodus swipe image`).
- It does not generate meme ads. Route those to `exodus-meme`.

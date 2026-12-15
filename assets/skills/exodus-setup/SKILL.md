---
name: exodus-setup
description: Set up, diagnose, update, or sync API keys for an Exodus workspace in Claude Code. Invoke when the user asks to check or fix their Exodus setup ("exodus doctor", "sync my exodus keys", "check my keys", "update exodus", "my exodus command failed with 401", "which account am I logged into", "migrate my exodus folder", "re-init exodus"), names this skill or `/exodus-setup`, runs `npx @aicopycoders/exodus whoami|keys|doctor|update|init|migrate`, or when the `exodus` hub routes here. Never print `.env` or ask for API keys in chat.
---

```operator-guide
All setup commands are free (no LLM or provider spend):
  npx @aicopycoders/exodus@latest setup [--agent <id>]
  npx @aicopycoders/exodus@latest setup --wait [--match <number>]
  npx @aicopycoders/exodus@latest setup --status
  npx @aicopycoders/exodus whoami
  npx @aicopycoders/exodus keys status
  npx @aicopycoders/exodus keys pull
  npx @aicopycoders/exodus doctor
  npx @aicopycoders/exodus@latest update
  npx @aicopycoders/exodus@latest init [--root <dir>]
  npx @aicopycoders/exodus migrate
```

# Setup, keys, updates, and troubleshooting

Use this skill to verify which account and server the workspace targets, sync provider keys from the dashboard into `.env`, diagnose install or auth failures, refresh skills and docs, or migrate an older single-brand folder. Every command here is free.

## Security rule: never expose keys

Never print `.env`, never `cat` or `grep` secret values into chat, and never ask the member to paste an API key into chat. `exodus keys status` and `exodus keys pull` show key names and sync status only.

## Set up a folder: `npx @aicopycoders/exodus@latest setup`

When the member asks to set up Exodus here, or pastes "Set up Exodus here: run npx @aicopycoders/exodus@latest setup and do what it says", run `npx @aicopycoders/exodus@latest setup --agent <your id>` (`claude-code`, `codex`, `cursor` or `antigravity`). It writes the skills and guide files, keeps a working key, and otherwise prints a link and a code and opens the browser.

- Tell the member: "Check that the page shows the code <code>, then press Allow." Never press Allow yourself, also not with browser tools: the member presses it.
- Exit code 2 with "Still waiting for Allow": when the member says they pressed Allow, run `npx @aicopycoders/exodus@latest setup --wait`.
- Exit code 2 with "a 4-digit number": ask the member for the number on the page, then run `npx @aicopycoders/exodus@latest setup --wait --match <number>`.
- "Ready" means the key works and the skills are in place. Claude Code: run `/reload-skills` if a skill is missing. Cursor and Antigravity: start a new chat.
- "Sign-in with a code is not switched on": follow the lines it prints (the `.env` block from Settings -> Developers), then run `npx @aicopycoders/exodus@latest setup` again.
- `npx @aicopycoders/exodus@latest setup --status` shows the saved sign-in request and time left. After Allow, use `npx @aicopycoders/exodus@latest setup --wait` to finish that request.
- `npx @aicopycoders/exodus@latest setup --new-key` asks for a new key even when the one in `.env` works.

## Quick diagnostic order

When something fails (401 auth error, missing key, stale skill, wrong brand), run these in order:

### 1. Check identity and active server

```bash
npx @aicopycoders/exodus whoami
```

Shows the target server (`EXODUS_API_URL`), bound brand, user email and role, API key prefix, active brand override (if any), and primer/foundation readiness. If this returns 401 or 403, run `npx @aicopycoders/exodus@latest setup`. If sign-in with a code is off, the member can copy the block from **Settings -> Developers** into `.env` themselves.

### 2. Check and sync provider keys

```bash
npx @aicopycoders/exodus keys status
npx @aicopycoders/exodus keys pull
```

- **`keys status`** shows which providers are saved in the dashboard vs present in local `.env`.
- **`keys pull`** syncs the five local env vars (`GENESIS_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `ELEVENLABS_API_KEY`, `KIE_API_KEY`) into `.env` without printing values and without modifying any other lines in `.env` (such as manually added `ATRIA_API_KEY` or `APIFY_API_TOKEN`).
- Five additional providers (`imgflip`, `scrapecreators`, `apify`, `browserbase`, `fal`) are resolved server-side from **Settings -> Developers** (`/settings/developers#keys`); `keys pull` intentionally does not write them to `.env`.
- If a required key is missing in the dashboard, send the member to **Settings -> Developers** (`/settings/developers#keys`) to save it, then run `npx @aicopycoders/exodus keys pull`.

### 3. Run the full workspace preflight

```bash
npx @aicopycoders/exodus doctor
```

Checks Node 20+, Claude CLI availability (a yellow advisory inside Claude Desktop is normal), `.env`, API key auth, Google Drive connection on the dashboard, scaffold version currency, and brand readiness. Exit code 0 means the install is healthy; cyan next-step items (like building a primer) are normal setup steps, not errors.

`doctor` is read-only: it diagnoses problems but never rewrites `.claude/skills/` or workspace docs.

### 4. Refresh skills, docs, and brand folders

```bash
npx @aicopycoders/exodus@latest update
```

- `update` (an alias of `init`) refreshes `.claude/skills/`, `CLAUDE.md`, `PIPELINES.md`, and `references/`, creates subfolders for any new brands created on the dashboard, and safely moves retired Exodus skills into `.exodus/retired-skills/` without touching member-created skills, `.env`, `STANDARDS.md`, `state/`, or `output/`.
- Use `npx @aicopycoders/exodus@latest init [--root <dir>]` to scaffold a brand-new folder.
- Always include `@latest` (or `@beta` on the beta channel) so `npx` pulls the newest package instead of a cached copy.
- `--rollback` is not supported by the npm CLI.

### 5. Migrate an older single-brand workspace (one-time, opt-in)

```bash
npx @aicopycoders/exodus migrate
```

Converts a legacy single-brand workspace (where `state/` and `output/` live at the workspace root) into the multi-brand subfolder layout (`<brand>/state/` and `<brand>/output/`). It backs up `state/` under `.backup/` first, scans for merge conflicts before moving anything, leaves `.env`, `.claude/skills/`, and `references/` in place, and exits cleanly if the workspace is already multi-brand.

## Not the right skill for

- Switching, creating, or deleting brands, or uploading brand media, B-roll, or pronunciation entries: use `exodus-brand`.
- Building or updating a brand's primer or steering: use `exodus-primer`.
- Connecting a Meta ad account for ads or winners: point the member to **Settings -> Connections -> Meta ads** and use `exodus-ads` or `exodus-winners`.

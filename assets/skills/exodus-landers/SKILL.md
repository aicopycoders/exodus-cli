---
name: exodus-landers
description: Landing pages and funnels in Exodus. Use for “make me a lander”, a page swipe, templates, Multiply, uploads, saved pages, progress, checks or publishing. Not for video ads.
---

# Which page are we starting from?

If “swipe this link” could mean a film, ask “A landing page or a video ad?” Route a video ad to `exodus-video`. Otherwise read [SHARED-RULES.md](SHARED-RULES.md) first.

- **A reference page or funnel**, including a blocked link or PDF → [Swipe](../exodus-landers-swipe/SKILL.md).
- **A new page, template, pasted words or another step** → [Templates](../exodus-landers-templates/SKILL.md). Start here for “show me what I can make”.
- **Their own page** to vary, fix, animate, audit, restore or split test → [Multiply](../exodus-landers-multiply/SKILL.md).
- **Find, check, save or publish** → the matching section of [SHARED-RULES.md](SHARED-RULES.md). Stop after answering a lookup.

If no starting point is clear, offer those first three choices in one question. Carry the chosen page and version forward when switching jobs.

## When they explicitly want to work on local files

Read [MORE.md](MORE.md) for local edits, picture orders and uploads, and [PAGE-TYPES.md](PAGE-TYPES.md) for the format's writing brief. Start a revision with `exodus landers download <pageId> --version VERSION --out DIR`. Fetch approved public brand photos with `curl -fsSL "URL" -o FILE`, never a stranger's assets.

- Copy only the families the page uses: `exodus landers fonts --out <page>/assets/fonts --families "Inter,Playfair Display"`.
- For local picture orders choose a kind (`packshot`, `editorial`, `lifestyle`, `diagram`, `portrait`, `texture`) and shape (`1:1`, `4:5`, `9:16`, `16:9`, `4:3`, `3:4`, `3:2`, `2:3`) for each scene.

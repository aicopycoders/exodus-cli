---
name: exodus-landers-swipe
description: Remake a landing page or whole funnel for an Exodus brand from a URL, blocked page, PDF, HTML, ZIP or folder. Use for L1–L5 page swipes, not video ads.
---

# Swipe a page or funnel

Read [SHARED-RULES.md](../exodus-landers/SHARED-RULES.md) before acting. For an ambiguous link ask “A landing page or a video ad?” A finished page the member wants to keep unchanged goes to **Find or save**, not a paid remake.

1. **Start with the link.** Confirm the active brand and product before capture; they stick to it. Ask for the original public address if missing. Use one page unless they want the whole journey. If the page is blocked, changed or saved locally, use [Saved pages and precise changes](CAPTURE.md) instead of recapturing the URL.
2. **Match the buyer.** Use their selected buyer, offer and ad. Ask “Where should the last button go?” Get their own video page, product page, checkout or quiz link, never the reference site's destination. Suggest L3 unless they chose a level. Choose the picture model and whether to include workspace photos now.
3. **Pick closeness**, not just writing style:

| Level | What stays | What changes |
|---|---|---|
| L1 Near-clone · Word for word | Wording, layout, colors, fonts, shot and crop | Brand, offer, links and directed swaps |
| L2 Close · Same beats | Layout, fonts, body rhythm and camera | Opening hook, voice, accent colors, lighting and props |
| L3 Reinterpreted · Same conceit | Story device, section roles and shot framing | Angle, explanation, proof, brand fonts, colors and settings |
| L4 Loose · Same skeleton | Section order and path to the offer | Story, voice, cards, spacing and camera angle |
| L5 Inspired · Format only | A quiz stays a quiz, a list stays a list | New structure, pacing, words, design and scenes |

Use close copying only for material the member can reuse. A level is a direction, not a guarantee of an exact replica.

## One page

- For a quick remake, quote `exodus landers swipe-run URL --brand BRAND --product PRODUCT --level L3 --offer-url DESTINATION --angle "ANGLE" --notes "BUYER AND DIRECTION" --image-model flare --request-key KEY --json`. Use the chosen values. Omit the product option for the default. For no brand photos or a specific ad, see [CAPTURE.md](CAPTURE.md).
- Show the plan and price. Only after approval repeat unchanged with confirmation: `exodus landers swipe-run URL --brand BRAND --product PRODUCT --level L3 --offer-url DESTINATION --angle "ANGLE" --notes "BUYER AND DIRECTION" --image-model flare --request-key KEY --yes --max-spend USD --json`.
- For “show me first”, a missing input, exact wording, a quiz or a blocked page, use the [capture → inspect → quote → start path](CAPTURE.md) **instead**. Don't place a second order for the same page.

## Whole funnel: 2–4 public pages

1. Map for free: `exodus landers swipe-funnel URL --brand BRAND --product PRODUCT --max-hops 4 --copy-direction "BUYER AND STORY" --json`. Use its `sessionId` as SESSION. Check `exodus landers swipe-funnel SESSION --status --json` while mapping or inspecting.
2. Show the ordered pages and their jobs, not every link on the site. Correct skipped pages or wrong roles before paying. Quote `exodus landers swipe-funnel SESSION --quote --offer-url DESTINATION --level L3 --image-model flare --json`. To replace the map include the ordered array as in [CAPTURE.md](CAPTURE.md). If a page can't be mapped, use the saved-page path for it separately; don't silently omit it or claim a connected funnel.
3. Show the shared story, look, buyer, last destination and **one total** for all pages. After yes to the quoted map: `exodus landers swipe-funnel SESSION --yes --quote-token TOKEN --max-spend USD --json`.
4. Read status again. Save the returned `routeId` and each completed page. Only for a `retryable` failed step within the same approval use `exodus landers swipe-funnel SESSION --resume JOB:ATTEMPT --json` with that step's `jobId` and `attempt`. Never start the map over to recover one page.

## Hand back the result

Follow **Check before saying done** in the shared rules on every output. Compare against the chosen level, including on the phone. Check the member's offer and remove any stray reference names, proof, links or logos. Give the saved links. For a reusable template, a local upload or a live page or funnel, use **Find or save** or **Publish** there.

Example, fictional Moonmitt Bakery: “Swipe the whole breakfast funnel at L2.” Map the article and box picker. Keep their pacing, open with the night-shift buyer's breakfast problem and send the final button to Moonmitt's checkout. Show the two-page total, not two separate purchase questions.

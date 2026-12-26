---
name: exodus-landers-templates
description: Browse Exodus landing page templates, show an example or its inputs, build with a brief or pasted copy, reuse a custom template, add a funnel page or review pictures before drawing.
---

# Make a page

Read [SHARED-RULES.md](../exodus-landers/SHARED-RULES.md) first. Start at the member's question. A template lookup doesn't require a full creative interview.

## Show, then ask

1. `exodus landers templates --json` lists the available forms and templates. Filter using a returned form ID or term: `exodus landers templates --form FORM --json`. Show names grouped by purpose; if they want help choosing, suggest two or three and explain when each fits. For instance, warm up a skeptical buyer with a story, help them compare with a list, or close a ready buyer with a product page.
2. **Show the actual example**: use the connected dashboard origin and `/landers/templates/template/` followed by the returned template ID, preserving its slashes. Share the clickable link or show the sample from that view. Don't manufacture an example, expose a source site or claim sales results. If the origin isn't known, direct them to Landers → Templates by exact name. The CLI lists inputs, not screenshots.
3. **What does this need?** `exodus landers templates --template ID --json`. Use the matching entry in `forms[].templates[]`. Read `asks` or `ask`, `templateInputs`, `realInputs`, available choices, ranges and defaults. Check for `options`, `media`, `capture` and `hasDecline`. Give a short list of what they must supply, what the brand already covers and what can be written for them. Stop here if they only asked about inputs.
4. Confirm who it's for and what the last button does: video page (`vsl`), product page (`pdp`), checkout (`checkout`) or quiz (`quiz`), plus its URL. For a funnel ask only on the **last** page. Use [INPUTS.md](INPUTS.md) for template-specific options, writing in stages and picture review.

## Choose the look and words

- **Template look** (`template`): keep layout, fonts and spacing with brand accents. **My brand look** (`brand`, default): keep the sections, use the brand's colors and fonts. **Fresh redesign** (`fresh`): keep just the format. Get one sentence about the new design; include it in the quote, e.g. `exodus landers build --page-look fresh --redesign "Red and black, giant headings and short cards"` as the look options.
- **Write for me**: build a brief from the buyer, promise, evidence and offer. **Use my copy**: save the supplied words as a private text file instead. Gaps are filled automatically. Ask for essential missing material, e.g. “Which five reasons?” or “Do you have the questions, or should we draft them?” Don't ask for a duplicate brief.
- **Pictures**: build together by default. If they want to change scenes first, quote a page with a picture plan instead. Drawing comes later at its own price. Use [INPUTS.md](INPUTS.md).

## Quote and build one page

- `exodus landers build --brand BRAND --template ID --brief "BRIEF" --product PRODUCT --page-look brand --sends-to pdp --offer-url URL --image-model flare --request-key KEY --json`. Use the chosen settings and relevant template inputs. Omit the product for no product. For supplied words: `exodus landers build --brand BRAND --template ID --copy FILE --page-look brand --sends-to checkout --offer-url URL --image-model flare --request-key KEY --json`.
- Only after the shared approval step repeat the **same** line with its confirmation options, e.g. `exodus landers build --brand BRAND --template ID --brief "BRIEF" --product PRODUCT --page-look brand --sends-to pdp --offer-url URL --image-model flare --request-key KEY --yes --max-spend USD --json`. `exodus landers page` is the build alias, not a second step.
- For a custom page, first **Save as custom template** in the shared rules if not already saved. `exodus landers templates-list --brand BRAND --json` shows names and modes. Continue with `exodus landers templates-list --brand BRAND --cursor CURSOR --json` while there's a `nextCursor`. Show the source page at the card's `sourceVersionId` using its `sourcePageId`.
- Use its `templateId` as SAVED, **not** the page ID. Quote `exodus landers build --brand BRAND --template-id SAVED --brief "BRIEF" --sends-to pdp --offer-url URL --image-model flare --request-key KEY --json`. Supplied copy and picture review work here too; omit look and redesign. After yes send **only** `exodus landers build --brand BRAND --template-id SAVED --quote-token TOKEN --yes --max-spend USD --request-key KEY --json`.

## Add next page

Return to the same template list for each new step. For 2–6 pages, including starting from a finished page, follow [FUNNELS.md](FUNNELS.md) **instead of ordering each page separately**. Example for fictional Moonmitt Bakery: Reasons to Choose → a saved breakfast-box page → checkout. Get one combined price before building.

Once saved, complete any requested picture review. Use the shared checks on every page, share the saved links and publish only if requested.

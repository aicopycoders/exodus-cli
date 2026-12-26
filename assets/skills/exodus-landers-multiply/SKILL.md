---
name: exodus-landers-multiply
description: Vary a saved Exodus landing page, change selected pictures or sections, redesign, animate a GIF, check conversion or ad fit, undo edits, or start or stop a split test.
---

# Multiply an existing page

Read [SHARED-RULES.md](../exodus-landers/SHARED-RULES.md) first. For a change to the original, an audit, undo, a GIF or live test, jump to [EDIT.md](EDIT.md) instead of ordering a batch.

## Start with one saved version

1. Use **Find or save** in the shared rules for a library page or their own upload. Show the source by name and version. Never assume newest means best. Use a winner mark or evidence from the member, not invented performance.
2. `exodus landers multiply PAGE --read --version VERSION --json` shows the source concept, angle, available choices, sections and picture IDs. Describe the current idea and sales argument in one line. If missing, use the saved preview rather than guessing. Ask what to test and how many versions, **1–50 per approval**.

## Pick one change

Use the actual choice in place of CHANGE. Ask only the matching question. If they want a recommendation, propose one contrast that can teach them something.

| Choice | Ask | Keep fixed |
|---|---|---|
| Concept `concept` | Which supported claim, explanation or proof should lead? | Buyer and offer |
| Angle `angle` | What new reason should make that same promise matter? | Mechanism and buyer |
| Style `style` | What visual medium, mood or presenter? | Words and offer |
| Headlines `headlines` | What should the headlines open with? | Body, pictures and offer |
| Pictures `images` | What should the new scenes show? | Words |
| Audience `demographic` | Who should the examples speak to? | Facts and offer |
| Template slot `template` | Which new reasons, warning signs, top five, quiz questions or product details? Use the returned label. | Rest of the page |
| Custom `custom` | Exactly what changes, where, and what must stay? | Everything outside that direction |

For an ad mismatch use `match-ads` with the actual hook and promise. For a weak argument use `fix-weak-spot` with the objection. For headlines **and** pictures together use `headlines-images`. A different template isn't a template-slot edit.

- **Exact pictures**: for Images or Style start with all. Show the labeled list against the preview. If they exclude some, pass only the remaining `pictures[].id` values unchanged, comma-separated. Never reconstruct IDs from labels, use slot numbers here or send an empty selection: omission means **all**. If none remain, stop. Choose the model before quoting.
- **Exact sections**: for Custom use `exodus landers variation-sections PAGE --version VERSION --json`. Show the labels, map the selection to the exact section IDs from that version. Omit section options for a whole-page direction. Don't ask for irrelevant selections.

## Show one total

Pick **one** quote. Substitute the actual count, version, instructions and IDs:

- `exodus landers multiply PAGE --version VERSION --change CHANGE --direction "DIRECTION" --count 3 --request-key KEY --json`
- `exodus landers multiply PAGE --version VERSION --change images --direction "DIRECTION" --picture-ids ID1,ID2 --image-model flare --count 3 --request-key KEY --json`
- `exodus landers multiply PAGE --version VERSION --change custom --direction "DIRECTION" --sections ID1,ID2 --count 3 --request-key KEY --json`

Summarize the selected pictures or sections, fixed elements, count and maximum for the **whole** batch. After yes repeat the exact quote with confirmation, using its returned `versionId` and `quoteId`, e.g. `exodus landers multiply PAGE --version VERSION --change images --direction "DIRECTION" --picture-ids ID1,ID2 --image-model flare --count 3 --quote-id QUOTE --request-key KEY --yes --max-spend USD --json`. If the page, choices or price changed, nothing starts and a new total comes back: show it and ask again. The aliases `exodus landers variation`, `exodus landers variations` and `exodus landers iterate` reach the same operation. Don't run all three.

## Keep the versions that finish

Read `exodus landers multiply PAGE --status KEY --json`. Keep the returned pages by `ordinal`, `pageId` and `versionId`. For a partial batch report which finished and any `blockedReason`. Only when `canResume` within the same approval use `exodus landers multiply PAGE --resume KEY --json`. Never reorder the original count to fill gaps.

Check each saved version as in the shared rules. Compare only the intended differences against the original. Share the links and a one-line contrast per version. For example, fictional Moonmitt Bakery tests three new headlines about breakfast after a night shift. The box photo, price and checkout button must still match on all three. Let the member choose; don't declare a winner.

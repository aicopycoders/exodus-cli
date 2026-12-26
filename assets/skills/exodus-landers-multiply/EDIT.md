# Edit, check or test an existing page

Use the saved version and [shared rules](../exodus-landers/SHARED-RULES.md). Reopen after each save; old IDs and picture numbers may no longer match.

## Change one section or redesign the whole page

1. Read `exodus landers edit-targets PAGE --version VERSION --json`. Use the returned section ID or numbered picture slot. For the whole page, say which layout, colors, hierarchy and mobile changes to make and which words, proof and links must stay.
2. Get the price before writing a proposal. Pick **one**:
   - `exodus landers edit PAGE "CHANGE" --version VERSION --section ID --json`
   - `exodus landers edit PAGE "CHANGE" --version VERSION --slot N --image-model flare --json`
   - `exodus landers edit PAGE "REDESIGN" --version VERSION --aim page --json`
3. After yes, repeat the same command with its cap, e.g. `exodus landers edit PAGE "CHANGE" --version VERSION --section ID --yes --max-spend USD --json`. Read the returned proposal. Reopen with `exodus landers edit-review PAGE --version VERSION --proposal JOB --json`. Show the before and after and any separate picture order. Nothing is applied yet.
4. Use the returned review code for the member's choice. Dismiss with `exodus landers edit-dismiss PAGE --version VERSION --proposal JOB --review CODE --json`. Apply with `exodus landers edit-apply PAGE --version VERSION --proposal JOB --review CODE --json` or save separately with `exodus landers edit-apply PAGE --version VERSION --proposal JOB --review CODE --as-variation --json`. If pictures are quoted, get a new yes first, then include their confirmation as in `exodus landers edit-apply PAGE --version VERSION --proposal JOB --review CODE --confirm-pictures --max-spend USD --yes --json`.
5. For a known style ID instead of a written proposal, preview `exodus landers edit PAGE --version VERSION --style STYLE_ID --json`. After yes, `exodus landers edit PAGE --version VERSION --style STYLE_ID --yes --max-spend USD --json` saves a new whole-page version directly without drawing pictures.

## Pictures and GIFs

Find the numbered slot with `exodus landers pictures PAGE --version VERSION --json`. Don't substitute a Multiply image ID.

- Need ideas? `exodus landers image-ideas --niche "TOPIC" --section hero --count 3 --json` is offline. `exodus landers concepts --niche "TOPIC"` and `exodus landers ideas --niche "TOPIC"` are aliases.
- Use their existing file: `exodus landers swap-picture PAGE --version VERSION --slot N --file PATH --alt "DESCRIPTION" --request-key KEY --json`. A ready GIF doesn't need an animation order.
- Draw: quote `exodus landers pictures-make PAGE --version VERSION --image-model flare --out QUOTE --json` or just one `exodus landers picture-redraw PAGE --version VERSION --slot N --note "SCENE" --image-model flare --out QUOTE --json`. Use a new private file. After approval keep the same selection and model, replace the output option with the quote file and returned freeze hash: `exodus landers picture-redraw PAGE --version VERSION --slot N --note "SCENE" --image-model flare --quote QUOTE --freeze HASH --yes --max-spend USD --json`.
- Animate: `exodus landers animate-picture PAGE --version VERSION --slot N --motion "Steam curls gently above the bun" --json`. Show the GIF plan and `maxCostUsd`. After yes: `exodus landers animate-picture PAGE --version VERSION --slot N --motion "Steam curls gently above the bun" --quote TOKEN --request-key KEY --max-spend USD --yes --json`. Verify playback and the saved revision before handing it back.

## Check conversion and undo

- Download as in the shared rules. Run `exodus landers audit --file PATH.html --json`. For ad fit use `exodus landers audit --file PATH.html --ad-hook "HOOK" --ad-angle "ANGLE" --ad-format static --json` with the actual copy and format (`static`, `video` or `ugc`). Explain the biggest concrete friction and propose a fix, not a promised lift.
- Read an existing review with `exodus landers visual-review PAGE --version VERSION --json`. For a requested free tidy, `exodus landers tidy PAGE --version VERSION --request-key KEY --json`. Look it up with `exodus landers tidy PAGE --version VERSION --result KEY --json`. Don't assume a new version was created.
- Undo a saved edit: show the earlier version from history and the current head. Once chosen: `exodus landers restore PAGE --version EARLIER --expected-head CURRENT --json`. This makes a new version. On conflict read history again. For a **live** rollback use Publish in the shared rules instead.

## Start or stop a split test

Check both saved pages first. For the live original, `exodus landers split-show PAGE --slug SLUG --json`. Name the two versions, live address and traffic weights (two positive numbers totaling 100).

- Preview start: `exodus landers split-start PAGE --variant OTHER_PAGE --variant-version OTHER_VERSION --weights 50,50 --slug SLUG --json`. After live confirmation repeat `exodus landers split-start PAGE --variant OTHER_PAGE --variant-version OTHER_VERSION --weights 50,50 --slug SLUG --quote TOKEN --request-key KEY --yes --json` with the chosen weights.
- Preview stop: `exodus landers split-stop PAGE --slug SLUG --json`. Show which page stays live. After live confirmation: `exodus landers split-stop PAGE --slug SLUG --quote TOKEN --request-key KEY --yes --json`.
- Read split-show again. Verify `enabled` and the active variants or that the test is off. These controls do not tell you which version converted better.

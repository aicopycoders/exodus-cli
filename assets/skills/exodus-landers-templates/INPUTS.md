# Different templates need different answers

## Match the selected template

Use just the relevant option groups below on the full bundled build quote and confirmation. These are not standalone orders. Prefer the selected template's own limits.

- List or countdown: `exodus landers build --count N`. For Everyday Concerns Countdown look up `exodus landers templates --template advertorial/everyday-threats-countdown --json`. Ask how many concerns and which ones are supported. Match the headline to the count.
- Ranked picks, named answers or choices: `exodus landers build --answer "ANSWER"`. Use the offered choice value or the expected lines of actual names, top pick first. Don't fill a ranking with inventions.
- Quiz: `exodus landers build --questions N --outcomes N`. For a result page use the matching outcome count. For a calculator use `exodus landers build --calc-metric "METRIC"`. For a call use `exodus landers build --calendar-link LINK`.
- Video: `exodus landers build --video-url VIDEO`. Only for a timed reveal add seconds as in `exodus landers build --video-url VIDEO --video-reveal SECONDS`. A video file link is not the button destination.
- Offers: `exodus landers build --options OPTIONS_JSON` with the required number of objects in an array, each with the actual image `id`, `label` and `url`. For a post-purchase offer, `exodus landers build --offer-url YES_URL --decline-url NO_URL`.
- Signup: `exodus landers build --capture-action HTTPS --capture-email FIELD` with their actual form address and field name. Only if used, include `exodus landers build --capture-name FIELD --capture-consent FIELD --capture-hidden 'list=weekly'` with their real field mapping.
- No sign-up form address? Ask for it, or offer the page as a free resource and say clearly that it collects no emails.
- For Ad in Front add `--ad-id ID` from the active brand's ads or `--ad "LINK OR COPY"`. Keep the same ad on confirmation. Use `--no-brand-photos` to omit brand photos without dropping files the member supplied.

## Use the member’s own images

For a single page, add `--member-picture photo.jpg --member-picture detail.webp` in the desired order. Use up to 12 local JPEG, PNG, WebP, AVIF or GIF files, at most 10 MB each. Check the page’s image count and tell the member if any won’t fit. Keep the same files on an unfinished image review. Repeat the same files for a bundled build confirmation. For a saved template, include them on the quote only; the confirmation code keeps them. Don’t attach them to a funnel.

## Existing Image Reviews

1. Only for the existing review workflow, preserve its flag on a new quote, e.g. `exodus landers build --brand BRAND --template ID --brief "BRIEF" --sends-to checkout --offer-url LINK --review-image-plan --member-picture hero.png --writer-model sonnet-5.6 --image-model flare --request-key KEY --json`. Omit the file if none was supplied. Show one limit for writing and images. After yes confirm the same setup and key with `--yes --max-spend USD`. For a saved template use its confirmation code confirmation instead.
2. On each new saved page: `exodus landers image-plan-read PAGE --version VERSION --json`. Read `copy` in page order alongside `slots`. Show both together and explain that the copy can be edited once the images are finished. If the build returned only a request, use `exodus landers status REQUEST --json` for the page and version. For a funnel, use `exodus landers build-funnel --status KEY --json` and review just the pages with `pendingImagePlan`, using their current versions. Open the private preview with `exodus landers image-plan-open PAGE --version VERSION --out NEW.html`. For each image show its number, location, one editable sentence, whether the product appears and model. Point out any missing brand photo. Show the image price as part of the page limit already approved, never on top of it.
3. Edit one sentence at a time: `exodus landers image-plan-steer PAGE --version VERSION --plan PLAN --picture 2 --scene "Under a bakery lamp, a cinnamon bun casts a crescent shadow on flour." --json`. Use the actual image number and up to 500 characters. For alternate choices use `exodus landers image-plan-steer PAGE --version VERSION --plan PLAN --selections 0,1,0 --json` with one zero-based selection per image in order. Replace VERSION and PLAN with the returned `versionId` and `planId` after **each** change. Show the updated scenes and total.
4. Only when `canConfirm` and after yes to the latest price: `exodus landers image-plan-confirm PAGE --version VERSION --plan PLAN --max-spend USD --request-key review:PLAN --yes --json`. Substitute the actual plan ID in both places. If uncertain, read the plan again and look up its existing request. If a `retry` is offered, show the missing images and new price, get a new yes and use that retry's request key and limit, not the original order.
5. If approval was interrupted, use `exodus landers image-plan-resume PAGE --version VERSION --json` on that review version. This follows the existing order, not a new image purchase.

## When they want approval in stages

**Slice by Slice:** the button reads **Start Slice by Slice · first slice at most $X**. Show “Slice 2 of N” and the page number for a funnel. Explain “You approve each next slice, redo and the final images separately.” With **Give My Own**, review how each section looks. Only missing words need writing. Offer **Finish the Rest** after each slice. For funnels use [FUNNELS.md](FUNNELS.md) instead of the single-page steps below.

`exodus landers guided-options --json` lists eligible templates and fields. Write SETUP.json with `templateId`, `name` and `fields` using the returned names, including `concept` and `offer-url` where asked. Keep brand defaults unless selecting specific materials.

1. `exodus landers guided-quote --brand BRAND --request-key KEY --setup SETUP.json --out QUOTE --json`. After yes: `exodus landers guided-start --quote QUOTE --yes --max-spend USD --json`.
2. Reopen that start via `exodus landers guided-open PROJECT --brand BRAND --request-key KEY --json`. Read the current candidate with `exodus landers guided-follow PROJECT --brand BRAND --out VIEW --json`. Use a new private filename each time. To look up one attempt include its key: `exodus landers guided-follow PROJECT --brand BRAND --request-key KEY --json`.
3. Show the candidate. When approved use `exodus landers guided-accept --view VIEW --yes --json` and follow again. For the next section: `exodus landers guided-step-quote --view VIEW --step write --request-key KEY --out QUOTE --json`. For revisions use `exodus landers guided-step-quote --view VIEW --step rewrite --slice ID --instruction "CHANGE" --request-key KEY --out QUOTE --json`. For final assembly and optional images use `exodus landers guided-step-quote --view VIEW --step finish --image-model flare --request-key KEY --out QUOTE --json`.
4. Each step has its own quote. After yes: `exodus landers guided-step-confirm --quote QUOTE --yes --max-spend USD --json`. Follow the receipt until there's a candidate to review or a saved page to check.

## Finish the Rest

1. For a single page or a funnel use the saved `sessionId` as PROJECT: `exodus landers guided-finish PROJECT --brand BRAND --json`. Quote only. If `keepsCurrent` is true, explain that the slice on screen will be kept first. Earlier approved slices stay unchanged.
2. Show `page` for this page, and `all` only if offered for this page plus every later page. Quote the selected scope’s slice count and total including final images. In the kit add `--scope page` or `--scope all` to the paid plan. Get a fresh yes for that one scope and total.
3. Confirm with the quote’s exact `at` and `requestKey`, chosen SCOPE and exact ceiling: `exodus landers guided-finish PROJECT --brand BRAND --scope SCOPE --yes --max-spend USD --at PLACE --request-key KEY --json`. If a slice was kept or redone, the page changed or the scope changed, get a new quote and yes. Never guess PLACE or reuse an earlier approval.
4. Follow with `exodus landers guided-finish PROJECT --brand BRAND --status --json`. After a lost reply, check status and reuse the same key. Only on request: `exodus landers guided-finish PROJECT --brand BRAND --stop --json`. Report the returned state; never assume stopping undoes earlier work. Check the saved page or return to the original funnel status.

## Separate Copy Approval

**Copy Before Layout:** `exodus landers words-setup --brand BRAND --template ID --json` gives the template's questions. Write SETUP.json with the returned `source`, `templateId`, `version`, a `name` and `fields` using those exact field names.

1. `exodus landers words-start --brand BRAND --setup SETUP.json --request-key KEY --json` prepares the draft. Save the output of `exodus landers words-open PROJECT --brand BRAND --json` as VIEW. Reopen after each completed change.
2. Quote writing with `exodus landers words-write --view VIEW --request-key KEY --out QUOTE --json` or a requested change with `exodus landers words-edit --view VIEW --change CHANGE.json --request-key KEY --out QUOTE --json`.
   For a section rewrite, CHANGE.json looks like `{"action":"revise","instruction":"Lead with the buyer's question","target":{"kind":"section","id":"SECTION_ID"}}`. Use the exact section ID from the current draft.
3. On approval of the exact copy: `exodus landers words-approve --view VIEW --request-key KEY --yes --json`. Reopen the approved version. Quote placement with `exodus landers words-place --view VIEW --request-key KEY --out QUOTE --image-model flare --json`.
4. For each writing, editing or placement quote, get its own yes and use `exodus landers words-confirm --quote QUOTE --yes --max-spend USD --json` before moving on. Check the resulting saved page.

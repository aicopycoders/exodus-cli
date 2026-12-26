# Different templates need different answers

## Match the selected template

Use just the relevant option groups below on the full bundled build quote and confirmation. These are not standalone orders. Prefer the selected template's own limits.

- List or countdown: `exodus landers build --count N`. For Everyday Concerns Countdown look up `exodus landers templates --template advertorial/everyday-threats-countdown --json`. Ask how many concerns and which ones are supported. Match the headline to the count.
- Ranked picks, named answers or choices: `exodus landers build --answer "ANSWER"`. Use the offered choice value or the expected lines of actual names, top pick first. Don't fill a ranking with inventions.
- Quiz: `exodus landers build --questions N --outcomes N`. For a result page use the matching outcome count. For a calculator use `exodus landers build --calc-metric "METRIC"`. For a call use `exodus landers build --calendar-link URL`.
- Video: `exodus landers build --video-url VIDEO`. Only for a timed reveal add seconds as in `exodus landers build --video-url VIDEO --video-reveal SECONDS`. A video file link is not the button destination.
- Offers: `exodus landers build --options OPTIONS_JSON` with the required number of objects in an array, each with the actual slot `id`, `label` and `url`. For a post-purchase offer, `exodus landers build --offer-url YES_URL --decline-url NO_URL`.
- Signup: `exodus landers build --capture-action HTTPS --capture-email FIELD` with their actual form address and field name. Only if used, include `exodus landers build --capture-name FIELD --capture-consent FIELD --capture-hidden 'list=weekly'` with their real field mapping.
- If a particular ad leads here, use `exodus landers build --from-ad AD_ID` with the brand's saved ad.

## Plan pictures first

1. Add picture review to the chosen build before quoting, e.g. `exodus landers build --brand BRAND --template ID --brief "BRIEF" --sends-to checkout --offer-url URL --review-image-plan --image-model flare --request-key KEY --json`. Show the page price **without drawing**. After yes confirm that same setup as in the skill. For a saved template use its token confirmation instead.
2. On each new saved page: `exodus landers image-plan-read PAGE --version VERSION --json`. Open the private preview with `exodus landers image-plan-open PAGE --version VERSION --out NEW.html`. For each slot show its number, location, one editable sentence, whether the product appears and model. Point out any missing brand photo. Show the separate drawing total.
3. Edit one sentence at a time: `exodus landers image-plan-steer PAGE --version VERSION --plan PLAN --picture 2 --scene "Under a bakery lamp, a cinnamon bun casts a crescent shadow on flour." --json`. Use the actual picture number and up to 500 characters. For alternate choices use `exodus landers image-plan-steer PAGE --version VERSION --plan PLAN --selections 0,1,0 --json` with one zero-based selection per slot in order. Replace VERSION and PLAN with the returned `versionId` and `planId` after **each** change. Show the updated scenes and total.
4. Only when `canConfirm` and after yes to the latest price: `exodus landers image-plan-confirm PAGE --version VERSION --plan PLAN --max-spend USD --request-key review:PLAN --yes --json`. Substitute the actual plan ID in both places. If uncertain, read the plan again and look up its existing job. If a `retry` is offered, show the missing pictures and new price, get a new yes and use that retry's request key and limit, not the original order.

## When they want approval in stages

**Section by section:** `exodus landers guided-options --json` lists eligible templates and fields. Write SETUP.json with `templateId`, `name` and `fields` using the returned names, including `concept` and `offer-url` where asked. Keep brand defaults unless selecting specific materials.

1. `exodus landers guided-quote --brand BRAND --request-key KEY --setup SETUP.json --out QUOTE --json`. After yes: `exodus landers guided-start --quote QUOTE --yes --max-spend USD --json`.
2. Reopen that start via `exodus landers guided-open SESSION --brand BRAND --request-key KEY --json`. Read the current candidate with `exodus landers guided-follow SESSION --brand BRAND --out VIEW --json`. Use a new private filename each time. To look up one attempt include its key: `exodus landers guided-follow SESSION --brand BRAND --request-key KEY --json`.
3. Show the candidate. When approved use `exodus landers guided-accept --view VIEW --yes --json` and follow again. For the next section: `exodus landers guided-step-quote --view VIEW --step write --request-key KEY --out QUOTE --json`. For revisions use `exodus landers guided-step-quote --view VIEW --step rewrite --slice ID --instruction "CHANGE" --request-key KEY --out QUOTE --json`. For final assembly and optional pictures use `exodus landers guided-step-quote --view VIEW --step finish --image-model flare --request-key KEY --out QUOTE --json`.
4. Each step has its own quote. After yes: `exodus landers guided-step-confirm --quote QUOTE --yes --max-spend USD --json`. Follow the receipt until there's a candidate to review or a saved page to check.

**Words before layout:** `exodus landers words-setup --brand BRAND --template ID --json` gives the template's questions. Write SETUP.json with the returned `source`, `templateId`, `version`, a `name` and `fields` using those exact field names.

1. `exodus landers words-start --brand BRAND --setup SETUP.json --request-key KEY --json` prepares the manuscript. Save the output of `exodus landers words-open SESSION --brand BRAND --json` as VIEW. Reopen after each completed change.
2. Quote writing with `exodus landers words-write --view VIEW --request-key KEY --out QUOTE --json` or a requested change with `exodus landers words-edit --view VIEW --change CHANGE.json --request-key KEY --out QUOTE --json`.
   For a section rewrite, CHANGE.json looks like `{"action":"revise","instruction":"Lead with the buyer's question","target":{"kind":"section","id":"SECTION_ID"}}`. Use the exact section ID from the current manuscript.
3. On approval of the exact words: `exodus landers words-approve --view VIEW --request-key KEY --yes --json`. Reopen the approved version. Quote placement with `exodus landers words-place --view VIEW --request-key KEY --out QUOTE --image-model flare --json`.
4. For each writing, editing or placement quote, get its own yes and use `exodus landers words-confirm --quote QUOTE --yes --max-spend USD --json` before moving on. Check the resulting saved page.

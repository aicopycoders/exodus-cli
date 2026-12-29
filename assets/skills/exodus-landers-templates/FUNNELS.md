# One path through several pages

## Make a new funnel or add another page to a finished one

Choose **One Shot** or **Slice by Slice** for the entire path. The example below is One Shot. For Slice by Slice add `"mode":"guided"` at the top level and keep `"pictures":"auto"`. The browser button is **Start Slice by Slice · first slice at most $X**. Never switch modes if a template is unavailable; explain which page needs another choice.

1. Show page 1. For every “add next page”, offer the same library, including saved templates. Keep a short numbered path and choose one final destination. Agree on the shared buyer, look and image plan. Write a local ORDER.json with 2–6 entries in order. Example for the fictional Moonmitt Bakery; substitute the chosen IDs, offer and copy:

```json
{
  "name": "Moonmitt after midnight",
  "templateLook": "brand",
  "pictures": "auto",
  "imageModel": "flare",
  "sendsTo": "checkout",
  "offerUrl": "https://moonmitt.example/checkout",
  "pages": [
    {"source":"bundled","templateId":"advertorial/n-reasons-listicle","count":5,"brief":"Five reasons to order breakfast before the night shift."},
    {"source":"private","templateId":"SAVED_ID","ownCopy":"Choose tomorrow's breakfast box now."}
  ]
}
```

2. Use `bundled` with the catalog ID, `private` with the active brand's saved template ID, or **only for page 1** `{"source":"existing","pageId":"PAGE","versionId":"VERSION"}` to retain a saved page. Give each new page a `brief` or `ownCopy` text, not a file path. Include needed inputs such as `quizQuestions`, `quizOutcomes`, `calculatorMetric`, `videoUrl` or `answer` on that page. Set `writerModel` and `imageModel` at the top. Pass shared Product, Persona and Mechanism flags on the order if supported. Otherwise use supported JSON fields such as `productId` and `personaId` and put remaining choices in each brief. For `templateLook` of `fresh` include `redesign`. Keep `pictures` of `plan` for an existing image review only. Own image files are for single pages. Each intermediate step sends people to the next automatically.
3. `exodus landers build-funnel --brand BRAND --file ORDER.json --request-key KEY --json`. Show the ordered path. One Shot quotes the combined ceiling. With `covers: "first-slice"` the price covers **only the first slice of the first new page**. Show any `lookNote` and explain that later slices, redos, images and later pages cost extra. Never sum first-slice limits. After yes: `exodus landers build-funnel --brand BRAND --file ORDER.json --request-key KEY --yes --max-spend USD --json`. Never change the file between those steps.
4. Check `exodus landers build-funnel --brand BRAND --status KEY --json`. Keep the `routeId` and completed pages. Only when `canResume` and within the same approval use `exodus landers build-funnel --brand BRAND --resume KEY --json` to finish missing steps. If images were planned, follow [image review](INPUTS.md) for every new page even when the build says done. Check all links and the final destination before handing back the funnel.

For Slice by Slice keep the `sessionId` as PROJECT. Show the page number and open Exodus in the browser to **keep or redo individual funnel slices**. Wait for the member there. Offer [Finish the Rest](INPUTS.md#finish-the-rest) for this page or the entire remaining funnel. Follow the original funnel key until done. The final `maxCostMicros` still covers only that first slice; report total spend from `actualCostMicros` if present.

## Work on a saved route, preset or branch

- `exodus landers funnel-list --json` shows saved routes, presets and available pages. For a preset draft use `exodus landers funnel-start --brand BRAND --request-key KEY --preset ID --json`. For an existing route use `exodus landers funnel-open ROUTE --json`. Read `exodus landers funnel-progress ROUTE --brand BRAND --revision N --json` with its actual revision.
- Edit the returned draft, retaining IDs. Save via `exodus landers funnel-save ROUTE --brand BRAND --revision N --draft FILE --sends-to checkout --offer-url LINK --json`. Refresh the revision after every change, including on a lost response. Use the chosen step's exact `pins` object as one JSON argument, not a filename.
- To build one missing step, quote `exodus landers funnel-build ROUTE --brand BRAND --revision N --hop H --pins JSON --request-key KEY --json`. Only after yes repeat as `exodus landers funnel-build ROUTE --brand BRAND --revision N --hop H --pins JSON --request-key KEY --yes --max-spend USD --json`. Inspect, then accept a chosen candidate with `exodus landers funnel-accept ROUTE --hop H --revision N --version VERSION --json`.
- Instead, attach an existing workspace page with `exodus landers funnel-adopt ROUTE --brand BRAND --revision N --hop H --pins JSON --page PAGE --version VERSION --json`. Accept a quiz before adopting its result; changing the quiz clears the result. Inspect the controls with `exodus landers funnel-replay ROUTE --brand BRAND --revision N --hop H --version VERSION --json`.
- `exodus landers funnel-run ROUTE --help` explains automatic steps. It has no combined preview. Use the individually quoted path for route changes or build-funnel for one total. Its `--max-spend` includes earlier and unfinished page builds on that route, even on repeat. Set `--style STYLE_ID` only for a matching template and `--ad-id ID` or `--ad "LINK OR COPY"` only on a new funnel.

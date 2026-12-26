# One path through several pages

## Make a new funnel or add another page to a finished one

1. Show page 1. For every “add next page”, offer the same library, including saved templates. Keep a short numbered path and choose one final destination. Agree on the shared buyer, look and picture plan. Write a local ORDER.json with 2–6 entries in order. Example for the fictional Moonmitt Bakery; substitute the chosen IDs, offer and copy:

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

2. Use `bundled` with the catalog ID, `private` with the active brand's saved template ID, or **only for page 1** `{"source":"existing","pageId":"PAGE","versionId":"VERSION"}` to retain a saved page without rebuilding it. Give each new page a `brief` or `ownCopy` text, not a file path. Include needed inputs such as `quizQuestions`, `quizOutcomes`, `calculatorMetric`, `videoUrl` or `answer` on that page. When selected, set `productId` and `personaId` at the top. For `templateLook` of `fresh` include `redesign`. Use `pictures` of `plan` to price drawing later, page by page. Each intermediate step sends people to the next automatically.
3. `exodus landers build-funnel --brand BRAND --file ORDER.json --request-key KEY --json`. Show the ordered path and combined ceiling, not separate orders. After yes: `exodus landers build-funnel --brand BRAND --file ORDER.json --request-key KEY --yes --max-spend USD --json`. Never change the file between those steps.
4. Check `exodus landers build-funnel --brand BRAND --status KEY --json`. Keep the `routeId` and completed pages. Only when `canResume` and within the same approval use `exodus landers build-funnel --brand BRAND --resume KEY --json` to finish missing steps. If pictures were planned, follow [picture review](INPUTS.md) for every new page even when the build says done. Check all links and the final destination before handing back the funnel.

## Work on a saved route, preset or branch

- `exodus landers funnel-list --json` shows saved routes, presets and available pages. For a preset draft use `exodus landers funnel-start --brand BRAND --request-key KEY --preset ID --json`. For an existing route use `exodus landers funnel-open ROUTE --json`. Read `exodus landers funnel-progress ROUTE --brand BRAND --revision N --json` with its actual revision.
- Edit the returned draft, retaining IDs. Save via `exodus landers funnel-save ROUTE --brand BRAND --revision N --draft FILE --sends-to checkout --offer-url URL --json`. Refresh the revision after every change, including on a lost response. Use the chosen step's exact `pins` object as one JSON argument, not a filename.
- To build one missing step, quote `exodus landers funnel-build ROUTE --brand BRAND --revision N --hop H --pins JSON --request-key KEY --json`. Only after yes repeat as `exodus landers funnel-build ROUTE --brand BRAND --revision N --hop H --pins JSON --request-key KEY --yes --max-spend USD --json`. Inspect, then accept a chosen candidate with `exodus landers funnel-accept ROUTE --hop H --revision N --version VERSION --json`.
- Instead, attach an existing workspace page with `exodus landers funnel-adopt ROUTE --brand BRAND --revision N --hop H --pins JSON --page PAGE --version VERSION --json`. Accept a quiz before adopting its result; changing the quiz clears the result. Inspect the controls with `exodus landers funnel-replay ROUTE --brand BRAND --revision N --hop H --version VERSION --json`.
- The older `exodus landers funnel-run ROUTE` builds and accepts steps automatically and has no combined preview. Use the individually quoted path for route changes or build-funnel for one total, never a guessed limit.

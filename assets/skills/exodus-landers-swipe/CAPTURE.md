# Saved pages and precise changes

## Capture once, inspect before pricing

- Public link: `exodus landers swipe-capture LINK --brand BRAND --product PRODUCT --request-key CAPTURE_KEY --json`. Omit the product for the dashboard default. To exclude all workspace images, including the default product photo: `exodus landers swipe LINK --brand BRAND --no-brand-photos --request-key CAPTURE_KEY --json`. This is the capture alias, not a paid remake.
- Wrong, missing or blocked page: ask for a saved HTML file (up to 8 MB), ZIP, folder or selectable-text PDF (up to 25 MB and 60 pages). Keep the original link even if it won't open. `exodus landers swipe-capture LINK --source PATH --brand BRAND --product PRODUCT --request-key CAPTURE_KEY --json`. Exodus reads PDFs on the server. Don't run the saved page's scripts. A screenshot or scanned PDF needs a text-bearing export.
- For multiple HTML files specify the exact path inside the ZIP or folder: `exodus landers swipe LINK --source PATH --entry exact/page.html --brand BRAND --request-key CAPTURE_KEY --json`. These inputs also work on the quick path: `exodus landers swipe-run LINK --source PATH --entry exact/page.html --brand BRAND --offer-url DESTINATION --level L3 --notes "BUYER" --image-model flare --request-key KEY --json`.
- Keep the completed capture's `sessionId`, `jobId`, `pageId`, `versionId` as PROJECT, CAPTURE, PAGE, VERSION. These describe the **reference**, not the result. Read `exodus landers swipe-choices CAPTURE --json`. To compare visually, `exodus landers swipe-pull CAPTURE --out REF --brand BRAND`. Inspect the available desktop and mobile tiles top to bottom, not just the hero. If the saved page differs from what they meant, stop before pricing.

## Direct the remake

1. `exodus landers swipe-remake open --brand BRAND --session PROJECT --capture CAPTURE --page PAGE --version VERSION --offer DESTINATION --mode both --json`. Read `parts`, available modes and recommended inputs. Use `inspectionHash` as HASH. Keep the same offer and mode on quote. For copy only use `copy` if offered.
2. `exodus landers swipe-remake quote --brand BRAND --session PROJECT --capture CAPTURE --page PAGE --version VERSION --offer DESTINATION --mode both --inspection HASH --request-key KEY --swipe-level L3 --notes "BUYER AND DIRECTIONS" --image-model flare --json`. KEY is new for this remake, not CAPTURE_KEY. Use just the relevant inputs below on this quote.
3. Show what will change, including exact copy, signup destination or offer and maximum. Verify the quote is current. Only after the member's yes: `exodus landers swipe-remake start --brand BRAND --session PROJECT --capture CAPTURE --page PAGE --version VERSION --request-key KEY --quote-token CODE --max-spend USD --wait --json`. Keep the quote's exact key. If interrupted check requests first. Follow the returned remake request, not the capture.
4. Where reference tiles exist use `exodus landers preview-check PATH --ref REF --json` for the local comparison. Apply the shared checks and delivery rules.

## Optional inputs

Add only relevant arguments to the full quote above. Examples of the option groups, not separate orders:

- Exact authorized headline on a part offering `literal`: `exodus landers swipe-remake quote --choices '[{"target":"PART_ID","action":"literal","words":"Breakfast after midnight","consent":true}]'`. Use the actual target and member's exact copy.
- Page-specific content: `exodus landers swipe-remake quote --questions N --outcomes N`, `exodus landers swipe-remake quote --items N` or `exodus landers swipe-remake quote --video-url VIDEO`. For a real signup form: `exodus landers swipe-remake quote --capture-action HTTPS --capture-email FIELD`. A form address is not the buy link.
- **Ad in Front:** add `--ad-id ID` or `--ad "LINK OR COPY"` to the quote, not the capture. For a whole funnel add it on the map or quote. For a single page without brand photos add `--no-brand-photos` to the capture or swipe-run.
- Add `--sends-to checkout` for a checkout destination. `--swipe-level L1` through `L5` set overall closeness. Only for a `write` choice in swipe-remake quote, optionally override its writing level with `--level rhythm` or `--level new-angle`.
- Replace a funnel map with 2–4 entries: `exodus landers swipe-funnel PROJECT --quote --pages '[{"url":"https://bakery.example/story","role":"presell"},{"url":"https://bakery.example/box","role":"offer"}]' --offer-url DESTINATION --level L2 --image-model flare --json`. Roles: `presell`, `quiz`, `vsl`, `opt-in`, `offer`. Substitute the actual public addresses, not this fictional bakery.
- For a blocked funnel step, keep the original public link and add `"source":"page.pdf"` or `"source":"page.html"` to that entry. For a folder or ZIP add `"entry":"exact/page.html"` if needed. Only use files the member chose. Run `--inspect` first; omit `--pages` on the same project to reuse those pages.

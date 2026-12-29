# Working on the member's local page

Follow [SHARED-RULES.md](SHARED-RULES.md) for setup, orders, checks, uploads and publishing. For an Exodus build, use the appropriate skill instead. Never port a reference site's code, forms, tracking or scripts.

## Edit a download or prepare an original upload

Keep the untouched download. Match existing assets to images via `exodus landers pictures PAGE --version VERSION --json`. For a local page keep one index.html, one style block, relative paths under assets/, and one stable data-slice-id on each section, header or footer. Preserve real button links with data-cta="true". Use CSS or text for icons, native details for FAQs and no scripts or inline SVG. For a quiz follow [PAGE-TYPES.md](PAGE-TYPES.md).

- For bundled type, run `exodus landers fonts --out DIR/assets/fonts --families "Inter"` and link assets/fonts/fonts.css.
- For an existing GIF or video, use `exodus landers media --gif LINK --file PAGE.html --slot N --out UPDATED.html` or `exodus landers media --video LINK --file PAGE.html --slot N --out UPDATED.html`. Inspect the output before replacing the page.
- For an upsell or downsell, mark the Yes anchor with data-route-target="endpoint" and its actual checkout address. Mark No thanks with data-route-target="next" and the decline or next address. A general button marker alone won't distinguish them.

**Local kit? Stop here.** Follow the kit’s `IMAGES.md` and return to `LOCAL.md`. No image orders.

## Paid Image Orders Only

Only on a separate request for paid images, write a JSON array of up to 24 scenes. Give each a distinct id, final prompt, kind (`packshot`, `editorial`, `lifestyle`, `diagram`, `portrait`, `texture`) and aspect (`1:1`, `4:5`, `9:16`, `16:9`, `4:3`, `3:4`, `3:2`, `2:3`). Example for the fictional Moonmitt Bakery:

```json
[{"id":"top","kind":"editorial","aspect":"4:3","outFile":"assets/top.png","prompt":"A cinnamon bun eclipses a kitchen lamp; a crescent of light falls on a flour-dusted table. No lettering."}]
```

1. `exodus landers picture-quote --spec IMAGES.json --out DIR --brand BRAND --image-model flare --json`. Show count, scenes and ceiling. Brand photo IDs aren't image files.
2. Only after approval: `exodus landers picture-quote --spec IMAGES.json --out DIR --brand BRAND --image-model flare --yes --max-spend USD --request-key KEY --json`. Keep the exact model, prompts, shapes and directory. If interrupted, check the local picture-quote-progress.json and saved runs before recovering that same order.
3. Replacing a failed image is a new purchase. Quote again with the same key without `--yes`. Show the earlier allowance (`failedCapMicros`) and combined ceiling. Only after fresh approval use the exact new `--max-spend` and `--replacement-token CODE` from that quote.
3. Inspect every new and reused image full size. Check product, lettering, hands, faces, reflections and crop. Match extensions and declared dimensions to actual pixels; keep WebP at most 1536 px on its long side. Check the finished page, then upload the original, not a sanitized preview.

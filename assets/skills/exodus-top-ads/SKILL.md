---
name: exodus-top-ads
description: Save a Top ad, show or remove bookmarks, or read Exodus's Top ads, Top brands and Ad templates — the weekly chart of the best-performing ads from top brands, the brands behind them, and Luke's proven ad templates with real example ads and their scripts — through the `npx @aicopycoders/exodus top-ads`, `top-brands` and `ad-templates` commands. Use it whenever an Exodus member wants ideas or proof from what's working for other brands right now, "exodus, show me top ads", "exodus, what's working in top ads this week", "exodus, find me a top ad about joint pain", "exodus, show me top image ads", "exodus, which brands are running the most ads", "exodus, find a template for a before-and-after ad", "exodus, show me template 3's scripts", or wants a Top ad swiped for their brand (its words or its picture, which the `swipe` skill runs) or into a video. Only invoke when the user has explicitly invoked Exodus: they said "exodus" in the request, named this skill or /exodus-top-ads, ran an `npx @aicopycoders/exodus top-ads`, `top-brands` or `ad-templates` command, or the `exodus` hub skill routed here. Never claim generic "top ads" or "ad library" asks without Exodus context; in shared folders those belong to the user's other tools. The member's OWN live Meta ads are `exodus-ads`; their tracked competitors' ads are in Find → Competitors, not this.
---

```operator-guide
For Find, use `ads feed --options --json` to see Trending and the filter IDs. Use `--all` to clear the starting niche. Explicit filters replace it. Repeat `--filter ID` to combine picks. Use `--list top500|new|trending` and `--sort top|newest|longest`.
Use `ads brands --json` with `--show all|following|hidden`, `--q "name"` or `--sort liveAds|pages|name`. Find reads up to 1,000 brands before filtering.
Both reads need a personal key and a brand you own or administer, with access to Top ads. Keep the same brand and flags and pass `nextOffset` as `--offset N` until absent. Ad IDs from the feed work with `top-ads show`. Board search has its own IDs.
Save and unsave change only your bookmarks for the active brand.
Use `top-brands pages [brand-id]` first for current follows. Include a brand ID to see followed ad IDs. Use the brand ID or the full brand:page ID for `top-brands hide|show|unfollow <id>`.
A hide applies to you on every brand. Hiding a brand removes its follow on this brand and leaves its pages in Competitors. Use Find to hide a brand you also follow on another brand, or to show one if that would restore a follow.
Unfollowing a page releases it across brands in this workspace. Use Find if a competitor would be removed. `top-brands follow <id>` explains the possible research cost and stops without making a request.
Use `top-brands suggestions` for ranked brands and `top-brands dismiss <brand-id>` to skip one. Add `--restore` to undo a dismissal. Continue either list with `--cursor <nextCursor>`.
Use `top-ads ready <ad-id>` for media status, swipe access and brand setup. Open the same brand on the dashboard for the swipe check.
Use `brand niche --json` to read this week’s choices. To select one for this brand, run `brand niche "<name>" --updated-at <updatedAt>`.

For saved boards in Recommended, use a personal key as owner or admin of the active brand. These commands are free.

  npx @aicopycoders/exodus swipe boards list --json
  npx @aicopycoders/exodus swipe boards search --name "<board words>" --json
  npx @aicopycoders/exodus swipe boards search "<ad words>" [--offset N] --json
  npx @aicopycoders/exodus swipe boards show <id> [--offset N] --json
  npx @aicopycoders/exodus swipe boards new --name "<name>" --json
  npx @aicopycoders/exodus swipe boards rename <id> --from "<name reviewed>" --name "<new name>" --json
  npx @aicopycoders/exodus swipe boards add|remove <id> --ad <ad-id> --json
  npx @aicopycoders/exodus swipe boards delete <id> [--yes --from "<reviewed name>" --count N] --json

Use ad IDs from board search or show. Follow nextOffset for more ads. When totalIsFloor is true, the dashboard limited the search.
A 500+ saved count (itemCountIsFloor) is a lower bound. Delete counts all saves, including hidden ads.
If nameHidden is true, review the full name on the dashboard and rename or delete there.
Use the exact board name the member saw for --from. On conflict, show the current board and ask again.
Preview delete without --yes and show the name and saved count. After approval, repeat with --yes, using that preview's
board.name for --from and board.itemCount for --count. On conflict, preview again and ask for approval. Ads stay in the feed.
Open the board's dashboard path to view it. Public sharing is currently off. Saving an ad never starts a swipe.

  npx @aicopycoders/exodus top-ads list [--list top500|new|trending] [--sort top|newest|longest]
                                        [--brand "<name>"] [--filter "<value>"]... [--limit n] [--json]
  npx @aicopycoders/exodus top-ads list --images [--list top500|new|trending] [--sort top|newest|longest]
                                        [--brand "<name>"] [--limit n] [--json]   → image ads instead of videos
  npx @aicopycoders/exodus top-ads search "<words>" [--list top500|new|trending] [--limit n] [--json]
  npx @aicopycoders/exodus top-ads show <id> [--json]
  npx @aicopycoders/exodus top-ads filters [--json]
  npx @aicopycoders/exodus top-ads save <id> [--json]
  npx @aicopycoders/exodus top-ads saved [--json]
  npx @aicopycoders/exodus top-ads unsave <id> [--json]
  npx @aicopycoders/exodus top-brands list [--limit n] [--json]
  npx @aicopycoders/exodus ad-templates list [--json]
  npx @aicopycoders/exodus ad-templates examples <id> [--shared] [--json]
  npx @aicopycoders/exodus ad-templates show <number, name or id> [--json]
  npx @aicopycoders/exodus ad-templates search "<words>" [--json]

Swipe a Top ad with the swipe skill. Words, alone or as a whole ad: it shows the price and waits for an explicit yes. The picture alone: it says about what it costs and goes.
  npx @aicopycoders/exodus swipe text  --top-ad <id> --levels "L1=1"   → the words; see the swipe skill
  npx @aicopycoders/exodus swipe image --top-ad <id> --levels "L1=1"   → the picture, remade for the brand
  npx @aicopycoders/exodus swipe whole --top-ad <id> --levels "L1=1"   → both, as one whole ad

Swipe a Top ad into a video (Claude Code only):
  npx @aicopycoders/exodus top-ads show <id>                  → prints its direct Video link and Meta Ad Library link
  Load exodus-video and start with the Meta Ad Library link. No link? Open the ad in Find → Top ads and press Make this ad yours.

Facts baked into the CLI:
  • `top-ads list` shows videos. `--images` shows image ads from the same brands; each list prints its own date.
  • Everyone reads the same weekly chart. Bookmarks belong to one member and the active brand.
  • Same lists, sorts, filters and search as the Top ads page on the dashboard (`list` and `search` print the clickable `Open Top ads on the web:` link).
  • --limit: 1–500, default 40. Ids to type back are in the list's "id" column.
  • Top brands' live-ad counts are estimates and print approximately ("~7.4K").
  • On a 403, follow the server's message. Bookmarks also require access to the selected brand.
```

# Top ads, Top brands and Ad templates

## What these are, and why a member reaches for them

**Top ads** is a weekly chart of the ads top brands are spending behind hardest right now: the Top 500, what's new this week, and what's trending. It's the same chart as Find → Top ads on the dashboard. The point of it is proof: an ad that a big brand keeps paying to run is working, so its hook, its shape and its angle are worth learning from before writing something new.

**Top brands** is the brands behind that chart, ranked by how many ads they have live, with each brand's pages: its main page, and any persona pages (pages under a person's name, like a founder or a doctor, that the brand runs ads from).

**Ad templates** are Luke's proven ad shapes. Each one says what stays fixed in it (its structure, how it's dressed up, its style; the CLI prints these under "Locked in"), its beats (the steps of the ad, in order), and real example ads that follow it, each with its script written as fill-in-the-blanks. A template is how you turn "that ad works" into "here's how to make one like it for this product".

For “save this ad” after a Top ad, use `exodus top-ads save <id>` for the active brand. The id is the one in the table's `id` column, or `id` in the JSON. The `#` column is only the ad's place in the list, never its id. `exodus top-ads saved` lists visible bookmarks and `exodus top-ads unsave <id>` removes one. Both take a video or an image ad. `saved` lists the videos, then the image ads. In its JSON, `count` and `ads` are the videos alone, and `images.count` and `images.ads` are the image ads: add the two counts for how many are saved in all. Saving twice keeps one bookmark. A bookmark is separate from making a swipe.

Use the dashboard to follow a brand or page or make your own copy of a template.

## When to use which command

- **Broad Top ads ask with no list named** (*"I want to pull something from Top Ads"*, *"show me Top Ads"*, *"what's working right now?"*): ask one short question in normal chat first (no multiple-choice popup) before running `top-ads list` or `top-ads search`:
  - **Trending (Recommended)** (`--list trending`) — most saved active videos from the last 30 days
  - **New this week** (`--list new`) — newest breakout ads
  - **Top 500** (`--list top500`) — top evergreen ads by impressions
  Skip the question whenever the member already named a list, and keep all three lists available for both `top-ads list` and `top-ads search`.
- **Share the dashboard link & keep shortlists scannable:** `top-ads list` and `top-ads search` print `Open Top ads on the web: <dashboard>/find?scope=top` (pre-filling `?q=...` on searches). Share that clickable link alongside your results, and present shortlisted ads as crisp one-line bullets (`Brand — format (length), short hook — [Watch](<Video link>)`) instead of long paragraphs.
- "What's trending?" → `top-ads list --list trending`
- "What's new this week?" → `top-ads list --list new`
- "Show me the Top 500" → `top-ads list --list top500`
- "Show me ads about X" / "find a top ad that…" → `top-ads search "X" [--list trending|new|top500]`. When the member did not name a list, ask which list first (recommending **Trending**), or honor the list they named. When search by meaning answers, it goes by meaning, not just matching words: "dog owners tired of vet bills" finds ads about that even when they never say "vet bills", and the table's "match" column says **close** or **less close**. When it doesn't answer (busy, or the member's searches for the minute are used up), the CLI says so and shows the ads with the words in them instead. Results come closest first either way.
- "Show me image ads" / "statics" / "a picture I can swipe" → `top-ads list --images`, with the same three lists, sorts and `--brand`. Ask which list first, as above. Image ads have no tags or search yet: say so, and offer `--list`, `--sort` or `--brand`. `top-ads show <id>` prints an image ad's words and its `Picture:` link; open the picture before you describe it.
- "Only Pixar-style ads" / "only UGC" → `top-ads filters` to see the exact values, then `top-ads list --filter "<value>"`. Values in the same row match either one; values in different rows must all match. If two rows share a value name (UGC can be a style and a format), the CLI says so; re-run with `--filter "Style: UGC"`.
- "What is this brand running?" → `top-ads list --brand "<name>"`
- "Show me that ad" → `top-ads show <id>`: its headline, text, button, landing page, what happens in it, its concept, angle, hook and beats, its transcript, its tags, its video file link, and its Meta Ad Library link.
- "Who's running the most ads?" → `top-brands list`
- Run `ad-templates examples <id>` with the exact ID from the list to read the scripts. Use a personal key as the active brand owner or an admin. Add `--shared` for ad details and variations without scripts.
- "Is there a template for this?" → `ad-templates search "<words>"`, then `ad-templates show <#>`
- "Show me all the templates" → `ad-templates list`

When you're going to analyze rather than skim (comparing hooks across 20 ads, grouping angles), add `--json`.

## Swiping a Top ad's words or picture

"Swipe this one for my brand", its copy or its image: hand over to the `swipe` skill with the ad's id. For the words (`npx @aicopycoders/exodus swipe text --top-ad <id>`) or both (`swipe whole --top-ad <id> --levels "L1=1"`) it collects choices, shows the price and waits for an explicit yes. For the picture alone (`swipe image --top-ad <id> --levels "L1=1"`, remade for the brand) it asks how close if they didn't say, says about what it costs and goes. It is the same swipe as the dashboard's Swipe button on a Top ad, on the member's own keys. The id from the list's "id" column, the Meta ad id, or the Meta Ad Library link all work. An image ad from `top-ads list --images` is swiped by its id like any other. A template's example ad goes by its link the same way.

## Swiping a Top ad into a video

Show the ad with `top-ads show <id>` (sharing its direct `Video:` link so the member can watch it even if Meta dropped the Ad Library page), then load `exodus-video`. It starts the swipe with the ad's Meta Ad Library link (Claude Code only):

```bash
npx @aicopycoders/exodus top-ads show 120210000000000
# … Video: https://...
# … Meta Ad Library: https://www.facebook.com/ads/library/?id=120210000000000
```

When Meta dropped the ad, Exodus uses the video that Top ads saved, from the same link. When the ad has no Meta link, open it in Find → Top ads on the dashboard and press **Make this ad yours**: it makes a prompt for Claude Code. Hand over to `exodus-video` for the product, the price, the steps and the film. A template's example ads print their Meta links in `ad-templates show` (keep a link in quotes because `?` trips some shells).

## Reading a template's scripts

In a script, words in `[CAPITALS]` are blanks: `[PRODUCT]`, `[PROBLEM]`, `[PET NAME]`. Under each script, "Blanks" says what each one fills with. `[speaker_0]` and `[speaker_1]` mark who's talking, and lowercase notes in brackets like `[laughs]` are sounds. When you help the member adapt one, fill the blanks with their product's real details; keep the template's structure and beats, since that's what made the example ads work.

## When Top ads isn't turned on for the member

Top ads is switched on account by account, and one switch covers all three: Top ads, Top brands and Ad templates. If it isn't on for this member, every command answers with a 403 and the line:

> Top ads isn't available on your account. Ask an admin if you need it.

Tell the member that plainly, in your own words: Top ads, Top brands and Ad templates aren't turned on for their account yet, and an admin at Copycoders can turn them on. Then stop. There's no flag or other command that gets around it, so don't retry, don't look for the ads somewhere else, and don't guess what the chart says.

## Honesty rules

- **Say which week.** The chart is weekly; `list`, `search` and `show` each print which week it is. "On this week's chart" beats "currently".
- **Quote, don't paraphrase.** A hook or headline that's working is worth its exact words; `show` prints them verbatim.
- **A live-ad count is an estimate.** "~7.4K live ads" is about 7,400; don't present it as exact.
- **Other brands' ads are for learning from, not copying.** When helping write from one, take the shape, the angle and the hook's job, and put the member's own product and claims in it.

## Failure handling

- **"this server does not support top-ads list yet"**: the backend is older than these commands. Run `npx @aicopycoders/exodus@latest update`, then try again.
- **"this server does not support top-ads list --images yet"**: the same, for image ads. Videos still work.
- **403 with "Top ads isn't available on your account"**: not turned on for this member (above).
- **401**: the CLI prints which backend rejected the key and how to fix it. Follow it, then `npx @aicopycoders/exodus doctor`.
- **400 on `--filter`**: the value's name didn't match one row exactly. The message says what to type; `top-ads filters` lists every value.
- **"No ad … is in this week's Top ads"**: the chart moved on since that id was listed. Run `top-ads list` again for this week's ids.
- **"There is no Top ads chart yet"**: the weekly chart hasn't been written. Nothing to do but try later.
- **"Search by meaning didn't answer just now"**: the results are the ads containing the words. Usable as they are, or try again in a minute.

## Not the right skill for

- **The member's own synced Meta ads and their numbers**: `exodus-ads`.
- **Importing the member's own winning ads**: `exodus-winners`.
- **Swiping its words or picture for the brand**: `swipe` (`exodus swipe text` or `exodus swipe image` with `--top-ad <id>`).
- **Making the video**: `exodus-video` (`exodus video mega-swipe start --ad-link "<link>" --product <productId>`, in Claude Code only).
- **Static image templates** (`exodus template`) and **video formats** (`--format <slug>` during video prep): different things that happen to share the word "template".
- **Following a brand or page, or copying a template**: done on the dashboard page.

---
name: exodus-video
description: Make a video ad with Exodus from the terminal, a UGC talking-head video included. A competitor's ad swiped into a video for the member's brand comes here, with or without the word "exodus": their ad given as a video file or a video link with a video wanted or an ad in Exodus, or a video or a size asked for with an ad to swipe ("swipe this ad for my brand as a UGC video like theirs: their-ad.mp4, make it at 720p", "swipe this song ad as a Suno Pixar song"). It runs `exodus video swipe`, as Swipe a video does on the dashboard; with no ad named ("find some ads to swipe for this product") it offers ads from the brand's swipe library (`exodus video swipe find`). Also here: a video run checked or waited on ("exodus, is my video run done", `exodus video status`), its pieces pulled ("pull the pieces", `exodus video pull`), a cut made or uploaded ("make the cut", "upload my cut"), and the script-first run of a saved video workflow (`exodus workflow run`, "exodus, make a video ad from this script"). Admins get every video command; beta testers with Video switched on get the swipe and their own runs' commands. Not this skill: a UGC script with no video ("write me a UGC script") is `ugc-ads`; the UGC video kit's sheet ("run the preproduction sheet") is `ugc-preproduction`; a timeline ad asked for without "exodus" is `timeline-ad-factory` ("exodus, make a skeleton timeline video" stays here); a link for copy is `swipe`; generic editing ("edit this mp4") without Exodus context is not Exodus.
---

# Video: make the pieces, cut the ad, hand it back

Exodus makes the PIECES of a video ad, not the finished ad. From a script, a run
writes a storyboard, draws one picture per scene, records the voice, renders one
video clip per scene, and generates a music bed. Then it parks and waits for a
cut (the app makes it for some runs, below).

On a run you cut (an admin's run started with `exodus video start` or
`workflow run`), there is no server-side stitch and no server-side mix.
Nothing joins the clips, nothing sets levels, nothing burns in captions
(`scout/src/workflow/video/music-bed.ts` states the ruling: "the cut, and the
mix, happen outside from the pieces the CLI pulls"). You pull the pieces, cut
them wherever you like, and upload the result. Approving the upload is what
makes it the ad. The app cuts the others itself: a swiped video, a video from
the dashboard's Video page and a beta tester's run ("End: watch and
approve").

Your job in this skill is to drive that loop, hand over the pieces with the
facts about them, and make whatever cut the user asked for. **How to edit is the
user's call, not this skill's** — see "Cutting the ad".

This file ships on the member's machine. It holds commands, the manifest's
shape, and recipes for the cut. It does not hold prompt text, house primers,
judge wording, or model instructions.

## The new video engine (admins): `exodus video job`

The new engine makes a video in three presses: Prep it, the pre-production
sheet, Shoot it. For now only admins reach it; any other key gets "this server
does not support exodus video job yet". No screen yet: the CLI is the way in.

- Every paid press is two commands. The first prints "at most $X" and a quote
  id; nothing is paid. The same command with `--quote <id>` presses it. A price
  that changed since is refused: ask for the quote again. Show the member the
  price and wait for their yes before the second command.
- Prep it is not ready on the server yet: it answers that its price needs the
  format file or their ad. Say so; do not retry.
- `get` shows the sheet. Each row says where its value came from: "your call",
  "matched to their ad", "set by the format", "the default" or "picked by the
  prep". Its `Next:` lines are the commands the job takes now.
- An edit of the edit settings (captions, music, speed, pauses, ending) marks
  nothing. Any other edit puts the plan out of date: `redo <jobId> --plan`
  first (a press with its own price), then Shoot it.
- A cancel deletes the job's work for good, and a done job's film with it.
  The first command says what goes and prints a confirm id; confirm only after
  the member says yes. Only the money rows stay.
- `redo --check-again` is free: a paid call whose result was lost is looked up
  again.
- A format may set some choices (style, actor, authority, closeness, place)
  and lock some edit settings. The prep's quote lists them under "The format
  sets:", each "(locked)" or "(you can change it)". A format start's own
  choices go in `--choices-file`. A locked one cannot change: the server
  answers `LOCKED_CHOICE` with one sentence. Do not retry with another value;
  take the choice out, or start from another format.
- A UGC format start's choices file may also give `"language": "Spanish"`
  (absent: English) and `"audience": {"kind": "persona", "words": "..."}`
  (or `"segment"`). The script is written in that language, for that person.
- A song (`--format suno-song`) is written from the member's own lines:
  `--lines-file <lines.json>`, as `{"lines":[{"speaker":"SINGER","text":"..."}]}`
  (1 to 60 lines, 300 characters each). Without them the server refuses the
  song. Only a song takes lines; a swipe takes none.
- `--ad-link <url>` takes their ad's whole link (with https://). Its breakdown
  in this brand is used (a done one without a word); one still being read is
  waited for, free. With none, nothing is paid: the command says so.
  `--make-breakdown` breaks it down first (a few minutes, on the member's own
  OpenRouter and ElevenLabs keys), then quotes: ask first. Stopped, it picks up at no cost.

```operator-guide
exodus video job prep --name "<name>" --product <productId> (--format <slug> [--choices-file <choices.json>] [--lines-file <lines.json>] | --ad-link <url> [--make-breakdown] | --ad-library <id> | --upload <ref>) [--swipe-file <choices.json>] [--one-shot] [--notes "..."] [--quote <id>]
                                                          Prep it (Swipe it from their ad): a quote with what the format sets, then --quote <id>
exodus video job get [<jobId>]                            the brand's jobs, or one job: sheet rows with their source, presses, steps, notes, film
exodus video job edit <jobId> --version <n> [--captions on|off] [--music on|off] [--speed <x>] [--pauses keep|trim|light|medium|hard] [--ending end-card|none] [--notes "..." | --clear-notes] [--face <castId>=<faceId>] [--voice <castId>=<voiceId>] [--script-file <script.json>]
                                                          a new version of the sheet (free)
exodus video job shoot <jobId> --version <n> [--first-take] [--quote <id>] [--request <id>]
                                                          Shoot it: a quote, then --quote <id>; --first-take films the first shot alone
exodus video job cancel <jobId> [--confirm <id>]          what is deleted for good, then --confirm <id>
exodus video job redo <jobId> (--shots <id,id> | --step <prep step> | --plan | --cut-without | --check-again) [--quote <id>]
                                                          shots again, a step again, Update the plan, the cut without a missing shot; --check-again is free
exodus video job recut <jobId> [--quote <id>]             the kept takes cut again with the newest edit settings: a quote, then --quote <id>
```

### The old commands

The old video engine left, and its commands with it. For one CLI release each
old command prints one line that names the `exodus video job` command doing its
work now, and stops. Do not run them: use the job commands above. The old
commands: `template`, `shows`, `start`, `swipe`, `broll`, `voices`, `status`, `checks`, `review`, `song`, `storyboard`, `wait`, `picks`, `map`, `move`, `pick`, `director`, `quote`, `approve`, `flag`, `retry-frame`, `retry-clip`, `keep-going`, `stop-here`, `drop-shot`, `drop-card`, `drop-item`, `keep`, `revoice`, `pull`, `upload`. The sections below describe them as they were; they go in
the next release.

## How a run starts

The ad is a saved workflow in the brand, started script-first with `exodus
workflow run`. From there the same nodes render, `video status` reads the run,
`video pull` writes the folder, and `video upload` and `approve` finish it.

A Show is no longer required. `exodus video start` starts from a script, a
conceit, and a style. The same parks follow: it stops at the storyboard for the
user's yes, unless it was started with `--one-shot` (see "What costs money"). The full line is under
"Starting a run". An optional `--direction` note is whole-ad rules, and that
note cannot contain a colon. "The script file" shows the right form and the
wrong one.

**The kinds of ad.** `--conceit` takes one of the kinds the server offers. The
server's list is the truth, and nothing prints it on request. Pass a key it
doesn't offer and the refusal names every key it does: `video start --conceit
must be one of …`. A kind retired for the account is refused in the server's
own words instead, which name the kind to use (`UGC Ultra-Realistic is retired.
Use One-take UGC.`). Nothing is spent on a refused start. Today the server offers
these formats and then Custom (One-take UGC to admins only, for now):

| Key | Kind |
|---|---|
| `podcast` | Podcast |
| `ugc` | UGC talking head |
| `stage` | Speaking on stage |
| `street` | Street interview |
| `personification` | Personification |
| `news-broadcast` | News Broadcast |
| `court-tv` | Court TV |
| `soap-opera` | Soap Opera |
| `storytime` | Storytime While Doing a Task |
| `customer-service-call` | Customer Service Call |
| `debate-circle` | Debate Circle |
| `talk-show-panel` | Talk Show Panel |
| `infomercial` | Infomercial |
| `dating-show` | Dating Show |
| `game-show` | Game Show |
| `doorbell-cam` | Doorbell Cam |
| `reality-confessional` | Reality Confessional |
| `movie-trailer` | Movie Trailer |
| `sitcom-skit` | Sitcom Skit |
| `press-conference` | Press Conference |
| `stand-up-special` | Stand-up Special |
| `whisper-asmr` | Whisper ASMR |
| `unboxing` | Unboxing |
| `doctor-consult` | Doctor's Office Consult |
| `documentary-sit-down` | Documentary Sit-down |
| `microdrama` | Microdrama |
| `pixar-song` | Suno Pixar Song |
| `skeleton-timeline` | Skeleton / Claymation |
| `authority-yapper` | Authority Yapper |
| `ugc-ultra-realistic` | UGC Ultra-Realistic |
| `ugc-one-take` | One-take UGC |
| `custom` | Custom |

A swipe's template prints its kind by one of these keys
(`ugc-ultra-realistic`, say).

Custom builds the ad from the script itself. A script with no `CAST:` runs as a
voice-over, and a script with people runs as a scene. Voice-over and Scene are
not on the menu by name; Custom is the way to them. A narrator-only script fits
Custom alone. If the refusal lists different keys from this table, the server
is right and this table is stale.

The template door is a second menu, `exodus video start --input-options`. The
Golden Six formats start there. "From one sentence to a film" walks it.

The Rig box on that workflow is where the run's Conceit and Style come from.
Conceit is the family plus Wrapper, Narrator Person, and Delivery. Style is the
look. Narrated Story is the voice-over family and Acted Story is the dialogue
family (`familyTree.ts`). Those family names stay the code's names.

## What the member sees: pages, never file addresses

A **page** is a dashboard link the CLI printed (`Watch it:`, `… on the
dashboard:`, `The video's page:`), on the host it printed: `/video?door=swipe…`,
`/video/runs/<id>`, `/runs/<id>`, `/workflows/…`. Every link you give the
member is a page. A **file address** is any other link: a stored picture,
clip, song or finished video, a voice sample, a vendor's or signed link, an
API address. It opens for anyone who holds it, with no sign-in, so it stays
out of every reply: also when the CLI printed it and when `--json` carried it.
Say which page shows it. When the member asks for the file or "the file
link", the thing is theirs: say in one line that a file's link opens for
anyone who has it, give the page, and save the file for them (`exodus video
pull <runId> --out <dir>` for a run's video and pieces) and name it on their
disk. People, rooms and voices: a name and one line each, the recommended one
with the row's reason, then one page where they are seen and heard (a swipe's page with `&sheet=person`, or the run page). The picks stop
has no page yet: say so, save them with `exodus video picks <runId> --out
<dir>` (also after the pick) and name the folder. Their own ad's link, which they gave, is theirs.

## From one sentence to a film

The member types one sentence, such as "swipe this ad as a microdrama for my
brand". You drive the run through its stops and wait for the member at each
one. When the sentence names a video ad to swipe as it is made (a video file,
a link to the ad, or an ad in Exodus) and the member asks for no format of
their own, go to "Swiping a video ad" below instead. Words that say how their
ad is made are not a format of their own: "as a UGC video, one person talking
to the camera, like theirs" goes to the swipe, whose template reads the kind
from the ad. A format of their own is one their ad is not made as, or a
template the member names as one ("the UGC template"). The Golden Six formats start on the template door, which needs
Templates switched on for the member's account. Without it the CLI answers
"video isn't enabled for this key" or "Templates aren't available on your
account. Ask an admin if you need it." Tell the member that and stop. A beta
tester's key refuses the template flags and `retry-clip` with a sentence
naming what it refused ("Beta testers"): tell the member and stop. Do not retry.

Two rules hold at every stop:

- **The run page link.** The start prints `Watch it: <link>`. Keep it and give
  it to the member at every stop: the pictures, voice samples and clips open
  there. It is a page, the only kind of link you give ("What the member
  sees"). `status` leaves it out at the storyboard stop.
- **A yes before every paid step.** Tell the member what the step buys
  and its price, then wait for their yes. The price is the one the CLI
  printed: `maximumUsd` and `estimatedUsd` under `preparationQuote` from
  `--quote-preparation`, or the total from `video quote`. Where the CLI prints
  no price, say that it prints none. A quote covers only its phase, never the
  whole video: say so. A saved quote that has expired or no
  longer matches is refused with nothing spent: quote again and ask again.
  Reads cost nothing and need no yes.

**The Golden Six.** `exodus video start --input-options` lists the templates
this account may start, the Golden Six first, one line each:
`<key> — <label> — <description> — <n> structures`. Use the key it prints.
`--style` takes the template's own look, from this table.

| The member asks for | `--conceit` | `--style` |
|---|---|---|
| UGC, a creator talking to camera | `ugc-template` | `raw-iphone-ugc-template` |
| an authority yapper, an expert explaining | `authority-yapper-template` | `realistic-template` |
| a microdrama, a short acted scene | `microdrama-template` | `realistic-template` |
| a skeleton timeline | `skeleton-timeline-template` | `pixar-3d-template` |
| a song ad, a Suno song, a jingle | `pixar-song-template` | `pixar-3d-template` |
| personification, the product or a body part talking | `personification-template` | none of its own: ask the member to pick one of the looks the server offers |

The song row is for a song ad with no ad to swipe. A song ad the member names
to swipe goes to "A song ad: the Suno Pixar Song" under "Swiping a video ad".

A `--style` the server does not offer is refused with the list of looks it
does offer, and nothing is spent.

### Start

1. Find three things in the sentence, and ask one question for whatever is
   missing:
   - the source ad: pasted text or a file, as it is, or the words of an ad in
     Exodus or behind a link (the `swipe` skill's section 1 gets them). Save
     the words to `source.txt`. A video ad the member wants swiped whole, its
     kind and look and shots as well as its words, goes to "Swiping a video
     ad" below. That path picks the kind itself, so a member set on a format
     of their own (as above), one of the Golden Six among them, stays here.
   - the format: the table above.
   - the brand: `exodus brand current`.
2. `exodus video start --input-options --conceit <key>` prints the template's
   story structures, its reference ads, the saved references and the account
   voices. It writes, quotes and starts nothing. Name the structures to the
   member, one line each. A structure they pick goes on the stop 1 lines as
   `--structure <key>`.
3. A template run always stops at the storyboard. The CLI refuses `--one-shot`
   on a template start before anything is sent ("Template preparation requires
   storyboard review; do not combine it with --one-shot. Nothing has
   started."), and the server never approves a template's storyboard by
   itself. A member who asks for no stops still gets each paid step named, with
   its price or the fact that the CLI prints none, and a yes asked before it
   runs.

### Stop 1: the script and the cast

1. Quote the script:

   ```
   exodus video start --script source.txt --conceit <key> --style <look> \
     --adapt "<what may change, in the member's words>" --stop-at-script \
     --quote-preparation --json > script-quote.json
   ```

   Add `--product <brandProductId>` only when the member gives a saved
   product's id; the CLI lists no products. Give the member the price.
2. On their yes, run the same line with `--authorize-preparation
   script-quote.json` in place of `--quote-preparation`, into `stop1.json`. It
   writes the script and starts no run.
3. Write the script out byte for byte:
   `node -e 'process.stdout.write(require("./stop1.json").script)' > script.txt`.
   Show the member the source and `script.txt` side by side, and the cast:
   each name that speaks a line. The stop file can also carry the app's notes
   on the copy, such as a claim it could not check against the source or a
   line that may not fit:
   `node -e 'for (const n of require("./stop1.json").copyNotes ?? []) console.log(n.detail)'`.
   Show each note next to the script, word for word. A note stops nothing;
   the member decides. Ask: go on, change a line, or stop.
   - Go on: "The run starts" below.
   - Change a line: copy `script.txt` to `edited.txt` and make their change.
     An edited script is checked and approved again, at a price of its own.
     The first line quotes; the second waits for their yes:

     ```
     exodus video start --resume-script stop1.json --script edited.txt \
       --conceit <key> --style <look> --stop-at-script --quote-preparation --json > edit-quote.json
     exodus video start --resume-script stop1.json --script edited.txt \
       --conceit <key> --style <look> --stop-at-script --authorize-preparation edit-quote.json --json > stop1b.json
     ```

     From here `stop1b.json` is the stop file. Write its script over
     `script.txt` the same way and show it again, with its copy notes.
   - Stop: nothing more is spent.

### The run starts

`<stop file>` is the latest one: `stop1.json`, or `stop1b.json` after an edit.
Use it with `script.txt` written out from it, unchanged. A different script,
product, voice or reference is refused, and nothing starts.

The approval in a stop file lasts 24 hours, and only a key of the member who
approved it can use it. After that the storyboard quote is refused and nothing
is spent. Renew it with the two "Change a line" lines above, with
`<stop file>` in place of `stop1.json`, `script.txt` as the script and
`--renew-script-approval` added to both. That checks the
same script again at a price of its own (give the member the price, and run
the second line on their yes); it writes nothing new. Continue from the new
stop file.

```
exodus video start --resume-script <stop file> --script script.txt \
  --conceit <key> --style <look> --quote-preparation --json > board-quote.json
```

That quotes the storyboard. On the member's yes:

```
exodus video start --resume-script <stop file> --script script.txt \
  --conceit <key> --style <look> --authorize-preparation board-quote.json --wait
```

It prints the run id and `Watch it: <link>`, then waits until the run needs
the member.

### Stop 2: the picks (arrives with the next server update)

Today a run goes from the script straight to the storyboard. Run this stop
only when `status` says the run is waiting for picks.

1. `exodus video picks <runId> --out ./picks-<runId>` lists, for each person,
   four faces and the voices; four rooms for the set; the camera styles, when
   the run offers them. It saves each face, room and voice sample as a file in
   that folder. The dashboard has no page for the picks yet: say so in one
   line, name the folder, and give the run page link.
2. Ask for one face and one voice per person, one room, and a style when
   one is offered. Send the answers as:

   ```
   exodus video pick <runId> --face <who>=<n> --voice <who>=<n|voice name|voice id> \
     --room <place>=<n> [--style <key>] [--note "<text>"]
   ```

   `<who>` is the name the script uses. `--face` and `--voice` repeat once
   per person. `--style` (the camera style) is for the
   microdrama. The run goes on only when every slot has a pick. A pick that leaves a slot open prints the open
   slots: ask for those.
3. "Show me other faces": `exodus video picks <runId> --redo face:<who> --note
   "<what to change>"`, or `room:<place>` for rooms. It draws four new paid
   pictures. The CLI prints no price for them: say so, never guess one, and run
   it only after their yes. The second redo of a slot needs the note, and a
   third is refused: ask them to pick from what is shown.

When `picks` answers that the server does not support it yet, the run has no
picks stop: go to stop 3. When it answers `Unknown subcommand: "picks"`, this
CLI is older than the server: run `npx @aicopycoders/exodus@latest update`,
then `picks` again.

### Stop 3: the storyboard

`status` says "Parked: the storyboard is waiting for your yes."
`exodus video storyboard <runId>` prints each scene's line, whether its picture
is drawn, and who speaks with which voice ("Reading the storyboard gate" has the
detail). Say the lines in your words and give the run page link, where the
pictures are, then ask: approve, redo a picture, change a voice, move someone
(Micro-drama template only), or stop.

- Approve: `exodus video approve <runId>`. It approves the storyboard and
  buys the voices and the clips
  (with the pilot stop, the pilot first), the expensive part. The CLI prints
  no price for them at this stop: say so, and approve on their yes. A storyboard the app's check stopped is
  refused with the reason. Tell the member, and on their yes approve again
  with `--accept-findings`. A `--one-shot` run stops here too when the check
  before pictures finds a problem: `status` prints what it found, scene by
  scene. Show it to the member; accepting it is their call, never yours.
  When `status` also says the plan broke one of the app's planning rules,
  accepting draws the scene pictures and the video stops once more at them,
  so the member looks at the pictures before anything is filmed. That second
  stop is a normal storyboard review: show it and approve only on their yes.
- Pick the opening (a One-take run with the hook on): `storyboard` also lists
  take 1's openings, numbered ("Take 1's opening, its first 2 seconds: pick 1
  of 3. Opening 1 is picked."), each with what is seen and its words on screen
  when it has any. Say each in your words and ask which one. Approve with
  the line it prints, `exodus video approve <runId> --opening <n> --openings
  <code>`, the code copied as printed; with no `--opening`, opening 1 is
  filmed. A number the storyboard does not list is refused, and so is a pick
  after the storyboard was made again (look again, then pick): nothing is
  approved either way. The page offers the same pick.
- Redo a picture: `exodus video retry-frame <runId> --node <nodeId> --scene <n>
  --note "<what is wrong>"`, with the node id from the `Redo one frame:` line
  `status` printed. It redraws one picture. The CLI prints no price for it:
  say so and wait for their yes.
- Change a voice: `exodus video voices <runId> --set <who>=<voice>` ("Giving
  the characters voices").
- Move someone (only the Micro-drama template has the blocking map, and it is
  admin-only today; its storyboard prints `see each room and where everyone
  stands`): `exodus video map <runId>` prints each room in metres seen from
  above, each person's mark, their side of the wide shot, the setups that film
  the room, and what a move there redraws and its price. Show it. Then
  `exodus video move <runId> --move <who>=<x>,<y> [--place <place>] [--note
  "<what to change>"]`, with `<who>` as the script names them. Before it, tell
  the member how many pictures the move redraws and the price `map` printed;
  when `map` says `price unknown`, say the price is unknown. Either way, run it
  only after their yes. A move that keeps everyone on the same side of the
  wide shot redraws nothing and costs nothing, and `move` says so. A move off
  the room, onto another person or across the 180-degree line of a setup is
  refused in one sentence: tell the member and ask again. After a move, wait
  for the redrawn pictures (`exodus video storyboard <runId>` shows them)
  before you approve; approve and another move are refused until they land.
- Stop: `exodus workflow cancel <runId>`.

**The song format** (the template door's `pixar-song-template` only: a song
swipe has neither of these stops) waits twice more. `exodus video song <runId>` prints the
Song master and its sha256 once one is ready, and the video's page
(`/video/runs/<runId>`) where it plays until it is approved: give that page
(after the approval, `exodus video song <runId> --out <dir>` saves it as a
file; name it); on their yes,
`exodus video song approve <runId> --master <masterSha256>`. Before its clips
the run parks with "Parked: final provider requests are prepared".
`exodus video quote <runId>` prints each request's price and the total; on
their yes, `exodus video approve <runId> --request-quote <reviewSha256>`.

### Stop 4: the pilot clip (arrives with the next server update)

Today approving the storyboard makes every clip, and the next stop is the end.
With the pilot stop, the run makes one clip after the storyboard, checks it and
parks. `status` then says it "made its pilot clip (scene <n>)" and whether the
words heard match. On UGC and the authority yapper the pilot is two clips, one
talking and one listening in silence. Show the pilot on the run page, the
words line and every "Check failed" or "Check skipped" line, then ask: keep
it, or redo it. When `status` says the pilot clip failed, there is nothing to
keep: offer the redo it prints, which names the scene.

- Keep it: `exodus video approve <runId>` makes the other clips, the expensive
  part. The CLI prints no price for it: say so, and approve on their yes.
- Redo it: `exodus video retry-clip <runId> --scene <n> --note "<what is
  wrong>"`. One new clip. The CLI prints no price for it: say so and wait for
  their yes. The note steers the motion,
  never the words.

### The audition stop

A template run started from the dashboard can film a few planned scenes first
and hold the rest. A run started here never asks for one. `status` then names
the audition scenes and prints what to run next:

- `exodus video approve <runId> --audition <digest>`: show the member those
  clips on the run page first. On their yes, run it exactly as printed. The
  run then goes on and makes the clips it held.
- `exodus video approve <runId>` with "failed audition takes only": it pays
  for another try of the audition takes that did not finish; the finished
  ones are kept. The CLI prints no price for it: say so and wait for their
  yes.
- "inputs changed" or "refused for safety or their pictures": nothing can
  be approved. Offer to stop the run (`exodus workflow cancel <runId>`) and
  start a new video.

### End: watch and approve

At the final watch, follow the block `status` prints ("Where a run can
stop"). Who makes the cut, and whether the member approves it, depends on how
the run started:

- **The app makes the cut** of a swiped video, a video from the dashboard's
  Video page and a beta tester's run, once every clip is made and no scene is
  held. While it makes it, `status` on an admin key says "Every piece is
  made. The app makes the cut now; look again in a minute: exodus video
  status <runId>": make no cut of your own, and read `status` again in a
  minute. `exodus video wait <runId>` waits through it. On a run started with `--one-shot` that cut is delivered by itself,
  with no approve: on an admin key `status` then says "Final cut: approved
  and delivered.", and on a beta tester's key "Your video is ready." with
  "Watch it on the dashboard: <page>" at the end of the block.
  In the minute between the cut and the delivery, `status` on an admin key
  says "Final cut: made. This run delivers it by itself; look again in a
  minute.": read it again then, and send no approve. Only when the app's check of the finished film against its own sound fails
  (One-take UGC checks it) does a One-shot cut wait instead, as a Guided one
  does, with the check's sentences under it in `status`. The member's last say is before that: the One-shot yes, and the yes to keep
  the last held take, since that keep starts the cut. Say so at each. Give
  the member the run page to watch the film. A run that stopped at the
  storyboard waits for the member instead: on an admin key `status` says
  "Final cut: made by the app. Approve it with: exodus video approve <runId>"; on a
  beta tester's key it says "Your video is ready to watch." with the same page
  line at the end, and gives the line that finishes it, `exodus video approve
  <runId>` (the video's page finishes it too).
- **You make the cut** of any other run (an admin's `video start` or
  `workflow run`). When the cut is already uploaded, give the member the run
  page to watch it. When the run waits for a cut: `exodus video pull <runId>
  --out ./ad-<runId>`, make the cut ("Cutting the ad"), `exodus video upload
  <runId> --file <cut.mp4>`, and give the member the run page. On a run
  started with `--one-shot` the upload is delivered by itself, as above.

When the cut waits for the member, ask: approve, redo a clip, or stop here.
On a One-take run no take is made again on its own (every redo door refuses
it): ask approve, a new run that films every take again at its full price
(for a swiped video, `exodus video swipe start <swipeId> --again`, its price
first), or stop here.

`pull` also writes the finished video as `video.<ext>` once the run has one,
on an admin key as on a beta tester's. On a delivered run it ends "This run
is delivered. The finished video is <file>.": give the member that file and
the run page to watch it. On a run the app cuts, once every piece is made
and until it is delivered, it ends with no upload line: make no cut of your
own, unless `status` says the app's cut didn't work and offers you to cut it
yourself, and the member says yes.

- Approve: `exodus video approve <runId>` makes the cut the run's finished
  video. Unless the run started from a template, it can't be undone; a change
  after it is a new run. Nothing is posted to an ad account. The video stays
  on the run page and in Video → Your ads, and `pull` saves it. A workflow
  whose Output names a Drive folder, or that has a webhook, also sends it
  there.
- Redo a clip: `retry-clip` as at stop 4, after their yes. On a run the app
  cuts, it cuts again by itself (read `status`); on any other, pull, cut and
  upload again.

**On the song format** (the template door's; a song swipe reads its sheet's
licence row instead), tell the member this before they approve: "The song
made here is for review. Before this video runs as a paid ad, make the same
lyrics and style again in the Suno app while on a Pro or Premier plan, download
it there and use that file: Suno's terms allow commercial use only of songs made
on those plans and downloaded from Suno."

## Swiping a video ad

What Swipe a video does on the dashboard, from the terminal: Exodus breaks the
competitor's ad down, matches it to the closest kind of ad and look it makes
(the template), writes the brand's version, and starts the video on the kind
the swipe wrote, the same run Swipe a video starts on the dashboard.

These steps need Video switched on for the member's account. Without it every
swipe command answers "Not found on this brand. The id is wrong or is another
brand's, video isn't switched on for your dashboard user, or this is not the
brand you meant (exodus brand current). Check the id first." Check the id and
the brand. If both are right, tell the member Video isn't switched on for
them, and offer `ugc-swipe` (the script) instead of stopping: it swipes their
ad's words into a script for their product, with no video. Offer it too when
they want only the words.

This path has no picks stop and no pilot clip: the run goes from the start
straight to the storyboard (stop 3), whose approve makes every clip, and a
`--one-shot` run approves it itself when its checks pass. A video made from
one of our formats (`--adapt`, "From one sentence to a film") keeps both.

By default a swipe is one round: read the ad, one question with the plan, and
on its yes write and make each video. When the member names no ad, the
options come first (step 0); "Step by step" asks before each paid step. A
song from the member's own lines with no ad has its own door ("A song ad",
below).

**How it talks.** Ten rules; the screens below are their templates (the
question's text, options and money line as written; the message in your words).

1. **Decide, then show.** Pick every row you can (how close, where it stops,
   music, the product, the recommended person and voice); the member edits it.
   Rows that do nothing today (persona and mechanism while noted, not read;
   the "not yet" lists) stay off the first screen.
2. **Text first, then the question, in one reply.** The picker shows only its
   question's text and each option's label and description, so a plan you
   only thought never reaches the screen. Write the message as plain text
   first (one or two lines: what you read, rule 7's cue; never the plan
   twice), then call `AskUserQuestion`: its text holds the plan and the money
   line in at most 3 short lines, then the question. No paragraph of reasons.
3. **Ask with the `AskUserQuestion` tool** (1 to 4 questions, 2 to 4 options
   each, a header of at most 12 characters, one line of description an option;
   it adds "Other" by itself), the recommended option first with
   "(Recommended)" only for a real reason. Where the tool is not there (it
   errors, in a subagent, on a host without it), send the question's text and
   the same options as a short numbered list after the message. A typed answer
   always works. Step 0's six options stay a numbered list. One real option
   gets a second ("Stop here", "None"). A row of more than four values (how
   close has five; a long product or voice list) shows what it is now and the
   nearest two or three, and names the rest in the question's text ("also:
   Same arc") for "Other", or goes as a numbered list.
4. **The option that spends carries its price in its label**, in the CLI's own
   figures, or "no printed price" where it prints none: a verb, what it buys
   in two or three words, the price. Its description starts with what it buys
   in full. Never a figure you worked out, never a formula.
5. **One money line**, in each paid step's question's text, right before the
   question, and at the end: `Spent so far: $<X>`, each cost line the CLI
   printed counted once, with whose keys paid it (each figure said apart,
   never added up), and in brackets what printed no cost: `Spent so far:
   $<X> on your OpenRouter and ElevenLabs keys for reading their ad (the template, on your model
   key: not printed)`. On a run whose `status` prints "Cost so far:" or "Cost:"
   (an admin key), of a kind whose price the member said yes to: `Spent $<X> of
   about $<Y>`, X that line's figure, Y that price's "about". With no such
   line, "the run's cost is not printed": never a figure, never that it was
   free. Who pays is said once: the read's line (step 1), then the sheet's
   spending option ("on your own keys", naming the Kie and ElevenLabs keys a
   kind needs). Say a cost as the CLI printed it, each once ("It cost $<X> on
   the member's key."): never a range, an average or an "about" of your own.
6. **Progress is one line; a problem is two lines and a question** (step 4).
   Narrate no command; wait on a run in the background (`exodus video wait
   <runId>`) and speak when it is delivered or stops.
7. **Details on request**, named once on the first screen: "show sheet", "show
   script", "show people", "why" (step 3).
8. **One page a thing, and only pages** ("What the member sees"). A swipe has
   one page and a run has one: give it on its own line, after a few words that
   say what opens there ("See their faces and hear the voices:").
9. **Say what they asked for and what they must decide; the rest waits for
   "why".** A count, a comparison or a check's result nobody asked for stays
   out ("143 words against their 130"). So does every id, except inside a
   page's link or a command the member runs themselves; a number shows only
   where they pick by it ("person 4"). A recommended pick comes with the row's
   own reason in one clause and what a start does with it; with no reason
   printed, say whom a start films and leave "recommends" out. Never left out
   for brevity: the price and what it leaves out, what a start films, a hold's
   or a refusal's reason, and every line a screen or step below says to tell
   the member (a retired kind, the dictionary offer, the finish rows, a text
   card or opening the write left out).
10. **The question comes last.** While a question is open (the sheet, "Film
   it?", "What now?"), every reply ends on it, asked again with its spending
   option's price and the money line, after a "show …" too. Nothing follows
   the question.

Rule 4's spending options, each figure the one the CLI printed for this swipe.
An option that runs a `--yes` line and has no row still carries the CLI's
figures or "no printed price" in its label, not only in its description:

| Ask | Label | Its description starts |
|---|---|---|
| The sheet | `Make 1 video · no printed price` (above 6: `Make 8 videos · no printed price`) | 1 script, then the video to its storyboard; the voices and clips wait for your yes there (one shot: the whole video, with no final approve). On your own keys. |
| The sheet, a write that makes people | `Write it · people about $…, at most $…` | 1 script (no printed price), <k> people to pick from, and the animal's picture ($…) if the script has one. The film waits for your yes on its price. |
| "Film it?" | `Film it · about $…, at most $…` | <k> takes at <size>. The cut plays them a little faster and shortens long pauses (unless the sheet's speed or pauses row says otherwise), so the video is shorter than its takes and can be shorter than their ad. … Not in the price: text calls on your model key, the word check on your ElevenLabs key, a second listen on your Kie key. |
| Their look | `Their look · about $…, at most $…` | One read of their speaker's look, then <k> new people and a check of their faces. Never their face. |
| More people | `<n> more people · at most $…` | <n> new people to pick from, on your model and Kie keys. Nothing is filmed. |
| A hold | `Film every take again · about $…, at most $…` | A new video from the same swipe. One take cannot be filmed alone. |
| A refused write | `Write again · no printed price` (with people: `Write again · people about $…, at most $…`) | The same write again, on your model key. A refused write is paid too. |
| Your own script | `Use my own script · no printed price` | Your lines word for word, made the way their ad is made, on your model key; people only when the script keeps their speaker's type. |
| Step by step; the read past its limit or again (step 1); a start on its own (a refused start, step 5's check) | `Read the ad · no printed price`, `Read the rest · <what is left> · no printed price`, `Read it again · no printed price`, `Make the template · no printed price`, `Write it · no printed price`, `Start it · no printed price` | What the line without its yes printed that it buys, and who pays: each breakdown on your OpenRouter and ElevenLabs keys, each template and write on your model key. A write with people is the sheet's "Write it" row; a start of a kind with a saved sheet, the "Film it?" row. |
| Mining (step 0) | `Mine them · no printed price` | Every active competitor on the watchlist, up to 50 in one run, on your Scrape Creators key. It starts at once. |
| The text swipe again (step 5) | `Swipe it again · no printed price` | One more text swipe, on your OpenRouter and Genesis keys. |
| The song's price | `Make it · about $…, at most $…` | <size>, what it films as the price's head counts it (<n> clips, or about <a>, up to <m> video calls), each filmed at most twice: the song and the pictures before the storyboard stop, the filming after its yes. The at most is what the run is held to without a press. … Not in the price: text calls on your model key, and Exodus's checks, said apart. |
| The song's first part (an admin) | `Make the first part · about $…, at most $…` | The song, the pictures and the clips of its first <s> s; the rest after a second yes (at most $…, priced again at that stop). The video in all never costs more than the whole video's at most. Exodus's checks, said apart. |
| The song's roads | `Their song, your words · no printed price`, `Your own lines · no printed price` | 1 script now, on your model key; the video after your yes on its saved sheet, on your Kie and ElevenLabs keys. |
| The song's lyric | `Write the lyric · about $…, at most $…` | Your lines written as a song, on your model key. It is sung only once you pick it. Nothing is filmed. |
| The song's samples | `Hear <k> samples · about $…, at most $…` | The song's opening in <k> sounds, four takes a sound in two pairs (two more for a sound when all its takes but at most one were heard as another kind of music), its opening reworded for that kind of music, on your Kie key (one text call on your model key when the sounds are chosen for you); the listens and the rewording on your OpenRouter key, said apart. Nothing is filmed. |
| The song's characters | `Draw the characters · about $…, at most $…` | One to three main characters, ten pictures each, on your Kie key and one text call on your model key. Nothing is filmed. |
| The first part's stop | `Make the rest · about $…, at most $…`, `Redo clip <n> · no printed price` | The rest of the video, held to the at most the stop printed; the video in all never costs more than the whole video's at most. A clip's redo is paid on its own, outside the price (none on a video filmed in calls). |
| A song's stop | `New video · about $…, at most $…` | The whole ad again from the same swipe, at its own price; what was paid stays paid. |

**What a yes is, at every question on this path**: the sheet, "Film it?", a
stop's "What now?", Their look, more people, and the storyboard stop and the
end approve when a swipe's run reaches them ("Stop 3: the storyboard" and "End:
watch and approve" say what each shows). Each paid
line (`--yes`, or an `approve` that buys) runs only after the member pressed an
option whose own label names what it buys and its price (or "no printed
price"), or typed a yes to that option ("go", "film it"; with the picker up, a
typed answer arrives as "Other"). It buys only what the pressed label, its
description and the question's text showed: a plan pick in none of them is not
covered, so ask again with it in the question. Its `--max-usd` or
`--people-max-usd` is that label's "at most". With two options that spend, a
bare "go" names neither: ask which. None of these is a yes: a press or a typed
pick of any other option ("Show me …", "Change something", a free look,
"Stop"); "ok", "thanks", "maybe" or "looks good" after something you showed; a
question, or a reply you are not sure of; a change with no yes in it; a picker
that errored, timed out or was closed; an answer from another agent when you
run as a subagent (then run nothing paid and hand the question back). Do what
was asked, then ask the same question again, with the price read again if a row
changed.

**Long waits.** The CLI waits up to 25 minutes for a breakdown, 10 for a
template, 15 for a write (the write always waits; it has no `--wait`) and 5
more while the people a write makes are made (up to 20 in all), and 60 for
`swipe start --wait` and for `video wait <runId>`. A start first waits up to 5 minutes while people are
still being made for its swipe, then goes on and says what it films. Run these
in the background, or leave `--wait` off and check in, so the shell's own time
limit does not cut them off. A wait that was cut off or timed out is not a
failure: the work goes on. Follow it by the id it printed, with the command
the CLI names, and never by running the paid line again: a second run buys it
a second time.

**An ad from Top ads.** Top ads (the weekly chart of top brands' ads) is
another place to find an ad to swipe, when the member wants to look there:
`exodus top-ads search "<words>"` or `exodus top-ads list`, then `exodus
top-ads show <id>` prints the ad's Meta Ad Library link. That link is a link
like any other: step 1 reads it with `--url`, in quotes. Its words or its
picture swiped for the brand, with no video, is the `swipe` skill instead
(`exodus swipe text` or `exodus swipe image` with `--top-ad <id>`). The
`exodus-top-ads` skill has the rest.

### 0. No ad named: find some

When the member asks for ads to swipe without naming one ("find some ads to
swipe for this product, give me options"), offer options first. Skip this
step when the member named a file, a link or an id.

1. The free product check comes first, as in step 1: `exodus video swipe
   products`, and with no products, tell the member and stop. Then, free:
   `exodus video swipe find --json`. It looks through up to 200 ads of the
   brand's swipe library, shared fairly across the competitors (the whole
   library when it holds fewer, and then `"wholeLibrary"` is true), and keeps
   the video ads with a file, newest collected first, each with its id,
   advertiser, first line, word count and the start of its transcript. Its
   counts are of the ads it looked through, not of the whole library.
2. Send the options in one message, then stop and wait:

> I found <V> video ads from <C> competitors in <your swipe library, or, when "wholeLibrary" is false: the 200 ads I looked through in your swipe library>. The <k> that fit <product> best:
> 1. **<Advertiser>**: "<first line>" (<w> words). Fits: <one reason, from the ad's words and the product>.
> 2. **<Advertiser>**: post text "<first line>" (no transcript yet).
> <V − k> more found. Say "more" for the next six, or name a competitor.
> Pick by number, or say "all" for these <k>. Your pick is your yes to read
> every ad you pick, one after another: each read costs a little, on your OpenRouter and ElevenLabs
> keys and on your model key. Nothing is written or started before
> your yes to the sheet.

The rules of the options:

- **At most six options in one message.** "More" sends the next six in the
  same order you chose them by, leaving out every ad already shown; past
  the rows the CLI showed, run `exodus video swipe find --limit 200
  --json`. When the member names a competitor, run `exodus video
  swipe find --brand "<name>" --json`. Leave out the "more found" line when
  there are no more. When that find says none of the video ads is from that
  name, say the CLI's line and offer the advertisers it lists.
- **"All" means the options the member last saw**, never every ad found.
- **The reason comes from the ad's words and the product.** A product fact
  in it comes only from `exodus video swipe products` (the product's name
  and description) or the primer. Say nothing about the competitor beyond
  the ad's own words. Never call an ad a winner, a top ad or a proven ad:
  the list holds no results (no spend, no views, no days running) and does
  not rank by them. Its order is newest collected first, nothing more.
- **Post text is not spoken.** A first line with `"firstLineFrom": "post
  text"` is the post's headline or text, not words said in the video: show
  it as post text, never as something someone says.
- **An ad with no transcript goes last**, with no reason: its words are not
  known before the read.
- **The kind of an ad is known only after it is read.** Never state a kind
  as fact before a read.

**A find by kind.** When the member asks for a kind of ad ("find me some
authority yappers"), offer at most six whose words sound like that kind, and
say so in the message's first line, as "<kind>: sounds like, from the words;
the read confirms it." After the reads, the sheet's first line marks an ad the
template read as another kind in a few words ("ad 3: read as <kind>"), so the
member can drop it ("drop video 3, go" is already a yes).

**What a pick is.** Only numbers given after an options message ("1, 3 and
5"), or "all" (the options the member last saw), are picks. The numbering
goes on across "more" and across a new find (for a named competitor): the
next six are 7 to 12, and so on, never 1 again. Keep the id of every
number you showed, and read a pick by that id. "You pick" is not a
pick: name your own picks by number, each with its reason, and wait; read
nothing yet. A reply that takes them ("yes, those") is the pick. "Swipe all
of them" in the first message, before any options were shown, gets the
options first. A reply that picks nothing (a question, "tell me more about
2", "maybe") is not a pick: answer it and wait.

**A pick is the yes to read every ad picked.** Say in one line what you are
about to read and who pays, in words like: "I'll read these 2 ads now, one
after another: each breakdown on your OpenRouter and ElevenLabs keys, each template on your own
model key." Then step 1 reads them in number order, by the ids the find
printed (`--ad <id>`), each breakdown then its template, without asking
again between them. Only what the member did not pick still gets the one
ask of "The limit: $0.50 for the read." in step 1: an ad found or named
after the pick, or a second pass over the same list. A pick whose read is
refused (its video expired or was removed; the read says so in one sentence
and buys nothing) or fails is left out, as step 1 says. Reading a failed ad
again is paid and needs its own yes.

**Into the sheet.** Every pick is on the sheet, in number order. The count is
ads × personas, and every rule of step 3 holds, above 6 videos too. In a
sheet file, each pick is `{"ad": "<id>"}` in `"sources"`, in the same order.

**Only part of the library was looked through.** When `"wholeLibrary"` is false
and none of those ads is a video with a file, the library is not empty:
the find looked through only part of it. Say the CLI's line, say that, and
offer a link or a file of an ad. Do not offer mining.

**An empty library.** When the find answers "The swipe library has no ads yet
for this brand.", or, with `"wholeLibrary"` true, that none of its ads is a
video with a file, tell the member in the CLI's own words, then offer
three ways and run none of them:

- a link or a file of an ad (step 1 reads it);
- `exodus swipe brands list` (free): the competitors this brand tracks, each
  with the date it was last mined;
- `exodus swipe mine`: collects the tracked competitors' ads into the
  library.

**Before any yes to mining**, tell the member in one message: it runs on
their own Scrape Creators key; the CLI prints no price for it; it mines every
active competitor on the watchlist, up to 50 in one run, the least recently
mined first; and it starts the moment it runs, in the background. Only a
reply that names mining after that message is the yes ("yes, mine them"), and
it buys the mining only, no read. After the mine, do not find again at
once: `exodus swipe latest` and `exodus swipe status <runId>` follow the
weekly swipe run, not mining, so they cannot show it is done. The mine
itself prints "Check progress: exodus swipe brands list". Tell the member
the mine has started and that you can look again in a few minutes. When
they ask, run `exodus swipe brands list` (a competitor that showed
`never-scraped` and now shows a `last=` date has been mined; the date has
no time, so one mined earlier the same day shows no change), then `exodus
video swipe find --json`. If it is still empty, say what the list shows and
stop; do not keep checking. Transcripts are made after the mine finishes, so
a newly mined ad can show "no transcript yet" for a while.

### 1. Read the ad

First, free: `exodus video swipe products`. When it answers "This brand has
no products yet. Add one in the dashboard first.", tell the member and stop
before any read. A member who hands over a breakdown id has the read done:
skip the breakdown, and go on from `exodus video swipe status <breakdownId> --full`
and the template below (a template made before costs nothing, and says so).

**Reading the ad, without asking.** Read each ad the member named before the
sheet, and only those. Say so in one line, in words like: "I read the ad
first; that costs a little, on your OpenRouter and ElevenLabs keys and on your model key." Then:
`exodus video swipe --file <ad.mp4> | --url <link> | --ad <swipeAdId> --yes --wait`
(the breakdown, on your OpenRouter and ElevenLabs keys), `exodus video swipe status <breakdownId>
--full` (what it read: each shot, the script with who says each line, the
cast; free), and `exodus video swipe template <breakdownId> --yes` (the kind
of ad and look it matched; one model call on the member's own Anthropic or
OpenRouter key). The CLI's next lines say "ask first": here the one line
above covers the read, and the sheet's yes covers the writes and the starts.
When the breakdown prints "Still reading after 25 minutes", it is not done:
wait once more with `exodus video swipe status <breakdownId> --wait`, and if
it is still reading, stop and tell the member.

**The limit: $0.50 for the read.** The CLI prints no price before a read, so
keep to the limit with what it prints after. Count each breakdown once, from
the lines it ends with: those of the `exodus video swipe --file | --url |
--ad … --wait` command, or, when that wait was cut off, those of `exodus
video swipe status <breakdownId>` once it says the breakdown is done:

- "It cost $…, on the keys of the member who started it." is that breakdown's
  cost. Part of it may be an estimate: "It cost $… (partly an estimate), on the
  keys of the member who started it."
- A first line "This ad already has a breakdown: <id>. It cost nothing." is
  zero, even when a later line repeats what it cost the first time. "It
  reused answers bought before, so it cost nothing." is zero too.
- No cost line at all is unknown.

Every later `exodus video swipe status <breakdownId>` repeats the cost: count
it once only. The template is the member's own money in the read, and its cost is
never printed: "This template was already made, so it cost nothing." is
zero, and a new template is unknown.

Read one ad at a time: its breakdown, then its template. Before each read
after the first (a template, or the next ad's breakdown), stop and ask the
member once when the costs counted have reached $0.50, or when any read so far
is unknown: an unknown cost counts as reaching the limit. Say what is left to
read. A new template is always unknown, so with several ads you read the first
and ask before the rest. The check comes before each read, so the total can
pass $0.50 by one read. Ads the member picked by number from the options (step
0), or with "all", are already a yes to read: read every picked ad without
this ask. The ask still comes before any ad they did not pick. Ask it as a
question whose text ends with the money line: "Read the rest · <what is left>
· no printed price", or "Stop here".

A breakdown or a template that fails prints why. With one ad, tell the member
and stop. With several, leave that ad out, mark it in a few words on the
sheet's first line ("ad 2: not read"), and go on with the others.

### 2. Read the choices

Free, and no yes: `exodus segment personas` (the saved personas; leave out the
ones marked `[archived]`) and `exodus primer show` (its MECHANISM section;
with no primer saved, the mechanism row offers only the member's own words or
none). The products came in step 1.

### 3. The sheet, once

Send the sheet as one reply, its message as text first and its question after
it (rule 2), then stop and wait. The message:

> Read your ad: <length>, <who is in it>, <how it is cut>. (several ads: one sheet for all, a few words each)
> Say "show sheet", "show script" or "why" · "personas": <N> saved, several make one video each, <noted only | written in by the text swipe> (only when the brand has some) · "mechanism" (only when step 5's path is open)

Its question (`AskUserQuestion`, header "Make it?"), its text:

> <the kind the swipe makes> for <product> · Script <how close, in words> · Stop <at the storyboard, before the paid clips | at the end, with no final approve> · Music <off | on, on your ElevenLabs key>
> Videos <n> = <a> ads × <p> personas: 1 <ad> × <persona>, 2 … (only when more than one) · Persona and mechanism: <the picks>, <written in by the text swipe | noted only: the videos differ only as two writes do> (only when picked)
> Spent so far: $<X> on your OpenRouter and ElevenLabs keys for reading their ad (the template, on your model key: not printed). Make it?

Its options: 1. the spending option (the table) 2. another way, only when
there is one, such as One-take UGC when the template offered it 3. Change
something: the product, how close, where it stops, music 4. Stop.

"Change something" asks the rows as questions (rule 3), what each is now first,
marked "(now)", then sends the sheet again. "show sheet" prints every row as
`swipe-sheet.md` (beside this file) lays it out. "show script" is their ad's
script (`status --full`, free), and after the write the written one: how many
lines, its first line and its last, then the swipe's page, where every line
is. "paste the script" prints every line, numbered. "show people" is one line
a person (number, name, who they are), whom a start films and the row's
reason, the voice when the sheet has a `voice` row, then the swipe's page with
`&sheet=person`, where the faces are seen and the samples play. "why" is your
reasons, the direction, Kept and Changed, one line each.

**The yes covers only the list the member last saw.** Before any write or
start, the member has seen the list and the count, and said yes to them. This
holds also when their first message says "just do it" or "let it run": "Let it
run" fills the rows with your picks, and the yes still comes from the member.
The yes is as "What a yes is" says. A typed change with no yes in it: make the
change, send the sheet again with its price, and ask again. Each "wait" below
asks the question again.

- A reply that makes the buy bigger is not the yes, even with "go" in it:
  more videos, another ad, music on where the sheet said off, or "one shot"
  where the sheet said "stop at the storyboard". Send the new list and count,
  and wait.
- A reply that changes a row without making the buy bigger, together with
  "go", is the yes: how close, music off, or leaving out videos it names
  ("drop video 3, go"). Say the change in one line and start. "Fewer" with
  no say in which ones is not the yes: send the shorter list and wait.
- Above 6 videos, only a yes that names the count is the yes ("yes to 8
  videos", "8, go"); a bare "go" or "yes" gets the count asked again. So above
  6 videos the spending option names the count ("Make 8 videos · …"), and its
  press is a yes that names it; a numbered list ends "That is 8 videos. Say
  yes to 8 videos."
- On a sheet of 1 video, "1: Anna, Ben and Cara. Go." is 3 videos: send the
  list of 3 and wait.

The rows:

- **The kind of ad.** The swipe writes the kind the template read. When the
  member asks for another kind ("make it UGC instead"), name it with
  `--kind <key>` on the write or `"kind"` in the sheet. A kind this ad can't
  be made as is refused before the write is paid, with the kinds it can be
  made as: offer those, or leave this path for "From one sentence to a
  film", with the ad's words from `status --full`.
- **One-take UGC** (`--kind ugc-one-take`): one person talks to the camera,
  each 15 or 25 seconds of the script filmed as one long take. It is open to
  admins only for now: for anyone else the CLI refuses it, so don't offer it
  to them. Take it when the member asks for a one-take UGC video or names
  Luke's UGC method. Use it too when the template prints "Also fits their ad:
  One-take UGC (ugc-one-take). …" and the member asked for a UGC video of one
  person talking to the camera, in any words: the word "one-take" is not
  needed. Then take it: the plan says the swipe makes One-take UGC, with the
  reason the template's line gives; One-take UGC is then the kind made. The
  write carries `--kind ugc-one-take`, its dry run first (People, below), and
  the sheet's yes is the yes to it. The line comes only for an ad its write
  takes and a member who may start it. When the line comes and the member
  asked for nothing it fits, offer it as one option of the sheet's question,
  beside the kind the swipe makes, with the reason that line gives; never
  choose it unasked. A press or a typed pick of it is not the yes yet: run its
  write line with `--kind ugc-one-take` and no `--yes` (free; People, below),
  and send the sheet again with that price. A sheet run (`exodus video swipe
  run --sheet <file>`) of one ad that names no kind prints the same line,
  ending "set "kind": "ugc-one-take" in the sheet before its next run.": set
  it only on their yes, and say that the next run writes that ad again, which
  is paid. On an ad it can't be made from, the write refuses it and says why.
  It buys a face photo, a picture of the room, a cut-out of the product, a
  picture of an animal when the script puts one in the picture, and one take
  for each 15 or 25 seconds of script, on the member's Kie key, and text calls
  on their model key; it needs their ElevenLabs key and their Kie key. Its
  price, the server's estimate, comes after the write (step 4). The "about"
  films each take once. A take filmed again (as when a filming left out script
  words that matter) is paid again, so the run can cost more than "about"; the
  "at most" counts each take and picture made twice. On an admin key, plain
  `exodus video status` prints a line that starts "Cost so far:" or "Cost:"
  once the run has spent anything: that is the run's own cost, the figure the
  dashboard shows, and the line says what is not in it (what the swipe paid
  for before the run). When it prints none, no cost is recorded yet: say so,
  and never call the run free.
- **Suno Pixar Song** (`--kind pixar-song`): their song ad, sung for the
  brand, only when asked ("A song ad: the Suno Pixar Song" below says when).
- **The saved sheet** (One-take UGC and the Suno Pixar Song today) comes after
  the write, with its own yes (step 4). This sheet's yes covers their write and
  its people only, and the spending option says so, with the people's part
  only when the dry write printed their price (People, below).
- **People** (a kind whose write can make them: One-take UGC, when the server
  offers people to pick from). Before you send the sheet, run that video's
  write line (step 4) without `--yes`: it writes nothing and pays for nothing.
  When the kind makes people, it prints "This write also gives the sheet <k>
  people to pick from, …", their price ("About $… for new people: …", "A
  picture of the animal, if the script puts one in the picture: $…" and "At
  most $… in all: …") and the line to run: "On their yes, run the same command
  with --yes --people-max-usd <most>". Those figures go in the spending option
  ("Write it" in the table, each video's as printed): the about from "About $…
  for new people" (the people only; the animal's own line goes in the
  description) and the most from "At most $… in all". Its press is the yes to
  that most. With it, the write also draws the animal its stored script puts
  in the picture (the dog in a dog product's ad) with the people, inside the
  same most; `exodus video swipe sheet set <swipeId> animal=none` takes it out
  of the video (free). When the member gave a money limit and the people's
  most, added over every video on the sheet, is already over it, say so in one
  line of the plan and ask: no write goes out until what it can cost fits.
  When it prints none, the write makes no people. Nor does `--no-people`. Two
  more writes make none, and nothing is paid for them: a member's own script
  (`their-format`) that keeps its own person (the "Persona and mechanism" row
  below says when), and a video that step 5 writes, written with a plain
  `--yes`; each write says so. So leave the people out of a step 5 video's
  option, and for the member's own script its description says its people are
  made only when the script keeps their speaker's type. Either way the member
  can ask for people on the saved sheet: `exodus video swipe sheet people
  <swipeId>`, the price first.
- **Persona.** Pick none unless the member named one. "personas" asks the three
  that fit the ad best, each with a short reason, as one question that takes
  several picks, and "show all <N>" lists every one. "mechanism" asks the
  primer's mechanisms (step 2), the member's own words, or none.
- **Persona and mechanism.** The video writer reads neither. When step 5's
  path is open, the text swipe writes them into each video's lines, and
  the rows say so (step 5). When it is closed, and for a video the swipe does
  not write, they are noted, not read: on "show sheet", a persona or a
  mechanism always carries "(noted, not used yet)", the primer's lead
  mechanism included, and videos for two personas differ only as two writes of
  the same request differ. In that case, when more than one persona is picked,
  the plan's personas line says so ("noted only: the videos differ only as two
  writes do"), so the member does not pay for several videos expecting a
  script for each persona. Two other ways make a persona real without step 5.
  The member writes their own script for that persona, and the write takes it
  with `--mode their-format --script <file>`, made the way their ad is made.
  For a kind whose sheet has a person (One-take UGC today), who is filmed
  depends on the script. One that names no speaker, and does not make its
  speaker the other sex from their ad's speaker, is cast as their ad's
  speaker's type: the write puts that type on the script's cast line. A
  speaker label that is not a placeholder ("Maya:", not "Speaker:"), a name
  the script says ("Hi, I'm Jess"), its own words about the speaker, or words
  that make the speaker the other sex keep the script's own person. The saved
  sheet's person row says which, and why. To film the persona's own person,
  the script names its speaker, or the member sets `who` on the saved sheet.
  Or the member swipes the words with the `swipe` skill and makes the film
  from one of our formats (its "Make it a video"). That path asks a yes before
  each paid step, and it makes the film in the format they pick, not in the
  ad's own kind and look.
- **Characters.** A swiped run takes no saved characters, so the row offers
  only "the tool picks". People a write makes are picked in step 4.
- **Run.** "Stop at the storyboard" buys the scripts and the storyboards with
  their pictures; the voices and clips wait for your yes at each. "One shot"
  has no final approve (step 4): the plan's Stop line says so.
- **Finish.** `swipe start` takes `--music` and nothing else for the finish.
  Music is made on the member's own ElevenLabs key. Music is off unless the
  member asked for it; the plan's line says which. Caption style, speed, jump
  cuts and the end card come with a later update; One-take UGC's saved sheet
  already sets them all, its ending and its music among them (step 4): its
  music is the sheet's `music` row.
- **How many.** Ads × personas, with none counting as one persona and the
  characters counting as one today. Show the multiplication, as in "4 videos
  = 2 ads × 2 personas".
- **Cost.** Before the write the CLI prints no price for a swipe: the option's
  "no printed price" says so, and no other line about cost goes on the screen.
  With a money limit and a kind with no saved sheet, add one line: "This kind
  prints no price, so I can't check your $<limit> before the yes." There, when
  the template offered One-take UGC for this ad ("Also fits their ad: …"), its
  option's description says it prints a price before its start, held to its "at
  most". The Director block of `exodus video status` prints "Spent: $… of
  $12.00": the $12.00 is the Director's limit for its redos on that video, not
  a price and not a ceiling for the first pass. Never quote it as the cost.
- **Product.** Ask the product only when `swipe products` lists more than one
  and the member named none. With one, write for that one.
- **Anything else.** Add a row only when the member's ask carried a note. A
  note that names what to swipe (hook only, their format with their own
  script, a new look) sets `--mode` (step 4), and **My picks** says the mode
  back. So does the plan. Say back any other note in one line, as noted, not
  used yet.

**The videos, in a fixed order.** List them in this order: the ads in the
order the member gave them, and for each ad the personas in the order the
sheet shows them. The same picks give the same list.

**A bare number.** After a numbered list of options (rule 3's fallback), a
number picks that option, as a press does. Anywhere else, read a reply of only
a number ("3") as the count of videos, and say so in the list's first line: "I
read 3 as 3 videos." Pick one video for each ad, in the order given, before a
second persona for any ad; then the next persona in the order shown for each
ad, and so on, until the count is reached. List the videos in the fixed order
and wait for the yes. When the picks cannot make that many, say how many they
can make.

When the member says "just do it": no persona, the primer's lead mechanism
(noted, not used yet), closeness 2, the tool picks the characters, one shot,
no music. With more than one product and none named, ask that one row first.

### 4. On the yes

The yes covers the writes and the starts, and the text swipes when step 5
applies; nothing else (the read is done).

**The saved sheet** (step 3's row) changes this: the yes of step 3 covers its
writes, and its starts wait for one more yes. Run step 1 for every such video
first. Then read each one's saved sheet and its price, both free (`exodus
video swipe sheet <swipeId>` and `exodus video swipe sheet price <swipeId>`),
and send one reply for all their starts, its message as text first (rule 2):

> See the <k> people<, and hear the voices>: <the swipe's page>&sheet=person (only when the sheet has people; "hear the voices" only with a `voice` row)
> Script ready: <n> lines, <k> takes. Say "show sheet", "show script" or "why"

Its question (`AskUserQuestion`, header "Film it?"), its text:

> It opens: "<its first line>". (several videos: one line for all, each video's number, first words and person, and no Person line)
> Person: <name>, the recommended one of <k> | a new person cast from their speaker's type (or the words the write names), none of the <k> made · Voice: <name><, not <accent> like their speaker: "Change something" picks another> (Person only when the sheet has people, Voice only with a `voice` row; "not <accent>" only when `status --full`'s Cast names their speaker's accent and the voice row's reason, or the voice's name as `sheet voices` prints it, shows another or none)
> Spent so far: $<X> on your OpenRouter and ElevenLabs keys for reading their ad, $<W> on your other keys (the template, on your model key: not printed). Film it?

Its options: 1. Film it (the table), its figures from the price's "Price:"
line 2. Show me the script and the <k> people 3. Change something: person,
voice, size, how it is filmed, how it is finished, captions and card, the
ending, their look 4. Stop.

Its "Change something" asks which part first, as one question (rule 3) with
"How it is finished" among its options, then that part's rows as step 3's
does, four rows a call. "How it is finished" changes only how the app cuts
the takes once they are filmed, `cardPlace` (in "Captions and text card")
where the cut puts the text card, and `ending` (in "Ending") how the video
ends: all free to set, the price's figures the same, but `music`,
`extraShots`, `ultraRealism`'s `ultra` and `ending`'s `end_card`, which the
price names. Set one only on the member's word. As `sheet` prints them:

- `speed`: how fast the video plays, from `1.0` (as filmed) to `1.25`.
- `pauses`: how much silence between words is cut: `trim`, `keep`, or the
  levels `light`, `medium`, `hard`. It is `medium` with no pick: a pause over
  0.4 seconds is cut to about 0.2, and a heard "um", "uh" or stray "like" or
  "you know" the script does not have is cut out; `hard` also cuts the first
  copy of words said twice in a row; `light` keeps the ums.
- `cuts`: framing changes added where more than `7`, `5` or `3.5` seconds of
  filmed time pass with no cut, only at a sentence's end or a comma, so some
  stretches run longer; with the row on, every pause the cut shortens by 0.3
  seconds or more changes the framing too, mid-sentence as well; none in the
  first 6 seconds while a headline at the top may show (under a headline for
  the whole video, each one keeps the frame's top edge instead); no time is
  cut out; `off` adds none. It is `7` with no pick.
- `voiceSound`: how the voice sounds: `phone` mic, voice `memo`, `clean` and
  even, or `raw` as recorded.
- `roomSound`: a faint sound of a place under the voice: `room`, `kitchen`,
  `car`, `outside`, or `none`. It is on with no pick: the one that fits the
  place the video is filmed in, which a spoken line such as "I'm in my car"
  can make another than the one the sheet names; `none` turns it off.
- `ultraRealism`: `phone`, a phone's look (30 frames a second, a light lens
  smudge, phone grain), `ultra`, each take sharpened by Topaz on fal.ai at its
  own size (a line of the price, by the second) and then the phone look with
  the room sound 6 dB quieter, or `off`. A take Topaz cannot sharpen goes on
  as filmed and says so. `ultra` is offered only when `sheet` lists it, and
  runs on the member's own fal.ai key, added in Settings → API Keys; without
  one, a set of `ultra` is refused.
- `music`: instrumental music made for this video under the voice, `on`, or
  `off`. It is `off` with no pick and never on unless the member picks it;
  when their ad has music, `on` is marked recommended. With `on`, the
  storyboard writes a short brief from the script (one more text call on the
  member's model key), and the cut has ElevenLabs make the music on the
  member's ElevenLabs key, as long as the takes and 2 seconds more (a line of
  the price, by the minute), quiet under the voice and a little quieter while
  it speaks. If it cannot be made, the video is finished with no music and
  says so.
- `extraShots`: short shots of hands and the product cut in while the voice
  carries on: `full` (the whole frame), `split` (the top part, the person
  below), `both` (taking turns), or `off`. It is `off` with no pick and never
  on unless the member picks it; when their ad cuts to b-roll, its layout is
  marked recommended. The storyboard plans about one shot a 9 seconds of talk
  (one more text call), the stop lists them with their price, and the member
  can drop one there (`exodus video drop-shot <runId> --shot <n>`); after the
  takes, each is drawn and filmed on the member's Kie key (a line of the
  price). A shot that cannot be made is left out and the video still finishes.
- B-roll, inserts and overlays (in development, untested), only when `sheet`
  lists their rows (then it lists no `extraShots`): `brollLevel` (`off`, `few`,
  `normal`, `many`) with `brollLayout` (`full`, `split`, `speakerTop`,
  `corner`), and `brollProblemWords` and `brollReliefWords`, the member's own
  words for a problem shot and a life-after shot; `overlayLabels` (`on`,
  `off`); `overlayCards` (`drawn`, `off`) with the member's own
  `overlayOfferWords`, `overlayChartWords` and `overlayGuaranteeWords`;
  `overlayMarks` (`off`, `drawn`) for emoji and an arrow. The insert and the
  ingredient stickers are not available yet: the sheet keeps them off for
  every product today, so never offer them. The b-roll and label rows start
  from the reading of their ad; cards and emoji start `off`. When the price
  prints a b-roll line, say with it why: the row's reason ("Their ad cuts to
  other shots while the person talks"), that b-roll is in development,
  untested, and that `brollLevel=off` turns it off. Labels, cards and emoji are drawn by code and cost nothing. At `many`
  the plan may hold a burst: 3 or 4 quick b-roll pictures back to back, each
  its own numbered item whose line says its burst and its number. A shot's
  line names its layout and, for any layout but `full`, the reasons it may be
  laid full screen instead; say them as the line does.
  At the storyboard, `status` and `exodus video storyboard <runId>` print the
  plan: one numbered line an item, the total the kept items add and what each
  key pays, the items left out at planning, the code after `Code:`, and the
  approve line with that code. Say them in your words, and tell the member
  b-roll, inserts and overlays are in development, untested; the pictures are
  made after the takes, so the yes is for the plan. A plan that cannot be read is
  one sentence in its place: none of it is made, and the plain approve stands.
  Drop only the item the member names, on their word: `exodus video drop-item
  <runId> --item <n> --items <code>` drops it and, when the code typed is the
  list's, prints the new code and the approve line that carries it. Approve
  only on the member's yes, with the line the storyboard printed: `exodus
  video approve <runId> --items <code>`. An approve with no code or an old one
  is refused and buys nothing. On a Guided video only the member approves the
  plan; the AI director leaves this stop to them. A One-shot video does not
  stop here: its video step approves the whole plan itself before it makes
  anything. An edit of the storyboard at this stop that changes the words of
  a take a planned item sits in clears the plan: its items are left out, the
  code changes, and an approve with the old code is refused.
  After the cut, `status` prints the plan's lines under the end card's: each
  item in the film, dropped by you, not made, left out while it was made or
  when the video was cut, not in the film, or not ready yet (still being made
  or checked when the video was cut), each with its reason; when no AI shot
  was made at all (a take held for a check, or the step stopped), that reason
  comes once, before the items, each AI shot says only "not made", and the
  drawn items are in the film where their lines say so. A made
  item that is not in the film says it was paid for. Then what each paid item
  cost by key, and the sum, which leaves out the whoosh and the call that
  planned them. Show them as printed. Never say an item is in the film unless
  its line does; with the member's own uploaded cut, the lines say nothing of
  it.
- `cardPlace`: over the chest while the first line is said (`chest`), a
  headline at the top for the opening (`top`), or one for the whole video
  (`top-film`), for which every take is asked for room above the head; when
  take 1 is asked for room above the head for it, the headline sits just below
  the platform's top bar.
  At the top, with no words on `headline` and no `headline=none` from the
  member, it shows the words on screen written for take 1's opening, the one
  filmed, once one more text call for each opening, on the member's model
  key, checks them (with the hook off,
  none), and the price names that call among what it leaves out. With no pick
  it is `top` while `hook` is on, else `chest`.
- `ending`: how the video ends: `none` (on the last word; it is `none` with no
  pick), `link-below` or `shop-now` (those words over the last shot, from the
  word "link" or the last sentence, the video holding its last frame 1.6
  seconds past the last word), or the member's own short words over the last
  shot. Words we write make no claim: an offer such as "53% OFF" is only ever
  the member's own words.
  Where the sheet offers it, also `end_card`: an end card, one picture of the
  member's pack, logo and words, held for the video's last 3 s after the last
  word. Offer it only when the sheet you printed lists it (the server switches
  it on, and only for a product with a photo); else a set of it is refused in
  one sentence. It is the default when their ad ends on an offer card, a brand
  slide or a deadline. With `end_card`, the sheet shows the card's rows, each
  only while the card and its layout call for it. `endCardLayout` is one of
  `logo-pack-button` (logo, pack, button: needs no words), `number-stack` (big
  number), `sticker-deal` (deal sticker), `offer-band`, `sale-stack` (sale
  name), `guarantee-row`, `split-panel` or `headline-stack`; it starts on the
  layout the reading of their ad matched, else `logo-pack-button`. The words
  are the member's own, each only for a layout that prints it, and some
  layouts print a word in capitals: `endCardHeadline` (64 characters at most), `endCardOffer` (32),
  `endCardSmallPrint` (32), `endCardSaleName` (28), `endCardGuarantee` (40),
  `endCardButton` (20, `SHOP NOW` with no pick) and `endCardWebAddress` (40,
  the host of the brand's product link with no pick); `endCardButton=none` and
  `endCardWebAddress=none` print none (never "no button"); to leave another word off, clear its
  row (the word none alone is refused there). Latin letters, digits and plain
  punctuation, no double quotes. Never write an offer for the member: an
  offer, a guarantee or a sale is only ever theirs. `number-stack` takes an
  offer with one number first or last ("SAVE 30%", "25% off"), `sticker-deal`
  an offer with one number, `headline-stack` a headline of 3 words or more. A
  layout that lacks the word it needs (the offer, the headline or the
  guarantee) draws the simple card instead (the pack, the logo if the brand
  has one, the button and the web address), and the sheet says so. Never set
  `ending` to "end card" or "endcard" as words: for the card, set `end_card`. Set the ending, the layout and the words in
  one set, in any order:
  `ending=end_card endCardLayout=number-stack endCardOffer="SAVE 30%"`.
  The card is two lines of the price, a few cents each: its picture, drawn on
  the member's Kie key, and a read of every word on it.
  The storyboard draws the card and a check reads it before the stop; status
  and the storyboard show its layout, its words, the check and one note, and
  the member can drop it there (`exodus video drop-card <runId>`), and the
  video then ends on the last word. After the cut, status says whether the
  card is in the video, is the simple card and why, or was left out and why.

The captions keep clear of the person's face, with nothing to set: when the
cut draws captions, the video step finds where the face is in each take
(one look at three frames, a line of the price), and the cut puts
each take's captions in the place `captionPlace` asks for, or the nearest one
clear of the face; never under a headline at the top. When no place is clear,
they sit low with fewer words at a time. A take whose face was not found keeps
its captions where `captionPlace` says.

With several videos, the label says how many and the description each one's
price as printed, never their sum. Each start's `--max-usd`, and each write's
`--people-max-usd`, is that video's own printed "at most", never a sum. "show sheet" prints each saved sheet's rows
(with each person made by number and name, and the one recommended, when the
sheet shows them) and the swipe's dashboard page each prints, whose
Pre-production card on Your version shows the same picks: a change made there
is to this same saved sheet, so read it and its price again. That link with
`&sheet=finish` added (or another section's `id` from `--json`, such as
`captions`) opens the card on that section. A press of "Film it", or a typed
yes to it, is the one yes for all their starts: run step 2 for each. A reply
that only changes a row is not that yes: set it with `exodus
video swipe sheet set <swipeId> notes="<words>"` (free; `<row>=` clears a row),
read the price again, say the change in one line, and ask again. Say a row
marked "no step reads it yet" as saved, not used. The start copies the saved
sheet into the video; a change after it is for the next video.

**Recommended rows.** A row may print `recommended:` and a reason ("why" gives
it): a start with no pick films that value. With no pick, the "How it is
finished" rows and `cardPlace` print `from the kind of ad:` and a start cuts
them so. A value one of them recommends is used only when picked, unless it is
the row's value already (`cardPlace`'s `top` while `hook` is on): `voiceSound`
names it in its reason ("pick it to use it"); `cardPlace`, `music` and
`extraShots` mark it only as `recommended` in `--json` (`music` when their ad
has music, `extraShots` when it cuts to b-roll, which their reasons say). "Let it run" here, said in reply to these
saved sheets and their prices, is the yes to the starts with the sheets as
they stand: set nothing (a size a money limit needs is set before the sheets
are shown, below), since a start with no pick films each row's value as the
sheet prints it. A "let it run" said before them, as in the first message, is
not this yes: the writes went on the yes to step 3's sheet, and the starts
wait for a reply to these. A member's pick wins (the row then reads
`from you:`); `<row>=` clears it, back to the recommended value or default.
`prop=none` holds nothing through the video (it prints
`prop: none (nothing held through the video)`), though a take may still pick
up a small thing for a moment, such as a mug or a drink; `prop=` takes it back
to its default.

`who` is the person filmed: a person made for the swipe, by number
(`who=<n>`), or words in the row's own form, as `who="a white woman in her
30s, grey hoodie"`. A row with no value at all prints "not set": then the
script decides.
**Their look.** When the member wants the person to look like their speaker
("make her look like the woman in their ad", closer to, the same as), the row
is "How close to their speaker" (`basedOn`): `type`, the default (a new person
of their speaker's type), or `look`: new people who also have their speaker's
hair, clothes, nails, skin tone, brows, makeup, freckles and build, read from
their ad in our words, never their face, a name, a tattoo, a scar or a
birthmark. Their age stays the type's. Never write `who` by hand for this.
`exodus video swipe sheet set <swipeId> basedOn=look` with no `--yes` buys
nothing: it prints the price (one read of their speaker's look on the member's
OpenRouter key, then 4 new people and the check of their faces) and the line
that says yes. Ask it as a question whose option carries that price ("Their
look · about $…, at most $…", the table); only on its yes run it with `--yes
--people-max-usd <the most it showed>`, then read the sheet a few minutes
later and show the people made from it. `basedOn=type` goes back, free. When
the row offers only `type`, it says why (no OpenRouter key, a well-known or
named speaker, their ad's video not kept, a read that failed): say that reason
and do not work around it. A sheet with no `basedOn` row has no such choice
for this swipe: say so, and keep `who`. `filmed`, `pose`, `prop`, `moves`,
`place`, `look`, `time`, `placeNote` (how and where it is filmed), `hook`
(take 1's opening action, `off` or a level from 1 to 5, 2 the usual) and
`hookKind` (its kind, `any` or one the row lists) each carry their default's
reason: set one only when the member asks (`time=dusk`, `hook=3`). `notes` end
every take's prompt. With the hook on, the board asks the hook director for
the opening: one text call on the member's model key, which the price names
among what it leaves out. `headline` is the text card at the start: `none`, or
the member's own words for it (one short line; a refusal says what fits). The
screen's price is `exodus video swipe sheet price <swipeId>` (free) at the
sheet's rows, with the most it can cost; the option's description ends with
what it leaves out, shortened (the table's "Film it?" row). "why" gives each
line of the price. A 480p draft, 1080p or the first take only is a row the
member sets (`size=480p`, `size=1080p`, `takes=first`) when the price lists
them; read the price again after a set. 1080p is sharper and each take costs
2.5 times its 720p price; say so, with the price's own 1080p lines, before the
member chooses it. Set it only when the member asks for it, since a start with
no pick films the kind's own size. The first take only is a cheap check of the
method and the size, not of the final person: the whole video after it is a second start,
paid on its own (`takes=all`, then `swipe start <swipeId> --again`), and it
casts the person and draws the pictures again. Say so before that yes.
**A money limit.** When the member gave one ("keep the whole thing under
$15"), hold it before the start: add the people's most when the dry write
printed one (its "At most $… in all"), what the write cost when the limit is
for everything, and the start's "at most" (never its "about": a take filmed
again is paid again), and compare the sum with the limit. The text calls the
price leaves out are in no figure: say so, and leave room for them. Over it,
nothing starts. When a smaller size the price lists fits (its whole video,
every take, and the start does not refuse it), set it before you show the
saved sheets (`exodus video swipe sheet set <swipeId> size=480p`, free), read
the price again, and say on the sheet in one line that it is a 480p draft, the
size that fits their limit: their yes to that sheet is the yes to it. A limit
given after they saw the sheets: name the 480p draft and wait for their yes.
With a money limit and no "at most" printed, the limit cannot be checked: stop
and ask. That smaller size is for a video at the kind's own size. When the
member asked for 1080p and its "at most" does not fit their limit, set nothing
and call nothing a draft: say that 1080p does not fit and ask, naming the next
size down that fits, 720p, else the 480p draft, each with the "at most" the
price printed for it. For example, with a limit for everything: when the
write's cost, the
people's most and 720p's "at most" add up to more than the limit, and the same
sum with 480p's "at most" is under it, set 480p. Every figure in that sum is
the one the CLI printed for this swipe, never one from memory. When no size
fits, stop and ask; when the price lists the first take only (`takes=first`),
you may name it as a smaller thing they can choose, never as the whole video.
The `--max-usd` you start with is the "at most" the price shows, so it is
never above what is left of the member's limit.

**The price before a beta tester's start.** A beta tester's `exodus video
start` without `--yes` starts nothing: it prints what the video will cost (the
server's estimate) and the line that starts it (`--yes --max-usd <that
price>`). Show the member that line word for word, and run it only after they
say yes. If the price changed by then, the start refuses and says the new
price: show that and ask again. An older CLI is told to update first. An
admin's start begins at once, as before.

**A video that needs the member's OK to spend more.** A regular video (not
One-take) keeps the estimate it showed before the start. A scene's first take
does not stop to ask, even past it; when any other take would take the video's cost
past it, the video stops before ordering that take and waits for the member,
often while its cost so far is still under the estimate. At the storyboard,
`exodus video status` says the storyboard's own estimate when it differs from
the one the member started with. When the video waits, `exodus video status`
prints a line that starts "Waiting for you:", with what
the video has cost so far, its estimate, what it wants to film next and
about what that costs, and under it two commands: `exodus video keep-going
<runId>` and `exodus video stop-here <runId>`. That choice is the member's,
never yours: show them that line word for word, and run the command they
pick only after they answer. A money limit they gave you, or a `--max-usd`,
does not answer it for them. Nothing is paid while it waits, and it waits
until they answer. Keep going films on and asks again if it passes the next
whole estimate; a yes films every scene the line named before any other
scene spends it. Keeping a named scene as it is takes it off the line, which
then names the next scene waiting. Stop here orders nothing more: each scene
keeps the clip it has, and a scene with none is named; status says what was
kept, and such a scene is filmed with Try again on the video's page, which
shows its price first.

A write that carried the people's most makes the first people to pick from
(People, step 3). Offer more people, or voices to pick from, only when the
member asks for options. More people are paid on the member's keys: run
`exodus video swipe sheet people <swipeId> --count <n>` first (no `--yes`),
put the price it prints in the option, and after the yes run the line it
prints (`--yes --max-usd <n>`, the most the price said). Do not add
`--wait`: it can wait up to 45 minutes. Read the sheet a few minutes later and
show each person in one line, then the swipe's page with `&sheet=person`. A
sheet with a `voice` row
(there only while the server offers people and voices to pick from) has its
voices listed once by the server after the write (when the member has an
ElevenLabs key), and the row may recommend one and say why: a voice that fits
the person, which may skip a voice the brand's recent swipes already have, so
its videos don't all sound the same. A sheet with no `voice` row has no voices to pick from: say nothing
about them. `exodus video swipe sheet voices <swipeId>` lists them again: one
read of the voice list on the member's ElevenLabs key, and no speech is made,
so it buys nothing. It prints the voices that fit the person, best fit first,
each with its age and accent when known ("Sarah · young · American"), and the
swipe's page, where each sample plays, then "Recommended: <n> (…). <why> A
start with no pick films
it."; after the member's pick, "Recommended: <n> (…). You picked it, so a
start films it." or "… You picked <m>, so a start films your pick."; or why
none is. A voice row with no voice prints "List the voices: exodus video swipe
sheet voices <swipeId>". A pick is a set (`who=<n>`, `voice=<n>`), and the
video is filmed with that person, their face and that voice. If the server
says these choices are not switched on yet, say so and go on with the sheet as
it is.

For each video, in the listed order, run steps 1 and 2; step 3 comes once
every video has started:

1. `exodus video swipe write <breakdownId> --product <id> --mode whole-ad
   --closeness <n> --yes`. A mode set from a note changes the line:
   `hook-only` takes `--closeness` as `whole-ad` does. `their-format` takes
   the member's own script: save it to a file and pass `--script <file>`, with
   no `--closeness` (the CLI refuses one). `new-look` takes `--look <slug>`;
   no command lists the looks a swipe can take, so ask the member for the
   exact look name and never invent one (the writer refuses a look it does not
   make). When step 5 applies, its write line takes the place of this one. The
   write takes four to nine minutes: say so in one line. When it is done, one
   line: the script's opening and what it cost ("show script" gives the
   script, the direction, Kept and Changed). When the member picked a persona
   or a mechanism and step 5 does not apply, add one line: "The persona and
   the mechanism are noted, not used: the video writer does not read them
   yet." For a kind whose write makes people (People, step 3), run the yes
   line the dry write printed (`--yes --people-max-usd <most>`), or `--yes
   --no-people` when the member wants none; a plain `--yes` makes none, and
   says so. With the figure, the write waits up to 5 minutes for the people,
   then prints each by number and name, the swipe's page where their faces
   are, and whom a start with no pick films: the one it recommends, or a new person cast from their speaker's
   type, not one of these (tell the member; set `who=<n>` only on their word;
   never assume one is recommended). When none were made it says so, that
   nothing was paid for them, and how to ask for them (the price first, free).
   After the 5 minutes the write is done: read the sheet a few minutes later.
   The animal, when the script has one, is on the saved sheet's row "The
   animal" a few minutes later, its picture on the swipe's page; a start waits
   for it. For One-take UGC the write may also write our own text card and pick a
   kind of opening (`headline`, `hookKind`, marked recommended); when Changed
   ends "We left out the text card we wrote: …" or "We left out the kind of
   opening we picked: …", tell the member in one line: they may write their
   own card (`headline="<words>"`), set `hookKind` to a kind the row lists, or
   leave it. The write's last line says "Start the video (paid; ask first)":
   the sheet's yes was that ask, so start now, with the line below, not the
   write's own, which leaves out `--one-shot`. For a kind with a saved sheet,
   that ask is the saved sheet's yes instead: start after it. Note the swipe
   id it printed for that video.
2. `exodus video swipe start <swipeId> --one-shot --yes`, without `--one-shot`
   when the member chose to stop at the storyboard, and with `--music` when
   they chose music. For a kind with a saved sheet whose price printed a
   number, add `--max-usd <n>` with the "at most" it showed: a start that can
   now cost more is refused, and nothing is started. With a money limit, start
   only once that "at most" fits what is left of it ("A money limit", above).
   No number printed: no `--max-usd`, and never a guessed one. When the sheet
   has people, the start says first whom it films. Give the member the `Watch
   it:` link in one line, at once. Then go on to the next video.
3. When every video has started, wait on each run in the background with
   `exodus video wait <runId>`, each in its own command, and say one line:
   "Filming <n> videos · I'll tell you when each is delivered or needs you."
   When a wait ends, read `exodus video status <runId>` once and do what it
   prints. The app makes a swiped video's cut ("End: watch and approve"), so
   make no cut of your own. A run that stopped at the storyboard goes to stop
   3, then the end, which asks the final approve. A one-shot video is
   delivered by itself once the app's cut is made, with no final approve,
   unless the film's check against its own sound fails ("End: watch and
   approve").

**A stop that needs the member** (a check found a problem, a held take, a
refused write or start) is two lines and a question, offering only the ways
that `status`, the hold's own sentence or the refusal names: the free look
first, a free way marked "free", a paid way with the price the CLI printed for
it (`sheet price` before a new run with `--again`) or "no printed price". A
new run keeps none of the first start's flags: give `--one-shot` and `--music`
again when the first had them. Its message, as text first (rule 2):

> Stopped for you. <each cost line the stopped step printed, as printed, if any: "It cost $<X> on the member's key."> Say "why"

Its question (`AskUserQuestion`, header "What now?"), its text:

> <what happened, in plain words>. <what is still good>.
> Spent $<X> of about $<Y> (or rule 5's other forms). What now?

Its options: 1. the free look ("Watch take 2 first") 2. a free way on ("Keep
it · free") 3. a paid way on, as the table's "A hold" or "A refused write" row.

**Delivered** is three lines, the money line last:

> Done. <the run page, or the file `pull` wrote>.
> Listen once: <a word `status` flags, or the product's name>.
> Spent $<X> of about $<Y> for the film (or rule 5's other forms); before it, <the last money line's figures, each with whose keys>

With several videos, one line a video: its ad and persona, its `Watch it:`
link and its money, or why it stopped.

**Never start the same swipe twice.** One swipe is one video. A start of a
swipe that already has a video is refused, starts nothing, and names the run:
follow that run with `exodus video status <runId>`. `--again` makes a second,
paid video from the same swipe: use it only when the member asks for a second
video. Before writing again after a write whose wait was cut off, run
`exodus video swipe list`. It lists the newest first, each with when it was
written and its product, and the writes run one at a time, so a row for that
ad and product above the last swipe id you noted (any row for it, when you
noted none), with no run and not marked refused, is that write. Show it with
`exodus video swipe show <swipeId>` and start it instead of writing again. A
row marked refused is that write's refusal: report it as a refused write. When
no such row is there yet, the write may still finish: check again later.

**A refusal or a failed check stops that video only.** The others go on, and
every video is in the report at the end. A refused write prints "The writer
refused:" and its sentence (on an admin key, then "What the checks found:"),
its swipe id, what it cost, "Nothing was started." and "Writing again is paid
too: the same exodus video swipe write line, after the member's yes.". Report
it as a stop that needs the member (above), with the ways on its sentence ends
with.

A refusal for claims reads "Your product sheet doesn't back up …" and names up
to two held lines, each with why in brackets (not found on the sheet, a hedge
kept, the product named next to a line taken out, a shot that shows a result);
more end "and N more (the dashboard lists every one)". The ways on, by how it
ends:

- "If it's true, add the line's own words to your product's description (on
  the dashboard: Library, Materials, Brand info, then the product's Edit),
  then write again." (or "If a line is true, …", "If a spoken line whose claim
  we couldn't find on the sheet is true, …", or the same for "a price or code
  your product sheet doesn't list"): ask the member whether it is true of
  their product. Only if it is, they add its own words there; then, on their
  yes, run the same write line again.
- "Write again." alone: no held line can be backed by the description: on the
  member's yes, run the same write line again.
- "The script we wrote left out …, and at closeness … every beat stays. …":
  the member adds what that beat can say to the product's description, or
  picks closeness 4 or 5, where beats can merge or drop; then write again on
  their yes.
- "Your script says "…", from their ad or a price or code your product sheet
  doesn't list. We never change your words, so take it out, then try again.":
  they take those words out of their own script; write again on their yes.
- Any other sentence: say it as it is, and write again only on their yes.

**Never write around a refusal yourself.** Do not pass the refused script,
its held lines, or lines you wrote, to `--mode their-format --script`. The
way out is the one the refusal ends with, above.

A refused start prints its sentence: report it for that video. When it says
a row of the sheet "holds words it no longer takes" (what the person holds,
for one), nothing was paid: change that row only on the member's word (their
new words, or `prop=none`), then start again on their yes. A one-shot run
whose checks find a problem stops for the member: show what `status` prints
and ask.

### 5. With a persona or a mechanism: the text swipe

The video writer reads no persona and no mechanism. The text swipe does
(`exodus swipe text`, the `swipe` skill's section 4, the same swipe as the
dashboard's Swipe pop-up): it writes the ad's lines again with them in, and
the write then makes those lines the way their ad is made.

**When the path is open.** It runs on the member's own OpenRouter and Genesis
keys, saved on the dashboard, and the server checks them before anything is
paid. `npx @aicopycoders/exodus swipe --help` lists `swipe text` on a CLI that
has it. When the first text swipe refuses with "Missing required key(s)", or
the CLI has no `swipe text`, the path is closed and everything stays as
above: the rows keep "(noted; the video writer does not read it yet)" and
every write is the one "On the yes" gives. Say the refusal's own words once.

**A brand with no primer.** The text swipe writes from the brand primer. Before
the sheet, `npx @aicopycoders/exodus primer show` (free) says whether the
brand has one. With none, don't wait for the swipe to refuse: say it plainly
on the sheet, "Your brand has no primer yet, and the persona and mechanism
are written in from it. Build it first with the `exodus-primer` skill, or I
make these videos with them noted only." With a persona picked and no
mechanism, a third way is open: the swipe with `--no-brand-info`, which swaps
in only the brand's name and still writes the persona in (it never sends a
mechanism). The old Genesis-bot path could run on product text alone; this
one can't, and the member should hear that instead of a refusal.

**Which videos take it.** With the path open, the text swipe writes a video's
lines when all three hold for that video, and "step 5 applies" means that
video:

- The member picked a persona for it, or a mechanism. The primer's lead
  mechanism that "just do it" picks stays noted only.
- How close is any of 1 to 5.
- The write would be `--mode whole-ad`. A note that sets `hook-only`,
  `their-format` or `new-look` keeps that write, and the persona and the
  mechanism stay noted only: the swipe never takes the place of the member's
  own script.

Every other video is made as "On the yes" says, with the persona and the
mechanism noted only.

**On the sheet, when the path is open.**

- On "show sheet" and in "Change something", rows 1 and 2 read "(used through
  the text swipe)" in place of "(noted; …)".
- On "show sheet" and in "Change something", row 3 reads "1 Near-clone, 2
  Close, 3 Reinterpreted, 4 Loose (same skeleton), 5 Inspired (only the
  idea)". These are the `swipe` skill's levels L1 to L5 (its section 2), not
  the dial's: say so when the member asks. A video the swipe does not write
  takes the same number as its `--closeness`.
- The spending option's description adds, when the picks give the swipe any
  video: "Plus a text swipe for each video, on your own OpenRouter and
  Genesis keys, no printed price." When only some videos take it, name them
  ("for videos 1 and 3"). **It buys** on "show sheet" says the same.
- A reply that adds swipes makes the buy bigger, so it is not the yes: a
  persona or a mechanism added where the sheet had none. One persona changed
  for another, with the same count, is not a bigger buy, and nor is how close
  moving.

**For each video the text swipe writes, on the yes:**

1. The ad's lines: the Script part of `exodus video swipe status
   <breakdownId> --full` (free), each line with who says it ("Alex: …").
   Keep each video's files in a folder of its own, `swipes/<slug>/video-<n>/`,
   so no video reads another's lines: save them as `lines.txt`.
2. The swipe, one per video, at that video's level from row 3. It writes from
   the brand primer on the server, under the `swipe` skill's "Security" rules:

   ```bash
   npx @aicopycoders/exodus swipe text --transcript @swipes/<slug>/video-<n>/lines.txt \
     --brand-name "<their brand>" --piece transcript --levels "L<row 3>=1" \
     [--persona "<that video's persona>"] [--mechanism "<the mechanism>"] \
     --direction "Write it for <the product's name>: <its description, cut to its first sentence or two>." --json
   ```

   `--direction` holds at most 1,000 characters, as on the dashboard, and the
   CLI refuses a longer one before anything is paid: keep the product to its
   name and a sentence or two from `exodus video swipe products`, never its
   whole description. The primer already carries the rest of the product's
   facts.

   Run it so the shell's own time limit cannot cut it off (a long timeout, or
   in the background), and wait for its answer. Its `runs[0].swipes[0].copy`
   is the new lines.
3. Save those lines to `swipes/<slug>/video-<n>/swipe.txt`, each with its
   speaker label ("Alex: …"). Drop blank lines. When a line comes back with no
   label: on an ad with one speaker, give it that speaker; on an ad with
   several, stop that video, show the member the lines, and ask who says
   which.
4. `exodus video swipe write <breakdownId> --product <id> --mode their-format --script swipes/<slug>/video-<n>/swipe.txt --yes`.
   No `--closeness`: the CLI refuses it with `their-format`, and the swipe's
   level carried the closeness. The write keeps each line word for word, and
   its cast follows the file's speakers.
5. The check below, then the start, as "On the yes" does.

At level 2 and looser the swipe may give lines to a new speaker named after
the persona, in place of the ad's own; the cast follows the script. Say so in
one line of the report for that video.

**The check is yours.** The write keeps the script's lines as they are and
checks none of their claims, so after each write and before its start, read
every line of the script it prints, and its Direction, against (1) that
video's persona, when one was picked, (2) the mechanism, when one was
picked, and (3) the product's own facts. The facts are only these: the line
`exodus video swipe products` prints for that product, and the product
facts in the brand primer the swipe wrote from (`exodus primer show`). Never the ad's own
claims (they were made for another product), and never the swipe's. A picked
mechanism's own words count as a fact for a line that says only what they
say; a result beyond them needs a product fact.

- The persona is in when the lines speak as that person or to them (their
  situation, what they want). The mechanism is in when the lines name it or
  explain it.
- A line holds only when one of those facts says the same thing. A line that
  goes further does not hold: a result the facts do not name, a bigger
  number, a shorter time, "cures" where the facts say "helps". When you are
  not sure, it does not hold.
- Each of these needs a fact that says it: a health or body result (sleep,
  pain, weight, energy, skin, treating or curing anything), a money result
  (earning, saving), a guarantee or a refund, any number (a percent, a time,
  a count, a price, a rating, how many customers), and a named result (a
  named person's result, a review, a doctor or an expert, a study, an award,
  "the #1").

When a picked persona or mechanism is missing, or a line promises something
the product's facts do not hold (a result, a health benefit, a number), do not
start that video: show the member that line and ask. The other videos go on.
Show each such line with the fact it would need, and offer three ways on:
start it as written, leave that video out, or the member's own words for those
lines, written again with `--mode their-format --script <file>` (a second paid
write, on their word) and checked again. Ask it as step 4's stop that needs
the member. This is the one stop this path adds, and it comes only when the
check finds something. The write may still refuse a name, price or code from
their ad, or a cast the kind of ad cannot take (more speakers than it holds,
or speakers where it takes a narrator only): a refused write stops that video
only, as above. A write whose wait was cut off and is found again with `exodus
video swipe show <swipeId>` (as "On the yes" says) gets this check too, on the
script `show` prints, before its start.

**Run so far.** This path is newly wired: it moved from the Genesis swipe
bot to the dashboard's text swipe (COP-467) and has not yet been run for real
through to a video. Say so when the member asks how well it works.

**A swipe that fails** (the command prints a refusal, or the run ends
"failed") stops that video only. Report it in the command's own words.
Running the swipe again is paid again and needs the member's word. A wait the
command gave up on is not a failure: the swipe goes on, so read it with
`exodus swipe result <runId>`, never by running it again. These count as
failed too: a run with no swipes in it, and lines with no speaker lines in
them.

A refusal before the swipe runs ("Missing required key(s)", "Add your brand
primer first") charges nothing and stops every video the same way: say it
once, and ask whether to fix it and go on, or to make the rest as "On the
yes" says, with the persona and the mechanism noted only.

### A song ad: the Suno Pixar Song

The swipe can make a competitor's song ad (a story one voice sings over acted,
animated pictures) as a Suno Pixar Song for the brand: the brand's lines are
sung, in the Pixar look. Its key is `pixar-song`. It has a saved sheet, so
steps 3 and 4 hold as they do for One-take UGC, in their forms ("How it
talks"), with what this part adds. Only the forms carry over: One-take's
own rows and stops (the person and the voice, how it is filmed, its caption
looks and card place, the ending, the pauses, the hook and take 1's opening
pick with `--opening`, the hard words) are not on this kind's sheet or run; a
song has its own caption row, `songCaptions`. Offer only the rows its sheet
prints and the stops this part names. This road has no song listen stop and no
song master command: `exodus video song`, `song approve` and the provider
quote are the template door's. The run checks the song by itself. A member
meets it in this order: the read, step 3's "Make it?" and the write, then
step 4's "Film it?" with the video and what can be bought before it, the run
waited on in the background, and each stop's "What now?". "After a refusal"
below says what to do when a step is refused.

**Which door, by the member's own words.** An ad named to swipe (a file, a
link, an ad in Exodus, or a pick from step 0) with song, sung, Suno or jingle:
this part, open to every member with Video. A song from the member's own
lines and no ad ("make a Suno song of these lines"): a swipe of their own
words, free, first without `--yes` (it only checks the lines), then with it,
which writes the swipe and prints its id:
`exodus video swipe new --kind pixar-song --product <id> --script lines.txt --yes`
(one plain line for each sung line). It has no read, so nothing on its sheet
is "from their ad"; from the saved sheet on, this part holds as for road 2
below. The dashboard does not open such a swipe yet: set and start it here.
The song's own choices (its saved sheet, the asks below and the price before
the start) may not be switched on for this account yet. Then `swipe new`
writes nothing and answers so in one sentence, which may name the script
door that sings the lines with no sheet: say that sentence, offer only the
way it names, and write nothing else.
A song ad with no ad named and no lines ("make me a Suno song ad for my
product"): the template door's `pixar-song-template` ("From one sentence to a
film"), which needs Templates switched on. When the CLI refuses it, say so
and offer this part with an ad from their swipe library (step 0). Never send
a member on to a door the CLI refused them. An ad named and no song said: the
swipe writes the kind the template read. Never make a song they did not ask
for.

**The read hears a song.** When the song choices are open, the read of a song
ad also listens to it, on your OpenRouter and ElevenLabs keys. The saved sheet can then give their
song's kind of music and who sings it, and on a swipe of their lines its shape
and its parts, each marked "from their ad". The template can still match a
sung ad to another kind, such as Custom. When the member said song, write it
with `--kind pixar-song` whatever the template read; the plan's kind says so in
a few words ("a Suno Pixar Song; the read heard <kind>"). An ad that can't be
made in the Pixar look (a phone video of someone talking to the camera) is
refused before the write is paid, with the kinds it can be made as: tell the
member, and ask for another ad, a sung or an animated one.

**Two roads**, the sheet's two spending options (the table's "The song's
roads"). The CLI prints no price for a write; a write is paid on the member's
model key, also when it is refused.

1. **Their song, the brand's words** (`--mode whole-ad`, how close 1, 2 or
   3; at 4 or 5 the lyric no longer keeps their song's shape). When their
   lines read as a song, the lyric keeps their number of lines (it may leave
   out a few, and says so), each line near its length, and the rhymes; the
   write's `Song:` line says how close it came, as an estimate.
   A long story song for a product with few facts in its description is
   often refused for its claims, and the refusal names the lines.
2. **The member's own lines, made the way their ad is made** (`--mode
   their-format --script <file>`): one plain line for each sung line, no
   speaker names and no `CAST:` block. The write keeps every word, writes
   only the direction, and checks no claim; it does refuse a line that names
   their ad's brand, a price or a code from it. It is quick, and a short song
   makes a cheaper video. Before the write, read each line against the
   product's facts as step 5's check does, and show the member any line that
   needs a fact. Their lines are sung as they wrote them, unless they buy the
   lyric below.

Recommend road 1 when the member wants their ad's song, and road 2 when they
bring lines or want a cheap first try (about 8 lines). When road 1 is refused
for its claims, the ways on are the ones its sentence ends with ("A refusal
for claims", step 4): never road 2 around it, with the refused lines or lines
you wrote ("Never write around a refusal yourself").

**On the sheet of step 3.** Step 3's "Make it?", its slots filled for a song:
the kind is "a Suno Pixar Song" (and "the read heard <kind>" when it heard
another), Script is the road in words (their song, your words, how close; or
your own lines, word for word), Stop is always at the storyboard, before the
paid clips, and Music is "the song is the voice and the music", never a bed.
Its options: 1. the road you recommend (the table's "The song's roads") 2. the
other road, only when the member has lines 3. Change something 4. Stop.
Persona and mechanism stay noted only, and step 5 never applies: its bot
writes lines with speaker names, and this kind is sung by one voice. The
characters are the tool's; characters to pick from are an ask on the saved
sheet, after the write. On the yes, the write:

- Road 1: `exodus video swipe write <breakdownId> --product <id> --mode whole-ad --closeness <n> --kind pixar-song --yes`
- Road 2: `exodus video swipe write <breakdownId> --product <id> --mode their-format --script lines.txt --kind pixar-song --yes`

When it is done, one line: the lyric's opening and what it cost, as printed
("show script" gives the whole lyric, the `Song:` line when there is one, and
what it left out). A refusal is a stop that needs the member (step 4), with
the ways on its sentence names. Each write is a swipe of its own: the sheet,
the price and the start below are those of the swipe id the latest write
printed. A new write of the same ad takes the samples, the characters'
pictures and the picks of the one before that still fit the new lines, at no
cost, so a fix of a few lines usually costs only the write; say the line it
printed about what it took and what it left.

**The saved sheet, read once.** Free: `exodus video swipe sheet <swipeId>`.
Its rows: under Song, `family` (the kind of music), `sound` (that kind's
sounds, each "name, era"), `singer` (the voice: man or woman), `songSample` (a
sample to sing the song from), `songTakes` (pairs of takes to choose from) and
`licence`; on a swipe of their song, `songShape` (its shape, shown only) and
`songParts` (its parts by line, which the song is tagged by); on a swipe of
the member's own lines, `lyricShape` and `lyric`. Under Size, `videoSize`
(480p, the usual size; 720p is sharper at a higher price) and
`songPart` (the whole song at once, or its first part first: named to an admin
only, as below). Then `notes`. Under Look, `filmStyle` (the film style the
pictures and the clips are drawn in): `soft-3d-family-film` (Soft 3D family
film, today's look), recommended, until the member picks another from its
list, each by our name.
Under Animation, `expression`, `movement` and `camera`, each a level of 1 to
5, and `light`, 0 to 5: each is 3, recommended, until the member picks one,
and `<row>=` takes it back to 3. Under the characters' pictures, `cast1`, and `cast2`
and `cast3` once the ask for characters finds more. The last section is Finish. Under Finish,
`songCaptions` (the captions on the sung words: the sung word lit, three
words at a time; line by line; one big word at a time; or none) and
`songEditing` (off: hard cuts only; light: a fade to black into the end
card), each recommended until the member picks one. `songSample` and
`cast1` show from the start, each with the free way to its ask's price. When
it answers that this kind has no sheet, the song choices are not open here
yet: say so, say the CLI then prints no price before the start, offer none of
the asks below, and do not start the video unasked. "show sheet" prints these
rows as `swipe-sheet.md` lays out a song's saved sheet.

Never paste the list of sounds to the member. Before "Film it?", make
your recommendations: each goes in its question's text in a few words, and
its reason on "why" (rule 7). Set the kind of music, the sound and the singer
only on the member's word (a press or a typed answer). The member can change
any row in their answer:

1. The kind of music. A kind of music the row marks "from their ad" is their
   song's: keep it. One marked "from the kind of ad" is only where the kind
   starts, not their ad's: pick the kind of music the product's buyer listens
   to, and the singer that fits, as your recommendation in the sound question
   below, and set them on the member's word, in one line:
   `exodus video swipe sheet set <swipeId> family=<code> singer=<man|woman>`,
   with `<code>` the kind of music's code as the sheet prints it (for Pop,
   `G1` there). Name your pick in the question's text, and why on "why".
   The singer moves the default sound to one that voice sings, and the row
   says why.
2. The sound, the member's own choice. Recommend a sound; one or two others
   of the same kind, each with one reason, are on "why". Prefer a sound whose
   name is one clear kind, such as "Storytelling Boom Bap": in tests a sound
   that blends two kinds ("pop rap") came out as another kind of music every
   time, and a plain one held. When the member picks a blend, say so. Set
   their pick with `exodus video swipe sheet set <swipeId> sound=<code>`. A
   sound the singer does not sing is refused in one sentence that names the
   way: say it. A start is refused while the sound is still the kind's own
   that nobody chose, so that the member chooses it. A sound counts as chosen
   when the row says it is from their ad, when a picked sample set it, or when
   the member set it: then name it in "Film it?"'s text and ask nothing more
   about it. Otherwise ask the sound question below before any video option.
3. The song's shape. Say the shape the sheet shows (`songShape`) by its
   name. On the member's own lines, `lyricShape` is the shape the lyric is
   written in: their ad's when the row says so, else the lyric ask picks one.
   Name it, and set another only on the member's word, before the lyric ask:
   `exodus video swipe sheet set <swipeId> lyricShape=<id>`. Leave `songParts`
   as the read set it unless the member asks to change it.
4. The rest stay as the sheet recommends: the song takes (set `songTakes`
   only when the member asks; more pairs give more takes to keep one in the
   kind picked, for a little more), and the four animation rows at 3 (set
   one only when the member asks for bigger or smaller faces, movement or
   camera, or stronger or softer shadows: a level above or below 3, such as
   `exodus video swipe sheet set <swipeId> movement=4`). The size row holds
   480p, the usual size; 720p is sharper at a higher price (the price says
   both). Set it only on the member's word:
   `exodus video swipe sheet set <swipeId> videoSize=720p`. The Finish rows
   stay as recommended unless the member asks (set `songCaptions` or
   `songEditing` like any row).
5. The licence row: the song is for review, and before the video runs as a
   paid ad they make the song again in their own paid Suno account.
6. The sung words, on a swipe of the member's own lines only. A start is
   refused while their lines are spoken lines: the `lyric` row is not the
   member's (no `lyric=yours`, no `lyric=song`), no lyric was made from them,
   and no line of theirs is a section tag alone, such as "[Chorus]". The
   price says it ("The start would be refused now: Your lines are spoken
   lines"), once the sound is chosen; while it names the sound instead, the
   sheet shows the same three facts. Only then settle this before the sound
   and the video: the lyric ask below, or, on the member's word, their lines
   sung as written: `exodus video swipe sheet set <swipeId> lyric=yours`.
7. The look. `filmStyle` stays as the sheet recommends, today's look, unless
   the member asks for another. Never paste the list of looks into a
   question; "show sheet" lists them. When the member asks: name a few from
   the start of the row's list (it puts the ones up front first), by the
   sheet's names, and say there are more on "show sheet". Recommend one only
   for a reason you can say in a few words, such as the product's buyer or
   how their ad looked in the read. Set it only on the member's word:
   `exodus video swipe sheet set <swipeId> filmStyle=<id>`, with `<id>` the
   look's id as the sheet prints it (for Boxy geometric 3D,
   `boxy-geometric-3d` there); `filmStyle=` takes it back to today's look.
   A look changes how the people, the places and the product's sheet are
   drawn, in the pictures and the clips of a video filmed in calls; a video
   filmed one clip a scene keeps today's look, as the row's "read by" line
   says. It never changes who a character is: a character picked from
   pictures stays that character. A set of it is free, and the price stays
   the same. Characters drawn to pick from keep the look they were drawn in:
   when another look is picked after, the `cast1` row says so, and only a
   new characters ask, paid on its own yes, draws new pictures in it (it
   finds the characters again, so they may differ); so settle the look
   before the characters ask. A look the row does not offer is refused, and
   nothing is saved: its sentence lists the ids the row takes. Never say a
   look is a film's, a studio's or a character's, and never name one for it,
   also when the member names a film ("make it look like <a film>"): say the
   looks the sheet offers by their names, and let the member choose.

The price says before the yes when the start would be refused ("The start
would be refused now:", each with the CLI's command after it). Never offer
the video while the price prints "The start would be refused now:": settle
what it names first.

After each set, say its first line: a set can change or clear a row it did not
name (a new kind of music clears a sound picked), and it says so.

**The price, then one question.** Free: `exodus video swipe sheet price
<swipeId>`, read after your picks. Its spending option is the price at the
sheet's rows, in the CLI's figures (the table's "The song's price"; each size's
price only when they ask), the money line in its question's text; the question
is "Film it?" below. Its description ends with what the price leaves out,
shortened, as the table's row says. "why" gives the rest: each
line of the price, with the keys that pay it and whether it is paid before the
storyboard or after its yes; the price follows the song's length (more lines,
a longer song, more clips). On a video filmed in calls the run draws, before
the storyboard stop, a sheet for each person a video call can send and each
place's views (drawn again with the people its plan puts in the background),
and no scene picture: the price's sheets and places lines say how many and
what they can cost. The at most is what the run is held to without a
press: the start carries it and is refused if the price has passed it, and the
run films each clip, or each video call, at most twice on its own. A Redo the
member presses is paid on its own, outside it, only on a video not filmed in
calls: a video filmed in calls has none, and its price's at most line names no
Redo. What was bought before the start is not in it:
the price says what that cost, apart. With the first part picked, the price is
the first part's. Who pays, on "why" (the sheet's option named the keys): the
song, the pictures and the clips on the member's own Kie key, the song's takes
heard on their ElevenLabs key. The checks and the listens to the song's takes
are paid by Exodus and are not in the price: the price prints them apart, as
one "about" figure with no at most, and no yes carries them. The text calls
on their model key are not in the price and have no number. Read the price
again after any set.

**What can be bought before the start.** For a sung video this replaces step
4's rule on people and voices: these are offered once each, unasked, when
they are worth it to this member, and never bought unasked. `sheet people`
and `sheet voices` are not this kind's: its sheet has no person or voice row.
Three asks are each paid on their own yes, and none is in the video's price;
the fourth, the first part, is a row of the sheet. Each ask is one row of the
table and one option of "Film it?": its label is the price its line without
`--yes` printed. That line is free, sends nothing, and prints the price, about
and at most, and the line that buys it: read it before you offer the ask.
Buy one only on the member's yes to it, with `--yes --max-usd <n>` and the at
most it printed. Give none of them `--wait`: they can take many minutes, so
read the sheet again later.

1. **The lyric** (a swipe of the member's own lines only), worth it when the
   start would be refused for their spoken lines (item 6 above; the table's
   "The song's lyric"): their lines
   written as one, on the member's model key. Free: `exodus video swipe sheet
   lyric <swipeId>`. On their yes:
   `exodus video swipe sheet lyric <swipeId> --yes --max-usd <n>`. It waits
   for the lyric, which can take a few minutes (run it in the background), and
   prints it, its parts and what it left out of their lines: give its opening,
   and the rest on "show script". If the command is cut off or says it does
   not know whether the lyric was written, read the sheet before anything
   else and never run the paid line again: a second yes buys a second lyric. When the `lyric` row
   says the lyric is being written now, its ask is still running: buy
   nothing, wait, read the sheet again later, and ask the member nothing
   twice. It is sung only after
   `exodus video swipe sheet set <swipeId> lyric=song`, which also sets the
   song's parts (the ones the member set on that lyric before, else the
   lyric's own); `lyric=yours` brings their own lines back with the parts
   they had, and keeps the parts set on the lyric for it. The set says when
   it set the parts, and "cleared" only when it cleared them. Samples and
   characters are made from the lines that will be sung, so on the member's
   own lines the sung words are settled first: the lyric set as the script, or
   their lines kept as they are. Offer samples and characters only after that.
2. **Samples of the song**, worth it when the member has not heard the sound,
   picked one that blends two kinds, or can't choose between two or three
   (the table's "The song's samples"):
   the song's opening sung in up to four sounds before the whole song is
   paid, four takes a sound in two pairs, and a third pair for a sound when
   all its takes but at most one were heard as another kind of music; with
   each sound's opening reworded the way its kind of music sings it, the same
   things in the same order; on the member's Kie key, with one text call on
   their model key when the sounds are chosen for them; the listens are on
   their OpenRouter key. The rewording's text calls are on their OpenRouter
   key too, said apart in the price. The price's lines are the server's: read them, never
   say them another way. When the samples are made, their sentence says any
   sound whose opening was sung as written, and any takes the listener could
   not check (hear those yourself): say it. Free: `exodus video swipe sheet samples <swipeId> --count 4` (four
   sounds chosen for them), or with `--sounds` and the codes of the one to
   four sounds they picked. On their yes, the same line with `--yes --max-usd <n>`
   and the at most it printed:
   `exodus video swipe sheet samples <swipeId> --count 4 --yes --max-usd <n>`, or
   `exodus video swipe sheet samples <swipeId> --sounds <code,code> --yes --max-usd <n>`
   for the sounds they picked (never swap one for the other: they buy
   different samples). The yes starts the ask and ends; read the sheet again
   later: the `songSample` row then lists each take (four a sound, numbered
   across its pairs) and what was heard in it, and the sheet ends with the
   swipe's page, where each take plays under Song: give the member that page.
   A swipe of the member's own lines has no page yet: there the takes are
   heard only from the sheet's list. A pick,
   `exodus video swipe sheet set <swipeId> songSample=<n>`, also sets the kind
   of music, the sound and the singer to the take's, and the whole song is
   sung in its style.
3. **Characters to pick from**, worth it when how the main characters look
   matters to the member (the table's "The song's characters"): the ask finds
   the song's one to three main characters in its lines and draws ten pictures
   of each; on the member's Kie key, with one text call on their model key.
   Free: `exodus video swipe sheet cast <swipeId>`. On their yes:
   `exodus video swipe sheet cast <swipeId> --yes --max-usd <n>`. The yes
   starts the ask and ends; read the sheet again later: the rows `cast1` to
   `cast3` then name each character and list its pictures by number, and the
   sheet ends with the swipe's page, where the pictures are seen under
   Characters: give the member that page (a swipe of the member's own lines
   has none yet). A pick,
   `exodus video swipe sheet set <swipeId> cast1=<n>` (`cast2`, `cast3` for
   the others): the video draws that character from that picture, never as a
   new figure.
4. **The first part**, a row and not an ask: a cheaper first look at the
   song's opening before the whole video is filmed. Only an admin can start
   one today: offer it only when `exodus brand list` prints `Role: admin` for
   this key, and to anyone else do not mention it. Offer it in words, once,
   with what it is for, in the question's "Also" line. Only when the member
   says they want it, set
   `exodus video swipe sheet set <swipeId> songPart=first` and read the price
   again: it is then the first part's, and it says the whole video's too, the
   first yes's checks apart, and that this video in all never costs more than
   the whole video's at most.
   Show the member those figures, the first part's about and at most and the
   whole video's, and ask the one yes again: a reply such as "yes, with the
   first part" asks for the first part and is never the yes for the start.
   Its option is then the table's "The song's first part". The run then stops
   after the first part for the rest's price and a second yes.
   When the member does not go on with it, set `songPart=whole` before any
   start.

**One message, then one answer.** Ask nothing before this message but what
the write needed. It is step 4's "Film it?" for this kind, sent as one reply,
its message as text first (rule 2):

> Song written: <n> lines, <their song, your words | your own lines>. For review only: a paid ad needs the song made again in your own paid Suno account. Say "show sheet", "show script" or "why"

Its question is step 4's "Film it?" (the same header), its text:

> It opens: "<the first sung line>". Music: <kind of music>, <sound>, sung by a <man | woman> · Size <size> · <the whole song | the first part first> (the part only to an admin)
> Also: <each other ask worth it, or the first part to an admin, by name with its label's price> (only when there is one)
> Spent so far: $<X> on your OpenRouter and ElevenLabs keys for reading their ad, $<W> on your other keys (the write and each ask, as printed; the text calls on your model key: not printed). Film it?

Its options: 1. the video, as the table's "The song's price" row (with the first part set, "The song's first part") 2. the ask most worth it now, as its table row, or "Show me the lyric and the sheet" when none is 3. Change something: the kind of music, the sound, the singer, the size, the look 4. Stop.

A song of the member's own lines with no ad (`swipe new`) had no read of an
ad: its money line leaves out "on your OpenRouter and ElevenLabs keys for reading their ad" and
starts "Spent so far: $<W> on your keys".

The asks go in the order of the list above, one an option. On the member's
own lines the start would be refused for (item 6 above), the sung words come
first, before the video is offered: the same form with no video
option, where the lyric is that option (and, to an
admin, the first part goes in the "Also" line), its other options "Sing my
lines as written · free" (the `lyric=yours` set above, on that press only),
Change something and Stop; samples, characters and the video come in
a later "Film it?", once the sung words are settled. When the start would not
be refused for their lines, offer no lyric: their lines are the sung words,
and samples and characters go in this one. Then the sound, when it is not
chosen yet (item 2 above): the same form with no video option, its text the
kind of music and the sound you recommend in a few words, the reason on
"why", and the money line last; its options "Use <the sound> · free" (the
sets above, on that press only; "(Recommended)" only for a real reason), the
samples ask as its table row, Change something (the member names a kind of
music or a sound: set it on that word, then read the price again) and Stop.
A sample picked sets the sound; then "Film it?". Then wait. The yes is as "What a yes is" says.
A press of an ask, or a typed yes to it, buys that ask alone. An ask named only in the "Also" line is no option: when the member
types it, ask it as its own question, its option with the price it printed,
and "Stop". To "yes to all" or "all of them", list the asks you offered with
their prices once more and ask which. A reply that only changes a row is not
the yes: set it, say its first line, read the price again and ask again.
After an ask is bought and its pick set, read the price again, say what
changed and the new price in one line, and send "Film it?" again, with the
next ask worth it as its option. On a press of the video, or a typed yes to
it, run `exodus video swipe start <swipeId> --yes --max-usd <n>` with its
label's at most. Never `--one-shot`: that run does not stop at the
storyboard, so a heads-up that the song came out as another kind of music
reaches the member only after the clips are paid, and it delivers its own cut
with no look first; and a first part in one go is refused. Never `--music`.
Give the member the `Watch it:` link in one line, at once.

**Let it run.** When the member lets it run, keep each row the sheet
recommends. The sound is still theirs to choose, and so are the sung words.
When the sound is not chosen yet, ask the sound question first, with the
kind of music you recommend for the buyer in it and no samples option; on the
member's own lines the start would be refused for, ask the sung words before
it, as above. Film the whole
song and stop at the storyboard. List no paid ask and buy none: "just do it"
means the same. Send "Film it?" once, its only spending option the video, and
ask its yes: letting it run never skips that yes, never adds `--one-shot` and
never picks the first part.

**The wait.** After the start, wait on the run in the background with
`exodus video wait <runId>` and say one line: "Making the song and the
storyboard · I'll tell you when it needs you." When the wait ends, read
`exodus video status <runId>` once and do what it prints. Never promise the
member a listen of the song before its pictures.

**The run's stops.** A stop that needs the member is step 4's "What now?" (the
same header): its message "Stopped for you." with each cost line the step
printed and "why"; its question's text what happened, what is still good, and
the money line; its options the free look first, a free way on marked "free",
and the paid way on with its table row's label. The song's ways on:

- **A stop at the plan.** The run first plans one scene for each sung line.
  When it can't (each sung line its own scene, in order; no more new
  characters than the song has lines; every character picked from pictures
  kept), it stops there, before any clip, and status says why. Say
  it. The way on is a new video from the same swipe, paid again (the table's
  "A song's stop"); what was picked on the sheet stays. When it asks for more
  sung lines, that is a new write.
- **The song** is made and checked by the run itself before the storyboard
  stop (after the
  yes at the storyboard when the storyboard is held for a review first). A
  take that sings every line is kept; else the take that sang the most, when
  it sang at least 85% of the lines, and status names the lines it missed:
  say them. Under that the run stops at its song and no clip is made; the
  song, and any sheet or place drawn by then, is paid.
  Say what status says. The way on is a new video from the same swipe:
  another sound or more pairs, each set only on the member's word (free sets), the price read again, and a new
  "Film it?" whose video option carries its new at most
  (`exodus video swipe show <swipeId>` says whether that start needs `--again`).
- **The storyboard**, its pictures drawn: stop 3. When status prints a
  heads-up that the song came out as another kind of music than the sheet's,
  or the lines a kept take missed (on a member's key, status and their
  `exodus video storyboard` print it as "Heads-up:"), read the member its
  sentence first. On a
  video filmed in calls no scene picture is drawn: status names the pictures
  each call is filmed from (the people's sheets, the places' views) and the
  video's page where they are seen, the member's `exodus video storyboard`
  shows the scenes' lines, and neither offers a redo: give the member that
  page. Approve buys the clips, or the video
  calls (with the first
  part, its clips only), the expensive part, inside the price they said yes
  to; stopping leaves the song and the pictures paid; a new video with another
  sound is paid again. Once the song is made, its lines can no longer change.
  On a storyboard held for a review the song is not made yet: say it comes
  after this yes, and so does any heads-up about it. A video draws at most the
  places its price covered, fewer for a short lyric, the ones in the most
  lines first; a place past them gets no picture of its own, and its sentence
  says so: say it.
- **The first part's stop** (with `songPart=first`). After the storyboard's
  yes the run films the first part and stops. `exodus video status <runId>`
  then prints its clips, the video's page, whether a rough cut with the song
  under them was made, the rest's price (about and at most) and the line that
  makes the rest. The dashboard does not show that rough cut or this stop yet:
  never tell the member the page plays it. Its "What now?": the text says the
  first part is made, the rest's about and at most as the stop printed them,
  and that this video in all never costs more than the whole video's at most
  the price showed before the start; its options: 1. "Look at the first part"
  (the page the stop printed, free) 2. "Not now · free" (it buys nothing more, and the video waits)
  3. the rest, as the table's "The first part's stop" row 4. a clip's redo,
  as that row, when the member names a clip and the stop printed a
  `Redo a clip:` line. On their yes to the rest run
  `exodus video approve <runId> --max-usd <n>` with the at most the stop
  printed: the rest is refused if it now costs more. A clip redo at this stop
  is a paid press the CLI prints no price for: say so, and wait for their yes.
  A video filmed in calls prints no redo line and gets no option 4: its stop
  says a clip can't be filmed again on its own; when a clip of its first part
  was not made, it prints no rest either, and the way on is a new video (the
  table's "A song's stop").
- **A stop for length.** A run can also stop in one sentence when its
  song or its board is longer than the price covered. Say it, and what it
  says was paid. The way on is "A song's stop".
- **The clips.** No clip is filmed more than twice on its own, and no
  automatic redo runs; a clip may say its take was kept with a fault. A Redo
  is a new press, paid on its own; a video filmed in calls has none (below).
- **A video filmed in calls** (one clip for every one to three sung lines,
  from the pictures of its people and places): no scene's clip or picture is
  made again on its own, and a call the video service refused or could not
  make is sent once more as it was, never a third time. Its
  storyboard offers no picture redo, and a hold of its cut offers no scene
  made again. A run whose clips can no longer be
  filmed as calls, or whose saved price could not be read, stops before any
  clip in one sentence that says what was paid. The way on is a new video,
  which makes the whole ad again at its own price, shown before its yes (the
  table's "A song's stop"). The cut fits each call's clip to its lines
  ("Cutting the ad").
- **The finish.** A sung video ends 3.5 s after its last sung word (or
  where the song ends, when that is sooner), and, with the brand's pack photo,
  its last 4 s (at most half the film) are the end card, the song playing on
  under it; its captions and its move into the card are
  the Finish rows'. That is the app's cut: a cut of the pulled pieces draws
  none of it.
- **The end** is "End: watch and approve". Say the licence row again before
  the approve. Delivered is step 4's three lines, its second line the
  licence's: before it runs as a paid ad, the song is made again in their own
  paid Suno account.

**After a refusal.** Say the sentence the CLI prints, then the way on it
names. Never promise a try the code does not have. The ways on, each refusal
in one line:

- An ask's line with `--yes` and no `--max-usd`: nothing was sent. Run it
  without `--yes`, read the price, and ask.
- An ask's yes under its price now: nothing was bought. Read the price again,
  show it, and ask again.
- An ask while one of its kind is being made: wait until it is made, read the
  sheet, and ask again only on the member's word.
- Samples past what this swipe may spend on them: ask for fewer sounds.
- The samples asks used up: on the member's word, pick one of the samples made, or set the sound.
- The asks for characters used up, or past what they may spend: pick one of
  the pictures made, or let the video draw its own cast.
- The lyric asks used up (three a swipe, no sum): keep the lyric made, or
  their own lines.
- A lyric asked for while it is the swipe's script: set `lyric=yours` first,
  then ask again on the member's word.
- A missing key: the member adds it in Settings → Keys, then asks again; for
  samples whose missing key is the model key, name the sounds instead.
- An ask that ended with nothing to pick says what it cost. Asking again is
  paid again and needs the member's word. When samples chosen for the member
  found no sound to sing, name one to four sounds with `--sounds`.
- A set refused: its sentence says what the row takes. A sample of another
  sound or singer than the rows above: set `songSample=<n>` alone.
- No price for the video: say its sentence, and do not start.
- The start refused because the song's sound is not chosen yet: ask the sound question above; on the member's word, pick one of the samples (`songSample=<n>`) or set the sound (`sound=<code>`), as the CLI's next line says; then read the price again and ask a new yes.
- The start refused because the member's lines are spoken lines with no lyric made: the lyric ask (its price first), or, on their word, `lyric=yours` to sing them as written; then read the price again and ask a new yes.
- The start refused because it can now cost more than its at most: read the
  price again, show it, and ask a new yes.
- The start of a first part refused because the member is not an admin: set
  `songPart=whole`, read the price again, and ask again.
- The start refused because the swipe already has a video: follow that run;
  a second video only with `--again`, on the member's yes to a second video.
- A change of the storyboard at its stop refused because its places, or a
  sheet, were already drawn as many times as the price covers: nothing was
  drawn. Approve it as it is, or a new video to change it; never the same
  change again.
- The rest's approve with no `--max-usd`: run the line the stop printed.
- The rest refused because it now costs more: read
  `exodus video status <runId>` again and ask a yes to the new figure.
- The rest's price can't be worked out: the rest can't be made from this
  video; the way on is a new video.
- A scene's clip or picture asked for again on a video filmed in calls: it
  can't be made again on its own; the way on is a new video.
- A stop of the run (at the plan, the song with no take that sang at least
  85% of its lines, a stop for length, a first part whose song timing is unknown, a video
  that can no longer be filmed as calls or whose saved price could not be
  read): a new video from the same swipe, paid again; a change the sentence
  names (a faster kind of music, fewer or more lines, fewer characters) is
  said with it, and fewer or more lines is a new write.

**Not built: never offer it.** An end card of the member's own design, a flash at the song's turn, or a move into the end card other than the Finish rows'.
Hook only makes no short song: never offer it. Never `--style` on its start:
this kind is started in its own look, and a start with another is refused;
another look is the `filmStyle` row (item 7 above), set before the start.

### Step by step: a yes before each paid step

For a member who asks for stops: the steps above, with one question before
each of the four paid steps (the read of an ad, its template, the write, the
start) in place of one yes for all. Run each one first without `--yes` (it
sends nothing), put what it prints in the option (the table's "Step by step"
row), and run the same line with `--yes` only after their yes.

1. **Get the ad.** Step 1's breakdown line for one ad, first without `--yes`,
   then asked ("without asking" does not hold here): a video file, a link
   (Meta Ad Library, TikTok, Instagram or YouTube), or a video ad in the
   brand's swipe library by the id that `exodus video swipe find` prints
   (free). Then show the shot list and the script (`status --full`, free), so
   the member can say whether Exodus read their ad right. In "How it is
   filmed", every line but Measured, Cuts and Words is the video model's
   reading by eye, often wrong (the camera height was right 2 times in 9 in
   Exodus's checks): say those as what Exodus thinks it saw. Cuts counts jump
   cuts the model saw too; Measured does not prove the phone was put down.
2. **The template.** Step 1's template line, first without `--yes`, then
   asked. Show the kind, the look, why, and the "Also fits their ad: …" line
   when it prints one (the One-take UGC row of step 3). The swipe writes the
   kind it was matched to, or another named with `--kind` on the member's yes.
   For a kind this ad can't be made as (step 3's "The kind of ad"), stop here
   and make the video from that format with the ad's words ("From one sentence
   to a film"); a song ad is the exception ("A song ad: the Suno Pixar Song").
3. **The choices**, as questions: the product, what to swipe (`--mode`, as
   step 4's write line says) and how close (`--closeness`, 2 if left off).
4. **The write.** Step 4's write line: its people's price goes in the option
   when the line without `--yes` prints one, and their yes line is the one it
   prints.
5. **The start.** `exodus video swipe start <swipeId>` buys the storyboard and
   its pictures; the voices and clips wait for the storyboard's yes. With
   `--one-shot` it buys the whole video with no stop: ask before passing it.
   `--style <look>` changes the look, `--music` adds a music bed, and `--wait`
   waits until the run needs the member. `--title "<name>"` names the ad, for
   admins only: a beta tester leaves it off, or the CLI refuses it with one
   sentence naming it. For a kind with a saved sheet, its question (step 4) is
   the start's question, with the `--max-usd <n>` the line printed.
6. **Then** stop 3 (the storyboard) and the end, as above.

### Every swipe command

```operator-guide
exodus video swipe --file <ad.mp4> | --url <link> | --ad <swipeAdId> [--yes] [--wait]
                                                          break the ad down (member's OpenRouter + ElevenLabs keys); one read before costs nothing
exodus video swipe status <breakdownId> [--wait] [--full] where the breakdown stands; --full: shots, script, cast, filming
exodus video swipe template <breakdownId> [--yes]         the kind of ad and look it matched (member's key)
exodus video swipe products                               the brand's products and their ids
exodus video swipe write <breakdownId> --product <id> [--mode <mode>] [--closeness <step>] [--look <slug>] [--script <file>] [--kind <kind>] [--yes [--people-max-usd <n>]] [--no-people]
                                                          the brand's version (member's key); without --yes, its people's price
exodus video swipe show <swipeId>                         one swipe again
exodus video swipe list                                   the brand's newest swipes, when written, product, a refusal's cost
exodus video swipe find [--brand "<name>"] [--limit <n>]  video ads in the swipe library to offer as options (free); no kind, no results
exodus video swipe start <swipeId> [--style <look>] [--title "<name>"] [--music] [--one-shot] [--again] [--max-usd <n>] [--yes] [--wait]
                                                          the run on the kind the swipe wrote; --again: a second, paid video
exodus video swipe sheet <swipeId>                        the saved sheet the server keeps for a swipe (free)
exodus video swipe sheet set <swipeId> <row>=<value> ...  change rows of the saved sheet, all or none; <row>= clears one (free)
exodus video swipe sheet set <swipeId> basedOn=look --yes --people-max-usd <n>
                                                          their look: run it first without --yes for its price
exodus video swipe sheet price <swipeId>                  the video's price at the saved sheet's rows and at each size and takes (free)
exodus video swipe sheet people <swipeId> [--count <n>] [--yes --max-usd <n>]
                                                          new people to pick from (member's keys; the price first); who=<n> picks one
exodus video swipe sheet voices <swipeId>                 the voices that fit the person, best fit first, each with its
                                                          age and accent when known, the one the row recommends, if
                                                          any, and the page where the samples play: one read of the
                                                          voice list on the member's ElevenLabs key, no speech;
                                                          voice=<n> picks one
exodus video swipe sheet lyric <swipeId> [--yes --max-usd <n>]
                                                          a sung video of the member's own lines: those lines
                                                          written as a song (paid, the price first, on their
                                                          model key); lyric=song sings it
exodus video swipe sheet samples <swipeId> [--sounds <code,...> | --count <n>] [--yes --max-usd <n>]
                                                          a sung video: its opening sung in up to 4 sounds,
                                                          four takes a sound in two pairs
                                                          (paid, the price first, on their Kie key, a text call
                                                          on their model key when chosen for them; the listens
                                                          on their OpenRouter key); songSample=<n> picks a take
exodus video swipe sheet cast <swipeId> [--yes --max-usd <n>]
                                                          a sung video: its main characters, ten pictures each
                                                          (paid, the price first, on their Kie key and a text
                                                          call on their model key); cast1=<n> picks a picture
exodus video swipe run --sheet <file> [--status] [--persona <name>] [--yes] [--retry-refused] [--wait]   every video of a sheet saved as a JSON file
```

## Before anything

- `npx @aicopycoders/exodus video --help` and `workflow --help` are the
  authoritative flag lists. The `video` verb is hidden from the top-level
  `--help` because most members can't use it; that is expected, not a broken
  install.
- **Who can use video.** Admins get everything in this file. A beta tester
  (video switched on for their dashboard user) gets a smaller set on their own
  brands, listed under "Beta testers" below. Two refusals:
  - "video isn't enabled for this key", from a `video` verb, has three causes
    the CLI cannot tell apart: the run id does not exist on this brand, the
    command is admin-only, or video isn't switched on for this user. Check the
    id first, then check the command against "Beta testers".
  - "Video workflows aren't available on your account. Ask an admin if you need
    video.", from `workflow run`, is unambiguous. `startRun` refuses any graph
    containing a video node for a non-admin, beta testers included. A beta
    tester starts with `exodus video start` instead.

  No flag or retry fixes either one.

## Beta testers

A beta tester's key gets the same video the dashboard's Video page makes, and
never how it is made. Every answer to them says `"view": "customer"`, and the
CLI words it the way the run page does. On their own brands they can:

- `video start --script <file> --conceit <key> --style <slug>` with
  `--direction`, `--frame`, `--pacing`, `--music`, `--one-shot`, `--review-storyboard`, `--stop-at-script`, `--rewrite-to-fit` and `--wait`. Any other start
  flag is refused with one sentence naming it. The answer is the run id and the
  link to the video's page, plus what the server did to the script: laid a
  plain transcript out, or wrote a script from a description (see "The script
  file"). `--stop-at-script` prints that script and starts nothing.
- `video status <runId>`: where the video is, in plain words (waiting in line,
  planning, drawing, storyboard ready for review, filming, ready with its page,
  held for a scene they must make again or keep as it is, or stopped and why).
  `--json` prints the server's answer as it came; a held video says
  `"stage": "failed"` with the held scenes in `cutHolds`, and a newer server
  also sends `cutHeldScenes` (each held scene's number and its sentence).
- `video wait <runId>`: reads the video until it stops for them, is ready
  or stops, then prints where it stands and its page.
- `video storyboard <runId>`: each scene's line and whether its picture is
  drawn, while the storyboard waits for review. The pictures are on the
  video's page.
- `video approve <runId>`: approves the storyboard. At an audition stop,
  `video approve <runId> --audition <digest>` accepts the audition clips, and
  plain `video approve <runId>` pays for another try of the failed audition
  takes ("The audition stop"). When their finished video waits for them
  ("finish it"), `video approve <runId>` finishes it, as "End: watch and
  approve" says. Nothing else.
- `video voices <runId>`: who speaks, their current voice, and the voices on
  the tester's own ElevenLabs account. `--set <character>=<voiceId>` picks one,
  until the storyboard is approved.
- `video retry-frame <runId> --scene <n>`: redraws one scene's picture while
  the storyboard waits. No `--node`; the server finds the step.
- `video pull <runId> --out <dir>`: the finished video (`video.<ext>`) once
  it is ready (until then it says "The finished video isn't ready yet, so
  only the scene pieces came down."), each
  scene's clip (`scene-NN.<ext>`) and voice (`scene-NN.voice.<ext>`), and the
  music (`music.<ext>`), with a `manifest.json` holding only `runId`,
  `pulledAt`, `dashboardUrl`, `scenes` (`index`, `clip`, `voice`), `music` and
  `video`. A file that did not download is `null` there. Nothing else in "The
  handover" below applies to them.
- `video upload <runId> --file <cut>`: attaches their cut and prints the page
  to watch it on.
- `video keep <runId> --scene <n>`: keeps a held scene's clip as it is, as
  "Use scene N as-is" on the video's page does, after their yes. It orders
  nothing; keeping the last held scene starts the cut. `status`, `wait` and a
  refused `approve` name every scene waiting on the member, each with what a
  check found, even while other scenes still film ("These scenes need you
  before your video can be finished:", `waitingScenes` in `--json`). Show
  those lines word for word: keep a scene only on their yes, and a remake is
  Try again on the video's page, which shows its price first.
- `video swipe`: all of "Swiping a video ad" except `swipe start --title`,
  which is refused with one sentence naming it. The run it starts answers the
  way start's does.

Admin-only, answered "video isn't enabled for this key" (or, for retry-clip and
revoice, a sentence saying they are for admins): `director`,
`status --rejected-draft`, `retry-clip`, `revoice`, `broll`, and the start flags
`--video-model`, `--voice`, `--voice-path` and `--director`.
`--broll` works for whoever B-roll is switched on for, beta testers included,
but nothing open to them changes the shots the app plans (see "B-roll").
- Other failures: `npx @aicopycoders/exodus doctor` first, then follow what it prints.
- `ffprobe` on the PATH lets `upload` read the cut's length by itself. Without
  it, `upload` falls back to parsing an MP4's own header, and for anything else
  you must pass `--duration <sec>`. Editing tools have their own requirements on
  top of that — the bundled script needs a full `ffmpeg` with `libx264` and
  exits 2 if it is missing.
- The brand matters. A workflow belongs to one brand, so `exodus workflow list`
  shows the active brand's only. Wrong list means wrong brand; `exodus brand use
  <slug>`.

## The loop

Run each line as `npx @aicopycoders/exodus …`; `exodus` below is shorthand.

**Starting a run.** The workflow is already saved in the brand — find it and
read what it wants before you run it, because the script's input field is named
by the workflow, not by this skill.

```operator-guide
exodus workflow list                                      the brand's workflows
exodus workflow describe <workflowId|name>                what inputs it needs
exodus workflow run <workflowId|name> --input <field>=@script.txt --wait
                                                          start, stop at the storyboard gate
exodus workflow run <workflowId|name> --input <field>=@script.txt --voices @voices.json --wait
                                                          same, with the brand's voices already chosen
exodus workflow run <workflowId|name> --input <field>=@script.txt --voice-treatment @voice-treatment.json --wait
                                                          same, with the video model speaking voices you WROTE
exodus video status <runId>                               where it is, per scene
exodus video checks <runId>                               how many checks ran on the video and how many
                                                          passed, and what is wrong, kept, fixed or noted, in
                                                          plain words; a record only
exodus video wait <runId>                                 waits until the run stops for the member, fails or is
                                                          delivered (up to an hour), through the app's cut, and
                                                          prints where the run stopped and the next step, as the
                                                          first lines of `status` do; a server that stops
                                                          answering ends it with exit 2, and the run goes on
exodus video start --script <file> --conceit <kind> --style <look> [--direction "…"] [--frame pov] [--pacing <jump-cuts|long-take|montage>] [--voice-path <path>] [--video-model <id>] [--voice native] [--music] [--broll] [--one-shot] [--director] [--stop-at-script] [--rewrite-to-fit] [--wait]
                                                          start from a script and the kinds the server offers.
                                                          The file can be a plain transcript, a draft or a
                                                          description: the server tidies it (see "The script
                                                          file"). --stop-at-script prints the tidied or
                                                          written script and starts nothing.
                                                          No music bed unless you pass --music.
                                                          --broll cuts away to B-roll shots, for
                                                          accounts with B-roll switched on. At the
                                                          storyboard, `video broll` adds, moves or
                                                          removes a shot (see "Reading the storyboard
                                                          gate").
                                                          --frame pov (conversation conceits) and --pacing
                                                          (presenter conceits) change the shots; a conceit
                                                          that can't follow one refuses it.
                                                          It stops at the storyboard for the user's yes
                                                          (Guided, the default). --one-shot makes the
                                                          whole video: the app approves its own storyboard
                                                          when its checks pass and goes straight on to the
                                                          clips, which is the part that costs. It stops
                                                          then only when a check finds a problem, and says
                                                          why. --review-storyboard is the default and
                                                          changes nothing.
                                                          Each conceit has its own video model and voice;
                                                          --video-model / --voice override them for one run.
                                                          --director turns the trial director on (admins only)
exodus video director <runId> on|off|follow               the trial director for one run (admins only);
                                                          follow = the brand's own setting. status shows
                                                          what it is doing and its last three notes
```

**Door 2: the saved template sheet.** `video template` reads and edits the same
server-saved draft as the dashboard's template door. It is separate from
`video swipe` and from the top-level `exodus template` creative-suite command.
List the templates, create or recover a sheet, fill its rows, then read the price.
All lines below accept `--json`; reads and saved-row changes cost nothing.

```operator-guide
exodus video template list                                the templates this account can use
exodus video template sheet list                          this member's saved drafts in the active brand
exodus video template sheet create <templateId> [--draft-id <UUID>] [--dry-run]
                                                          make a draft; the same draft id recovers the same sheet
exodus video template sheet get <sheetId>                  rows, values, sources, reasons, options and revision
exodus video template sheet set <sheetId> <row>=<value> ... [--values <file.json>] [--revision <n>] [--dry-run]
                                                          save rows together; --values is a JSON object keyed by row id
exodus video template sheet clear <sheetId> <row> ... [--revision <n>] [--dry-run]
                                                          remove explicit picks and resolve their defaults again
exodus video template price <sheetId> [--phase <script|production>] [--operation <write|rewrite|reapprove>]
                                                          free price for these saved rows; production is the default;
                                                          the script phase needs its operation
exodus video template script <sheetId> --operation <write|rewrite|reapprove> [--yes --max-usd <n>] [--dry-run]
                                                          quote first; only --yes with a cap authorizes the operation
exodus video template start <sheetId> [--yes --max-usd <n>] [--attempt-id <UUID>] [--request-id <UUID>] [--wait] [--dry-run]
                                                          quote first; start freezes the choices for this video;
                                                          later sheet edits apply to the next video
exodus video template review <runId>                       current checkpoint, cast, board, media and exports
exodus video template select-person <runId> <personId> [--dry-run]
                                                          pick a person at the current held checkpoint
exodus video template approve <runId> --checkpoint <ID> [--dry-run]
                                                          approve the exact checkpoint returned by review
exodus video template redo-picture <runId> <pictureId> [--note "<text>"] [--yes --max-usd <n>] [--dry-run]
                                                          read the current held picture's redo price before buying it
```

Use row ids and options from `sheet get`. Numbers stay numbers (UGC `hook=4`
sets action strength, not the number of hook drafts); arrays and objects can be
passed as JSON in `--values`, including pronunciation maps and song controls.
Set and clear read the current revision when `--revision` is omitted. A revision
conflict is a hold, not permission to overwrite someone else's newer choice.

Without `--yes`, script, start and redo-picture only read the current sheet or
review and its price, then print the proposed operation and next command.
`--dry-run` wins even alongside `--yes`: no preparation, paid action, run or
provider request is made. For create, set and clear it is a local preview only,
not a save or full server validation. For select-person and approve it previews
the decision without submitting it.

Show the member the phase, estimate, maximum, exclusions and holds before asking
for a yes. An unknown estimate is not free; an unpriced or held operation cannot
start. After their yes, use `--yes --max-usd <n>` on script, start or redo-picture.
`--max-usd` is the exact cap the member accepts, at most the quote's maximum: a
cap above the maximum is refused and nothing starts. A cap below the maximum is
accepted, but the run may stop before the script or storyboard is finished, and
it is never topped up; say so to the member before they pick a lower cap.
If a write response is lost, read the sheet or review back before submitting
anything again. Keep the returned dashboard link and give it to the member.

**Starting from a template.** The Golden Six start here; "From one sentence to
a film" walks them. Each paid template phase, the script and then the
storyboard, is quoted first: run the line with `--quote-preparation --json`,
give the member `maximumUsd`, and run it again with `--authorize-preparation
<saved-quote.json>` in its place only on their yes. A template line with
neither is refused, and nothing is spent. The template flags, as `exodus video
--help` prints them:

```operator-guide
  exodus video start --script <file> --conceit <kind> --style <look> [--direction "<note>"] [--frame pov] [--pacing <jump-cuts|long-take|montage>] [--voice-path <path>] [--video-model <id>] [--voice <native|voice-first>] [--source-record <file.json>] [--adaptation-plan <file|original>] [--music] [--broll] [--one-shot] [--director] [--yes --max-usd <n>] [--wait] [--json]
    Template starts also accept: [--requested-seconds <seconds>] [--pictures-per-scene <1|3>] [--product <brandProductId>] [--elements <json|@file>] [--voices <json|@file>] [--resume-script <saved-stop-response.json>]
    With --describe: [--product-context <text>] [--audience <text>] [--offer <text>] [--mechanism <text>]
  exodus video start --input-options [--conceit <template>] [--voice <native|voice-first>] [--voice-path <path>] [--video-model <id>] [--json]

  --describe          Template: explicitly write from the brief in --script.
                       Review the returned script before preparing a storyboard.
                       Cannot be combined with --adapt or --resume-script
  --adapt <intent>    Template: adapt the exact pasted text in --script to the
                       selected structure. State what may change; no new claims,
                       identities or consent are inferred. Review original and
                       changed text before continuing. Not --adaptation-plan
  --keep-original     With --adapt, intentionally review the exact original
                       instead of generating changes. Guards and billable checks
                       still require a quote; no adaptation is claimed
  --quote-preparation  Request only the current script or storyboard phase quote.
                       No writer/audio/image/video work. Save --json and review
                       estimatedUsd (approximate), maximumUsd (phase bound), scope
                       and expiry; this is not a whole-video price
  --authorize-preparation <saved-quote.json>
                       Explicitly accept that quote's maximumUsd for its exact
                       phase/input. Never upgrades input Automatic to paid consent.
                       Keep the same file for recovery; no silent new quote/retry
  --stop-at-script     Print the script the run would start on, and start no
                       storyboard/video run (start, with --conceit). Preparation
                       may still be paid. For templates, use
                       --json to save the approval, source and choices; edit only
                       a separate script file, then continue with --resume-script
  --resume-script <saved-stop-response.json>
                       Continue a template's saved --stop-at-script --json
                       response with --script <edited.txt>, --conceit and
                       --style. Keep the server-issued approval, approved source,
                       brief, product, selected video model, signed references and voice map.
                       V2 also retains input intent/subject/structure/reference,
                       direction, sound/story choices and declared source/adaptation
                       records; material edits need a new quoted script review.
                       Explicit length, picture, --voice, --voice-path and
                       --video-model flags override their matching saved choices.
                       Changed or cleared --elements and --voices require
                       explicit --stop-at-script --json with
                       --resume-script to check the edited script and issue a new
                       approval; then resume that returned response to start.
                       Keep your original description and edited script files.
                       A different product still needs fresh writing and approval
                       without --resume-script.
                       Not for --show
  --renew-script-approval
                       Optional. Every --resume-script --stop-at-script review
                       already re-checks the --script edits against the saved
                       source and issues a new 24-hour approval, also when the
                       saved one expired; it never writes a fresh script. This
                       flag sends nothing extra: it only refuses the line
                       without --resume-script --stop-at-script, or with
                       --rewrite-to-fit or --show
  --input-options     List your templates: Golden Six first, then more templates.
                       Add --conceit <template> for structures, capabilities,
                       identity locks, references and account voices.
                       GET only: writes, quotes and starts nothing. Optional
                       --voice, --voice-path and --video-model require --conceit.
                       Reports unsupported, unavailable and empty separately;
                       use the returned IDs with --elements and --voices
```

The other template flags (`--input-mode`, `--structure`, `--reference`,
`--subject`, `--template-brief`, `--song-controls`, `--mechanism-plan`,
`--source-record`, `--adaptation-plan`,
`--requested-seconds`, `--pictures-per-scene`, `--product`, `--elements`,
`--voices`) are in `exodus video --help`.

**From the storyboard on.**

```operator-guide
exodus video picks <runId> [--out <dir>]                  a format with a picks stop parks before the storyboard:
                                                          the faces, voices and rooms it drew, by number and name;
                                                          --out saves each as a file
exodus video pick <runId> --face <who>=<n> --voice <who>=<n> --room <place>=<n>
                                                          pick one of each; nothing is planned until every slot has one
exodus video picks <runId> --redo face:<who>|room:<place> --note "…"
                                                          four new paid pictures for one face or room;
                                                          only after the member's yes
exodus video storyboard <runId>                           read the scene cards
exodus video map <runId> [--place <place>]                Micro-drama template (admin-only): each room in metres,
                                                          each person's mark and the setups that film it
exodus video move <runId> --move <who>=<x>,<y> [--place <place>] [--note "…"]
                                                          move people in one room; redraws that room's pictures,
                                                          one a camera setup; only after the member's yes;
                                                          approve only once they are redrawn
exodus video voices <runId>                               who speaks and with whose voice
exodus video voices <runId> --set <character>=<voiceId>   give a character a voice
exodus video quote <runId>                                a quoting format: the exact prepared requests and prices
                                                          before any clip; approve them with --request-quote <reviewSha256>
exodus video approve <runId>                              keep going
exodus video approve <runId> --max-usd <n>                a sung video's first part: make the rest, held to the
                                                          most its stop printed
exodus video song <runId>                                 a song-first run: the Song master, heard on the video's page
exodus video song approve <runId> --master <sha256>       approve the master you listened to
exodus video song import <runId> --file <audio> --lyric <text|@file> --rights "…" [--from <s> --to <s>]
                                                          use the member's own recording as the Song
exodus video retry-frame <runId> --node <nodeId> --scene <n>  redo one still at the pixel gate
                                                          (a beta tester leaves --node off)
exodus video broll <runId>                                B-roll run: the shots, and the script lines by id
exodus video broll add <runId> --line <id> [--note "…"]   plan a new B-roll shot on that line
exodus video broll move <runId> --scene <n> --line <id> [--note "…"]
                                                          move B-roll scene n to another line
exodus video broll remove <runId> --scene <n>             take B-roll scene n out
exodus video status <runId>                               where it is, per scene
exodus video pull <runId> --out ./ad-<runId>              every piece + manifest.json
exodus video retry-clip <runId> --scene <n> [--node <nodeId>] [--note "…"] [--voice-first]
                                                          redo one clip at the final watch
exodus video revoice <runId> --all | --scene <n>          redo only the voice; no new video
exodus video keep <runId> --scene <n>                     keep a held scene as it is; orders nothing;
                                                          only after the member's yes
exodus video drop-shot <runId> --shot <n>                 drop one planned extra shot at the storyboard
                                                          stop; orders nothing; only on the member's word
exodus video drop-card <runId>                            drop the end card at the storyboard stop; orders
                                                          and refunds nothing; only on the member's word
exodus video drop-item <runId> --item <n> --items <code>  drop one planned b-roll, insert or overlay at the
                                                          storyboard stop (in development, untested);
                                                          orders nothing; only on the member's word
exodus video keep-going <runId>                           a video waiting at its estimate films on;
                                                          only after the member's own yes
exodus video stop-here <runId>                            a video waiting at its estimate orders nothing
                                                          more; only on the member's own answer
                                                          … make the cut (your choice of tool)
exodus video upload <runId> --file ./ad-<runId>/cut.mp4   attach it
exodus video review <runId> --file ./ad-<runId>/cut.mp4 --accept | --reject
                                                          a final-review format: YOUR review of that exact final cut
exodus video approve <runId>                              make it the ad
```

Every command takes `--json`. Read `--json` when you need to decide something
from the output; read the plain form when you are relaying it to the user.
Either form may carry a file address: it stays with you ("What the member
sees").

**Read a run's position with `exodus video status`.** It is the richest reader —
every scene's clip, voice and picture, with the findings. A `--wait` that landed
already printed the same stop block, and `workflow inbox` lists a parked video
run, but neither shows the per-scene detail, and the checkpoint verbs cannot
resolve a video park — see "What the CLI can and cannot do".

**Where a run can stop.** The two video parks come in order when the run has
both. The storyboard gate is first. You read the cards there and you set the
voices there. Approving that gate releases the voices and the clips. That is the
expensive part. The final watch is next, after the pieces exist, and only when
the video node sets `finalWatch: true`. That park is for the cut. You pull, you
cut, and you upload. Approving the upload makes it the ad. A node with
`finalWatch` off skips the second park and the run finishes.

Five stops, each with the exact next command printed
under it:

- storyboard gate: needs `approve`. When the stop block prints a `Redo one
  frame:` line with a node id, one still can be redone first with `retry-frame`;
  a gate parked before the stills are drawn has nothing to redraw. When the run
  has B-roll (`storyboard` ends with a `change the B-roll shots:` line), offer
  to add a shot on a line with a note, move one, or remove one with `video
  broll`. Each change redraws only the pictures it changes, so wait for it to
  finish before you approve.
- final watch: every piece is made; needs `pull`, a cut, and `upload`. Once a
  cut is uploaded the stop block leads with `approve` instead, and `status
  --json` says which state it is in (`stop.cutAttached`, plus the same next-step
  lines under `guidance`). It is also
  the one park where a finished clip can be redone, with `retry-clip`. A run
  only reaches this park if its video node sets `finalWatch: true` — otherwise
  it skips straight to finished. If a scene has no clip, the stop block names
  it instead (`stop.missingScenes` in `--json`) and approval is refused until
  it has one. A scene whose picture the video service refused needs
  `retry-frame --note` before `retry-clip`; the clip redo alone resends the
  refused picture. On a video the app cuts itself (one started from the
  dashboard, a swiped video, a beta tester's run: "End: watch and approve"),
  the app makes the cut. While it makes it, the stop block says "Every piece
  is made. The app makes the cut now; look again in a minute: exodus video
  status <runId>" and names no pull, upload or `retry-clip`: read `status`
  again in a minute. When a scene's clip still has a drawing fault after it was made
  again, the stop block says `Held:` and names the scene
  (`stop.heldScenes` in `--json`). No cut is made until each held scene is
  made again with `retry-clip`, or kept as it is with `exodus video keep
  <runId> --scene <n>` or on the video's page (the link it prints). Keeping
  the last one starts the cut.
  A One-take take held for its words, for a picture that came out turned on
  its side or upside down, or for a product label that came out backwards and
  could not be fixed, is named under `Held:` with its own
  sentence, every reason it was held for (`stop.heldTakes` in `--json`), from
  the moment the take is made. It
  cannot be made again on its own, so no `retry-clip` is offered. Show the user the sentence
  and ask them to watch the take. With their yes, `exodus video keep <runId>
  --scene <n>` keeps it as it is: it orders nothing, and keeping the last held
  take starts the cut. Otherwise a new run films it again. On a One-shot run
  that cut is delivered by itself: say so before the last keep.
  A take held for its label has a sentence that begins "The label check
  read the product's label as mirror writing in take N", says why it was not
  fixed (a flip would turn the room around against the other takes, the take
  could not be flipped, or a second look could not make sure), and ends with
  its two ways out. Give the member both, in its own words. Keep it, on their
  yes (`exodus video keep <runId> --scene <n>`), and the film shows the label
  as it is in the take. Or start a new
  run, which films every take again at its full price: for a swiped video,
  `exodus video swipe start <swipeId> --again`, first without `--yes` for its
  price, then the line it prints, on their yes. The new start keeps none of
  the first start's flags: give it `--one-shot` and `--music` again when the
  first had them, in that dry line too (without `--one-shot` it stops at the
  storyboard).
  A take held for a brand or product name it says wrong (its sentence names
  the name, and may say what the take said instead): say what was heard, and
  propose how the name is said, in plain letters with numbers as words
  ("smooch", "P Q seven"). Then ask one question (rule 3), each filming option
  labelled with the CLI's own price (rule 4): add it to the brand's dictionary
  and film it again (`exodus brand dictionary add "<name>" --say "<how it is said>"`,
  then the new start above), film it again as it is, or keep it.
  Add the word only on their yes. The script and captions keep the name
  as written.
  When `add` says "Saved, but not used yet", or its "Used where", "Used when" or
  "Used wherever" line names another word than the one the take said wrong, say so:
  filming again would not change how that word is said.
- paused: a builder checkpoint neither video verb resolves —
  `exodus workflow checkpoint <runId>` is the verb for that one.
- failed: `status` shows how far it got, and a `--wait` that was running exits
  1 with the error. Tell the user; do not start another run on your own.
  Two stops of a One-take run have a way out, each after the user's yes:
  `exodus workflow repair <runId> retry`.
  - Kie failed a picture twice (its sentence says "Kie failed it" and what Kie
    said): the retry orders that picture again, at most twice more. Each
    order that draws is paid on their Kie key at Kie's price for that
    picture; an order Kie failed is not counted as paid. When the sentence
    says instead that a retry stops the same way, the orders may already be
    paid for: only a new start draws the picture (`exodus video swipe start
    <swipeId> --again` says its price before it pays for anything).
  - A picture no retry can order: its sentence says "A retry of this step
    stops the same way, since those orders may already be paid for. Start
    the video again instead: …". Do not retry: it stops the same way, and
    `status` offers no retry for it. From here, the new start of a swiped
    video is `exodus video swipe start <swipeId> --again`. Run it first
    without `--yes`: it sends nothing and prints the whole video's price (the
    pictures, the takes and the text calls are all paid again) and the line
    to run. Tell the member the price, and run that line only on their yes.
    The new start keeps none of the first start's flags: give it
    `--one-shot` and `--music` again when the first had them, in that dry
    line too (without `--one-shot` it stops at the storyboard).
  - The connection to the text model dropped twice: the retry asks again and
    keeps what was already written. The storyboard already asked once more
    by itself after the first drop.
  When the storyboard is the step that failed, `status` adds a "What happened
  to the storyboard" block: which parts of the plan were accepted, which part
  was turned down, and why (#1902). Relay it as written. On an admin key it may
  also offer `status <runId> --rejected-draft`. That prints the draft the system
  threw away. It is a record only: never build on it, edit it, or re-run it.
- finished: pull what it made.

**`--wait` stops at both video parks** (#1818). `workflow run --wait` ends at
the storyboard gate and again at the final watch, exits 0, and closes with the
same `Parked:` block and next commands that `exodus video status` prints. Under
`--json` the line carries an
additive `stop` field in the same shape `video status --json` uses, so branch on
`stop.at` rather than re-deriving the park. Every other park still prints its
notice once and keeps polling, so a resolve from another shell carries the run
on — a Checkpoint park is `exodus workflow checkpoint <runId>`, not a video verb.

`exodus video status` prints these stop lines any time, so an agent that lost a
`--wait` terminal picks up from `status` alone. `--wait` gives up after 60
minutes with "Still running after 60 minutes" and exit 0; that is not done, so
check `status` before treating it as finished. Do not poll `status` in a tight
loop; a full run is several minutes.

**What costs money.** Every run writes the storyboard first and then draws the
reference, cast and scene pictures. Each picture is a few cents and each scene
draws a few to choose from: about 25 cents on a small test, and it can approach
a dollar on a longer ad. The expensive part comes after the storyboard: the
voices and the clips. What happens at that point depends on how the run
started.

- A paste-a-script run (`exodus video start --conceit …`) stops at the
  storyboard for the user's yes by default (Guided). Started with
  `--one-shot`, it checks its own storyboard once the pictures are drawn. When
  every check passes, the app approves the storyboard itself and goes straight
  on to the voices and the clips, with no stop. It stops for the user only when
  a check finds a problem, and the stop block says why in plain words. Ask the
  user before passing `--one-shot`: it spends the whole video in one go.
  `status` prints "the app checks the storyboard and approves it itself if the
  checks pass" on a run headed that way. `--review-storyboard` is the default
  and changes nothing.
- A template run (the Golden Six, "From one sentence to a film") quotes the
  script and the storyboard before it spends (`--quote-preparation`, then
  `--authorize-preparation`), and always stops at the storyboard. `--one-shot`
  is refused on a template start, and nothing is sent.
- A Show run (`video start --show`) and a saved workflow run (`workflow run`)
  still pause at the storyboard for approval. Approving is what releases the
  voices and the clips. `status` prints "This run will pause for your approval
  once the frames are ready" on a run headed for that pause.

Either way, a run still drawing pictures is healthy and already spending a
little. Do not cancel it because nothing has happened yet. `workflow list`,
`workflow describe`, `video status`, `storyboard` and `pull` are free reads; run
them as often as you like. Never start a second run to "retry" without the user
asking; tell them what failed instead.

**`--auto-approve` does not cover either video gate.** It releases Checkpoint
boxes only (`convex/workflows.ts:7266` keys on `pauseReason === "checkpoint"`),
and the storyboard gate and the final watch carry no pause reason. An unattended
`workflow run --auto-approve` still stops dead at the storyboard gate — which is the
safe behaviour, since nothing should approve paid rendering or ship an uncut ad
on its own.

## What the CLI can and cannot do

Verified against the CLI and the server, not assumed. Everything here is
about the admin tools; a beta tester has only what "Beta testers" lists. Five
things worth knowing before you promise a user anything:

- **A workflow only stops for your cut if its video node asks to.** `finalWatch`
  defaults to `false` (`convex/lib/workflow/catalog.ts:780`), and the run only
  parks for a final watch when it is `true`. Without it the run renders every
  piece and runs straight to the end, and `video upload` answers "This ad isn't
  waiting for your final cut right now." You can still `pull` the pieces and cut
  them, but there is nothing to attach the cut to. **Check this before you
  promise a user an upload**, with `exodus workflow export <workflowId|name>`:
  the export carries every node's `config` verbatim, so look for the `video`
  node and a `finalWatch: true` under it. The key is optional, so *absent* means
  off just as much as `false` does. `exodus workflow describe` does NOT answer
  this — it returns only name, inputs, prerequisites and outputs, no node
  config. If `finalWatch` is off the workflow needs editing (`exodus-workflow`);
  no flag on `workflow run` turns it on.
- **`exodus video approve` is the verb at a video gate, not the checkpoint
  cluster.** `workflow checkpoint approve|edit|retry` preflight on
  `pauseReason === "checkpoint"` (`exodus/commands/workflow.ts:4487-4519`), and
  both video gates park with no pause reason at all, so those verbs refuse
  client-side with "Run … is not parked for a checkpoint approval — it is parked
  at the cost gate (legacy)." `exodus video approve` posts straight through.
  `exodus workflow cancel` also works at a video gate; it has no preflight.

- **Nothing sends the storyboard back with a note.** There is **no** CLI path
  that returns a run's storyboard for a rewrite, and none that rewrites its
  scenes, script or prompts — the whole-envelope edit mutation is wired only to
  the dashboard's gate screen, not to any API route. The one exception is
  voices: `exodus video voices --set` writes the cast's voice choices in place
  and nothing else (see "Giving the characters voices"). A single still can be
  redrawn with `exodus video retry-frame`. For everything else the storyboard is
  approve-or-cancel from the terminal: `exodus workflow cancel <runId>` and run
  again with a better script, or edit the workflow.
  The stop block a parked run prints may still offer a `Send back:` line. A
  workflow ad refuses it, so never run it and never offer it to the user.
- **`--wait` lands on both video parks, but only those.** Since #1818 every
  `--wait` caller — `workflow run`, `triggers fire`, `checkpoint approve|retry`,
  `repair retry|skip` — ends at a storyboard gate or a final watch, exits 0, and
  prints the same `Parked:` block `video status` does
  (`videoParkStop`, `exodus/commands/workflow.ts`). A Checkpoint, repair or
  slots park is still not a landing: it prints its notice once and the loop
  keeps polling, so a resolve from another shell carries the run on. Do not read
  a park banner mid-poll as the wait having finished.
- **Every page the CLI prints follows the run.** An admin's run opens on
  `/workflows/<workflowId>/runs/<runId>`. A swiped video and every beta
  tester's run open on `/video/runs/<runId>`. On an admin's run the manifest's
  `dashboardUrl`, the link in every park block and the link `upload` prints
  agree with it. When all the CLI holds is a run id it mints `/runs/<runId>`,
  the forwarder, which lands on the same page. These pages and the swipe's page
  are the only dashboard links the member is given.

## The script file

**Pass the user's text as it is.** `exodus video start --script <file> --conceit …`
takes whatever the user gave you: a plain transcript, a rough draft, lines with
no names, voice-over labels, a title line, notes, a colon inside a spoken line,
or just a description of the ad they want. Save it to a file unchanged and start.
Do not add `CAST:`, `CTA:` or `NAME:` labels by hand, and do not rewrite it into
the format below first. The server tidies it the same way the dashboard does
when a person pastes a script, and it never changes a spoken word.

What the CLI prints, and what you tell the user:

- **Already in the format:** it starts as it is. No AI call, nothing printed
  about the script.
- **Laid out:** "We laid your script out in the format the video needs.", any
  speaker label it added (`SPEAKER`, `SPEAKER 1`), a short note on who each
  person is, and any line it left out as not part of the ad (a title, a stage
  note, a timestamp). The run has already started. Tell the user about a
  left-out line in one sentence. `--json` carries the same facts under
  `tidied` (`setAside`, `added.names`, `added.descriptions`).
- **Written from a description:** the file only described the ad, so the
  server wrote a script for it, printed it in full, and started the run on it.
  Show the user that script. `--json` carries it under `written`.
- **A question (`SCRIPT_QUESTION`, exit 1, nothing started):** the server
  can't tell who says a line. The error names the line, and `--json` lists them
  under `lines`. Ask the user who says it, put the name in front of that line
  (`SAM: …`), and run the same command again.
- **Too thin (`SCRIPT_TOO_THIN`, exit 1, nothing started):** the file only
  described the ad, and there wasn't enough in it to write a script from. The
  error says what is missing, in the dashboard's words ("There isn't enough
  here to write a script from. Tell us what the product is."), and `--json`
  lists the gaps under `missing` (`product`, `speaker`, `what-happens`). Ask
  the user for what it names, add it to the file, and run the same command
  again.
- **Today's refusal (exit 1, nothing started):** the user has no working AI
  key for the tidy, the AI call failed, or the server could not write a usable
  script from a description. The answer is the format's own message (for
  example "Line 1 has no speaker"). Ask the user for more detail about the ad,
  or for their AI key in Settings, or lay the file out in the format below
  yourself. A description
  that reports what someone says ("a guy says it stopped his crash") is
  sometimes refused this way (#3747): describe the ad without the reported
  words, or give the lines as a draft, and run it again.
- **The start refused the tidied script** (for example two speakers for a
  one-person kind of ad): the notes come first, then the refusal, and `--json`
  carries the tidied script under `script`. Fix that script and send it. It is
  already in the format, so it is not tidied or paid for again.
- **The script doesn't fit the kind of ad** (too many speakers, or a rule the
  kind of ad has): the refusal says `--rewrite-to-fit` can fix it, and
  `--json` carries `rewriteOffered: true`. Ask the user before you add the
  flag: the server then writes a new script for that kind of ad from theirs
  (the dashboard's "Rewrite to fit"), which can change every line and the
  names, starts the run on it, and prints it (`rewritten` in `--json`). Show
  the user that script. To let them read it first, add `--stop-at-script` too.
  If the rewrite can't be made, nothing starts and the error says why
  (`SCRIPT_NOT_REWRITTEN`). The other way out is a kind of ad made for the
  script's cast.

**`--stop-at-script`** prints the script the run would start on and starts
nothing (exit 0). A question or a description too thin to write from answers
as above instead (exit 1). Use it when the user wants to read a written or
laid-out script before anything is spent. To go ahead, save the printed script to a file
and run the same command with `--script <that file>` and without the flag.
`--json` answers `{ stoppedAtScript: true, script, tidied?, written? }`.

The tidy spends the user's own AI key, one short call. A Show run (`--show`)
is not tidied: a Show reads the script as written.

### The exact format (optional)

A file already in this format skips the tidy: no AI call. You never need to
write it, but use it when you are writing a script from scratch for the user,
or when the tidy can't run.

Plain text. An optional `DIRECTION:` block may open the file, before `CAST:` or
the first spoken line. Then a `CAST:` block naming the speakers, one line per
turn, then a `CTA:` block.

`DIRECTION:` carries whole-ad rules and no spoken words. The header is its own
line. The lines under it are the rules. The block ends at a blank line, at
`CAST:`, at `CTA:`, or at the first line that names a speaker. A second
`DIRECTION:` block is refused. So is a `DIRECTION:` after the first spoken line.
An empty block is refused too. The error code is `malformed-direction`.

Do not put a colon inside direction prose. The reader splits a line at its first
colon to find a speaker, so a colon in that prose is read as a name.

Right.

```
DIRECTION:
Nobody looks at the camera. The product stays on the table until the last line.
```

Wrong.

```
DIRECTION:
Rule: nobody looks at the camera.
```

The wrong line is not direction. `Rule` is read as the speaker, and the
block above it is empty, so the file is refused.

The planner sizes every line at 2.5 words per second (`WORD_LADDER_WPS`), so a
turn near 14 words plans a clip near 6 seconds. If a line does get truncated in
its clip, the manifest says so (`speech-cutoff`). That finding means the clip
cut the words off. Redo the clip. Do not speed the speech or cut it short to
hide the finding. The product rule is under "What the product actually
requires".

```
CAST:
THE EYES — a pair of tired cartoon eyeballs who stare at screens all day
THE SOFTGEL — a cheerful little capsule who knows how to fix that

THE EYES: Ten hours of screens today. Everything looks blurry and dry.
THE SOFTGEL: That's screen strain. Your eyes are begging for a break.

CTA:
THE SOFTGEL: Tap below and give your eyes ClearBlink.
```

The dash in a `CAST:` line is the parser's own separator. The example above
already shows that dash. A cast line may separate the name from the description
with an em dash, an en dash, or a hyphen with a space on each side. Keep that
dash on cast lines. A reader who strips it makes the line fail.

Do not use a long dash in words a character says, or in words shown on screen.
Synthesised speech reads a long dash oddly, and so does burned-in text. In the
exact format a spoken line is `NAME: what they say`; a file that is not in the
format is tidied into it.

### Directing a line

A spoken line can carry two kinds of note. Neither is required.

- **How the line is said goes in parentheses.** The voice acts it out.
- **What happens on camera goes in square brackets.** The storyboard plans the
  shot around it.

```
MIA: (whispering, excited) I can't believe this actually worked.
MIA: [holds the jar up to the camera] This is the one.
MIA: [leans in] (quietly) Don't tell my sister.
```

A note may sit anywhere on the line. It comes out of the spoken words, so the
voice never says it. Several notes of one kind on a line are joined. Notes work
on `CTA:` lines and on narrator lines too. They do not work on `CAST:` lines,
where anything in brackets is just part of the description.

How the voice uses a delivery note. By default a run records each line first,
on the Eleven v4 voices, which take the note as a short cue in front of the
line. The cue is the note's first clause, at most six words. A full stop,
colon, semicolon, question mark, exclamation mark, or a dash with a space on
each side ends the clause. A comma does not, so `whispering, excited` reaches
the voice whole. Keep the note short and put the part that matters first. Put
one delivery note on a line: two are joined with a semicolon, so the voice
hears only the first.

Right.

```
MIA: (whispering, excited) I can't believe this actually worked.
```

Wrong.

```
MIA: (She is whispering. She can barely contain how excited she is) I can't believe this actually worked.
```

The wrong note reaches the voice as `[she is whispering]`. The excitement is
lost.

In a narrated scene the whole narration is read as one part, so it takes one
cue: the note on the first narrator line in that scene.

What the reader refuses, with the code `malformed-direction`:

- an empty note, `()` or `[]`
- a square bracket that is never closed, or a stray `]`
- a line with no spoken words left once the notes come out

An unclosed `(` is not refused. It is read as ordinary words, and the voice
says it. Check every `(` has its `)`.

Both ways in read the notes the same way: `exodus video start --script` and
`exodus workflow run --input <field>=@script.txt`. Only `video start` tidies a
file that is not in the format; a workflow's Brief must already be in it. The second holds only when
the script goes straight from a Brief into the Storyboard. In a workflow where a
bot writes or rewrites the script first, the notes are not read this way, and
the bot may drop them or leave them in the spoken words.

With `--voice native` (admins only) the video model speaks the lines itself and
nothing is recorded first, so the six-word cue above does not apply.

**A line with no note still gets a natural read.** A note is the surest way to
get a particular delivery. The storyboard planner may add a note of its own to
a line you left plain. A note you wrote always wins over the planner's.

When you help the user write or tidy a script, suggest a delivery note where
the tone carries the ad: the hook, the turn, the CTA. Do not put a note on every
line. A note on every line reads as a script nobody trusted.

**How many speakers you may have depends on the rig.** Three by default. A rig
that carries saved format rules sets its own number: an ensemble rig seats more,
a talking-head rig seats one. Over the number, the launch refuses before
anything is spent and says both figures ("4 speakers — this format supports 3").
The rulebook the run followed is on the start receipt, on `workflow status`, and
in `manifest.json` under `provenance`.

## Reading the storyboard gate

`storyboard <runId>` prints one card per scene: who speaks, the
line, the planned duration, and whether its picture is drawn. Under the cards it
also lists the voices — one line per character who speaks or already has a voice
— so the user can see who sounds like whom before paying for the clips. Read it
for the user, then ask one question.

The question is approve or don't. If the storyboard is wrong, say so plainly and
let the user decide between approving anyway, redrawing a single still when
the stop block offers it (`exodus video retry-frame <runId> --node <nodeId>
--scene <n>`, with the node id that block prints), cancelling
(`exodus workflow cancel <runId>`) and re-running with a better script, or
changing the workflow. Approving is what releases the voices and the clips — the
expensive part — so do not approve a storyboard you have just told the user is
wrong.

**When the run has B-roll.** The storyboard ends with `change the B-roll shots:
exodus video broll <runId>`. Run that: it lists each B-roll shot (its scene
number, the line it sits on, the words it covers and its seconds) and every
script line with its id. Tell the user which lines have a shot, then offer three
changes:

- add a shot on a line, with a note on what it should show:
  `exodus video broll add <runId> --line <id> --note "what it shows"`
- move a shot to another line:
  `exodus video broll move <runId> --scene <n> --line <id>`, with an optional
  `--note`
- remove a shot: `exodus video broll remove <runId> --scene <n>`

An add or a move plans the shot on a worker, and then the storyboard pictures it
changes are redrawn. A remove saves at once, and the pictures it changes are
redrawn too. Every other picture comes back as it was. While a shot is being
planned, `video broll` says so and the server refuses another change. Run `video broll <runId>` again until it no longer says
it is planning, then read the storyboard again before you ask about approving.
If it says the last change didn't work, pass its sentence to the user as it
came. Do not approve while a shot is still being planned.

Do not approve on the user's behalf unless they told you to run the whole loop
unattended.

## B-roll

B-roll is a short shot the picture cuts away to while the speaker's voice keeps
going: the product, how it works inside the body, a result, a proof. Most top
ads use it. A run makes none unless it was started with `--broll`, and only an
account with B-roll switched on can pass it. The choice is fixed when the run
starts; it cannot be turned on afterwards.

**When to start with `--broll`.** Offer it whenever the script talks about
something a picture could show: the product, the mechanism, a before and after,
a number or a result. Leave it off when the user wants nothing but the person
talking. The app plans the shots and decides how many; it may plan few or none.
To direct the shots, start Guided (the default). `--one-shot` approves its own
storyboard, so nobody gets to change the B-roll.

**Reviewing and directing it.** At the storyboard gate, `video broll` lists the
shots and the lines, and adds, moves or removes one (see "Reading the
storyboard gate"). That is admin-only: a beta tester sees the shots in the
storyboard and can approve it, or stop the run on the video's page, but cannot
change them. A note on an add or a move says what the
shot should show, in one or two plain sentences ("close on the jar lid
twisting off", "the cream sinking into the skin, seen from inside"). Keep it
under 500 characters.

**The look.** A stylized ad (claymation, Pixar, anime, any animated style)
keeps its own look in every B-roll shot and goes closer or inside the body
instead. It changes look only when a note asks for a different one. A realistic, live-action ad may use any look a shot needs: a clean 3D
medical render, an animated diagram, a stock-footage look. Pass the user's
wish in the note; the app keeps or drops it by this rule.

**A shot that fails.** The app first tries a new idea for the shot, then a still
picture with a slow zoom. If both fail it leaves the shot out and the speaker
stays on screen. An admin's `pull` names those scenes and lists them under `dropped` in the
manifest. They have no clip, so cut with `--skip <those numbers>`.

## Giving the characters voices

By default a workflow run's characters have no voice of their own. A character
without one gets the run's default voice (the workflow's narrator voice) when the
run has one; with no default either, the clip keeps the voice the video model
invents. `exodus video voices` shows which of the three applies, and it is where you
fix the mapping. Fix it before you approve the storyboard gate. Approving that
gate locks the mapping, and `exodus video voices` refuses afterwards. On a
finished clip whose voice was never applied, the later command is `exodus video
revoice`, and that pass bills again. A clip that already went through the voice
pass is refused there. Use `retry-clip` for that one. See "Redoing only the
voice on finished clips".

```
exodus video voices <runId>
exodus video voices <runId> --json
exodus video voices <runId> --set C1=abc123voiceid --set "HOST 2=def456voiceid"
exodus video voices <runId> --from voices.json
exodus video voices <runId> --clear C2
```

Read it first. With no flags it prints one line per character: the character's
ID, the name the script uses, the voice chosen, whether ElevenLabs actually has
that voice on the user's account, and how many scenes that character speaks in.
Under it: how the voices get applied, who pays, and anything worth knowing before
approving.

Name a character either way. `C1` is the ID the planner handed out; `HOST 1` is
the name the script uses. Both work, and the name is the portable one — the same
voices file works on every run of that brand because the planner may hand out the
IDs differently each time.

**What `--set` changes.** The voice choices, and nothing else. The script, the
scene pictures and the run itself are left exactly as they were — no re-boarding,
no picture is redrawn, nothing is charged. A character whose voice was already
what you asked for reports "Nothing changed".

**What it refuses, and why nothing is written when it does.** A character name
nobody in the cast answers to, a voice ID with a space in it (people paste the
voice's *name* by mistake), and a voice ID ElevenLabs is certain it does not have
on that account. Each refusal says the plain reason and saves nothing. If
ElevenLabs simply cannot be reached, the choice IS saved and the output says the
check could not be made — a provider outage never blocks the run.

**Approving checks the voices one last time.** `video approve` re-checks every
chosen voice before the clips are paid for. If ElevenLabs is certain one of them
is gone — deleted from the account, or the account changed — the approve is
refused in one plain sentence, nothing is approved and the command exits 1. Fix
it by choosing another voice (`video voices <runId> --set <character>=<voiceId>`)
or clearing that character (`--clear <character>`, which lets the clip keep the
voice the video model makes), then approve again. When the approve goes through,
the receipt lists each speaking character and the voice they got, plus any
`Heads-up:` lines worth reading — that is the last moment a wrong voice is cheap
to fix.

**The voices file.** A plain JSON object, keyed by the names the script uses:

```json
{
  "HOST 1": { "voiceId": "abc123voiceid", "label": "First host" },
  "HOST 2": { "voiceId": "def456voiceid", "label": "Second host" }
}
```

A bare string works instead of the object when you do not care about the label
(`"HOST 1": "abc123voiceid"`), and `null` clears that character's voice. `--set`
and `--clear` win over the same name in the file, so one entry can be overridden
without editing it. Use the name the file uses: if the file says `HOST 2` and the
flag says `C2`, that is one character named two ways, and the whole request is
refused with a sentence saying so. Voice IDs belong to the user's own ElevenLabs account and to that brand's
folder — never put a brand's voice IDs in a shared workflow or template.

**One file, two moments.** A brand keeps a single `voices.json` in its own
folder. Hand it to the run at the start with `exodus workflow run <workflow>
--voices @voices.json` when the script is one the user supplied (it names its
speakers, so `HOST 1` means something before the planner has run), or hand it in
at the storyboard review with `exodus video voices <runId> --from voices.json`.
Launching with voices refuses before the run is created — nothing is spent — if
a speaker is not in the script, the same speaker is named twice, or ElevenLabs
is certain it does not have one of the voices; a workflow whose script is
written by a bot is refused with a pointer at the review-time command, because
nobody knows the speaker names yet. When the storyboard arrives, the voices are
already set and `exodus video voices <runId>` shows them.

**Choosing how the voices are made.** `--voice-treatment` on `workflow run` says
HOW a run makes its voices, and it is the only way. Two
kinds of answer.

A name on its own picks a way of working that plays a voice you already have,
and still pairs with `--voices`:

```
exodus workflow run "Podcast Ad" --input script=@script.txt \
  --voice-treatment lipsync-retarget --voices @voices.json
```

The other kind has the video model speak the CAST's lines itself, in voices you
WRITE. Those take a `voice-treatment.json`, which is the whole request body:

```json
{
  "path": "native-prompt",
  "describe": {
    "BUDGET": "Dry, tired middle-aged baritone. Slight rasp. Deadpan, unhurried.",
    "PIGGY BANK": "Bright quick alto, a little smug, crisp consonants."
  }
}
```

```
exodus workflow run "Podcast Ad" --input script=@script.txt \
  --voice-treatment @voice-treatment.json
```

Every speaker in the script needs a description. One left out gets a voice the
model invents afresh on every clip, and that drift only shows up once the clips
are paid for, so the launch refuses instead.

**The narration is not part of this.** A describing treatment changes how the
CAST's lines are voiced. A scene with narration (`voText`) is still recorded by
ElevenLabs on the member's own key by the Voiceover step, exactly as it always
was — so a run with `NARRATOR:` turns still needs an ElevenLabs key, and still
costs ElevenLabs money. `exodus video voices <runId>` says which of the two
shapes a run is, and only claims nothing is sent to ElevenLabs when nothing is.

**What refuses, all before the run is created, so nothing is spent.**

- A treatment name that does not exist. The message lists the ones that do.
- A describing treatment with a speaker undescribed, a speaker the script does
  not have, the same speaker described twice, or an empty description.
- Written voices plus `--voices`. The video model owns the voice on those runs,
  so the ElevenLabs voices would be paid for and never heard.
- Descriptions on a treatment that plays voices you picked instead.
- A workflow whose script is written by a bot. Nobody knows the speaker names
  yet, so there is nothing to describe.
- A workflow with no Video step, a Video step whose model cannot do what was
  asked, or a Video step with nothing wired into its voiceover port when the
  treatment needs one.
- No Google AI key on the account, for the treatment that renders through
  Google directly.
- A rig that shows every line on screen as text. No clip speaks, so there is no
  voice to treat.

**Still being tested.** Everything beyond the two shipped ways of working is
switched on only on the test stack while it is being tried out. On the live
stack those names refuse by name, and the message says which two to use
instead. That is a property of the stack, not of the workflow, so the same
saved workflow behaves differently on each — and a retry asks again rather than
copying, so a run retried after a treatment was switched off refuses.

**A sub-workflow chooses none of this.** When a Call box runs another workflow
inside this one, the child run carries no voice treatment: it renders the
shipped default, whatever the parent was started with. A treatment is a choice a
person made at a keyboard for one run, and nobody made it for the sub-workflow.

**Written voices cannot be changed at the review.** They are chosen when the run
starts. `exodus video voices <runId>` on a described run names the treatment and
prints each written voice, and says plainly that `--voice-treatment` at launch is
what changes them. Do not set a voice path in node config. Node config does
not set the treatment.

**Where it shows up afterwards.** The launch receipt and `exodus workflow status`
both print one line naming the treatment and the speakers who got a written
voice. `manifest.json` from `exodus video pull` carries the same under
`provenance.voice`, and each cast entry carries its `voiceDescription`.

**The JSON receipt** (`--json`), the same shape for reading and for setting:

```
ok                    true
runId
changed[]             the characters whose voice actually moved (set only)
canChange             false once the run has left the storyboard review
whyNot                why, in one sentence, when canChange is false
treatment.path        which way of making voices this run froze, or null
treatment.kind        "performance-then-conversion", "voiceover-then-lipsync" or
                      "render-owns-voice"
treatment.pinsHeard   true when the chosen ElevenLabs voices are heard on this
                      run; false only for "render-owns-voice"
cast[]                one per character
  characterId, name
  voice               { voiceId, label }: the voice this character's clips are
                      converted to. null only when they have no voice of their
                      own AND the run has no default voice
  voiceFrom           "own-pin" or "run-default"; absent when voice is null
  description         the WRITTEN voice, when the run was given one
  availability        { state: "available" | "missing" | "not-checked", … }
  spokenScenes        how many scenes this character speaks in
  spokenSeconds       those scenes' planned seconds — what ElevenLabs bills on
narrator              the one fallback voice, set on the workflow, not here
treatment             how the voices reach the clips: summary, provider, model,
                      speedChange, billedTo, estimatedCostUsd, costNote,
                      usage { clips, seconds }, keyOnRun
notices[]             plain sentences worth reading before approving
```

A failure is the same shape every `video` verb uses:
`{ "ok": false, "status": 400, "error": "<one plain sentence>" }`, exit 1.

**Before you approve, read `notices`.** The ones that cost the user something:
a character who speaks but has no voice of their own and no run default to fall
back on (those clips keep their generated voice), no ElevenLabs key saved on the run (no voice can be applied at all), and
a voice ElevenLabs no longer has.

`estimatedCostUsd` is always null. Exodus cannot price a voice conversion yet;
ElevenLabs bills the user's own account by audio length, and `usage` gives the
length. Do not invent a number.

## The handover: what `pull` gives you

`pull` writes a flat folder and a `manifest.json` that indexes it. The manifest
is the data you decide from; the filenames are its values. Scene numbers are the
run's own. Every `pull` re-downloads and overwrites every file, so running it
again is always safe. Once the run has a finished video, it writes that too,
as `video.<ext>` ("End: watch and approve"), except while the app makes the
cut again after a redo: the one on the run then is about to be replaced. When
a different `video.<ext>` was already in the folder, it says it replaced it.

```
storyboard.json          the whole storyboard envelope (see below)
reference.<ext>          the reference still the scene pictures were drawn from
cast-<characterId>.<ext> one identity still per locked cast member
cast-ref-NN.<ext>        an identity still the cast lock does not claim
scene-NN.keyframe.<ext>  the picture scene NN's clip was animated from
scene-NN.<ext>           the clip for scene NN, usually .mp4
scene-NN.voice.<ext>     the voice track for scene NN, when one was delivered
scene-NN.words.json      [{w, s, e}] word timings for that scene's speech
narration.mp3            one continuous narrator take of the whole script
narration.json           that take's settings, master-timeline words, and the
                         per-scene ranges it was cut into
music.<ext>              the music bed
video.<ext>              the finished video, once the run has one
manifest.json            the index below
```

`manifest.json`:

```
runId, pulledAt, dashboardUrl        the run and the page that opens it:
                                     /workflows/<workflowId>/runs/<runId>
storyboard, reference, music         filenames, or null when not delivered
musicBed                             on | off | unknown — whether the RUN has a
                                     music bed, which is not the same question
                                     as the `music` filename above. "unknown" is
                                     a run made before the run carried the
                                     answer; it is not "off"
musicHeardScenes[]                   scene numbers whose clip came back with
                                     music the video model baked in. A run with
                                     the bed off can still list scenes here, and
                                     those are the ones to listen to
pendingRedo[]                        scene numbers the app is redoing right
                                     now. Their clip and words are left out,
                                     because the file on the run is the take
                                     being replaced: run `exodus video wait`,
                                     then pull again
dropped[]                            B-roll scene numbers the app left out
                                     after a new idea and a still both failed.
                                     They have no clip on purpose: cut with
                                     `--skip` and stay on the speaker
narration                            { file, timing }, or null on a per-scene run
clipAudio                            keep | discard, on template-video pulls.
                                     Native talking keeps the clip's dialogue.
                                     Voice-first narration and song discard ALL
                                     embedded clip audio, including wordless
                                     pictures and reactions; use only the approved
                                     voice/song track. The bundled first-cut reads
                                     this policy for hand-run and automatic cuts.
                                     Absent on other models: existing cut rules apply.
cast[]                               one per identity still
  characterId, name                  from the run's cast lock; null for an
                                     unclaimed ledger still
  file, status, error
  voiceId, voiceLabel                the ElevenLabs voice this character was
                                     given before the clips were made; null when
                                     nobody chose one
scenes[]                             one per scene, in order
  sceneIndex, durationSec            the run's number and the clip's real length
  clip, voice, keyframe, words       filenames, or null
  wordsFrom                          clip | voice — which file the word times are
                                     measured against; null when none came
  wordsDescribe                      this-file | original-performance — whether
                                     those times were measured on the file you
                                     have, or on the take a cast voice replaced;
                                     null when no words came
  clipStatus                         done | failed | running | pending | missing
  error                              why the clip failed, when it did
  flagged, findings[]                QC verdict: {check, code, severity: fail|warn, detail}
  keyframeFindings[]                 the same, from the picture check; null when
                                     nobody checked the picture
  qc                                 {verdict, attempts} from the renderer
  revoiced                           the cast's pinned voice replaced the clip's
                                     generated voice; null when there is no clip
  speechTrimmed                      the clip was re-cut to its spoken words
                                     (0.5 s before the first, 0.8 s after the
                                     last); null when there is no clip
  rawStorageId                       the stored file the video model made, kept
                                     on record when the voice pass replaced the
                                     clip with a new file; null when the clip IS
                                     that file, or there is no clip
  voiceMode                          "voice-first" when the clip was redone voice
                                     first (its line recorded, then the clip made
                                     to match it); null otherwise
provenance                           which saved rulebook this run followed:
                                     {format: {via, nodeId, rigId, rigName,
                                     rulesFrom, specVersion}}. Absent when the
                                     run followed none. `nodeId` is the Rig box
                                     that chose it; `rulesFrom` names the rig the
                                     rules were borrowed from when the picked
                                     rig is a copy. Names, ids and a version
                                     only — never the rules themselves
failed[]                             files that did not download: {file, url, error}
video                                the finished video's filename; null when it
                                     did not download. Absent when the run has none
```

### What each piece is

**The clips** (`scene-NN.<ext>`). The finished take, already trimmed and
revoiced where the run did that — not a raw render you have to repair.
`durationSec` is its real measured length. Whether the clip carries sound
depends on the scene; see "Which scenes carry their voice where" below.

**The storyboard** (`storyboard.json`). The intended cut, in the planner's own
terms. `script[]` is the ad's spoken words in order — `{lineId, speakerId, text}`,
with `speakerId: null` meaning narrator VO. Each scene carries `sceneIndex`,
`durationSec`, `dialogue[]`, `voText`, `notes`, and `lineIds` (the script lines
that scene renders). A scene with `kind: "cutaway"` carries `cueLineId` and a
`cutawayType` instead. Most cutaways are a picture-only takeover of the frame
while the spoken track underneath keeps running, so they add no audio and take
no place in the running order. A `cutawayType: "reaction"` cutaway is the room
reacting out loud to its cue line: it is its own short beat after that line,
heard with its own sound while the speaker is silent. The
envelope also carries `overlays[]` (each with a `cueLineId` and a `placement`)
and `audio` (`roomTone`, `music`, `sfxCues[]`) — the planner's notes on what
should sit on top. The image and motion prompts (`framePrompt`, `videoPrompt`,
`referencePrompt`) reach an admin key in full. A caller who cannot use video on
this brand gets them stripped before the file arrives. They are private Style
fragment IP (`redactVideoIp` in `convex/workflows.ts`). Style pack is the
retired name.

**The narration track** (`narration.mp3` + `narration.json`). Present when the
run recorded continuously: every narrated scene's `voText` joined into one
script and read by ElevenLabs in a single pass at speed 1.15 — one take, one
pace, start to finish. `narration.json` carries `takeHash`, `voiceId`,
`modelId`, `speed`, `alignment: "elevenlabs-timestamps"`, the master's word
timings, and `cuts[]`: for each scene, `startSec` and `durationSec` **into
narration.mp3**. Runs go per-scene instead when any scene has on-camera
dialogue, when the voiceover node is configured `take: "per-scene"`, or on an
older storyboard carrying no `script[]`; then there is no `narration.mp3` and
each scene's voice is its own recording. That choice is made from the storyboard
and the node config (`planNarration`).

**The per-scene voice tracks** (`scene-NN.voice.<ext>`). On a continuous run
these are cut out of `narration.mp3` itself — the same audio, sliced at the
ranges in `narration.json` with a 0.2 s pad and a boundary at the midpoint of
each gap. They are not separate performances. On a per-scene run each one is its
own ElevenLabs render.

**Which scenes carry their voice where.** A scene whose storyboard entry has a
non-empty `voText` is a narrator scene: its clip is rendered silent and the
voice arrives as a separate track. A scene with on-camera `dialogue[]` has the
speech inside the clip — under the default voice treatment the video model's
invented voice is then replaced, in place, with the cast member's pinned
ElevenLabs voice (that is `revoiced: true`). Other treatments leave the render
owning its own audio, e.g. lip-sync retargeting a VO track onto the video. The
treatment is frozen on the run when it starts, and there is exactly one flag
that sets it: `--voice-treatment` on `workflow run` (see **Choosing how the
voices are made**). Node config never sets it. Nothing on the canvas sets a
voice treatment, and a run that was given none renders the default. Read
`wordsFrom` and `revoiced` per scene rather than assuming.

**Word timings** (`scene-NN.words.json`). Seconds from the start of the file
`wordsFrom` names, always. `wordsFrom: "clip"` is an ElevenLabs Scribe
(`scribe_v1`) transcription of that clip's own audio, taken blind — the model
never sees the script — and re-based if the clip was speech-trimmed.
`wordsFrom: "voice"` is the ElevenLabs alignment of the continuous master,
re-based to the start of that scene's cut; on a per-scene run it is instead a
blind Scribe pass over that scene's own voice track. Nothing is aligned to the
finished ad — that timeline does not exist until you make it.

**How far to trust them** (`wordsDescribe`). `"this-file"` means the times were
measured on the very file `wordsFrom` names, so they hold to the frame: cut
captions and cue points straight off them. `"original-performance"` means the
scene's clip was re-voiced *after* its words were timed — the times describe the
take the cast voice replaced. The words and their order are right and the timing
is close, but nothing re-measures it, so check any cut that has to land on a
single frame. A clip carrying a `voice-timing-shifted` warning is the same thing
with a measured gap: the swapped audio came back a different length, so treat
that scene's times as a rough guide and watch it before you trust it. Nothing in
the pipeline speeds audio or video up or slows it down to make the two agree —
the timings are reported honestly instead.

**Cast identity stills** (`cast-*.<ext>`). A full-body identity still per cast
member, on a plain neutral background in the run's style, minted once and
frozen onto the run as its cast lock. Every scene picture was anchored to these,
which is why the same character holds across scenes. `cast-<characterId>` is a
locked member; `cast-ref-NN` is a still from the same minting the lock does not
claim. Useful as reference when you cut, and as the thing to point at when a QC
finding says `wrong-character`.

**The music bed** (`music.<ext>`). One continuous track for the whole ad,
generated by Eleven Music after the last clip lands, at the landed clips' summed
length plus a 3-second safety pad. One track per ad, never per-scene. It is
never mixed into any clip and never levelled — gain, fade and ducking are the
cut-maker's decisions. A music failure degrades to a warning rather than
blocking the run.

### Reading it before you cut

- `clipStatus: "done"` with a `clip` filename: the scene is cuttable.
- `wordsFrom: "voice"`, or a scene whose storyboard entry has `voText` and no
  on-camera line: the clip is picture only and the voice track is the sound.
  Do not use that clip's own audio.
- `wordsDescribe: "original-performance"`: the word times were measured before
  that clip's cast voice was swapped in. Close, not frame-exact — say so if the
  user is cutting captions to the frame.
- `manifest.narration` present: listen to `narration.mp3` end to end, then the
  joins between adjacent `scene-NN.voice` files, before you trust the cut.
  Matching voice IDs and a one-speaker diarization result do not prove
  continuity (#1802).
- `flagged: true` is a warning, not a block. The clip was delivered anyway; the
  findings say what the QC model saw (`wrong-character`, `eyeline-off`,
  `set-drift`, `speech-cutoff`, `framing-off`, `voice-timing-shifted`). Tell the
  user which scenes are flagged and why, and let them decide whether to keep,
  trim, drop or redo each one (`retry-clip`, see "Redoing one clip at the final
  watch").
  A `speech-cutoff` on the CTA scene is the one to worry about; the ad's last
  words are missing. `status` shows the checker's own wording behind each
  finding; the manifest carries only the verdict.
- A `pass` verdict is not a review. The checks are often optimistic. Watch the
  frames and listen to the audio before you call the run good. Two checks fail
  the wrong way. A cast-count check can reject a silent
  listener who belongs in the shot. A clip check can flag a clip that is fine.
  Read the finding, then watch the scene.
- `clipStatus: "failed"` or `"missing"` with a `keyframe`: `durationSec` is null
  (it comes from the clip), but the scene can still hold its place as a still —
  for the length of its voice track, or the storyboard's planned duration when
  there is no voice.
- `clipStatus: "running"` or `"pending"`: pull again later. `status` says when
  the run parks at the final watch, which means nothing is still rendering.
- `failed[]` non-empty: run the same `pull` again.

## Redoing one clip at the final watch

`retry-clip` re-renders ONE scene's clip on the run that already made it. There
is no second run, no new storyboard and no re-render of anything else.

```
exodus video retry-clip <runId> --scene 3
exodus video retry-clip <runId> --scene 3 --note "keep both hands in frame on the handshake"
exodus video retry-clip <runId> --scene 3 --node video-2
exodus video retry-clip <runId> --scene 3 --voice-first
```

`--node` is only needed when a run has clips for that scene on two video steps;
the CLI asks for it by name when it does.

**When it is allowed.** A failed clip, once the step that made it has finished. A
finished clip, only while the run is parked at the final watch, or when QC
flagged it (`flagged: true` in `status` and in the manifest). Everything else is
refused in one plain sentence before any task is queued: a step still rendering
its other scenes or one that failed outright, a scene already being redone, a
finished clip on a run that is not at its final watch. An ad that is already
delivered is refused by the server, in its own sentence.

**What stays untouched.** Every other scene's clip, every keyframe, the cast
pins, the voices and the approved script. The redone clip re-renders from the
same keyframe with the same voice path the first take used, so it comes back
revoiced and trimmed the same way, with fresh findings and fresh word timings.

**A `--note` steers the motion, never the words.** It is folded into that
scene's motion prompt only (`withRedoDirection`,
`scout/src/trigger/workflow-scene-retry.ts`); the spoken line still comes from
the approved storyboard. Asking for different words in a note will not change
them. If the script's words are wrong, that is a new run.

**`--voice-first` fixes a clip that said its line wrong** (#2299). It is for a
clip whose findings include `speech-mismatch`, `speech-repeat`,
`speech-after-line`, `speech-extra-words` or `speech-long-pause`. The scene's line is recorded in each
speaker's pinned ElevenLabs voice, and MiniMax (`minimax-h3/reference-to-video`)
makes the clip to match the recording. Only that clip changes; the word check
and the other checks still run on it. It needs an ElevenLabs key and a voice for
every speaker in the scene, and it is refused for a scene with no spoken line.
The clip then reads `clip: redone voice first` in `status`, carries
`voiceMode: "voice-first"` in the manifest, and is listed in the `pull` summary.

**A redo whose take fails the checks keeps the original clip.** On a finished
clip the row stays `done` with the ORIGINAL take and only its findings are
refreshed, because a worse take must never replace a delivered one. So never
report that the clip changed without reading `status` again: under the scene it
prints what the redo did, `new take accepted (take N)` or `new take rejected,
original kept (take N)`, and `status --json` carries the same sentence on the
row as `lastRedo.label`. A row with no `lastRedo` was redone before outcomes
were recorded; for those, pull and compare the file before and after.

**Re-cut afterwards.** A cut you already uploaded still holds the old clip, and
the CLI says so when that is the case. Pull again, re-cut and upload again before
anyone approves.

## Redoing only the voice on finished clips

`revoice` puts clips that are already paid for back through the voice pass: the
spoken words are checked against the script, the clip is trimmed to the speech,
and the chosen voice is applied. It makes no new video, so the picture cannot
change and no video credits are spent. ElevenLabs bills the voice work to the
member's own key.

```
exodus video revoice <runId> --all
exodus video revoice <runId> --scene 3
```

**When to reach for it.** `status` shows talking clips with `voice-unpinned` or
`voice-not-applied` (usually next to `speech-check-skipped`), and the manifest
shows `revoiced: false` with no words file. The usual cause is a run that had no ElevenLabs key when its
clips were made. `voices <runId>` says so: "This run has no ElevenLabs key saved".

**It finds the key by itself.** Before queuing anything, the server gives the run
the ElevenLabs key saved on the run owner's account, if the run has none. When
there is no saved key either, nothing is queued and the refusal says where to add
one (Settings → Keys). Approving a storyboard does the same top-up, so an older
run parked at its storyboard is fixed before any clip is paid for.

**`--all` picks the clips that need it.** Every finished clip whose file is still
the video model's own and whose findings carry `voice-unpinned` or
`voice-not-applied`, the two codes that mean a voice change should have happened
and did not. `speech-check-skipped` alone does not qualify: it also lands on
clips whose sound the video model or a later step owns, where there is no voice
to change and a pass would bill a transcription for nothing. `--scene <n>` is
not filtered this way; the server decides. It sends one request per scene, tries
every one, and reports each. Scenes refused with the same sentence share one
line (a run with no key prints that sentence once); `--json` keeps one entry per
scene.

**What is refused.** A clip that already went through the voice pass (`revoiced`,
`speechTrimmed` or a trimmed tail): the pass would trim or convert it twice. Use
`retry-clip` to make that clip again from scratch. A failed clip, a scene already
being redone, a step still rendering, and an ad already delivered.

**An older server starts nothing.** The voice redo has its own server route and
its own worker task. A server or worker from before it existed cannot run it, and
the CLI never falls back to `retry-clip`'s route, which would make new paid video.
You get one sentence saying the server does not have the voice redo yet, and
nothing is queued or spent.

**A clip is never lost.** The clip stays on its row the whole time. If the voice
pass cannot finish, the clip, its findings and its cost are left as they were and
one warning, `revoice-not-finished`, is added. Run it again. If ElevenLabs refuses
the key, the clip comes back unchanged with `voice-not-applied`.

**If the word check now fails.** The voiced clip is still delivered, and the scene
is flagged with the finding, because the picture is the same one the ad already
had. Decide from `status`: keep it, or `retry-clip` it.

**Afterwards.** Pull again. Each voiced scene now has `revoiced: true`, a words
file, and `rawStorageId` naming the original file. Re-cut and upload again if a
cut was already uploaded; the CLI says so when that is the case.

## Cutting the ad

Editing is the part every user does differently, and the team is deliberately
still finding out what works. Nothing below is the house way. Ask the user which
they want; if they have not said and are not around, say which you used and why.

- **The bundled script** — `node .claude/skills/exodus-video/scripts/first-cut.mjs
  ./ad-<runId>`, path from the workspace root (from a brand subfolder, prefix
  `../`). A plain assembly with no editing decisions in it, for seeing the whole
  ad end to end quickly. Read "What the bundled script does" before you run it.
- **HyperFrames** — HTML/CSS compositions rendered to video. Suits an ad that
  needs captions, title cards, overlays or motion graphics laid over the clips.
  It is a separate skill pack; check that a `hyperframes` skill is installed
  before offering it. The cut is made outside Exodus. `exodus video pull` is the
  handover. The folder it writes is what the next tool reads. When a HyperFrames
  skill pack is installed, that pack is the route for an HTML and CSS
  composition. Do not look for a stitch inside Exodus.
- **An NLE over MCP** — DaVinci Resolve publishes an MCP server, so a timeline
  can be built in a real editor and the user can carry on by hand afterwards.
  Suits a user who wants to keep editing after you stop. Check what MCP servers
  are actually connected first; do not assume one is there.
- **ffmpeg by hand** — full control with nothing extra to install. Suits a trim,
  a reorder, an aspect change, or anything the others make awkward.

Whatever you use, the only thing the product requires of the output is that
`upload` accepts it (see below).

### What the storyboard asks the cut to do

Read these out of `storyboard.json` before you build anything, in any tool:

- **Running order.** A-roll scenes (no `kind`, or `kind: "aroll"`) in
  `sceneIndex` order are the spine. Their summed length is the ad's length.
- **Cutaways.** `kind: "cutaway"` + `cueLineId`: lay the picture over the spine
  at the moment that script line is spoken, taking no audio and no place in the
  running order. To find the moment, locate the A-roll scene whose `lineIds`
  contain the cue line, then read the start time of the first word of that line
  out of that scene's `words.json`. A B-roll cutaway (one with `broll`) starts
  0.5 s before the first word of `broll.covers` instead (even if that reaches
  back into the scene before, but never into a reaction or before 0 s), and
  holds through its last word or for `broll.plannedSec`, whichever is longer,
  0.8 s to 4 s; a shot planned longer than 4 s (a talking character) holds at
  least `broll.plannedSec`. The next cutaway, a reaction or the ad's end cuts
  it short.
- **Reactions.** A cutaway with `cutawayType: "reaction"` is the exception. Do
  not lay it over the speech. Put it into the running order as its own beat
  right after its cue line ends, play its own sound (the audience laughing),
  keep it to about 1.5 s, then carry on with the speaker. Nobody talks during
  it. When more lines follow the cue line in the same scene, cut that scene
  where the cue line's last word ends in its `words.json` and put the reaction
  between the two halves.
- **Overlays and SFX.** `overlays[]` and `audio.sfxCues[]` are cued the same
  way, by `cueLineId`. Nothing renders them for you.
- **Jump cuts.** When `manifest.json` has `shots.pacing: "jump-cuts"`, every
  scene was filmed from the same framing on purpose. Punch in about 15% on
  every other cut between one speaker's scenes, so each cut visibly moves in
  or out. The bundled script does this for you.
- **Captions.** Nothing is burned into any clip. Captions belong in post; the
  word timings are what an editor imports to build them.

### What the bundled script does

State this to the user before you run it, so they know what the cut does with
the pieces:

- **It cuts the picture to the voice, and never the other way round.** A
  narrated scene's segment runs to the narrator's last word plus a beat of air:
  about 0.25 s before the next scene, 0.5 s when it ends the ad. The last word
  comes from the voice track's own word timings; when the scene has none, the
  end of the voice file stands in for it. A clip that runs longer is trimmed; a
  clip that runs shorter holds its last frame for the difference. The narration
  is never sped up or slowed down, so every scene plays at the speed it was
  recorded, and the word times are handed on as they were measured. The voice
  file is cut only in the silence after its last word, never inside a word.
- **It closes the dead air at the joins.** A clip that plays its own dialogue
  keeps about 0.15 s after its last word and about 0.1 s before its first (0.25 s
  when a different speaker answers), read from its `words.json`, so one clip
  runs into the next like one conversation. It only ever shortens a clip's
  silence and never cuts into a word. The ad's first clip also opens about 0.1 s
  before its first word, so a hum a clip makes before anyone speaks is not the
  first thing heard. The clip that ends the ad keeps about 0.5 s after its last
  word, the same beat a narrator line gets there, or longer when the storyboard
  marks an action after the line. A narrated scene, a still and a reaction beat
  keep their length.
- **It shortens long pauses between sentences inside one clip.** A silence over
  0.6 s between two sentences is cut down to about 0.5 s, picture and sound
  together, unless the script writes the pause in (an ellipsis or a dash), a
  direction asks for one, or a reaction's laugh follows the line.
- **It fades the audience reaction in and out.** A reaction beat fades in
  across any quiet start before its laugh (a generated laugh clip can hum
  there). When a line follows, the picture moves on early and the laugh's own
  remaining sound plays on under that line, quieter and fading out: up to
  0.75 s, and the beat keeps at least 1 s of picture (a 1.5 s clip shows 1 s
  and carries its last 0.5 s). A beat that ends the ad, or has under 0.4 s to
  carry, fades out over its last 0.4 s instead.
- **It ignores the continuous master.** It reads only `scene-NN.voice` files;
  it never opens `narration.mp3` or `manifest.narration`. A tool that lays the
  master down whole and cuts the pictures to it keeps the read intact. The one
  exception is a manifest with `wholeVoice: true`, which the automatic cut adds
  for a kind whose voice is a song: then `narration.mp3` is laid whole and each
  narrated scene lasts its stretch of it, from `narration.json`'s cuts.
- **A video filmed in calls** (a song whose clips each hold one to three sung
  lines, listed under `calls` in `manifest.json`, as the pull says): each
  call's clip lasts exactly its lines' stretch of the song (its `seconds`). A
  call with `orderedSec`, the seconds its clip was ordered at, plays from its
  start so those seconds fill that stretch: a clip longer than its order loses
  its end, and a shorter one holds its last frame. A call with none is played
  whole, sped up or slowed down to fit. The team's pull refuses a workspace
  whose first-cut is older and would cut it another way: `exodus update`
  (free), then pull again.
- Otherwise: A-roll in manifest order as the spine, each reaction put in as its
  own beat of at most 1.5 s right after its cue line with its own sound, each
  other cutaway laid over the spine at its cued word (falling back to a
  proportional estimate when the scene has no word times, and saying which
  method it used), a narrated scene's voice
  replacing whatever the clip recorded, a dialogue scene keeping its performed
  line, everything normalized to 1080×1920
  at 24 fps and −16 LUFS per segment, a generated room-tone bed under the whole
  ad, and the music bed underneath at low level. Output is H.264 + AAC in an MP4
  with `-movflags +faststart`.
- **It stops when a scene has no clip.** A scene the storyboard plans that is
  still being made, never started, or failed stops the cut, which names each
  one. Wait for the clip and pull again, leave the scene out with `--skip`, or
  pass `--still-fill` to hold that scene's keyframe on screen instead: under its
  voice track if it has one, else silent for its planned length. The still is
  only ever made when asked for, because a run of them reads as a broken ad.
- Flags: `--out <file>`, `--skip 2,5`, `--no-music`, `--still-fill`. It prints what went in,
  what was left out and why, and the upload command. When a clip hums or
  clicks where nobody speaks at an edge the cut plays, it lists each one under
  "Sound at the edges" with its time in the cut. That is a warning to listen
  there; the cut is made anyway.
- Beside the MP4 it writes `cut.words.json` (every spoken word of the finished
  ad with its start and end) and `cut.srt` (the same words grouped into subtitle
  lines), named from the `--out` basename. Those times are on the finished ad's
  timeline, each scene's own word times offset by where that scene starts in the
  cut, less any lead-in trimmed at the join, and otherwise unaltered. Scenes with no word times leave
  gaps and are named in the report; when no scene delivered any, neither file is
  written. It always writes `cut.scenes.json` too: where each scene plays in the
  cut, one `{scene, startSec, seconds}` entry per placement. `exodus video
  upload` sends `cut.scenes.json` and `cut.words.json` with the cut when they
  sit beside it, so the customer's edit list shows each scene's time on screen
  and their editor folder gets the captions. These sidecars are the script's own
  output — another tool will not produce them.

Before uploading anything, from any tool, check what you made:
`ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 cut.mp4`
should be close to the sum of the scene durations you kept (the bundled
script's cut runs somewhat shorter, by the silence it trimmed at the joins). A cut that is a few
seconds long when five clips went in means a filter dropped inputs; do not
upload it.

## What the product actually requires

These are the system's rules. They hold no matter which tool made the cut.

**`upload` accepts** `.mp4`, `.m4v`, `.mov` or `.webm`, up to 200 MB. The server
re-derives the type from the stored bytes and rejects anything that is not video.
The length comes from `--duration` if you pass it, else `ffprobe`, else the MP4
header; when none of those works the CLI says so and asks for `--duration`. The
length you give is recorded as stated and never measured against the file, so
give a real one.

**`upload` only works at the final watch.** The run has to be parked there with
its video step done, or the server answers "This ad isn't waiting for your final
cut right now." That park exists only when the video node sets
`finalWatch: true`. Uploading again replaces the
previous cut in place rather than adding a second one. Upload does not move the
run; it stays parked until someone approves.

**Approving is what makes it the ad, and it is one-way.** `approve` at the final
watch stamps the run delivered and resumes it. After that the server refuses any
further upload ("This ad is already delivered — nothing to change"). So approve
only when the user has seen the cut or told you to run unattended.

**Nothing checks that the cut matches the approved ad.** The server verifies
that the file is a video and that the run is at the right gate. It never
compares the cut against the script or the storyboard. The approved spoken copy
and the approved narration are therefore not the editor's to change — reordering
lines, re-recording narration, or cutting words out of the CTA will ship,
silently. Cut the pictures to the words, not the words to the pictures. If the
words are wrong, that is a new run, not an edit.

Never stretch speech, speed it up, slow it down, or cut it short so it fits a
clip. That is a product rule, and it holds for every tool that makes the cut,
including the bundled script. If the audio does not fit, redo the clip with
`exodus video retry-clip`. Do not repair the fit in the editor.

## Reporting to the user

Lead with where the run is and what it needs from them. Then, when you pulled
or cut: how many scenes, which are flagged and why in one line each, what you
left out, which tool you cut with and anything it changed, the cut's length, and
the exact command or page for the next step. Never paste the manifest;
summarize it, and leave out the addresses in its `failed[]`.

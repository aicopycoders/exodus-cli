---
name: exodus-video-edit
description: Edit the filmed clips of an Exodus video swipe into the finished ad on the member's computer with FFmpeg, and change that film when the member asks ("make the opening faster", "captions higher"). Use when all clips of a swipe are ready or a swipe's film needs a change.
---

# Edit a swipe

You turn the clips of one swipe into a finished ad. Start from their ad's rhythm, then make it better. Make the whole film first, then show it.
You cannot watch or hear. You look at pictures with times on them, read word times, and measure the sound.

`S` below is the `scripts` folder next to this file. Run each script with `node`, the paths in quotes. They work the same on Mac and Windows.

## First: the computer

`exodus video mega-swipe pull` prints a folder. Work in it: the scripts read the FFmpeg that `pull` found from its `edit.json`. Run `node "S/look.mjs" check`. `OK` means go on. `NO` means that FFmpeg or ffprobe is missing or cannot do the edit. Ask the member before you install:

- Mac: `brew install ffmpeg-full`. Not `ffmpeg`: Homebrew's plain one cannot draw text. The scripts find `ffmpeg-full` by themselves.
- Windows: `winget install Gyan.FFmpeg`, then a new terminal.
- FFmpeg in another folder: set `FFMPEG_DIR` to the folder that holds it.

Nothing else is needed: no Python, no packages, no speech tool.

The folder has `edit.json`, `clips/`, `their-ad.mp4` and the product's picture. Never change those. Write `plan.json` beside them and your films in `out/`. `edit.json` has their ad's shots, lines, captions (`text_look`) and sound (`voice`), our script and cards, and each clip with its shots and the words that were heard. The times of a clip are its own seconds, the times of the script are those of their ad. `words: null` means nobody listened to that clip: use its sound and the lips on a close sheet.

## 1. Look

```
node "S/look.mjs" story
node "S/look.mjs" "their-ad.mp4" --out look
node "S/look.mjs" "clips/C1-3f9a1c02.mp4" "clips/C2-b81d77e4.mp4" --out look
node "S/look.mjs" "clips/C2-b81d77e4.mp4" --at 1.5,1.6,1.7 --level 1.2-2.0 --out look/close
```

`story` puts each line of our script beside its clip and what was heard there. Do that first: a line without a clip, or one that the clip breaks off, changes the plan. Tell the member before you cut around it. `edit.json` has the real file name of each clip. In `plan.json` a clip is its id, `C1`. Open every sheet that it names. The `sound` line is any sound, not only speech: a tap, steps or room noise count too. Find the speech with the words of `edit.json`. For an exact edge use `--level`: it prints the loudness each 0.02 s. Speech is far above the quiet around it, and the soft s at the end of a word is in it, which word times often miss.

Their ad: write down its length, each cut and how it is joined, the first word, words per second, the place and look of the captions, zooms, sounds, and what the end card builds in which order.

Each clip: where each line really starts and ends, and who says it. Dead time. The one moment that the shot is about, and its exact second. Where the face and the product are. Anything wrong: frozen or bent frames, a changed product, odd text, extra hands, a sound that nobody in the picture makes.

## 2. Decide

Write one line for each shot of their ad: its length, and what of ours goes there. Then:

- **Opening.** Start on the frame where something already moves. First word within 1 second. If the first shot is silent, let the voice start under it.
- **Trims.** Start about 0.05 s before the voice. After it leave 0.05 s inside a thought, 0.2 to 0.3 s after a finished sentence, about 0.4 s after the last word of the film. Take out longer silence.
- **The pause that is the joke** stays as long as theirs, or 1 to 1.5 s. Mark its piece `"pause": true`. If the clip waits longer, let the silent part run faster (`speed` 2 to 3, `sound: false`): no jump.
- **An unknown sound** over a closed mouth goes: end `sound` before it. A quiet stretch of a clip, with no voice in it, fills every gap by itself. If no clip has one, `LOOK` says so: let a sound run on.
- **Pace.** Within 5% of their length no speed at all. One slow line may go up to 1.08. The whole film only when it is longer than that after the trims, up to 1.12.
- **The picture on the word.** What the words name is on screen when they name it: the note on "note", the product on its name or price. If the picture is early or late, move it. With no mouth in the shot, sound and picture are free (`sound` as a list). With a small speaker in a corner, use `over`.
- **A long shot** (over 3 s) stays whole if something in the picture changes. If not, split it where a new thought starts and make the second part 1.10 to 1.15 bigger.
- **The product's name** stands large and readable for 1 to 1.5 s at least once. `hold` helps. If no clip has it, tell the member.
- **A line left out:** read what is left aloud, as a story. An answer without its question is a hole. Then the film is a draft, and you say so.
- **A bad part:** cut around it, crop it out, or cover it with a good part of another clip. If none works, use it and say so.
- **Captions:** their look, and their place where it is free, else `capY`; expect that in most shots. If their ad has none, add simple ones and say that they can go. Two to four words on one line, at most 17 letters at `size` 120 or 21 at 98; a longer line gets smaller. The script's spelling. A word stands in the piece that plays it, even if a cut splits the sentence.
- **Cards and end card:** the words of the plan's cards, or words of the script, in their order. A drawn end card with an empty or broken place: keep its good part and set the text yourself, as in the example.
- **Music:** none, unless the member gives a file that they may use in ads. Never take the music of their ad.

### Joins

First do what their ad does at that place. A hard cut is the normal join. A `transition` marks a new place, thought or section: 2 to 4 in 25 s, not all of one kind, never inside a sentence on one face.

| `transition` | Use it for |
|---|---|
| `whip-left`, `whip-right` | A new thought, with energy. `right` when it goes back or swaps |
| `zoom` | From the problem into the product or the answer |
| `slide-up` | The next point of a list |
| `flash` | A reveal, before to after, into a light end card. Once in a film |
| `dissolve` | Time passes, a calm ad. Not between two shots of one face |

It takes 0.2 to 0.33 s of picture around the cut. Voice, words and length stay as they are. All but `zoom` and `flash` need a few spare pictures of both clips past the cut; if there are none, `LOOK` says so and it stays a hard cut. `["zoom", 0.25]` sets the time. Whip, zoom and slide bring a quiet whoosh: `"whoosh": false` takes it out, a number sets its dB (-14).
Two more things keep the eye busy: `punch` jumps closer on one strong word (one or two in a film, on a face or product that stays in the picture), and `"pop": true` in `caption` makes each spoken word jump up a little.

## 3. Make

Write `plan.json`, then `node "S/cut.mjs" plan.json`. `out` is an `.mp4` in `out/`, nowhere else. Answer each `LOOK:` line: fix it, or know why it is right. An invented ad for a lunch box; all times of a piece are seconds of its clip:

```json
{
  "out": "out/film-1.mp4",
  "caption": {"y": 0.70, "size": 110, "hot": "#FFD84A", "pop": true},
  "pieces": [
    {"id": "drop", "clip": "C1", "in": 1.1, "out": 1.9},
    {"id": "soggy", "clip": "C2", "in": 0.8, "out": 2.7, "sound": [0.6, 2.7], "say": "Your salad | is soggy again?", "punch": "soggy"},
    {"id": "layers", "clip": "C3", "in": 3.0, "sound": [[0.4, 1.5], [2.1, 3.3]], "transition": "zoom", "say": "This box keeps | every layer apart.", "capY": 0.55},
    {"id": "end", "clip": "C4", "in": 0.2, "out": 0.8, "hold": 1.2, "sound": [[0.5, 2.9]], "transition": "flash", "captions": false, "say": "Crisp at noon, every day.",
     "over": [{"in": 1.7, "out": 2.4, "box": [0.2, 0.3, 0.6, 0.4], "to": [0.26, 0.36, 0.8], "soft": 40}]}
  ],
  "texts": [
    {"on": "end", "word": "crisp", "text": "CRISP AT NOON", "y": 0.22, "size": 130},
    {"on": "end", "word": "every", "text": "EVERY DAY", "y": 0.28, "size": 130},
    {"on": "end", "word": "day", "text": "$19 LUNCH BOX", "y": 0.725, "size": 90, "color": "#FFFFFF", "box": "#111111", "pad": 20}
  ]
}
```

The end card: the empty wall of C4 stands still, the product comes from a later second of C4 in a box, two lines of headline and the price come with their words.

| Field of a piece | What it does |
|---|---|
| `in`, `out` | The picture |
| `sound: [a, b]` | Another range for the sound, still in step with the lips. An `a` before `in` starts the voice under the shot before, a `b` after `out` lets it run on |
| `sound: [[a, b], [c, d]]` | Ranges one after the other, free of the picture. They set the length. Only when no mouth shows. `false`: no sound |
| `hold` | The picture at `out` stands for so many seconds more, over quiet room sound. Also the way to let the last word breathe |
| `say` | The script's words. A bar starts a new caption. `captions: false`: timed, not shown |
| `capY`, `pill` | Height of these captions (0 top, 1 bottom). `pill: true`: a dark box behind them, for white pages |
| `times: {"soggy": 1.4, "the#2": 2.1}` | When a word is said, if its caption is late. Numbers often are. `#2`: the second time it comes in this piece |
| `zoom`, `at` | `1.12`, or `[1, 1.06]` for a slow push. `at`: the point to go to, `[0.3, 0.35]`, for `punch` too |
| `punch` | A word, or `["soggy", 1.15]` |
| `over` | Boxes of a clip on top, in shares of the frame: `box` [x, y, wide, high], `to` [x, y of the top left corner, scale] or left out for the same place. Everything in the box comes along, so take it tight. A product that gets a new size must be fully inside the box from `in` on. `clip`: another clip. `out`: freeze there |
| `speed`, `gain` | Speed of this piece. `gain` in dB instead of the automatic level, for a clip with no voice |

`texts`: `on` and either `at` (seconds after that piece starts) or `word`. It stays until the piece ends, or `for` seconds. One text is one line. `x`, `y`, `size`, `color`, `align: "left"`, `box` (a colour) with `pad` (18 to 22 for a price bar, 12 for a label). One capital is about 0.43 of `size` wide.
**Safe area** for captions and texts: 0.06 to 0.95 across, the middle of the line from 0.19 to 0.74 down. The apps cover the rest.
`effects`: `[{"on": "soggy", "offset": 0.4, "file": "crunch.wav", "db": -8}]`; without `file` a whoosh. `music`: `{"file": "song.mp3", "db": -18, "from": 0}`; it goes down under the voice.

## 4. Check, and do it again

`node "S/check.mjs" "out/film-1.mp4" --edit edit.json`

Fix each `WRONG` line: also a number, a price or a “not” that is not the one that is heard, or not in the script. Answer each `LOOK` line: a script line left out or said twice, a number in words that could be the same, or a clip that nobody listened to. Then open every sheet that it names and look at every tile:

- Both sides of each join: does the head jump, does a hand vanish, does old text stay one frame too long?
- `transitions`: every picture of each one. Does another shot flash up? Is a mouth blurred while it says a word that matters?
- Is any caption on a face, a mouth, the product name or the price? Is there an empty, frozen or broken picture?
- Do the first two seconds make you want to see the third?
- Read the script against the pieces: is each line there once, whole, in order?
- Go through every sentence end as in "She is cut off" below.

The first version is never the last. Improve at least twice, each version under a new name. Only then show it: send the film with `exodus video mega-swipe upload --swipe <id> --file "out/film-3.mp4"` and say in a few plain sentences what you did, what you left out, and what still looks wrong. Leave `film-3.cut.json` beside the film: `upload` reads from it which swipe and clips the film is made of.

## When the member wants a change

Change only what they said, in `plan.json`, look at that place with `--at`, then run the whole check once more.

| They say | You do |
|---|---|
| "The opening is slow" | Later `in` of the first piece, earlier `sound` of the second. Keep the moment itself: the catch, the drop |
| "Faster" | Shorter pauses inside thoughts first, then `speed` |
| "More dynamic" | One more transition where a section changes, a `punch` on the strongest word, `pop`. The energy comes from the picture: a finished sentence keeps its room |
| "Too many effects" | Take out `punch` and `pop`, then every transition that their ad does not have |
| "Captions higher" | `caption.y` and every `capY`. Then look at the whole film: each one may now be on a face |
| "She is cut off" | Later `out`, or a `b` after `out` in `sound`. No second given: see below |
| "I can't read it" | Fewer words for each caption, `pill`, another `capY` |
| "Take that shot out" | Its picture goes, its words stay under another picture. If the words go too, say which claim is gone |
| "Another word", "another face" | An edit cannot do that. The clip must be filmed again, and that costs money. Then `pull` again, and run `cut.mjs` again: the clip has a new file, and a film of the old one is refused |

**"She is cut off", but not where.** Take the end of every sentence, and the end of the film. In the film use `--level` from 0.3 s before the join to 0.5 s after it, and compare with the same words in the clip. Look for: a cut before the sound has died, a cut inside a sentence, a next line less than 0.15 s later, a whoosh on the last word, a sentence that the clip itself breaks off. Move the edge there. More room after a word that has already died away repairs nothing. If you find no certain place, say that and ask for the second.

## Never

- Cut a word or a finished sentence short, or drop or repeat a line without saying so.
- Change a claim, a price, a number or the product's name, or add one that is not in the script or its cards.
- Put a voice on a mouth that says something else.
- Leave a black, empty or broken picture in, or text over a face or the product's name.
- Use pictures, sound or music of their ad in the film.
- Say that it is good before you opened the sheets.

/** The help text of `exodus video mega-swipe`. */
import { EDIT_FILE_USAGE } from "./video-mega-swipe-edit.js";
import { FILM_USAGE } from "./video-mega-swipe-film.js";
import { SAVEABLE } from "./video-mega-swipe-show.js";

export const MEGA_SWIPE_USAGE = `  exodus video mega-swipe start (--ad-link "<url>" | --file <video>) --product <productId> [--buyer "<who>"] [--mechanism "<how it works>"] [--cast "<who plays>"] [--exclude "<what>"]
    Starts a swipe of their ad for your product, step by step with Claude Code. Free: it answers the price.
    --buyer, --mechanism, --cast and --exclude also take @<file>: the exact text of a file in your Exodus folder. Write a text that starts with @ as @@.
  exodus video mega-swipe start --draft <id>
    Opens the swipe that you started on the dashboard. Free.
  exodus video mega-swipe next [--request <id> [--quote <id>]]
    Makes the next step. The first one needs your yes to the price: run the exact command that start answers.
  exodus video mega-swipe status [--wait]
    The steps, what is spent and what comes next. --wait checks for up to 8 minutes. After a timeout, run the printed status command with all its flags.
  exodus video mega-swipe show <step> [--version <n>] [--out <file.json>]
    One step in readable words. Pictures, voices and clips are saved as files. --json has the whole step as data in \`result\`.
    --out writes that data to a file and prints the command that saves it again.
  exodus video mega-swipe save <step> --file <file.json> --version <n>
    Saves the whole step that you edited, as a new version. Free. For ${SAVEABLE.slice(0, -1).join(", ")} and ${SAVEABLE.at(-1)}.
    --version is the version that you read. Each line, person, shot or picture that does not fit the steps before it is named, and nothing is saved then.
  exodus video mega-swipe change <voice|pictures> --version <n> (--voice <P1> | --picture <id>) --pick <2 | n3>
    Puts another voice sample, face or picture of a place in use. Free.
  exodus video mega-swipe change <voice|pictures> --version <n> (--voice <P1> [--field sample_text] | --picture <id>) (--words "<new words>" | --words-file <file>)
    New words for a voice, or for the picture of a place, a prop or the product. Free. next makes it again.
  exodus video mega-swipe redo <step> --version <n> [--note "<what to change>" | --note-file <file>]
    Makes a step again with your note. It is paid from the same yes.
  exodus video mega-swipe redo pictures --version <n> --more <P1> [--look exaggerated]
    Four more faces of one person. All other pictures stay.
  exodus video mega-swipe undo [<step> --version <n>]
    Back to the version before the last change or redo. Free. Alone it changes nothing: it answers the exact command.
  exodus video mega-swipe sheet [--no-browser]
    Opens the plan on its sheet in your browser, and prints the link. Free. The sheet is read-only. Look, tell Claude what to change, and shoot it there.
${FILM_USAGE}
${EDIT_FILE_USAGE}
  Every command takes --swipe <id> (without it: your newest swipe of this brand) and --json.`;

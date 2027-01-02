import { providerNotice } from "./video-swipe-files.js";

const guide = "    To record the guide, supply both --guide-version <version> and --guide-run <run>.";
const common = `    Use --say only for your agent's own short description. Always put text from ads or brands in files.
    With --sheet <id>, orders use its approved limit. Otherwise choose --product <id> if needed and wait for a yes.
    --quote-only estimates the price. Use --quote <id> only after a yes. Retry unchanged, or use --again for a new take.
    Optional --at <revision>, --request <id>, --wait --out <new-file> and --json.
${guide}`;
const look = "    Use --style <id> from video picks styles or give --look-file with one sentence of up to 300 characters about its materials.";
function entry(command: string, usage: string, example: string, more = "") {
  return `  exodus video ${command}${usage && " " + usage}
    Example: exodus video ${command}${example && " " + example}${more && "\n" + more}`;
}
const edit = "--sheet film --at 2 --request note-1";
const write = "--sheet <id> --at <revision> --request <id>";
export const toolUsage = [
  entry("picks", '<styles|actors|authorities> ["words"] [--json]', 'styles "clay"',
    "    Free. Omit words for first picks. Use --style for pictures and clips, --type for actors. Authority goes in the script and direction."),
  entry("estimate", "[--style <id>] [--plan <file> | --clip-seconds <n>] [--sheet <id>] [--model <id>] [--resolution <size>] [--json]",
    "--actors 2 --locations 3 --drawn --props 4 --voices 1 --songs 1 --music 1 --scripts 1 --sheet film --clip-seconds 72",
    `    Free. Use a video ready plan for clip lengths. Use --sheet for its model, size and narrator script. Defaults to HappyWan 720p.
    --voices counts designs. --characters counts one built-in reading. --prop-refs and --cast-refs count reference pictures.
    --read adds words, --listen includes sound. Scripts and ad reads are billed outside the sheet limit.`),
  entry("sheet", "[--style <name>] (--draft <id> [--file <video>] | --product <id> [--script-file <text> | --ad-link <url> | --file <video> | --top-ad <id> | --saved-ad <id> | --breakdown <id>])",
    "--product soap --script-file words.txt",
    "    A draft includes the ad and product. Only if the ad is unavailable, add --file to the same draft. For a blank sheet give only the product. Optional --model <id> --resolution <size>, --narrator for narration with or without on-camera speech. Supply the same --request <id> to retry. All commands take --json."),
  entry("sheet status", "--sheet <id>", "--sheet film", "    " + providerNotice),
  entry("sheet depends", "<result-id> [--line <number>] --sheet <id>", "script --line 3 --sheet film",
    "    Free. Show what changes, what stays and the estimated cost. Wait for a yes before ordering."),
  entry("sheet use", "<result-id> --sheet <id> [--at <revision>] [--request <id>]", "host-v1 --sheet film",
    "    Restore an earlier version and matching shots for free."),
  entry("sheet limit", "(<dollars> | --quote <id>) --sheet <id>", "2.50 --sheet film", "    If the member's yes covers this total, accept with --quote. Otherwise ask first."),
  entry("sheet approve", "(idea|script|preview|film) " + write, "idea " + edit),
  entry("sheet save", "<kind> <name> --file <text> [--ref <id> ...] " + write, "idea Idea --file idea.txt " + edit, guide),
  entry("sheet import", "clip|picture|voice|proxy|source <name> --file <media> [--ref <id> ...] " + write, "picture mug --file cup.png " + edit),
  entry("sheet feedback", "--file <text> [--target <id>] [--score <1-10>] [--time <seconds>] " + write, "--file notes.txt " + edit),
  entry("sheet pull", "<id> --sheet <id> --out <new-file>", "product --sheet film --out pack.png"),
  entry("sheet finish", "--file <film.mp4> [--ref <id> ...] [--allow-mix] " + write, "--file final.mp4 " + edit),
  ...["actor", "location", "prop"].map((tool, i) => entry(tool,
    "<name> (" + (i ? "(--say <text> | --file <text>)" : "[--type <id>] [--say <text> | --file <text>]") + " [--ref <id> ...] [--style <id> | --look-file <text>] | --saved <id>" + (i === 2 ? " | --product-photo" : "") + ")",
    ['host --say "Friendly florist" --product soap', 'room --say "Sunny kitchen" --sheet film',
      "pack --file pack.txt --ref product --sheet film"][i], look + "\n" + common)),
  entry("voice", "<name> (--say <words> | --file <text>) (--description <text> | --design-file <text> | --voice <name-or-id>)",
    "host --voice Liam --file words.txt --sheet film",
    "    Use a built-in voice or describe a new voice for three samples. Give a fresh 100–150 character audition for design. On a new --narrator sheet, use --narrator with only the narrator's lines. Leave it off for an on-camera voice.\n" + common),
  entry("song", "<name> (--lyrics-file <text> | --instrumental) --style-file <text> --seconds <10-360>",
    "theme --lyrics-file lyrics.txt --style-file style.txt --seconds 30 --sheet film", common),
  entry("song pick", "<take-id> --sheet <id>", "theme-2 --sheet film", guide),
  entry("clip", "<name> --scene-file <text> --seconds <n> --ref <id> [--ref <id> ...] (--lines-file <text> | --silent) [--style <id> | --look-file <text>]",
    "intro --scene-file scene.txt --seconds 5 --ref product --silent --sheet film",
    "    Give each picture and voice ID. Use [[1]], [[2]] in the finished scene for successive lines.\n" +
    "    For repeated words give --line <first script line>. Use --allow-mix on clip or finish only for a deliberate mix of versions.\n" + look + "\n" + common),
  entry("models", "[--json]", "--json"),
  entry("quote", "<actor|location|prop|voice|song|clip> <name> <order flags>", 'actor host --say "Friendly florist"',
    "    Use the same inputs as the order, including --style and actor --type when chosen. Always put ad and brand text in files. No order is placed."),
].join("\n");

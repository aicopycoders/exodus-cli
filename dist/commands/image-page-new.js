import { choicesOf, listOf, scriptOf } from "../lib/image-order-args.js";
import { linesOf, ORDER_TYPES, orderType } from "../lib/image-order-lines.js";
import { readMix } from "../lib/mixed-ask.js";
import { isError } from "../lib/text-flag.js";
export const oneOf = (all) => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} or ${all.at(-1)}`;
export const LISTED_BY = {
    native: "exodus image natives", template: "exodus template ad-types", meme: "exodus image memes", "visual-format": "exodus image visual-formats",
};
export const unnamed = (type) => ({ error: `Every ${type.replace("-", " ")} on the page is picked by its name, like --add "<name>=3". See them with: ${LISTED_BY[type]}` });
const ANY = ["auto", "auto-visual-format"];
const eachOnce = (kinds) => kinds.reduce((all, kind) => {
    const isIt = ({ type, name }) => type === kind.type && name === kind.name;
    return all.some(isIt) ? all.map((one) => isIt(one) ? { ...one, count: one.count + kind.count } : one) : [...all, kind];
}, []);
function kindsOf({ type, ...ordered }) {
    return linesOf({ type, ...ordered, aspects: ["1:1"] }).map(({ nativeKind, adType, memeFormat, count = 1 }) => {
        const plain = type === "copy-derived" ? type : "reptile", name = nativeKind ?? adType ?? memeFormat;
        return name === undefined ? { type: plain, name: plain, count } : { type, name, count };
    });
}
const FOR_KINDS = ["type", "format", "count", "make"];
function readKinds(values, read, cwd) {
    const given = FOR_KINDS.filter((name) => values[name] !== undefined), { type, make } = values;
    if (!given.length)
        return undefined;
    if (given.length === 1 && make?.trim().toLowerCase() === "none")
        return [];
    if (type !== undefined && !orderType(type))
        return { error: `--type is ${oneOf(ORDER_TYPES)}. "${type}" isn't one.` };
    const mix = readMix([...given.map((name) => `--${name}=${values[name]}`), "--ad=the script"], read, cwd);
    if (isError(mix))
        return mix;
    const ordered = "kinds" in mix ? mix.kinds : [], kinds = ordered.map((kind) => ({ type: kind.type, asked: kindsOf(kind) }));
    const auto = kinds.find(({ asked }) => asked.some(({ name }) => ANY.includes(name)));
    return auto ? unnamed(auto.type) : eachOnce(kinds.flatMap(({ asked }) => asked));
}
export function countedName(typed) {
    const [, name, count = "1"] = /^([^=]*?)\s*(?:=\s*(.*))?$/.exec(typed);
    return { name, count: /^\d{1,3}$/.test(count) ? Number(count) : 0 };
}
export function readNew(values, { many, on }, read, cwd) {
    if (on.has("realistic") && on.has("no-realistic"))
        return { error: "Use one of --realistic and --no-realistic, not both." };
    const said = scriptOf({ values }, read);
    if (isError(said))
        return said;
    const { phone, style } = values, camera = phone === undefined ? undefined : choicesOf({ values: { phone, ...(style ? { style } : {}) }, on: new Set() }, read);
    if (isError(camera))
        return camera;
    const withFormat = (format) => readKinds({ ...values, ...(format ? { format } : {}) }, read, cwd), asTyped = withFormat(), names = listOf(values.format);
    const kinds = isError(asTyped) && names.length > 1 ? withFormat(names[0]) : asTyped, { add = [], drop = [] } = many;
    if (isError(kinds))
        return kinds;
    if (!add.flatMap(listOf).map(countedName).every(({ name, count }) => name && count))
        return { error: '--add takes names with a number, like "caught myself on camera=3, testimonial=1".' };
    return {
        left: said?.left,
        picks: {
            ...(said ? { script: said.copy } : {}),
            ...(camera?.phone === "newer" ? { phone: "newer" } : camera ? { phone: null, style: null } : {}),
            ...(on.has("realistic") || on.has("no-realistic") ? { realistic: on.has("realistic") } : {}),
        },
        ...(kinds || add.length || drop.length ? { change: { kinds, format: values.format, withFormat, add, drop } } : {}),
    };
}

function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++)
            next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
        row = next;
    }
    return row[b.length];
}
export function closest(typed, options) {
    const [best] = options.map((option) => ({ option, off: distance(typed, option) })).sort((a, b) => a.off - b.off);
    return best && best.off <= Math.max(1, Math.floor(typed.length / 3)) ? best.option : null;
}
export function leftEmpty(args, takes) {
    const empty = args.find((arg, at) => args[at + 1]?.startsWith("--") && takes.some((name) => arg === `--${name}`));
    return empty === undefined ? null : { error: `${empty} needs a value.` };
}
export function readOptions(args, rules) {
    const known = [...rules.takes, ...rules.switches];
    const values = {}, many = {}, on = new Set(), words = [];
    for (let i = 0; i < args.length; i++) {
        if (!args[i].startsWith("--")) {
            words.push(args[i]);
            continue;
        }
        const [, name, inline] = /^--([^=]*)(?:=([\s\S]*))?$/.exec(args[i]);
        if (!known.includes(name)) {
            const meant = rules.alsoCalled?.[name] ?? closest(name, known);
            return { error: `--${name} isn't an option here. ${meant ? `Did you mean --${meant}?` : rules.instead ?? `See the list with: ${rules.help}`}` };
        }
        const again = rules.repeats?.includes(name);
        if ((name in values && !again) || on.has(name))
            return { error: `--${name} is there twice. Keep one.` };
        if (rules.switches.includes(name)) {
            if (inline !== undefined)
                return { error: `--${name} takes no value.` };
            on.add(name);
            continue;
        }
        const value = inline ?? (args[i + 1]?.startsWith("--") ? undefined : args[++i]);
        if (!value?.trim())
            return { error: `--${name} needs a value.` };
        values[name] ??= value;
        if (again)
            many[name] = [...(many[name] ?? []), value];
    }
    return { values, many, on, words };
}

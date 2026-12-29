// Reads a command's options and refuses what it doesn't know, before anything is sent: a misspelt option on a paid
// order would otherwise be dropped without a word.
export interface OptionRules {
  /** Options that take a value. */
  takes: readonly string[];
  switches: readonly string[];
  /** Those of `takes` that may be there more than once. */
  repeats?: readonly string[];
  /** Other words people use for an option, so the answer can name the real one. */
  alsoCalled?: Record<string, string>;
  /** Shown when nothing is close: where the list of options is. */
  help: string;
  /** Said in its place, by a command that knows a better one to send people to. */
  instead?: string;
}
/** `many` has every value of an option that may repeat; `values` has its first. */
export interface ReadOptions { values: Record<string, string>; many: Record<string, string[]>; on: Set<string>; words: string[] }

/** How many letters to add, drop or change to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/** The nearest option, or null when nothing is near enough to be a typing slip. */
export function closest(typed: string, options: readonly string[]): string | null {
  const [best] = options.map((option) => ({ option, off: distance(typed, option) })).sort((a, b) => a.off - b.off);
  return best && best.off <= Math.max(1, Math.floor(typed.length / 3)) ? best.option : null;
}

/** Asked before a command takes options out for itself: what then stands after an empty one would become its value. */
export function leftEmpty(args: readonly string[], takes: readonly string[]): { error: string } | null {
  const empty = args.find((arg, at) => args[at + 1]?.startsWith("--") && takes.some((name) => arg === `--${name}`));
  return empty === undefined ? null : { error: `${empty} needs a value.` };
}

export function readOptions(args: readonly string[], rules: OptionRules): ReadOptions | { error: string } {
  const known = [...rules.takes, ...rules.switches];
  const values: Record<string, string> = {}, many: Record<string, string[]> = {}, on = new Set<string>(), words: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith("--")) {
      words.push(args[i]);
      continue;
    }
    const [, name, inline] = /^--([^=]*)(?:=([\s\S]*))?$/.exec(args[i])!;
    if (!known.includes(name)) {
      const meant = rules.alsoCalled?.[name] ?? closest(name, known);
      return { error: `--${name} isn't an option here. ${meant ? `Did you mean --${meant}?` : rules.instead ?? `See the list with: ${rules.help}`}` };
    }
    const again = rules.repeats?.includes(name);
    if ((name in values && !again) || on.has(name)) return { error: `--${name} is there twice. Keep one.` };
    if (rules.switches.includes(name)) {
      if (inline !== undefined) return { error: `--${name} takes no value.` };
      on.add(name);
      continue;
    }
    const value = inline ?? (args[i + 1]?.startsWith("--") ? undefined : args[++i]);
    if (!value?.trim()) return { error: `--${name} needs a value.` };
    values[name] ??= value;
    if (again) many[name] = [...(many[name] ?? []), value];
  }
  return { values, many, on, words };
}

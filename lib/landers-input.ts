import { readLocalBytes } from './landers-local-file.js';
import { basename, extname } from 'node:path';
import { promptChoice, promptText } from './prompts.js';
import type { FlagOccurrence } from './args.js';
import type { Ask } from './landers-api.js';

export async function pick<T>(label: string, items: T[], display: (item: T) => string) {
  if (!items.length) throw new Error(`No choices available: ${label}`);
  const key = await promptChoice(label, items.map((item, i) => ({ key: String(i + 1), label: display(item) })));
  return items[Number(key) - 1];
}
export async function text(label: string) {
  for (;;) {
    const value = await promptText(label);
    if (value) return value;
    console.error('Please enter a value.');
  }
}
export async function promptAnswer(ask: Ask | null): Promise<string | undefined> {
  if (!ask) return undefined;
  switch (ask.kind) {
    case 'choice': return (await pick(ask.label, [{ label: 'Template choice', value: undefined }, ...ask.choices], o => o.label)).value;
    case 'quiz-count':
    case 'quiz-outcomes':
    case 'count': return await promptText(`${ask.label} (${ask.range.min}–${ask.range.max}; Enter for template choice: ${ask.range.default})`) || undefined;
    case 'calc-metric': return await promptText(`${ask.label}${ask.hint ? ` — ${ask.hint}` : ''} (Enter to skip):`) || undefined;
    case 'picture': return await promptText(`${ask.label}: ${ask.upload.ask} Image file path (Enter to skip):`) || undefined;
    case 'five-picks': {
      console.log(`${ask.label} — enter ${ask.lines} real names, top pick first.`);
      const lines = []; for (let i = 1; i <= ask.lines; i++) lines.push(await text(`Pick ${i}:`));
      return lines.join('\n');
    }
    case 'real-input': return await promptText(`${ask.label}${ask.hint ? ` — ${ask.hint}` : ''} (Enter to skip):`) || undefined;
    case 'video': return await promptText(`${ask.label} (HTTPS video link, Enter to skip):`) || undefined;
    default: throw new Error('Unrecognized template question. Update the CLI.');
  }
}
const imageTypes: Record<string, string> = { '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif' };
export async function readPictureFile(value: string) {
  const contentType = imageTypes[extname(value).toLowerCase()];
  if (!contentType) throw new Error('Choose a JPEG, PNG, WebP, AVIF or GIF picture.');
  return { filename: basename(value), contentType, base64: (await readLocalBytes(value, 10 * 1024 * 1024)).toString('base64') };
}
export async function answerFor(ask: Ask | null, value: string | undefined) {
  if (!ask) {
    if (value !== undefined) throw new Error('This template does not ask for --answer.');
    return undefined;
  }
  if (ask.kind === 'five-picks' && value?.split(/\r?\n/).filter(s => s.trim()).length !== ask.lines) throw new Error(`${ask.label}: supply ${ask.lines} real names, one per line.`);
  if (!value) return undefined;
  if ('maxLength' in ask && value.length > ask.maxLength) throw new Error(`${ask.label}: limit is ${ask.maxLength} characters.`);
  if (ask.kind === 'picture') return readPictureFile(value);
  if (ask.kind === 'choice' && !ask.choices.some(c => c.value === value)) throw new Error(`${ask.label}: choose ${ask.choices.map(c => c.value).join(', ')}.`);
  if ((ask.kind === 'count' || ask.kind === 'quiz-count' || ask.kind === 'quiz-outcomes') && (!/^\d+$/.test(value) || +value < ask.range.min || +value > ask.range.max)) {
    throw new Error(`${ask.label}: choose a count from ${ask.range.min} to ${ask.range.max}.`);
  }
  return value;
}

const ALWAYS_BOOL_FLAGS = new Set([
  'json', 'yes', 'wait', 'fill-gaps', 'brand-photos', 'run', 'all-sections', 'variations',
  'first-draw', 'review-image-plan', 'as-variation', 'confirm-pictures',
  'generate', 'private', 'winners', 'all', 'help', 'fail-on-error',
]);

function isBoolFlagForSub(key: string, sub: string | undefined): boolean {
  if (ALWAYS_BOOL_FLAGS.has(key)) return true;
  if (key === 'archived' && sub === 'library-list') return true;
  if (key === 'capture' && sub === 'visual-review') return true;
  return false;
}

export interface ParsedLandersInvocation {
  sub: string | undefined;
  positionals: string[];
  flags: Record<string, string | boolean>;
  occurrences: FlagOccurrence[];
  rawAfterSub: string[];
}

/**
 * Normalizes `exodus landers` arguments from `process.argv.slice(3)` + `parseArgs` output:
 * - Supports `--flag=value` syntax across all Landers subcommands while preserving `occurrences`.
 * - Prevents boolean switches (like `--json`, `--yes`, `--no-wait`) from swallowing positional args
 *   such as `exodus landers status --json <id>` or `exodus landers --json status <id>`.
 * - Preserves direct unit-test invocations `run(flags)` where flags are passed programmatically.
 */
export function parseLandersInvocation(
  argvRest: string[],
  rawFlags: Record<string, string | boolean>,
  incomingOccurrences?: FlagOccurrence[],
): ParsedLandersInvocation {
  const flags: Record<string, string | boolean> = {};
  const occurrences: FlagOccurrence[] = [];
  const positionals: string[] = [];
  const fromArgv = new Set<string>();
  let sub: string | undefined;
  let subIndex = -1;
  let afterDoubleDash = false;

  let i = 0;
  while (i < argvRest.length) {
    const arg = argvRest[i]!;
    if (afterDoubleDash) {
      if (sub === undefined) {
        sub = arg;
        subIndex = i;
      } else {
        positionals.push(arg);
      }
      i++;
      continue;
    }
    if (arg === '--') {
      afterDoubleDash = true;
      i++;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      flags.help = true;
      fromArgv.add('help');
      i++;
      continue;
    }
    if (arg.startsWith('--') && arg.length > 2) {
      const rawKey = arg.slice(2);
      const eq = rawKey.indexOf('=');
      if (eq !== -1) {
        const key = rawKey.slice(0, eq);
        const val = rawKey.slice(eq + 1);
        occurrences.push({ flag: key, value: val });
        flags[key] = val;
        fromArgv.add(key);
        i++;
        continue;
      }
      if (rawKey.startsWith('no-') && rawKey.length > 3) {
        const baseKey = rawKey.slice(3);
        occurrences.push({ flag: rawKey, value: undefined });
        flags[baseKey] = false;
        fromArgv.add(baseKey);
        i++;
        continue;
      }
      if (isBoolFlagForSub(rawKey, sub)) {
        occurrences.push({ flag: rawKey, value: undefined });
        flags[rawKey] = true;
        fromArgv.add(rawKey);
        i++;
        continue;
      }
      const next = argvRest[i + 1];
      if (next !== undefined && !next.startsWith('--') && next !== '-h') {
        occurrences.push({ flag: rawKey, value: next });
        flags[rawKey] = next;
        fromArgv.add(rawKey);
        i += 2;
      } else {
        occurrences.push({ flag: rawKey, value: undefined });
        flags[rawKey] = true;
        fromArgv.add(rawKey);
        i++;
      }
      continue;
    }
    if (sub === undefined) {
      sub = arg;
      subIndex = i;
    } else {
      positionals.push(arg);
    }
    i++;
  }

  for (const [rawKey, rawVal] of Object.entries(rawFlags)) {
    const eq = rawKey.indexOf('=');
    if (eq !== -1) {
      const key = rawKey.slice(0, eq);
      const val = rawKey.slice(eq + 1);
      if (!fromArgv.has(key)) {
        flags[key] = val;
        occurrences.push({ flag: key, value: val });
      }
    } else if (!fromArgv.has(rawKey)) {
      flags[rawKey] = rawVal;
    }
  }

  const finalOccurrences = occurrences.length > 0 ? occurrences : (incomingOccurrences ?? []);
  const rawAfterSub: string[] = [];
  for (let j = 0; j < argvRest.length; j++) {
    if (j === subIndex) continue;
    const tok = argvRest[j]!;
    if (tok.startsWith('--cursor=')) {
      rawAfterSub.push('--cursor', tok.slice('--cursor='.length));
    } else {
      rawAfterSub.push(tok);
    }
  }

  return { sub, positionals, flags, occurrences: finalOccurrences, rawAfterSub };
}

export interface StrictInvocationGuard {
  positionals?: string[];
  occurrences?: FlagOccurrence[];
}

export function hasDuplicateFlagOccurrence(occurrences: FlagOccurrence[] | undefined): boolean {
  if (!occurrences?.length) return false;
  const seen = new Set<string>();
  for (const occ of occurrences) {
    const key = occ.flag.startsWith('no-') && occ.flag.length > 3 ? occ.flag.slice(3) : occ.flag;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

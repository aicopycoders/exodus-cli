/**
 * The press line's middle dot ("Shoot it · at most $8.00", COP-614) as this console can show it (COP-626, Brad's note 5
 * on #5711). A Windows console not set to UTF-8 may show "·" as garbage, so there it is a plain "-". The rule: on
 * Windows the console is UTF-8 only when the environment says so (Windows Terminal sets WT_SESSION; LC_ALL, LC_CTYPE or
 * LANG holds UTF-8); every other system is taken as UTF-8.
 */

type Env = Record<string, string | undefined>;

/** True when this console shows UTF-8 text, by the rule above. */
export function consoleIsUtf8(env: Env = process.env, platform: string = process.platform): boolean {
  if (platform !== "win32") return true;
  if (env.WT_SESSION) return true;
  return [env.LC_ALL, env.LC_CTYPE, env.LANG].some((value) => /utf-?8/i.test(value ?? ""));
}

/** A line the server wrote, with each middle dot a plain "-" on a console that is not UTF-8. */
export function consoleDot(line: string, env: Env = process.env, platform: string = process.platform): string {
  return consoleIsUtf8(env, platform) ? line : line.replaceAll("·", "-");
}

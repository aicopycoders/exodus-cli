export function consoleIsUtf8(env = process.env, platform = process.platform) {
    if (platform !== "win32")
        return true;
    if (env.WT_SESSION)
        return true;
    return [env.LC_ALL, env.LC_CTYPE, env.LANG].some((value) => /utf-?8/i.test(value ?? ""));
}
export function consoleDot(line, env = process.env, platform = process.platform) {
    return consoleIsUtf8(env, platform) ? line : line.replaceAll("·", "-");
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
export const AGENTS = [
    {
        id: "claude-code",
        label: "Claude Code",
        bins: ["claude"],
        homeDirs: [".claude"],
        restart: "Claude Code: the skills load in the same chat. If one does not appear, run /reload-skills.",
    },
    {
        id: "codex",
        label: "Codex",
        bins: ["codex"],
        homeDirs: [".codex"],
        restart: "Codex: it sees the new skills on its own.",
    },
    {
        id: "cursor",
        label: "Cursor",
        bins: ["cursor"],
        homeDirs: [".cursor"],
        restart: "Cursor: start a new chat to load the skills.",
    },
    {
        id: "antigravity",
        label: "Antigravity",
        bins: ["agy"],
        homeDirs: [path.join(".gemini", "antigravity")],
        restart: "Antigravity: start a new chat to load the skills.",
    },
    {
        id: "grok-build",
        label: "Grok Build terminal",
        bins: ["grok"],
        homeDirs: [".grok"],
        restart: "Grok Build terminal: start a new chat to load the skills.",
    },
];
function isFile(p) {
    try {
        return fs.statSync(p).isFile();
    }
    catch {
        return false;
    }
}
function isDir(p) {
    try {
        return fs.statSync(p).isDirectory();
    }
    catch {
        return false;
    }
}
function onPath(bin, env, platform) {
    const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);
    const names = platform === "win32" ? [`${bin}.exe`, `${bin}.cmd`, `${bin}.bat`, bin] : [bin];
    return dirs.some((dir) => names.some((name) => isFile(path.join(dir, name))));
}
export function findAgents(input = {}) {
    const env = input.env ?? process.env;
    const home = input.home ?? os.homedir();
    const platform = input.platform ?? process.platform;
    const found = [];
    for (const agent of AGENTS) {
        const seen = [];
        if (agent.bins.some((bin) => onPath(bin, env, platform)))
            seen.push("path");
        if (agent.homeDirs.some((dir) => isDir(path.join(home, dir))))
            seen.push("home");
        if (seen.length > 0)
            found.push({ id: agent.id, label: agent.label, restart: agent.restart, seen });
    }
    return found;
}

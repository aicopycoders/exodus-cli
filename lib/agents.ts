import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The coding agents `exodus init`, `update` and `setup` look for on this computer. Only for labels and the restart
 * text: every run writes `.claude/skills/`, `.agents/skills/`, `AGENTS.md` and `CLAUDE.md` whatever is found. The one
 * folder written only when its agent is found is `.grok/skills/`, for Grok Build's terminal.
 *
 * Where each reads its skills and when it picks new ones up, from each agent's docs (read 2026-12-13):
 * Claude Code https://code.claude.com/docs/en/skills ("If a new skill doesn't appear, run /reload-skills"),
 * Codex https://learn.chatgpt.com/docs/build-skills ("detects skill changes automatically"),
 * Cursor (Grok Build) https://docs.grok.com/build/agents-window/skills, Antigravity https://antigravity.google/docs/skills/.
 * When Cursor and Antigravity pick up a new skill is not in their docs, so they are told to start a new chat.
 */
export type AgentId = "claude-code" | "codex" | "cursor" | "antigravity" | "grok-build";

export interface AgentSpec {
  id: AgentId;
  label: string;
  /** Program names on PATH. */
  bins: readonly string[];
  /** Folders under the home folder that the agent makes. */
  homeDirs: readonly string[];
  /** What the member does so the agent sees new or refreshed skills. */
  restart: string;
}

export const AGENTS: readonly AgentSpec[] = [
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

export interface FoundAgent {
  id: AgentId;
  label: string;
  restart: string;
  /** How it was found: its program on PATH, its folder in the home folder, or both. */
  seen: Array<"path" | "home">;
}

export interface FindAgentsInput {
  env?: Readonly<Record<string, string | undefined>>;
  home?: string;
  platform?: NodeJS.Platform;
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function onPath(bin: string, env: Readonly<Record<string, string | undefined>>, platform: NodeJS.Platform): boolean {
  const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);
  const names = platform === "win32" ? [`${bin}.exe`, `${bin}.cmd`, `${bin}.bat`, bin] : [bin];
  return dirs.some((dir) => names.some((name) => isFile(path.join(dir, name))));
}

/** The agents found on this computer, in AGENTS order. Reads only PATH and the home folder; runs nothing. */
export function findAgents(input: FindAgentsInput = {}): FoundAgent[] {
  const env = input.env ?? process.env;
  const home = input.home ?? os.homedir();
  const platform = input.platform ?? process.platform;
  const found: FoundAgent[] = [];
  for (const agent of AGENTS) {
    const seen: FoundAgent["seen"] = [];
    if (agent.bins.some((bin) => onPath(bin, env, platform))) seen.push("path");
    if (agent.homeDirs.some((dir) => isDir(path.join(home, dir)))) seen.push("home");
    if (seen.length > 0) found.push({ id: agent.id, label: agent.label, restart: agent.restart, seen });
  }
  return found;
}

export type AgentId = "claude-code" | "codex" | "cursor" | "antigravity" | "grok-build";
export interface AgentSpec {
    id: AgentId;
    label: string;
    bins: readonly string[];
    homeDirs: readonly string[];
    restart: string;
}
export declare const AGENTS: readonly AgentSpec[];
export interface FoundAgent {
    id: AgentId;
    label: string;
    restart: string;
    seen: Array<"path" | "home">;
}
export interface FindAgentsInput {
    env?: Readonly<Record<string, string | undefined>>;
    home?: string;
    platform?: NodeJS.Platform;
}
export declare function findAgents(input?: FindAgentsInput): FoundAgent[];

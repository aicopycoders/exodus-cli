import { type FoundAgent } from "../lib/agents.js";
import { type DeviceDeps } from "../lib/device-login.js";
export declare const helpText: string;
export interface SetupDeps extends DeviceDeps {
    isTTY: boolean;
    openBrowser: (link: string) => boolean;
    agents?: FoundAgent[];
    pullKeys: (root: string, kept: boolean) => Promise<{
        count: number;
        heldBack: string[];
    } | null>;
    syncBrands: (root: string) => Promise<string[] | null>;
    out: (line: string) => void;
}
export interface SetupResult {
    exitCode: 0 | 1 | 2;
    json: Record<string, unknown>;
}
export declare function pickAgent(flag: unknown, agents: readonly FoundAgent[]): string;
export declare function runSetup(root: string, flags: Record<string, string | boolean>, deps: SetupDeps): Promise<SetupResult>;
export declare function setupRoot(flags: Record<string, string | boolean>, cwd?: string): string;
export declare function run(flags: Record<string, string | boolean>): Promise<void>;

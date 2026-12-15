export declare const PROVIDER_ENV_MAP: Record<string, string>;
export declare const SERVER_RESOLVED_PROVIDERS: Set<string>;
export interface RemoteKeys {
    keys: Record<string, string>;
    failed: string[];
}
export declare function fetchRemoteKeys(): Promise<RemoteKeys>;
export declare function resolveEnvFilePath(): string;
export interface UpsertResult {
    name: string;
    action: "added" | "updated" | "unchanged";
}
export declare function upsertEnvVars(filePath: string, vars: Record<string, string>): UpsertResult[];
export declare function mapKeysToEnvVars(keys: Record<string, string>): {
    vars: Record<string, string>;
    serverResolved: string[];
    skipped: string[];
};
export declare const DEFAULT_GENESIS_BASE_URL = "https://gas.copycoders.ai/api/v1";
export declare function readEnvValue(filePath: string, name: string): string | undefined;
export declare function genesisBaseUrlToAdd(filePath: string): Record<string, string>;
export declare const KEYS_SENT_TO_GENESIS: string[];
export declare function genesisServerRefusal(envPath: string, keySource: string, env?: Record<string, string | undefined>): string | null;
export declare function keysToWrite(envPath: string, vars: Record<string, string>, keySource: string, env?: Record<string, string | undefined>): {
    write: Record<string, string>;
    withheld: string[];
    refusal: string | null;
    heldBefore: string[];
};
export declare function genesisRefusalLines(envPath: string, withheld: string[], refusal: string, heldBefore: string[]): string[];
export type GenesisKeyAnswer = "accepted" | "refused" | "unchecked";
export declare function checkGenesisKey(baseUrl: string, key: string, fetchImpl?: typeof fetch): Promise<GenesisKeyAnswer>;
export declare const GENESIS_KEY_REFUSED_LINES: string[];
export declare function pullKeysInto(root: string, kept: boolean): Promise<{
    count: number;
    heldBack: string[];
} | null>;

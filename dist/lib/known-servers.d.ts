export declare const ALLOW_SERVER_ENV = "EXODUS_ALLOW_SERVER";
export declare const API_URL_NAMES: readonly ["EXODUS_API_URL", "CONVEX_SITE_URL"];
export declare const API_KEY_NAMES: readonly ["EXODUS_API_KEY", "VAD_API_KEY"];
export declare const FROM_SHELL = "shell";
export declare function fileSource(envPath: string): string;
export declare function noteCopiedFromFile(name: string, value: string, envPath: string): void;
export declare function forgetCopiedFromFileForTest(): void;
export declare function envForChildCli(): NodeJS.ProcessEnv;
export declare function envSetting(names: readonly string[], env?: Record<string, string | undefined>): {
    value: string;
    source: string;
};
export declare const EXODUS_HOSTS: ReadonlySet<string>;
export declare const GENESIS_HOSTS: ReadonlySet<string>;
export declare function dashboardOfBackend(apiUrl: string): string | null;
export declare function serverRefusal(address: string, from: {
    sameSource: boolean;
    env?: Record<string, string | undefined>;
}, known?: ReadonlySet<string>): string | null;
export declare function signInRefusal(dashboard: string, env?: Record<string, string | undefined>): string | null;

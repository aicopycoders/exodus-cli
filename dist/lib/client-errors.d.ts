export declare const SETUP_REQUIRED_MESSAGE = "Exodus is not set up in this folder yet. Run exodus init and paste your .env block from Settings \u2192 Claude Code.";
export declare const MISSING_API_KEY_MESSAGE = "EXODUS_API_KEY is missing. Run exodus init and paste your .env block from Settings \u2192 Claude Code.";
export declare function hostOfUrl(url: string): string;
export declare function apiConfigError(apiUrl: string, apiKey: string): string | null;
export declare function dashboardConfigError(apiUrl: string, apiKey: string, dashboardOverride?: string): string | null;
export declare function formatNetworkError(url: string): string;
export declare function formatNonJsonError(status: number, reqPath: string, text: string): string;

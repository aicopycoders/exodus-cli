export declare const SETUP_REQUIRED_MESSAGE: string;
export declare const MISSING_API_KEY_MESSAGE: string;
export declare function hostOfUrl(url: string): string;
export declare function apiConfigError(apiUrl: string, apiKey: string): string | null;
export declare function dashboardConfigError(apiUrl: string, apiKey: string, dashboardOverride?: string): string | null;
export declare function formatNetworkError(url: string): string;
export declare function formatNonJsonError(status: number, reqPath: string, text: string): string;

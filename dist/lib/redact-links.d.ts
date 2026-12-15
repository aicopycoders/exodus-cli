export declare const CONVEX_STORAGE_URL_RE: RegExp;
export declare const KNOWN_KEY_RE: RegExp;
export declare const MEMBER_KEY_RE: RegExp;
export declare function redactLinks(raw: string): string;
export declare function memberText(raw: string, keepLinks?: boolean): string;
export declare function hasPrivateText(value: unknown): boolean;
export declare function workflowText(text: string): string;
export declare function workflowField(key: string, value: unknown): unknown;
export declare function discoveryText(field: string, value: string): string;

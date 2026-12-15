export declare const captureFlags: readonly ["capture-action", "capture-email", "capture-name", "capture-consent", "capture-hidden"];
export declare function captureFields(flags: Record<string, string | boolean>): Record<string, string> | undefined;

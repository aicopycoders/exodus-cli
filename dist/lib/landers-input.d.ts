import type { FlagOccurrence } from './args.js';
import type { Ask } from './landers-api.js';
export declare function pageLook(flags: Record<string, string | boolean>, designs?: readonly string[]): {
    redesign?: string | undefined;
    lookId?: string | undefined;
    templateLook: string;
};
export declare function pick<T>(label: string, items: T[], display: (item: T) => string): Promise<T>;
export declare function text(label: string): Promise<string>;
export declare function promptAnswer(ask: Ask | null): Promise<string | undefined>;
export declare function readPictureFile(value: string): Promise<{
    filename: string;
    contentType: string;
    base64: string;
}>;
export declare function memberImages(flag: string | boolean | undefined, occurrences: FlagOccurrence[], room?: number): Promise<{
    bytes: Buffer<ArrayBuffer>;
    contentType: string;
    size: number;
    sha256: string;
}[] | undefined>;
export declare function answerFor(ask: Ask | null, value: string | undefined): Promise<string | {
    filename: string;
    contentType: string;
    base64: string;
} | undefined>;
export interface ParsedLandersInvocation {
    sub: string | undefined;
    positionals: string[];
    flags: Record<string, string | boolean>;
    occurrences: FlagOccurrence[];
    rawAfterSub: string[];
}
export declare function parseLandersInvocation(argvRest: string[], rawFlags: Record<string, string | boolean>, incomingOccurrences?: FlagOccurrence[]): ParsedLandersInvocation;
export interface StrictInvocationGuard {
    positionals?: string[];
    occurrences?: FlagOccurrence[];
}
export declare function hasDuplicateFlagOccurrence(occurrences: FlagOccurrence[] | undefined): boolean;

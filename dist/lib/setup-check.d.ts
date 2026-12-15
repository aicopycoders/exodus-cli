import type { FoundAgent } from "./agents.js";
export type KeyCheck = {
    kind: "works";
    brand: string | null;
    brandSlug: string | null;
    email: string | null;
} | {
    kind: "refused";
    status: number;
} | {
    kind: "unreachable";
    message: string;
};
export declare function checkKey(fetchImpl: typeof fetch, apiUrl: string, key: string, opts: {
    setupCheck?: boolean;
    addressFromElsewhere: boolean;
}): Promise<KeyCheck>;
export declare function changedGuideFiles(root: string): string[];
export interface SetupStatus {
    ready: boolean;
    agents: {
        id: string;
        label: string;
    }[];
    skillsCurrent: boolean;
    skillsVersion: string | null;
    cliVersion: string;
    guideFilesOurs: boolean;
    changedGuideFiles: string[];
    key: {
        present: boolean;
        works: boolean | null;
        lastFour: string | null;
        line: string | null;
    };
    account: string | null;
    brand: string | null;
    problem: string | null;
}
export declare function setupStatus(root: string, agents: readonly FoundAgent[], fetchImpl: typeof fetch): Promise<SetupStatus>;
export declare function statusLines(s: SetupStatus, login?: string | null): string[];

import type { Job } from './landers-api.js';
export declare const checkHelp = "exodus landers check PAGE --version ID [--run [--request-key UUID]] [--json]\n  Read the saved Page Check. --run checks this version, or checks it again if already checked. Retry a submission with the same request key.";
type Pin = {
    pageId: string;
    versionId: string;
    sequence: number;
};
export type CheckResult = Pin & ({
    action: 'check' | 'recheck';
    jobId: string;
    status: Job['status'];
} | {
    action: 'read';
    check: null | {
        status: 'passed' | 'failed' | 'unavailable';
        downloadCheck: 'passed' | 'failed' | 'unverified';
        failures: number;
        details: null | {
            missingPictures: {
                slot: string;
                label: string;
                reason: string;
                sliceId?: string;
            }[];
            findings: {
                label: string;
                message: string;
            }[];
        };
    };
});
export declare function runCheckCommand(workspaceId: string, pageId: string, flags: Record<string, string | boolean>): Promise<string>;
export {};

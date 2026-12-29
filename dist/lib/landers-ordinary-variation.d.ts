import { type StrictInvocationGuard } from './landers-input.js';
export declare const ordinaryVariationSwitches: {
    'variation-propose': string[];
    'variation-inspect': string[];
    'variation-confirm': string[];
    'variation-retry': string[];
};
export declare const ordinaryVariationHelp = "  exodus landers variation-propose PAGE --version CURRENT --direction TEXT --picture-section SLICE --picture IMAGE_ID [--section SLICE] --image PATH [--sha256 HASH] [--json]\n      Private $0 imported ZIP only. Get --picture-section and --picture from edit-targets PAGE --version CURRENT --variations. Listing does not approve a replacement. Supply one JPEG, PNG, WebP or still GIF up to 2 MB, or --upload FILE_ID --sha256 HASH instead. No page is changed by proposing.\n  exodus landers variation-inspect PAGE --version CURRENT --proposal REQUEST --attempt PROPOSAL_ATTEMPT [--json]\n  exodus landers variation-confirm PAGE --version CURRENT --proposal REQUEST --attempt PROPOSAL_ATTEMPT --digest PROPOSAL_SHA256 --yes [--json]\n      Read the saved proposal before confirming one separate page. Inspect the same proposal and attempt for the result.\n  exodus landers variation-retry PAGE --version CURRENT --proposal REQUEST --attempt PROPOSAL_ATTEMPT --job FAILED_ID --failed-attempt N --digest SHA256 --yes [--json]\n      Only for an inspected retryable failure. Use its input digest for a proposal, its saved proposal digest for a fork. If delivery is unconfirmed, repeat the unchanged command instead.";
type Flags = Record<string, string | boolean>;
export declare function ordinaryVariationCommand(command: keyof typeof ordinaryVariationSwitches, pageId: string, flags: Flags, guard?: StrictInvocationGuard): Promise<string>;
export {};

import { type StrictInvocationGuard } from './landers-input.js';
export declare const formatVariationHelp = "exodus landers variation PAGE --version CURRENT --template sales/pdp-confirmation --direction TEXT --request-key UUID --yes [--json]\n  Private $0 stand-in: only an eligible current approved sales/pdp-cold-bundle checkout can use this format. Retry with the same UUID and unchanged command.";
export declare function formatVariationCommand(pageId: string, flags: Record<string, string | boolean>, guard?: StrictInvocationGuard): Promise<string>;

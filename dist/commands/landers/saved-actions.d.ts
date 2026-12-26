import { type Flags } from './build-actions.js';
export declare function isVariationCommand(sub: string | undefined): sub is 'variation' | 'iterate' | 'variations' | 'multiply';
export declare function runSavedAction(sub: string, positionals: string[], flags: Flags): Promise<void>;

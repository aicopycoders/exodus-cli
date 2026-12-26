import { type Flags } from './build-actions.js';
export declare const liveSwitches: Record<string, string[]>;
export declare const liveHelp: string;
export declare function liveCommand(action: string, args: string[], flags: Flags): Promise<string>;

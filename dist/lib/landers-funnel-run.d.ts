import { type Flags } from './landers-funnel-requests.js';
export declare const funnelRunSwitches: {
    'funnel-run': string[];
};
export declare const funnelRunHelp: string;
export declare function deterministicHopUuid(baseKey: string, hopIndex: number): string;
export declare function funnelRunCommand(existingRouteId: string | undefined, flags: Flags): Promise<string>;

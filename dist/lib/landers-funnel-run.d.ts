import { type Flags } from './landers-funnel-requests.js';
export declare const funnelRunSwitches: {
    'funnel-run': string[];
};
export declare const funnelRunHelp = "  exodus landers funnel-run [ROUTE] [--brand ID] (--preset ID | --roles ROLE,ROLE[,ROLE])\n      [--name TEXT] [--brief|--concept TEXT] [--copy-direction TEXT] [--offer-url URL] [--endpoint-kind checkout|pdp|sales-page|vsl|quiz|other]\n      [--templates ID,ID,...] [--style STYLE_ID] [--product ID] [--no-brand-photos] [--brand-selection JSON] [--draft FILE]\n      [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc]\n      [--writer-model opus-5.6|sonnet-5.6|haiku-5.5|fable-5.2] [--image-model auto|flare|nano-banana-pro|seedream]\n      --yes --max-spend USD [--request-key KEY] [--timeout SECONDS] [--json]\n      One-command multi-hop funnel: creates (or resumes) the funnel, saves draft settings, then quotes, builds, and accepts each hop in sequence.";
export declare function deterministicHopUuid(baseKey: string, hopIndex: number): string;
export declare function funnelRunCommand(existingRouteId: string | undefined, flags: Flags): Promise<string>;

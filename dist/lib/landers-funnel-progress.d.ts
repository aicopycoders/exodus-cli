import type { Job } from './landers-api.js';
export declare const funnelProgressSwitches: {
    'funnel-progress': string[];
    'funnel-save': string[];
    'funnel-build': string[];
    'funnel-adopt': string[];
    'funnel-replay': string[];
};
export declare const funnelProgressHelp = "  exodus landers funnel-progress ROUTE --brand ID --revision N [--json]\n  exodus landers funnel-save ROUTE --brand ID --revision N --draft FILE [--sends-to vsl|pdp|checkout|quiz --offer-url LINK] [--json]\n  exodus landers funnel-build ROUTE --brand ID --revision N --hop H --pins JSON --request-key UUID --yes --max-spend USD [--json]\n  exodus landers funnel-adopt ROUTE --brand ID --revision N --hop H --pins JSON --page P --version V [--json]\n  exodus landers funnel-replay ROUTE --brand ID --revision N --hop H --version V [--from JSON] [--json]\nEdit the draft object from funnel-progress, keeping IDs on retained steps. fields lists the current template's inputs.\nIf a save response is lost, reopen the route for its revision and compare funnel-progress's saved draft before changing it again.\nUse that step's exact pins object. A lost build response is safe to resume with the same UUID and original pins; do not rotate it.\nBefore adopting an upsell or downsell, mark Yes with data-route-target=\"endpoint\" and No thanks with data-route-target=\"next\".\nYes keeps its checkout address; only No thanks goes to the decline step or, if none, the next step.\nAdopt an uploaded result after accepting the quiz. Changing the accepted quiz clears the result.\nReplay reads actual approved controls without opening them. To follow a step supply --from '{\"hopId\":\"\u2026\",\"versionId\":\"\u2026\",\"linkRevision\":1,\"edge\":\"next\"}' (next, result or decline).";
type Flags = Record<string, string | boolean>;
type BuildOrder = {
    kind: 'funnel-build';
    workspaceId: string;
    routeId: string;
    expectedRevision: number;
    hopId: string;
    pins: unknown;
    requestKey: string;
};
type Approval = (order: BuildOrder, flags: Flags, guided: false) => Promise<Job | undefined>;
export declare function funnelProgressCommand(command: keyof typeof funnelProgressSwitches, routeId: string | undefined, flags: Flags, approve: Approval): Promise<string>;
export {};

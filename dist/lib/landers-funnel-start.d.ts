export declare const funnelSwitches: {
    'funnel-list': string[];
    'funnel-open': string[];
    'funnel-accept': string[];
    'funnel-start': string[];
};
export declare const funnelHelp = "  exodus landers funnel-list [--json]                  Saved funnels, available presets and custom pages\n  exodus landers funnel-start --brand ID --request-key KEY (--preset ID | --roles ROLE,ROLE[,ROLE])\n      [--product ID_OR_NAME] [--persona ID_OR_NAME|none] [--mechanism ID_OR_NAME|none]\n      Use an ID or an exact name (case-insensitive). List choices with exodus landers brand-options.\n      Choose with flags or JSON, not both. Omit flags for the usual defaults.\n      [--name TEXT] [--brand-selection JSON] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc] [--json]\n      [--ad-id ID | --ad \"LINK OR COPY\"]\n  exodus landers funnel-open ROUTE [--json]             Current step status, accepted versions, candidates and onward links\n  exodus landers funnel-accept ROUTE --hop STEP --revision REV --version VERSION [--json]\n      Accept this existing Build version. Does not start a build or spend money.\nStart saves a draft on the active brand; it does not buy or build a page. Retry the same choices with the same key.\nUse 8\u2013100 letters, digits, underscores or hyphens for KEY. Use the ordered role names from funnel-list.\nBrand selection accepts productIds, knowledgeBaseIds, personaId, mechanismId, primer and imageStorageIds; omit for no explicit picks.";
type Flags = Record<string, string | boolean>;
export declare function funnelCommand(command: keyof typeof funnelSwitches, routeId: string | undefined, flags: Flags): Promise<string>;
export {};

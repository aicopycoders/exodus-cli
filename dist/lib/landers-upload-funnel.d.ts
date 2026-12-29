export type FunnelStep = {
    folder: string;
    name: string;
    template?: string;
    button: string;
    noThanks?: string;
};
type Plan = {
    path: string;
    name: string;
    brand: string;
    choices: {
        product: string;
        persona: string;
        mechanism: string;
    };
    requestKey?: string;
    steps: FunnelStep[];
};
type Pin = {
    pageId: string;
    versionId: string;
};
type Summary = {
    name: string;
    draft?: boolean;
    removedMetadata?: string[];
};
export type SavedPage = Pin & Summary & {
    ordinal: number;
    dashboardUrl: string;
    parentPageId?: string;
};
type State = {
    ordinal: number;
    prior: number;
    pages: SavedPage[];
};
type Progress = {
    requestKey: string;
    scope: string;
    routeId?: string;
    keys: string[];
    pages: Pin[];
    retries: Record<number, number>;
    summaries?: Summary[];
};
export declare function resumeFunnel(path: string, brand: string, requestKey: string | undefined, state: State): Promise<Progress | undefined>;
export declare function saveFunnel(plan: Plan, state: State, check: boolean, prior?: Progress): Promise<{
    pages: {
        removedMetadata?: string[] | undefined;
        draft?: boolean | undefined;
        ordinal: number;
        name: string;
    }[];
    product: string;
    persona: string;
    mechanism: string;
    status: "checked";
    brand: string;
    routeId?: undefined;
    dashboardUrl?: undefined;
    links?: undefined;
} | {
    status: "done";
    routeId: string;
    dashboardUrl: string;
    pages: SavedPage[];
    links: string[];
}>;
export {};

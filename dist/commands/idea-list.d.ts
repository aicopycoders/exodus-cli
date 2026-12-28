export interface Evidence {
    sourceHook?: string;
    hookStructure?: string;
    format?: string;
    quote?: string;
    link?: string;
    date?: string;
}
export declare function evidenceLines(idea: Evidence): string[];
export interface IdeaRow extends Evidence {
    key?: string;
    source?: string;
    hook?: string;
    description?: string;
    status?: string;
    starred?: boolean;
    notes?: string | null;
    outputDocUrl?: string | null;
    createdAt?: string;
}
export declare function listLines(ideas: IdeaRow[], starred: boolean): string[];

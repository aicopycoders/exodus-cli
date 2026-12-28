export interface IdeaRow {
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

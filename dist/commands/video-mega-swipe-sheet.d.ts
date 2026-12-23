import { type SwipeView, type Way } from "./video-mega-swipe-show.js";
export interface OpenedSheet {
    view: SwipeView;
    sheet: {
        jobId: string;
        version: number;
    } | null;
    isOpen: boolean;
    say: string | null;
    findings: string[];
}
export interface Browser {
    dashboardUrl: string;
    open: ((link: string) => boolean) | null;
}
export declare function sheetAnswer({ view, sheet, isOpen, say, findings }: OpenedSheet, way: Way, { dashboardUrl, open }: Browser, newId: () => string): {
    code: number;
    lines: string[];
    facts: object;
};

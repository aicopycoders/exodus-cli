import type { OrderPart } from "./mixed-parts.js";
export interface SavedPicture {
    file: string;
    imageId: string;
    label: string | null;
    version?: number;
    size?: number;
    digest?: string;
}
export interface Home {
    dashboard: string;
    workspaceId: string;
}
export interface NotStarted {
    aspect: string;
    reason: string;
    lineKey?: string;
    some?: boolean;
    what?: string;
}
export interface OrderRecord extends Partial<Home> {
    kind?: string;
    orderId: string | null;
    requestId: string;
    ownId?: true;
    name: string;
    asked: Record<string, unknown>;
    ordered?: number;
    notStarted?: NotStarted[];
    unconfirmed?: true;
    notTaken?: true;
    fingerprint: string;
    maxCents: number | null;
    startedAt: string;
    finishedAt: string | null;
    wordsOpen?: true | "started";
    pictures: SavedPicture[];
    numbersFrom?: number;
    places?: number;
    parts?: OrderPart[];
    takenUp?: true;
    from?: SavedPicture;
    versionsFrom?: number;
    saving?: SavedPicture & {
        original?: true;
    };
}
export interface OrderFolder {
    dir: string;
    file: string;
    record: OrderRecord;
    made?: string;
}
export declare function slug(words: string, fallback: string, max?: number): string;
export declare function openingAlone<T>(cwd: string, work: () => T): T;
export declare function openFolder(cwd: string, out: string | undefined, record: OrderRecord, now: number): OrderFolder;
export declare const saveRecord: (folder: OrderFolder, change: Partial<OrderRecord>) => OrderFolder;
export declare const takeUp: (folder: OrderFolder) => OrderFolder;
export declare function discardFolder(folder: OrderFolder): void;
export declare function discardRefused(folder: OrderFolder): boolean;
export declare const numberOf: (file: string) => number;
export type Place = number | {
    from: number;
    count: number;
};
export declare function savePicture(folder: OrderFolder, imageId: string, label: string | null, bytes: Uint8Array, place?: Place, more?: object, original?: true): OrderFolder;
export declare function addFile(folder: OrderFolder, picture: SavedPicture, bytes: Uint8Array, original?: true): OrderFolder;
export declare function fileNow(dir: string, { file, size, digest }: SavedPicture, closely?: boolean): "same" | "changed" | "gone";
export declare const picturesThere: ({ dir, record }: OrderFolder) => SavedPicture[];
export declare function notInFolder<T extends {
    imageId: string;
}>(folder: OrderFolder, wanted: readonly T[]): T[];
export declare function putBack(folder: OrderFolder, imageId: string, bytes: Uint8Array): OrderFolder | null;
export declare const ordersIn: (dir: string) => OrderFolder[];
export declare const isOf: (home: Home) => ({ record }: OrderFolder) => boolean;
export declare const isLookedIn: (dir: string, cwd: string) => boolean;
export declare function lookedIn(cwd: string): string;
export declare function everyOrder(cwd: string, out: string | undefined, home: Home): OrderFolder[];
export declare const savedOrders: (cwd: string, out: string | undefined, home: Home, kind?: string) => OrderFolder[];
export declare const elsewhere: ({ dir }: OrderFolder, cwd: string, out: string | undefined) => string | null;
export declare const folderMark: (cwd: string, out: string | undefined) => string | undefined;
export declare function canOpen(cwd: string, out?: string): boolean;
export declare const holdsAnother: (cwd: string, out: string | undefined, home: Home) => boolean;

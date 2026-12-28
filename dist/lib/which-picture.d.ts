import { type Home } from "./image-order-folder.js";
export type Which = {
    kind: "saved";
    imageId: string;
    dir: string;
    file: string;
    newest?: true;
} | {
    kind: "id";
    imageId: string;
} | {
    kind: "file";
    file: string;
    changed?: true;
} | {
    kind: "link";
    url: string;
};
interface Where {
    cwd: string;
    without?: string;
}
export declare function whichPicture(typed: string, home: Home, where: Where): Which | {
    error: string;
};
export declare const takenLine: (which: Which, cwd: string, as?: string) => string | null;
export {};

import { type Ffmpeg } from "../lib/ffmpeg.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { type Parsed } from "./video-job-edit.js";
import type { Tools } from "./video-mega-swipe-film.js";
import type { SwipeScope } from "./video-mega-swipe-wait.js";
export declare const EDIT_FILE_USAGE = "  exodus video mega-swipe pull\n    Saves the clips, their ad, the product's picture and edit.json in one folder, so that Claude can edit the film on this computer. Free.\n  exodus video mega-swipe upload --file <film.mp4>\n    Checks the film that Claude edited, and saves it as the next version of Edit. Free. An MP4 of 1 to 180 seconds, up to 100 MB.";
export declare const EDIT_FILE_FLAGS: {
    readonly pull: readonly [];
    readonly upload: readonly ["file"];
};
type Deps = Pick<VideoDeps, "get" | "post" | "readFile" | "readFileBytes" | "statFile" | "uploadBytes" | "downloadToFile" | "mkdirp" | "writeFile"> & SwipeScope & {
    outputDir: (slug?: string) => string;
    findFfmpeg: () => Ffmpeg;
    decodeFault: (program: string, film: string) => string | null;
};
export declare function pathWord(file: string, windows?: boolean): string;
export declare function pullEdit(p: Parsed, deps: Deps, { url, named, answer, refused }: Pick<Tools<Deps>, "url" | "named" | "answer" | "refused">): Promise<FlowResult>;
export declare function uploadEdit(p: Parsed, deps: Deps, { path: route, url, named, bad, answer, refused }: Pick<Tools<Deps>, "path" | "url" | "named" | "bad" | "answer" | "refused">): Promise<FlowResult>;
export {};

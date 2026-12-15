export declare const libraryUsage: string[];
type Local = {
    local(file: string): {
        filename: string;
        mime: string;
        bytes: Uint8Array;
    };
    checkFolders(dir: string): void;
};
export declare function libraryImages(args: string[], json: boolean, io: Local): Promise<void>;
export {};

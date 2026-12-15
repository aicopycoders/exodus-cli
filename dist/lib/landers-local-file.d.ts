export declare function localFileName(name: string): string;
type ReadRules = {
    allowEmpty?: boolean;
    tooBig?: string;
};
export declare function readLocalBytes(name: string, limit: number, rules?: ReadRules): Promise<Buffer>;
export declare function readLocalText(name: string, limit: number): Promise<string>;
export declare function readLocalJson(name: string, limit: number): Promise<unknown>;
export declare function replaceLocalText(name: string, text: string): Promise<void>;
export declare function createLocalText(name: string, text: string): Promise<void>;
export {};

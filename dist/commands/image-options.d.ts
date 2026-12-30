export type OptionKind = "styles" | "people" | "models" | "natives" | "memes" | "visual-formats";
export declare const imageOptionsHelp: string;
export declare function imageOptions(kind: OptionKind, args: readonly string[]): Promise<void>;

declare const help: {
    "image/edit": string;
    "image/rig": string;
    "genesis/edit": string;
};
type Action = keyof typeof help;
export declare function pictureHelp(): string;
export declare function pictureCommand(action: Action, flags: Record<string, string | boolean>): Promise<void>;
export {};

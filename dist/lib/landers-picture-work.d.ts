export declare const pictureWorkSwitches: {
    'pictures-make': string[];
    'picture-redraw': string[];
};
export declare const pictureWorkHelp: string;
type Flags = Record<string, string | boolean>;
export declare function pictureWorkCommand(command: keyof typeof pictureWorkSwitches, pageId: string | undefined, flags: Flags, maxSpendMicros: number | undefined): Promise<string>;
export {};

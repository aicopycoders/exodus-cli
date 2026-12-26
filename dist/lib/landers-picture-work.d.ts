export declare const pictureWorkSwitches: {
    'pictures-make': string[];
    'picture-redraw': string[];
};
export declare const pictureWorkHelp = "  exodus landers pictures-make PAGE --version ID --out NEW_QUOTE [--image-model auto|flare|nano-banana-pro|seedream] [--json]\n  exodus landers picture-redraw PAGE --version ID --slot NUMBER [--note TEXT] --out NEW_QUOTE [--image-model auto|flare|nano-banana-pro|seedream] [--json]\n      List numbers with pictures PAGE --version ID. A quote saves the selection and price; it draws nothing.\n      To start, repeat the same command and selection, replacing --out with:\n        --quote NEW_QUOTE --freeze SHA256 --yes --max-spend EXACT_USD\n      After a lost reply retry that exact confirmation, not a new quote. Only a saved result has a version link.";
type Flags = Record<string, string | boolean>;
export declare function pictureWorkCommand(command: keyof typeof pictureWorkSwitches, pageId: string | undefined, flags: Flags, maxSpendMicros: number | undefined): Promise<string>;
export {};

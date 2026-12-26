export declare const CHAT_EDIT_CAP_MICROS = 1500000;
export declare const chatEditSwitches: {
    edit: string[];
    'edit-review': string[];
    'edit-apply': string[];
    'edit-dismiss': string[];
};
export declare const chatEditHelp = "  exodus landers edit PAGE --version V \"instruction\" [--aim page | --section ID | --slot N] [--yes --max-spend USD] [--json]\n  exodus landers edit PAGE --version V --style STYLE_ID [--yes --max-spend USD] [--json]\n  exodus landers edit-review PAGE --version V --proposal JOB [--json]\n  exodus landers edit-apply PAGE --version V --proposal JOB --review CODE [--as-variation] [--confirm-pictures --max-spend USD --yes] [--json]\n  exodus landers edit-dismiss PAGE --version V --proposal JOB --review CODE [--json]";
export declare function chatEditCommand(command: keyof typeof chatEditSwitches, args: string[], flags: Record<string, string | boolean>, micros: (value: string) => number, usd: (micros: number) => string): Promise<string>;

export declare const librarySwitches: {
    'library-list': string[];
    'library-rename': string[];
    'library-delete': string[];
    'template-rename': string[];
    'template-delete': string[];
    'library-mark': string[];
};
export declare const libraryHelp = "  exodus landers library-list [--brand ID] [--search TEXT] [--door DOOR] [--winners] [--archived]\n      [--funnels] [--oldest] [--limit 1..20] [--cursor CURSOR] [--json]\n  exodus landers library-rename PAGE --brand ID --name TEXT [--json]\n  exodus landers library-delete PAGE --brand ID --version CURRENT --yes [--json]\n  exodus landers template-rename TEMPLATE --brand ID --name TEXT [--json]\n  exodus landers template-delete TEMPLATE --brand ID --yes [--json]\n  exodus landers library-mark PAGE --brand ID (--winner on|off | --archived on|off) [--json]\nLists current saved versions on the active brand. DOOR: template, copy, swipe, upload, edit, iterate or funnel.\nDefault: unarchived pages, 12 projects at a time. --archived means archived only; --winners works in either view.\nA filtered window may be empty. Keep the filters and pass the returned cursor for the next window.\nMarks set the state you asked for, even on retry. Archiving hides a page; it does not delete it.";
type Flags = Record<string, string | boolean>;
export declare function libraryCommand(command: keyof typeof librarySwitches, pageId: string | undefined, flags: Flags): Promise<string>;
export {};

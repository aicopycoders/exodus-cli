export declare const compoundVariationHelp = "exodus landers variation PAGE --version CURRENT --direction TEXT --file SCENE.png [--json]\n  Make one separate offline checkout variation. If interrupted, repeat with the same version, direction and original file.";
export declare function compoundVariationCommand(pageId: string, flags: Record<string, string | boolean>): Promise<string>;

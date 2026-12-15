export declare const helpText = "exodus presets \u2014 Manage saved image rigs and check image prompt status\n  exodus presets plans|rigs list [--json]\n  exodus presets plans|rigs show <id> [--json]\n  exodus presets plans|rigs save --file plan.json [--yes --revision <hash>] [--json]\n  exodus presets prompts status <id> [--json]\nPlans and rigs share the same library. Save a JSON object with name and config.\nTo update, edit the preset object from show --json, keeping id, name, version and updatedAt.\nSaved rigs keep their name, and advanced model settings are not saved.\nReview the preview before repeating a change with --yes --revision <hash>.\nThese commands start no generation.";
export declare function libraryFlow(args: string[]): Promise<{
    code: number;
    lines: string[];
}>;
export declare function run(): Promise<void>;

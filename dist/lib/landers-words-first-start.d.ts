type Flags = Record<string, string | boolean>;
export declare const wordsFirstSwitches: {
    'words-setup': string[];
    'words-start': string[];
    'words-open': string[];
};
export declare const wordsFirstHelp = "  exodus landers words-setup --brand ID --template ID [--private] [--json]\n  exodus landers words-start --brand ID --setup FILE --request-key UUID [--json]\n      [--product ID_OR_NAME] [--persona ID_OR_NAME|none] [--mechanism ID_OR_NAME|none]\n      Use an ID or an exact name (case-insensitive). List choices with exodus landers brand-options.\n      Choose with flags or JSON, not both. Omit flags for the usual defaults.\n  exodus landers words-open PROJECT --brand ID [--revision N] [--json]\nThe setup JSON takes source, templateId, version (from words-setup), name, fields and optional brandSelection.\nUse the field names shown by words-setup. For an image field, use {\"file\":\"photo.jpg\"} relative to the setup file.\nStarting only prepares the draft. Retry with the same key and unchanged setup if the response is lost.";
export declare function runWordsFirst(sub: keyof typeof wordsFirstSwitches, flags: Flags, sessionId?: string): Promise<void>;
export {};

export declare const guidedStartSwitches: {
    'guided-options': string[];
    'guided-quote': string[];
    'guided-start': string[];
    'guided-open': string[];
};
export declare const guidedStartHelp = "  exodus landers guided-options [--json]      Offered Slice by slice templates and their fields\n  exodus landers guided-quote --brand ID --request-key UUID --setup FILE --out QUOTE\n      [--sends-to vsl|pdp|checkout|quiz] [--mood raw-ugc|editorial|clinical|bold-dr] [--from-ad AD_ID]\n      [--copy FILE] [--pictures '[\"file.png\"]'] [--proof-pictures '{\"picture-0\":\"file.png\"}'] [--json]\n  exodus landers guided-start --quote QUOTE --yes --max-spend USD [--json]\n  exodus landers guided-open SESSION --brand ID --request-key UUID [--revision N] [--json]\nSetup JSON: {\"templateId\":\"\u2026\",\"name\":\"\u2026\",\"brandSelection\":{},\"fields\":{\"concept\":\"\u2026\",\"offer-url\":\"https://\u2026\"}}.\nUse guided-options for each template's additional fields and proof photo names. A ranked guide needs five real picks.\nOmit brandSelection for the Brand defaults. Supply productIds, knowledgeBaseIds, personaId, primer or imageStorageIds to choose materials, or {} to clear them.\nQuote freezes the setup without starting work. Save it locally; after an uncertain start, reopen or resend that SAME quote.\nOpen returns only this start's saved revision, never a newer part. It does not write, approve or finish another part.";
type Flags = Record<string, string | boolean>;
export declare function guidedStartCommand(command: keyof typeof guidedStartSwitches, sessionId: string | undefined, flags: Flags): Promise<string>;
export {};

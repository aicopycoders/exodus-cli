export declare const savedTemplatesSwitches: {
    'template-save': string[];
    'templates-list': string[];
};
export declare const savedTemplatesHelp = "  exodus landers template-save PAGE --version VERSION --brand ID [--quote-token CODE --max-spend USD] [--json]\n  exodus landers templates-list --brand ID [--cursor CURSOR] [--json]\nWithout confirmation, template-save reads your request or quotes the exact version and attempt. If delivery is interrupted, repeat the original confirmation.";
export declare function savedTemplatesCommand(sub: keyof typeof savedTemplatesSwitches, pageId: string | undefined, flags: Record<string, string | boolean>): Promise<string>;

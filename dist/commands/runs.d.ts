export declare const helpText: string;
export declare function subcommandHelp(): string | null;
export declare function run(flags?: Record<string, string | boolean>): Promise<void>;

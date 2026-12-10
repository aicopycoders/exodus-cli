export declare const RETIRED_VIDEO_COMMANDS: Readonly<Record<string, {
    use: string | null;
    note?: string;
}>>;
export declare function retiredVideoLine(name: string): string;
export declare function retiredVideoCommand(name: string): never;

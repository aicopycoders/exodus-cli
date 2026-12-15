export declare const PREVIEW_HELP = "exodus brand preview <slug> [--json]  Review deletion effects and open the dashboard to delete.";
export declare const EXAMPLES_HELP = "exodus ad-templates examples <id> [--shared] [--json]  Read scripts. Include all ad variations with --shared.";
export declare function runPreview(kind: "preview" | "examples", args: string[]): Promise<void>;

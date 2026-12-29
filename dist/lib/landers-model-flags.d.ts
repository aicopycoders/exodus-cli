export declare const CLI_WRITER_MODELS: readonly ["opus-5.6", "sonnet-5.6", "haiku-5.5", "fable-5.2", "opus-5.5", "opus-5", "opus-4.8", "opus", "sonnet-5.5", "sonnet", "haiku-4.5"];
export type CliWriterModel = (typeof CLI_WRITER_MODELS)[number];
export declare const DEFAULT_CLI_WRITER_MODEL: CliWriterModel;
export declare const CLI_IMAGE_MODELS: readonly ["flare", "gpt-image-2.5", "gpt-image-2.5-sunburst", "nano-banana-pro", "nano-banana-2-1", "nano-banana-2", "seedream"];
export declare const CLI_IMAGE_MODEL_HELP: string;
export type CliImageModel = (typeof CLI_IMAGE_MODELS)[number];
export type SavedCliImageModel = 'auto' | CliImageModel;
export declare const MODEL_OVERRIDE_FLAGS: readonly ["writer-model", "image-model"];
export declare function parseCliWriterModel(raw: string | undefined): CliWriterModel | undefined;
export declare function parseCliImageModel(raw: string | undefined): SavedCliImageModel | undefined;
export declare function parseCliModelOverrides(flags: Record<string, string | boolean>): {
    writerModel?: CliWriterModel;
    imageModel?: SavedCliImageModel;
};

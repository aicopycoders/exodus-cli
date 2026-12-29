import { LandersCliError } from './landers-api.js';

export const CLI_WRITER_MODELS = [
  'opus-5.6',
  'sonnet-5.6',
  'haiku-5.5',
  'fable-5.2',
  'opus-5.5',
  'opus-5',
  'opus-4.8',
  'opus',
  'sonnet-5.5',
  'sonnet',
  'haiku-4.5',
] as const;
export type CliWriterModel = (typeof CLI_WRITER_MODELS)[number];

export const DEFAULT_CLI_WRITER_MODEL: CliWriterModel = 'opus-5.6';

export const CLI_IMAGE_MODELS = [
  'flare', 'gpt-image-2.5', 'gpt-image-2.5-sunburst', 'nano-banana-pro', 'nano-banana-2-1', 'nano-banana-2', 'seedream',
] as const;
export const CLI_IMAGE_MODEL_HELP = `auto|${CLI_IMAGE_MODELS.join('|')}`;
export type CliImageModel = (typeof CLI_IMAGE_MODELS)[number];
export type SavedCliImageModel = 'auto' | CliImageModel;

export const MODEL_OVERRIDE_FLAGS = ['writer-model', 'image-model'] as const;

export function parseCliWriterModel(raw: string | undefined): CliWriterModel | undefined {
  if (raw === undefined) return undefined;
  const normalized = raw.trim().toLowerCase();
  if ((CLI_WRITER_MODELS as readonly string[]).includes(normalized)) {
    return normalized as CliWriterModel;
  }
  throw new LandersCliError(
    `--writer-model must be one of: ${CLI_WRITER_MODELS.join(', ')}.`,
    { code: 'INVALID_WRITER_MODEL' },
  );
}

export function parseCliImageModel(raw: string | undefined): SavedCliImageModel | undefined {
  if (raw === undefined) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'auto') return 'auto';
  if ((CLI_IMAGE_MODELS as readonly string[]).includes(normalized)) {
    return normalized as CliImageModel;
  }
  throw new LandersCliError(
    `--image-model must be one of: auto, ${CLI_IMAGE_MODELS.join(', ')}.`,
    { code: 'INVALID_IMAGE_MODEL' },
  );
}

export function parseCliModelOverrides(flags: Record<string, string | boolean>): {
  writerModel?: CliWriterModel;
  imageModel?: SavedCliImageModel;
} {
  const rawWriter = flags['writer-model'];
  const rawImage = flags['image-model'];
  if (rawWriter !== undefined && (typeof rawWriter !== 'string' || !rawWriter.trim())) {
    throw new LandersCliError(`--writer-model needs a value (${CLI_WRITER_MODELS.join(' | ')}).`, { code: 'INVALID_WRITER_MODEL' });
  }
  if (rawImage !== undefined && (typeof rawImage !== 'string' || !rawImage.trim())) {
    throw new LandersCliError(`--image-model needs a value (${CLI_IMAGE_MODEL_HELP}).`, { code: 'INVALID_IMAGE_MODEL' });
  }
  const writerModel = parseCliWriterModel(typeof rawWriter === 'string' ? rawWriter : undefined);
  const imageModel = parseCliImageModel(typeof rawImage === 'string' ? rawImage : undefined);
  return {
    ...(writerModel ? { writerModel } : {}),
    ...(imageModel ? { imageModel } : {}),
  };
}

import { LandersCliError } from './landers-api.js';

export function parseStyleId(value: string | boolean | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 128 || !/^[a-z0-9][a-z0-9._-]*(?:[/:][a-z0-9][a-z0-9._-]*)*$/i.test(value) || value !== value.trim()) {
    throw new LandersCliError('--style needs a catalog style ID, such as advertorial/n-reasons-listicle/numbered-column.', { code: 'INVALID_STYLE' });
  }
  return value;
}

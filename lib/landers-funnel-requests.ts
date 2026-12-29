import type { ApiResponse } from './client.js';
import { LandersCliError } from './landers-api.js';

export type Flags = Record<string, string | boolean>;
type HopDraft = {
  id?: string;
  role: string;
  templateId?: string;
  nextButtonId?: string;
  accept?: { kind: string; url: string };
  material?: Record<string, string>;
  photoLinks?: (string | null)[];
  options?: { id: string; label: string; url: string }[];
  media?: { url: string; ctaDelaySeconds?: number };
};
export type FunnelDraft = {
  name: string;
  concept: string;
  copyDirection: string;
  endpoint?: { kind: string; url: string };
  hops: HopDraft[];
};
type ProgressHop = {
  id: string;
  role: string;
  template?: string;
  status: string;
  canBuild: boolean;
  jobId?: string;
  pageId?: string;
  pins: {
    previousVersionId: string | null;
    targetVersionId: string | null;
    acceptedVersionId: string | null;
    baseVersionId: string | null;
  };
  accepted?: { pageId: string; versionId: string; href?: string };
  candidate?: { versionId: string; href?: string };
  fields?: {
    yesLinkKinds?: string[];
  };
};
export type ProgressResponse = {
  revision: number;
  spendMicros: number | null;
  draft: FunnelDraft;
  issues?: Array<{ position?: number; message: string; missing?: boolean }>;
  endpointKinds?: string[];
  hops: ProgressHop[];
  error?: string;
};

export function opt(flags: Flags, key: string): string | undefined {
  const v = flags[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !v.trim()) {
    throw new LandersCliError(`--${key} needs a value.`, { code: 'INVALID_FLAG' });
  }
  return v.trim();
}

export function unwrap<T>(res: ApiResponse<T & { error?: string }>, code: string, fallback: string, requestKey?: string): T {
  if (!res.ok || res.data?.error) {
    throw new LandersCliError(res.data?.error || `${fallback} (HTTP ${res.status}).`, {
      code,
      requestKey,
      httpStatus: res.status || undefined,
    });
  }
  return res.data;
}


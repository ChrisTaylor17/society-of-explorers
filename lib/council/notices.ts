export const COUNCIL_NOTICES: Record<string, string> = {
  'council-asked':
    'The Council left a short reading. Each voice is an AI interpretation, not the historical person.',
  'council-quiet': 'The Council did not answer. Your note, replies, and reports are unchanged.',
  'council-full': 'The Council has reached its limit on this copy. Your note stays on the board.',
  'need-profile': 'Create a profile before you ask the Council.',
  'not-found': 'That note is not on the board.',
};

const PANEL_CODES = new Set(['council-asked', 'council-quiet', 'council-full']);

export function councilNoticeCopy(value: string | string[] | undefined): string | null {
  const code = Array.isArray(value) ? value[0] : value;
  if (!code || !PANEL_CODES.has(code)) return null;
  return COUNCIL_NOTICES[code] ?? null;
}

export function councilNoticeCode(error: unknown): string {
  if (error instanceof CouncilError && Object.hasOwn(COUNCIL_NOTICES, error.code)) return error.code;
  return 'council-quiet';
}

export function councilRedirectPath(code: string, postId: string): string {
  if (code === 'need-profile') return '/social/profile';
  if (code === 'not-found') return '/social';
  return `/social/posts/${postId}`;
}

export class CouncilError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(COUNCIL_NOTICES[code] ?? COUNCIL_NOTICES['council-quiet']);
    this.name = 'CouncilError';
    this.code = code;
  }
}

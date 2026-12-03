export const NOTICES: Record<string, string> = {
  'profile-saved': 'Profile saved on this preview.',
  'signed-out': 'Signed out of this preview. Your notes stay on the board.',
  'need-profile': 'Create a profile before you post, reply, or report.',
  posted: 'Your note is on the board.',
  replied: 'Your reply is on the note.',
  reported: 'Report sent. A moderator can review it. The note stays up until someone hides it.',
  hidden: 'The note is hidden and the report is closed.',
  dismissed: 'Report dismissed. The note stays on the board.',
  invalid: 'Check the form and try again.',
  'invalid-handle': 'Use 3 to 24 letters, numbers, or single hyphens.',
  'invalid-name': 'Add a display name of up to 40 characters.',
  'invalid-bio': 'Keep the bio to 280 characters.',
  'invalid-body': 'Write between 1 and 1000 characters.',
  'invalid-note': 'Add a short note when you choose Something else.',
  'reserved-handle': 'That handle is reserved. Choose another.',
  'duplicate-handle': 'That handle is already in use. Choose another.',
  'not-found': 'That note is not on the board.',
  'not-allowed': 'Only a moderator on this preview can do that.',
  'already-reported': 'You already reported this.',
  'own-content': 'You cannot report your own note.',
  full: 'This preview has reached its limit for that action.',
  unavailable: 'The common room could not be saved on this copy. Try again.',
};

export function noticeCopy(value: string | string[] | undefined): string | null {
  const code = Array.isArray(value) ? value[0] : value;
  if (!code || !Object.hasOwn(NOTICES, code)) return null;
  return NOTICES[code];
}

export function noticeCode(error: unknown): string {
  if (error instanceof SocialError && Object.hasOwn(NOTICES, error.code)) return error.code;
  return 'unavailable';
}

export class SocialError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(NOTICES[code] ?? NOTICES.invalid);
    this.name = 'SocialError';
    this.code = code;
  }
}

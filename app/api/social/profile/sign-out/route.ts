import { socialDisabledResponse } from '@/lib/social/flag';
import { redirectNotice } from '@/lib/social/http';
import { sessionCookieOptions, SOCIAL_SESSION_COOKIE } from '@/lib/social/session';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const disabled = socialDisabledResponse();
  if (disabled) return disabled;
  const response = redirectNotice(request, '/social/profile', 'signed-out');
  response.cookies.set(SOCIAL_SESSION_COOKIE, '', { ...sessionCookieOptions(), maxAge: 0 });
  return response;
}

import { socialDisabledResponse } from '@/lib/social/flag';
import { formText, redirectNotice } from '@/lib/social/http';
import { noticeCode } from '@/lib/social/notices';
import { getSocialService, sessionToken } from '@/lib/social/runtime';
import { sessionCookieOptions, SOCIAL_SESSION_COOKIE } from '@/lib/social/session';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const disabled = socialDisabledResponse();
  if (disabled) return disabled;

  const form = await request.formData();
  const service = getSocialService();
  const token = await sessionToken();
  try {
    const existing = token ? await service.viewer(token) : null;
    if (existing) {
      await service.updateProfile({
        token,
        displayName: formText(form, 'displayName'),
        bio: formText(form, 'bio'),
      });
      return redirectNotice(request, '/social/profile', 'profile-saved');
    }
    const created = await service.createProfile({
      displayName: formText(form, 'displayName'),
      handle: formText(form, 'handle'),
      bio: formText(form, 'bio'),
    });
    const response = redirectNotice(request, '/social/profile', 'profile-saved');
    response.cookies.set(SOCIAL_SESSION_COOKIE, created.token, sessionCookieOptions());
    return response;
  } catch (error) {
    return redirectNotice(request, '/social/profile', noticeCode(error));
  }
}

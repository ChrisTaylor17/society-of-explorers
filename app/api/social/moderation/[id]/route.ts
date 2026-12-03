import { socialDisabledResponse } from '@/lib/social/flag';
import { formText, redirectNotice } from '@/lib/social/http';
import { noticeCode } from '@/lib/social/notices';
import { getSocialService, sessionToken } from '@/lib/social/runtime';
import { isUuid } from '@/lib/social/session';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const disabled = socialDisabledResponse();
  if (disabled) return disabled;
  const { id } = await context.params;
  if (!isUuid(id)) return redirectNotice(request, '/social/moderation', 'invalid');
  const action = formText(await request.formData(), 'action');
  try {
    await getSocialService().resolveReport({ token: await sessionToken(), reportId: id, action });
    const notice = action === 'hide' ? 'hidden' : action === 'dismiss' ? 'dismissed' : 'invalid';
    return redirectNotice(request, '/social/moderation', notice);
  } catch (error) {
    return redirectNotice(request, '/social/moderation', noticeCode(error));
  }
}

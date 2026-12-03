import { socialDisabledResponse } from '@/lib/social/flag';
import { formText, redirectNotice } from '@/lib/social/http';
import { noticeCode } from '@/lib/social/notices';
import { getSocialService, sessionToken } from '@/lib/social/runtime';
import { isUuid } from '@/lib/social/session';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const disabled = socialDisabledResponse();
  if (disabled) return disabled;
  try {
    const created = await getSocialService().createPost({
      token: await sessionToken(),
      body: formText(await request.formData(), 'body'),
    });
    if (!isUuid(created.id)) return redirectNotice(request, '/social', 'unavailable');
    return redirectNotice(request, `/social/posts/${created.id}`, 'posted');
  } catch (error) {
    const code = noticeCode(error);
    const path = code === 'need-profile' ? '/social/profile' : '/social';
    return redirectNotice(request, path, code);
  }
}

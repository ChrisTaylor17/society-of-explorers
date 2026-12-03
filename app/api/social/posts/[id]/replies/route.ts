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
  if (!isUuid(id)) return redirectNotice(request, '/social', 'invalid');
  try {
    await getSocialService().createReply({
      token: await sessionToken(),
      postId: id,
      body: formText(await request.formData(), 'body'),
    });
    return redirectNotice(request, `/social/posts/${id}`, 'replied');
  } catch (error) {
    const code = noticeCode(error);
    const path = code === 'need-profile' ? '/social/profile' : `/social/posts/${id}`;
    return redirectNotice(request, path, code);
  }
}

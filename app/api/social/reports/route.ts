import { socialDisabledResponse } from '@/lib/social/flag';
import { formText, redirectNotice } from '@/lib/social/http';
import { noticeCode } from '@/lib/social/notices';
import { getSocialService, sessionToken } from '@/lib/social/runtime';
import { isUuid } from '@/lib/social/session';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const disabled = socialDisabledResponse();
  if (disabled) return disabled;
  const form = await request.formData();
  const targetType = formText(form, 'targetType');
  const targetId = formText(form, 'targetId');
  try {
    const report = await getSocialService().createReport({
      token: await sessionToken(),
      targetType,
      targetId,
      reason: formText(form, 'reason'),
      note: formText(form, 'note'),
    });
    if (!isUuid(report.postId)) return redirectNotice(request, '/social', 'unavailable');
    return redirectNotice(request, `/social/posts/${report.postId}`, 'reported');
  } catch (error) {
    const code = noticeCode(error);
    if (code === 'need-profile') return redirectNotice(request, '/social/profile', code);
    if (targetType === 'post' && isUuid(targetId)) return redirectNotice(request, `/social/posts/${targetId}`, code);
    return redirectNotice(request, '/social', code);
  }
}

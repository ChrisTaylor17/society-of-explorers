import { councilDisabledResponse } from '@/lib/council/flag';
import { getCouncilService } from '@/lib/council/runtime';
import { councilNoticeCode, councilRedirectPath } from '@/lib/council/notices';
import { redirectNotice } from '@/lib/social/http';
import { getSocialService, sessionToken } from '@/lib/social/runtime';
import { isUuid } from '@/lib/social/session';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const disabled = councilDisabledResponse();
  if (disabled) return disabled;

  const { id } = await context.params;
  if (!isUuid(id)) return redirectNotice(request, '/social', 'invalid');

  try {
    const viewer = await getSocialService().viewer(await sessionToken());
    if (!viewer) return redirectNotice(request, '/social/profile', 'need-profile');
    await getCouncilService().ask({ postId: id, askedById: viewer.profile.id });
    return redirectNotice(request, `/social/posts/${id}`, 'council-asked');
  } catch (error) {
    const code = councilNoticeCode(error);
    return redirectNotice(request, councilRedirectPath(code, id), code);
  }
}

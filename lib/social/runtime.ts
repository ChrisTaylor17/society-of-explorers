import { cache } from 'react';
import { cookies } from 'next/headers';
import { createSocialService, moderatorHandleSet } from './service';
import { SOCIAL_SESSION_COOKIE } from './session';
import { FileSocialStore, resolveSocialDataFile } from './store';

const service = createSocialService({
  store: new FileSocialStore(resolveSocialDataFile()),
  moderatorHandles: moderatorHandleSet(process.env.SOCIAL_APP_MODERATOR_HANDLES),
});

export function getSocialService() {
  return service;
}

export const getViewer = cache(async () => {
  const token = (await cookies()).get(SOCIAL_SESSION_COOKIE)?.value;
  return service.viewer(token);
});

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SOCIAL_SESSION_COOKIE)?.value;
}

// Common room preview. Off unless this is the exact string "true".
// Leave it unset or false on the live site. A production build that does not
// set it keeps the routes and the nav link unavailable.
export function isSocialAppEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED === 'true';
}

export function socialDisabledResponse(): Response | null {
  if (isSocialAppEnabled()) return null;
  return Response.json(
    { error: 'Not found' },
    {
      status: 404,
      headers: {
        'cache-control': 'private, no-store',
        'x-robots-tag': 'noindex',
      },
    },
  );
}

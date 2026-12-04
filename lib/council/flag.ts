import { isSocialAppEnabled } from '../social/flag';

// Optional add-on for the common room. Off unless this is the exact string
// "true" and the common room flag is also on. Leave it unset or false on the
// live site. While the common room is off, this add-on does nothing.
export function isCouncilAddonEnabled(): boolean {
  return isSocialAppEnabled() && process.env.NEXT_PUBLIC_COUNCIL_ADDON_ENABLED === 'true';
}

export function councilDisabledResponse(): Response | null {
  if (isCouncilAddonEnabled()) return null;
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

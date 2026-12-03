export type SocialNavLink = { l: string; h: string; note?: string };

// Inserts the preview link only when the flag is on, directly after Salons.
export function insertSocialNav<T extends SocialNavLink>(
  links: readonly T[],
  enabled: boolean,
): Array<T | SocialNavLink> {
  if (!enabled) return [...links];
  const next: Array<T | SocialNavLink> = [...links];
  const salonIndex = next.findIndex((link) => link.h === '/salons');
  next.splice(salonIndex >= 0 ? salonIndex + 1 : next.length, 0, { l: 'Common room', h: '/social' });
  return next;
}

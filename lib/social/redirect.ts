// Stay on the host the browser used. An absolute redirect can jump from
// 127.0.0.1 to localhost and drop the preview session cookie.
export function socialRedirectPath(pathname: string, notice?: string): string {
  const safe = pathname.startsWith('/') && !pathname.startsWith('//') && !pathname.includes('\\') && !pathname.includes('://');
  if (!safe) return '/social';
  if (!notice || !/^[a-z-]+$/.test(notice)) return pathname;
  return `${pathname}?notice=${encodeURIComponent(notice)}`;
}

import { NextResponse } from 'next/server';
import { socialRedirectPath } from './redirect';

export function formText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

export function redirectNotice(_request: Request, pathname: string, notice?: string): NextResponse {
  const response = new NextResponse(null, {
    status: 303,
    headers: {
      location: socialRedirectPath(pathname, notice),
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex',
    },
  });
  return response;
}

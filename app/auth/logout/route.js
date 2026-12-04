import { NextResponse } from 'next/server';
import { getAuthSettings } from '../../../lib/auth.mjs';

export async function POST(request) {
  const settings = getAuthSettings();
  if (!settings || request.headers.get('origin') !== settings.origin.origin) {
    return new Response('Richiesta non autorizzata.', { status: 403 });
  }
  const response = NextResponse.redirect(settings.origin, 303);
  response.cookies.set(settings.sessionCookie, '', { ...settings.cookieOptions, maxAge: 0 });
  return response;
}

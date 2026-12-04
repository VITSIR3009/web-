import { NextResponse } from 'next/server';
import { beginGoogleLogin, getAuthSettings } from '../../../lib/auth.mjs';

export async function GET() {
  const settings = getAuthSettings();
  if (!settings) return new Response('Accesso Google non configurato.', { status: 503 });
  try {
    const { location, token, maxAge } = await beginGoogleLogin(settings);
    const response = NextResponse.redirect(location);
    response.cookies.set(settings.flowCookie, token, { ...settings.cookieOptions, maxAge });
    return response;
  } catch {
    return NextResponse.redirect(new URL('/?access=unavailable', settings.origin));
  }
}

import { NextResponse } from 'next/server';
import { AuthorizationResponseError } from 'openid-client';
import { completeGoogleLogin, getAuthSettings } from '../../../lib/auth.mjs';

export async function GET(request) {
  const settings = getAuthSettings();
  if (!settings) return new Response('Accesso Google non configurato.', { status: 503 });

  let session;
  let access = 'denied';
  try {
    session = await completeGoogleLogin(
      settings, request.cookies.get(settings.flowCookie)?.value, request.nextUrl.search,
    );
  } catch (error) {
    access = error instanceof AuthorizationResponseError && error.error === 'access_denied'
      ? 'cancelled'
      : 'unavailable';
  }

  const destination = session ? '/' : '/?access=' + access;
  const response = NextResponse.redirect(new URL(destination, settings.origin));
  response.cookies.set(settings.flowCookie, '', { ...settings.cookieOptions, maxAge: 0 });
  if (session) {
    response.cookies.set(settings.sessionCookie, session.token, {
      ...settings.cookieOptions, maxAge: session.maxAge,
    });
  }
  return response;
}

export function getAuthorizedUser(claims, allowedEmails) {
  const email = typeof claims?.email === 'string' ? claims.email.toLowerCase() : '';
  if (typeof claims?.sub !== 'string' || !claims.sub || claims.email_verified !== true ||
      claims.hd || !email.endsWith('@gmail.com') || !allowedEmails.has(email)) {
    return null;
  }
  return {
    id: claims.sub,
    email,
    name: typeof claims.name === 'string' && claims.name ? claims.name : email.split('@')[0],
  };
}

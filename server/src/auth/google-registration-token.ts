import { createRemoteJWKSet, jwtVerify } from 'jose';

// Fixed Google key source. Neither issuer nor key URLs come from a request/token.
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), {
  timeoutDuration: 5000, cooldownDuration: 30_000, cacheMaxAge: 600_000,
});
export async function verifyRegistrationToken(token: string, audience: string, subject: string) {
  const { payload } = await jwtVerify(token, googleKeys, {
    algorithms: ['RS256'], issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience, subject, requiredClaims: ['iss', 'aud', 'sub', 'iat', 'exp'],
    maxTokenAge: 90, clockTolerance: 5,
  });
  if (payload.aud !== audience) throw new Error('Invalid registration audience');
  return payload;
}

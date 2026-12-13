import http from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { isIP, SocketAddress } from 'node:net';
import { pathToFileURL } from 'node:url';

export function normalizeIp(value) {
  if (typeof value !== 'string' || value.includes('%')) return undefined;
  const clean = value.trim();
  if (isIP(clean) === 4) return clean;
  if (isIP(clean) !== 6) return undefined;
  const canonical = new SocketAddress({ address: clean, family: 'ipv6' }).address;
  return canonical.startsWith('::ffff:') ? canonical.slice(7) : canonical;
}

export function observer(key, role, processId = randomUUID()) {
  if (!/^[a-f0-9]{64}$/i.test(key ?? '')) throw new Error('Invalid diagnostic configuration');
  const fingerprint = (scope, value) => createHmac('sha256', Buffer.from(key, 'hex'))
    .update(JSON.stringify([scope, value])).digest('hex');
  const address = value => {
    const canonical = normalizeIp(value);
    return canonical ? { valid: true, family: isIP(canonical), fingerprint: fingerprint('ip', canonical) }
      : { valid: false, fingerprint: fingerprint('invalid', String(value)) };
  };
  const header = (req, name) => {
    const lines = [];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      if (req.rawHeaders[i].toLowerCase() === name) lines.push(req.rawHeaders[i + 1]);
    }
    return { present: lines.length > 0, observerLineCount: lines.length,
      fingerprint: fingerprint('header:' + name, lines.join(', ')), value: lines.join(', ') };
  };
  return req => {
    const xff = header(req, 'x-forwarded-for');
    const entries = xff.present ? xff.value.split(',').map(address) : [];
    const forwarded = header(req, 'forwarded');
    const real = header(req, 'x-real-ip');
    const nginxPeer = role === 'frontend' ? req.headers['x-diag-nginx-peer'] : undefined;
    const report = {
      schema: 1, role, revision: process.env.K_REVISION ?? 'local',
      processFingerprint: fingerprint('instance-process', processId),
      capture: role === 'frontend' ? 'nginx-variable-copy-to-private-helper' : 'node-managed-ingress',
      containerHttpVersion: role === 'frontend' ? req.headers['x-diag-nginx-protocol'] : req.httpVersion,
      peer: address(nginxPeer ?? req.socket.remoteAddress ?? ''),
      xff: { present: xff.present, observerLineCount: xff.observerLineCount, fingerprint: xff.fingerprint, entries },
      forwarded: { present: forwarded.present, observerLineCount: forwarded.observerLineCount, fingerprint: forwarded.fingerprint },
      realIp: { present: real.present, observerLineCount: real.observerLineCount,
        fingerprint: real.fingerprint, address: real.present ? address(real.value) : null },
      // An observation only. This service does not authorize or rate-limit by it.
      rightmostCandidate: entries.at(-1) ?? null,
      syntheticReferences: { prefixA: address('192.0.2.10'), prefixB: address('198.51.100.20'), ipv6: address('2001:db8::10') },
    };
    return report;
  };
}

export function createDiagnostic({ key, role, backendUrl, tokenProvider } = {}) {
  if (!['backend', 'frontend'].includes(role)) throw new Error('Invalid diagnostic configuration');
  const observe = observer(key, role);
  let cachedToken;
  let expires = 0;
  if (role === 'frontend' && (!backendUrl || !/^https:\/\/[a-z0-9.-]+\.run\.app$/.test(backendUrl))) {
    throw new Error('Invalid diagnostic configuration');
  }
  async function identityToken() {
    if (tokenProvider) return tokenProvider();
    if (cachedToken && Date.now() < expires - 60_000) return cachedToken;
    const url = new URL('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity');
    url.searchParams.set('audience', backendUrl);
    const response = await fetch(url, { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Token unavailable');
    const token = await response.text();
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new Error('Token unavailable');
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    if (!Number.isFinite(claims.exp) || claims.aud !== backendUrl) throw new Error('Token unavailable');
    // Metadata is the trusted issuer here. No token or claims are returned to clients.
    cachedToken = token; expires = claims.exp * 1000;
    return cachedToken;
  }
  return http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const url = new URL(req.url, 'http://diagnostic.invalid');
      if (role === 'frontend' && url.pathname === '/token' && req.method === 'GET') {
        res.setHeader('X-Diag-Backend-Token', 'Bearer ' + await identityToken());
        res.writeHead(204).end(); return;
      }
      if (url.pathname === '/health') { res.writeHead(200).end('ok'); return; }
      if (url.pathname !== '/diag' || req.method !== 'GET') { res.writeHead(404).end(); return; }
      const hold = Math.min(1000, Math.max(0, Number(url.searchParams.get('holdMs')) || 0));
      if (hold) await new Promise(resolve => setTimeout(resolve, hold));
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(observe(req)));
    } catch {
      // Never log request objects, raw headers, URLs, tokens, key or errors.
      res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"error":"diagnostic unavailable"}');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const role = process.env.DIAG_ROLE;
    const server = createDiagnostic({ key: process.env.DIAG_HMAC_KEY, role, backendUrl: process.env.BACKEND_URL });
    if (!process.argv.includes('--validate')) server.listen(role === 'frontend' ? 9081 : Number(process.env.PORT ?? 8080), role === 'frontend' ? '127.0.0.1' : '0.0.0.0');
  } catch {
    console.error('Invalid diagnostic configuration'); process.exitCode = 1;
  }
}

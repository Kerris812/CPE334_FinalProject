import http from 'node:http';
import https from 'node:https';
import { randomBytes, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { gunzip, inflate, brotliDecompress } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { ASSERTION_HEADER, TOKEN_HEADER, PATH_HEADER, assertionAudience, managedIngressIp,
  normalizeIp, registrationTarget, runOrigin } from '../../shared/cloud-run-registration.mjs';

const unavailable = res => {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Registration is temporarily unavailable. Please try again later.', requestId: randomUUID() } }));
};
export async function metadataIdentityToken(audience) {
  const url = new URL('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity');
  url.searchParams.set('audience', audience); url.searchParams.set('format', 'full');
  const response = await fetch(url, { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Identity unavailable');
  const token = await response.text();
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) || token.length > 8192) throw new Error('Identity unavailable');
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  if (claims.aud !== audience || !Number.isFinite(claims.exp) || claims.exp < Date.now() / 1000 + 10) throw new Error('Identity unavailable');
  return token;
}
const bodyTooLarge = () => Object.assign(new Error('Body too large'), { status: 413 });
function bodyFailure(res, status) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.', requestId: randomUUID() } }));
}
async function bodyBytes(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) throw bodyTooLarge();
    chunks.push(chunk);
  }
  let body = Buffer.concat(chunks);
  const encoding = req.headers['content-encoding'];
  if (encoding && encoding !== 'identity') {
    const decoder = { gzip: gunzip, deflate: inflate, br: brotliDecompress }[encoding];
    if (!decoder) throw new Error('Unsupported encoding');
    try { body = await promisify(decoder)(body, { maxOutputLength: 16384 }); }
    catch (error) { if (error.code === 'ERR_BUFFER_TOO_LARGE') throw bodyTooLarge(); throw error; }
  }
  if (body.length > 16384) throw bodyTooLarge();
  return body;
}
export function createRegistrationProxy({ env = process.env, tokenProvider = metadataIdentityToken,
  send = forward, clock = () => Math.floor(Date.now() / 1000) } = {}) {
  const audienceBase = runOrigin(env.REGISTRATION_API_AUDIENCE);
  const backend = runOrigin(env.BACKEND_URL);
  const configured = env.REGISTRATION_PROXY_MODE === 'cloud-run-native'
    && env.REGISTRATION_MANAGED_INGRESS === 'run-app-v1' && audienceBase && backend;
  return http.createServer(async (req, res) => {
    // Bound to loopback by the entry point; also guard the peer for clarity/tests.
    if (normalizeIp(req.socket.remoteAddress) !== '127.0.0.1') { unavailable(res); return; }
    if (req.url === '/_ready') { res.writeHead(200).end('ready'); return; }
    if (!configured || req.method !== 'POST' || !registrationTarget(req.url)) { unavailable(res); return; }
    try {
      // Nginx overwrites this copy from the first Cloud Run ingress. Never read
      // a client-provided custom IP/assertion/token or the backend's egress XFF.
      const ip = managedIngressIp(req.headers['x-forwarded-for']);
      if (!ip) throw new Error('Identity unavailable');
      const body = await bodyBytes(req);
      const assertion = { v: 1, ip, ts: clock(), nonce: randomBytes(16).toString('hex') };
      const audience = assertionAudience(audienceBase, req.method, req.url, body, assertion);
      // Every nonce produces a new audience and fresh Google-signed binding.
      // Identity tokens are never reused as signing keys or cached across requests.
      const token = await tokenProvider(audience);
      const headers = { 'content-length': String(body.length), [PATH_HEADER]: 'frontend',
        [ASSERTION_HEADER]: Buffer.from(JSON.stringify(assertion)).toString('base64url'), [TOKEN_HEADER]: token };
      for (const name of ['content-type', 'origin', 'cookie', 'accept']) {
        if (typeof req.headers[name] === 'string') headers[name] = req.headers[name];
      }
      await send(backend, req.url, headers, body, res);
    } catch (error) { if (error.status === 413) bodyFailure(res, 413); else unavailable(res); }
  });
}
function forward(backend, target, headers, body, res) {
  return new Promise((resolve, reject) => {
    const upstream = https.request({ hostname: new URL(backend).hostname, port: 443, path: target,
      method: 'POST', headers, timeout: 10_000 }, response => {
      res.statusCode = response.statusCode ?? 503;
      const blocked = new Set(['connection', 'transfer-encoding', 'keep-alive', 'authorization', 'x-serverless-authorization']);
      for (const [name, value] of Object.entries(response.headers)) {
        if (value !== undefined && !blocked.has(name) && !name.startsWith('x-queue-')) res.setHeader(name, value);
      }
      response.on('error', reject); response.on('end', resolve); response.pipe(res);
    });
    upstream.on('timeout', () => upstream.destroy(new Error('Upstream unavailable')));
    upstream.on('error', reject); upstream.end(body);
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createRegistrationProxy();
  server.listen(9081, '127.0.0.1');
}

import express from 'express';
import type { ErrorRequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import { database } from './infrastructure/database.js';
import { authentication } from './auth/auth.js';
import { accountRoutes } from './auth/account.js';
import { managerRoutes } from './manager/routes.js';
import { requireRole, requireQueueAssignment, requireEntryAssignment, currentUser } from './authorization/guards.js';
import { queueRoutes, customerEntryRoutes, publicBoardRoutes } from './queues/routes.js';
import { readDashboard } from './operator/dashboard.js';
import { operate, readDesk } from './operator/service.js';
import { cancelEntry, markNoShow } from './lifecycle/termination.js';
import { completeQuery } from './http/query.js';
import { readHistory } from './history/read.js';
import { ApiError, sendError } from './http/errors.js';

interface AppOptions {
  db?: PrismaClient;
  now?: () => Date;
  webOrigin?: string;
}
export function createApp(options: AppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'restaurant-queue-api' });
  });
  app.use('/api/v1', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const parseJson = express.json({ limit: '16kb', strict: false });
  const db = options.db ?? database;
  const now = options.now ?? (() => new Date());
  const auth = authentication(
    db,
    now,
    process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true',
    options.webOrigin ?? process.env.WEB_ORIGIN ?? 'http://127.0.0.1:5173',
  );
  app.use('/api/v1/auth', auth.router);
  // Shared session gate for private routers.
  const privateNamespaces = ['/api/v1/queues', '/api/v1/customer', '/api/v1/operator', '/api/v1/account', '/api/v1/manager'];
  // Identity and role take precedence over body parsing and mutation content checks.
  app.use(privateNamespaces, auth.protect);
  app.use('/api/v1/operator', requireRole('OPERATOR'));
  app.use('/api/v1/manager', requireRole('MANAGER'));
  app.use('/api/v1/account', requireRole('CUSTOMER', 'OPERATOR', 'MANAGER'));
  app.use(['/api/v1/queues', '/api/v1/customer'], requireRole('CUSTOMER'));
  app.use(privateNamespaces, (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return auth.mutation(req, res, next);
    next();
  }, parseJson);
  app.use('/api/v1/account', accountRoutes(db, now, auth.clearSession));
  app.use('/api/v1/manager', managerRoutes(db, now));
  app.use('/api/v1/queues', queueRoutes(db));
  app.use('/api/v1/customer/entries', customerEntryRoutes(db, now));
  app.get('/api/v1/customer/history', async (req, res) => {
    res.json({ data: await readHistory(db, currentUser(res).id, completeQuery(req.originalUrl), now()) });
  });
  app.use('/api/v1/public/queues', publicBoardRoutes(db));
  app.get('/api/v1/operator/dashboard', async (_req, res) => { res.json({ data: await readDashboard(db, currentUser(res).id, now) }); });
  app.get('/api/v1/operator/queues', async (_req, res) => {
    const queues = await db.queue.findMany({
      where: { assignments: { some: { operatorId: currentUser(res).id } } },
      select: { id: true, code: true, name: true, state: true },
      orderBy: { code: 'asc' },
    });
    res.json({ data: queues });
  });
  app.get('/api/v1/operator/queues/:queueId/desk', requireQueueAssignment(db), async (req, res) => { res.json({ data: await readDesk(db, currentUser(res).id, String(req.params.queueId), now) }); });
  app.post('/api/v1/operator/queues/:queueId/call-next', requireQueueAssignment(db), async (req, res) => { res.json({ data: await operate(db, currentUser(res).id, { queueId: String(req.params.queueId), body: req.body }) }); });
  app.post('/api/v1/operator/entries/:entryId/start-service', requireEntryAssignment(db), async (req, res) => { res.json({ data: await operate(db, currentUser(res).id, { entryId: String(req.params.entryId), to: 'SERVING' }) }); });
  app.post('/api/v1/operator/entries/:entryId/complete', requireEntryAssignment(db), async (req, res) => { res.json({ data: await operate(db, currentUser(res).id, { entryId: String(req.params.entryId), to: 'COMPLETED' }) }); });
  app.post('/api/v1/operator/entries/:entryId/cancel', requireEntryAssignment(db), async (req, res) => { res.json({ data: await cancelEntry(db, { id: currentUser(res).id, role: 'OPERATOR' }, req.params.entryId, req.body, now) }); });
  app.post('/api/v1/operator/entries/:entryId/no-show', requireEntryAssignment(db), async (req, res) => { res.json({ data: await markNoShow(db, currentUser(res).id, String(req.params.entryId), req.body, now) }); });
  app.use((_req, res) => sendError(res, new ApiError(404, 'NOT_FOUND', 'Resource not found.')));
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof ApiError) { sendError(res, error); return; }
    const type = error && typeof error === 'object' && 'type' in error ? error.type : undefined;
    if (type === 'entity.parse.failed') { sendError(res, new ApiError(400, 'MALFORMED_JSON', 'Malformed JSON body.')); return; }
    if (type === 'entity.too.large') { sendError(res, new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.')); return; }
    // Do not serialize/log exception objects, request bodies, credentials or cookies.
    sendError(res, new ApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.'));
  };
  app.use(errors);
  return app;
}

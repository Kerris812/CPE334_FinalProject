import { Router } from 'express';
import { readActivity } from './activity.js';
import type { PrismaClient } from '@prisma/client';
import { completeQuery } from '../http/query.js';
import { invalid } from './input.js';
import { availableQueues, createManagedUser, listManagedUsers, mutateManagedUser, readManagedUser } from './service.js';

/** Mounted only after session, MANAGER role, origin/content and JSON guards. */
export function managerRoutes(db: PrismaClient, now: () => Date) {
  const router = Router();
  router.use((req, _res, next) => {
    if (!['/users', '/activity'].includes(req.path) || req.method !== 'GET') {
      if (Object.keys(completeQuery(req.originalUrl)).length) throw invalid({ form: 'This route does not accept query parameters.' });
    }
    next();
  });
  router.get('/activity', async (req, res) => {
    res.json({ data: await readActivity(db, res.locals.user.id, completeQuery(req.originalUrl), now()) });
  });
  router.get('/queues', async (_req, res) => { res.json({ data: await availableQueues(db) }); });
  router.get('/users', async (req, res) => {
    res.json({ data: await listManagedUsers(db, res.locals.user.id, completeQuery(req.originalUrl), now()) });
  });
  router.post('/users', async (req, res) => { res.status(201).json({ data: await createManagedUser(db, res.locals.session, req.body, now) }); });
  router.get('/users/:userId', async (req, res) => { res.json({ data: await readManagedUser(db, req.params.userId) }); });
  router.patch('/users/:userId', async (req, res) => { res.json({ data: await mutateManagedUser(db, res.locals.session, req.params.userId, 'update', req.body, now) }); });
  router.post('/users/:userId/status', async (req, res) => { res.json({ data: await mutateManagedUser(db, res.locals.session, req.params.userId, 'status', req.body, now) }); });
  router.delete('/users/:userId', async (req, res) => {
    await mutateManagedUser(db, res.locals.session, req.params.userId, 'delete', req.body, now);
    res.status(204).end();
  });
  return router;
}

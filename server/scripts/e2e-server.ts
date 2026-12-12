import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { testDatabaseUrl } from '../src/infrastructure/test-database.js';
process.env.DATABASE_URL = testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
process.env.NODE_ENV = 'test';
// The single local browser server uses the real limiter with a per-run key.
process.env.ACCOUNT_RATE_SECRET = randomBytes(32).toString('hex');
process.env.ACCOUNT_RATE_IP_MODE = 'direct';
await import('../src/index.js');

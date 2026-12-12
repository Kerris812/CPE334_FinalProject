import { fileURLToPath } from 'node:url';
import { runIsolatedTests } from './isolated-test-runner.js';

await runIsolatedTests('browser', [
  { args: ['prisma', 'migrate', 'deploy'] },
  { args: ['tsx', 'scripts/seed.ts'] },
  {
    args: ['playwright', 'test', ...process.argv.slice(2)],
    cwd: fileURLToPath(new URL('../../client/', import.meta.url)),
    // Browser fixtures and dev:e2e validate TEST_DATABASE_URL against the
    // separate development URL before opening the generated test database.
    useTestDatabase: false,
  },
]);

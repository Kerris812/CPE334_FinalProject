import { runIsolatedTests } from './isolated-test-runner.js';

await runIsolatedTests('api', [
  { args: ['prisma', 'migrate', 'deploy'] },
  { args: ['vitest', 'run', 'tests/api', '--maxWorkers=1', '--no-file-parallelism', ...process.argv.slice(2)] },
]);

import 'dotenv/config';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { testDatabaseUrl } from '../src/infrastructure/test-database.js';

type TestCommand = { args: string[]; cwd?: string; useTestDatabase?: boolean };

export async function runIsolatedTests(suite: 'api' | 'browser', commands: TestCommand[]) {
  const databaseUrl = testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
  // The configured database is only an administrative connection. Never reset it
  // or run fixtures against records left by another test run or manual session.
  const admin = new PrismaClient({ datasourceUrl: databaseUrl, log: [] });
  const name = `${suite}_${randomUUID().replaceAll('-', '')}_test`;
  const target = new URL(databaseUrl);
  target.pathname = `/${name}`;
  const env = { ...process.env, DATABASE_URL: target.toString(), TEST_DATABASE_URL: target.toString(), NODE_ENV: 'test', ...(suite === 'browser' ? { BROWSER_TEST_DATABASE: name } : {}) };
  let created = false;
  let interrupted: NodeJS.Signals | undefined;
  let child: ReturnType<typeof spawn> | undefined;
  const interrupt = (signal: NodeJS.Signals) => {
    interrupted = signal;
    if (!child?.pid) return;
    try {
      if (process.platform === 'win32') child.kill(signal);
      else process.kill(-child.pid, signal); // owned npx/Playwright/API process group
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
  };
  const onInterrupt = () => interrupt('SIGINT');
  const onTerminate = () => interrupt('SIGTERM');
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);

  async function run(command: TestCommand): Promise<number> {
    if (interrupted) return 1;
    return new Promise((resolve, reject) => {
      child = spawn('npx', command.args, {
        cwd: command.cwd,
        detached: process.platform !== 'win32',
        env: command.useTestDatabase === false ? { ...env, DATABASE_URL: process.env.DATABASE_URL ?? databaseUrl } : env,
        stdio: 'inherit',
      });
      child.once('error', reject);
      child.once('exit', code => { child = undefined; resolve(code ?? 1); });
    });
  }

  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    created = true;
    console.log(`${suite.toUpperCase()} tests use isolated database ${name}.`);
    for (const command of commands) {
      const status = await run(command);
      if (status !== 0) { process.exitCode = status; break; }
    }
  } catch {
    console.error(`${suite.toUpperCase()} test setup failed. Check TEST_DATABASE_URL, PostgreSQL availability and CREATEDB permission.`);
    process.exitCode = 1;
  } finally {
    try {
      // name is generated above, never obtained from configuration or user input.
      if (created) await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
    } catch {
      console.error(`Could not remove isolated database ${name}; remove this test database after checking active test processes.`);
      process.exitCode = 1;
    } finally {
      await admin.$disconnect();
      process.removeListener('SIGINT', onInterrupt);
      process.removeListener('SIGTERM', onTerminate);
      if (interrupted) process.exitCode = interrupted === 'SIGINT' ? 130 : 143;
    }
  }
}

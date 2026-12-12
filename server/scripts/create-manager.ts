import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { provisionManager } from '../src/manager/bootstrap.js';

const db = new PrismaClient();
try {
  const result = await provisionManager(db, {
    email: process.env.MANAGER_EMAIL,
    displayName: process.env.MANAGER_DISPLAY_NAME,
    password: process.env.MANAGER_PASSWORD,
  });
  console.log(result.created ? 'Manager account created.' : `Existing Manager preserved (${result.isActive ? 'active' : 'inactive'}). Credentials were not changed.`);
} catch {
  console.error('Manager setup failed. Check the database, email conflicts and MANAGER_EMAIL / MANAGER_DISPLAY_NAME / MANAGER_PASSWORD configuration.');
  process.exitCode = 1;
} finally { await db.$disconnect(); }

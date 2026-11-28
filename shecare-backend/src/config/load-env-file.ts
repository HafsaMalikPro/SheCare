import { existsSync } from 'fs';
import { resolve } from 'path';

/**
 * Development convenience: load `shecare-backend/.env` explicitly instead of relying on Prisma's import-time side
 * effect. Never overrides variables already set (so per-environment overrides and container env win), and is skipped
 * in production, where configuration comes only from the environment.
 */
export function loadLocalEnvFile() {
  if (process.env.NODE_ENV === 'production') return;
  const file = resolve(__dirname, '../../.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

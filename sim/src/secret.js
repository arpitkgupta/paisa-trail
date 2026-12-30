import fs from 'node:fs';
import path from 'node:path';
import { OptionsError } from './options.js';

const ENV_FILE = path.resolve(import.meta.dirname, '..', '..', '.env');

// A value already set in the environment wins over the one in .env, as it does for the server.
export function readSecret() {
  if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const secret = process.env.WEBHOOK_SECRET?.trim() ?? '';
  if (secret.length < 32) {
    throw new OptionsError('WEBHOOK_SECRET must be set in .env or the environment, with at least 32 characters');
  }
  return secret;
}

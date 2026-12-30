import fs from 'node:fs';
import path from 'node:path';
import { OptionsError } from './options.js';

const ENV_FILE = path.resolve(import.meta.dirname, '..', '..', '.env');

// A value already set in the environment wins over the one in .env, as it does for the server.
export function readSecret() {
  if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  return readSecretFromEnvironment('.env or the environment');
}

// For the demo, where the server that starts the simulator decides which secret is right.
export function readSecretFromEnvironment(places = 'the environment') {
  const secret = process.env.WEBHOOK_SECRET?.trim() ?? '';
  if (secret.length < 32) {
    throw new OptionsError(`WEBHOOK_SECRET must be set in ${places}, with at least 32 characters`);
  }
  return secret;
}

import fs from 'node:fs';
import path from 'node:path';

const ENV_FILE = path.resolve(import.meta.dirname, '..', '..', '.env');

export class SettingsError extends Error {}

export function loadSettings() {
  // Online there is no .env file: the host sets these values itself.
  if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  return readSettings(process.env);
}

export function readSettings(env) {
  const problems = [];

  function text(name) {
    const value = env[name]?.trim();
    if (!value) problems.push(`${name} is missing`);
    return value;
  }

  function port(name) {
    const value = text(name);
    if (!value) return undefined;
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1 || number > 65535) {
      problems.push(`${name} must be a port number from 1 to 65535`);
    }
    return number;
  }

  function secret(name) {
    const value = text(name);
    if (value && value.length < 32) problems.push(`${name} must have at least 32 characters`);
    return value;
  }

  function headerName(name) {
    const value = env[name]?.trim();
    if (value && !/^[A-Za-z0-9-]+$/.test(value)) problems.push(`${name} must be the name of a header, like X-Real-IP`);
    return value || undefined;
  }

  const settings = {
    port: port('PORT'),
    webhookSecret: secret('WEBHOOK_SECRET'),
    visitorAddressHeader: headerName('VISITOR_ADDRESS_HEADER'),
    db: {
      host: text('DB_HOST'),
      port: port('DB_PORT'),
      user: text('DB_USER'),
      password: text('DB_PASSWORD'),
      database: text('DB_NAME'),
      serverPublicKey: env.DB_SERVER_PUBLIC_KEY?.trim() || undefined,
    },
  };

  if (problems.length > 0) {
    const list = problems.map((problem) => `  - ${problem}`).join('\n');
    throw new SettingsError(`The server can't start:\n${list}\nSet them in .env. .env.example shows every setting.`);
  }
  return settings;
}

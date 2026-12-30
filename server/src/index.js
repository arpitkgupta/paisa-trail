import { createApp } from './app.js';
import { createPool } from './database.js';
import { loadSettings, SettingsError } from './settings.js';

function start() {
  const settings = loadSettings();
  const pool = createPool(settings.db);
  createApp({ pool, webhookSecret: settings.webhookSecret }).listen(settings.port, (error) => {
    if (error) throw error;
    console.log(`API listening on http://localhost:${settings.port}`);
  });
}

try {
  start();
} catch (error) {
  if (!(error instanceof SettingsError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}

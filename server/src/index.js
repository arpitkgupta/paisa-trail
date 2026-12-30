import { createApp } from './app.js';
import { loadSettings, SettingsError } from './settings.js';

function start() {
  const settings = loadSettings();
  createApp().listen(settings.port, (error) => {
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

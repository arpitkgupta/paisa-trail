import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const webPort = Number(process.env.WEB_PORT ?? 5280);
const apiPort = Number(process.env.PORT ?? 5281);

export default defineConfig({
  plugins: [react()],
  server: {
    // A fixed port of our own: Vite would otherwise move to another one without anyone noticing.
    port: webPort,
    strictPort: true,
    // The page and the API share one address in development, as they will online.
    proxy: { '/api': `http://localhost:${apiPort}` },
  },
});

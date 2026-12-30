import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // The page and the API share one address in development, as they will online.
    proxy: { '/api': 'http://localhost:3000' },
  },
});

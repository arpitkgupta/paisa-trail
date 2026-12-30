import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // Not Vite's usual 5173, so another project running there can't be opened by mistake.
    port: 5280,
    strictPort: true,
    // The page and the API share one address in development, as they will online.
    proxy: { '/api': 'http://localhost:3000' },
  },
});

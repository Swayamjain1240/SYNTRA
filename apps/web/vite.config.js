// SYNTRA web client build and local dev server.
// The dev server binds to localhost and proxies /api to the local API on the same origin.
// This keeps refresh cookies same-origin in local development, so no CORS headers are added yet.

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const apiTarget = process.env.API_PUBLIC_URL || 'http://127.0.0.1:4000';
const webPort = Number(process.env.WEB_PORT) || 5173;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: webPort,
    strictPort: true,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});

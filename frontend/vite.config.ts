/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.VAARTHAI_API || 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': backend, '/data': backend, '/fonts': backend, '/assets-fonts': backend, '/assets-sfx': backend },
    // shared/ (caption renderer used by the preview and the Node export) lives outside frontend/
    fs: { allow: ['..'] },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});

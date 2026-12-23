
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/The-Last-Key/',
  server: {
    host: '0.0.0.0',
    port: 3001,
    strictPort: true,
    allowedHosts: ['kircxnyeff-3001.agent37.app'],
    fs: { strict: false }
  },
  preview: {
    host: '0.0.0.0',
    port: 3001,
    allowedHosts: ['kircxnyeff-3001.agent37.app']
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500
  }
});
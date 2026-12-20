import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// KL_TARGET=php → Polling statt WebSockets (für Shared Hosting), Ausgabe nach dist-php/
// KL_BASE=/unterordner/ → Installation in einem Unterordner statt in der Domain-Wurzel
const php = process.env.KL_TARGET === 'php';
const transport = fileURLToPath(new URL(`./client/src/lib/transport-${php ? 'poll' : 'io'}.js`, import.meta.url));

export default defineConfig({
  root: 'client',
  base: process.env.KL_BASE || '/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { 'klassenlive-transport': transport } },
  build: { outDir: php ? '../dist-php/www' : 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': 'http://localhost:3000',
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
});

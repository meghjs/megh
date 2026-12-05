import { defineConfig } from 'vite';
import { megh } from '@meghjs/core/vite';

export default defineConfig({
  plugins: [
    // Builds frontend/ into public/build for app.useVite() and Vite.tags().
    // Under `megh serve` it runs Vite's dev server with hot module replacement.
    megh({ input: ['frontend/app.ts'] }),
  ],
  server: {
    // src/security.ts reads the same variable to allow this port in the CSP.
    port: Number(process.env.VITE_PORT) || 5173,
  },
});

import { defineConfig } from 'vite';
import { megh } from '@meghjs/core/vite';
import angular from '@analogjs/vite-plugin-angular';

export default defineConfig({
  // Not 5173, so it can run next to another project's Vite dev server.
  server: { port: 5183 },
  plugins: [
    // Compiles Angular components (AOT). Analog asks to be listed first.
    angular({ tsconfig: 'frontend/tsconfig.json' }),
    // Builds frontend/ into public/build for app.useVite() and @vite('frontend/main.ts').
    // Under `megh serve` it runs Vite's dev server with hot module replacement.
    megh({ input: ['frontend/main.ts'] }),
  ],
});

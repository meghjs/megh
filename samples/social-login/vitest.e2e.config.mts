import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite()],
  test: {
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    // The test starts a fake GitHub and points the app at it (see the spec).
    env: {
      NODE_ENV: 'test',
      APP_URL: 'http://localhost:4000',
      SESSION_SECRET: 'test-session-secret-at-least-32-characters',
      GITHUB_CLIENT_ID: 'test-client',
      GITHUB_CLIENT_SECRET: 'test-secret',
    },
  },
});

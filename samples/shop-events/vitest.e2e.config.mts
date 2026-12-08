import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite()],
  test: {
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    // One process, an in-memory database, and the memory transports: the
    // listeners, the worker and the queue all run in the test process.
    env: {
      DATABASE_URL: 'sqlite::memory:',
      NODE_ENV: 'test',
      MEGH_MESSAGING_TRANSPORT: 'memory',
      MEGH_QUEUE_TRANSPORT: 'memory',
      INSTANCE_NAME: 'test',
    },
  },
});

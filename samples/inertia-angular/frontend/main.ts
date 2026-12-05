import type { Type } from '@angular/core';
import { createInertiaApp } from './inertia';
import './css/megh-ui-future.css';
import './css/app.css';

createInertiaApp({
  // Must match `rootId` in app.useInertia() (default "app").
  id: 'app',
  resolve: (name) => {
    // Lazy: each page is its own chunk, loaded on the first visit to it.
    const pages = import.meta.glob<{ default: Type<unknown> }>('./pages/**/*.ts');
    const load = pages[`./pages/${name}.ts`];
    if (!load) throw new Error(`Unknown Inertia page: ${name}`);
    return load();
  },
});

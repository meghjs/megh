import { Controller, Get, Results, Vite } from '@meghjs/core';
import { renderPage } from '../page';

// Same defaults as app.useVite(): build in public/build, served at /build/.
// Each call to tags() reads the current manifest (or the dev server's hot
// file), so a new build or a started dev server is picked up without a restart.
const vite = new Vite();

@Controller('/')
export class PageController {
  @Get()
  home() {
    return Results.Html(
      renderPage({
        title: 'Notes · Megh + Vite',
        // While `megh serve` runs Vite: the HMR client and the entry from
        // http://localhost:5173. After `vite build`: the hashed files.
        viteTags: vite.tags(['frontend/app.ts']),
        mode: vite.hot() ? 'dev server' : 'build',
      }),
    );
  }
}

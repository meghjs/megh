import { Megh } from '@meghjs/core';
import { PageController } from './controllers/page.controller';
import { NotesController } from './controllers/notes.controller';
import { securityHeaders } from './security';

const app = Megh.createApplication();

// Serves the frontend/ build (public/build) at /build/. No view engine:
// PageController writes the HTML and asks Vite for the tags.
app.useVite();

// A strict Content Security Policy, opened up for the Vite dev server in
// development only. See src/security.ts.
app.useSecurityHeaders(securityHeaders(app.isDevelopment()));

app.useControllers([PageController, NotesController]);

export default app;

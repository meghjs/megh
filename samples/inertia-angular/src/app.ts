import { inertia, isInertiaRequest, Megh, requestContext, type MeghSession } from '@meghjs/core';
import { AppAuthorization } from './auth/app.authorization';
import { hasPermission, permissionsOf } from './auth/permissions';
import { SessionAuthentication } from './auth/session.authentication';
import { AuthController } from './controllers/auth.controller';
import { ContactsController } from './controllers/contacts.controller';
import { DashboardController } from './controllers/dashboard.controller';
import { HomeController } from './controllers/home.controller';
import { SettingsController } from './controllers/settings.controller';
import { UsersController } from './controllers/users.controller';
import { toPublic, type User } from './services/user.service';

const app = Megh.createApplication();

// Sessions hold the logged-in user's id, validation errors and flash messages.
// loginPath: a guest who opens a protected page is sent to /login, and back
// to that page after logging in (session.intended()).
app.useSession({
  secret: process.env.SESSION_SECRET ?? 'dev-only-session-secret-change-me-0123456789',
  loginPath: '/login',
});
app.useAuthentication(SessionAuthentication);
// Deny by default: every route needs a login unless it is @Public().
app.useAuthorization(AppAuthorization, { default: 'authenticated' });
// A record-level check, used as gate.allows('manage-user', other) or in views as @can.
app.defineGate('manage-user', (user: User, other: User) => hasPermission(user, 'users.manage') && user.id !== other.id);

// views/app.megh.html is the HTML document for first visits.
app.useViews();
// The frontend/ build (public/build) at /build/, and @vite in views.
app.useVite();
// The asset version comes from the Vite build: open tabs reload after a new one.
app.useInertia();
app.shareInertia('appName', 'Megh Contacts');
// Functions run per request, so each visitor gets their own user and flash.
app.shareInertia('auth', () => {
  const user = requestContext.user as User | undefined;
  return { user: user ? toPublic(user) : null, permissions: user ? permissionsOf(user.role) : [] };
});
app.shareInertia('flash', ({ session }: { session?: MeghSession }) => ({
  success: session?.get<string>('success') ?? null,
  error: session?.get<string>('error') ?? null,
  status: session?.get<string>('status') ?? null,
  resetLink: session?.get<string>('resetLink') ?? null,
}));

// A 403 or 404 shows the Error page instead of the Inertia client's error modal.
app.useExceptionFilters((_error, { request, response }) => {
  const status = response.statusCode;
  if (status !== 403 && status !== 404) return undefined;
  if (!isInertiaRequest(request) && !String(request.headers.accept ?? '').includes('text/html')) return undefined;
  return inertia('Error', { status });
});

if (app.isDevelopment() || process.env.MEGH_MONITOR_TOKEN) {
  app.useTracing();
  app.useMonitor();
}

app.useControllers([
  HomeController,
  AuthController,
  DashboardController,
  ContactsController,
  UsersController,
  SettingsController,
]);

export default app;

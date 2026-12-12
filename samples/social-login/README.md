# social-login

Sign in with GitHub in a server-rendered Megh app, with
[`@meghjs/oauth`](https://meghjs.github.io/advanced/oauth), sessions and
views in the Megh UI kit. There's no password and no database: users are kept
in memory, so the sample is about the sign-in itself.

- `/` is only for signed-in users. Everyone else goes to `/login`, and comes
  back to `/` after signing in (`session.intended()`).
- **Continue with GitHub** goes to GitHub. GitHub sends the browser back to
  `/auth/github/callback`, where `oauth.callback()` checks the answer and
  reads the profile.
- The callback finds or creates the user (`UsersService.findOrCreate`), then
  `session.regenerate().set("userId", ...)`: a new session ID on sign-in, so a
  session planted in the browser beforehand can't ride along.
- Cancelling at GitHub, or a sign-in that expired or started in another
  browser, ends on `/login` with the reason, from a flash message.

## Run it

1. Register an OAuth app at GitHub: Settings → Developer settings →
   [OAuth Apps](https://github.com/settings/developers) → New OAuth App, with
   - Homepage URL: `http://localhost:4000`
   - Authorization callback URL: `http://localhost:4000/auth/github/callback`

2. Copy `.env.example` to `.env` and fill in `SESSION_SECRET` (32+ random
   characters), `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

3. Start it:

   ```bash
   npm install
   npm run start:dev   # http://localhost:4000
   ```

The app doesn't start until the GitHub keys are set: `useOAuth()` says
which one is missing.

## Tests

```bash
npm test
```

The end-to-end tests run the real app against a fake GitHub
(`test/fake-github.ts`, pointed to with `GITHUB_ENTERPRISE_URL`): the full
sign-in, signing in again as the same user, signing out, a new session ID on
every sign-in, a cancelled sign-in, a callback replayed in another browser
(login CSRF), and an email GitHub hasn't verified. `UsersService` is tested
on its own for linking accounts by verified email only.

## Files

| File | |
|---|---|
| `src/app.ts` | `useSession({ loginPath })`, `useOAuth({ providers: { github: github() } })`, views and static files |
| `src/controllers/auth.controller.ts` | `/login`, `/auth/:provider`, its callback, `/logout` |
| `src/services/users.service.ts` | Users in memory, and the account-linking rules |
| `src/auth/session.authentication.ts` | `request.user` from the session's `userId` |
| `src/auth/authorization.ts` | `@Authorized()`: signed in, or a 401 that `loginPath` turns into `/login` |
| `views/` | The layout, the login page and the home page |

## With a database

`npx megh sc:auth --social github` generates the same sign-in for an app
with Megh ORM: a `social_accounts` table, the linking rules, and routes for
single-page and mobile apps too. See
[Scaffold: Auth](https://meghjs.github.io/cli/scaffold/auth#social-sign-in).

More providers are one line each in `src/app.ts`, e.g.
`google: google()` with `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, plus
a button linking to `/auth/google` in `views/login.megh.html`.

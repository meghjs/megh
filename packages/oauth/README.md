# @meghjs/oauth

Sign in with OAuth 2.0 and OpenID Connect providers in a
[Megh](https://meghjs.github.io) app.
It's a Megh plugin: install it and `app.useOAuth()` appears.

> **Experimental.** The API may change before 1.0.

```sh
npm install @meghjs/oauth
```

## Set up

Register an OAuth app at the provider (for GitHub: Settings → Developer
settings → OAuth Apps). Set its callback URL to
`<APP_URL>/auth/github/callback`, then:

```sh
# .env
APP_URL=http://localhost:3000
OAUTH_SECRET=<32+ random characters>   # or reuse SESSION_SECRET
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
```

```ts
// main.ts
import { github } from "@meghjs/oauth";

app.useOAuth({ providers: { github: github() } });
```

```ts
// auth.controller.ts
import { Controller, Get, Param, Query, Results, type MeghSession, Session } from "@meghjs/core";
import { OAuthError, OAuthManager } from "@meghjs/oauth";

@Controller("/auth")
export class OAuthController {
  constructor(
    private readonly oauth: OAuthManager,
    private readonly users: UserService,
  ) {}

  @Get("/:provider")
  signIn(
    @Param("provider") provider: string,
    @Query("returnTo", { required: false }) returnTo?: string,
  ) {
    return this.oauth.redirect(provider, { returnTo });
  }

  @Get("/:provider/callback")
  async callback(@Param("provider") provider: string, @Session() session: MeghSession) {
    try {
      const { profile, returnTo } = await this.oauth.callback(provider);
      const user = await this.users.findOrCreateFromOAuth(profile);
      session.regenerate().set("userId", user.id);
      return Results.Redirect(returnTo ?? "/");
    } catch (error) {
      if (error instanceof OAuthError) return Results.Redirect(`/login?error=${error.reason}`);
      throw error;
    }
  }
}
```

`callback()` returns the same profile shape for every provider:

```ts
{ provider: "github", id: "42", email: "octo@example.com", emailVerified: true,
  name: "Octo Cat", username: "octo", avatar: "https://…", raw: { … } }
```

Link accounts by `(provider, id)`. Only link to an existing user by email
when `emailVerified` is `true`; otherwise anyone who adds your users'
address to a provider account, unverified, could sign in as them.

## What it checks

- **State and PKCE.** A random `state` and a PKCE `S256` verifier are kept in
  an encrypted (AES-256-GCM), `HttpOnly` cookie that lasts 10 minutes and is
  bound to the provider. The callback must come back to the same browser,
  with the same state, in time; the cookie is cleared after one use.
- **Fixed callback URL.** Built from `APP_URL`, never from the request's
  `Host` header.
- **No open redirects.** `returnTo` is kept only when it's a path on your site.
- **https only.** Provider URLs and `APP_URL` must be https, except localhost.
- **ID tokens** (Google and other OpenID providers) are verified with the
  provider's published keys: RSA, RSA-PSS or ECDSA only (never `none` or
  HMAC), RSA keys of 2048 bits or more, the exact issuer, this app as the
  audience, not expired, and the nonce this browser's sign-in sent. Rotated
  keys are fetched again, at most every 30 seconds.
- **Safe errors.** A failed sign-in throws `OAuthError`, a 401 whose
  `reason` you can branch on and whose message is safe to show.

## Google

Create an OAuth client (Web application) in the Google Cloud console, with
the redirect URI `<APP_URL>/auth/google/callback`, and set
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

```ts
import { github, google } from "@meghjs/oauth";

app.useOAuth({ providers: { github: github(), google: google() } });

// Only accounts of one Google Workspace (checked on the ID token):
google({ hostedDomain: "example.com" });
```

## Providers

| Factory | Env variables | Email verified? | Notes |
|---|---|---|---|
| `github()` | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Yes, GitHub's flag | `enterpriseUrl` for GitHub Enterprise |
| `google()` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Yes, `email_verified` | `hostedDomain` for one Workspace |
| `microsoft()` | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | Only with `xms_edov` | `tenant`: `common`, `organizations`, `consumers` or a tenant ID |
| `apple()` | `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | Yes, `email_verified` | POSTs the callback; name on first sign-in only |
| `linkedin()` | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | Yes, `email_verified` | |
| `facebook()` | `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` | No | `graphVersion` (default `v24.0`) |
| `x()` | `X_CLIENT_ID`, `X_CLIENT_SECRET` | No email | |
| `discord()` | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Yes, `verified` | |
| `oidc({ issuer })` | | `email_verified` | Any OpenID Connect provider |
| `oauth2({ ... })` | | You decide | Any OAuth 2.0 provider |

Every factory takes `clientId`, `clientSecret`, `scopes`, `authorizeParams`
and `pkce` to override its defaults.

**Microsoft.** Entra account emails are set by each tenant's admin, so
`emailVerified` stays `false` unless you add the optional `xms_edov` claim
in the app registration. Don't link Microsoft accounts to existing users
by email alone (the "nOAuth" attack). With `tenant` set to one tenant ID,
tokens from any other tenant are refused.

**Apple.** Create a Services ID (the client ID) and a Sign in with Apple
key; the client secret is a JWT signed with that key, made and renewed for
you. Apple POSTs the callback, so add a POST route that calls the same
`callback()`:

```ts
@Post("/:provider/callback")
callbackPost(@Param("provider") provider: string, @Session() session: MeghSession) {
  return this.callback(provider, session);
}
```

The state cookie for Apple is `SameSite=None; Secure` (a cross-site POST
doesn't carry `Lax` cookies), so serve the app over https, or on
localhost while developing. The visitor's name arrives only on the first
sign-in: save it then.

## Any OpenID Connect provider

Keycloak, Auth0, Okta, Authentik, Zitadel and others: give the issuer, and
the endpoints and keys are read from its discovery document.

```ts
import { oidc } from "@meghjs/oauth";

app.useOAuth({
  providers: {
    keycloak: oidc({
      displayName: "Keycloak",
      issuer: "https://id.example.com/realms/app",
      clientId: process.env.KEYCLOAK_CLIENT_ID,
      clientSecret: process.env.KEYCLOAK_CLIENT_SECRET,
    }),
  },
});
```

The profile comes from the verified ID token's standard claims (`sub`,
`email`, `email_verified`, `name`, `preferred_username`, `picture`), with
the userinfo endpoint filling any gaps. Pass `checkClaims` to turn accounts
away, such as by a group claim; returning a message refuses the sign-in.

## Any OAuth 2.0 provider

```ts
import { oauth2, str } from "@meghjs/oauth";

app.useOAuth({
  providers: {
    gitea: oauth2({
      displayName: "Gitea",
      authorizeUrl: "https://git.example.com/login/oauth/authorize",
      tokenUrl: "https://git.example.com/login/oauth/access_token",
      scopes: ["read:user"],
      clientId: process.env.GITEA_CLIENT_ID,
      clientSecret: process.env.GITEA_CLIENT_SECRET,
      async profile(_tokens, http) {
        const user = await http.getJson("https://git.example.com/api/v1/user");
        return {
          id: String(user.id),
          email: null,
          emailVerified: false,
          name: str(user.full_name),
          username: str(user.login),
          avatar: str(user.avatar_url),
          raw: user,
        };
      },
    }),
  },
});
```

## Single-page apps

A separate frontend (React, Vue, the starter kits) shouldn't receive tokens
in a URL. After the callback, give it a **one-time code** instead, and let
it POST the code back for its session or JWT:

```ts
app.useOAuth({
  providers: { github: github() },
  allowedReturnOrigins: ["https://app.example.com"],   // where returnTo may point
});

// GET /auth/:provider?returnTo=https://app.example.com/auth/done&codeChallenge=...
signIn(@Param("provider") p: string, @Query("returnTo") returnTo: string, @Query("codeChallenge") codeChallenge: string) {
  return this.oauth.redirect(p, { returnTo, codeChallenge });
}

@Get("/:provider/callback")
async callback(@Param("provider") p: string) {
  const { profile, returnTo, codeChallenge } = await this.oauth.callback(p);
  const user = await this.users.findOrCreateFromOAuth(profile);
  const code = await this.oauth.issueCode({ userId: user.id }, { codeChallenge });
  return Results.Redirect(`${returnTo}?code=${code}`);
}

// The SPA POSTs { code, codeVerifier }.
@Post("/exchange")
async exchange(@Body() body: { code: string; codeVerifier: string }) {
  const { userId } = await this.oauth.exchangeCode<{ userId: number }>(body.code, body);
  return { access_token: await this.jwt.sign(userId) };
}
```

Codes last 60 seconds (`codeTtl`), work once, and are stored only as
hashes. With `codeChallenge`, the SPA keeps a PKCE verifier and must show
it, so a code that leaks from the URL (history, logs, a Referer header) is
useless; a wrong verifier burns the code. They live in memory by default:
with more than one app instance, share them in Redis:

```ts
import { RedisCodeStore } from "@meghjs/oauth";
app.useOAuth({ providers, codeStore: new RedisCodeStore(redis) });   // Redis 6.2+
```

## Mobile apps

A native app signs in with the provider's SDK and posts what it got:

```ts
@Post("/:provider/token")
@RateLimit({ max: 10, window: "1m" })   // anyone can post here
async token(@Param("provider") p: string, @Body() body: { idToken?: string; accessToken?: string }) {
  const profile = await this.oauth.verifyToken(p, body);
  const user = await this.users.findOrCreateFromOAuth(profile);
  return { access_token: await this.jwt.sign(user.id) };
}
```

- **Google, Apple, Microsoft, LinkedIn, `oidc()`**: post the `idToken`.
  It's verified like the browser flow's. List your iOS and Android client
  IDs (Apple: the bundle ID) in the provider's `audiences`:
  `google({ audiences: [IOS_CLIENT_ID, ANDROID_CLIENT_ID] })`.
- **GitHub, Facebook, Discord**: post the `accessToken`. The provider is
  asked first whether it was issued to *this* app, so a token a visitor
  gave some other app can't sign in to yours.
- **X** can't tell whose token it is, so it can't be used here.

Anyone can post tokens to this route, so give it a limit with
`@RateLimit()` from `@meghjs/core`.

## Options

| Option | Default | |
|---|---|---|
| `providers` | | `{ name: provider }`; the name is used in the URLs |
| `baseUrl` | `APP_URL` | The app's public URL |
| `callbackPath` | `/auth/:provider/callback` | Register this at each provider |
| `secret` | `OAUTH_SECRET`, then `SESSION_SECRET` | 32+ characters; an array rotates |
| `stateMaxAge` | `600` | Seconds a visitor has to finish signing in |
| `timeoutMs` | `10000` | Per request to the provider |
| `allowedReturnOrigins` | `[]` | Frontend origins `returnTo` may point at |
| `codeStore` | memory | Where one-time codes live (`RedisCodeStore`) |
| `codeTtl` | `60` | Seconds a one-time code lasts (at most 600) |

If your app turns off plugin autoloading, register the plugin yourself:

```ts
import { oauthPlugin } from "@meghjs/oauth";

const app = Megh.createApplication({ autoloadPlugins: false, plugins: [oauthPlugin] });
```

## License

MIT

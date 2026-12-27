---
title: Social Sign-in (OAuth)
description: Sign in with Google, GitHub, Microsoft, Apple, Facebook, X, Discord, LinkedIn or any OpenID Connect provider, in server-rendered apps, single-page apps and mobile apps.
---

# Social Sign-in (OAuth)

`@meghjs/oauth` signs people in with an account they already have: Google,
GitHub, Microsoft, Apple, Facebook, X, Discord, LinkedIn, or any OpenID
Connect or OAuth 2.0 provider. It handles the redirect to the provider, the
callback, the security checks, and gives you one profile shape for every
provider. What happens next, finding or creating the user and signing them
in, is your app's code, and [`megh sc:auth --social`](/cli/scaffold/auth#social-sign-in)
can generate it.

It works for three kinds of app:

| App | How the user comes back signed in |
|---|---|
| **Server-rendered** (views, Inertia) | The callback puts the user in the [session](/advanced/sessions) |
| **Single-page app** (a separate frontend) | The callback hands the frontend a one-time code, which it trades for a JWT |
| **Mobile app** | The provider's SDK signs in on the device; the app posts the token to your API |

```sh
npm install @meghjs/oauth
```

It's a Megh [plugin](/advanced/plugins): once installed, `app.useOAuth()`
appears. It has no dependencies of its own: it uses `fetch` and
`node:crypto`.

## Quick start

1. **Register an app at the provider.** For GitHub: Settings → Developer
   settings → [OAuth Apps](https://github.com/settings/developers) → New
   OAuth App. Set the callback URL to `http://localhost:4000/auth/github/callback`.

2. **Put the keys in `.env`:**

   ```sh [.env]
   APP_URL=http://localhost:4000
   SESSION_SECRET=<32+ random characters>
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   ```

   Without its keys a provider is off in development and tests: the app starts
   with a warning, and that provider's routes answer 404. In production
   (or when `NODE_ENV` isn't set) the app won't start.

3. **Turn it on:**

   ```ts [src/app.ts]
   import { github } from "@meghjs/oauth";

   app.useSession({ loginPath: "/login" });
   app.useOAuth({ providers: { github: github() } });
   ```

4. **Add the two routes:**

   ```ts [src/controllers/auth.controller.ts]
   import { Controller, Get, MeghSession, Param, Results, Session } from "@meghjs/core";
   import { OAuthException, OAuthManager } from "@meghjs/oauth";
   import { UsersService } from "../services/users.service";

   @Controller("/auth")
   export class AuthController {
     constructor(
       private readonly oauth: OAuthManager,
       private readonly users: UsersService,
     ) {}

     // <a href="/auth/github">Continue with GitHub</a>
     @Get("/:provider")
     signIn(@Param("provider") provider: string, @Session() session: MeghSession) {
       return this.oauth.redirect(provider, { returnTo: session.intended("/") });
     }

     @Get("/:provider/callback")
     async callback(@Param("provider") provider: string, @Session() session: MeghSession) {
       try {
         const { profile, returnTo } = await this.oauth.callback(provider);
         const user = await this.users.findOrCreate(profile);
         session.regenerate().set("userId", user.id);
         return Results.Redirect(returnTo ?? "/");
       } catch (error) {
         if (!(error instanceof OAuthException)) throw error;
         session.flash("error", error.message);
         return Results.Redirect("/login");
       }
     }
   }
   ```

`redirect()` sends the browser to GitHub. GitHub sends it back to the
callback, where `callback()` checks the answer, trades the code for tokens
and reads the profile. `session.regenerate()` gives the signed-in visitor a
new session ID, so a session planted in their browser before can't ride
along.

The [`social-signin` sample](https://github.com/meghjs/megh/tree/main/samples/social-signin)
is this app, finished: GitHub sign-in, sessions and views, with end-to-end
tests against a fake GitHub.

## The profile

`callback()` returns the same shape for every provider:

```ts
const { profile, tokens, returnTo } = await this.oauth.callback("github");

profile;
// {
//   provider: "github",
//   id: "583231",                  // the provider's ID for this account, a string
//   email: "octocat@example.com",  // or null
//   emailVerified: true,           // see "Linking accounts"
//   name: "The Octocat",
//   username: "octocat",
//   avatar: "https://avatars.githubusercontent.com/u/583231",
//   raw: { ... },                  // the provider's own answer
// }
tokens; // { accessToken, refreshToken?, expiresIn?, scope?, idToken?, idTokenClaims?, raw }
```

Keep `tokens.accessToken` only if you call the provider's API later. The
sign-in itself doesn't need it.

## Linking accounts

Store each provider account by `(provider, id)`. The `id` never changes; an
email can.

1. **Seen before** (`provider` + `id` already linked): sign in as that user.
2. **A verified email that belongs to an existing user:** link the new
   provider account to that user.
3. **An unverified email that belongs to an existing user:** refuse. Ask
   them to sign in another way first.
4. **Otherwise:** create a new user.

Only link by email when `profile.emailVerified` is `true`. Anyone can add
your user's address to an account at some provider without proving they own
it; linking on that would let them sign in as your user.

| Provider | `emailVerified` |
|---|---|
| Google, Apple, LinkedIn, `oidc()` | The ID token's `email_verified` claim |
| GitHub | `true`: the email is the account's primary **verified** address, or `null` |
| Discord | Discord's `verified` flag |
| Microsoft | `false`, unless you add the optional `xms_edov` claim (see [Microsoft](#microsoft)) |
| Facebook | Always `false`: Facebook doesn't say |
| X | No email at all |

There's one more case. Your own sign-up may never have verified emails, so
someone can register your user's address with a password before the owner
ever signs up. When the owner later signs in with Google and you link by
verified email, the other person still has the password. If the existing
account's email was never verified, clear its password (and revoke its API
keys) when you link. The code `sc:auth --social` generates does this.

## Providers

Register the callback URL `APP_URL + /auth/<name>/callback` at each
provider, where `<name>` is the key you give it in `providers`.

| Provider | Factory | Where to register | Default scopes | `.env` |
|---|---|---|---|---|
| Google | `google()` | [Google Cloud console](https://console.cloud.google.com/apis/credentials) → OAuth client ID → Web application | `openid email profile` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| GitHub | `github()` | [Developer settings](https://github.com/settings/developers) → OAuth Apps | `read:user user:email` | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |
| Microsoft | `microsoft()` | [Microsoft Entra](https://entra.microsoft.com) → App registrations | `openid email profile` | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` |
| Apple | `apple()` | [Apple Developer](https://developer.apple.com/account/resources/identifiers/list/serviceId) → Services IDs, and a Sign in with Apple key | `name email` | `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` |
| Facebook | `facebook()` | [Meta for Developers](https://developers.facebook.com/apps) → Facebook Login | `public_profile email` | `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` |
| X | `x()` | [X Developer Portal](https://developer.x.com/en/portal/dashboard) → User authentication settings | `users.read tweet.read` | `X_CLIENT_ID`, `X_CLIENT_SECRET` |
| Discord | `discord()` | [Discord Developer Portal](https://discord.com/developers/applications) → OAuth2 | `identify email` | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` |
| LinkedIn | `linkedin()` | [LinkedIn Developers](https://www.linkedin.com/developers/apps) → Sign In with LinkedIn using OpenID Connect | `openid profile email` | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` |

```ts [src/app.ts]
import { apple, github, google, microsoft } from "@meghjs/oauth";

app.useOAuth({
  providers: {
    google: google(),
    github: github(),
    microsoft: microsoft({ tenant: "common" }),
    apple: apple(),
  },
});
```

Every factory takes `clientId` and `clientSecret` (instead of `.env`),
`scopes`, `authorizeParams` (extra query parameters, e.g.
`{ prompt: "select_account" }`), `pkce`, and `audiences` (for
[mobile apps](#mobile-apps)). OpenID providers (Google, Microsoft, Apple,
LinkedIn) always get `openid`, a nonce, and a verified ID token.

### Google

```ts
google({ hostedDomain: "example.com" }); // only accounts of one Google Workspace
```

`hostedDomain` is checked on the verified ID token's `hd` claim, not just
sent to Google, so it can't be bypassed by editing the URL.

### GitHub

```ts
github({ enterpriseUrl: "https://github.example.com" }); // GitHub Enterprise Server
```

The email is the account's primary verified address from `/user/emails`,
or `null` when there's none. A GitHub App works too: give it the same
callback URL.

### Microsoft

```ts
microsoft({ tenant: "common" });        // work, school and personal accounts (default)
microsoft({ tenant: "organizations" }); // work and school accounts only
microsoft({ tenant: "consumers" });     // personal accounts only
microsoft({ tenant: "<tenant-id>" });   // one organization only
```

The ID token's issuer must name the tenant the token came from, and with a
tenant ID only that tenant is accepted.

An Entra account's email is set by its organization's admin, not verified
by Microsoft, so `emailVerified` is `false`. Linking Microsoft accounts to
existing users by that email is the "nOAuth" attack: an admin of any tenant
could sign in as your users. In the app registration, under Token
configuration, add the optional claim `xms_edov`; when Microsoft reports the
domain as verified, `emailVerified` becomes `true`.

### Apple

Sign in with Apple needs a Services ID (the client ID, e.g.
`com.example.web`), your team ID, and a Sign in with Apple key (its key ID
and the `.p8` file). The client secret is a short-lived JWT signed with that
key; it's made and renewed for you.

```sh [.env]
APPLE_CLIENT_ID=com.example.web
APPLE_TEAM_ID=ABCDE12345
APPLE_KEY_ID=XYZ987WVU6
APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIGT...\n-----END PRIVATE KEY-----"
```

Apple POSTs the callback (`response_mode=form_post`), so add a POST route
next to the GET one:

```ts
@Post("/:provider/callback")
postCallback(@Param("provider") provider: string, @Session() session: MeghSession) {
  return this.callback(provider, session);
}
```

With [`app.useCsrf()`](/production/security#turn-on-csrf-protection), add
`@SkipCsrf()` to this route: Apple can't send your token, and the callback
checks its own `state`.

The form body is parsed for you. The sign-in cookie for Apple is
`SameSite=None; Secure`, because a cross-site POST doesn't carry `Lax`
cookies, so the app must be served over https (localhost is fine while
developing). Apple sends the person's name only on their **first** sign-in:
save it then. Apple doesn't allow `localhost` as a callback URL; use a
tunnel such as `cloudflared` or `ngrok` to test it.

### Facebook

```ts
facebook({ graphVersion: "v24.0" }); // the Graph API version, the default
```

Requests are signed with `appsecret_proof`. Facebook doesn't say whether an
email is verified, so never link by it.

### X

X has no email to share. Users who sign up with X need another way to be
found again, which `(provider, id)` gives you.

### Any OpenID Connect provider

Keycloak, Auth0, Okta, Authentik, Zitadel, Cognito and others: give the
issuer, and the endpoints and keys come from its discovery document
(`/.well-known/openid-configuration`).

```ts
import { oidc } from "@meghjs/oauth";

app.useOAuth({
  providers: {
    keycloak: oidc({
      displayName: "Keycloak",
      issuer: "https://id.example.com/realms/app",
      clientId: process.env.KEYCLOAK_CLIENT_ID,
      clientSecret: process.env.KEYCLOAK_CLIENT_SECRET,
      // Optional: refuse accounts. A string is shown to the visitor.
      checkClaims: (claims) =>
        (claims.groups as string[] | undefined)?.includes("staff") ? undefined : "Staff only.",
    }),
  },
});
```

The profile comes from the ID token's standard claims (`sub`, `email`,
`email_verified`, `name`, `preferred_username`, `picture`), with the
userinfo endpoint filling in what's missing.

### Any OAuth 2.0 provider

For a provider without OpenID Connect, give its endpoints and say how to
read the profile:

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
        const user = await http.getJson<Record<string, unknown>>("https://git.example.com/api/v1/user");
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

`http.getJson()` sends the access token, with the same timeout and checks
as every other request.

## Single-page apps

A frontend on its own origin (React, Vue, Angular, a Next.js or Nuxt app)
can't share the API's session, and tokens must never travel in a URL:
browser history, server logs and `Referer` headers keep URLs. So the
callback hands the frontend a **one-time code** instead, and the frontend
POSTs it back for a JWT.

```text
SPA ──▶ GET  /auth/github?returnTo=https://app.example.com/auth/done&codeChallenge=…
     ◀── 302 github.com … (the visitor signs in) … GET /auth/github/callback
     ◀── 302 https://app.example.com/auth/done?code=Xy7…
SPA ──▶ POST /auth/social/exchange { code, codeVerifier }
     ◀── { access_token, … }
```

```ts [src/app.ts]
app.useOAuth({
  providers: { github: github() },
  // Origins returnTo may point at, besides this API's own paths.
  allowedReturnOrigins: ["https://app.example.com"],
});
```

```ts [src/controllers/social-auth.controller.ts]
@Get("/:provider")
signIn(
  @Param("provider") provider: string,
  @Query("returnTo", { required: false }) returnTo?: string,
  @Query("codeChallenge", { required: false }) codeChallenge?: string,
) {
  return this.oauth.redirect(provider, { returnTo, codeChallenge });
}

@Get("/:provider/callback")
async callback(@Param("provider") provider: string) {
  const { profile, returnTo, codeChallenge } = await this.oauth.callback(provider);
  const user = await this.social.findOrCreate(profile);
  const code = await this.oauth.issueCode({ userId: user.id }, { codeChallenge });
  // returnTo may be on allowedReturnOrigins; Megh already checked it.
  return Results.Redirect(`${returnTo ?? "/"}?code=${code}`, { allowExternal: true });
}

@Post("/social/exchange")
@RateLimit({ max: 10, window: "1m" })
async exchange(@Body() body: { code?: string; codeVerifier?: string }) {
  const { userId } = await this.oauth.exchangeCode<{ userId: number }>(body.code, body);
  return this.auth.issueFor(userId); // the same answer as POST /auth/login
}
```

On the frontend, make a PKCE pair before sending the visitor off, and keep
the verifier in `sessionStorage`:

```ts [web/src/auth.ts]
const API = "https://api.example.com";

function base64url(bytes: ArrayBuffer | Uint8Array) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signInWith(provider: string) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem("pkce_verifier", verifier);
  const returnTo = `${location.origin}/auth/done`;
  location.href = `${API}/auth/${provider}?` + new URLSearchParams({ returnTo, codeChallenge: challenge });
}

// On /auth/done:
export async function finishSignIn() {
  const code = new URLSearchParams(location.search).get("code");
  history.replaceState(null, "", location.pathname); // drop the code from the address bar
  const res = await fetch(`${API}/auth/social/exchange`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, codeVerifier: sessionStorage.getItem("pkce_verifier") }),
  });
  sessionStorage.removeItem("pkce_verifier");
  if (!res.ok) throw new Error((await res.json()).message);
  return res.json(); // { access_token, user, ... }
}
```

What protects the code:

- It's random (256 bits), works **once**, and lasts 60 seconds
  (`codeTtl`). Only its SHA-256 hash is stored.
- With `codeChallenge`, the code is bound to the frontend's PKCE verifier,
  which never leaves the browser tab. A code copied from the URL is useless
  without it, and a wrong verifier uses the code up.
- `returnTo` must be a path on the API's site or a URL on one of
  `allowedReturnOrigins`, matched exactly (scheme, host and port), so the
  code can't be sent anywhere else.

Codes live in the process's memory. With more than one instance behind a
load balancer, the exchange may land on another one, so share them in Redis
(6.2 or later):

```ts
import { createClient } from "@redis/client";
import { RedisCodeStore } from "@meghjs/oauth";

const redis = await createClient({ url: process.env.REDIS_URL }).connect();
app.useOAuth({ providers, codeStore: new RedisCodeStore(redis) });
```

Any object with `set(key, value, ttlMs)` and `take(key)` (read and delete in
one step) works as a `codeStore`.

## Mobile apps

A native app signs in with the provider's own SDK (Google Sign-In, Sign in
with Apple, the Facebook SDK) and posts what it got to your API, which
answers with your own token:

```ts [src/controllers/social-auth.controller.ts]
@Post("/:provider/token")
@RateLimit({ max: 10, window: "1m" }) // anyone can post here
async token(
  @Param("provider") provider: string,
  @Body() body: { idToken?: string; accessToken?: string; nonce?: string },
) {
  const profile = await this.oauth.verifyToken(provider, body);
  return this.auth.issue(await this.social.findOrCreate(profile));
}
```

- **Google, Apple, Microsoft, LinkedIn, `oidc()`:** post the `idToken`. It's
  verified exactly like the browser flow's. Your iOS and Android apps have
  client IDs of their own (Apple: the app's bundle ID), so list them in the
  provider's `audiences`; the browser flow keeps accepting only the web
  client ID.

  ```ts
  google({ audiences: [process.env.GOOGLE_IOS_CLIENT_ID!, process.env.GOOGLE_ANDROID_CLIENT_ID!] });
  apple({ audiences: ["com.example.ios"] });
  ```

  If the app passed a nonce to the SDK, post it too and it's checked.

- **GitHub, Facebook, Discord:** post the `accessToken`. The provider is
  asked first whether the token was issued to **your** app (GitHub's token
  check, Facebook's `debug_token`, Discord's `/oauth2/@me`). Without that, a
  token a visitor gave any other app could be replayed to sign in to yours.

- **X:** there's no way to ask X which app a token belongs to, so
  `verifyToken()` refuses it.

Anyone can post to this route, so give it a
[rate limit](/production/security#add-rate-limits) of its own, as above.
`@RateLimit()` works without `useRateLimit()`.

## Errors

A failed sign-in throws `OAuthException`, an `UnauthorizedException` (401) whose
message is safe to show the visitor. Branch on its `reason`:

| `reason` | When |
|---|---|
| `denied` | The visitor clicked Cancel, or `checkClaims` / `hostedDomain` turned the account away |
| `provider_error` | The provider answered the callback with another error |
| `state_missing` | No sign-in cookie: it expired (10 minutes) or the sign-in started in another browser |
| `state_mismatch` | The callback's `state` doesn't match this browser's sign-in |
| `code_missing` | The callback has no `code` |
| `token_exchange_failed` | The provider refused the code |
| `id_token_invalid` | The ID token failed a check (signature, issuer, audience, expiry, nonce) |
| `profile_failed` | The profile couldn't be read |
| `provider_unreachable` | The provider timed out or answered with something that isn't JSON |
| `code_invalid` | `exchangeCode()`: unknown, used, expired, or the verifier doesn't match |
| `access_token_invalid` | `verifyToken()`: the token isn't for this app, or the provider refused it |

`error.detail` says more, for your logs. It never contains tokens or codes.

```ts
catch (error) {
  if (error instanceof OAuthException) {
    this.logger.warn({ reason: error.reason, provider: error.provider, detail: error.detail }, "sign-in failed");
    session.flash("error", error.message);
    return Results.Redirect("/login");
  }
  throw error;
}
```

An unknown provider name (`/auth/myspace`) is a 404.

## Options

```ts
app.useOAuth({
  providers: { github: github() },
  baseUrl: "https://example.com",
  callbackPath: "/auth/:provider/callback",
  allowedReturnOrigins: ["https://app.example.com"],
});
```

| Option | Default | |
|---|---|---|
| `providers` | | `{ name: provider }`. The name is the `:provider` in the URLs: lowercase letters, digits, `-` and `_` |
| `baseUrl` | `APP_URL` | The app's public URL; callback URLs are built from it |
| `callbackPath` | `/auth/:provider/callback` | The path you register at each provider |
| `secret` | `OAUTH_SECRET`, then `SESSION_SECRET` | Seals the sign-in cookie; 32+ characters. An array rotates keys: the first seals, all of them open |
| `stateMaxAge` | `600` | Seconds a visitor has to finish signing in |
| `timeoutMs` | `10000` | Timeout of each request to a provider |
| `allowedReturnOrigins` | `[]` | Other origins `returnTo` may point at |
| `codeStore` | memory | Where one-time codes live: `RedisCodeStore` or your own |
| `codeTtl` | `60` | Seconds a one-time code lasts, at most 600 |

`OAuthManager`, injected into your controllers, has:

| Method | Returns |
|---|---|
| `redirect(provider, { returnTo?, scopes?, params?, codeChallenge? })` | A redirect to the provider |
| `callback(provider)` | `{ profile, tokens, returnTo?, codeChallenge? }` |
| `issueCode(payload, { codeChallenge? })` | A one-time code for a single-page app |
| `exchangeCode(code, { codeVerifier? })` | The payload given to `issueCode()` |
| `verifyToken(provider, { idToken?, accessToken?, nonce? })` | The profile, for a mobile app |
| `providers()` / `has(name)` | The configured provider names |

::: tip Under a global prefix
The callback URL is built from `APP_URL` and `callbackPath`, not from your
routes. If the app calls `app.setGlobalPrefix("/api")`, its routes move to
`/api/auth/...`, so set `callbackPath: "/api/auth/:provider/callback"` and
register that URL at the providers. `sc:auth --social` does this for you.
:::

`scopes` adds scopes for one sign-in, such as asking for `repo` only when a
user connects their repositories.

## Security

What `@meghjs/oauth` checks, so you don't have to:

- **State and PKCE.** Each sign-in gets a random `state`, a PKCE `S256`
  verifier and, for OpenID providers, a nonce. They're kept in a cookie
  encrypted with AES-256-GCM, `HttpOnly`, bound to the provider, lasting 10
  minutes, and cleared on the callback. A callback that comes back to
  another browser, with another state, or late, is refused, which stops
  login CSRF.
- **Fixed callback URL.** Built from `APP_URL`, never from the request's
  `Host` header.
- **No open redirects.** `returnTo` is kept only when it's a path on your
  site or a URL on `allowedReturnOrigins`. `Results.Redirect` needs
  `{ allowExternal: true }` to follow the second kind.
- **https only.** Provider URLs, discovery and keys are fetched over https
  (localhost excepted), without following redirects, with a timeout.
- **ID tokens** are verified against the provider's published keys: RSA,
  RSA-PSS or ECDSA only (never `none` or HMAC), RSA keys of 2048 bits or
  more, the exact issuer, your app as the audience (and `azp` when there are
  several), not expired or not yet valid (60 seconds of clock skew), and the
  nonce this browser's sign-in sent. A rotated key is fetched again, at most
  every 30 seconds.
- **Tokens never in URLs.** Single-page apps get a one-time code instead.
- **Mobile tokens are checked for audience.** A token issued to another app
  is refused.

What's left to your app:

- **Link accounts by verified email only**, as in [Linking accounts](#linking-accounts).
- **Call `session.regenerate()` on sign-in** in server-rendered apps.
- **Rate-limit** the mobile token route.
- **Keep the secrets secret:** `OAUTH_SECRET` / `SESSION_SECRET`, the
  client secrets and Apple's `.p8` key stay out of version control.

## Generate it

[`megh sc:auth --social google,github`](/cli/scaffold/auth#social-sign-in)
writes all of the above into your app: a `social_accounts` table, the
linking rules, the routes for browsers, single-page apps and mobile apps,
and the `.env` keys.

If your app turns off plugin autoloading, register the plugin yourself:

```ts
import { Megh } from "@meghjs/core";
import { oauthPlugin } from "@meghjs/oauth";

const app = Megh.createApplication({ autoloadPlugins: false, plugins: [oauthPlugin] });
```

# @meghjs/oauth

Sign in with OAuth 2.0 and OpenID Connect providers in a
[Megh](https://meghjs.github.io) app.
It's a Megh plugin: install it and `app.useOAuth()` appears.

> **Experimental.** The API may change before 1.0. GitHub, Google, any
> OpenID Connect provider and any OAuth 2.0 provider are in; Microsoft,
> Apple, LinkedIn, Facebook, X and Discord are coming.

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

## Options

| Option | Default | |
|---|---|---|
| `providers` | | `{ name: provider }`; the name is used in the URLs |
| `baseUrl` | `APP_URL` | The app's public URL |
| `callbackPath` | `/auth/:provider/callback` | Register this at each provider |
| `secret` | `OAUTH_SECRET`, then `SESSION_SECRET` | 32+ characters; an array rotates |
| `stateMaxAge` | `600` | Seconds a visitor has to finish signing in |
| `timeoutMs` | `10000` | Per request to the provider |

If your app turns off plugin autoloading, register the plugin yourself:

```ts
import { oauthPlugin } from "@meghjs/oauth";

const app = Megh.createApplication({ autoloadPlugins: false, plugins: [oauthPlugin] });
```

## License

MIT

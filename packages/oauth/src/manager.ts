import type { FastifyRequest } from "fastify";
import {
  BadRequestException,
  NotFoundException,
  Results,
  SystemUseError,
  createContextKey,
  requestContext,
  type RedirectResult,
} from "./core";
import { codeKey } from "./codes";
import { readCookie, serializeCookie } from "./cookie";
import { pkceChallenge, randomToken, safeEqual, seal, unseal } from "./crypto";
import { OAuthError } from "./errors";
import { requestJson, type HttpSettings } from "./http";
import { IdTokenError, JwksCache, discover, verifyIdToken } from "./oidc";
import type { ResolvedOptions, ResolvedProvider } from "./options";
import type {
  MobileTokens,
  OAuthCallbackResult,
  OAuthProfile,
  OAuthTokens,
  ProviderHttp,
} from "./types";

/** What the sealed cookie holds between the redirect and the callback. */
interface PendingSignIn {
  /** Format version. */
  v: 1;
  state: string;
  verifier?: string;
  /** OpenID Connect: the nonce the ID token must carry. */
  nonce?: string;
  returnTo?: string;
  /** The SPA's PKCE challenge for the one-time code. */
  codeChallenge?: string;
  /** Expiry, in ms since the epoch. */
  exp: number;
}

/** @internal The current request, set by the plugin's onRequest hook. */
export const OAUTH_REQUEST =
  createContextKey<FastifyRequest>("megh:oauth:request");

/** @internal Set-Cookie values to add to the current response. */
export const pendingCookies = new WeakMap<FastifyRequest, string[]>();

/** A provider's endpoints, given or discovered. */
interface Endpoints {
  authorizeUrl: string;
  tokenUrl: string;
  jwksUri?: string;
  userinfoUrl?: string;
}

export interface RedirectOptions {
  /**
   * Where to go after signing in: a path on this site (`/dashboard`), or a
   * URL on one of `allowedReturnOrigins`. Anything else, like
   * `https://evil.example` or `//evil.example`, is dropped, so it can't
   * become an open redirect.
   */
  returnTo?: string;
  /**
   * A single-page app's PKCE challenge (`S256`, base64url): the app keeps
   * the verifier and must show it to `exchangeCode()`, so a one-time code
   * that leaks from a URL is useless to anyone else.
   */
  codeChallenge?: string;
  /** Replace the provider's scopes for this sign-in. */
  scopes?: string[];
  /** Extra query parameters, such as `{ prompt: "consent" }`. */
  params?: Record<string, string>;
}

/**
 * Sends visitors to a provider and reads who they are when they come back.
 * Inject it in a controller once `app.useOAuth()` is on.
 *
 * ```ts
 * @Controller("/auth")
 * class OAuthController {
 *   constructor(private oauth: OAuthManager) {}
 *
 *   @Get("/:provider")
 *   signIn(@Param("provider") provider: string) {
 *     return this.oauth.redirect(provider);
 *   }
 *
 *   @Get("/:provider/callback")
 *   async callback(@Param("provider") provider: string) {
 *     const { profile } = await this.oauth.callback(provider);
 *     // find or create the user by (profile.provider, profile.id), then log in
 *   }
 * }
 * ```
 */
export class OAuthManager {
  /** @internal Built by `app.useOAuth()`. */
  constructor(private readonly options: ResolvedOptions) {}

  private readonly endpointCache = new Map<string, Promise<Endpoints>>();
  private readonly jwksCache = new Map<string, JwksCache>();

  /** The configured provider names. */
  providers(): string[] {
    return [...this.options.providers.keys()];
  }

  /** Whether `name` is a configured provider. */
  has(name: string): boolean {
    return this.options.providers.has(name);
  }

  /**
   * Start signing in: a redirect to the provider, plus the cookie that lets
   * the callback check the visitor came back from the same browser.
   */
  async redirect(
    providerName: string,
    options: RedirectOptions = {},
  ): Promise<RedirectResult> {
    const provider = this.provider(providerName);
    const request = currentRequest("redirect");
    const endpoints = await this.endpoints(provider);

    const pending: PendingSignIn = {
      v: 1,
      state: randomToken(),
      exp: Date.now() + this.options.stateMaxAge * 1000,
    };
    if (provider.pkce !== false) pending.verifier = randomToken();
    if (provider.oidc) pending.nonce = randomToken();
    const returnTo = returnTarget(options.returnTo, this.options.returnOrigins);
    if (returnTo) pending.returnTo = returnTo;
    if (options.codeChallenge !== undefined) {
      if (!CHALLENGE.test(options.codeChallenge)) {
        throw new BadRequestException(
          "codeChallenge must be a base64url S256 challenge (43 characters).",
        );
      }
      pending.codeChallenge = options.codeChallenge;
    }

    const url = new URL(endpoints.authorizeUrl);
    let scopes = options.scopes ?? provider.scopes;
    if (provider.oidc && !scopes.includes("openid"))
      scopes = ["openid", ...scopes];
    const params: Record<string, string> = {
      ...provider.authorizeParams,
      ...options.params,
      response_type: "code",
      client_id: provider.clientId,
      redirect_uri: provider.redirectUri,
      state: pending.state,
    };
    if (scopes.length)
      params.scope = scopes.join(provider.scopeSeparator ?? " ");
    if (pending.verifier) {
      params.code_challenge = pkceChallenge(pending.verifier);
      params.code_challenge_method = "S256";
    }
    if (pending.nonce) params.nonce = pending.nonce;
    if (provider.responseMode === "form_post")
      params.response_mode = "form_post";
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }

    addCookie(
      request,
      serializeCookie(
        provider.cookieName,
        seal(pending, this.options.secrets[0], provider.name),
        {
          maxAge: this.options.stateMaxAge,
          secure: provider.secure,
          // A form_post callback is a cross-site POST: Lax cookies aren't sent.
          sameSite: provider.responseMode === "form_post" ? "none" : "lax",
        },
      ),
    );
    return Results.Redirect(url.toString(), 302);
  }

  /**
   * Finish signing in: check the state, exchange the code, and read the
   * profile. Throws `OAuthError` (a 401) when anything doesn't check out.
   * The state cookie is cleared either way, so a callback can't be replayed.
   */
  async callback(providerName: string): Promise<OAuthCallbackResult> {
    const provider = this.provider(providerName);
    const request = currentRequest("callback");
    const name = provider.name;

    // Single use: clear the cookie on every outcome.
    addCookie(
      request,
      serializeCookie(provider.cookieName, "", {
        maxAge: 0,
        secure: provider.secure,
        sameSite: provider.responseMode === "form_post" ? "none" : "lax",
      }),
    );

    const params = callbackParams(request);
    if (typeof params.error === "string") {
      const code = /^[a-z_]{1,64}$/.test(params.error) ? params.error : "error";
      throw code === "access_denied"
        ? new OAuthError(
            "denied",
            name,
            `Sign-in with ${provider.displayName} was cancelled.`,
          )
        : new OAuthError(
            "provider_error",
            name,
            `${provider.displayName} couldn't sign you in (${code}).`,
          );
    }

    const raw = readCookie(request.headers.cookie, provider.cookieName);
    const pending = raw
      ? unseal<PendingSignIn>(raw, this.options.secrets, name)
      : null;
    if (!pending || pending.v !== 1 || !(pending.exp > Date.now())) {
      throw new OAuthError(
        "state_missing",
        name,
        "This sign-in expired or was started in another browser. Please try again.",
      );
    }
    if (
      typeof params.state !== "string" ||
      !safeEqual(params.state, pending.state)
    ) {
      throw new OAuthError(
        "state_mismatch",
        name,
        "This sign-in doesn't match the one this browser started. Please try again.",
      );
    }
    if (typeof params.code !== "string" || params.code === "") {
      throw new OAuthError(
        "code_missing",
        name,
        `${provider.displayName} didn't send an authorization code.`,
      );
    }

    const endpoints = await this.endpoints(provider);
    const tokens = await this.exchange(
      provider,
      endpoints.tokenUrl,
      params.code,
      pending.verifier,
    );
    if (provider.oidc) {
      tokens.idTokenClaims = await this.verifyIdToken(
        provider,
        endpoints,
        tokens,
        pending.nonce,
      );
    }
    const profile = await provider.profile(
      tokens,
      this.http(provider, tokens, endpoints),
      {
        params,
        clientId: provider.clientId,
        clientSecret: secretOf(provider),
      },
    );
    if (typeof profile?.id !== "string" || profile.id === "") {
      throw new OAuthError(
        "profile_failed",
        name,
        `${provider.displayName} didn't return an account ID.`,
      );
    }
    return {
      profile: { ...profile, provider: name },
      tokens,
      returnTo: pending.returnTo,
      codeChallenge: pending.codeChallenge,
    };
  }

  /**
   * A one-time code for a single-page app, carrying `payload` (such as
   * `{ userId }`). Send the browser to your frontend with it; the frontend
   * POSTs it back to a route that calls `exchangeCode()` and answers with a
   * session or JWT. Codes last `codeTtl` (60 s) and work once.
   *
   * Pass the `codeChallenge` from `callback()` to bind the code to the
   * SPA's PKCE verifier.
   */
  async issueCode(
    payload: unknown,
    options: { codeChallenge?: string } = {},
  ): Promise<string> {
    if (
      options.codeChallenge !== undefined &&
      !CHALLENGE.test(options.codeChallenge)
    ) {
      throw new SystemUseError(
        "[Megh OAuth] issueCode() codeChallenge must be a base64url S256 challenge.",
      );
    }
    const code = randomToken();
    const value = JSON.stringify({
      p: payload ?? null,
      c: options.codeChallenge,
    });
    await this.options.codeStore.set(
      codeKey(code),
      value,
      this.options.codeTtlMs,
    );
    return code;
  }

  /**
   * Trade a one-time code for the payload given to `issueCode()`. The code
   * is used up even when the verifier is wrong, so it can't be guessed at.
   * Throws `OAuthError` (`code_invalid`, 401) otherwise.
   */
  async exchangeCode<T = unknown>(
    code: unknown,
    options: { codeVerifier?: string } = {},
  ): Promise<T> {
    const refuse = () =>
      new OAuthError(
        "code_invalid",
        "",
        "This sign-in link has expired or was already used. Please sign in again.",
      );
    if (typeof code !== "string" || !/^[A-Za-z0-9_-]{20,128}$/.test(code))
      throw refuse();
    const raw = await this.options.codeStore.take(codeKey(code));
    if (raw === null) throw refuse();
    const stored = JSON.parse(raw) as { p: T; c?: string };
    if (stored.c !== undefined) {
      const verifier = options.codeVerifier;
      if (
        typeof verifier !== "string" ||
        !safeEqual(pkceChallenge(verifier), stored.c)
      ) {
        throw refuse();
      }
    }
    return stored.p;
  }

  /**
   * Sign in a mobile app's user from the token its provider SDK returned.
   * - OpenID providers (Google, Apple, Microsoft, LinkedIn, `oidc()`): pass
   *   `idToken`. It's verified like the redirect flow's, accepting the
   *   provider's `audiences` (your iOS/Android client IDs) as well.
   * - GitHub, Facebook, Discord: pass `accessToken`. The provider is asked
   *   whether it was issued to this app first; a token from another app
   *   is refused.
   *
   * Put this route behind a rate limit: anyone can post tokens to it.
   */
  async verifyToken(
    providerName: string,
    input: MobileTokens,
  ): Promise<OAuthProfile> {
    const provider = this.provider(providerName);
    const name = provider.name;
    const endpoints = await this.endpoints(provider);
    const tokens: OAuthTokens = {
      accessToken:
        typeof input.accessToken === "string" ? input.accessToken : "",
      tokenType: "bearer",
      idToken: typeof input.idToken === "string" ? input.idToken : undefined,
      raw: {},
    };

    if (provider.oidc) {
      tokens.idTokenClaims = await this.verifyIdToken(
        provider,
        endpoints,
        tokens,
        typeof input.nonce === "string" ? input.nonce : undefined,
        true,
      );
    } else {
      if (!provider.verifyAccessToken) {
        throw new SystemUseError(
          `[Megh OAuth] ${provider.displayName} can't verify tokens from mobile apps: there's no way to check a token was issued to this app.`,
        );
      }
      if (!tokens.accessToken) {
        throw new OAuthError(
          "access_token_invalid",
          name,
          `${provider.displayName} sign-in needs an access token.`,
        );
      }
      const settings = this.settings(provider);
      const reason = await provider.verifyAccessToken(tokens.accessToken, {
        clientId: provider.clientId,
        clientSecret: secretOf(provider),
        request: (url, init = {}) =>
          requestJson(
            url,
            {
              method: init.method ?? "GET",
              headers: init.headers,
              body: init.body,
            },
            settings,
            "access_token_invalid",
          ),
      });
      if (typeof reason === "string") {
        throw new OAuthError(
          "access_token_invalid",
          name,
          `${provider.displayName}'s sign-in couldn't be verified. Please try again.`,
          reason,
        );
      }
    }

    const profile = await provider.profile(
      tokens,
      this.http(provider, tokens, endpoints),
      {
        params: {},
        clientId: provider.clientId,
        clientSecret: secretOf(provider),
      },
    );
    if (typeof profile?.id !== "string" || profile.id === "") {
      throw new OAuthError(
        "profile_failed",
        name,
        `${provider.displayName} didn't return an account ID.`,
      );
    }
    return { ...profile, provider: name };
  }

  private provider(name: string): ResolvedProvider {
    const provider = this.options.providers.get(name);
    // A 404, like any unknown route: names come from the URL.
    if (!provider) {
      const reason = this.options.disabled.get(name);
      throw new NotFoundException(
        reason
          ? `This sign-in provider is off: ${reason}.`
          : "Unknown sign-in provider.",
      );
    }
    return provider;
  }

  private settings(provider: ResolvedProvider): HttpSettings {
    return {
      provider: provider.name,
      displayName: provider.displayName,
      timeoutMs: this.options.timeoutMs,
      headers: provider.headers,
    };
  }

  /** The endpoints: given, or read once from the issuer's discovery document. */
  private endpoints(provider: ResolvedProvider): Promise<Endpoints> {
    let pending = this.endpointCache.get(provider.name);
    if (pending) return pending;
    const oidc = provider.oidc;
    pending = (async (): Promise<Endpoints> => {
      if (
        provider.authorizeUrl &&
        provider.tokenUrl &&
        (!oidc || oidc.jwksUri)
      ) {
        return {
          authorizeUrl: provider.authorizeUrl,
          tokenUrl: provider.tokenUrl,
          jwksUri: oidc?.jwksUri,
          userinfoUrl: oidc?.userinfoUrl,
        };
      }
      try {
        const found = await discover(
          oidc!.issuer,
          this.settings(provider),
          provider.allowInsecure ?? false,
        );
        return {
          authorizeUrl: provider.authorizeUrl ?? found.authorizeUrl,
          tokenUrl: provider.tokenUrl ?? found.tokenUrl,
          jwksUri: oidc!.jwksUri ?? found.jwksUri,
          userinfoUrl: oidc!.userinfoUrl ?? found.userinfoUrl,
        };
      } catch (error) {
        if (error instanceof IdTokenError) {
          throw new OAuthError(
            "provider_unreachable",
            provider.name,
            `${provider.displayName} isn't available. Try again later.`,
            error.message,
          );
        }
        throw error;
      }
    })();
    // Try discovery again next time if it failed.
    pending.catch(() => this.endpointCache.delete(provider.name));
    this.endpointCache.set(provider.name, pending);
    return pending;
  }

  private async verifyIdToken(
    provider: ResolvedProvider,
    endpoints: Endpoints,
    tokens: OAuthTokens,
    nonce: string | undefined,
    mobile = false,
  ): Promise<Record<string, unknown>> {
    const oidc = provider.oidc!;
    const refuse = (detail: string) =>
      new OAuthError(
        "id_token_invalid",
        provider.name,
        `${provider.displayName}'s sign-in couldn't be verified. Please try again.`,
        detail,
      );
    if (!tokens.idToken) throw refuse("No id_token was given.");
    // The redirect flow always sends a nonce; native SDKs may not.
    if (!nonce && !mobile) throw refuse("The sign-in cookie carries no nonce.");
    if (!endpoints.jwksUri) throw refuse("The provider has no jwks_uri.");

    let keys = this.jwksCache.get(endpoints.jwksUri);
    if (!keys) {
      keys = new JwksCache(endpoints.jwksUri, this.settings(provider));
      this.jwksCache.set(endpoints.jwksUri, keys);
    }
    let claims: Record<string, unknown>;
    try {
      claims = await verifyIdToken(tokens.idToken, {
        keys,
        issuers: oidc.issuers ?? [oidc.issuer],
        // Mobile apps sign in with their own client IDs too.
        audiences: mobile
          ? [provider.clientId, ...(provider.audiences ?? [])]
          : [provider.clientId],
        nonce,
        algorithms: oidc.algorithms,
      });
    } catch (error) {
      if (error instanceof IdTokenError) throw refuse(error.message);
      throw error;
    }
    const reason = oidc.checkClaims?.(claims);
    if (typeof reason === "string") {
      throw new OAuthError("denied", provider.name, reason);
    }
    return claims;
  }

  private async exchange(
    provider: ResolvedProvider,
    tokenUrl: string,
    code: string,
    verifier: string | undefined,
  ): Promise<OAuthTokens> {
    const form = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: provider.redirectUri,
    });
    if (verifier) form.set("code_verifier", verifier);
    const headers: Record<string, string> = {
      "content-type": "application/x-www-form-urlencoded",
    };
    const clientSecret = secretOf(provider);
    if (provider.tokenAuth === "basic" && clientSecret) {
      // RFC 6749 §2.3.1: form-encode each part before base64.
      const id = encodeURIComponent(provider.clientId);
      const secret = encodeURIComponent(clientSecret);
      headers.authorization = `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
    } else {
      form.set("client_id", provider.clientId);
      if (clientSecret) form.set("client_secret", clientSecret);
    }

    const { status, body } = await requestJson(
      tokenUrl,
      { method: "POST", headers, body: form.toString() },
      this.settings(provider),
      "token_exchange_failed",
    );
    const accessToken = body.access_token;
    const tokenType =
      typeof body.token_type === "string" ? body.token_type : "bearer";
    if (
      status < 200 ||
      status > 299 ||
      body.error !== undefined ||
      typeof accessToken !== "string" ||
      accessToken === "" ||
      tokenType.toLowerCase() !== "bearer"
    ) {
      throw new OAuthError(
        "token_exchange_failed",
        provider.name,
        `${provider.displayName} didn't accept the sign-in. Please try again.`,
      );
    }
    const expiresIn = Number(body.expires_in);
    return {
      accessToken,
      tokenType,
      refreshToken:
        typeof body.refresh_token === "string" ? body.refresh_token : undefined,
      expiresIn:
        Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : undefined,
      scope: typeof body.scope === "string" ? body.scope : undefined,
      idToken: typeof body.id_token === "string" ? body.id_token : undefined,
      raw: body,
    };
  }

  private http(
    provider: ResolvedProvider,
    tokens: OAuthTokens,
    endpoints: Endpoints,
  ): ProviderHttp {
    const settings = this.settings(provider);
    const http: ProviderHttp = {
      userinfo: async () => {
        if (!endpoints.userinfoUrl || !tokens.accessToken) return null;
        const info = await http.getJson(endpoints.userinfoUrl);
        // OIDC Core §5.3.2: userinfo must be about the ID token's subject.
        const sub = tokens.idTokenClaims?.sub;
        if (sub !== undefined && info.sub !== sub) {
          throw new OAuthError(
            "profile_failed",
            provider.name,
            `${provider.displayName} returned someone else's profile.`,
            "userinfo sub doesn't match the ID token's sub",
          );
        }
        return info;
      },
      getJson: async <T>(
        url: string,
        options: { headers?: Record<string, string> } = {},
      ) => {
        const { status, body } = await requestJson(
          url,
          {
            method: "GET",
            headers: {
              ...options.headers,
              authorization: `Bearer ${tokens.accessToken}`,
            },
          },
          settings,
          "profile_failed",
        );
        if (status < 200 || status > 299) {
          throw new OAuthError(
            "profile_failed",
            provider.name,
            `${provider.displayName} didn't return your profile (HTTP ${status}).`,
          );
        }
        return body as T;
      },
    };
    return http;
  }
}

function secretOf(provider: ResolvedProvider): string | undefined {
  const secret = provider.clientSecret;
  return typeof secret === "function" ? secret(provider.clientId) : secret;
}

function currentRequest(method: string): FastifyRequest {
  const request = requestContext.get(OAUTH_REQUEST);
  if (!request) {
    throw new SystemUseError(
      `[Megh OAuth] oauth.${method}() works only while handling a request, after app.useOAuth().`,
    );
  }
  return request;
}

function addCookie(request: FastifyRequest, cookie: string) {
  const list = pendingCookies.get(request);
  if (list) list.push(cookie);
  else pendingCookies.set(request, [cookie]);
}

/** Callback parameters: the query, or the form body for `response_mode=form_post`. */
function callbackParams(request: FastifyRequest): Record<string, unknown> {
  const source =
    request.method === "POST" &&
    request.body &&
    typeof request.body === "object"
      ? request.body
      : request.query;
  return (source ?? {}) as Record<string, unknown>;
}

/** A PKCE S256 challenge: 32 bytes, base64url. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/**
 * `value` if it's a path on this site or a URL on one of `origins`, else
 * `undefined`.
 */
export function returnTarget(
  value: unknown,
  origins: ReadonlySet<string>,
): string | undefined {
  const path = sameSitePath(value);
  if (path) return path;
  if (typeof value !== "string" || origins.size === 0 || value.length > 2048)
    return undefined;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.username || url.password) return undefined;
  return origins.has(url.origin) ? url.toString() : undefined;
}

/** `value` if it's a path on this site, else `undefined`. */
export function sameSitePath(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  // Browsers treat "\" like "/", so "/\evil.com" is another host.
  if (value.includes("\\")) return undefined;
  // Control characters (tab, newline) are stripped by browsers too.
  if (/[\u0000-\u001f\u007f]/.test(value)) return undefined;
  return value;
}

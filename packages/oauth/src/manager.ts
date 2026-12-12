import type { FastifyRequest } from "fastify";
import {
  NotFoundException,
  Results,
  SystemUseError,
  createContextKey,
  requestContext,
  type RedirectResult,
} from "./core";
import { readCookie, serializeCookie } from "./cookie";
import { pkceChallenge, randomToken, safeEqual, seal, unseal } from "./crypto";
import { OAuthError } from "./errors";
import { requestJson, type HttpSettings } from "./http";
import { IdTokenError, JwksCache, discover, verifyIdToken } from "./oidc";
import type { ResolvedOptions, ResolvedProvider } from "./options";
import type { OAuthCallbackResult, OAuthTokens, ProviderHttp } from "./types";

/** What the sealed cookie holds between the redirect and the callback. */
interface PendingSignIn {
  /** Format version. */
  v: 1;
  state: string;
  verifier?: string;
  /** OpenID Connect: the nonce the ID token must carry. */
  nonce?: string;
  returnTo?: string;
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
   * Where to go after signing in. Only a path on this site is kept
   * (`/dashboard`); anything else, like `https://evil.example` or
   * `//evil.example`, is dropped, so it can't become an open redirect.
   */
  returnTo?: string;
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
    const returnTo = sameSitePath(options.returnTo);
    if (returnTo) pending.returnTo = returnTo;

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
    };
  }

  private provider(name: string): ResolvedProvider {
    const provider = this.options.providers.get(name);
    // A 404, like any unknown route: names come from the URL.
    if (!provider) throw new NotFoundException("Unknown sign-in provider.");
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
  ): Promise<Record<string, unknown>> {
    const oidc = provider.oidc!;
    const refuse = (detail: string) =>
      new OAuthError(
        "id_token_invalid",
        provider.name,
        `${provider.displayName}'s sign-in couldn't be verified. Please try again.`,
        detail,
      );
    if (!tokens.idToken) throw refuse("The token response has no id_token.");
    if (!nonce) throw refuse("The sign-in cookie carries no nonce.");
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
        audiences: [provider.clientId],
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
        if (!endpoints.userinfoUrl) return null;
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

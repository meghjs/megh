import { MemoryCodeStore, type OAuthCodeStore } from "./codes";
import { SystemUseError } from "./core";
import { assertSecureUrl } from "./http";
import type { OAuthProvider } from "./types";

export interface OAuthOptions {
  /** The providers, by the name used in routes: `{ github: github() }`. */
  providers: Record<string, OAuthProvider>;
  /**
   * The app's public URL, such as `https://example.com`. Callback URLs are
   * built from it, never from the request's Host header. Defaults to
   * `APP_URL`.
   */
  baseUrl?: string;
  /**
   * The callback path; `:provider` is replaced with the provider's name.
   * Register it at each provider. Default `/auth/:provider/callback`.
   */
  callbackPath?: string;
  /**
   * Encrypts the sign-in state cookie. At least 32 characters. Defaults to
   * `OAUTH_SECRET`, then `SESSION_SECRET`. Pass an array to rotate: the
   * first encrypts, all of them decrypt.
   */
  secret?: string | string[];
  /** How long a visitor has to finish signing in, in seconds. Default 600. */
  stateMaxAge?: number;
  /** Timeout for each request to a provider, in milliseconds. Default 10000. */
  timeoutMs?: number;
  /**
   * Origins `returnTo` may point at besides this site, such as a separate
   * frontend: `["https://app.example.com"]`. Each must be https (or
   * localhost). Anything else is dropped.
   */
  allowedReturnOrigins?: string[];
  /**
   * Where `issueCode()` keeps one-time codes. Default: this process's
   * memory. With several app instances, use a shared store
   * (`new RedisCodeStore(redis)`).
   */
  codeStore?: OAuthCodeStore;
  /** How long a one-time code lasts, in seconds. Default 60, at most 600. */
  codeTtl?: number;
}

export interface ResolvedProvider extends OAuthProvider {
  name: string;
  clientId: string;
  redirectUri: string;
  cookieName: string;
  secure: boolean;
}

export interface ResolvedOptions {
  providers: Map<string, ResolvedProvider>;
  /** Providers left off for want of keys (development and tests only), with the reason. */
  disabled: Map<string, string>;
  secrets: string[];
  stateMaxAge: number;
  timeoutMs: number;
  returnOrigins: Set<string>;
  codeStore: OAuthCodeStore;
  codeTtlMs: number;
}

const NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/**
 * Check the options once, at startup, so mistakes show before a visitor hits
 * them. With `allowUnconfigured`, a provider without its keys is left off
 * instead of stopping the app.
 */
export function resolveOptions(
  options: OAuthOptions,
  env: (key: string) => string | undefined,
  allowUnconfigured = false,
): ResolvedOptions {
  if (!options || typeof options !== "object" || !options.providers) {
    throw new SystemUseError(
      "[Megh OAuth] useOAuth() needs providers, e.g. app.useOAuth({ providers: { github: github() } }).",
    );
  }

  const given = options.secret ?? env("OAUTH_SECRET") ?? env("SESSION_SECRET");
  const secrets = (Array.isArray(given) ? given : [given]).filter(
    (s): s is string => typeof s === "string" && s !== "",
  );
  if (secrets.length === 0) {
    throw new SystemUseError(
      "[Megh OAuth] useOAuth() needs a secret to encrypt the sign-in cookie: pass { secret } or set OAUTH_SECRET (or SESSION_SECRET).",
    );
  }
  if (secrets.some((s) => s.length < 32)) {
    throw new SystemUseError(
      "[Megh OAuth] The OAuth secret must be at least 32 characters. Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64url'))\"",
    );
  }

  const baseUrl = options.baseUrl ?? env("APP_URL");
  if (!baseUrl) {
    throw new SystemUseError(
      "[Megh OAuth] useOAuth() needs the app's public URL to build callback URLs: pass { baseUrl } or set APP_URL.",
    );
  }
  const base = assertSecureUrl(baseUrl, "baseUrl (APP_URL)", true);
  const callbackPath = options.callbackPath ?? "/auth/:provider/callback";
  if (!callbackPath.startsWith("/") || !callbackPath.includes(":provider")) {
    throw new SystemUseError(
      `[Megh OAuth] callbackPath must start with "/" and contain ":provider"; got ${JSON.stringify(callbackPath)}.`,
    );
  }

  const providers = new Map<string, ResolvedProvider>();
  const disabled = new Map<string, string>();
  for (const [name, provider] of Object.entries(options.providers)) {
    if (!NAME.test(name)) {
      throw new SystemUseError(
        `[Megh OAuth] Provider name ${JSON.stringify(name)} must be lowercase letters, digits, "-" or "_".`,
      );
    }
    if (!provider || typeof provider.profile !== "function") {
      throw new SystemUseError(
        `[Megh OAuth] providers.${name} isn't a provider. Use a factory: github(), google(), oauth2({ ... }).`,
      );
    }
    const clientId =
      provider.clientId ??
      (provider.env?.clientId && env(provider.env.clientId));
    const clientSecret =
      provider.clientSecret ??
      (provider.env?.clientSecret && env(provider.env.clientSecret));
    if (provider.unconfigured || !clientId) {
      const reason =
        provider.unconfigured ??
        `providers.${name} has no client ID: pass { clientId }${provider.env?.clientId ? ` or set ${provider.env.clientId}` : ""}`;
      if (!allowUnconfigured) {
        throw new SystemUseError(`[Megh OAuth] ${reason}.`);
      }
      disabled.set(name, reason);
      continue;
    }
    const urls: [string, string | undefined][] = [
      ["authorizeUrl", provider.authorizeUrl],
      ["tokenUrl", provider.tokenUrl],
      ["oidc.issuer", provider.oidc?.issuer],
      ["oidc.jwksUri", provider.oidc?.jwksUri],
      ["oidc.userinfoUrl", provider.oidc?.userinfoUrl],
    ];
    for (const [key, url] of urls) {
      if (url !== undefined)
        assertSecureUrl(
          url,
          `providers.${name} ${key}`,
          provider.allowInsecure,
        );
    }
    // Without an issuer to discover them from, the endpoints must be given.
    if (!provider.oidc && (!provider.authorizeUrl || !provider.tokenUrl)) {
      throw new SystemUseError(
        `[Megh OAuth] providers.${name} needs authorizeUrl and tokenUrl.`,
      );
    }

    // An app under a path (https://example.com/app) keeps it.
    const redirectUri =
      base.origin +
      base.pathname.replace(/\/+$/, "") +
      callbackPath.replace(":provider", name);

    providers.set(name, {
      ...provider,
      name,
      clientId,
      clientSecret: clientSecret || undefined,
      redirectUri,
      cookieName: `megh_oauth_${name}`,
      secure: base.protocol === "https:",
    });
  }
  if (providers.size + disabled.size === 0) {
    throw new SystemUseError("[Megh OAuth] useOAuth() was given no providers.");
  }

  const stateMaxAge = options.stateMaxAge ?? 600;
  const timeoutMs = options.timeoutMs ?? 10_000;
  if (!(stateMaxAge > 0) || !(timeoutMs > 0)) {
    throw new SystemUseError(
      "[Megh OAuth] stateMaxAge and timeoutMs must be positive numbers.",
    );
  }
  const returnOrigins = new Set<string>();
  for (const origin of options.allowedReturnOrigins ?? []) {
    const url = assertSecureUrl(origin, "allowedReturnOrigins", true);
    if (url.origin !== origin.replace(/\/+$/, "")) {
      throw new SystemUseError(
        `[Megh OAuth] allowedReturnOrigins takes origins only (scheme, host and port), like "https://app.example.com"; got ${JSON.stringify(origin)}.`,
      );
    }
    returnOrigins.add(url.origin);
  }

  const codeTtl = options.codeTtl ?? 60;
  if (!(codeTtl > 0 && codeTtl <= 600)) {
    throw new SystemUseError(
      "[Megh OAuth] codeTtl is in seconds, more than 0 and at most 600.",
    );
  }
  const codeStore = options.codeStore ?? new MemoryCodeStore();
  if (
    typeof codeStore.set !== "function" ||
    typeof codeStore.take !== "function"
  ) {
    throw new SystemUseError(
      "[Megh OAuth] codeStore needs set(key, value, ttlMs) and take(key).",
    );
  }

  return {
    providers,
    disabled,
    secrets,
    stateMaxAge,
    timeoutMs,
    returnOrigins,
    codeStore,
    codeTtlMs: codeTtl * 1000,
  };
}

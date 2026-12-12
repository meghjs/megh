/**
 * OpenID Connect: discovery, the signing-key cache, and ID token
 * verification. Everything here runs on node:crypto.
 *
 * An ID token is accepted only when all of these hold:
 * - its algorithm is on the allow-list (asymmetric only: never `none`, never HMAC);
 * - a key from the provider's JWKS with that `kid`, key type and use verifies it;
 * - `iss` is the provider's issuer, exactly;
 * - `aud` contains the client ID (and, with several audiences, `azp` is the client ID);
 * - `exp` is in the future, `iat` isn't, and `nbf` has passed (60 s of clock skew);
 * - `nonce` is the one this browser's sign-in sent;
 * - `sub` is a non-empty string.
 */
import { constants, createPublicKey, verify, type KeyObject } from "crypto";
import { safeEqual } from "./crypto";
import { assertSecureUrl, requestJson, type HttpSettings } from "./http";

/** Asymmetric JWS algorithms an ID token may use. */
export const DEFAULT_ALGORITHMS = [
  "RS256",
  "RS384",
  "RS512",
  "PS256",
  "PS384",
  "PS512",
  "ES256",
  "ES384",
  "ES512",
] as const;

const CLOCK_SKEW_S = 60;
/** Don't refetch the JWKS for an unknown `kid` more often than this. */
const JWKS_REFETCH_MS = 30_000;

/** A reason an ID token was refused, for logs. Never shown to visitors. */
export class IdTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdTokenError";
  }
}

export interface DiscoveredEndpoints {
  issuer: string;
  authorizeUrl: string;
  tokenUrl: string;
  jwksUri: string;
  userinfoUrl?: string;
}

/**
 * Read `<issuer>/.well-known/openid-configuration` and check it: the
 * document's `issuer` must be the configured one exactly (OIDC Discovery
 * §4.3), and every endpoint must be https.
 */
export async function discover(
  issuer: string,
  settings: HttpSettings,
  allowInsecure: boolean,
): Promise<DiscoveredEndpoints> {
  const url = `${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`;
  const { status, body } = await requestJson(
    url,
    { method: "GET" },
    settings,
    "provider_unreachable",
  );
  if (status !== 200) {
    throw new IdTokenError(`Discovery at ${url} answered HTTP ${status}.`);
  }
  if (body.issuer !== issuer) {
    throw new IdTokenError(
      `Discovery at ${url} names issuer ${JSON.stringify(body.issuer)}, not ${JSON.stringify(issuer)}.`,
    );
  }
  const endpoint = (key: string, required: boolean): string | undefined => {
    const value = body[key];
    if (value === undefined && !required) return undefined;
    if (typeof value !== "string")
      throw new IdTokenError(`Discovery at ${url} has no ${key}.`);
    try {
      return assertSecureUrl(
        value,
        `Discovered ${key}`,
        allowInsecure,
      ).toString();
    } catch (error) {
      throw new IdTokenError((error as Error).message);
    }
  };
  return {
    issuer,
    authorizeUrl: endpoint("authorization_endpoint", true)!,
    tokenUrl: endpoint("token_endpoint", true)!,
    jwksUri: endpoint("jwks_uri", true)!,
    userinfoUrl: endpoint("userinfo_endpoint", false),
  };
}

interface Jwk {
  kty?: string;
  kid?: string;
  use?: string;
  alg?: string;
  crv?: string;
  [key: string]: unknown;
}

/** A provider's signing keys, cached, refetched when an unknown key appears. */
export class JwksCache {
  private keys: Jwk[] = [];
  private fetchedAt = 0;
  private inFlight?: Promise<void>;

  constructor(
    private readonly uri: string,
    private readonly settings: HttpSettings,
  ) {}

  /** Keys that may verify a token signed with `alg` and `kid`. */
  async candidates(alg: string, kid: string | undefined): Promise<KeyObject[]> {
    if (this.fetchedAt === 0) await this.refresh();
    let found = this.match(alg, kid);
    // An unknown kid usually means the provider rotated its keys.
    if (found.length === 0 && Date.now() - this.fetchedAt >= JWKS_REFETCH_MS) {
      await this.refresh();
      found = this.match(alg, kid);
    }
    return found.map(toKeyObject).filter((k): k is KeyObject => k !== null);
  }

  private match(alg: string, kid: string | undefined): Jwk[] {
    const matches = this.keys.filter(
      (k) =>
        (kid === undefined || k.kid === kid) &&
        (k.use === undefined || k.use === "sig") &&
        (k.alg === undefined || k.alg === alg) &&
        keyFitsAlgorithm(k, alg),
    );
    // Without a kid, only an unambiguous key is used.
    return kid === undefined && matches.length > 1 ? [] : matches;
  }

  private refresh(): Promise<void> {
    this.inFlight ??= (async () => {
      try {
        const { status, body } = await requestJson(
          this.uri,
          { method: "GET" },
          this.settings,
          "provider_unreachable",
        );
        if (status !== 200 || !Array.isArray(body.keys)) {
          throw new IdTokenError(`The JWKS at ${this.uri} has no keys.`);
        }
        this.keys = (body.keys as unknown[]).filter(
          (k): k is Jwk => !!k && typeof k === "object",
        );
        this.fetchedAt = Date.now();
      } finally {
        this.inFlight = undefined;
      }
    })();
    return this.inFlight;
  }
}

function keyFitsAlgorithm(key: Jwk, alg: string): boolean {
  if (alg.startsWith("RS") || alg.startsWith("PS")) return key.kty === "RSA";
  if (alg.startsWith("ES")) {
    const curve = { ES256: "P-256", ES384: "P-384", ES512: "P-521" }[alg];
    return key.kty === "EC" && key.crv === curve;
  }
  return false;
}

function toKeyObject(jwk: Jwk): KeyObject | null {
  try {
    // Only public members: a JWKS never needs to carry private ones.
    const { d: _d, p: _p, q: _q, dp: _dp, dq: _dq, qi: _qi, ...pub } = jwk;
    const key = createPublicKey({ key: pub as never, format: "jwk" });
    const bits = key.asymmetricKeyDetails?.modulusLength;
    if (key.asymmetricKeyType === "rsa" && (!bits || bits < 2048)) return null;
    return key;
  } catch {
    return null;
  }
}

function verifySignature(
  alg: string,
  data: Buffer,
  signature: Buffer,
  key: KeyObject,
): boolean {
  const bits = alg.slice(2);
  const hash = `sha${bits}`;
  try {
    if (alg.startsWith("RS")) return verify(hash, data, key, signature);
    if (alg.startsWith("PS")) {
      return verify(
        hash,
        data,
        {
          key,
          padding: constants.RSA_PKCS1_PSS_PADDING,
          saltLength: Number(bits) / 8,
        },
        signature,
      );
    }
    if (alg.startsWith("ES")) {
      return verify(hash, data, { key, dsaEncoding: "ieee-p1363" }, signature);
    }
  } catch {
    return false;
  }
  return false;
}

export interface VerifyIdTokenOptions {
  keys: Pick<JwksCache, "candidates">;
  /** Accepted `iss` values, or a check for per-account issuers. */
  issuers:
    | readonly string[]
    | ((iss: string, claims: Record<string, unknown>) => boolean);
  /** Accepted audiences: the client ID (several for mobile apps). */
  audiences: readonly string[];
  /** The nonce this sign-in sent, if any. */
  nonce?: string;
  algorithms?: readonly string[];
}

function decodePart(part: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    throw new IdTokenError("The ID token isn't valid JSON.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new IdTokenError("The ID token isn't a JSON object.");
  }
  return value as Record<string, unknown>;
}

/** Verify an ID token and return its claims. Throws `IdTokenError`. */
export async function verifyIdToken(
  token: string,
  options: VerifyIdTokenOptions,
): Promise<Record<string, unknown>> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]*$/.test(p))) {
    throw new IdTokenError("The ID token isn't a signed JWT.");
  }
  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]);

  const allowed = options.algorithms ?? DEFAULT_ALGORITHMS;
  const alg = header.alg;
  if (typeof alg !== "string" || !allowed.includes(alg)) {
    throw new IdTokenError(
      `The ID token's algorithm ${JSON.stringify(alg)} isn't allowed.`,
    );
  }
  if (header.crit !== undefined) {
    throw new IdTokenError("The ID token has critical header parameters.");
  }
  const kid = typeof header.kid === "string" ? header.kid : undefined;
  const keys = await options.keys.candidates(alg, kid);
  if (keys.length === 0) {
    throw new IdTokenError(
      `No signing key matches kid ${JSON.stringify(kid)}.`,
    );
  }
  const data = Buffer.from(`${parts[0]}.${parts[1]}`);
  const signature = Buffer.from(parts[2], "base64url");
  if (!keys.some((key) => verifySignature(alg, data, signature, key))) {
    throw new IdTokenError("The ID token's signature doesn't verify.");
  }

  const issuerOk =
    typeof claims.iss === "string" &&
    (typeof options.issuers === "function"
      ? options.issuers(claims.iss, claims) === true
      : options.issuers.includes(claims.iss));
  if (!issuerOk) {
    throw new IdTokenError(`Unexpected issuer ${JSON.stringify(claims.iss)}.`);
  }
  if (typeof claims.sub !== "string" || claims.sub === "") {
    throw new IdTokenError("The ID token has no subject.");
  }
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    !aud.some((a) => typeof a === "string" && options.audiences.includes(a))
  ) {
    throw new IdTokenError("The ID token wasn't issued for this app.");
  }
  if (aud.length > 1 || claims.azp !== undefined) {
    if (
      typeof claims.azp !== "string" ||
      !options.audiences.includes(claims.azp)
    ) {
      throw new IdTokenError("The ID token's authorized party isn't this app.");
    }
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_S <= now) {
    throw new IdTokenError("The ID token has expired.");
  }
  if (typeof claims.iat !== "number" || claims.iat - CLOCK_SKEW_S > now) {
    throw new IdTokenError("The ID token was issued in the future.");
  }
  if (claims.nbf !== undefined) {
    if (typeof claims.nbf !== "number" || claims.nbf - CLOCK_SKEW_S > now) {
      throw new IdTokenError("The ID token isn't valid yet.");
    }
  }
  if (options.nonce !== undefined) {
    if (
      typeof claims.nonce !== "string" ||
      !safeEqual(claims.nonce, options.nonce)
    ) {
      throw new IdTokenError(
        "The ID token's nonce doesn't match this sign-in.",
      );
    }
  }
  return claims;
}

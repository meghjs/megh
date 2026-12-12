/**
 * A fake OpenID Connect provider for tests: discovery, JWKS, authorize
 * (through `approve()`), token and userinfo, on localhost. It signs real ID
 * tokens, and `idToken` lets a test forge a bad one.
 */
import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomBytes,
  sign,
  type KeyObject,
} from "crypto";
import Fastify, { type FastifyInstance } from "fastify";

export interface SigningKey {
  kid: string;
  alg: "RS256" | "ES256";
  privateKey: KeyObject;
  publicKey: KeyObject;
}

export function makeKey(
  kid: string,
  alg: "RS256" | "ES256" = "RS256",
  modulusLength = 2048,
): SigningKey {
  const pair =
    alg === "RS256"
      ? generateKeyPairSync("rsa", { modulusLength })
      : generateKeyPairSync("ec", { namedCurve: "P-256" });
  return { kid, alg, ...pair };
}

const b64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** Sign a JWT the way a provider would. */
export function signJwt(
  claims: Record<string, unknown>,
  key: SigningKey,
  header: Record<string, unknown> = {},
): string {
  const head = b64({ alg: key.alg, typ: "JWT", kid: key.kid, ...header });
  const body = b64(claims);
  const data = Buffer.from(`${head}.${body}`);
  const signature =
    key.alg === "RS256"
      ? sign("sha256", data, key.privateKey)
      : sign("sha256", data, {
          key: key.privateKey,
          dsaEncoding: "ieee-p1363",
        });
  return `${head}.${body}.${signature.toString("base64url")}`;
}

/** The classic confusion attack: HS256, keyed with the provider's public key. */
export function signWithPublicKeyAsHmac(
  claims: Record<string, unknown>,
  key: SigningKey,
): string {
  const head = b64({ alg: "HS256", typ: "JWT", kid: key.kid });
  const body = b64(claims);
  const pem = key.publicKey.export({ type: "spki", format: "pem" });
  const mac = createHmac("sha256", pem)
    .update(`${head}.${body}`)
    .digest("base64url");
  return `${head}.${body}.${mac}`;
}

interface Issued {
  redirectUri: string;
  challenge?: string;
  nonce?: string;
}

export class FakeOidcProvider {
  readonly server: FastifyInstance = Fastify();
  url = "";
  clientId = "oidc-client";
  clientSecret = "oidc-secret";
  /** Keys whose public halves are published at the JWKS endpoint. */
  published: SigningKey[] = [makeKey("k1")];
  /** The key ID tokens are signed with. */
  signingKey: SigningKey = this.published[0];
  /** Claims for the signed-in user (iss, aud, exp, iat, nonce are added). */
  user: Record<string, unknown> = {
    sub: "user-1",
    email: "ada@example.com",
    email_verified: true,
    name: "Ada Lovelace",
    preferred_username: "ada",
    picture: "https://example.com/ada.png",
  };
  /** Change the ID token: return claims to sign, or a finished token string. */
  idToken?: (
    claims: Record<string, unknown>,
  ) => Record<string, unknown> | string | null;
  /** The userinfo response; default the user's claims. */
  userinfo?: Record<string, unknown>;
  /** Override the discovery document's issuer. */
  discoveryIssuer?: string;
  requests = { discovery: 0, jwks: 0, token: 0, userinfo: 0 };

  private codes = new Map<string, Issued>();

  constructor() {
    this.server.addContentTypeParser(
      "application/x-www-form-urlencoded",
      { parseAs: "string" },
      (_req, body, done) =>
        done(null, Object.fromEntries(new URLSearchParams(body as string))),
    );

    this.server.get("/.well-known/openid-configuration", async () => {
      this.requests.discovery++;
      return {
        issuer: this.discoveryIssuer ?? this.url,
        authorization_endpoint: `${this.url}/authorize`,
        token_endpoint: `${this.url}/token`,
        jwks_uri: `${this.url}/jwks`,
        userinfo_endpoint: `${this.url}/userinfo`,
      };
    });

    this.server.get("/jwks", async () => {
      this.requests.jwks++;
      return {
        keys: this.published.map((k) => ({
          ...(k.publicKey.export({ format: "jwk" }) as object),
          kid: k.kid,
          alg: k.alg,
          use: "sig",
        })),
      };
    });

    this.server.post("/token", async (req, reply) => {
      this.requests.token++;
      const form = req.body as Record<string, string>;
      const issued = this.codes.get(form.code);
      this.codes.delete(form.code);
      if (!issued) return reply.code(400).send({ error: "invalid_grant" });
      if (
        form.client_id !== this.clientId ||
        form.client_secret !== this.clientSecret
      )
        return reply.code(401).send({ error: "invalid_client" });
      if (form.redirect_uri !== issued.redirectUri)
        return reply.code(400).send({ error: "invalid_grant" });
      if (issued.challenge) {
        const expected = createHash("sha256")
          .update(form.code_verifier ?? "")
          .digest("base64url");
        if (expected !== issued.challenge)
          return reply.code(400).send({ error: "invalid_grant" });
      }
      const now = Math.floor(Date.now() / 1000);
      const claims: Record<string, unknown> = {
        iss: this.url,
        aud: this.clientId,
        iat: now,
        exp: now + 300,
        ...(issued.nonce ? { nonce: issued.nonce } : {}),
        ...this.user,
      };
      const custom = this.idToken ? this.idToken(claims) : claims;
      const body: Record<string, unknown> = {
        access_token: randomBytes(16).toString("hex"),
        token_type: "Bearer",
        expires_in: 300,
      };
      if (custom !== null) {
        body.id_token =
          typeof custom === "string"
            ? custom
            : signJwt(custom, this.signingKey);
      }
      return body;
    });

    this.server.get("/userinfo", async () => {
      this.requests.userinfo++;
      return this.userinfo ?? this.user;
    });
  }

  async start() {
    this.url = (
      await this.server.listen({ port: 0, host: "127.0.0.1" })
    ).replace("127.0.0.1", "localhost");
    return this;
  }

  stop() {
    return this.server.close();
  }

  reset() {
    this.published = [makeKey("k1")];
    this.signingKey = this.published[0];
    this.idToken = undefined;
    this.userinfo = undefined;
    this.discoveryIssuer = undefined;
    this.user = {
      sub: "user-1",
      email: "ada@example.com",
      email_verified: true,
      name: "Ada Lovelace",
      preferred_username: "ada",
      picture: "https://example.com/ada.png",
    };
    this.requests = { discovery: 0, jwks: 0, token: 0, userinfo: 0 };
  }

  /** The visitor approves: returns the callback query (code + state). */
  approve(authorizeUrl: string): { code: string; state: string } {
    const url = new URL(authorizeUrl);
    const q = url.searchParams;
    if (`${url.origin}${url.pathname}` !== `${this.url}/authorize`)
      throw new Error(`Unexpected authorize URL ${url.origin}${url.pathname}`);
    if (q.get("client_id") !== this.clientId)
      throw new Error("unknown client_id");
    if (!q.get("scope")?.split(" ").includes("openid"))
      throw new Error("scope must include openid");
    const code = randomBytes(12).toString("hex");
    this.codes.set(code, {
      redirectUri: q.get("redirect_uri")!,
      challenge: q.get("code_challenge") ?? undefined,
      nonce: q.get("nonce") ?? undefined,
    });
    return { code, state: q.get("state")! };
  }
}

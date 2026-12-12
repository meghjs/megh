/**
 * A fake OAuth provider for tests: it plays GitHub's authorize, token, user
 * and emails endpoints on localhost, and checks what a real provider checks
 * (client credentials, redirect URI, PKCE verifier, single-use codes).
 */
import { createHash, randomBytes } from "crypto";
import Fastify, { type FastifyInstance } from "fastify";

export interface FakeUser {
  id: number;
  login: string;
  name: string | null;
  email: string | null;
  avatar_url: string;
  emails?: { email: string; primary: boolean; verified: boolean }[];
}

interface IssuedCode {
  clientId: string;
  redirectUri: string;
  challenge?: string;
  scope: string;
  user: FakeUser;
}

export class FakeProvider {
  readonly server: FastifyInstance = Fastify();
  url = "";
  clientId = "test-client";
  clientSecret = "test-secret";
  user: FakeUser = {
    id: 42,
    login: "octo",
    name: "Octo Cat",
    email: "public@example.com",
    avatar_url: "https://avatars.example.com/42",
    emails: [
      { email: "old@example.com", primary: false, verified: true },
      { email: "octo@example.com", primary: true, verified: true },
    ],
  };
  /** Requests to the token endpoint, for assertions. */
  tokenRequests: Record<string, string>[] = [];
  /** Make the token endpoint answer like this instead. */
  tokenOverride?: { status: number; body: unknown };
  /** Status for /user/emails (403 = no user:email scope). */
  emailsStatus = 200;

  private codes = new Map<string, IssuedCode>();
  private tokens = new Map<string, { user: FakeUser; clientId: string }>();

  /** A token as a mobile SDK would get it, for this app or another one. */
  issueToken(clientId = this.clientId): string {
    const token = randomBytes(16).toString("hex");
    this.tokens.set(token, { user: this.user, clientId });
    return token;
  }

  constructor() {
    this.server.addContentTypeParser(
      "application/x-www-form-urlencoded",
      { parseAs: "string" },
      (_req, body, done) =>
        done(null, Object.fromEntries(new URLSearchParams(body as string))),
    );

    this.server.post("/login/oauth/access_token", async (req, reply) => {
      const form = req.body as Record<string, string>;
      this.tokenRequests.push(form);
      if (this.tokenOverride) {
        return reply
          .code(this.tokenOverride.status)
          .send(this.tokenOverride.body);
      }
      const issued = this.codes.get(form.code);
      this.codes.delete(form.code); // single use
      const fail = (error: string) => reply.code(200).send({ error });
      if (!issued) return fail("bad_verification_code");
      if (
        form.client_id !== this.clientId ||
        form.client_secret !== this.clientSecret
      )
        return fail("incorrect_client_credentials");
      if (form.redirect_uri !== issued.redirectUri)
        return fail("redirect_uri_mismatch");
      if (issued.challenge) {
        const expected = createHash("sha256")
          .update(form.code_verifier ?? "")
          .digest("base64url");
        if (expected !== issued.challenge) return fail("invalid_grant");
      }
      const token = randomBytes(16).toString("hex");
      this.tokens.set(token, { user: issued.user, clientId: issued.clientId });
      return { access_token: token, token_type: "bearer", scope: issued.scope };
    });

    const auth = (header: unknown) =>
      typeof header === "string" && header.startsWith("Bearer ")
        ? this.tokens.get(header.slice(7))?.user
        : undefined;

    // GitHub's "check a token": Basic auth as the app, 200 only for its tokens.
    this.server.post(
      "/api/v3/applications/:clientId/token",
      async (req, reply) => {
        const { clientId } = req.params as { clientId: string };
        const expected = `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64")}`;
        if (
          clientId !== this.clientId ||
          req.headers.authorization !== expected
        )
          return reply.code(401).send({ message: "Bad credentials" });
        const { access_token } = (req.body ?? {}) as { access_token?: string };
        const found = access_token ? this.tokens.get(access_token) : undefined;
        if (!found || found.clientId !== clientId)
          return reply.code(404).send({ message: "Not Found" });
        return { id: 1, app: { client_id: clientId } };
      },
    );

    this.server.get("/api/v3/user", async (req, reply) => {
      const user = auth(req.headers.authorization);
      if (!user) return reply.code(401).send({ message: "Bad credentials" });
      const { emails: _emails, ...rest } = user;
      return rest;
    });
    this.server.get("/api/v3/user/emails", async (req, reply) => {
      const user = auth(req.headers.authorization);
      if (!user) return reply.code(401).send({ message: "Bad credentials" });
      if (this.emailsStatus !== 200)
        return reply.code(this.emailsStatus).send({ message: "Not allowed" });
      return user.emails ?? [];
    });
  }

  async start() {
    this.url = await this.server.listen({ port: 0, host: "127.0.0.1" });
    this.url = this.url.replace("127.0.0.1", "localhost");
    return this;
  }

  stop() {
    return this.server.close();
  }

  /**
   * What the provider does when the visitor approves: check the authorize
   * URL and return the callback query (code + state).
   */
  approve(authorizeUrl: string): { code: string; state: string } {
    const url = new URL(authorizeUrl);
    const q = url.searchParams;
    if (url.pathname !== "/login/oauth/authorize")
      throw new Error(`Unexpected path ${url.pathname}`);
    if (q.get("response_type") !== "code")
      throw new Error("response_type must be code");
    if (q.get("client_id") !== this.clientId)
      throw new Error("unknown client_id");
    const challenge = q.get("code_challenge") ?? undefined;
    if (challenge && q.get("code_challenge_method") !== "S256")
      throw new Error("PKCE method must be S256");
    const code = randomBytes(12).toString("hex");
    this.codes.set(code, {
      clientId: this.clientId,
      redirectUri: q.get("redirect_uri")!,
      challenge,
      scope: q.get("scope") ?? "",
      user: this.user,
    });
    return { code, state: q.get("state")! };
  }
}

/**
 * Source of the files behind refresh tokens (every JWT scaffold), and behind
 * `scaffold:auth --password-reset` and `--verify-email`. Like auth-files.ts,
 * each renderer only uses columns the users table has.
 */
import { usesAccount, usesApiKeys, type AuthPlan, type Paths } from "./auth-files";

const lines = (...parts: (string | false | undefined)[]) => parts.filter((p): p is string => typeof p === "string").join("\n");

export function renderRefreshTokens(p: Paths): string {
  const file = "src/auth/refresh-tokens.ts";
  return `import { createHash, randomBytes, randomUUID } from "crypto";
import { RefreshToken } from "${p.rel(file, "src/models/refresh-token.model.ts")}";

/**
 * Refresh tokens: 43 random characters, of which only the SHA-256 hash is
 * stored. Each works once: using it returns the next one. All the tokens that
 * come from one sign-in share a \`family\`. A token that comes back after it was
 * used may have been stolen, so its whole family is revoked.
 */

/** Days a sign-in lasts without being used. Each refresh starts them again. */
const LIFETIME_DAYS = 30;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new refresh token for the user: a new sign-in, or the next one of \`family\`. */
export async function issueRefreshToken(userId: number, family: string = randomUUID()): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  // Clear out the user's expired tokens, so the table doesn't grow forever.
  await RefreshToken.where("user_id", userId).where("expires_at", "<", new Date()).delete();
  await RefreshToken.create({
    user_id: userId,
    family,
    token_hash: hash(token),
    expires_at: new Date(Date.now() + LIFETIME_DAYS * 24 * 60 * 60 * 1000),
  });
  return token;
}

/** Use a refresh token: its user and the next token, or null when it isn't valid. */
export async function rotateRefreshToken(token: string): Promise<{ userId: number; token: string } | null> {
  const record = await RefreshToken.findBy("token_hash", hash(token));
  if (!record || record.revoked_at) return null;
  if (!record.used_at) {
    if (record.expires_at <= new Date()) return null;
    const next = await RefreshToken.transaction(async () => {
      // Of two requests at once, only one changes the row.
      const taken = await RefreshToken.where("id", record.id!)
        .whereNull("used_at")
        .whereNull("revoked_at")
        .update({ used_at: new Date() });
      return taken === 1 ? issueRefreshToken(record.user_id, record.family) : null;
    });
    if (next) return { userId: record.user_id, token: next };
  }
  await revoke(() => RefreshToken.where("family", record.family));
  return null;
}

/** Sign out the sign-in this token belongs to. An unknown token does nothing. */
export async function revokeSignIn(token: string): Promise<void> {
  const record = await RefreshToken.findBy("token_hash", hash(token));
  if (record) await revoke(() => RefreshToken.where("family", record.family));
}

/** Sign the user out everywhere. */
export async function revokeAllSignIns(userId: number): Promise<void> {
  await revoke(() => RefreshToken.where("user_id", userId));
}

/** Repeats until nothing is left: a refresh finishing meanwhile adds a token. */
async function revoke(tokens: () => ReturnType<typeof RefreshToken.where>): Promise<void> {
  while ((await tokens().whereNull("revoked_at").update({ revoked_at: new Date() })) > 0);
}
`;
}

export function renderAuthTokens(p: Paths): string {
  const file = "src/auth/auth-tokens.ts";
  return `import { createHash, randomBytes } from "crypto";
import type { Row } from "@meghjs/core";
import { AuthToken } from "${p.rel(file, "src/models/auth-token.model.ts")}";

/**
 * The tokens in the links the app mails. Only the SHA-256 hash is stored. A
 * token works once, expires after an hour, and is replaced by a newer one.
 */

export type AuthTokenPurpose = "password_reset" | "verify_email";

const LIFETIME = 60 * 60 * 1000;
/** The shortest time between two mails of one kind to one user. */
const RESEND_AFTER = 60 * 1000;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new token to mail to \`email\`, or null when one was made less than a minute ago. */
export async function createAuthToken(userId: number, email: string, purpose: AuthTokenPurpose): Promise<string | null> {
  const last = await AuthToken.where("user_id", userId).where("purpose", purpose).first();
  if (last && last.expires_at.getTime() - Date.now() > LIFETIME - RESEND_AFTER) return null;
  const token = randomBytes(32).toString("base64url");
  await AuthToken.where("user_id", userId).where("purpose", purpose).delete();
  await AuthToken.create({
    user_id: userId,
    purpose,
    email,
    token_hash: hash(token),
    expires_at: new Date(Date.now() + LIFETIME),
  });
  return token;
}

/** Use up a token. Null when it is wrong, expired or already used. */
export async function takeAuthToken(token: string, purpose: AuthTokenPurpose): Promise<Row<AuthToken> | null> {
  const record = await AuthToken.where("token_hash", hash(token)).where("purpose", purpose).first();
  if (!record || record.expires_at <= new Date()) return null;
  // Of two requests at once, only one deletes the row.
  const taken = await AuthToken.where("id", record.id!).delete();
  return taken === 1 ? record : null;
}
`;
}

export function renderAuthLinks(plan: AuthPlan): string {
  return lines(
    `/**`,
    ` * The links in auth mails. They start with APP_URL from .env, never with the`,
    ` * request's Host header, which a caller can set to a site of their own.`,
    ` *`,
    ` * Make a page at each path. It reads \`token\` from the address and POSTs it to`,
    ` * the API; opening the link must not be enough, since mail scanners open links.`,
    ` */`,
    `function link(path: string, token: string): string {`,
    `  const base = process.env.APP_URL;`,
    `  if (!base) throw new Error("Set APP_URL in .env: links in mails start with it.");`,
    "  return `${base.replace(/\\/+$/, \"\")}${path}?token=${token}`;",
    `}`,
    plan.passwordReset &&
      lines(
        ``,
        `/** The page asks for a new password, then calls POST /auth/reset-password. */`,
        `export const resetPasswordLink = (token: string) => link("/reset-password", token);`,
      ),
    plan.verifyEmail &&
      lines(
        ``,
        `/** The page calls POST /auth/verify-email. */`,
        `export const verifyEmailLink = (token: string) => link("/verify-email", token);`,
      ),
    ``,
  );
}

function renderMail(file: string, p: Paths, m: { name: string; link: string; subject: string; intro: string; action: string; ignore: string }) {
  return `import { Mailable } from "@meghjs/core";
import { ${m.link} } from "${p.rel(file, "src/auth/links.ts")}";

export class ${m.name} extends Mailable {
  constructor(readonly token: string) {
    super();
  }

  envelope() {
    return { subject: "${m.subject}" };
  }

  content() {
    const url = ${m.link}(this.token);
    return {
      html: \`<p>${m.intro}</p><p><a href="\${url}">${m.action}</a></p><p>The link works once, for one hour. ${m.ignore}</p>\`,
      text: \`${m.intro}\\n\\n${m.action}: \${url}\\n\\nThe link works once, for one hour. ${m.ignore}\`,
    };
  }
}
`;
}

export const renderResetPasswordMail = (p: Paths) =>
  renderMail("src/mail/reset-password.mail.ts", p, {
    name: "ResetPasswordMail",
    link: "resetPasswordLink",
    subject: "Reset your password",
    intro: "Someone asked to reset the password of your account.",
    action: "Choose a new password",
    ignore: "If it wasn't you, ignore this email: your password stays the same.",
  });

export const renderVerifyEmailMail = (p: Paths) =>
  renderMail("src/mail/verify-email.mail.ts", p, {
    name: "VerifyEmailMail",
    link: "verifyEmailLink",
    subject: "Confirm your email address",
    intro: "Confirm that this email address is yours.",
    action: "Confirm my address",
    ignore: "If you didn't create an account, ignore this email.",
  });

export function renderAccountDto(plan: AuthPlan): string {
  const token = lines(`  @IsString()`, `  @MaxLength(100)`, `  token!: string;`);
  return lines(
    `import { ${[...(plan.passwordReset ? ["IsEmail", "MinLength"] : []), "IsString", "MaxLength"].sort().join(", ")} } from "@meghjs/core";`,
    plan.passwordReset &&
      lines(
        ``,
        `/** \`POST /auth/forgot-password\` */`,
        `export class ForgotPasswordDto {`,
        `  @IsEmail()`,
        `  @MaxLength(255)`,
        `  email!: string;`,
        `}`,
        ``,
        `/** \`POST /auth/reset-password\` */`,
        `export class ResetPasswordDto {`,
        token,
        ``,
        `  @IsString()`,
        `  @MinLength(8)`,
        `  @MaxLength(128)`,
        `  password!: string;`,
        `}`,
      ),
    plan.verifyEmail && lines(``, `/** \`POST /auth/verify-email\` */`, `export class VerifyEmailDto {`, token, `}`),
    ``,
  );
}

export function renderAccountService(plan: AuthPlan, p: Paths): string {
  const file = "src/services/account.service.ts";
  const cols = plan.userColumns;
  const reset = plan.passwordReset;
  const verify = plan.verifyEmail;
  const verifiedAt = cols.has("email_verified_at");
  const revokeKeys = reset && usesApiKeys(plan);
  const core = ["AppService", "BadRequestException", "LoggerService", "Mailer", ...(reset ? ["Hash"] : [])].sort();
  const dtos = [...(reset ? ["ResetPasswordDto"] : [])];
  const inactive = cols.has("is_active") ? " || user.is_active === false" : "";
  const revokeKeysLine = `await ApiKey.where("user_id", user.id!).whereNull("revoked_at").update({ revoked_at: new Date() });`;
  return lines(
    `import { ${core.join(", ")}${verify ? ", type Row" : ""} } from "@meghjs/core";`,
    `import { createAuthToken, takeAuthToken } from "${p.rel(file, "src/auth/auth-tokens.ts")}";`,
    reset && `import { revokeAllSignIns } from "${p.rel(file, "src/auth/refresh-tokens.ts")}";`,
    dtos.length > 0 && `import { ${dtos.join(", ")} } from "${p.rel(file, "src/dtos/account.dto.ts")}";`,
    reset && `import { ResetPasswordMail } from "${p.rel(file, "src/mail/reset-password.mail.ts")}";`,
    verify && `import { VerifyEmailMail } from "${p.rel(file, "src/mail/verify-email.mail.ts")}";`,
    revokeKeys && `import { ApiKey } from "${p.rel(file, "src/models/api-key.model.ts")}";`,
    `import { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    ``,
    `const INVALID_LINK = "This link is wrong, was already used or has expired. Ask for a new one.";`,
    ``,
    `/** ${[reset && "Password reset", verify && `${reset ? "email" : "Email"} verification`].filter(Boolean).join(" and ")}. */`,
    `@AppService`,
    `export class AccountService {`,
    `  constructor(`,
    `    private readonly mailer: Mailer,`,
    `    private readonly logger: LoggerService,`,
    reset && `    private readonly hash: Hash,`,
    `  ) {}`,
    reset &&
      lines(
        ``,
        `  /**`,
        `   * Mail a reset link. The answer is the same, and as fast, whether or not the`,
        `   * address has an account, so nobody can find out who has one.`,
        `   */`,
        `  forgotPassword(email: string) {`,
        `    this.inBackground("password reset", async () => {`,
        `      const user = await User.findBy("email", email);`,
        `      if (!user${inactive}) return;`,
        `      // To the stored address, not the typed one: some databases match "ä" to "a".`,
        `      const to = user.email!;`,
        `      const token = await createAuthToken(user.id!, to, "password_reset");`,
        `      if (token) await this.mailer.to(to).send(new ResetPasswordMail(token));`,
        `    });`,
        `    return { message: "If that address has an account, a link to reset its password is on the way." };`,
        `  }`,
        ``,
        `  /** Set a new password with the token of a reset link, and sign the user out everywhere. */`,
        `  async resetPassword(input: ResetPasswordDto) {`,
        `    const done = await User.transaction(async () => {`,
        `      const record = await takeAuthToken(input.token, "password_reset");`,
        `      const user = record && (await User.find(record.user_id));`,
        `      if (!record || !user || user.email !== record.email${inactive}) return false;`,
        `      user.password = await this.hash.make(input.password);`,
        verifiedAt &&
          lines(
            `      if (!user.email_verified_at) {`,
            `        // The link proves who owns the address.${revokeKeys ? " Someone else may have" : ""}`,
            revokeKeys && `        // registered it before, so the API keys made until now stop working.`,
            revokeKeys && `        ${revokeKeysLine}`,
            `        user.email_verified_at = new Date();`,
            `      }`,
          ),
        !verifiedAt &&
          revokeKeys &&
          lines(
            `      // Someone else may have registered the address before its owner did, so`,
            `      // the API keys made until now stop working.`,
            `      ${revokeKeysLine}`,
          ),
        `      await user.save();`,
        `      await revokeAllSignIns(user.id!);`,
        `      return true;`,
        `    });`,
        `    if (!done) throw new BadRequestException(INVALID_LINK);`,
        `    return { message: "Your password is changed. Sign in with the new one." };`,
        `  }`,
      ),
    verify &&
      lines(
        ``,
        `  /** Mail a link that confirms the user's address. At most one a minute. */`,
        `  sendVerification(user: Row<User>) {`,
        `    const { id, email } = user;`,
        `    if (!email || user.email_verified_at) return { message: "There is no address to confirm." };`,
        `    this.inBackground("email verification", async () => {`,
        `      const token = await createAuthToken(id!, email, "verify_email");`,
        `      if (token) await this.mailer.to(email).send(new VerifyEmailMail(token));`,
        `    });`,
        `    return { message: "A link to confirm your address is on the way." };`,
        `  }`,
        ``,
        `  /** Confirm an address with the token of its link. */`,
        `  async verifyEmail(token: string) {`,
        `    const done = await User.transaction(async () => {`,
        `      const record = await takeAuthToken(token, "verify_email");`,
        `      const user = record && (await User.find(record.user_id));`,
        `      // The address may have changed since the mail was sent.`,
        `      if (!record || !user || user.email !== record.email) return false;`,
        `      user.email_verified_at = new Date();`,
        `      await user.save();`,
        `      return true;`,
        `    });`,
        `    if (!done) throw new BadRequestException(INVALID_LINK);`,
        `    return { message: "Your email address is confirmed." };`,
        `  }`,
      ),
    ``,
    `  /** Do the work after answering. A failure is logged, since nobody waits for it. */`,
    `  private inBackground(what: string, work: () => Promise<void>): void {`,
    "    work().catch((err) => this.logger.error(`Could not send the ${what} mail`, { err }));",
    `  }`,
    `}`,
    ``,
  );
}

export function renderAccountController(plan: AuthPlan, p: Paths): string {
  const file = "src/controllers/account.controller.ts";
  const reset = plan.passwordReset;
  const verify = plan.verifyEmail;
  const core = ["Body", "Controller", "Post", "RateLimit", ...(verify ? ["AuthUser", "Authorized"] : [])].sort();
  const dtos = [...(reset ? ["ForgotPasswordDto", "ResetPasswordDto"] : []), ...(verify ? ["VerifyEmailDto"] : [])];
  return lines(
    `import { ${core.join(", ")}${verify ? ", type Row" : ""} } from "@meghjs/core";`,
    `import { ${dtos.join(", ")} } from "${p.rel(file, "src/dtos/account.dto.ts")}";`,
    verify && `import type { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    `import { AccountService } from "${p.rel(file, "src/services/account.service.ts")}";`,
    ``,
    `/**`,
    ` * Limits are per client address. Each user also gets at most one mail of a`,
    ` * kind a minute (src/auth/auth-tokens.ts), whoever asks for it.`,
    ` */`,
    `@Controller("/auth")`,
    `export class AccountController {`,
    `  constructor(private readonly account: AccountService) {}`,
    reset &&
      lines(
        ``,
        `  @Post("/forgot-password")`,
        `  @RateLimit({ max: 5, window: "15m" })`,
        `  forgotPassword(@Body() body: ForgotPasswordDto) {`,
        `    return this.account.forgotPassword(body.email);`,
        `  }`,
        ``,
        `  @Post("/reset-password")`,
        `  @RateLimit({ max: 5, window: "1m" })`,
        `  resetPassword(@Body() body: ResetPasswordDto) {`,
        `    return this.account.resetPassword(body);`,
        `  }`,
      ),
    verify &&
      lines(
        ``,
        `  @Post("/verify-email")`,
        `  @RateLimit({ max: 10, window: "1m" })`,
        `  verifyEmail(@Body() body: VerifyEmailDto) {`,
        `    return this.account.verifyEmail(body.token);`,
        `  }`,
        ``,
        `  @Authorized()`,
        `  @Post("/verify-email/resend")`,
        `  @RateLimit({ max: 5, window: "15m" })`,
        `  resendVerification(@AuthUser() user: Row<User>) {`,
        `    return this.account.sendVerification(user);`,
        `  }`,
      ),
    `}`,
    ``,
  );
}

/** `test/auth-flows.e2e-spec.ts`: refresh, and password reset and verification as chosen. */
export function renderAuthTest(plan: AuthPlan, p: Paths): string {
  const file = "test/auth-flows.e2e-spec.ts";
  const prefix = plan.routePrefix ?? "";
  const { passwordReset: reset, verifyEmail: verify } = plan;
  const name = plan.userColumns.has("name");
  const account = usesAccount(plan);
  const token = (mail: string) => `vi.waitFor(() => mails.sentOf(${mail}, (mail) => mail.hasTo(email))[0]!.mailable.token)`;
  return lines(
    `import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";`,
    `import { Hash, ${account ? "Mailer, " : ""}MeghTest${account ? ", type MailFake" : ""} } from "@meghjs/core";`,
    `import app from "${p.rel(file, "src/app.ts")}";`,
    reset && `import { ResetPasswordMail } from "${p.rel(file, "src/mail/reset-password.mail.ts")}";`,
    verify && `import { VerifyEmailMail } from "${p.rel(file, "src/mail/verify-email.mail.ts")}";`,
    account && `import { AuthToken } from "${p.rel(file, "src/models/auth-token.model.ts")}";`,
    `import { RefreshToken } from "${p.rel(file, "src/models/refresh-token.model.ts")}";`,
    `import { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    ``,
    `// Needs a migrated database: set a test one in vitest.e2e.config.mts, see`,
    `// https://github.com/meghjs/megh (docs: Testing, "Database in tests").`,
    `// The test makes a user of its own and deletes only that one.`,
    `const http = MeghTest.from(app);`,
    `const password = "correct-horse";`,
    `let email: string;`,
    `let userId: number;`,
    `let made: number[] = [];`,
    account && `let mails: MailFake;`,
    ``,
    `/** POST from a new address each time, so rate limits don't get in the way. */`,
    `let client = 0;`,
    `function post(path: string, payload: object, accessToken?: string) {`,
    `  client++;`,
    "  return http.post(`" + prefix + "/auth/${path}`, {",
    `    payload,`,
    "    remoteAddress: `10.0.${client >> 8}.${client & 255}`,",
    "    headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {},",
    `  });`,
    `}`,
    `const login = async (secret = password) => post("login", { email, password: secret });`,
    `const refresh = (refresh_token: string) => post("refresh", { refresh_token });`,
    ``,
    `beforeAll(() => {`,
    account && `  process.env.APP_URL ??= "http://localhost:3000";`,
    `  return http.ready();`,
    `});`,
    `beforeEach(async () => {`,
    account && `  mails = Mailer.fake();`,
    "  email = `auth-${Date.now()}-${made.length}@example.com`;",
    `  const user = await User.create({ ${name ? 'name: "Test", ' : ""}email, password: await new Hash().make(password) });`,
    `  userId = user.id!;`,
    `  made.push(userId);`,
    `});`,
    `afterAll(async () => {`,
    `  await RefreshToken.query().whereIn("user_id", made).delete();`,
    account && `  await AuthToken.query().whereIn("user_id", made).delete();`,
    `  await User.query().whereIn("id", made).forceDelete();`,
    account && `  mails.restore();`,
    `  await http.close();`,
    `});`,
    ``,
    `describe("refresh and logout", () => {`,
    `  it("swaps a refresh token for a new pair", async () => {`,
    `    const first = (await login()).json();`,
    `    const res = await refresh(first.refresh_token);`,
    `    expect(res.statusCode).toBeLessThan(300);`,
    `    expect(res.json().access_token).toBeTruthy();`,
    `    expect(res.json().refresh_token).not.toBe(first.refresh_token);`,
    `  });`,
    ``,
    `  it("ends the sign-in when a used token comes back, and no other", async () => {`,
    `    const other = (await login()).json();`,
    `    const first = (await login()).json();`,
    `    const second = (await refresh(first.refresh_token)).json();`,
    `    expect((await refresh(first.refresh_token)).statusCode).toBe(401);`,
    `    expect((await refresh(second.refresh_token)).statusCode).toBe(401);`,
    `    expect((await refresh(other.refresh_token)).statusCode).toBeLessThan(300);`,
    `  });`,
    ``,
    `  it("lets one of two requests at once use a token", async () => {`,
    `    const { refresh_token } = (await login()).json();`,
    `    const both = await Promise.all([refresh(refresh_token), refresh(refresh_token)]);`,
    `    expect(both.filter((res) => res.statusCode === 401)).toHaveLength(1);`,
    `  });`,
    ``,
    `  it("refuses wrong and expired tokens", async () => {`,
    `    expect((await refresh("wrong")).statusCode).toBe(401);`,
    `    const { refresh_token } = (await login()).json();`,
    `    await RefreshToken.where("user_id", userId).update({ expires_at: new Date(Date.now() - 1000) });`,
    `    expect((await refresh(refresh_token)).statusCode).toBe(401);`,
    `  });`,
    ``,
    `  it("logs out one sign-in, or all of them", async () => {`,
    `    const [a, b, c] = [(await login()).json(), (await login()).json(), (await login()).json()];`,
    `    await post("logout", { refresh_token: a.refresh_token });`,
    `    expect((await refresh(a.refresh_token)).statusCode).toBe(401);`,
    `    const next = (await refresh(b.refresh_token)).json();`,
    `    expect((await post("logout-all", {}, next.access_token)).statusCode).toBeLessThan(300);`,
    `    expect((await refresh(next.refresh_token)).statusCode).toBe(401);`,
    `    expect((await refresh(c.refresh_token)).statusCode).toBe(401);`,
    `  });`,
    `});`,
    reset &&
      lines(
        ``,
        `describe("password reset", () => {`,
        `  const forgot = async () => {`,
        `    await post("forgot-password", { email });`,
        `    return ${token("ResetPasswordMail")};`,
        `  };`,
        ``,
        `  it("sets a new password once, and signs the user out", async () => {`,
        `    const before = (await login()).json();`,
        `    const token = await forgot();`,
        `    expect((await post("reset-password", { token, password: "new-password" })).statusCode).toBeLessThan(300);`,
        `    expect((await login()).statusCode).toBe(401);`,
        `    expect((await login("new-password")).statusCode).toBeLessThan(300);`,
        `    expect((await refresh(before.refresh_token)).statusCode).toBe(401);`,
        `    expect((await post("reset-password", { token, password: "third-password" })).statusCode).toBe(400);`,
        `  });`,
        ``,
        `  it("lets one of two requests at once use the link", async () => {`,
        `    const token = await forgot();`,
        `    const both = await Promise.all([`,
        `      post("reset-password", { token, password: "password-one" }),`,
        `      post("reset-password", { token, password: "password-two" }),`,
        `    ]);`,
        `    expect(both.filter((res) => res.statusCode === 400)).toHaveLength(1);`,
        `  });`,
        ``,
        `  it("refuses wrong and expired tokens", async () => {`,
        `    const token = await forgot();`,
        `    expect((await post("reset-password", { token: "wrong", password: "new-password" })).statusCode).toBe(400);`,
        `    await AuthToken.where("user_id", userId).update({ expires_at: new Date(Date.now() - 1000) });`,
        `    expect((await post("reset-password", { token, password: "new-password" })).statusCode).toBe(400);`,
        `  });`,
        ``,
        `  it("answers the same for an unknown address, and sends nothing", async () => {`,
        `    const known = await post("forgot-password", { email });`,
        `    const unknown = await post("forgot-password", { email: "nobody@example.com" });`,
        `    expect(unknown.statusCode).toBe(known.statusCode);`,
        `    expect(unknown.body).toBe(known.body);`,
        `    await vi.waitFor(() => mails.assertSent(ResetPasswordMail, 1));`,
        `    mails.assertNotSent(ResetPasswordMail, (mail) => mail.hasTo("nobody@example.com"));`,
        `  });`,
        ``,
        `  it("mails an address once a minute, and a new link replaces the old", async () => {`,
        `    const old = await forgot();`,
        `    await post("forgot-password", { email });`,
        `    await new Promise((resolve) => setTimeout(resolve, 100));`,
        `    mails.assertSent(ResetPasswordMail, 1);`,
        `    // As if the first mail was sent two minutes ago.`,
        `    await AuthToken.where("user_id", userId).update({ expires_at: new Date(Date.now() + 58 * 60 * 1000) });`,
        `    await post("forgot-password", { email });`,
        `    await vi.waitFor(() => mails.assertSent(ResetPasswordMail, 2));`,
        `    expect((await post("reset-password", { token: old, password: "new-password" })).statusCode).toBe(400);`,
        `  });`,
        `});`,
      ),
    verify &&
      lines(
        ``,
        `describe("email verification", () => {`,
        `  const resend = async () => {`,
        `    const { access_token } = (await login()).json();`,
        `    await post("verify-email/resend", {}, access_token);`,
        `    return ${token("VerifyEmailMail")};`,
        `  };`,
        ``,
        `  it("mails a link to new users", async () => {`,
        "    email = `new-${email}`;",
        `    const res = await post("register", { ${name ? 'name: "New", ' : ""}email, password });`,
        `    made.push(res.json().user.id);`,
        `    expect(await ${token("VerifyEmailMail")}).toBeTruthy();`,
        `  });`,
        ``,
        `  it("confirms the address once", async () => {`,
        `    const token = await resend();`,
        `    expect((await post("verify-email", { token })).statusCode).toBeLessThan(300);`,
        `    expect((await User.find(userId))!.email_verified_at).toBeTruthy();`,
        `    expect((await post("verify-email", { token })).statusCode).toBe(400);`,
        `  });`,
        ``,
        `  it("refuses wrong and expired tokens, and tokens for an old address", async () => {`,
        `    expect((await post("verify-email", { token: "wrong" })).statusCode).toBe(400);`,
        `    const token = await resend();`,
        `    await AuthToken.where("user_id", userId).update({ expires_at: new Date(Date.now() - 1000) });`,
        `    expect((await post("verify-email", { token })).statusCode).toBe(400);`,
        `    await AuthToken.where("user_id", userId).update({ expires_at: new Date(Date.now() + 60_000) });`,
        "    await User.where(\"id\", userId).update({ email: `changed-${email}` });",
        `    expect((await post("verify-email", { token })).statusCode).toBe(400);`,
        `  });`,
        ``,
        `  it("needs a signed-in user to send the link again", async () => {`,
        `    expect((await post("verify-email/resend", {})).statusCode).toBe(401);`,
        `  });`,
        `});`,
      ),
    ``,
  );
}

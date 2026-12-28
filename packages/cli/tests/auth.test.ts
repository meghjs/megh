import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { runCli } from "../src/program";
import { scaffoldAuth } from "../src/generators/auth";

let tmp: string;
const read = (...p: string[]) => fs.readFileSync(path.join(tmp, ...p), "utf8");
const exists = (...p: string[]) => fs.existsSync(path.join(tmp, ...p));
const write = (rel: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
  fs.writeFileSync(path.join(tmp, rel), content);
};
const migrations = () => fs.readdirSync(path.join(tmp, "src/database/migrations")).sort().map((f) => f.slice(15));
const run = (...args: string[]) => runCli(args, { cwd: tmp });

const APP = `import { Megh } from '@meghjs/core';
import { HomeController } from './controllers/home.controller';

const app = Megh.createApplication();

app.useMeghORM();

app.useControllers([HomeController]);

export default app;
`;

const ENTRY_SEEDER = `import { defineSeeder } from "@meghjs/orm";

// \`megh db:seed\` runs this seeder. Call the others from here, in order.
export default defineSeeder({
  async run() {
    // Add { call } to run()'s parameters, then: await call("roles", "users");
  },
});
`;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-auth-"));
  write("package.json", JSON.stringify({ name: "x" }));
  write("src/app.ts", APP);
  write(".env", "PORT=4000\n");
  write(
    "src/config/openapi.config.ts",
    "export const config = {\n  info: { title: 'x', version: '1' },\n  routePrefix: '/docs',\n};\n",
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("scaffold:auth", () => {
  it("JWT and API keys with roles and permissions", async () => {
    write("src/database/seeders/database.seeder.ts", ENTRY_SEEDER);
    expect(await run("scaffold:auth", "--strategy", "both", "--roles", "multiple", "--permissions", "-y")).toBe(0);

    expect(migrations()).toEqual([
      "create_users_table.ts",
      "create_roles_table.ts",
      "create_permissions_table.ts",
      "create_role_permissions_table.ts",
      "create_user_roles_table.ts",
      "create_api_keys_table.ts",
      "create_refresh_tokens_table.ts",
    ]);
    for (const f of [
      "src/auth/jwt.ts",
      "src/auth/api-keys.ts",
      "src/auth/authentication.ts",
      "src/auth/authorization.ts",
      "src/auth/rbac.ts",
      "src/dtos/auth.dto.ts",
      "src/services/auth.service.ts",
      "src/controllers/auth.controller.ts",
      "src/database/seeders/roles.seeder.ts",
      "src/models/user.model.ts",
      "src/models/role.model.ts",
      "src/models/permission.model.ts",
      "src/models/api-key.model.ts",
    ]) {
      expect(exists(f), f).toBe(true);
    }

    const user = read("src/models/user.model.ts");
    expect(user).toContain("@BelongsToMany(() => Role, { table: 'user_roles' })");
    expect(user).toContain("import { Role } from './role.model';");
    expect(user).toContain("delete json.password;");
    expect(read("src/models/role.model.ts")).toContain("@BelongsToMany(() => Permission, { table: 'role_permissions' })");
    expect(read("src/models/api-key.model.ts")).toContain("delete json.keyHash;");

    // Passwords go through Hash from @meghjs/core; no hashing code of its own.
    expect(exists("src/auth/password.ts")).toBe(false);
    const service = read("src/services/auth.service.ts");
    expect(service).toMatch(/import \{[^}]*\bHash\b[^}]*\} from '@meghjs\/core';/);
    expect(service).toContain("constructor(private readonly hash: Hash) {}");
    expect(service).toContain("password: await this.hash.make(input.password)");
    expect(service).toContain("await this.hash.check(input.password, user.password)");
    expect(service).toContain("if (rehash) user.password = await this.hash.make(input.password);");

    expect(read("src/auth/authentication.ts")).toContain("User.with('roles.permissions')");
    expect(read("src/auth/authorization.ts")).toContain("hasPermission(user, options.permissions)");

    const app = read("src/app.ts");
    expect(app).toContain("import { AppAuthentication } from './auth/authentication';");
    expect(app).toContain("app.useAuthentication(AppAuthentication);\napp.useAuthorization(AppAuthorization);\n\napp.useControllers");
    expect(app).toContain("app.useControllers([HomeController, AuthController]);");

    expect(read(".env")).toMatch(/^JWT_SECRET=[0-9a-f]{96}$/m);
    expect(read(".env")).toContain("JWT_EXPIRES_IN=15m");
    expect(read("src/config/openapi.config.ts")).toContain("  routePrefix: '/docs',\n  auth: 'bearer',");
    expect(read("src/database/seeders/database.seeder.ts")).toContain('async run({ call }) {\n    await call("roles");');
  });

  it("JWT only, no roles: no RBAC files or tables", async () => {
    expect(await run("scaffold:auth", "--strategy", "jwt", "-y")).toBe(0);
    expect(migrations()).toEqual(["create_users_table.ts", "create_refresh_tokens_table.ts"]);
    expect(exists("src/auth/rbac.ts")).toBe(false);
    expect(exists("src/auth/api-keys.ts")).toBe(false);
    expect(read("src/auth/authorization.ts")).not.toContain("roles");
    expect(read("src/auth/authentication.ts")).toContain("User.where('id', id).first()");
  });

  // GHSA-q9vr-4cqj-jxff: sign-in and sign-up must not allow unlimited attempts.
  it("rate-limits login and register", async () => {
    expect(await run("scaffold:auth", "--strategy", "jwt", "-y")).toBe(0);
    const controller = read("src/controllers/auth.controller.ts");
    expect(controller).toMatch(/import \{[^}]*\bRateLimit\b[^}]*\} from '@meghjs\/core';/);
    expect(controller).toMatch(/@Post\('\/login'\)\n\s*@RateLimit\(\{ max: 5, window: '1m' \}\)\n\s*login\(/);
    expect(controller).toMatch(/@Post\('\/register'\)\n\s*@RateLimit\(\{ max: 5, window: '15m' \}\)\n\s*register\(/);
    // Routes for a signed-in user aren't limited by this.
    expect(controller).not.toMatch(/@RateLimit[^\n]*\n\s*@Get\('\/me'\)/);
  });

  it("rate-limits login with the api-key strategy too", async () => {
    expect(await run("scaffold:auth", "--strategy", "api-key", "-y")).toBe(0);
    expect(read("src/controllers/auth.controller.ts")).toContain("@RateLimit({ max: 5, window: '1m' })");
  });

  it("API keys with a single role: users.role_id, login returns an API key", async () => {
    expect(await run("scaffold:auth", "--strategy", "api-key", "--roles", "single", "--no-permissions", "-y")).toBe(0);
    expect(migrations()).toEqual(["create_roles_table.ts", "create_users_table.ts", "create_api_keys_table.ts"]);
    expect(read("src/database/migrations", fs.readdirSync(path.join(tmp, "src/database/migrations")).sort()[1])).toContain(
      "table.foreignId('role_id').constrained('roles').nullOnDelete();",
    );
    expect(read("src/models/user.model.ts")).toContain("@BelongsTo(() => Role)");
    expect(read("src/services/auth.service.ts")).toContain("return { apiKey: key, user };");
    expect(read("src/config/openapi.config.ts")).toContain("auth: 'apiKey'");
    expect(exists("src/auth/jwt.ts")).toBe(false);
    expect(exists("src/auth/refresh-tokens.ts")).toBe(false);
    expect(read("src/controllers/auth.controller.ts")).not.toContain("/refresh");
    expect(read(".env")).not.toContain("JWT_SECRET");
  });

  it("adds the missing columns to an existing users table", async () => {
    await run("make:model", "User", "--fields", "name,email:unique", "-y");
    expect(await run("scaffold:auth", "--strategy", "jwt", "--roles", "single", "-y")).toBe(0);
    const files = migrations();
    expect(files[0]).toBe("create_users_table.ts");
    expect(files).toContain("add_auth_columns_to_users_table.ts");
    expect(files.indexOf("create_roles_table.ts")).toBeLessThan(files.indexOf("add_auth_columns_to_users_table.ts"));
    const alter = read(
      "src/database/migrations",
      fs.readdirSync(path.join(tmp, "src/database/migrations")).find((f) => f.includes("add_auth_columns"))!,
    );
    expect(alter).toContain("table.string('password').nullable();");
    expect(alter).toContain("table.foreignId('role_id').constrained('roles').nullOnDelete();");
    expect(alter).toContain("table.dropColumn('password', 'role_id');");
    expect(read("src/models/user.model.ts")).toMatch(/password!: string \| null;/);
    // Columns the existing table lacks are not used.
    expect(read("src/services/auth.service.ts")).not.toContain("lastLoginAt");
    expect(read("src/services/auth.service.ts")).toContain("if (rehash) await user.save();");
  });

  it("refuses to overwrite auth files, and runs again with --force", async () => {
    await run("scaffold:auth", "--strategy", "jwt", "-y");
    expect(await run("scaffold:auth", "--strategy", "both", "-y")).toBe(1);
    expect(exists("src/auth/api-keys.ts")).toBe(false);
    expect(await run("scaffold:auth", "--strategy", "both", "-y", "-f")).toBe(0);
    expect(exists("src/auth/api-keys.ts")).toBe(true);
    // Nothing is registered twice.
    expect(read("src/app.ts").match(/useAuthentication/g)).toHaveLength(1);
    expect(read(".env").match(/JWT_SECRET/g)).toHaveLength(1);
  });

  it("rejects unknown options", async () => {
    expect(await run("scaffold:auth", "--strategy", "oauth", "-y")).toBe(1);
    expect(await run("scaffold:auth", "--roles", "many", "-y")).toBe(1);
  });
});

describe("scaffold:auth packages", () => {
  const scaffoldWith = (run: (cmd: { command: string; args: string[] }, cwd: string) => Promise<number>, strategy = "jwt") =>
    scaffoldAuth({ cwd: tmp, strategy, run });

  beforeEach(() => {
    vi.stubEnv("MEGH_SKIP_INSTALL", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("adds jsonwebtoken and its types to package.json, then installs with the project's package manager", async () => {
    write("pnpm-lock.yaml", "");
    const install = vi.fn(async () => {
      // Already in package.json when the install starts.
      const pkg = JSON.parse(read("package.json"));
      expect(pkg.dependencies.jsonwebtoken).toMatch(/^\^9/);
      expect(pkg.devDependencies["@types/jsonwebtoken"]).toMatch(/^\^9/);
      return 0;
    });
    await scaffoldWith(install);
    expect(install).toHaveBeenCalledExactlyOnceWith({ command: "pnpm", args: ["install"] }, tmp);
  });

  it("installs nothing when nothing is missing", async () => {
    const install = vi.fn(async () => 0);
    await scaffoldWith(install, "api-key");
    expect(install).not.toHaveBeenCalled();
    expect(JSON.parse(read("package.json"))).toEqual({ name: "x" });
  });

  it("keeps the files and says what to run when the install fails", async () => {
    await scaffoldWith(async () => 1);
    expect(exists("src/auth/jwt.ts")).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("npm install"));
  });

  it("--skip-install only edits package.json", async () => {
    expect(await run("scaffold:auth", "--strategy", "jwt", "--skip-install", "-y")).toBe(0);
    expect(JSON.parse(read("package.json")).dependencies.jsonwebtoken).toBeDefined();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("Run npm install"));
  });
});

describe("scaffold:auth --social", () => {
  const migration = (name: string) =>
    read("src/database/migrations", fs.readdirSync(path.join(tmp, "src/database/migrations")).find((f) => f.includes(name))!);

  it("adds social_accounts, the linking service, the routes, .env keys and @meghjs/oauth", async () => {
    expect(await run("scaffold:auth", "--strategy", "jwt", "--roles", "multiple", "--social", "github, Google", "-y")).toBe(0);

    expect(migrations()).toContain("create_social_accounts_table.ts");
    const accounts = migration("create_social_accounts_table");
    expect(accounts).toContain("table.foreignId('user_id').constrained('users').cascadeOnDelete();");
    expect(accounts).toContain("table.unique(['provider', 'provider_id']);");
    // Social-only users: no password, maybe no verified email.
    const users = migration("create_users_table");
    expect(users).toContain("table.string('password').nullable();");
    expect(users).toContain("table.string('email').nullable().unique();");

    const config = read("src/auth/social.ts");
    expect(config).toContain("import { github, google, type OAuthOptions } from '@meghjs/oauth';");
    expect(config).toMatch(/github: github\(\),\s+google: google\(\),/);
    expect(config).not.toContain("callbackPath");

    const service = read("src/services/social-auth.service.ts");
    expect(service).toContain('if (existing && !email) {');
    expect(service).toContain("const email = profile.emailVerified ? profile.email : null;");
    expect(service).toContain("if (user.emailVerifiedAt) return user;");
    expect(service).toContain("password: null,");
    expect(service).toContain("await assignRole(user, DEFAULT_ROLE);");
    expect(service).not.toContain("ApiKey");

    const controller = read("src/controllers/social-auth.controller.ts");
    // returnTo may be on OAUTH_RETURN_ORIGINS, another site.
    expect(controller).toContain("Results.Redirect(withCode(returnTo ?? '/', code), { allowExternal: true })");
    for (const route of ["@Get('/:provider')", "@Get('/:provider/callback')", "@Post('/:provider/callback')", "@Post('/social/exchange')", "@Post('/:provider/token')"]) {
      expect(controller).toContain(route);
    }
    // Anyone can post to these two: each has its own limit.
    expect(controller.match(/@RateLimit\(\{ max: 10, window: '1m' \}\)/g)).toHaveLength(2);
    // AuthService hands out the same response as /auth/login.
    const auth = read("src/services/auth.service.ts");
    expect(auth).toContain("  async issue(user: Row<User>) {");
    expect(auth).toContain("  async issueFor(userId: number) {");

    const app = read("src/app.ts");
    expect(app).toContain("import { oauthOptions } from './auth/social';");
    expect(app).toContain("app.useOAuth(oauthOptions());");
    expect(app).toContain("app.useControllers([HomeController, AuthController, SocialAuthController]);");

    const env = read(".env");
    expect(env).toMatch(/^OAUTH_SECRET=[0-9a-f]{64}$/m);
    expect(env).toContain("APP_URL=http://localhost:4000");
    for (const key of ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "OAUTH_RETURN_ORIGINS"]) {
      expect(env).toMatch(new RegExp(`^${key}=$`, "m"));
    }
    expect(JSON.parse(read("package.json")).dependencies["@meghjs/oauth"]).toMatch(/^[~^]?\d/);
  });

  it("revokes API keys when it claims an account, and keeps .env.example without secrets", async () => {
    write(".env.example", "PORT=3000\n");
    expect(await run("scaffold:auth", "--strategy", "api-key", "--social", "apple", "-y")).toBe(0);
    expect(read("src/services/social-auth.service.ts")).toContain(
      "await ApiKey.where('userId', user.id!).whereNull('revokedAt').update({ revokedAt: new Date() });",
    );
    const example = read(".env.example");
    expect(example).toMatch(/^OAUTH_SECRET=$/m);
    for (const key of ["APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"]) {
      expect(example).toMatch(new RegExp(`^${key}=$`, "m"));
    }
  });

  it("works with an existing users table whose password and email are NOT NULL", async () => {
    write(
      "src/database/migrations/20250101000000_create_users_table.ts",
      `import { defineMigration } from "@meghjs/orm";

export default defineMigration({
  async up(schema) {
    await schema.create("users", (table) => {
      table.id();
      table.string("name");
      table.string("email").unique();
      table.string("password");
      table.timestamps();
    });
  },
  async down(schema) {
    await schema.drop("users");
  },
});
`,
    );
    expect(await run("scaffold:auth", "--strategy", "jwt", "--social", "github", "-y")).toBe(0);
    const service = read("src/services/social-auth.service.ts");
    // A random secret nobody knows instead of NULL, and a verified email is required.
    expect(service).toContain("password: await this.unusablePassword(),");
    expect(service).toContain("if (!email) {");
    // No email_verified_at column: linking by verified email always drops the old password.
    expect(service).not.toMatch(/user\.emailVerifiedAt|emailVerifiedAt:/);
    expect(service).toContain("user.password = await this.unusablePassword();");
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("users.email is NOT NULL"));
  });

  it("puts the callback under the app's global prefix", async () => {
    write("src/app.ts", APP.replace("app.useMeghORM();", "app.useMeghORM();\napp.setGlobalPrefix('/api/');"));
    expect(await run("scaffold:auth", "--strategy", "jwt", "--social", "github", "-y")).toBe(0);
    const config = read("src/auth/social.ts");
    expect(config).toContain("callbackPath: '/api/auth/:provider/callback',");
    expect(config).toContain("http://localhost:3000/api/auth/github/callback");
  });

  it("leaves plain scaffold:auth as it was", async () => {
    expect(await run("scaffold:auth", "--strategy", "jwt", "-y")).toBe(0);
    expect(exists("src/auth/social.ts")).toBe(false);
    expect(exists("src/services/social-auth.service.ts")).toBe(false);
    expect(read("src/services/auth.service.ts")).toContain("  private async issue(user: Row<User>) {");
    expect(read("src/app.ts")).not.toContain("useOAuth");
    expect(JSON.parse(read("package.json")).dependencies).toEqual({ jsonwebtoken: expect.any(String) });
  });

  it("rejects unknown providers", async () => {
    expect(await run("scaffold:auth", "--social", "myspace", "-y")).toBe(1);
    expect(await run("scaffold:auth", "--social", ",", "-y")).toBe(1);
    expect(exists("src/auth/social.ts")).toBe(false);
  });
});

describe("scaffold:auth refresh tokens", () => {
  it("adds refresh, logout and logout-all, with refresh rate-limited", async () => {
    expect(await run("scaffold:auth", "--strategy", "jwt", "-y")).toBe(0);
    const controller = read("src/controllers/auth.controller.ts");
    expect(controller).toMatch(/@Post\('\/refresh'\)\n\s*@RateLimit\(/);
    expect(controller).toMatch(/@Post\('\/logout'\)\n\s*@RateLimit\(/);
    expect(controller).toMatch(/@Authorized\(\)\n\s*@Post\('\/logout-all'\)/);
    expect(read("src/models/refresh-token.model.ts")).toContain("delete json.tokenHash;");
    expect(read("src/auth/refresh-tokens.ts")).toContain("createHash('sha256')");
    // Columns go by their property names, and the JSON is camelCase.
    expect(read("src/auth/refresh-tokens.ts")).toContain("RefreshToken.where('userId', userId)");
    expect(read("src/auth/refresh-tokens.ts")).not.toMatch(/user_id|expires_at|token_hash|used_at|revoked_at/);
    expect(read("src/dtos/auth.dto.ts")).toContain("refreshToken!: string;");
    expect(read("src/services/auth.service.ts")).toMatch(/accessToken: signToken\(user\.id!\),\n\s*expiresIn: tokenLifetime\(\),\n\s*refreshToken,/);
    // Nothing for mails unless asked for.
    expect(exists("src/services/account.service.ts")).toBe(false);
    expect(read("src/app.ts")).not.toContain("useMail");
  });

  it("signs out everywhere when a social sign-in claims an account", async () => {
    expect(await run("scaffold:auth", "--strategy", "jwt", "--social", "github", "-y")).toBe(0);
    expect(read("src/services/social-auth.service.ts")).toContain("await revokeAllSignIns(user.id!);");
  });

  it("writes a test only when the app has route tests", async () => {
    await run("scaffold:auth", "--strategy", "jwt", "-y");
    expect(exists("test/auth-flows.e2e-spec.ts")).toBe(false);
    write("vitest.e2e.config.mts", "export default {};\n");
    expect(await run("scaffold:auth", "--strategy", "jwt", "-y", "-f")).toBe(0);
    expect(read("test/auth-flows.e2e-spec.ts")).toContain("describe('refresh and logout'");
    expect(read("test/auth-flows.e2e-spec.ts")).not.toContain("Mailer");
  });
});

describe("scaffold:auth --password-reset and --verify-email", () => {
  it("adds the tables, mails, routes, useMail() and APP_URL", async () => {
    expect(await run("scaffold:auth", "--strategy", "both", "--password-reset", "--verify-email", "-y")).toBe(0);
    expect(migrations()).toContain("create_auth_tokens_table.ts");
    const controller = read("src/controllers/account.controller.ts");
    for (const route of ["/forgot-password", "/reset-password", "/verify-email"]) {
      expect(controller).toMatch(new RegExp(`@Post\\('${route}'\\)\\n\\s*@RateLimit\\(`));
    }
    expect(controller).toMatch(/@Authorized\(\)\n\s*@Post\('\/verify-email\/resend'\)\n\s*@RateLimit\(/);
    const service = read("src/services/account.service.ts");
    // The mail goes to the address on file, after the answer.
    expect(service).toContain("const to = user.email!;");
    expect(service).toContain("await revokeAllSignIns(user.id!);");
    expect(service).toContain("ApiKey.where");
    expect(read("src/services/auth.service.ts")).toContain("this.account.sendVerification(user);");
    const links = read("src/auth/links.ts");
    expect(links).toContain("process.env.APP_URL");
    expect(links).not.toMatch(/headers|request\./);
    const app = read("src/app.ts");
    expect(app).toContain("app.useMail();");
    expect(app).not.toContain("import { useMail }");
    expect(app).toContain("[HomeController, AuthController, AccountController]");
    expect(read(".env")).toContain("APP_URL=http://localhost:4000");
  });

  it("adds only what was asked for", async () => {
    expect(await run("scaffold:auth", "--strategy", "jwt", "--password-reset", "-y")).toBe(0);
    expect(exists("src/mail/reset-password.mail.ts")).toBe(true);
    expect(exists("src/mail/verify-email.mail.ts")).toBe(false);
    expect(read("src/controllers/account.controller.ts")).not.toContain("verify-email");
    expect(read("src/services/auth.service.ts")).not.toContain("AccountService");
  });

  it("adds email_verified_at to an existing users table", async () => {
    await run("make:model", "User", "--fields", "name,email:unique,password", "-y");
    expect(await run("scaffold:auth", "--strategy", "jwt", "--verify-email", "-y")).toBe(0);
    const alter = fs.readdirSync(path.join(tmp, "src/database/migrations")).find((f) => f.includes("add_auth_columns"))!;
    expect(read("src/database/migrations", alter)).toContain("table.timestamp('email_verified_at').nullable();");
  });

  it("explains why API keys alone don't support them", async () => {
    expect(await run("scaffold:auth", "--strategy", "api-key", "--password-reset", "-y")).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("--password-reset needs --strategy jwt or both"));
    expect(exists("src/auth")).toBe(false);
  });
});

describe("scaffold:rbac", () => {
  it("adds roles to existing users, without sign-in", async () => {
    await run("make:model", "User", "--template", "user", "-y");
    expect(await run("scaffold:rbac", "--roles", "multiple", "--permissions", "-y")).toBe(0);
    expect(exists("src/controllers/auth.controller.ts")).toBe(false);
    expect(exists("src/auth/authentication.ts")).toBe(false);
    expect(read("src/models/user.model.ts")).toContain("@BelongsToMany(() => Role");
    const app = read("src/app.ts");
    expect(app).toContain("app.useAuthorization(AppAuthorization);");
    expect(app).not.toContain("useAuthentication");
  });

  it("is reused as is by a later scaffold:auth with the same roles", async () => {
    await run("scaffold:rbac", "--roles", "multiple", "--no-permissions", "-y");
    const rbac = read("src/auth/rbac.ts");
    expect(await run("scaffold:auth", "--strategy", "jwt", "--roles", "multiple", "--no-permissions", "-y")).toBe(0);
    expect(read("src/auth/rbac.ts")).toBe(rbac);
    expect(migrations().filter((f) => f.includes("roles"))).toEqual(["create_roles_table.ts", "create_user_roles_table.ts"]);
  });

  it("needs roles", async () => {
    expect(await run("scaffold:rbac", "--roles", "none", "-y")).toBe(1);
  });
});

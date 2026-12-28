/**
 * Source of the files `scaffold:auth` and `scaffold:rbac` write. Each renderer
 * gets the plan (strategy, role mode, permissions) and the columns the
 * users table ends up with, so the code only uses columns that exist.
 */

export type AuthStrategy = "jwt" | "api-key" | "both";
export type RoleMode = "none" | "single" | "multiple";

/** Models whose columns the generated code reads or writes. */
export type AuthModel = "User" | "ApiKey" | "SocialAccount" | "RefreshToken" | "AuthToken";

export interface AuthPlan {
  /** Undefined for `scaffold:rbac` (no sign-in endpoints). */
  strategy?: AuthStrategy;
  roles: RoleMode;
  permissions: boolean;
  /** Social sign-in providers (`--social`), in order. Empty without. */
  social: SocialProvider[];
  /** `--password-reset`: forgot-password and reset-password routes. */
  passwordReset: boolean;
  /** `--verify-email`: a mail that confirms a new user's address. */
  verifyEmail: boolean;
  /** The app's `setGlobalPrefix()`, e.g. `/api`; `""` without. */
  routePrefix?: string;
  /** The property a model has for a column: `roleId` for `role_id`, unless the project names them alike. */
  property: (model: AuthModel, column: string) => string;
  /** Columns of the users table. */
  userColumns: Set<string>;
  /** Columns of the users table that may be NULL. */
  nullableUserColumns: Set<string>;
}

/** The choices alone, before the users table is known. */
export type AuthChoice = Omit<AuthPlan, "property" | "userColumns" | "nullableUserColumns">;

/** Providers `scaffold:auth --social` knows, with their factory and .env keys. */
export const SOCIAL_PROVIDERS = {
  google: { factory: "google", env: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] },
  github: { factory: "github", env: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"] },
  microsoft: { factory: "microsoft", env: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"] },
  apple: { factory: "apple", env: ["APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"] },
  facebook: { factory: "facebook", env: ["FACEBOOK_CLIENT_ID", "FACEBOOK_CLIENT_SECRET"] },
  x: { factory: "x", env: ["X_CLIENT_ID", "X_CLIENT_SECRET"] },
  discord: { factory: "discord", env: ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET"] },
  linkedin: { factory: "linkedin", env: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"] },
} as const;
export type SocialProvider = keyof typeof SOCIAL_PROVIDERS;

export const usesSocial = (p: AuthChoice) => p.social.length > 0;

export const usesJwt = (p: AuthChoice) => p.strategy === "jwt" || p.strategy === "both";
export const usesApiKeys = (p: AuthChoice) => p.strategy === "api-key" || p.strategy === "both";
/** Mails links with single-use tokens. */
export const usesAccount = (p: AuthChoice) => p.passwordReset || p.verifyEmail;
export const usesRoles = (p: AuthChoice) => p.roles !== "none";

/** Import paths between the generated files, relative to each file. */
export interface Paths {
  /** From `src/auth/` to `src/models/`, etc. */
  rel(from: string, to: string): string;
}

/** The relation path `authenticate` eager loads: `roles.permissions`, `role`, … */
export function rolesRelation(plan: AuthPlan): string | undefined {
  if (!usesRoles(plan)) return undefined;
  const base = plan.roles === "single" ? "role" : "roles";
  return plan.permissions ? `${base}.permissions` : base;
}

const lines = (...parts: (string | false | undefined)[]) => parts.filter((p): p is string => typeof p === "string").join("\n");

export function renderJwt(): string {
  return `import { sign, verify, type SignOptions } from "jsonwebtoken";

/**
 * HS256 access tokens signed with JWT_SECRET, valid for JWT_EXPIRES_IN
 * (default "15m"). Both are read from .env. A token can't be taken back before
 * it expires, so keep the time short: clients get a new one at /auth/refresh.
 */

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) {
    throw new Error("Set JWT_SECRET in .env to a random string of at least 32 characters.");
  }
  return value;
}

export function tokenLifetime(): string {
  return process.env.JWT_EXPIRES_IN || "15m";
}

export function signToken(userId: number): string {
  return sign({}, secret(), {
    algorithm: "HS256",
    subject: String(userId),
    expiresIn: tokenLifetime() as SignOptions["expiresIn"],
  });
}

/** The user id of a valid, unexpired token, or null. */
export function verifyToken(token: string): number | null {
  const key = secret();
  try {
    const payload = verify(token, key, { algorithms: ["HS256"] });
    const id = typeof payload === "object" ? Number(payload.sub) : NaN;
    return Number.isInteger(id) ? id : null;
  } catch {
    return null;
  }
}
`;
}

export function renderApiKeys(): string {
  return `import { createHash, randomBytes } from "crypto";

/**
 * API keys: \`mk_\` and 43 random characters. Only the SHA-256 hash is stored,
 * so a key can be shown once, when it is created.
 */

/** Request header carrying the key (lower-case, as Node reads headers). */
export const API_KEY_HEADER = "x-api-key";

export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const key = \`mk_\${randomBytes(32).toString("base64url")}\`;
  return { key, prefix: key.slice(0, 11), hash: hashApiKey(key) };
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}
`;
}

export function renderAuthentication(plan: AuthPlan, p: Paths): string {
  const file = "src/auth/authentication.ts";
  const relation = rolesRelation(plan);
  const query = relation ? `User.with(${JSON.stringify(relation)}).where("id", id).first()` : `User.where("id", id).first()`;
  const active = plan.userColumns.has("is_active");
  const how = [usesJwt(plan) && "an `Authorization: Bearer <token>` header", usesApiKeys(plan) && "an `X-API-Key` header"]
    .filter(Boolean)
    .join(" or ");
  return lines(
    `import { AppService, MeghAuthentication, type HttpRequest, type Row } from "@meghjs/core";`,
    `import { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    usesApiKeys(plan) && `import { ApiKey } from "${p.rel(file, "src/models/api-key.model.ts")}";`,
    usesApiKeys(plan) && `import { API_KEY_HEADER, hashApiKey } from "./api-keys";`,
    usesJwt(plan) && `import { verifyToken } from "./jwt";`,
    ``,
    `/**`,
    ` * Who is calling: ${how}. The user it returns becomes \`request.user\``,
    ` * (\`@AuthUser()\` in controllers)${relation ? `, with \`${relation}\` loaded` : ""}. Registered with`,
    ` * app.useAuthentication(AppAuthentication).`,
    ` */`,
    `@AppService`,
    `export class AppAuthentication extends MeghAuthentication<Row<User>> {`,
    `  async authenticate(request: HttpRequest): Promise<Row<User> | null> {`,
    usesJwt(plan) &&
      lines(
        `    const header = request.headers.authorization;`,
        `    if (typeof header === "string" && header.startsWith("Bearer ")) {`,
        `      const id = verifyToken(header.slice(7).trim());`,
        `      return id === null ? null : this.findUser(id);`,
        `    }`,
      ),
    usesApiKeys(plan) &&
      lines(
        ``,
        `    const key = request.headers[API_KEY_HEADER];`,
        `    if (typeof key === "string" && key !== "") {`,
        `      const record = await ApiKey.findBy("${plan.property("ApiKey", "key_hash")}", hashApiKey(key));`,
        `      if (!record || record.${plan.property("ApiKey", "revoked_at")} || (record.${plan.property("ApiKey", "expires_at")} && record.${plan.property("ApiKey", "expires_at")} <= new Date())) return null;`,
        `      record.${plan.property("ApiKey", "last_used_at")} = new Date();`,
        `      await record.save();`,
        `      return this.findUser(record.${plan.property("ApiKey", "user_id")});`,
        `    }`,
      ),
    `    return null;`,
    `  }`,
    ``,
    `  private async findUser(id: number): Promise<Row<User> | null> {`,
    `    const user = await ${query};`,
    active ? `    return user && user.${plan.property("User", "is_active")} !== false ? user : null;` : `    return user ?? null;`,
    `  }`,
    `}`,
    ``,
  );
}

export function renderAuthorization(plan: AuthPlan, p: Paths): string {
  const file = "src/auth/authorization.ts";
  const roles = usesRoles(plan);
  return lines(
    `import { CanAuthorize, UnauthorizedException, type HttpRequest, type Row } from "@meghjs/core";`,
    `import type { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    roles && `import { ${plan.permissions ? "hasPermission, hasRole" : "hasRole"} } from "./rbac";`,
    ``,
    `export type AuthorizeOptions = {`,
    roles && `  /** Any of these roles (slug or name). */`,
    roles && `  roles?: string[];`,
    plan.permissions && `  /** Any of these permissions. */`,
    plan.permissions && `  permissions?: string[];`,
    `};`,
    ``,
    `/**`,
    ` * \`@Authorized()\`: the caller must be signed in (401 otherwise).`,
    roles && ` * \`@Authorized({ roles: ["admin"] })\`: and have one of these roles (403 otherwise).`,
    plan.permissions && ` * \`@Authorized({ permissions: ["users.manage"] })\`: and one of these permissions.`,
    ` * Registered with app.useAuthorization(AppAuthorization).`,
    ` */`,
    `@CanAuthorize`,
    `export class AppAuthorization {`,
    `  async authorize(request: HttpRequest, options: AuthorizeOptions = {}): Promise<boolean> {`,
    `    const user = request.user as Row<User> | undefined;`,
    `    if (!user) throw new UnauthorizedException("Sign in to continue.");`,
    roles && `    if (options.roles?.length && !(await hasRole(user, options.roles))) return false;`,
    plan.permissions &&
      `    if (options.permissions?.length && !(await hasPermission(user, options.permissions))) return false;`,
    roles ? `    return true;` : lines(`    void options;`, `    return true;`),
    `  }`,
    `}`,
    ``,
  );
}

export function renderRbac(plan: AuthPlan, p: Paths): string {
  const file = "src/auth/rbac.ts";
  const single = plan.roles === "single";
  return lines(
    `import type { Row } from "@meghjs/core";`,
    `import { Role } from "${p.rel(file, "src/models/role.model.ts")}";`,
    plan.permissions && `import type { Permission } from "${p.rel(file, "src/models/permission.model.ts")}";`,
    `import type { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    ``,
    `/**`,
    single
      ? ` * Role checks. Each user has at most one role (users.role_id).`
      : ` * Role checks. A user has any number of roles (the user_roles table).`,
    plan.permissions && ` * Roles grant permissions (the role_permissions table).`,
    ` * Relations loaded by AppAuthentication are used as they are; otherwise they are queried.`,
    ` */`,
    ``,
    `/** The user's roles. */`,
    `export async function rolesOf(user: Row<User>): Promise<Row<Role>[]> {`,
    single
      ? lines(
          `  const loaded: unknown = (user as { role?: unknown }).role;`,
          `  if (loaded && typeof loaded === "object") return [loaded as Row<Role>];`,
          `  if (user.${plan.property("User", "role_id")} == null) return [];`,
          `  const role = await Role.find(user.${plan.property("User", "role_id")});`,
          `  return role ? [role] : [];`,
        )
      : lines(
          `  const loaded: unknown = (user as { roles?: unknown }).roles;`,
          `  if (Array.isArray(loaded)) return loaded as Row<Role>[];`,
          `  return user.related("roles").get();`,
        ),
    `}`,
    ``,
    `/** Whether the user has any of these roles (slug or name). */`,
    `export async function hasRole(user: Row<User>, roles: string[]): Promise<boolean> {`,
    `  return (await rolesOf(user)).some((role) => roles.includes(role.slug) || roles.includes(role.name));`,
    `}`,
    plan.permissions &&
      lines(
        ``,
        `/** Names of the permissions the user's roles grant. */`,
        `export async function permissionsOf(user: Row<User>): Promise<string[]> {`,
        `  const names = new Set<string>();`,
        `  for (const role of await rolesOf(user)) {`,
        `    const loaded: unknown = (role as { permissions?: unknown }).permissions;`,
        `    const permissions = Array.isArray(loaded)`,
        `      ? (loaded as Row<Permission>[])`,
        `      : await role.related("permissions").get();`,
        `    for (const permission of permissions) names.add(permission.name);`,
        `  }`,
        `  return [...names];`,
        `}`,
        ``,
        `/** Whether the user's roles grant any of these permissions. */`,
        `export async function hasPermission(user: Row<User>, permissions: string[]): Promise<boolean> {`,
        `  const granted = await permissionsOf(user);`,
        `  return permissions.some((name) => granted.includes(name));`,
        `}`,
      ),
    ``,
    single
      ? `/** Give the user the role with this slug (replacing its role). False if there is no such role. */`
      : `/** Give the user the role with this slug. False if there is no such role. */`,
    `export async function assignRole(user: Row<User>, slug: string): Promise<boolean> {`,
    `  const role = await Role.findBy("slug", slug);`,
    `  if (!role) return false;`,
    single
      ? lines(`  user.${plan.property("User", "role_id")} = role.id!;`, `  await user.save();`)
      : lines(
          `  const current = await user.related("roles").get();`,
          `  if (!current.some((r) => r.id === role.id)) await user.related("roles").attach(role);`,
        ),
    `  return true;`,
    `}`,
    ``,
  );
}

export function renderRolesSeeder(plan: AuthPlan, p: Paths, seederFile: string): string {
  return lines(
    `import { defineSeeder } from "@meghjs/core";`,
    plan.permissions && `import { Permission } from "${p.rel(seederFile, "src/models/permission.model.ts")}";`,
    `import { Role } from "${p.rel(seederFile, "src/models/role.model.ts")}";`,
    ``,
    `/** The roles (and permissions) the app starts with. Safe to run again. */`,
    `const ROLES = [`,
    `  { name: "Admin", slug: "admin", description: "Full access" },`,
    `  { name: "User", slug: "user", description: "A signed-up user" },`,
    `];`,
    plan.permissions &&
      lines(
        ``,
        `/** Permissions per role slug. Check them with @Authorized({ permissions: [...] }). */`,
        `const PERMISSIONS: Record<string, string[]> = {`,
        `  admin: ["users.view", "users.manage", "roles.manage"],`,
        `  user: [],`,
        `};`,
      ),
    ``,
    `export default defineSeeder({`,
    `  async run() {`,
    `    for (const data of ROLES) {`,
    plan.permissions
      ? `      const role = (await Role.findBy("slug", data.slug)) ?? (await Role.create(data));`
      : lines(`      if (await Role.findBy("slug", data.slug)) continue;`, `      await Role.create(data);`),
    plan.permissions &&
      lines(
        `      const granted = await role.related("permissions").get();`,
        `      for (const name of PERMISSIONS[data.slug] ?? []) {`,
        `        const permission =`,
        `          (await Permission.findBy("name", name)) ??`,
        `          (await Permission.create({ name, group: name.split(".")[0], description: null }));`,
        `        if (!granted.some((p) => p.id === permission.id)) await role.related("permissions").attach(permission);`,
        `      }`,
      ),
    `    }`,
    `  },`,
    `});`,
    ``,
  );
}

export function renderAuthDto(plan: AuthPlan): string {
  const api = usesApiKeys(plan);
  const name = plan.userColumns.has("name");
  const jwt = usesJwt(plan);
  const validators = ["IsEmail", "IsString", "MaxLength", "MinLength", ...(api ? ["IsDate", "IsOptional", "Type"] : [])].sort();
  return lines(
    `import { ${validators.join(", ")} } from "@meghjs/core";`,
    ``,
    `/** \`POST /auth/register\` */`,
    `export class RegisterDto {`,
    name && lines(`  @IsString()`, `  @MaxLength(255)`, `  name!: string;`, ``),
    `  @IsEmail()`,
    `  @MaxLength(255)`,
    `  email!: string;`,
    ``,
    `  @IsString()`,
    `  @MinLength(8)`,
    `  @MaxLength(128)`,
    `  password!: string;`,
    `}`,
    ``,
    `/** \`POST /auth/login\` */`,
    `export class LoginDto {`,
    `  @IsEmail()`,
    `  email!: string;`,
    ``,
    `  @IsString()`,
    `  password!: string;`,
    `}`,
    jwt &&
      lines(
        ``,
        `/** \`POST /auth/refresh\` and \`POST /auth/logout\` */`,
        `export class RefreshTokenDto {`,
        `  @IsString()`,
        `  @MaxLength(100)`,
        `  refreshToken!: string;`,
        `}`,
      ),
    api &&
      lines(
        ``,
        `/** \`POST /auth/api-keys\` */`,
        `export class CreateApiKeyDto {`,
        `  @IsString()`,
        `  @MaxLength(100)`,
        `  name!: string;`,
        ``,
        `  @IsOptional()`,
        `  @Type(() => Date)`,
        `  @IsDate()`,
        `  ${plan.property("ApiKey", "expires_at")}?: Date;`,
        `}`,
      ),
    ``,
  );
}

export function renderAuthService(plan: AuthPlan, p: Paths): string {
  const file = "src/services/auth.service.ts";
  const jwt = usesJwt(plan);
  const api = usesApiKeys(plan);
  const cols = plan.userColumns;
  const coreImports = ["AppService", "BadRequestException", "Hash", "UnauthorizedException", ...(api ? ["NotFoundException"] : [])].sort();
  const dtos = ["LoginDto", "RegisterDto", ...(api ? ["CreateApiKeyDto"] : [])].sort();
  const active = cols.has("is_active");
  const createFields = [cols.has("name") && "name: input.name", "email: input.email", "password: await this.hash.make(input.password)"]
    .filter(Boolean)
    .join(", ");
  return lines(
    `import { ${coreImports.join(", ")}, type Row } from "@meghjs/core";`,
    `import { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    api && `import { ApiKey } from "${p.rel(file, "src/models/api-key.model.ts")}";`,
    `import { ${dtos.join(", ")} } from "${p.rel(file, "src/dtos/auth.dto.ts")}";`,
    jwt && `import { signToken, tokenLifetime } from "${p.rel(file, "src/auth/jwt.ts")}";`,
    jwt &&
      `import { issueRefreshToken, revokeAllSignIns, revokeSignIn, rotateRefreshToken } from "${p.rel(file, "src/auth/refresh-tokens.ts")}";`,
    api && `import { generateApiKey } from "${p.rel(file, "src/auth/api-keys.ts")}";`,
    usesRoles(plan) && `import { assignRole } from "${p.rel(file, "src/auth/rbac.ts")}";`,
    plan.verifyEmail && `import { AccountService } from "${p.rel(file, "src/services/account.service.ts")}";`,
    ``,
    usesRoles(plan) && `/** Role given to users who register (created by the roles seeder). */`,
    usesRoles(plan) && `const DEFAULT_ROLE = "user";`,
    usesRoles(plan) && ``,
    `@AppService`,
    `export class AuthService {`,
    plan.verifyEmail
      ? lines(
          `  constructor(`,
          `    private readonly hash: Hash,`,
          `    private readonly account: AccountService,`,
          `  ) {}`,
        )
      : `  constructor(private readonly hash: Hash) {}`,
    ``,
    `  async register(input: RegisterDto) {`,
    `    if (await User.findBy("email", input.email)) {`,
    `      throw new BadRequestException("That email is already registered.");`,
    `    }`,
    `    const user = await User.create({ ${createFields} });`,
    usesRoles(plan) && `    await assignRole(user, DEFAULT_ROLE);`,
    plan.verifyEmail && `    this.account.sendVerification(user);`,
    `    return this.issue(user);`,
    `  }`,
    ``,
    `  async login(input: LoginDto) {`,
    `    const user = await User.findBy("email", input.email);`,
    `    const valid = !!user && !!user.password && (await this.hash.check(input.password, user.password));`,
    cols.has("is_active")
      ? `    if (!user || !valid || user.${plan.property("User", "is_active")} === false) throw new UnauthorizedException("Invalid email or password.");`
      : `    if (!user || !valid) throw new UnauthorizedException("Invalid email or password.");`,
    `    // Hashes made with older settings (or another driver) are upgraded at sign-in.`,
    `    const rehash = this.hash.needsRehash(user.password!);`,
    `    if (rehash) user.password = await this.hash.make(input.password);`,
    cols.has("last_login_at")
      ? lines(`    user.${plan.property("User", "last_login_at")} = new Date();`, `    await user.save();`)
      : `    if (rehash) await user.save();`,
    `    return this.issue(user);`,
    `  }`,
    ``,
    usesSocial(plan) &&
      lines(
        `  /** A signed-in response for a user id (from a social sign-in's one-time code). */`,
        `  async issueFor(userId: number) {`,
        `    const user = await User.find(userId);`,
        cols.has("is_active")
          ? `    if (!user || user.${plan.property("User", "is_active")} === false) throw new UnauthorizedException("This account is disabled.");`
          : `    if (!user) throw new UnauthorizedException("This account no longer exists.");`,
        `    return this.issue(user);`,
        `  }`,
        ``,
      ),
    jwt
      ? lines(
          `  /** A new access token for a refresh token, which works once: the answer has the next one. */`,
          `  async refresh(refreshToken: string) {`,
          `    const next = await rotateRefreshToken(refreshToken);`,
          `    const user = next && (await User.find(next.userId));`,
          `    if (!next || !user${active ? ` || user.${plan.property("User", "is_active")} === false` : ""}) {`,
          `      throw new UnauthorizedException("Your session has ended. Sign in again.");`,
          `    }`,
          `    return this.respond(user, next.token);`,
          `  }`,
          ``,
          `  /** End the sign-in a refresh token belongs to. Its access token works until it expires. */`,
          `  async logout(refreshToken: string) {`,
          `    await revokeSignIn(refreshToken);`,
          `    return { message: "Signed out." };`,
          `  }`,
          ``,
          `  /** End every sign-in of the user, on all devices. */`,
          `  async logoutAll(user: Row<User>) {`,
          `    await revokeAllSignIns(user.id!);`,
          `    return { message: "Signed out everywhere." };`,
          `  }`,
          ``,
          `  /** Sign the user in: an access token for the Authorization header, and a refresh token. */`,
          `  ${usesSocial(plan) ? "" : "private "}async issue(user: Row<User>) {`,
          `    return this.respond(user, await issueRefreshToken(user.id!));`,
          `  }`,
          ``,
          `  private respond(user: Row<User>, refreshToken: string) {`,
          `    return {`,
          `      tokenType: "Bearer",`,
          `      accessToken: signToken(user.id!),`,
          `      expiresIn: tokenLifetime(),`,
          `      refreshToken,`,
          `      user,`,
          `    };`,
          `  }`,
        )
      : lines(
          `  /** A signed-in response: a new API key for the X-API-Key header. */`,
          `  ${usesSocial(plan) ? "" : "private "}async issue(user: Row<User>) {`,
          `    const { key } = await this.createApiKey(user, { name: "login" });`,
          `    return { apiKey: key, user };`,
          `  }`,
        ),
    api &&
      lines(
        ``,
        `  listApiKeys(user: Row<User>) {`,
        `    return ApiKey.where("${plan.property("ApiKey", "user_id")}", user.id!).whereNull("${plan.property("ApiKey", "revoked_at")}").orderBy("id", "desc").get();`,
        `  }`,
        ``,
        `  /** A new key. The key itself is only returned here; the database keeps its hash. */`,
        `  async createApiKey(user: Row<User>, input: CreateApiKeyDto) {`,
        `    const { key, prefix, hash } = generateApiKey();`,
        `    const record = await ApiKey.create({`,
        `      ${plan.property("ApiKey", "user_id")}: user.id!,`,
        `      name: input.name,`,
        `      prefix,`,
        `      ${plan.property("ApiKey", "key_hash")}: hash,`,
        `      ${plan.property("ApiKey", "expires_at")}: input.${plan.property("ApiKey", "expires_at")} ?? null,`,
        `    });`,
        `    return { ...record.toJSON(), key };`,
        `  }`,
        ``,
        `  async revokeApiKey(user: Row<User>, id: number) {`,
        `    const record = await ApiKey.where("${plan.property("ApiKey", "user_id")}", user.id!).where("id", id).first();`,
        `    if (!record || record.${plan.property("ApiKey", "revoked_at")}) throw new NotFoundException("API key not found.");`,
        `    record.${plan.property("ApiKey", "revoked_at")} = new Date();`,
        `    await record.save();`,
        `    return { message: "API key revoked." };`,
        `  }`,
      ),
    `}`,
    ``,
  );
}

export function renderAuthController(plan: AuthPlan, p: Paths): string {
  const file = "src/controllers/auth.controller.ts";
  const api = usesApiKeys(plan);
  const core = ["Controller", "AuthUser", "Authorized", "Body", "Get", "Post", "RateLimit", ...(api ? ["Delete", "Param"] : [])].sort();
  const jwt = usesJwt(plan);
  const dtos = ["LoginDto", "RegisterDto", ...(jwt ? ["RefreshTokenDto"] : []), ...(api ? ["CreateApiKeyDto"] : [])].sort();
  return lines(
    `import { ${core.join(", ")}, type Row } from "@meghjs/core";`,
    `import { ${dtos.join(", ")} } from "${p.rel(file, "src/dtos/auth.dto.ts")}";`,
    `import type { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    `import { AuthService } from "${p.rel(file, "src/services/auth.service.ts")}";`,
    ``,
    `@Controller("/auth")`,
    `export class AuthController {`,
    `  constructor(private readonly authService: AuthService) {}`,
    ``,
    `  /** At most 5 sign-ups per client every 15 minutes (429 after), against account spam. */`,
    `  @Post("/register")`,
    `  @RateLimit({ max: 5, window: "15m" })`,
    `  register(@Body() body: RegisterDto) {`,
    `    return this.authService.register(body);`,
    `  }`,
    ``,
    `  /**`,
    `   * At most 5 attempts per client a minute (429 after), against password`,
    `   * guessing; each attempt also costs a password hash. Behind a proxy, set`,
    `   * trustProxy so clients are told apart by their own address.`,
    `   */`,
    `  @Post("/login")`,
    `  @RateLimit({ max: 5, window: "1m" })`,
    `  login(@Body() body: LoginDto) {`,
    `    return this.authService.login(body);`,
    `  }`,
    jwt &&
      lines(
        ``,
        `  @Post("/refresh")`,
        `  @RateLimit({ max: 30, window: "1m" })`,
        `  refresh(@Body() body: RefreshTokenDto) {`,
        `    return this.authService.refresh(body.refreshToken);`,
        `  }`,
        ``,
        `  /** Needs no access token, since that may have expired. */`,
        `  @Post("/logout")`,
        `  @RateLimit({ max: 30, window: "1m" })`,
        `  logout(@Body() body: RefreshTokenDto) {`,
        `    return this.authService.logout(body.refreshToken);`,
        `  }`,
        ``,
        `  @Authorized()`,
        `  @Post("/logout-all")`,
        `  logoutAll(@AuthUser() user: Row<User>) {`,
        `    return this.authService.logoutAll(user);`,
        `  }`,
      ),
    ``,
    `  @Authorized()`,
    `  @Get("/me")`,
    `  me(@AuthUser() user: Row<User>) {`,
    `    return user;`,
    `  }`,
    api &&
      lines(
        ``,
        `  @Authorized()`,
        `  @Get("/api-keys")`,
        `  apiKeys(@AuthUser() user: Row<User>) {`,
        `    return this.authService.listApiKeys(user);`,
        `  }`,
        ``,
        `  @Authorized()`,
        `  @Post("/api-keys")`,
        `  createApiKey(@AuthUser() user: Row<User>, @Body() body: CreateApiKeyDto) {`,
        `    return this.authService.createApiKey(user, body);`,
        `  }`,
        ``,
        `  @Authorized()`,
        `  @Delete("/api-keys/:id")`,
        `  revokeApiKey(@AuthUser() user: Row<User>, @Param("id") id: number) {`,
        `    return this.authService.revokeApiKey(user, Number(id));`,
        `  }`,
      ),
    `}`,
    ``,
  );
}

export function renderSocialConfig(plan: AuthPlan): string {
  const factories = plan.social.map((name) => SOCIAL_PROVIDERS[name].factory);
  const keys = plan.social.flatMap((name) => SOCIAL_PROVIDERS[name].env);
  const prefix = plan.routePrefix ?? "";
  return lines(
    `import { ${[...factories].sort().join(", ")}, type OAuthOptions } from "@meghjs/oauth";`,
    ``,
    `/**`,
    ` * Social sign-in (\`app.useOAuth(oauthOptions())\`). Each provider reads its`,
    ` * keys from .env: ${keys.join(", ")}.`,
    ` * Register each app's callback URL at the provider: APP_URL + ${prefix}/auth/<provider>/callback,`,
    ` * e.g. http://localhost:3000${prefix}/auth/${plan.social[0]}/callback.`,
    ` */`,
    `export function oauthOptions(): OAuthOptions {`,
    `  return {`,
    `    providers: {`,
    ...plan.social.map((name) => `      ${name}: ${SOCIAL_PROVIDERS[name].factory}(),`),
    `    },`,
    prefix &&
      lines(
        `    // The app's routes are under ${JSON.stringify(prefix)} (setGlobalPrefix), so the callback is too.`,
        `    callbackPath: ${JSON.stringify(`${prefix}/auth/:provider/callback`)},`,
      ),
    `    // Frontends a sign-in may send the browser back to (comma-separated origins),`,
    `    // e.g. OAUTH_RETURN_ORIGINS=https://app.example.com`,
    `    allowedReturnOrigins: (process.env.OAUTH_RETURN_ORIGINS ?? "")`,
    `      .split(",")`,
    `      .map((origin) => origin.trim())`,
    `      .filter(Boolean),`,
    `  };`,
    `}`,
    ``,
  );
}

export function renderSocialService(plan: AuthPlan, p: Paths): string {
  const file = "src/services/social-auth.service.ts";
  const cols = plan.userColumns;
  const nullable = plan.nullableUserColumns;
  const passwordNullable = nullable.has("password");
  const emailNullable = nullable.has("email");
  const active = cols.has("is_active");
  const verifiedAt = cols.has("email_verified_at");
  const roles = usesRoles(plan);
  const api = usesApiKeys(plan);
  const jwt = usesJwt(plan);
  const core = ["AppService", "UnauthorizedException", ...(passwordNullable ? [] : ["Hash"])].sort();
  const createFields = [
    cols.has("name") && "name: profile.name ?? email ?? `${profile.provider} user`",
    "email",
    `password: ${passwordNullable ? "null" : "await this.unusablePassword()"}`,
    verifiedAt && `${plan.property("User", "email_verified_at")}: email ? new Date() : null`,
  ].filter(Boolean);
  return lines(
    !passwordNullable && `import { randomBytes } from "crypto";`,
    `import { ${core.join(", ")}, type Row } from "@meghjs/core";`,
    `import type { OAuthProfile } from "@meghjs/oauth";`,
    api && `import { ApiKey } from "${p.rel(file, "src/models/api-key.model.ts")}";`,
    `import { SocialAccount } from "${p.rel(file, "src/models/social-account.model.ts")}";`,
    `import { User } from "${p.rel(file, "src/models/user.model.ts")}";`,
    roles && `import { assignRole } from "${p.rel(file, "src/auth/rbac.ts")}";`,
    jwt && `import { revokeAllSignIns } from "${p.rel(file, "src/auth/refresh-tokens.ts")}";`,
    ``,
    roles && `/** Role given to users who sign up with a provider (created by the roles seeder). */`,
    roles && `const DEFAULT_ROLE = "user";`,
    roles && ``,
    `/**`,
    ` * The user behind a social sign-in:`,
    ` * 1. An account already linked (provider + provider_id): its user.`,
    ` * 2. An email the provider has verified, of an existing user: linked to that user.`,
    ` *    If that user's own email was never verified, its password, sign-ins${api ? " and API keys" : ""} stop`,
    ` *    working: someone could have registered the address before its owner did.`,
    ` * 3. An email the provider has NOT verified, of an existing user: refused. Linking`,
    ` *    it would let anyone who adds that address at the provider take the account.`,
    ` * 4. Otherwise a new user, without a password.`,
    ` */`,
    `@AppService`,
    `export class SocialAuthService {`,
    !passwordNullable && `  constructor(private readonly hash: Hash) {}`,
    !passwordNullable && ``,
    `  async findOrCreate(profile: OAuthProfile): Promise<Row<User>> {`,
    `    const linked = await SocialAccount.where("provider", profile.provider)`,
    `      .where("${plan.property("SocialAccount", "provider_id")}", profile.id)`,
    `      .first();`,
    `    if (linked) return this.usable(await User.find(linked.${plan.property("SocialAccount", "user_id")}));`,
    ``,
    `    const email = profile.emailVerified ? profile.email : null;`,
    `    const existing = profile.email ? await User.findBy("email", profile.email) : null;`,
    `    if (existing && !email) {`,
    `      throw new UnauthorizedException(`,
    `        "An account already uses this email. Sign in to it with your password.",`,
    `      );`,
    `    }`,
    `    const user = existing ? await this.claim(this.usable(existing)) : await this.create(profile, email);`,
    `    await SocialAccount.create({`,
    `      ${plan.property("SocialAccount", "user_id")}: user.id!,`,
    `      provider: profile.provider,`,
    `      ${plan.property("SocialAccount", "provider_id")}: profile.id,`,
    `      email: profile.email,`,
    `    });`,
    `    return user;`,
    `  }`,
    ``,
    `  private usable(user: Row<User> | null | undefined): Row<User> {`,
    active
      ? `    if (!user || user.${plan.property("User", "is_active")} === false) throw new UnauthorizedException("This account is disabled.");`
      : `    if (!user) throw new UnauthorizedException("This account no longer exists.");`,
    `    return user;`,
    `  }`,
    ``,
    `  /** Link an existing user by a verified email (rule 2). */`,
    `  private async claim(user: Row<User>): Promise<Row<User>> {`,
    verifiedAt ? `    if (user.${plan.property("User", "email_verified_at")}) return user;` : `    // There's no email_verified_at column, so the address was never verified here.`,
    `    user.password = ${passwordNullable ? "null" : "await this.unusablePassword()"};`,
    verifiedAt && `    user.${plan.property("User", "email_verified_at")} = new Date();`,
    `    await user.save();`,
    api && `    await ApiKey.where("${plan.property("ApiKey", "user_id")}", user.id!).whereNull("${plan.property("ApiKey", "revoked_at")}").update({ ${plan.property("ApiKey", "revoked_at")}: new Date() });`,
    jwt && `    await revokeAllSignIns(user.id!);`,
    `    return user;`,
    `  }`,
    ``,
    `  private async create(profile: OAuthProfile, email: string | null): Promise<Row<User>> {`,
    !emailNullable &&
      lines(
        `    // users.email can't be NULL, so the provider must share a verified email.`,
        `    if (!email) {`,
        `      throw new UnauthorizedException(`,
        "        `Your ${profile.provider} account didn't share a verified email, which this app needs.`,",
        `      );`,
        `    }`,
      ),
    `    const user = await User.create({`,
    ...createFields.map((f) => `      ${f},`),
    `    });`,
    roles && `    await assignRole(user, DEFAULT_ROLE);`,
    `    return user;`,
    `  }`,
    !passwordNullable &&
      lines(
        ``,
        `  /** users.password can't be NULL: a hash of a random secret nobody knows. */`,
        `  private unusablePassword(): Promise<string> {`,
        `    return this.hash.make(randomBytes(32).toString("hex"));`,
        `  }`,
      ),
    `}`,
    ``,
  );
}

export function renderSocialController(plan: AuthPlan, p: Paths): string {
  const file = "src/controllers/social-auth.controller.ts";
  return lines(
    `import { Body, Controller, Get, Param, Post, Query, RateLimit, Results } from "@meghjs/core";`,
    `import { OAuthManager } from "@meghjs/oauth";`,
    `import { AuthService } from "${p.rel(file, "src/services/auth.service.ts")}";`,
    `import { SocialAuthService } from "${p.rel(file, "src/services/social-auth.service.ts")}";`,
    ``,
    `/**`,
    ` * Social sign-in for ${plan.social.join(", ")}.`,
    ` * - Browsers: GET /auth/<provider>?returnTo=... goes to the provider; its callback`,
    ` *   sends the browser to returnTo (default "/") with a one-time ?code=, which the`,
    ` *   frontend POSTs to /auth/social/exchange for the same response as /auth/login.`,
    ` *   A single-page app should also send codeChallenge (PKCE S256) and then its codeVerifier.`,
    ` * - Mobile apps: POST /auth/<provider>/token with the idToken (or accessToken) the`,
    ` *   provider's SDK returned.`,
    ` * Anyone can post to the exchange and token routes, so they have rate limits of their own.`,
    ` */`,
    `@Controller("/auth")`,
    `export class SocialAuthController {`,
    `  constructor(`,
    `    private readonly oauth: OAuthManager,`,
    `    private readonly social: SocialAuthService,`,
    `    private readonly auth: AuthService,`,
    `  ) {}`,
    ``,
    `  @Post("/social/exchange")`,
    `  @RateLimit({ max: 10, window: "1m" })`,
    `  async exchange(@Body() body: { code?: string; codeVerifier?: string }) {`,
    `    const { userId } = await this.oauth.exchangeCode<{ userId: number }>(body.code, {`,
    `      codeVerifier: body.codeVerifier,`,
    `    });`,
    `    return this.auth.issueFor(userId);`,
    `  }`,
    ``,
    `  @Get("/:provider")`,
    `  signIn(`,
    `    @Param("provider") provider: string,`,
    `    @Query("returnTo", { required: false }) returnTo?: string,`,
    `    @Query("codeChallenge", { required: false }) codeChallenge?: string,`,
    `  ) {`,
    `    return this.oauth.redirect(provider, { returnTo, codeChallenge });`,
    `  }`,
    ``,
    `  @Get("/:provider/callback")`,
    `  async callback(@Param("provider") provider: string) {`,
    `    const { profile, returnTo, codeChallenge } = await this.oauth.callback(provider);`,
    `    const user = await this.social.findOrCreate(profile);`,
    `    const code = await this.oauth.issueCode({ userId: user.id }, { codeChallenge });`,
    `    // returnTo is a path here or on one of allowedReturnOrigins: useOAuth() checked it.`,
    `    return Results.Redirect(withCode(returnTo ?? "/", code), { allowExternal: true });`,
    `  }`,
    ``,
    `  // Apple (and any provider using response_mode=form_post) POSTs the callback.`,
    `  @Post("/:provider/callback")`,
    `  postCallback(@Param("provider") provider: string) {`,
    `    return this.callback(provider);`,
    `  }`,
    ``,
    `  @Post("/:provider/token")`,
    `  @RateLimit({ max: 10, window: "1m" })`,
    `  async token(`,
    `    @Param("provider") provider: string,`,
    `    @Body() body: { idToken?: string; accessToken?: string; nonce?: string },`,
    `  ) {`,
    `    const profile = await this.oauth.verifyToken(provider, body);`,
    `    return this.auth.issue(await this.social.findOrCreate(profile));`,
    `  }`,
    `}`,
    ``,
    `/** \`target\` with ?code= (or &code=) added before any #fragment. */`,
    `function withCode(target: string, code: string): string {`,
    `  const at = target.indexOf("#");`,
    `  const base = at === -1 ? target : target.slice(0, at);`,
    `  const hash = at === -1 ? "" : target.slice(at);`,
    "  return `${base}${base.includes(\"?\") ? \"&\" : \"?\"}code=${code}${hash}`;",
    `}`,
    ``,
  );
}

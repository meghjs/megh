import crypto from "crypto";
import fs from "fs";
import path from "path";
import { CliError } from "../errors";
import { databasePaths } from "../commands/migrate";
import { log } from "../utils/log";
import { syncEnvTypes } from "../utils/env-types";
import { requireProjectRoot, writeFileSafe } from "../utils/project";
import { columnForProperty, propertyForColumn, usesCamelCaseProperties } from "../utils/column-naming";
import { coreRange } from "../utils/stubs";
import { adaptOrmImports } from "../utils/orm-imports";
import { matchQuotes } from "../utils/quotes";
import { formatGeneratedTs, isEsmProject, withJsExtensions } from "../utils/module-format";
import { firstFreeTimestamp, generatedFiles, makeModel, migrationTimestamp, syncModel } from "./make";
import { readMigrationSchema } from "./migration-schema";
import { patchModel, type ModelPatch } from "./patch-model";
import { declaredProperties } from "./resource";
import { scaffold, type Target } from "./scaffold";
import { allDomains, findTemplate, type ModelTemplate } from "../templates";
import { parseFieldSpec, type FieldDef } from "../templates/fields";
import { renderColumn } from "../templates/migration";
import { cascadeEdges, limitCascadePaths } from "../templates/cascade";
import { projectDialect, type Dialect } from "../utils/dialect";
import { detectPackageManager, formatCommand, runCommand, type CommandLine, type Runner } from "../utils/package-manager";
import {
  renderApiKeys,
  renderAuthController,
  renderAuthDto,
  renderAuthentication,
  renderAuthorization,
  renderAuthService,
  renderJwt,
  renderRbac,
  renderRolesSeeder,
  renderSocialConfig,
  renderSocialController,
  renderSocialService,
  SOCIAL_PROVIDERS,
  usesAccount,
  usesApiKeys,
  usesSocial,
  usesJwt,
  usesRoles,
  type AuthChoice,
  type AuthPlan,
  type AuthStrategy,
  type Paths,
  type RoleMode,
  type SocialProvider,
} from "./auth-files";

import {
  renderAccountController,
  renderAccountDto,
  renderAccountService,
  renderAuthLinks,
  renderAuthTest,
  renderAuthTokens,
  renderRefreshTokens,
  renderResetPasswordMail,
  renderVerifyEmailMail,
} from "./auth-account-files";

export type { AuthStrategy, RoleMode, SocialProvider } from "./auth-files";
export const SOCIAL_PROVIDER_NAMES = Object.keys(SOCIAL_PROVIDERS) as SocialProvider[];
export const AUTH_STRATEGIES: readonly AuthStrategy[] = ["jwt", "api-key", "both"];
export const ROLE_MODES: readonly RoleMode[] = ["none", "single", "multiple"];

export type AuthOptions = {
  cwd?: string;
  /** scaffold:auth only. Prompted for when missing in a terminal; default `jwt`. */
  strategy?: string;
  /** Prompted for when missing in a terminal; default `none` for scaffold:auth, `multiple` for scaffold:rbac. */
  roles?: string;
  /** Roles grant permissions. Prompted for when missing in a terminal. */
  permissions?: boolean;
  /** scaffold:auth only: social sign-in providers, comma-separated (`google,github`). */
  social?: string;
  /** scaffold:auth with JWTs only: reset a forgotten password by email. */
  passwordReset?: boolean;
  /** scaffold:auth with JWTs only: confirm a new user's email address. */
  verifyEmail?: boolean;
  /** Overwrite generated auth files that already exist. */
  force?: boolean;
  /** Prompt when run in a terminal. */
  interactive?: boolean;
  /**
   * scaffold:auth only. Add the packages to package.json without installing
   * them. Also enabled by the `MEGH_SKIP_INSTALL=1` environment variable.
   */
  skipInstall?: boolean;
  /** Runs the install command (tests). */
  run?: Runner;
  /** Clock for migration timestamps (tests). */
  now?: Date;
};

const relPath = (root: string, file: string) => path.relative(root, file).split(path.sep).join("/");

const paths: Paths = {
  rel(from, to) {
    let rel = path.posix.relative(path.posix.dirname(from), to).replace(/\.ts$/, "");
    if (!rel.startsWith(".")) rel = "./" + rel;
    return rel;
  },
};

const isInteractive = (o: AuthOptions) =>
  o.interactive === true && process.stdin.isTTY === true && process.stdout.isTTY === true;

async function ask(opts: AuthOptions, withStrategy: boolean, defaultRoles: RoleMode) {
  let strategy = opts.strategy as AuthStrategy | undefined;
  let roles = opts.roles as RoleMode | undefined;
  let permissions = opts.permissions;
  let social: SocialProvider[] | undefined;
  if (opts.social !== undefined) {
    if (!withStrategy) throw new CliError("--social needs scaffold:auth.");
    const names = opts.social.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const unknown = names.filter((n) => !SOCIAL_PROVIDER_NAMES.includes(n as SocialProvider));
    if (unknown.length || !names.length) {
      throw new CliError(
        `Unknown --social provider${unknown.length > 1 ? "s" : ""} "${unknown.join(", ")}". Choose from: ${SOCIAL_PROVIDER_NAMES.join(", ")}.`,
      );
    }
    social = [...new Set(names)] as SocialProvider[];
  }
  if (strategy !== undefined && !AUTH_STRATEGIES.includes(strategy)) {
    throw new CliError(`Unknown strategy "${strategy}". Choose from: ${AUTH_STRATEGIES.join(", ")}.`);
  }
  if (roles !== undefined && !ROLE_MODES.includes(roles)) {
    throw new CliError(`Unknown --roles "${roles}". Choose from: ${ROLE_MODES.join(", ")}.`);
  }
  let { passwordReset, verifyEmail } = opts;
  // A reset signs the user out everywhere, which API keys have no notion of.
  const noAccount = () => {
    if (strategy !== "api-key" || !(passwordReset || verifyEmail)) return;
    const flag = passwordReset ? "--password-reset" : "--verify-email";
    throw new CliError(
      `${flag} needs --strategy jwt or both. With api-key alone, signing in creates a permanent API key instead of a session, ` +
        "so there is no session for these links to end or confirm.",
    );
  };
  noAccount();
  if (isInteractive(opts)) {
    const prompt = (await import("inquirer")).default;
    if (withStrategy && !strategy) {
      ({ strategy } = await prompt.prompt([
        {
          type: "list",
          name: "strategy",
          message: "How do clients sign in?",
          choices: [
            { name: "JWT: POST /auth/login returns a Bearer token", value: "jwt" },
            { name: "API keys: X-API-Key header, keys created per user", value: "api-key" },
            { name: "Both: Bearer tokens and API keys", value: "both" },
          ],
          default: "jwt",
        },
      ]));
    }
    if (!roles) {
      ({ roles } = await prompt.prompt([
        {
          type: "list",
          name: "roles",
          message: "Roles (RBAC):",
          choices: [
            { name: "None", value: "none" },
            { name: "Single: one role per user (users.role_id)", value: "single" },
            { name: "Multiple: any number of roles per user (user_roles)", value: "multiple" },
          ],
          default: defaultRoles,
        },
      ]));
    }
    if (withStrategy && social === undefined) {
      ({ social } = await prompt.prompt([
        {
          type: "checkbox",
          name: "social",
          message: "Social sign-in (space to pick, enter for none):",
          choices: SOCIAL_PROVIDER_NAMES,
        },
      ]));
    }
    noAccount();
    if (withStrategy && strategy !== "api-key" && passwordReset === undefined && verifyEmail === undefined) {
      const { account } = await prompt.prompt([
        {
          type: "checkbox",
          name: "account",
          message: "Emails (space to pick, enter for none):",
          choices: [
            { name: "Password reset: a link to choose a new password", value: "reset" },
            { name: "Email verification: a link that confirms a new user's address", value: "verify" },
          ],
        },
      ]);
      passwordReset = account.includes("reset");
      verifyEmail = account.includes("verify");
    }
    if (roles !== "none" && permissions === undefined) {
      ({ permissions } = await prompt.prompt([
        { type: "confirm", name: "permissions", message: "Should roles grant permissions?", default: true },
      ]));
    }
  }
  roles ??= defaultRoles;
  return {
    strategy: withStrategy ? (strategy ?? "jwt") : undefined,
    roles,
    permissions: roles !== "none" && permissions === true,
    social: withStrategy ? (social ?? []) : [],
    passwordReset: withStrategy && passwordReset === true,
    verifyEmail: withStrategy && verifyEmail === true,
  };
}

/** Tables the plan needs, as templates. */
function tableTemplates(projectRoot: string, plan: AuthChoice): { users: ModelTemplate; others: ModelTemplate[] } {
  const domains = allDomains(projectRoot);
  const t = (name: string) => findTemplate(domains, `common/${name}`);
  let users = t("user");
  // Social-only users have no password, and some providers share no verified email.
  if (usesSocial(plan)) {
    users = {
      ...users,
      fields: users.fields.map((f) => (f.name === "password" || f.name === "email" ? { ...f, nullable: true } : f)),
    };
  }
  if (plan.roles === "single") users = { ...users, fields: [...users.fields, ...parseFieldSpec("role_id:nullOnDelete")] };
  const others: ModelTemplate[] = [];
  if (usesRoles(plan)) others.push(t("role"));
  if (plan.permissions) others.push(t("permission"), t("role_permission"));
  if (plan.roles === "multiple") others.push(t("user_role"));
  if (usesApiKeys(plan)) others.push(t("api_key"));
  if (usesJwt(plan)) others.push(t("refresh_token"));
  if (usesAccount(plan)) others.push(t("auth_token"));
  if (usesSocial(plan)) others.push(t("social_account"));
  return { users, others };
}

/** Columns the users table needs for this plan. */
function requiredUserColumns(plan: AuthChoice, users: ModelTemplate): FieldDef[] {
  const names = [...(plan.strategy ? ["email", "password"] : []), ...(plan.verifyEmail ? ["email_verified_at"] : []), ...(plan.roles === "single" ? ["role_id"] : [])];
  return users.fields.filter((f) => names.includes(f.name));
}

/** `schema.table("users", ...)` adding columns to an existing table. They are nullable: the table may have rows. */
function renderAlterMigration(table: string, fields: FieldDef[], dialect?: Dialect): string {
  const add = fields.map((f) => `      ${renderColumn({ ...f, nullable: true }, dialect)}`).join("\n");
  return `import { defineMigration } from "@meghjs/core";

export default defineMigration({
  async up(schema) {
    await schema.table(${JSON.stringify(table)}, (table) => {
${add}
    });
  },

  async down(schema) {
    await schema.table(${JSON.stringify(table)}, (table) => {
      table.dropColumn(${fields.map((f) => JSON.stringify(f.name)).join(", ")});
    });
  },
});
`;
}

const hideColumns = (columns: string[]) => ({
  has: /\btoJSON\s*\(/,
  code: [
    `  /** Never send ${columns.join(" or ")} in responses. */`,
    `  toJSON(): Record<string, unknown> {`,
    `    const json = super.toJSON();`,
    ...columns.map((c) => `    delete json.${c};`),
    `    return json;`,
    `  }`,
  ].join("\n"),
});

function patchModels(projectRoot: string, plan: AuthPlan) {
  const files = (name: string) => generatedFiles(projectRoot, name).model;
  const hidden = ["password", "remember_token"]
    .filter((c) => plan.userColumns.has(c))
    .map((c) => plan.property("User", c));
  const userMembers: ModelPatch["members"] = [];
  const core: string[] = [];
  const imports: string[] = [];
  if (plan.roles === "multiple") {
    core.push("BelongsToMany");
    imports.push(`import { Role } from "./role.model";`);
    userMembers.push({
      has: /\broles\s*[!?]?\s*:/,
      code: `  @BelongsToMany(() => Role, { table: "user_roles" })\n  roles!: BelongsToMany<Role>;`,
    });
  } else if (plan.roles === "single") {
    core.push("BelongsTo");
    imports.push(`import { Role } from "./role.model";`);
    userMembers.push({ has: /\brole\s*[!?]?\s*:/, code: `  @BelongsTo(() => Role)\n  role!: BelongsTo<Role>;` });
  }
  if (hidden.length) userMembers.push(hideColumns(hidden));
  patchModel(projectRoot, files("User"), { core, imports, members: userMembers });

  if (plan.permissions) {
    patchModel(projectRoot, files("Role"), {
      core: ["BelongsToMany"],
      imports: [`import { Permission } from "./permission.model";`],
      members: [
        {
          has: /\bpermissions\s*[!?]?\s*:/,
          code: `  @BelongsToMany(() => Permission, { table: "role_permissions" })\n  permissions!: BelongsToMany<Permission>;`,
        },
      ],
    });
  }
  if (usesApiKeys(plan)) patchModel(projectRoot, files("ApiKey"), { members: [hideColumns([plan.property("ApiKey", "key_hash")])] });
  if (usesJwt(plan)) patchModel(projectRoot, files("RefreshToken"), { members: [hideColumns([plan.property("RefreshToken", "token_hash")])] });
  if (usesAccount(plan)) patchModel(projectRoot, files("AuthToken"), { members: [hideColumns([plan.property("AuthToken", "token_hash")])] });
}

/** Register the handlers (and controller) in src/app.ts. */
function patchApp(projectRoot: string, plan: AuthPlan) {
  const file = path.join(projectRoot, "src", "app.ts");
  const ext = isEsmProject(projectRoot) ? ".js" : "";
  const register: { name: string; from?: string; line: string; has: RegExp }[] = [];
  if (usesAccount(plan)) register.push({ name: "useMail", line: "app.useMail();", has: /\.useMail\s*\(/ });
  if (plan.strategy) {
    register.push({
      name: "AppAuthentication",
      from: `./auth/authentication${ext}`,
      line: "app.useAuthentication(AppAuthentication);",
      has: /\.useAuthentication\s*\(/,
    });
  }
  if (usesSocial(plan)) {
    register.push({
      name: "oauthOptions",
      from: `./auth/social${ext}`,
      line: "app.useOAuth(oauthOptions());",
      has: /\.useOAuth\s*\(/,
    });
  }
  register.push({
    name: "AppAuthorization",
    from: `./auth/authorization${ext}`,
    line: "app.useAuthorization(AppAuthorization);",
    has: /\.useAuthorization\s*\(/,
  });
  const wanted = [
    ...(plan.strategy ? [{ name: "AuthController", from: `./controllers/auth.controller${ext}` }] : []),
    ...(usesAccount(plan) ? [{ name: "AccountController", from: `./controllers/account.controller${ext}` }] : []),
    ...(usesSocial(plan) ? [{ name: "SocialAuthController", from: `./controllers/social-auth.controller${ext}` }] : []),
  ];
  const manual = () => {
    const steps = [
      ...register.map((r) => (r.from ? `import { ${r.name} } from "${r.from}";  ${r.line}` : r.line)),
      ...wanted.map((c) => `import { ${c.name} } from "${c.from}";  app.useControllers([..., ${c.name}])`),
    ];
    log.info(`  Register them in your app:\n${steps.map((s) => `    ${s}`).join("\n")}`);
  };
  if (!fs.existsSync(file)) return manual();

  let source = fs.readFileSync(file, "utf8");
  const quote = /from\s+'/.test(source) ? "'" : '"';
  const add = register.filter((r) => !r.has.test(source));
  for (const r of register) {
    if (r.has.test(source) && !source.includes(r.name)) {
      log.warn(`src/app.ts already calls ${r.line.split("(")[0]}(...): check that it uses ${r.name}.`);
    }
  }
  const imports = add.filter((r) => r.from).map((r) => `import { ${r.name} } from ${quote}${r.from}${quote};`);
  const controllers = /\.useControllers\s*\(\s*\[([^\]]*)\]/;
  const addControllers = wanted.filter((c) => !new RegExp(`\\b${c.name}\\b`).test(source));
  for (const c of addControllers) imports.push(`import { ${c.name} } from ${quote}${c.from}${quote};`);
  if (!imports.length && !add.length) return;

  const last = imports.length ? [...source.matchAll(/^import .*;[ \t]*$/gm)].pop() : undefined;
  if (last) {
    const end = last.index! + last[0].length;
    source = `${source.slice(0, end)}\n${imports.join("\n")}${source.slice(end)}`;
  } else if (imports.length) {
    source = `${imports.join("\n")}\n${source}`;
  }

  if (add.length) {
    const lines = add.map((r) => r.line).join("\n");
    const at = source.search(/^.*\.useControllers\s*\(/m);
    const exportAt = source.search(/^export default/m);
    const index = at !== -1 ? at : exportAt !== -1 ? exportAt : source.length;
    source = `${source.slice(0, index)}${lines}\n\n${source.slice(index)}`;
  }
  let registered = !addControllers.length;
  if (addControllers.length) {
    const m = source.match(controllers);
    if (m) {
      const list = m[1].trim();
      const names = addControllers.map((c) => c.name).join(", ");
      source = source.replace(controllers, (whole) => whole.replace(`[${m[1]}]`, `[${list ? `${list.replace(/,\s*$/, "")}, ` : ""}${names}]`));
      registered = true;
    }
  }
  fs.writeFileSync(file, source, "utf8");
  log.success("Updated: src/app.ts");
  if (!registered) {
    const names = addControllers.map((c) => c.name).join(", ");
    log.info(`  Add ${names} to your app's controllers: app.useControllers([..., ${names}])`);
  }
}

/** Append the missing keys to .env (created if missing) and .env.example (if it exists). */
function appendEnv(projectRoot: string, comment: string, env: Record<string, string>, example: Record<string, string>) {
  const append = (name: string, values: Record<string, string>, create: boolean) => {
    const file = path.join(projectRoot, name);
    if (!fs.existsSync(file) && !create) return;
    const source = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    const missing = Object.entries(values).filter(([k]) => !new RegExp(`^\\s*${k}\\s*=`, "m").test(source));
    if (!missing.length) return;
    const block = [
      comment,
      ...missing.map(([k, v]) => `${k}=${v}`),
    ].join("\n");
    const head = source.trimEnd();
    fs.writeFileSync(file, `${head ? `${head}\n\n` : ""}${block}\n`, "utf8");
    log.success(`Updated: ${name} (${missing.map(([k]) => k).join(", ")})`);
  };
  append(".env", env, true);
  append(".env.example", example, false);
}

/** JWT_SECRET and JWT_EXPIRES_IN in .env (and .env.example, without the secret). */
function patchEnv(projectRoot: string) {
  appendEnv(
    projectRoot,
    "# Auth (megh scaffold:auth): signing key for access tokens and their lifetime.",
    { JWT_SECRET: crypto.randomBytes(48).toString("hex"), JWT_EXPIRES_IN: "15m" },
    { JWT_SECRET: "", JWT_EXPIRES_IN: "15m" },
  );
}

/** Where the app answers, unless .env has an APP_URL. */
function defaultAppUrl(projectRoot: string): string {
  const envFile = path.join(projectRoot, ".env");
  const port = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8").match(/^\s*PORT\s*=\s*(\d+)/m)?.[1] : undefined;
  return `http://localhost:${port ?? "3000"}`;
}

/** APP_URL, which the links in auth mails start with. */
function patchAccountEnv(projectRoot: string) {
  const env = { APP_URL: defaultAppUrl(projectRoot) };
  appendEnv(projectRoot, "# Where the app answers (megh scaffold:auth): links in auth mails start with it.", env, env);
}

/** The app's URL, the state-cookie secret and each provider's keys. */
function patchSocialEnv(projectRoot: string, plan: AuthPlan) {
  const keys = Object.fromEntries(plan.social.flatMap((name) => SOCIAL_PROVIDERS[name].env.map((k) => [k, ""])));
  const shared = { APP_URL: defaultAppUrl(projectRoot), OAUTH_RETURN_ORIGINS: "" };
  appendEnv(
    projectRoot,
    "# Social sign-in (megh scaffold:auth --social): callback URLs are APP_URL + /auth/<provider>/callback.",
    { ...shared, OAUTH_SECRET: crypto.randomBytes(32).toString("hex"), ...keys },
    { ...shared, OAUTH_SECRET: "", ...keys },
  );
}

/**
 * Add the packages the generated code imports to package.json. Returns the
 * names that were missing from it.
 */
function patchPackageJson(projectRoot: string, plan: AuthPlan): string[] {
  const file = path.join(projectRoot, "package.json");
  const source = fs.readFileSync(file, "utf8");
  const pkg = JSON.parse(source) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const added: string[] = [];
  const add = (key: "dependencies" | "devDependencies", name: string, range: string) => {
    if (pkg.dependencies?.[name] || pkg.devDependencies?.[name]) return;
    const next = { ...pkg[key], [name]: range };
    pkg[key] = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)));
    added.push(name);
  };
  if (usesJwt(plan)) {
    add("dependencies", "jsonwebtoken", "^9.0.3");
    add("devDependencies", "@types/jsonwebtoken", "^9.0.10");
  }
  // Released with core.
  if (usesSocial(plan)) add("dependencies", "@meghjs/oauth", coreRange());
  if (!added.length) return added;
  const indent = source.match(/^[ \t]+(?=")/m)?.[0] ?? "  ";
  fs.writeFileSync(file, `${JSON.stringify(pkg, null, indent)}\n`, "utf8");
  log.success(`Updated: package.json (${added.join(", ")})`);
  syncEnvTypes(projectRoot);
  return added;
}

/**
 * Make `db:seed` run the roles seeder: when the entry seeder
 * (database.seeder.ts) exists, it runs instead of every seeder, so "roles"
 * is added to its calls.
 */
function patchEntrySeeder(projectRoot: string, seedersDir: string) {
  const file = path.join(seedersDir, "database.seeder.ts");
  const rel = relPath(projectRoot, file);
  if (!fs.existsSync(file)) return;
  const source = fs.readFileSync(file, "utf8");
  // Code lines only: the stub's comment shows `await call("roles", "users")`.
  const lines = source.split("\n");
  const isCode = (line: string) => !/^\s*(\/\/|\*|\/\*)/.test(line);
  if (lines.some((l) => isCode(l) && /call\([^)]*["']roles["']/.test(l))) return;
  // An empty run() (comments only), as make:seeder database writes it.
  const empty = /async\s+run\s*\(\s*\)\s*\{(?:\s*\/\/[^\n]*)*\s*\}/;
  const callLine = lines.findIndex((l) => isCode(l) && /await\s+call\(/.test(l));
  let next: string | undefined;
  if (empty.test(source)) next = source.replace(empty, matchQuotes(`async run({ call }) {\n    await call("roles");\n  }`, source));
  else if (callLine !== -1) {
    lines[callLine] = lines[callLine].replace(/await\s+call\(/, matchQuotes(`await call("roles", `, source));
    next = lines.join("\n");
  }
  if (!next) {
    log.info(`  Run the roles seeder from ${rel}: await call("roles");`);
    return;
  }
  fs.writeFileSync(file, next, "utf8");
  log.success(`Updated: ${rel} (calls "roles")`);
}

/** `auth: "bearer"` in src/config/openapi.config.ts, for Swagger UI's Authorize button. */
function patchOpenApi(projectRoot: string, plan: AuthPlan) {
  const file = path.join(projectRoot, "src", "config", "openapi.config.ts");
  if (!fs.existsSync(file)) return;
  const source = fs.readFileSync(file, "utf8");
  if (/\bauth\s*:/.test(source)) return;
  const scheme = usesJwt(plan) ? "bearer" : "apiKey";
  const quote = /'/.test(source) ? "'" : '"';
  const next = source.replace(/^(\s*)routePrefix\s*:.*$/m, (line, indent: string) => `${line}\n${indent}auth: ${quote}${scheme}${quote},`);
  if (next === source) return;
  fs.writeFileSync(file, next, "utf8");
  log.success(`Updated: src/config/openapi.config.ts (auth: "${scheme}")`);
}

/** The literal prefix of `app.setGlobalPrefix("/api")` in src/app.ts, or "". */
function routePrefix(projectRoot: string): string {
  const file = path.join(projectRoot, "src", "app.ts");
  if (!fs.existsSync(file)) return "";
  const m = fs.readFileSync(file, "utf8").match(/\.setGlobalPrefix\s*\(\s*(["'`])([^"'`$]*)\1/);
  const clean = m ? `/${m[2].replace(/^\/+|\/+$/g, "")}` : "";
  return clean === "/" ? "" : clean;
}

/** The property each model has for a column, or will have once it's generated. */
function modelProperties(projectRoot: string): AuthPlan["property"] {
  const camelCase = usesCamelCaseProperties(projectRoot);
  const declared = new Map<string, ReturnType<typeof declaredProperties>>();
  return (model, column) => {
    let fields = declared.get(model);
    if (!fields) {
      const file = generatedFiles(projectRoot, model).model;
      fields = fs.existsSync(file) ? declaredProperties(fs.readFileSync(file, "utf8")) : [];
      declared.set(model, fields);
    }
    const names = fields.map((f) => f.name);
    return (
      names.find((n) => n === column) ??
      names.find((n) => columnForProperty(n) === column) ??
      propertyForColumn(column, camelCase)
    );
  };
}

async function generate(projectRoot: string, picked: AuthChoice, opts: AuthOptions) {
  const choice: AuthChoice = { ...picked, routePrefix: routePrefix(projectRoot) };
  const { migrations: migrationsDir, seeders } = databasePaths(projectRoot);
  const at = (rel: string) => path.join(projectRoot, ...rel.split("/"));
  const seederRel = relPath(projectRoot, path.join(seeders, "roles.seeder.ts"));

  const files: Record<string, (plan: AuthPlan) => string> = {};
  if (choice.strategy) {
    if (usesJwt(choice)) files["src/auth/jwt.ts"] = renderJwt;
    if (usesJwt(choice)) files["src/auth/refresh-tokens.ts"] = (p) => renderRefreshTokens(p, paths);
    if (usesApiKeys(choice)) files["src/auth/api-keys.ts"] = renderApiKeys;
    files["src/auth/authentication.ts"] = (p) => renderAuthentication(p, paths);
    files["src/dtos/auth.dto.ts"] = renderAuthDto;
    files["src/services/auth.service.ts"] = (p) => renderAuthService(p, paths);
    files["src/controllers/auth.controller.ts"] = (p) => renderAuthController(p, paths);
  }
  if (usesAccount(choice)) {
    files["src/auth/auth-tokens.ts"] = (p) => renderAuthTokens(p, paths);
    files["src/auth/links.ts"] = renderAuthLinks;
    if (choice.passwordReset) files["src/mail/reset-password.mail.ts"] = () => renderResetPasswordMail(paths);
    if (choice.verifyEmail) files["src/mail/verify-email.mail.ts"] = () => renderVerifyEmailMail(paths);
    files["src/dtos/account.dto.ts"] = renderAccountDto;
    files["src/services/account.service.ts"] = (p) => renderAccountService(p, paths);
    files["src/controllers/account.controller.ts"] = (p) => renderAccountController(p, paths);
  }
  if (usesJwt(choice) && fs.existsSync(at("vitest.e2e.config.mts"))) {
    files["test/auth-flows.e2e-spec.ts"] = (p) => renderAuthTest(p, paths);
  }
  if (usesSocial(choice)) {
    files["src/auth/social.ts"] = renderSocialConfig;
    files["src/services/social-auth.service.ts"] = (p) => renderSocialService(p, paths);
    files["src/controllers/social-auth.controller.ts"] = (p) => renderSocialController(p, paths);
  }
  files["src/auth/authorization.ts"] = (p) => renderAuthorization(p, paths);
  if (usesRoles(choice)) {
    files["src/auth/rbac.ts"] = (p) => renderRbac(p, paths);
    files[seederRel] = (p) => renderRolesSeeder(p, paths, seederRel);
  }

  // Tables: create the missing ones, add missing columns to an existing users table.
  const { users, others } = tableTemplates(projectRoot, choice);
  const before = readMigrationSchema(migrationsDir);
  const existingUsers = before.get("users");
  const addColumns = existingUsers
    ? requiredUserColumns(choice, users).filter((f) => !existingUsers.columns.some((c) => c.name === f.name))
    : [];

  // Check before writing anything. A file that already has exactly the
  // content it would get (e.g. rbac.ts from an earlier scaffold:rbac) is kept.
  const expectedColumns = new Set([
    ...(existingUsers ? existingUsers.columns.map((c) => c.name) : ["id", ...users.fields.map((f) => f.name)]),
    ...addColumns.map((f) => f.name),
  ]);
  const expectedNullable = new Set(
    existingUsers
      ? existingUsers.columns.filter((c) => !c.notNull).map((c) => c.name)
      : users.fields.filter((f) => f.nullable).map((f) => f.name),
  );
  for (const f of addColumns) expectedNullable.add(f.name);
  const property = modelProperties(projectRoot);
  const expected: AuthPlan = { ...choice, property, userColumns: expectedColumns, nullableUserColumns: expectedNullable };
  const renderFor = (rel: string, p: AuthPlan) => formatGeneratedTs(at(rel), files[rel](p), projectRoot);
  const same = (rel: string) => fs.existsSync(at(rel)) && fs.readFileSync(at(rel), "utf8") === renderFor(rel, expected);
  if (!opts.force) {
    const taken = Object.keys(files).filter((f) => fs.existsSync(at(f)) && !same(f));
    if (taken.length) {
      throw new CliError(
        `Already exists: ${taken.join(", ")}. Use -f or --force to overwrite ` +
          "(e.g. to switch between single and multiple roles).",
      );
    }
  }
  const targets: Target[] = [
    ...(existingUsers ? [] : [{ template: users, model: "User", table: "users", requested: true }]),
    ...others.map((t) => ({ template: t, model: modelName(t.name), table: t.table, requested: true })),
  ];
  await scaffold(projectRoot, targets, { cwd: projectRoot, mode: "model", reuseExisting: true, now: opts.now });

  if (addColumns.length) {
    const stamp = migrationTimestamp(firstFreeTimestamp(migrationsDir, opts.now ?? new Date()));
    const file = path.join(migrationsDir, `${stamp}_add_auth_columns_to_users_table.ts`);
    const dialect = projectDialect(projectRoot);
    let columns = addColumns;
    if (dialect === "mssql") {
      const limited = limitCascadePaths(cascadeEdges(readMigrationSchema(migrationsDir)), [
        { table: "users", fields: addColumns },
      ]);
      columns = limited.fields.get("users")!;
      for (const d of limited.dropped) {
        log.info(`  SQL Server: ${d.table}.${d.column} gets no ON DELETE action (${d.reason}).`);
      }
    }
    writeFileSafe(file, renderAlterMigration("users", columns, dialect));
    log.success(`Migration created: ${relPath(projectRoot, file)} (${addColumns.map((f) => f.name).join(", ")})`);
    if (fs.existsSync(generatedFiles(projectRoot, "User").model)) syncModel("User", { cwd: projectRoot });
    else makeModel("User", { cwd: projectRoot, orm: true });
  } else if (existingUsers && !fs.existsSync(generatedFiles(projectRoot, "User").model)) {
    makeModel("User", { cwd: projectRoot, orm: true });
  }

  const usersTable = readMigrationSchema(migrationsDir).get("users");
  const plan: AuthPlan = {
    ...choice,
    property: modelProperties(projectRoot),
    userColumns: new Set(usersTable?.columns.map((c) => c.name) ?? []),
    nullableUserColumns: new Set(usersTable?.columns.filter((c) => !c.notNull).map((c) => c.name) ?? []),
  };
  patchModels(projectRoot, plan);

  for (const [rel] of Object.entries(files)) {
    const content = renderFor(rel, plan);
    if (fs.existsSync(at(rel)) && fs.readFileSync(at(rel), "utf8") === content) {
      log.info(`  Up to date: ${rel}`);
      continue;
    }
    writeFileSafe(at(rel), content, opts.force);
    log.success(`Created: ${rel}`);
  }

  patchApp(projectRoot, plan);
  if (usesRoles(plan)) patchEntrySeeder(projectRoot, seeders);
  if (usesJwt(plan)) patchEnv(projectRoot);
  if (usesAccount(plan)) patchAccountEnv(projectRoot);
  if (plan.strategy) patchOpenApi(projectRoot, plan);
  if (usesSocial(plan)) {
    patchSocialEnv(projectRoot, plan);
    warnSocialColumns(projectRoot, plan);
  }
  return plan;
}

/** An existing users table may keep password and email NOT NULL: say what that means. */
function warnSocialColumns(projectRoot: string, plan: AuthPlan) {
  if (plan.userColumns.has("password") && !plan.nullableUserColumns.has("password")) {
    log.info("  users.password is NOT NULL: users who sign up with a provider get the hash of a random secret.");
  }
  if (!plan.nullableUserColumns.has("email")) {
    log.warn(
      "users.email is NOT NULL, so a provider must share a verified email to create an account (X shares none, " +
        "Facebook's isn't verified). Make users.email nullable in a migration to accept them.",
    );
  } else if (projectDialect(projectRoot) === "mssql") {
    log.warn("SQL Server allows one NULL in a unique column: replace the users.email unique index with a filtered one (WHERE email IS NOT NULL).");
  }
}

const modelName = (snake: string) => snake.replace(/(^|_)(\w)/g, (_, __, c: string) => c.toUpperCase());

/** Install what was added to package.json. A failure is reported, not thrown: the files are written. */
async function installPackages(projectRoot: string, added: string[], opts: AuthOptions) {
  if (!added.length) return;
  const cmd: CommandLine = { command: detectPackageManager(projectRoot), args: ["install"] };
  const line = formatCommand(cmd);
  if (opts.skipInstall || process.env.MEGH_SKIP_INSTALL === "1") {
    log.warn(`Run ${line} before starting the app: it needs ${added.join(", ")}.`);
    return;
  }
  log.section(`Installing ${added.join(", ")} (${cmd.command})`);
  let problem: string | undefined;
  try {
    const code = await (opts.run ?? runCommand)(cmd, projectRoot);
    if (code !== 0) problem = `exited with code ${code}`;
  } catch (err) {
    problem = err instanceof Error ? err.message : String(err);
  }
  if (problem) log.error(`Install failed: ${problem}. Run it yourself before starting the app: ${line}`);
  else log.success("Dependencies installed");
}

/**
 * `scaffold:auth`: sign-up and sign-in with JWTs, API keys or both, and
 * optionally roles (one or many per user) with permissions.
 */
export async function scaffoldAuth(opts: AuthOptions = {}): Promise<AuthPlan> {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const choice = await ask(opts, true, "none");
  const plan = await generate(projectRoot, choice, opts);
  await installPackages(projectRoot, patchPackageJson(projectRoot, plan), opts);
  const signedIn = usesJwt(plan) ? "{ accessToken, refreshToken, ... }" : "{ apiKey, ... }";

  log.info(
    [
      "",
      "  Routes:",
      "    POST /auth/register   { name, email, password }",
      `    POST /auth/login      { email, password } → ${signedIn}`,
      ...(usesJwt(plan)
        ? [
            `    POST /auth/refresh    { refreshToken } → ${signedIn}`,
            "    POST /auth/logout     { refreshToken }, POST /auth/logout-all",
          ]
        : []),
      "    GET  /auth/me",
      ...(plan.passwordReset ? ["    POST /auth/forgot-password { email }, POST /auth/reset-password { token, password }"] : []),
      ...(plan.verifyEmail ? ["    POST /auth/verify-email { token }, POST /auth/verify-email/resend"] : []),
      ...(usesAccount(plan)
        ? ["  Mailed links go to pages of yours under APP_URL (src/auth/links.ts). Set up a mailer with MAIL_*: production needs one."]
        : []),
      ...(usesApiKeys(plan) ? ["    GET|POST /auth/api-keys, DELETE /auth/api-keys/:id"] : []),
      ...(usesSocial(plan)
        ? [
            `    GET  /auth/:provider      ?returnTo=&codeChallenge= → the provider (${plan.social.join(", ")})`,
            "    GET  /auth/:provider/callback → returnTo?code=<one-time code>",
            `    POST /auth/social/exchange { code, codeVerifier? } → ${signedIn}`,
            `    POST /auth/:provider/token { idToken | accessToken } → ${signedIn} (mobile apps)`,
            `  Fill in the provider keys in .env: ${plan.social.flatMap((n) => SOCIAL_PROVIDERS[n].env).join(", ")}.`,
            "  Until then that provider is off in development and tests; in production the app won't start.",
          ]
        : []),
      `  Protect a route with @Authorized()${usesRoles(plan) ? ', or @Authorized({ roles: ["admin"] })' : ""}${plan.permissions ? ' / { permissions: ["users.manage"] }' : ""}.`,
      `  Next: megh migrate${usesRoles(plan) ? " --seed (creates the admin and user roles)" : ""}`,
    ].join("\n"),
  );
  return plan;
}

/** `scaffold:rbac`: roles (and permissions) for an app's users, without sign-in. */
export async function scaffoldRbac(opts: AuthOptions = {}): Promise<AuthPlan> {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const choice = await ask(opts, false, "multiple");
  if (choice.roles === "none") throw new CliError('scaffold:rbac needs --roles single or multiple.');
  const plan = await generate(projectRoot, choice, opts);
  log.info(
    [
      "",
      '  Check roles with @Authorized({ roles: ["admin"] })' + (plan.permissions ? ' or { permissions: ["users.manage"] }' : "") + ",",
      "  or in code: hasRole(user, [\"admin\"]) from src/auth/rbac.ts. AppAuthorization reads request.user,",
      "  so register an authentication handler that sets it (megh scaffold:auth generates one).",
      "  Next: megh migrate --seed (creates the admin and user roles)",
    ].join("\n"),
  );
  return plan;
}

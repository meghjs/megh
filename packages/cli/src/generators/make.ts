import fs from "fs";
import path from "path";
import { CliError } from "../errors";
import { log } from "../utils/log";
import { camelCase, kebabCase, pascalCase, resolveName, snakeCase, words, type ResolvedName } from "../utils/names";
import { installedVersion, readPackageJson, requireProjectRoot, writeFileSafe } from "../utils/project";
import { adaptOrmImports } from "../utils/orm-imports";
import { columnForProperty, propertyForColumn, usesCamelCaseProperties } from "../utils/column-naming";
import { trackWrite } from "../utils/changes";
import { isEsmProject } from "../utils/module-format";
import { renderStub } from "../utils/stubs";
import { resolveCoreNameClashes } from "../utils/clashes";
import { databasePaths } from "../commands/migrate";
import { readMigrationSchema } from "./migration-schema";
import { pluralRoute, pluralize, renderBlankOrmModel, renderOrmModel } from "./orm-model";
import { ownerField, readModelSchema, renderResourceDto, type ResourceField, type ResourceSchema } from "./resource";
import { syncModelSource, type ModelChanges } from "./sync-model";
import { renderFactory, type ForeignKey } from "./factory";
import { inFeature, registerControllerInApp, registerInFeature, requireFeature } from "./feature";
import {
  renderBlankSpec,
  renderGenericSpec,
  renderListenerSpec,
  renderModelControllerSpec,
  renderModelOwnedServiceSpec,
  renderModelServiceSpec,
  renderResourceControllerSpec,
  renderSpec,
  renderTypeormServiceSpec,
  specFileFor,
  writeSpec,
} from "./specs";

export type MakeBaseOptions = {
  /** Directory to start the project-root search from. Defaults to `process.cwd()`. */
  cwd?: string;
  force?: boolean;
  /** Folder under `src/` to write to instead of the default one. */
  root?: string;
  /** Don't write a `<name>.<kind>.spec.ts` unit test next to the generated file. */
  notest?: boolean;
  /** Write into src/features/<feature>/ (made with `make:feature`). */
  feature?: string;
};

export type MakeModelOptions = Omit<MakeBaseOptions, "notest"> & {
  /** Generate a Megh ORM model, with columns read from its migration. */
  orm?: boolean;
  /** Generate a TypeORM entity. */
  typeorm?: boolean;
  /** Generate a plain class, also when the project uses `@meghjs/orm`. */
  plain?: boolean;
  /** Table name. Defaults to the plural snake_case model name, e.g. `blog_posts`. */
  table?: string;
};
export type MakeServiceOptions = MakeBaseOptions & AccessOptions & {
  resource?: boolean;
  model?: string;
  /** With `model`: back the service with Megh ORM (the default). */
  orm?: boolean;
  /** With `model`: back the service with a TypeORM repository and entity. */
  typeorm?: boolean;
};
export type MakeControllerOptions = MakeServiceOptions & { basePath?: boolean };

const DEFAULT_DIRS = {
  model: "models",
  service: "services",
  controller: "controllers",
  config: "config",
  middleware: "middlewares",
  dto: "dtos",
  mail: "mail",
  notification: "notifications",
  gate: "gates",
  policy: "policies",
  event: "events",
  listener: "listeners",
  queue: "queues",
  worker: "workers",
  task: "tasks",
  agent: "agents",
  class: "classes",
  test: "tests",
} as const;

type Kind = keyof typeof DEFAULT_DIRS;

function targetDir(projectRoot: string, kind: Kind, n: Pick<ResolvedName, "dirs" | "parent" | "flat">, root?: string): string {
  const folder = root ? root.split(/[\\/]+/).filter(Boolean) : n.flat ? [] : [DEFAULT_DIRS[kind]];
  if (folder.some((p) => p === "..")) throw new CliError(`Invalid --root "${root}".`);
  // The type folder comes first: `admin/report` -> src/services/admin/report.service.ts.
  // A feature is flat: `--feature billing` -> src/features/billing/admin/report.service.ts.
  return path.join(projectRoot, "src", ...(n.parent ?? []), ...folder, ...n.dirs);
}

/**
 * Where an existing `kind` file for `n` lives. From 0.6.3 to 0.8.x a nested
 * name put the module folder before the type folder
 * (src/users/models/user.model.ts), so that location is tried when the
 * current one has no file.
 */
function existingFile(projectRoot: string, kind: Kind, n: ResolvedName, suffix: string): string {
  const name = suffix ? `${n.fileBase}.${suffix}.ts` : `${n.fileBase}.ts`;
  const file = path.join(targetDir(projectRoot, kind, n), name);
  if (fs.existsSync(file) || n.dirs.length === 0 || n.parent) return file;
  const legacy = path.join(projectRoot, "src", ...n.dirs, DEFAULT_DIRS[kind], name);
  return fs.existsSync(legacy) ? legacy : file;
}

/**
 * The controller for `n`, named like its route: `Product` → `ProductsController`
 * in products.controller.ts. Before 0.11 it was singular: a project that has
 * product.controller.ts keeps that name, so there's one controller per route.
 */
function controllerFor(projectRoot: string, n: ResolvedName, root?: string): { file: string; className: string } {
  const at = (name: ResolvedName) =>
    root
      ? path.join(targetDir(projectRoot, "controller", name, root), `${name.fileBase}.controller.ts`)
      : existingFile(projectRoot, "controller", name, "controller");
  const base = pascalCase(pluralRoute(snakeCase(n.base)));
  const plural = { ...n, base, className: `${base}Controller`, varName: camelCase(base), fileBase: kebabCase(base) };
  const singular = at(n);
  return !fs.existsSync(at(plural)) && fs.existsSync(singular)
    ? { file: singular, className: `${n.base}Controller` }
    : { file: at(plural), className: plural.className };
}

/** Files `make:model` / `make:resource` / `make:factory` write for model `name`. */
export function generatedFiles(projectRoot: string, name: string) {
  const n = resolveName(name, "Model");
  return {
    model: existingFile(projectRoot, "model", n, "model"),
    dto: existingFile(projectRoot, "dto", n, "dto"),
    service: existingFile(projectRoot, "service", n, "service"),
    controller: controllerFor(projectRoot, n).file,
    factory: path.join(databasePaths(projectRoot).factories, ...n.dirs, `${n.fileBase}.factory.ts`),
  };
}

/** A relative module specifier from `fromFile` to `toFile` (without extension), always using `/`. */
export function importPath(fromFile: string, toFile: string): string {
  let rel = path.relative(path.dirname(fromFile), toFile).replace(/\.ts$/, "").split(path.sep).join("/");
  if (!rel.startsWith(".")) rel = "./" + rel;
  return rel;
}

function write(file: string, content: string, force: boolean | undefined, label: string, projectRoot: string) {
  writeFileSafe(file, file.endsWith(".ts") ? resolveCoreNameClashes(content) : content, force);
  log.success(`${label} created: ${path.relative(projectRoot, file).split(path.sep).join("/")}`);
  return file;
}

/**
 * Write a dependency of the requested file (the model behind a service, or the
 * service behind a controller). An existing file is always kept and reused.
 */
function ensureDependency(file: string, render: () => string, label: string, projectRoot: string): boolean {
  const rel = path.relative(projectRoot, file).split(path.sep).join("/");
  if (fs.existsSync(file)) {
    log.info(`  ${label} exists, reusing: ${rel}`);
    return false;
  }
  write(file, render(), false, label, projectRoot);
  return true;
}

/**
 * Write the unit test for a generated `file` next to it, unless `notest`.
 * An existing test is kept unless `force`.
 */
function writeTest(
  file: string,
  render: () => string,
  opts: { notest?: boolean; force?: boolean },
  projectRoot: string,
): string | undefined {
  if (opts.notest) return undefined;
  return writeSpec(specFileFor(file), render(), opts.force, projectRoot);
}

/** Whether package.json lists `@meghjs/orm`. */
function usesOrm(projectRoot: string): boolean {
  const pkg = readPackageJson(projectRoot);
  return Boolean(pkg.dependencies?.["@meghjs/orm"] ?? pkg.devDependencies?.["@meghjs/orm"]);
}

/** `--orm`, `--typeorm` and `--plain` exclude each other. */
function checkOrmFlags(opts: { orm?: boolean; typeorm?: boolean; plain?: boolean }) {
  if (opts.plain && (opts.orm || opts.typeorm)) throw new CliError("--plain makes a model without an ORM: leave out --orm and --typeorm.");
  if (opts.orm && opts.typeorm) throw new CliError("Pass --orm (Megh ORM) or --typeorm (TypeORM), not both.");
}

/**
 * Create a model. With `orm` (the default when the project depends on
 * `@meghjs/orm`), a Megh ORM model whose
 * columns come from the migration that creates its table (placeholders when
 * there is none); with `typeorm`, a TypeORM entity; otherwise, or with
 * `plain`, a plain class.
 */
export function makeModel(name: string, opts: MakeModelOptions = {}): string {
  checkOrmFlags(opts);
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = resolveName(name, "Model");
  const file = path.join(targetDir(projectRoot, "model", n, opts.root), `${n.fileBase}.model.ts`);
  if (opts.typeorm) return write(file, renderEntityModel(n.base), opts.force, "Model", projectRoot);
  const orm = opts.orm ?? (!opts.plain && usesOrm(projectRoot));

  const { migrations } = databasePaths(projectRoot);
  const rel = (p: string) => path.relative(projectRoot, p).split(path.sep).join("/");
  const snake = snakeCase(n.base);
  const candidates = opts.table ? [opts.table] : [pluralize(snake), snake];
  const schema = readMigrationSchema(migrations);
  const table = candidates.map((t) => schema.get(t)).find((t) => t !== undefined);

  if (!orm) {
    write(file, renderStub("models/class-model.stub", { Model: n.base }), opts.force, "Model", projectRoot);
    log.info(
      table
        ? `  A plain class. A migration creates "${table.name}": for a Megh ORM model with its columns, ` +
            `run megh make:model ${name} --orm --force`
        : "  A plain class. Pass --orm for a Megh ORM model, or --typeorm for a TypeORM entity.",
    );
    return file;
  }

  if (table) {
    write(file, renderOrmModel(n.base, table, usesCamelCaseProperties(projectRoot)), opts.force, "Model", projectRoot);
    log.info(`  ${table.columns.length} columns of "${table.name}" read from ${rel(migrations)}`);
  } else {
    write(file, renderBlankOrmModel(n.base, candidates[0]), opts.force, "Model", projectRoot);
    log.info(
      `  No migration creates "${candidates[0]}", so the columns are placeholders. ` +
        `Create one with: megh make:migration create_${candidates[0]}_table`,
    );
  }
  return file;
}

export type SyncModelOptions = Pick<MakeBaseOptions, "cwd" | "root"> & {
  /** Table to read (default: the model's `@Table`, else the plural snake_case name). */
  table?: string;
  /** Also rewrite the model's DTO file from the updated columns. */
  dto?: boolean;
  /** Report the changes without writing anything. */
  dryRun?: boolean;
};

/**
 * `model:sync user`: sync an existing model's column fields with its table
 * as the migrations now leave it (after an alter-table migration, say). Only
 * the column declarations change; relations, methods and other code stay.
 */
export function syncModel(name: string, opts: SyncModelOptions = {}): ModelChanges {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = resolveName(name, "Model");
  const file = opts.root
    ? path.join(targetDir(projectRoot, "model", n, opts.root), `${n.fileBase}.model.ts`)
    : existingFile(projectRoot, "model", n, "model");
  const rel = (p: string) => relPath(projectRoot, p);
  if (!fs.existsSync(file)) {
    throw new CliError(`There is no ${n.base} model (${rel(file)}). Create it: megh make:model ${name}`);
  }
  const source = fs.readFileSync(file, "utf8");
  if (/@Entity\s*\(/.test(source)) {
    throw new CliError(`${rel(file)} is a TypeORM entity; model:sync only syncs Megh ORM models.`);
  }
  if (!/@Table\s*\(/.test(source)) {
    throw new CliError(
      `${rel(file)} declares its columns without decorators (static table/casts), which model:sync ` +
        `can't edit safely. Regenerate it with: megh make:model ${name} --force (then re-add relations and methods).`,
    );
  }

  const { migrations } = databasePaths(projectRoot);
  const snake = snakeCase(n.base);
  const declared = source.match(/@Table\s*\(\s*["'`]([^"'`]+)["'`]/)?.[1];
  const candidates = opts.table ? [opts.table] : [declared, pluralize(snake), snake].filter((t): t is string => !!t);
  const tables = readMigrationSchema(migrations);
  const table = candidates.map((t) => tables.get(t)).find((t) => t !== undefined);
  if (!table) {
    throw new CliError(
      `No migration in ${rel(migrations)} creates the "${candidates[0]}" table, so there is nothing to sync. ` +
        `Pass the table with --table if it has another name.`,
    );
  }

  const result = syncModelSource(source, table, usesCamelCaseProperties(projectRoot));
  const { added, removed, updated, kept } = result.changes;
  const changed = result.source !== source;
  const prefix = opts.dryRun ? "Would sync" : "Model synced";
  if (!changed) {
    log.info(`${rel(file)} already matches the "${table.name}" table.`);
  } else {
    if (!opts.dryRun) {
      trackWrite(file);
      fs.writeFileSync(file, adaptOrmImports(result.source, projectRoot), "utf8");
    }
    log.success(`${prefix}: ${rel(file)}`);
  }
  for (const c of added) log.info(`  + ${c}`);
  for (const c of removed) log.info(`  - ${c}`);
  for (const c of updated) log.info(`  ~ ${c}`);
  for (const c of kept) {
    log.warn(`  ${c} has hand-made changes, so it was kept as written; check it against the migration.`);
  }

  const dtoFile = existingFile(projectRoot, "dto", n, "dto");
  if (opts.dto) {
    const model: ResourceModel = { name: n, file, schema: readModelSchema(result.source, table), typeorm: false };
    if (opts.dryRun) log.info(`  Would rewrite ${rel(dtoFile)}`);
    else write(dtoFile, renderDtoFor(model), true, "DTO", projectRoot);
  } else if (changed && fs.existsSync(dtoFile)) {
    log.info(`  ${rel(dtoFile)} may be out of date: rerun with --dto to rewrite it.`);
  }
  return result.changes;
}

/** @deprecated Renamed to {@link syncModel}. */
export const updateModel = syncModel;
/** @deprecated Renamed to {@link SyncModelOptions}. */
export type UpdateModelOptions = SyncModelOptions;

function renderEntityModel(model: string) {
  return renderStub("models/entity-model.stub", { Model: model, table: snakeCase(model) });
}

/** The URL segment for a resource: `admin/BlogPost` → `admin/blog-posts`. */
function resourceRoute(dirs: string[], base: string): string {
  // Singularize first so already-plural names (`Users`) become `/users`, not `/userses`.
  return [...dirs, pluralRoute(snakeCase(base)).replace(/_/g, "-")].join("/");
}

const relPath = (projectRoot: string, file: string) => path.relative(projectRoot, file).split(path.sep).join("/");

/** The model behind a resource, existing or about to be generated. */
type ResourceModel = {
  name: ResolvedName;
  file: string;
  /** Source to write when the model does not exist yet. */
  create?: string;
  /** Read from the model; absent for a TypeORM placeholder entity. */
  schema?: ResourceSchema;
  typeorm: boolean;
};

/**
 * Find the model for a resource: an existing model file is read as is;
 * otherwise a Megh ORM model is built from the migration that creates its
 * table. With `typeorm`, a missing model becomes a TypeORM placeholder entity.
 * Throws when there is neither a model nor a migration, or when the model is
 * a plain class (`make:model` without `--orm`).
 */
function resolveResourceModel(projectRoot: string, model: string, opts: { typeorm?: boolean; table?: string } = {}): ResourceModel {
  const name = resolveName(model, "Model");
  const file = existingFile(projectRoot, "model", name, "model");
  const exists = fs.existsSync(file);
  if (opts.typeorm && !exists) return { name, file, create: renderEntityModel(name.base), typeorm: true };
  if (exists && !isOrmModel(fs.readFileSync(file, "utf8"))) {
    throw new CliError(
      `${relPath(projectRoot, file)} is a plain class, not a model, so it has no table to read and write. ` +
        `Make it a Megh ORM model: megh make:model ${[...name.dirs, name.base].join("/")} --orm --force ` +
        `(or --typeorm for a TypeORM entity).`,
    );
  }

  const snake = snakeCase(name.base);
  const tables = readMigrationSchema(databasePaths(projectRoot).migrations);
  const lookup = (candidates: (string | undefined)[]) =>
    candidates.map((t) => (t ? tables.get(t) : undefined)).find((t) => t !== undefined);

  if (exists) {
    const source = fs.readFileSync(file, "utf8");
    const declared = readModelSchema(source).table;
    const schema = readModelSchema(source, lookup([opts.table, declared, pluralize(snake), snake]));
    return { name, file, schema, typeorm: opts.typeorm === true || schema.kind === "typeorm" };
  }

  const candidates = opts.table ? [opts.table] : [pluralize(snake), snake];
  const table = lookup(candidates);
  if (!table) {
    throw new CliError(
      `There is no ${name.base} model (${relPath(projectRoot, file)}) and no migration creates the ` +
        `"${candidates[0]}" table, so its columns are unknown. Create the table first:\n` +
        `  megh make:migration create_${candidates[0]}_table\n` +
        `or a model to fill in by hand: megh make:model ${name.base}`,
    );
  }
  const create = renderOrmModel(name.base, table, usesCamelCaseProperties(projectRoot));
  return { name, file, create, schema: readModelSchema(create, table), typeorm: false };
}

/** Whether a model file is a Megh ORM model or TypeORM entity, not a plain class. */
function isOrmModel(source: string): boolean {
  return /@Entity\s*\(|@Table\s*\(|\bextends\s+\w*Model\b|static\s+(?:readonly\s+)?table\s*=/.test(source);
}

/**
 * Who may call a generated resource controller:
 * - `authorized`: the controller gets `@Authorized()` (401 without a user);
 * - `owner`: also, every row belongs to a user through this column, which is
 *   taken from the signed-in user and never from a request body.
 * Neither: the routes are public, because the app has no authentication.
 */
type Access = { authorized: boolean; owner?: ResourceField };

export type AccessOptions = {
  /** Generate public routes even when the app has authentication. */
  public?: boolean;
  /** The column holding the owning user; `false` for none. Detected when omitted. */
  owner?: string | false;
};

/** Decide how a resource for `model` is protected (see {@link Access}). */
function resourceAccess(projectRoot: string, model: ResourceModel, opts: AccessOptions): Access {
  const app = appSource(projectRoot);
  const authenticates = /\.useAuthentication\s*\(/.test(app);
  const authorizes = /\.useAuthorization\s*\(/.test(app);
  if (opts.public || (!authenticates && !authorizes)) {
    if (typeof opts.owner === "string") {
      throw new CliError(
        opts.public
          ? "--owner needs a signed-in user, so it can't be combined with --public."
          : "--owner needs authentication: run megh sc:auth first, then generate the resource.",
      );
    }
    return { authorized: false };
  }
  // A TypeORM controller is untyped: protect it, but leave ownership to the developer.
  if (model.typeorm || !authenticates || opts.owner === false) return { authorized: true };
  const schema = schemaOf(model);
  if (typeof opts.owner === "string") {
    const owner = schema.inputFields.find((f) => f.name === opts.owner || columnForProperty(f.name) === opts.owner);
    if (!owner) {
      throw new CliError(
        `--owner ${opts.owner}: ${model.name.base} has no writable column named "${opts.owner}". ` +
          `Columns: ${schema.inputFields.map((f) => f.name).join(", ") || "(none)"}.`,
      );
    }
    return { authorized: true, owner };
  }
  return { authorized: true, owner: ownerField(schema) };
}

/** Tell the developer how the generated controller is protected. */
function reportAccess(projectRoot: string, controllerFile: string, access: Access, publicByChoice: boolean) {
  const file = relPath(projectRoot, controllerFile);
  if (access.owner) {
    log.info(`  ${file}: signed-in users only, each limited to their own rows by "${access.owner.name}".`);
  } else if (access.authorized) {
    log.info(`  ${file}: signed-in users only (@Authorized()).`);
  } else if (!publicByChoice) {
    log.warn(
      `${file} is PUBLIC: src/app.ts registers no authentication, so anyone can call its routes. ` +
        "Run megh sc:auth and generate it again with --force, or add @Authorized() to the controller.",
    );
  }
}

/** `@Authorized()` and its import for a controller, or a note saying the routes are public. */
function accessVars(access: Access): { authImport: string; access: string } {
  if (access.authorized) {
    return {
      authImport: "Authorized, ",
      access: "/** Every route needs a signed-in user (401 otherwise). */\n@Authorized()\n",
    };
  }
  return {
    authImport: "",
    access:
      "/**\n" +
      " * PUBLIC: anyone can call these routes, signed in or not. The app had no\n" +
      " * authentication when this was generated. After `megh sc:auth`, generate it\n" +
      " * again with --force, or add `@Authorized()` above `@Controller`.\n" +
      " */\n",
  };
}

/** Sample values of the owner's id in generated tests. */
const ownerSamples = (owner: ResourceField) =>
  owner.ts === "number"
    ? { ownerId: "1", otherOwnerId: "2" }
    : { ownerId: "'1'", otherOwnerId: "'2'" };

/** The model's schema, read from its source when it was not read already (a TypeORM placeholder). */
function schemaOf(model: ResourceModel): ResourceSchema {
  return model.schema ?? readModelSchema(model.create ?? fs.readFileSync(model.file, "utf8"));
}

/** Tests for the resource service `serviceFile` of `model`. */
function renderResourceServiceSpec(
  model: ResourceModel,
  serviceFile: string,
  serviceClass: string,
  access: Access = { authorized: false },
): string {
  const schema = schemaOf(model);
  if (access.owner && !model.typeorm) {
    return renderModelOwnedServiceSpec({
      ClassName: serviceClass,
      serviceFile,
      Model: model.name.base,
      modelVar: model.name.varName,
      modelFile: model.file,
      fields: schema.inputFields,
      primaryKey: schema.primaryKey,
      primaryKeyType: schema.primaryKeyType,
      owner: access.owner.name,
      ...ownerSamples(access.owner),
    });
  }
  const common = {
    ClassName: serviceClass,
    serviceFile,
    Model: model.name.base,
    modelVar: model.name.varName,
    modelFile: model.file,
    fields: schema.inputFields,
  };
  if (model.typeorm) return renderTypeormServiceSpec(common);
  return renderModelServiceSpec({ ...common, primaryKey: schema.primaryKey, primaryKeyType: schema.primaryKeyType });
}

/** Tests for the resource controller `controllerFile` of `model`. */
function renderResourceControllerSpecFor(
  model: ResourceModel,
  controllerFile: string,
  className: string,
  route: string,
  dtoFile: string,
  access: Access = { authorized: false },
): string {
  const m = model.name;
  const schema = schemaOf(model);
  if (access.owner && !model.typeorm) {
    const owner = access.owner;
    const spec = renderModelControllerSpec({
      ClassName: className,
      controllerFile,
      dtoFile,
      Model: m.base,
      Plural: pascalCase(pluralize(snakeCase(m.base))),
      modelVar: m.varName,
      ServiceClass: `${m.base}Service`,
      serviceVar: `${m.varName}Service`,
      route,
      primaryKey: schema.primaryKey,
      idType: schema.primaryKeyType === "number" ? "number" : "string",
      fields: schema.inputFields.filter((f) => f.name !== owner.name),
      stub: "tests/model-owned-controller.spec.stub",
    });
    return spec.split("{ownerId}").join(ownerSamples(owner).ownerId);
  }
  const common = {
    ClassName: className,
    controllerFile,
    Model: m.base,
    modelVar: m.varName,
    ServiceClass: `${m.base}Service`,
    serviceVar: `${m.varName}Service`,
    route,
    fields: schema.inputFields,
  };
  if (model.typeorm) return renderResourceControllerSpec(common);
  return renderModelControllerSpec({
    ...common,
    dtoFile,
    Plural: pascalCase(pluralize(snakeCase(m.base))),
    primaryKey: schema.primaryKey,
    idType: schema.primaryKeyType === "number" ? "number" : "string",
  });
}

function renderResourceService(
  model: ResourceModel,
  serviceFile: string,
  serviceClass: string,
  access: Access = { authorized: false },
): string {
  const vars = {
    ClassName: serviceClass,
    Model: model.name.base,
    modelVar: model.name.varName,
    modelImport: importPath(serviceFile, model.file),
  };
  if (model.typeorm) return renderStub("services/orm-rest-service.stub", vars);
  if (access.owner) {
    return renderStub("services/model-owned-service.stub", {
      ...vars,
      primaryKey: model.schema!.primaryKey,
      primaryKeyType: model.schema!.primaryKeyType,
      owner: access.owner.name,
      ownerKey: access.owner.name,
      ownerType: access.owner.ts === "number" ? "number" : "string",
    });
  }
  return renderStub("services/model-service.stub", {
    ...vars,
    primaryKey: model.schema!.primaryKey,
    primaryKeyType: model.schema!.primaryKeyType,
  });
}

function renderResourceController(
  model: ResourceModel,
  controllerFile: string,
  className: string,
  route: string,
  serviceFile: string,
  dtoFile: string,
  access: Access = { authorized: false },
): string {
  const m = model.name;
  const vars = {
    ...accessVars(access),
    ClassName: className,
    route,
    Model: m.base,
    modelVar: m.varName,
    ServiceClass: `${m.base}Service`,
    serviceVar: `${m.varName}Service`,
    serviceImport: importPath(controllerFile, serviceFile),
  };
  if (model.typeorm) return renderStub("controllers/resource-controller.stub", vars);
  const numeric = model.schema!.primaryKeyType === "number";
  const stub = access.owner ? "controllers/model-owned-controller.stub" : "controllers/model-controller.stub";
  return renderStub(stub, {
    ...vars,
    ownerType: access.owner?.ts === "number" ? "number" : "string",
    owner: access.owner?.name ?? "",
    Plural: pascalCase(pluralize(snakeCase(m.base))),
    dtoImport: importPath(controllerFile, dtoFile),
    primaryKeyType: numeric ? "number" : "string",
    idArg: numeric ? "Number(id)" : "id",
  });
}

function renderDtoFor(model: ResourceModel, access: Access = { authorized: false }): string {
  const plural = pascalCase(pluralize(snakeCase(model.name.base)));
  const route = resourceRoute(model.name.dirs, model.name.base);
  return renderResourceDto(model.name.base, plural, route, model.schema!, access.owner?.name);
}

function warnMissing(projectRoot: string, model: ResourceModel) {
  if (model.typeorm && !installedVersion("@meghjs/data", projectRoot)) {
    log.warn("The generated service uses @meghjs/data. Install it: npm install @meghjs/data typeorm");
  }
}

function writeModelIfNew(projectRoot: string, model: ResourceModel) {
  if (model.create === undefined) {
    log.info(`  Model exists, reusing: ${relPath(projectRoot, model.file)}`);
    return;
  }
  write(model.file, model.create, false, "Model", projectRoot);
  const source = model.create.match(/table is created in (\S+?)\)/)?.[1];
  if (source) log.info(`  Columns read from ${source}`);
}

export function makeService(name: string, opts: MakeServiceOptions = {}): string {
  checkOrmFlags(opts);
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Service"), opts.feature);
  const file = path.join(targetDir(projectRoot, "service", n, opts.root), `${n.fileBase}.service.ts`);
  if (opts.resource && !opts.model) {
    throw new CliError("A resource service needs a model: pass -m <model> (or --model <model>).");
  }
  if (opts.model) {
    const model = resolveResourceModel(projectRoot, opts.model, { typeorm: opts.typeorm });
    const access = resourceAccess(projectRoot, model, opts);
    write(file, renderResourceService(model, file, n.className, access), opts.force, "Service", projectRoot);
    writeModelIfNew(projectRoot, model);
    writeTest(file, () => renderResourceServiceSpec(model, file, n.className, access), opts, projectRoot);
    if (access.owner) {
      log.info(`  Every method takes the owner's id and only sees rows whose "${access.owner.name}" matches it.`);
    }
    warnMissing(projectRoot, model);
    return file;
  }
  write(file, renderStub("services/basic-service.stub", { ClassName: n.className }), opts.force, "Service", projectRoot);
  writeTest(file, () => renderSpec("basic-service", file, { ClassName: n.className }), opts, projectRoot);
  return file;
}

export function makeController(name: string, opts: MakeControllerOptions = {}): string {
  checkOrmFlags(opts);
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Controller"), opts.feature);
  const { file, className } = controllerFor(projectRoot, n, opts.root);
  if (fs.existsSync(file) && !opts.force) {
    throw new CliError(`${file} already exists. Use -f or --force to overwrite it.`);
  }
  // In a feature the route is relative to the feature's prefix.
  const route = resourceRoute(n.dirs, n.base);

  let content: string;
  let spec: () => string;
  if (opts.model) {
    const model = resolveResourceModel(projectRoot, opts.model, { typeorm: opts.typeorm });
    const m = model.name;
    const serviceFile = existingFile(projectRoot, "service", m, "service");
    const dtoFile = existingFile(projectRoot, "dto", m, "dto");
    const serviceClass = `${m.base}Service`;
    let access = resourceAccess(projectRoot, model, opts);
    // An existing service that isn't owner-scoped can't serve an owner-scoped controller.
    if (access.owner && fs.existsSync(serviceFile) && !/ownedBy\(/.test(fs.readFileSync(serviceFile, "utf8"))) {
      log.warn(
        `${relPath(projectRoot, serviceFile)} is not scoped to an owner, so the controller only requires a signed-in user. ` +
          `To limit each user to their own rows, regenerate both: megh make:resource ${m.base} --force`,
      );
      access = { authorized: true };
    }
    content = renderResourceController(model, file, className, route, serviceFile, dtoFile, access);
    spec = () => renderResourceControllerSpecFor(model, file, className, route, dtoFile, access);
    if (!model.typeorm && fs.existsSync(dtoFile) && !new RegExp(`class ${m.base}Dto\\b`).test(fs.readFileSync(dtoFile, "utf8"))) {
      log.warn(
        `${relPath(projectRoot, dtoFile)} has no ${m.base}Dto, which the controller uses for its responses. ` +
          `Add one, or rewrite the DTOs: megh make:resource ${m.base} --force`,
      );
    }
    // Dependencies first, so a failure leaves no controller pointing at missing files.
    if (!model.typeorm) ensureDependency(dtoFile, () => renderDtoFor(model, access), "DTO", projectRoot);
    if (ensureDependency(serviceFile, () => renderResourceService(model, serviceFile, serviceClass, access), "Service", projectRoot)) {
      writeTest(serviceFile, () => renderResourceServiceSpec(model, serviceFile, serviceClass, access), opts, projectRoot);
    }
    writeModelIfNew(projectRoot, model);
    warnMissing(projectRoot, model);
    reportAccess(projectRoot, file, access, opts.public === true);
  } else {
    const kind = opts.resource ? "rest-controller" : "basic-controller";
    content = renderStub(`controllers/${kind}.stub`, { ClassName: className, route });
    spec = () => renderSpec(kind, file, { ClassName: className, route });
  }
  if (opts.basePath) {
    content = content.replace(/@Controller\s*\(([^)]*)\)/, "@Controller");
  }
  write(file, content, opts.force, "Controller", projectRoot);
  writeTest(file, spec, opts, projectRoot);
  if (opts.feature) {
    registerInFeature(projectRoot, requireFeature(projectRoot, opts.feature), "useControllers", className, file);
  } else {
    log.info(`  Register it in your app: app.useControllers([..., ${className}])`);
  }
  return file;
}

export type MakeResourceOptions = Pick<MakeBaseOptions, "cwd" | "force" | "notest"> & AccessOptions & {
  /** Table to read the columns from when the model does not exist yet. */
  table?: string;
};

/**
 * `make:resource user`: a REST resource for a model. The model is reused when
 * it exists, otherwise generated from the migration that creates its table;
 * then its DTOs, a service with the CRUD operations, and a controller exposing
 * them are written, and the controller is added to src/app.ts. Nothing is written if any of those files already exists
 * (unless `force`), or if the model's columns cannot be found.
 */
export function makeResource(name: string, opts: MakeResourceOptions = {}): string[] {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const model = resolveResourceModel(projectRoot, name, { table: opts.table });
  const m = model.name;
  const { file: controller, className: controllerClass } = controllerFor(projectRoot, m);
  const files = {
    service: existingFile(projectRoot, "service", m, "service"),
    controller,
    dto: existingFile(projectRoot, "dto", m, "dto"),
  };
  if (!opts.force) {
    const taken = Object.values(files).filter((f) => fs.existsSync(f) && !(model.typeorm && f === files.dto));
    if (taken.length > 0) {
      throw new CliError(
        `Already exists: ${taken.map((f) => relPath(projectRoot, f)).join(", ")}. Use -f or --force to overwrite.`,
      );
    }
  }

  const route = resourceRoute(m.dirs, m.base);
  const access = resourceAccess(projectRoot, model, opts);
  const written: string[] = [];
  writeModelIfNew(projectRoot, model);
  if (model.create !== undefined) written.push(model.file);
  if (model.typeorm) {
    log.info("  The model is a TypeORM entity: generating a repository service and an untyped controller (no DTOs).");
  } else {
    written.push(write(files.dto, renderDtoFor(model, access), opts.force, "DTO", projectRoot));
  }
  written.push(
    write(files.service, renderResourceService(model, files.service, `${m.base}Service`, access), opts.force, "Service", projectRoot),
  );
  written.push(
    write(
      files.controller,
      renderResourceController(model, files.controller, controllerClass, route, files.service, files.dto, access),
      opts.force,
      "Controller",
      projectRoot,
    ),
  );
  const specs = [
    writeTest(files.service, () => renderResourceServiceSpec(model, files.service, `${m.base}Service`, access), opts, projectRoot),
    writeTest(
      files.controller,
      () => renderResourceControllerSpecFor(model, files.controller, controllerClass, route, files.dto, access),
      opts,
      projectRoot,
    ),
  ];
  written.push(...specs.filter((f): f is string => f !== undefined));
  warnMissing(projectRoot, model);
  reportAccess(projectRoot, files.controller, access, opts.public === true);
  log.info(`  Routes: GET|POST /${route}, GET|PUT|DELETE /${route}/:id`);
  registerControllerInApp(projectRoot, controllerClass, files.controller);
  return written;
}

export function makeConfig(name: string, opts: MakeBaseOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Config"), opts.feature);
  const file = path.join(targetDir(projectRoot, "config", n, opts.root), `${n.fileBase}.config.ts`);
  write(file, renderStub("config/config.stub", { ClassName: n.className }), opts.force, "Config", projectRoot);
  writeTest(file, () => renderSpec("config", file, { ClassName: n.className }), opts, projectRoot);
  return file;
}

export function makeMiddleware(name: string, opts: MakeBaseOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Middleware"), opts.feature);
  const file = path.join(targetDir(projectRoot, "middleware", n, opts.root), `${n.fileBase}.middleware.ts`);
  write(file, renderStub("middlewares/middleware.stub", { ClassName: n.className }), opts.force, "Middleware", projectRoot);
  writeTest(file, () => renderSpec("middleware", file, { ClassName: n.className }), opts, projectRoot);
  return file;
}

/** A plain class in src/classes/<name>.ts: `make:class Money` writes `Money`. */
export function makeClass(name: string, opts: MakeBaseOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name), opts.feature);
  const file = path.join(targetDir(projectRoot, "class", n, opts.root), `${n.fileBase}.ts`);
  write(file, renderStub("classes/class.stub", { ClassName: n.className }), opts.force, "Class", projectRoot);
  writeTest(file, () => renderSpec("class", file, { ClassName: n.className }), opts, projectRoot);
  return file;
}

/** A Mailable in src/mail/<name>.mail.ts: `make:mail Welcome` writes `WelcomeMail`. */
export function makeMail(name: string, opts: MakeBaseOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Mail"), opts.feature);
  const file = path.join(targetDir(projectRoot, "mail", n, opts.root), `${n.fileBase}.mail.ts`);
  write(file, renderStub("mail/mail.stub", { ClassName: n.className, Title: titleOf(n.base) }), opts.force, "Mail", projectRoot);
  writeTest(file, () => renderSpec("mail", file, { ClassName: n.className, Title: titleOf(n.base) }), opts, projectRoot);
  if (!usesMail(projectRoot)) {
    log.info("  Turn mail on in src/app.ts with app.useMail(), and set MAIL_* in .env.");
  }
  return file;
}

/** A notification in src/notifications/<name>.notification.ts: `make:notification InvoicePaid`. */
export function makeNotification(name: string, opts: MakeBaseOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Notification"), opts.feature);
  const file = path.join(targetDir(projectRoot, "notification", n, opts.root), `${n.fileBase}.notification.ts`);
  const vars = { ClassName: n.className, Base: n.base, Title: titleOf(n.base) };
  write(file, renderStub("notifications/notification.stub", vars), opts.force, "Notification", projectRoot);
  writeTest(file, () => renderSpec("notification", file, vars), opts, projectRoot);
  if (!usesMail(projectRoot)) {
    log.info("  Turn mail on in src/app.ts with app.useMail(), and set MAIL_* in .env.");
  }
  return file;
}

/** A gate in src/gates/<name>.gate.ts: `make:gate EditPost` defines `edit-post`. */
export function makeGate(name: string, opts: MakeBaseOptions = {}): string {
  return makeGates("gate", "Gate", name, opts);
}

/**
 * The gates of one model in src/policies/<name>.policy.ts: `make:policy Post`
 * defines `view-post`, `create-post`, `update-post` and `delete-post`.
 */
export function makePolicy(name: string, opts: MakeBaseOptions = {}): string {
  return makeGates("policy", "Policy", name, opts);
}

function makeGates(kind: "gate" | "policy", suffix: "Gate" | "Policy", name: string, opts: MakeBaseOptions): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, suffix), opts.feature);
  const file = path.join(targetDir(projectRoot, kind, n, opts.root), `${n.fileBase}.${kind}.ts`);
  const vars = {
    Base: n.base,
    varName: n.varName,
    name: kebabCase(n.base),
    Title: titleOf(n.base).toLowerCase(),
    owner: propertyForColumn("user_id", usesCamelCaseProperties(projectRoot)),
  };
  write(file, renderStub(`security/${kind}.stub`, vars), opts.force, suffix, projectRoot);
  writeTest(file, () => renderSpec(kind, file, vars), opts, projectRoot);
  const register = `register${n.base}${suffix}`;
  if (!appMentions(projectRoot, register)) {
    log.info(`  Register it in src/app.ts, before app.run(): ${register}(app);`);
  }
  return file;
}

/** Whether src/app.ts already calls useMail(). */
function usesMail(projectRoot: string) {
  return /\.useMail\(/.test(appSource(projectRoot));
}

/** The text of src/app.ts, or "" when there is none. */
function appSource(projectRoot: string): string {
  try {
    return fs.readFileSync(path.join(projectRoot, "src", "app.ts"), "utf8");
  } catch {
    return "";
  }
}

/** Whether src/app.ts already mentions `name` as a whole word. */
function appMentions(projectRoot: string, name: string): boolean {
  return new RegExp(`\\b${name}\\b`).test(appSource(projectRoot));
}

/** "OrderShipped" -> "Order Shipped". */
function titleOf(base: string): string {
  return base.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

// ── Events ───────────────────────────────────────────────────────────────────

/** An event in src/events/<name>.event.ts: `make:event UserCreated` writes `UserCreatedEvent`. */
export function makeEvent(name: string, opts: MakeBaseOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Event"), opts.feature);
  const file = write(eventFile(projectRoot, n, opts.root), renderEvent(n), opts.force, "Event", projectRoot);
  writeTest(file, () => renderSpec("event", file, { ClassName: n.className }), opts, projectRoot);
  return file;
}

function eventFile(projectRoot: string, n: ResolvedName, root?: string) {
  return path.join(targetDir(projectRoot, "event", n, root), `${n.fileBase}.event.ts`);
}

function renderEvent(n: ResolvedName) {
  return renderStub("events/event.stub", { ClassName: n.className, Base: n.base, Title: titleOf(n.base) });
}

export type MakeListenerOptions = MakeBaseOptions & {
  /** The event it listens to, e.g. `UserCreated`. Created in src/events/ if missing. */
  event?: string;
};

/**
 * A listener in src/listeners/<name>.listener.ts. With `event`, it is typed to
 * that event and registered for it with `@Listener`; the event is created
 * first if it doesn't exist.
 */
export function makeListener(name: string, opts: MakeListenerOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Listener"), opts.feature);
  const file = path.join(targetDir(projectRoot, "listener", n, opts.root), `${n.fileBase}.listener.ts`);
  // Check before creating the event, so a refused listener leaves nothing behind.
  if (fs.existsSync(file) && !opts.force) {
    throw new CliError(`${file} already exists. Use -f or --force to overwrite it.`);
  }

  let eventClass = "MeghEvent";
  let imports = "import { AppService, MeghEvent, MeghEventListener } from '@meghjs/core';";
  let decorator = "@AppService // replace with @Listener(YourEvent), which also registers the class";
  let event: { className: string; file: string } | undefined;
  if (opts.event) {
    const e = resolveName(opts.event, "Event");
    const evFile = eventFile(projectRoot, e);
    if (ensureDependency(evFile, () => renderEvent(e), "Event", projectRoot)) {
      writeTest(evFile, () => renderSpec("event", evFile, { ClassName: e.className }), opts, projectRoot);
    }
    event = { className: e.className, file: evFile };
    eventClass = e.className;
    decorator = `@Listener(${e.className})`;
    imports =
      "import { Listener, MeghEventListener } from '@meghjs/core';\n" +
      `import { ${e.className} } from '${importPath(file, evFile)}';`;
  }

  write(
    file,
    renderStub("listeners/listener.stub", {
      Imports: imports,
      Decorator: decorator,
      ClassName: n.className,
      EventClass: eventClass,
    }),
    opts.force,
    "Listener",
    projectRoot,
  );
  writeTest(file, () => renderListenerSpec(n.className, file, event), opts, projectRoot);
  if (!appMentions(projectRoot, n.className)) {
    const app = path.join(projectRoot, "src", "app.ts");
    const from = importPath(app, file) + (isEsmProject(projectRoot) ? ".js" : "");
    log.info(
      (event ? "" : "  Name the event it handles with @Listener(YourEvent) in place of @AppService.\n") +
        `  Load it in src/app.ts, so @Listener registers it: import '${from}';`,
    );
  }
  return file;
}

// ── Queue ────────────────────────────────────────────────────────────────────

export type MakeQueueOptions = MakeBaseOptions & {
  /** The queue's name in Redis. Defaults to the kebab-case name, e.g. `order-export`. */
  queue?: string;
};

/** A queue in src/queues/<name>.queue.ts: `make:queue OrderExport` writes `OrderExportQueue`. */
export function makeQueue(name: string, opts: MakeQueueOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Queue"), opts.feature);
  const queueName = queueNameOf(opts.queue, n);
  const file = path.join(targetDir(projectRoot, "queue", n, opts.root), `${n.fileBase}.queue.ts`);
  const vars = {
    ClassName: n.className,
    Base: n.base,
    QueueName: queueName,
    varName: n.varName + "Queue",
    JobName: "process",
    JobMethod: "Process",
  };
  write(file, renderStub("queues/queue.stub", vars), opts.force, "Queue", projectRoot);
  writeTest(file, () => renderSpec("queue", file, vars), opts, projectRoot);
  queueHints(projectRoot, n.className, file, opts.feature);
  return file;
}

export type MakeWorkerOptions = MakeBaseOptions & {
  /** The queue it consumes. Defaults to the kebab-case name, e.g. `report`. */
  queue?: string;
};

/** A worker in src/workers/<name>.worker.ts that consumes a queue filled elsewhere. */
export function makeWorker(name: string, opts: MakeWorkerOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Worker"), opts.feature);
  const queueName = queueNameOf(opts.queue, n);
  const file = path.join(targetDir(projectRoot, "worker", n, opts.root), `${n.fileBase}.worker.ts`);
  write(
    file,
    renderStub("workers/worker.stub", { ClassName: n.className, Base: n.base, QueueName: queueName }),
    opts.force,
    "Worker",
    projectRoot,
  );
  writeTest(file, () => renderSpec("worker", file, { ClassName: n.className, Base: n.base }), opts, projectRoot);
  queueHints(projectRoot, n.className, file, opts.feature);
  return file;
}

function queueNameOf(given: string | undefined, n: ResolvedName): string {
  const value = given ?? kebabCase(n.base);
  // BullMQ uses ":" as its key separator, and quotes would break the stub.
  if (!/^[A-Za-z0-9][\w.-]*$/.test(value)) {
    throw new CliError(`Invalid queue name "${value}": use letters, digits, ".", "_" and "-".`);
  }
  return value;
}

function queueHints(projectRoot: string, className: string, file: string, feature?: string) {
  if (feature) {
    registerInFeature(projectRoot, requireFeature(projectRoot, feature), "useWorkers", className, file);
  } else if (!appMentions(projectRoot, className)) {
    log.info(`  Register it in src/app.ts so it starts: app.useWorkers([${className}]).`);
  }
  if (!envSetsQueueTransport(projectRoot)) {
    log.info(
      "  Queues run in memory until you pick a transport: set MEGH_QUEUE_TRANSPORT=redis (or rabbitmq) and MEGH_MESSAGING_URL in .env for production.",
    );
    log.info("  Install its driver: npm install bullmq @redis/client (redis) or npm install amqplib (rabbitmq).");
  }
}

/** Whether .env or .env.example already chooses where queues run. */
function envSetsQueueTransport(projectRoot: string): boolean {
  for (const file of [".env", ".env.example"]) {
    try {
      const text = fs.readFileSync(path.join(projectRoot, file), "utf8");
      if (/^\s*MEGH_(QUEUE|MESSAGING)_TRANSPORT\s*=/m.test(text)) return true;
    } catch {
      // no such file
    }
  }
  return false;
}

// ── Scheduler ────────────────────────────────────────────────────────────────

// ── Agents ───────────────────────────────────────────────────────────────────

export type MakeAgentOptions = MakeBaseOptions & {
  /** `anthropic` (default) or `openai`. */
  provider?: string;
  /** The model ID. Defaults to `claude-sonnet-5-5` for Anthropic; needed for other providers. */
  model?: string;
  /** The queue its steps run on. Default `agents`. */
  queue?: string;
  /** Tags of the `@Tool` routes it may call, comma-separated. Defaults to the kebab-case name. */
  tags?: string;
};

const DEFAULT_AGENT_MODEL = "claude-sonnet-5-5";

/** An agent in src/agents/<name>.agent.ts: `make:agent SupportTriage` writes `SupportTriageAgent`. */
export function makeAgent(name: string, opts: MakeAgentOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = resolveName(name, "Agent");
  const provider = opts.provider ?? "anthropic";
  if (provider !== "anthropic" && provider !== "openai") {
    throw new CliError(`Unknown --provider "${provider}". Use anthropic or openai.`);
  }
  if (provider !== "anthropic" && !opts.model) {
    throw new CliError(`Pass the model ID with --model, e.g. --provider ${provider} --model <id>.`);
  }
  const model = opts.model ?? DEFAULT_AGENT_MODEL;
  if (!/^[\w.:/@-]+$/.test(model)) throw new CliError(`Invalid --model "${model}".`);
  const queueName = queueNameOf(opts.queue ?? "agents", n);
  const tags = (opts.tags ?? kebabCase(n.base))
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tags.length === 0 || tags.some((t) => !/^[\w.-]+$/.test(t))) {
    throw new CliError(`Invalid --tags "${opts.tags}": use letters, digits, ".", "_" and "-", separated by commas.`);
  }

  const file = path.join(targetDir(projectRoot, "agent", n, opts.root), `${n.fileBase}.agent.ts`);
  const vars = {
    ClassName: n.className,
    Base: n.base,
    AgentName: kebabCase(n.base),
    Provider: provider,
    ModelId: model,
    QueueName: queueName,
    Tag: tags.join("', '"),
  };
  write(file, renderStub("agents/agent.stub", vars), opts.force, "Agent", projectRoot);
  writeTest(file, () => renderSpec("agent", file, { ClassName: n.className }), opts, projectRoot);

  if (!appMentions(projectRoot, n.className)) {
    log.info(`  Register it in src/app.ts: app.useAgents([${n.className}]).`);
  }
  const sdk = provider === "anthropic" ? "@anthropic-ai/sdk" : "openai";
  const missing = ["@meghjs/ai", sdk].filter((p) => !installedVersion(p, projectRoot));
  if (missing.length) log.info(`  Install what it needs: npm install ${missing.join(" ")}`);
  return file;
}

export type MakeTaskOptions = MakeBaseOptions & {
  /** A cron expression (5 fields, or 6 with seconds first). Defaults to hourly. */
  cron?: string;
  /** Run every this many milliseconds instead of on a cron. */
  interval?: string | number;
};

/** A scheduled task in src/tasks/<name>.task.ts: `make:task CleanupTokens` writes `CleanupTokensTask`. */
export function makeTask(name: string, opts: MakeTaskOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  if (opts.cron !== undefined && opts.interval !== undefined) {
    throw new CliError("Pass --cron or --interval, not both.");
  }
  const n = inFeature(projectRoot, resolveName(name, "Task"), opts.feature);
  const file = path.join(targetDir(projectRoot, "task", n, opts.root), `${n.fileBase}.task.ts`);

  let vars: Record<string, string>;
  if (opts.interval !== undefined) {
    const ms = Number(opts.interval);
    if (!Number.isInteger(ms) || ms < 1) {
      throw new CliError(`Invalid --interval "${opts.interval}": use a whole number of milliseconds.`);
    }
    vars = { Decorator: "Interval", DecoratorCall: `@Interval(${ms})`, Schedule: `every ${ms} ms` };
  } else {
    const cron = (opts.cron ?? "0 * * * *").trim().replace(/\s+/g, " ");
    const fields = cron.split(" ").length;
    if ((fields !== 5 && fields !== 6) || /['"`\\]/.test(cron)) {
      throw new CliError(`Invalid --cron "${opts.cron}": use 5 fields (or 6 with seconds first), e.g. "0 3 * * *".`);
    }
    vars = {
      Decorator: "Cron",
      DecoratorCall: `@Cron('${cron}')`,
      Schedule: opts.cron === undefined ? "every hour, on the hour" : "min hour day month weekday",
    };
  }

  write(file, renderStub("tasks/task.stub", { ClassName: n.className, ...vars }), opts.force, "Task", projectRoot);
  writeTest(file, () => renderSpec("task", file, { ClassName: n.className }), opts, projectRoot);

  const scansTasks = /useScheduler\(\s*\{\s*path/.test(appSource(projectRoot));
  if (opts.feature) {
    registerInFeature(projectRoot, requireFeature(projectRoot, opts.feature), "useScheduler", n.className, file);
  } else if (!scansTasks && !appMentions(projectRoot, n.className)) {
    log.info(
      `  Register it in src/app.ts: app.useScheduler([${n.className}]),\n` +
        "  or scan the folder: app.useScheduler({ path: 'src/tasks' }).",
    );
  }
  return file;
}

export function makeDto(name: string, opts: MakeBaseOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = inFeature(projectRoot, resolveName(name, "Dto"), opts.feature);
  const file = path.join(targetDir(projectRoot, "dto", n, opts.root), `${n.fileBase}.dto.ts`);
  write(file, renderStub("dtos/dto.stub", { ClassName: n.className }), opts.force, "DTO", projectRoot);
  writeTest(file, () => renderSpec("dto", file, { ClassName: n.className }), opts, projectRoot);
  return file;
}

// ── Tests ────────────────────────────────────────────────────────────────────

/** What `make:test` can test: the folder, file suffix and generator of each kind. */
const TEST_KINDS = {
  service: { kind: "service", suffix: "service", command: "make:service" },
  controller: { kind: "controller", suffix: "controller", command: "make:controller" },
  config: { kind: "config", suffix: "config", command: "make:config" },
  middleware: { kind: "middleware", suffix: "middleware", command: "make:middleware" },
  mail: { kind: "mail", suffix: "mail", command: "make:mail" },
  event: { kind: "event", suffix: "event", command: "make:event" },
  listener: { kind: "listener", suffix: "listener", command: "make:listener" },
  queue: { kind: "queue", suffix: "queue", command: "make:queue" },
  worker: { kind: "worker", suffix: "worker", command: "make:worker" },
  task: { kind: "task", suffix: "task", command: "make:task" },
  agent: { kind: "agent", suffix: "agent", command: "make:agent" },
  dto: { kind: "dto", suffix: "dto", command: "make:dto" },
  notification: { kind: "notification", suffix: "notification", command: "make:notification" },
  gate: { kind: "gate", suffix: "gate", command: "make:gate" },
  policy: { kind: "policy", suffix: "policy", command: "make:policy" },
  model: { kind: "model", suffix: "model", command: "make:model" },
  class: { kind: "class", suffix: "", command: "make:class" },
} as const satisfies Record<string, { kind: Kind; suffix: string; command: string }>;

type TestKind = keyof typeof TEST_KINDS;
const isTestKind = (k: string | undefined): k is TestKind => k !== undefined && Object.prototype.hasOwnProperty.call(TEST_KINDS, k);

export type MakeTestOptions = Omit<MakeBaseOptions, "notest"> & {
  /** The kind of file to test: service, controller, ..., class. Guessed from the name when left out. */
  type?: string;
};

/**
 * `make:test user.service` (or `UserService`, or `--type service user`):
 * write `user.service.spec.ts` next to `src/services/user.service.ts`. A
 * resource service or controller gets tests for each of its methods; other
 * files get a test that creates the class and a todo per method. A name that
 * matches no file (`make:test checkout`) gets a starter spec in src/tests/.
 * A path (`make:test src/shop/catalog.service.ts`) names the file directly.
 */
export function makeTest(name: string, opts: MakeTestOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const parts = name.split(/[\\/]+/).filter(Boolean);
  const last = parts.pop() ?? "";
  const type = opts.type?.toLowerCase();
  if (type !== undefined && !isTestKind(type)) {
    throw new CliError(`Unknown --type "${opts.type}". Use one of: ${Object.keys(TEST_KINDS).join(", ")}.`);
  }

  const pathTarget = sourceAtPath(projectRoot, opts.cwd ?? process.cwd(), name);
  if (pathTarget) {
    const suffix = path.basename(pathTarget).match(/\.(\w+)\.ts$/)?.[1]?.toLowerCase();
    const fromFile = suffix === undefined ? "class" : isTestKind(suffix) ? suffix : undefined;
    return write(specFileFor(pathTarget), specForExisting(pathTarget, type ?? fromFile), opts.force, "Test", projectRoot);
  }

  // `user.service` names the kind after a dot, `UserService` as its last word.
  let base = last;
  let kind: TestKind | undefined = type;
  const dotted = last.match(/^(.+)\.(\w+)$/);
  if (dotted && isTestKind(dotted[2].toLowerCase())) {
    base = dotted[1];
    kind ??= dotted[2].toLowerCase() as TestKind;
  } else if (!kind) {
    const w = words(last);
    const guess = w[w.length - 1];
    if (w.length > 1 && guess !== "class" && isTestKind(guess)) kind = guess;
  }

  let target: string | undefined;
  let expected: string | undefined;
  if (kind) {
    const k = TEST_KINDS[kind];
    const n = resolveName([...parts, base].join("/"), k.suffix ? pascalCase(k.suffix) : "");
    const fileName = k.suffix ? `${n.fileBase}.${k.suffix}.ts` : `${n.fileBase}.ts`;
    const file = opts.root
      ? path.join(targetDir(projectRoot, k.kind, n, opts.root), fileName)
      : k.kind === "controller"
        ? controllerFor(projectRoot, n).file
        : existingFile(projectRoot, k.kind, n, k.suffix);
    if (fs.existsSync(file)) target = file;
    else expected = `There is no ${relPath(projectRoot, file)} to test. Create it: megh ${k.command} ${[...parts, n.base].join("/")}`;
    // An explicit kind must exist; a guessed one may just be part of the name.
    if (expected && (type || dotted)) throw new CliError(expected);
  }

  if (!target) {
    const matches = findSources(projectRoot, parts, dotted && !kind ? last.toLowerCase() : kebabCase(last));
    if (matches.length > 1) {
      throw new CliError(
        `"${name}" matches several files: ${matches.map((f) => relPath(projectRoot, f)).join(", ")}. ` +
          `Name one, e.g. megh make:test ${path.basename(matches[0]).replace(/\.ts$/, "")}, or pass --type.`,
      );
    }
    if (matches.length === 1) {
      target = matches[0];
      const suffix = path.basename(target).match(/\.(\w+)\.ts$/)?.[1]?.toLowerCase();
      kind = suffix === undefined ? "class" : isTestKind(suffix) ? suffix : undefined;
    }
  }
  if (!target && expected) throw new CliError(expected);

  if (!target) {
    const n = resolveName([...parts, last].join("/"));
    const file = path.join(targetDir(projectRoot, "test", n, opts.root), `${n.fileBase}.spec.ts`);
    return write(file, renderBlankSpec(titleOf(n.base)), opts.force, "Test", projectRoot);
  }
  return write(specFileFor(target), specForExisting(target, kind), opts.force, "Test", projectRoot);
}

/**
 * The file `name` points to when it is a path (`src/shop/catalog.service.ts`,
 * with or without `.ts`) rather than a name. A path ending in `.ts` must exist.
 */
function sourceAtPath(projectRoot: string, cwd: string, name: string): string | undefined {
  const isPath = /\.ts$/i.test(name);
  if (!isPath && !/[\\/]/.test(name)) return undefined;
  const given = isPath ? name : `${name}.ts`;
  const file = [path.resolve(cwd, given), path.resolve(projectRoot, given), path.resolve(projectRoot, "src", given)].find(
    (f) => fs.existsSync(f) && fs.statSync(f).isFile(),
  );
  if (!isPath && !file) return undefined;
  if (!file) {
    throw new CliError(`There is no ${name} to test. Give the path of an existing file, or a name such as user.service.`);
  }
  if (/\.(spec|test|d)\.ts$/i.test(file)) throw new CliError(`${relPath(projectRoot, file)} is not a file to write a test for.`);
  if (path.relative(projectRoot, file).startsWith("..")) throw new CliError(`${name} is outside the project.`);
  return file;
}

/**
 * `.ts` files under src/ (in the `dirs` sub-path, if given) named `<base>.ts`
 * or `<base>.<suffix>.ts` (its controller is plural: `users.controller.ts`), leaving out specs and declaration files.
 */
function findSources(projectRoot: string, dirs: string[], base: string): string[] {
  const src = path.join(projectRoot, "src");
  const found: string[] = [];
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const plural = kebabCase(pluralRoute(snakeCase(base)));
  const pattern = new RegExp(`^(${escaped}(\\.\\w+)?|${plural}\\.controller)\\.ts$`, "i");
  const walk = (dir: string) => {
    for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && !entry.name.startsWith(".")) walk(full);
      } else if (pattern.test(entry.name) && !/\.(spec|test|d)\.ts$/.test(entry.name)) {
        const segments = path.relative(src, path.dirname(full)).split(path.sep);
        if (dirs.every((d) => segments.includes(d))) found.push(full);
      }
    }
  };
  walk(src);
  return found.sort();
}

/** The `.ts` file `source` (in `file`) imports `name` from, if it is a relative import. */
function importedFile(file: string, source: string, name: string): string | undefined {
  const re = new RegExp(`import\\s*(?:type\\s*)?\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"](\\.[^'"]+)['"]`);
  const spec = source.match(re)?.[1];
  if (!spec) return undefined;
  const resolved = path.resolve(path.dirname(file), spec);
  return [`${resolved}.ts`, path.join(resolved, "index.ts")].find((f) => fs.existsSync(f));
}

/**
 * The spec for an existing file. Resource services and controllers, and the
 * basic generated ones, are recognised and get full tests; anything else a
 * generic spec.
 */
function specForExisting(file: string, kind: TestKind | undefined): string {
  const source = fs.readFileSync(file, "utf8");
  const ClassName = source.match(/export\s+class\s+(\w+)/)?.[1];
  const schemaFrom = (modelName: string) => {
    const modelFile = importedFile(file, source, modelName);
    return modelFile ? { modelFile, schema: readModelSchema(fs.readFileSync(modelFile, "utf8")) } : undefined;
  };
  // A controller that only names the DTOs: find the model through its service.
  const schemaFromService = (serviceName: string, modelName: string) => {
    const serviceFile = importedFile(file, source, serviceName);
    if (!serviceFile) return undefined;
    const modelFile = importedFile(serviceFile, fs.readFileSync(serviceFile, "utf8"), modelName);
    return modelFile ? { modelFile, schema: readModelSchema(fs.readFileSync(modelFile, "utf8")) } : undefined;
  };
  const varOf = (cls: string) => cls[0].toLowerCase() + cls.slice(1);

  if (kind === "service" && ClassName) {
    const repository = source.match(/@InjectRepository\(\s*(\w+)\s*\)/)?.[1];
    const queried = /paginate\(\s*request/.test(source) ? source.match(/(\w+)\.query\(\)\s*\.orderBy\(/)?.[1] : undefined;
    const Model = repository ?? queried;
    const model = Model ? schemaFrom(Model) : undefined;
    if (Model && model) {
      const common = { ClassName, serviceFile: file, Model, modelVar: varOf(Model), modelFile: model.modelFile, fields: model.schema.inputFields };
      if (repository) return renderTypeormServiceSpec(common);
      return renderModelServiceSpec({ ...common, primaryKey: model.schema.primaryKey, primaryKeyType: model.schema.primaryKeyType });
    }
    if (/sayHello\(\)\s*\{\s*return 'Hello World!';/.test(source)) return renderSpec("basic-service", file, { ClassName });
  }

  if (kind === "controller" && ClassName) {
    const route = source.match(/@Controller\(\s*['"`]\/?([^'"`]*)['"`]/)?.[1] ?? "";
    const ctor = source.match(/constructor\(\s*private\s+readonly\s+(\w+)\s*:\s*(\w+)/);
    // `Paginated(UserDto)`, or `Paginated(User)` in controllers from before 0.11.
    const paginated = source.match(/Paginated\((\w+?)(?:Dto)?\)/)?.[1];
    const plural = source.match(/List(\w+)Query/)?.[1];
    // An owner-scoped controller (`@AuthUser()` on each route) gets the generic spec.
    if (ctor && paginated && plural && !/@AuthUser\(\)/.test(source)) {
      const model = schemaFrom(paginated) ?? schemaFromService(ctor[2], paginated);
      const dtoFile = importedFile(file, source, `Create${paginated}Dto`);
      if (model && dtoFile) {
        return renderModelControllerSpec({
          ClassName,
          controllerFile: file,
          dtoFile,
          Model: paginated,
          Plural: plural,
          modelVar: varOf(paginated),
          ServiceClass: ctor[2],
          serviceVar: ctor[1],
          route,
          primaryKey: model.schema.primaryKey,
          idType: source.match(/show\(\s*@Param\(\s*'id'\s*\)\s*id:\s*(\w+)/)?.[1] ?? "number",
          fields: model.schema.inputFields,
        });
      }
    }
    const notFound = source.match(/HttpExceptions\.notFound\('(\w+) not found\.'\)/)?.[1];
    if (ctor && notFound && /findByPk\(/.test(source)) {
      return renderResourceControllerSpec({
        ClassName,
        controllerFile: file,
        Model: notFound,
        modelVar: varOf(notFound),
        ServiceClass: ctor[2],
        serviceVar: ctor[1],
        route,
        fields: [],
      });
    }
    if (new RegExp(`message: '${ClassName} works'`).test(source)) return renderSpec("basic-controller", file, { ClassName, route });
    if ((source.match(/Method not implemented\./g) ?? []).length === 5) return renderSpec("rest-controller", file, { ClassName, route });
  }
  return renderGenericSpec(file, source, kind);
}

export type MakeMigrationOptions = Pick<MakeBaseOptions, "cwd" | "force"> & {
  /** Create this table (overrides the name-based guess). */
  create?: string;
  /** Alter this table (overrides the name-based guess). */
  table?: string;
  /** Clock for the file name's timestamp (tests). */
  now?: Date;
};

/** `YYYYMMDDHHmmss` in UTC, like the times `migrate:status` prints. Migrations run in file-name order. */
export function migrationTimestamp(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}` +
    `${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}`
  );
}

/**
 * `now`, or one second after the newest migration if that is later: an
 * earlier run may have numbered its migrations a few seconds ahead, or named
 * them in local time, as the CLI used to, and migrations run in file-name order.
 */
export function firstFreeTimestamp(folder: string, now: Date): Date {
  const stamps = fs.existsSync(folder)
    ? fs.readdirSync(folder).flatMap((f) => f.match(/^(\d{14})_/)?.[1] ?? [])
    : [];
  const latest = stamps.sort().pop();
  if (!latest) return now;
  const [y, mo, d, h, mi, s] = [0, 4, 6, 8, 10, 12].map((i, k) => Number(latest.slice(i, k === 0 ? 4 : i + 2)));
  const next = new Date(Date.UTC(y, mo - 1, d, h, mi, s + 1));
  return next > now ? next : now;
}

/** The file for a new migration, after the existing ones. The same name in the same second is the same file. */
function newMigrationFile(folder: string, name: string, now = new Date()): string {
  const fileAt = (date: Date) => path.join(folder, `${migrationTimestamp(date)}_${name}.ts`);
  return fs.existsSync(fileAt(now)) ? fileAt(now) : fileAt(firstFreeTimestamp(folder, now));
}

/**
 * Create `<migrations>/<timestamp>_<name>.ts`. `create_<table>_table` gives a
 * create-table migration, `add_x_to_<table>_table` (also from/in, and
 * remove/drop/alter/change/update) an alter-table one, anything else a blank one.
 */
export function makeMigration(name: string, opts: MakeMigrationOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const snake = snakeCase(name);
  if (!snake) throw new CliError(`Invalid migration name "${name}".`);
  const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
  const { migrations } = databasePaths(projectRoot, pkg);

  const createTable =
    opts.create ?? (opts.table ? undefined : snake.match(/^create_(\w+?)_table$/)?.[1]);
  const alterTable =
    opts.table ??
    (opts.create ? undefined : snake.match(/^(?:add|remove|drop|alter|change|update)_\w+_(?:to|from|in|on)_(\w+?)_table$/)?.[1]);

  const content = createTable
    ? renderStub("migrations/create-table.stub", { table: createTable })
    : alterTable
      ? renderStub("migrations/alter-table.stub", { table: alterTable })
      : renderStub("migrations/migration.stub");

  const file = newMigrationFile(migrations, snake, opts.now);
  return write(file, content, opts.force, "Migration", projectRoot);
}

export type MakeMessagingOptions = Pick<MakeMigrationOptions, "cwd" | "force" | "now">;

/**
 * Create the migration for Megh's messaging tables: the outbox, scheduler
 * locks and the dedupe store (`megh_outbox`, `megh_locks`, `megh_dedupe`).
 */
export function makeMessaging(opts: MakeMessagingOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
  const { migrations } = databasePaths(projectRoot, pkg);
  const existing = fs.existsSync(migrations)
    ? fs.readdirSync(migrations).find((f) => /_create_messaging_tables\.[cm]?[jt]s$/.test(f))
    : undefined;
  if (existing && !opts.force) {
    throw new CliError(
      `The messaging tables already have a migration: ${relPath(projectRoot, path.join(migrations, existing))}. Pass --force to write another.`,
    );
  }
  const content = [
    'import { createMessagingTables, defineMigration, dropMessagingTables } from "@meghjs/core";',
    "",
    "// Megh messaging: the outbox (megh_outbox), scheduler locks (megh_locks)",
    "// and the dedupe store (megh_dedupe).",
    "export default defineMigration({",
    "  up: (schema) => createMessagingTables(schema),",
    "  down: (schema) => dropMessagingTables(schema),",
    "});",
    "",
  ].join("\n");
  const file = newMigrationFile(migrations, "create_messaging_tables", opts.now);
  const written = write(file, content, opts.force, "Migration", projectRoot);
  log.info("  Run it with: megh migrate. Then turn the outbox on: app.useMessaging({ outbox: true }).");
  return written;
}

export type MakeSeederOptions = Pick<MakeBaseOptions, "cwd" | "force">;

/**
 * Create `<seeders>/<name>.seeder.ts`. `make:seeder database` writes the
 * entry seeder that `db:seed` runs, calling the seeders that already exist.
 */
export function makeSeeder(name: string, opts: MakeSeederOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  if (/[\/]/.test(name)) throw new CliError(`Seeders live in one folder: use a plain name, not "${name}".`);
  // `UserSeeder`, `user_seeder` and `users` all name the file after the table.
  const snake = snakeCase(name.replace(/[-_]?seeder$/i, ""));
  if (!snake) throw new CliError(`Invalid seeder name "${name}".`);
  const { seeders } = databasePaths(projectRoot);
  const file = path.join(seeders, `${snake}.seeder.ts`);
  const rel = (p: string) => relPath(projectRoot, p);

  let content: string;
  if (snake === "database") {
    content = renderEntrySeeder(existingSeeders(seeders).filter((s) => s !== "database"));
  } else {
    content = renderStub("seeders/seeder.stub", { table: pluralRoute(snake) });
  }
  write(file, content, opts.force, "Seeder", projectRoot);

  if (snake !== "database") {
    const entry = path.join(seeders, "database.seeder.ts");
    if (fs.existsSync(entry)) {
      log.info(`  Run it from ${rel(entry)}: await call('${snake}');`);
    } else {
      log.info(
        "  megh db:seed runs every seeder in file-name order. To choose the order, " +
          "create the entry seeder: megh make:seeder database",
      );
    }
  }
  return file;
}

/** The `database` seeder, calling `others` in order. */
export function renderEntrySeeder(others: string[]): string {
  return renderStub("seeders/database-seeder.stub", {
    params: others.length ? "{ call }" : "",
    body: others.length
      ? `await call(${others.map((s) => `'${s}'`).join(", ")});`
      : `// Add { call } to run()'s parameters, then: await call('roles', 'users');`,
  });
}

/** Names of the seeders in `folder`, in file-name order. */
function existingSeeders(folder: string): string[] {
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder)
    .filter((f) => /\.(c?js|mjs|c?ts|mts)$/.test(f) && !/\.d\.[cm]?ts$/.test(f))
    .sort()
    .map((f) => f.replace(/\.(c?js|mjs|c?ts|mts)$/, "").replace(/\.seeder$/, ""));
}

export type MakeFactoryOptions = Pick<MakeBaseOptions, "cwd" | "force">;

/**
 * `make:factory user`: `<factories>/user.factory.ts` exporting `UserFactory`,
 * with a Faker value for each of the model's columns. Foreign keys use the
 * related model's factory when it exists.
 */
export function makeFactory(name: string, opts: MakeFactoryOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const n = resolveName(name.replace(/[-_.]?factory$/i, ""), "Model");
  const modelFile = existingFile(projectRoot, "model", n, "model");
  if (!fs.existsSync(modelFile)) {
    throw new CliError(
      `There is no ${n.base} model (${relPath(projectRoot, modelFile)}) to build a factory for. ` +
        `Create it first: megh make:model ${n.base}`,
    );
  }
  const model = resolveResourceModel(projectRoot, [...n.dirs, n.base].join("/"));
  if (model.typeorm) throw new CliError(`${relPath(projectRoot, modelFile)} is a TypeORM entity; factories build Megh ORM models.`);

  const { factories } = databasePaths(projectRoot);
  const file = path.join(factories, ...n.dirs, `${n.fileBase}.factory.ts`);
  const fields = model.schema!.inputFields;
  const foreignKeys: ForeignKey[] = fields
    .filter((f) => /_id$/.test(columnForProperty(f.name)) && (f.ts === "number" || f.ts === "string"))
    .map((f) => {
      const related = resolveName(columnForProperty(f.name).replace(/_id$/, ""), "Model");
      const factoryFile = path.join(factories, `${related.fileBase}.factory.ts`);
      const exists = fs.existsSync(factoryFile);
      return {
        column: f.name,
        model: snakeCase(related.base),
        ...(exists ? { factory: `${related.base}Factory`, factoryImport: importPath(file, factoryFile) } : {}),
      };
    });

  write(
    file,
    renderFactory({ model: n.base, modelImport: importPath(file, modelFile), fields, foreignKeys }),
    opts.force,
    "Factory",
    projectRoot,
  );
  log.info(`  Use it in a seeder or test: await ${n.base}Factory.createMany(10);`);
  if (!installedVersion("@faker-js/faker", projectRoot)) {
    log.warn("Factories use Faker for fake values. Install it: npm install -D @faker-js/faker");
  }
  return file;
}

export type MakeViewOptions = {
  /** Directory to start the project-root search from. Defaults to `process.cwd()`. */
  cwd?: string;
  force?: boolean;
  /**
   * The layout the page extends, in dot notation (`layouts.admin`), or
   * `false` for a standalone HTML page. Defaults to `layouts.app` when
   * views/layouts/app.megh.html exists.
   */
  layout?: string | false;
  /** Write an `<x-name>` component to views/components/ instead of a page. */
  component?: boolean;
};

/**
 * A view in views/<name>.megh.html. The name takes dots or slashes:
 * `make:view pages.about` and `make:view pages/about` both write
 * views/pages/about.megh.html, rendered with `Results.View('pages.about')`.
 */
export function makeView(name: string, opts: MakeViewOptions = {}): string {
  const projectRoot = requireProjectRoot(opts.cwd ?? process.cwd());
  const parts = name
    .replace(/\.megh\.html$/, "")
    .split(/[./\\]+/)
    .filter(Boolean)
    .map((p) => kebabCase(p));
  if (!parts.length || parts.some((p) => !p)) throw new CliError(`Invalid view name "${name}".`);
  const viewsDir = path.join(projectRoot, "views");
  const base = parts[parts.length - 1];
  const title = titleOf(pascalCase(base));

  if (opts.component) {
    // `make:view alert -c` -> views/components/alert.megh.html, used as <x-alert>.
    const dirs = parts[0] === "components" ? parts.slice(1) : parts;
    const file = path.join(viewsDir, "components", ...dirs) + ".megh.html";
    write(file, renderStub("views/component.stub", { Tag: dirs.join(".") }), opts.force, "Component", projectRoot);
    return file;
  }

  const file = path.join(viewsDir, ...parts) + ".megh.html";
  let layout = opts.layout;
  if (layout === undefined) {
    layout = fs.existsSync(path.join(viewsDir, "layouts", "app.megh.html")) ? "layouts.app" : false;
  }
  if (layout) {
    const layoutFile = path.join(viewsDir, ...layout.split(/[./\\]+/)) + ".megh.html";
    if (!fs.existsSync(layoutFile)) {
      log.warn(`  Layout ${layout} not found: create ${path.relative(projectRoot, layoutFile).split(path.sep).join("/")}`);
    }
  }
  const content = layout
    ? renderStub("views/page.stub", { Layout: layout, Title: title })
    : renderStub("views/plain.stub", { Title: title });
  write(file, content, opts.force, "View", projectRoot);
  if (!/\.useViews\(/.test(appSource(projectRoot))) {
    log.info("  Turn views on in src/app.ts with app.useViews().");
  }
  log.info(`  Render it with Results.View('${parts.join(".")}', { ... }).`);
  return file;
}

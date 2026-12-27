import { Node, SyntaxKind } from "ts-morph";
import type { ClassDeclaration, SourceFile } from "ts-morph";
import {
  addSpecifierAfter,
  CORE,
  coreImports,
  decoratorCallee,
  isCoreRef,
  nameTaken,
  referencesTo,
  renameCoreImport,
} from "../ast";
import type { CoreImports } from "../ast";
import type { Codemod } from "../codemod";
import { RENAMED_COMMANDS } from "../../renamed";
import { columnNaming } from "./v0.11.0-column-naming";

/**
 * Codemods for 0.11.0. Each one follows a section of the upgrade guide
 * (docs/content/getting-started/upgrading-0.11.md, written in
 * upgrading-next.md until the release).
 */

export const GUIDE_0110 = "https://meghjs.github.io/getting-started/upgrading-0.11";

const RENAMED = `${GUIDE_0110}#renamed-exports`;

/** A codemod that renames one export of a Megh package and its uses. */
function rename(from: string, to: string, module: string = CORE): Codemod {
  return {
    id: `rename-${from.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}`,
    version: "0.11.0",
    title: `${from} → ${to}`,
    guide: RENAMED,
    transform(sf, ctx) {
      const imports = coreImports(sf, module);
      const spec = imports.specifiers.get(from);
      if (spec && !spec.getAliasNode() && nameTaken(sf, imports, to)) {
        ctx.manual(
          spec,
          `Rename ${from} to Megh's ${to} by hand: this file already uses the name ${to} for something else.`,
        );
        return;
      }
      renameCoreImport(sf, ctx, from, to, module);
    },
  };
}

/** A codemod that renames a method of the app (or a feature) wherever it is called. */
function renameMethod(id: string, from: string, to: string): Codemod {
  return {
    id,
    version: "0.11.0",
    title: `${from}() is now ${to}()`,
    guide: RENAMED,
    transform(sf, ctx) {
      for (const access of sf.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)) {
        if (access.getName() === from) ctx.replace(access.getNameNode(), to);
      }
    },
  };
}

const INLINE_ROUTE = /^map(Get|Post|Put|Patch|Delete|Options|Head|All)$/;

/** True when `node` is a call chain that starts at `app.mapGet(...)` or another inline route. */
function isInlineRoute(node: Node): boolean {
  while (Node.isCallExpression(node)) {
    const callee = node.getExpression();
    if (!Node.isPropertyAccessExpression(callee)) return false;
    if (INLINE_ROUTE.test(callee.getName())) return true;
    node = callee.getExpression();
  }
  return false;
}

/**
 * `mapGet(...).useMiddleware()` is `useMiddlewares()`. Other libraries have a
 * `useMiddleware` too, so only calls chained on the route are changed; a route
 * kept in a variable still works through the deprecated name.
 */
const inlineMiddlewares: Codemod = {
  id: "inline-use-middlewares",
  version: "0.11.0",
  title: "Inline routes: useMiddleware() is now useMiddlewares()",
  guide: RENAMED,
  transform(sf, ctx) {
    for (const access of sf.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)) {
      if (access.getName() === "useMiddleware" && isInlineRoute(access.getExpression())) {
        ctx.replace(access.getNameNode(), "useMiddlewares");
      }
    }
  },
};

/** True when `node` is `@node(...)` or `node(...)`. */
function isCalled(node: Node): boolean {
  const parent = node.getParent();
  return Node.isDecorator(parent) || (Node.isCallExpression(parent) && parent.getExpression() === node);
}

/**
 * `@MeghWorker` is `@AppWorker`, and the base class `MeghWorkerBase` is
 * `MeghWorker`. The name `MeghWorker` changes meaning, so both are rewritten
 * together. In upgraded code `MeghWorker` is only a class: it isn't called and
 * `MeghWorkerBase` isn't there, so a second run changes nothing.
 */
const workers: Codemod = {
  id: "worker-names",
  version: "0.11.0",
  title: "@MeghWorker → @AppWorker, MeghWorkerBase → MeghWorker",
  guide: `${GUIDE_0110}#meghworker-is-the-base-class`,
  transform(sf, ctx) {
    for (const decl of sf.getExportDeclarations()) {
      if (decl.getModuleSpecifierValue() !== CORE) continue;
      if (decl.getNamedExports().some((e) => e.getNameNode().getText() === "MeghWorkerBase")) {
        ctx.manual(decl, "MeghWorkerBase is now MeghWorker, and the @MeghWorker decorator is @AppWorker: update this re-export.");
      }
    }

    const imports = coreImports(sf);
    for (const ns of imports.namespaces) {
      for (const access of sf.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)) {
        if (access.getExpression().getText() !== ns) continue;
        if (access.getName() === "MeghWorkerBase") ctx.replace(access.getNameNode(), "MeghWorker");
        else if (access.getName() === "MeghWorker" && isCalled(access)) ctx.replace(access.getNameNode(), "AppWorker");
      }
      for (const q of sf.getDescendantsOfKind(SyntaxKind.QualifiedName)) {
        if (q.getLeft().getText() === ns && q.getRight().getText() === "MeghWorkerBase") ctx.replace(q.getRight(), "MeghWorker");
      }
    }

    const base = imports.specifiers.get("MeghWorkerBase");
    const decorator = imports.specifiers.get("MeghWorker");
    const decoratorName = decorator && (decorator.getAliasNode() ?? decorator.getNameNode()).getText();
    const decorates = !!decoratorName && referencesTo(sf, decoratorName).some(isCalled);
    if (!base && !decorates) return;

    const baseTaken = base && !base.getAliasNode() && !decorator && nameTaken(sf, imports, "MeghWorker");
    if (baseTaken || (decorates && !decorator!.getAliasNode() && nameTaken(sf, imports, "AppWorker"))) {
      ctx.manual(
        (base ?? decorator)!,
        "Rename by hand: @MeghWorker is now @AppWorker and MeghWorkerBase is MeghWorker, and this file already uses one of those names for something else.",
      );
      return;
    }
    if (decorator) {
      ctx.replace(decorator.getNameNode(), "AppWorker");
      if (!decorator.getAliasNode()) for (const ref of referencesTo(sf, "MeghWorker")) ctx.replace(ref, "AppWorker");
    }
    if (base) {
      ctx.replace(base.getNameNode(), "MeghWorker");
      if (!base.getAliasNode()) for (const ref of referencesTo(sf, "MeghWorkerBase")) ctx.replace(ref, "MeghWorker");
    }
  },
};

/** `Megh.createTestApplication()` is `MeghTest.createTestApplication()`. */
const testApplication: Codemod = {
  id: "create-test-application",
  version: "0.11.0",
  title: "Megh.createTestApplication() → MeghTest.createTestApplication()",
  guide: RENAMED,
  transform(sf, ctx) {
    const imports = coreImports(sf);
    const targets = sf
      .getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)
      .filter((a) => a.getName() === "createTestApplication")
      .map((a) => a.getExpression())
      .filter((target) => isCoreRef(target, "Megh", imports));
    const named = targets.filter((t) => Node.isIdentifier(t));
    for (const t of targets) if (Node.isPropertyAccessExpression(t)) ctx.replace(t.getNameNode(), "MeghTest");
    if (!named.length) return;

    let local = [...imports.named].find(([, exported]) => exported === "MeghTest")?.[0];
    if (!local) {
      const megh = imports.specifiers.get("Megh")!;
      if (nameTaken(sf, imports, "MeghTest")) {
        ctx.manual(named[0], "Use MeghTest.createTestApplication() from @meghjs/core: this file already uses the name MeghTest for something else.");
        return;
      }
      local = "MeghTest";
      const uses = referencesTo(sf, (megh.getAliasNode() ?? megh.getNameNode()).getText());
      if (uses.length > named.length) addSpecifierAfter(megh, "MeghTest", ctx);
      else ctx.replace(megh, "MeghTest");
    }
    for (const t of named) ctx.replace(t, local);
  },
};

function isListener(cls: ClassDeclaration, imports: CoreImports): boolean {
  const base = cls.getExtends()?.getExpression();
  return (
    (!!base && isCoreRef(base, "MeghEventListener", imports)) ||
    cls.getImplements().some((i) => isCoreRef(i.getExpression(), "MeghEventListenerInterface", imports)) ||
    cls.getDecorators().some((d) => isCoreRef(decoratorCallee(d), "Listener", imports))
  );
}

/** True when the file imports from a `*.listener` file, as generated tests do. */
const importsListener = (sf: SourceFile) =>
  sf.getImportDeclarations().some((d) => /\.listener(\.[cm]?js)?$/.test(d.getModuleSpecifierValue()));

/** A listener's `handler()` method is `handle()`. */
const listenerHandle: Codemod = {
  id: "listener-handle",
  version: "0.11.0",
  title: "Listeners: handler() → handle()",
  guide: `${GUIDE_0110}#listeners-use-handle`,
  transform(sf, ctx) {
    const imports = coreImports(sf);
    for (const cls of sf.getDescendantsOfKind(SyntaxKind.ClassDeclaration)) {
      if (!isListener(cls, imports)) continue;
      const method = cls.getInstanceMethod("handler") ?? cls.getInstanceProperty("handler");
      if (!method || !(Node.isMethodDeclaration(method) || Node.isPropertyDeclaration(method))) continue;
      if (cls.getInstanceMember("handle")) {
        ctx.manual(method, "Listeners now run handle(), and this class has both handle() and handler(): keep the one that handles the event, as handle().");
        continue;
      }
      ctx.replace(method.getNameNode(), "handle");
      for (const access of cls.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)) {
        if (access.getName() === "handler" && Node.isThisExpression(access.getExpression())) {
          ctx.replace(access.getNameNode(), "handle");
        }
      }
    }
    if (!importsListener(sf)) return;
    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const callee = call.getExpression();
      if (Node.isPropertyAccessExpression(callee) && callee.getName() === "handler" && !Node.isThisExpression(callee.getExpression())) {
        ctx.manual(call, "If this calls a listener, its method is now handle().");
      }
    }
  },
};

/** `HttpResponse` is replaced by `Results`, whose body is different: by hand. */
const httpResponse: Codemod = {
  id: "http-response",
  version: "0.11.0",
  title: "HttpResponse → Results with @Returns",
  guide: `${GUIDE_0110}#httpresponse-is-deprecated`,
  transform(sf, ctx) {
    const imports = coreImports(sf);
    for (const access of sf.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)) {
      if (!isCoreRef(access.getExpression(), "HttpResponse", imports)) continue;
      ctx.manual(access, "HttpResponse is deprecated: use Results, with @Returns(Dto) to choose the fields. The body loses its message field.");
    }
  },
};

const ENV_GUIDE = `${GUIDE_0110}#environment-variables`;

/** The new name of an environment variable renamed in 0.11, else undefined. */
export function renamedEnvName(name: string): string | undefined {
  if (name === "MEGH_REDIS_URL") return "REDIS_URL";
  if (name === "MEGH_APP_NAME") return "APP_NAME";
  if (name === "MEGH_MAIL_MAILER") return "MAIL_TRANSPORT";
  return /^MEGH_MAIL_[A-Z_]+$/.test(name) ? name.slice("MEGH_".length) : undefined;
}

/** A variable in a `.env` file, set or commented out. */
const ENV_ASSIGNMENT = /^(\s*(?:#\s*)?(?:export\s+)?)([A-Z][A-Z0-9_]*)(?=\s*=)/;

/**
 * Renames the variables in `.env` files. Code that reads an old name is only
 * reported: deployments set these variables outside the repo, and reading a
 * name that isn't set there yet would, for one, move queues to localhost.
 */
const envNames: Codemod = {
  id: "env-names",
  version: "0.11.0",
  title: "MEGH_REDIS_URL, MEGH_MAIL_* and MEGH_APP_NAME lose the prefix",
  guide: ENV_GUIDE,
  transform(sf, ctx) {
    for (const node of [
      ...sf.getDescendantsOfKind(SyntaxKind.Identifier),
      ...sf.getDescendantsOfKind(SyntaxKind.StringLiteral),
    ]) {
      const name = Node.isStringLiteral(node) ? node.getLiteralValue() : node.getText();
      const to = renamedEnvName(name);
      if (to) ctx.manual(node, `${name} is now ${to}. Set ${to} where you deploy, then use it here.`);
    }
  },
  text: {
    match: (rel) => /^\.env(\..+)?$/.test(rel),
    transform(text, manual) {
      const lines = text.split("\n");
      const set = new Set(lines.filter((l) => !/^\s*#/.test(l)).map((l) => ENV_ASSIGNMENT.exec(l)?.[2]));
      let reminded = false;
      return lines
        .map((line, i) => {
          const m = ENV_ASSIGNMENT.exec(line);
          const to = m && renamedEnvName(m[2]);
          if (!m || !to) return line;
          const commented = m[1].includes("#");
          if (set.has(to)) {
            if (!commented) manual(i + 1, `${m[2]} is now ${to}, which this file sets too: keep one of them, as ${to}.`);
            return line;
          }
          if (!commented && !reminded) {
            reminded = true;
            manual(i + 1, "Renamed the MEGH_ variables in this file. Rename them where you deploy too: the old names stop working in 1.0.");
          }
          return m[1] + to + line.slice(m[0].length);
        })
        .join("\n");
    },
  },
  project({ sources, envFiles, manual }) {
    const env = [...envFiles.values()];
    const sets = (name: string) => env.some((t) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*\\S`, "m").test(t));
    const usesRedisQueues =
      env.some((t) => /^\s*(?:export\s+)?MEGH_(QUEUE|MESSAGING)_TRANSPORT\s*=\s*["']?redis\b/m.test(t)) &&
      [...sources.values()].some((t) => /\bMegh(Queue|Worker)\b/.test(t));
    if (usesRedisQueues && sets("REDIS_URL")) {
      manual(
        "Queues without a redis option now connect to REDIS_URL. If that is another Redis server than your queues used, " +
          "set MEGH_REDIS_URL to the queues' server, or pass redis: { url } to @AppQueue and @AppWorker.",
      );
    }
  },
};

/** `megh <command>` or `npx @meghjs/cli <command>` in a package.json script. */
const MEGH_COMMAND = /((?<![\w-])(?:megh|@meghjs\/cli(?:@[\w.-]+)?)\s+)([a-z]+:[a-z]+)(?![\w:-])/g;
const BUILD_PROJECT = /((?<![\w-])(?:megh|@meghjs\/cli(?:@[\w.-]+)?)\s+build\s+)-p(?=\s)/g;

/** The old command names are gone, so scripts that call them must change. */
const cliNames: Codemod = {
  id: "cli-names",
  version: "0.11.0",
  title: "CLI commands: make:hash is hash:make, sync:model is model:sync, ...",
  guide: `${GUIDE_0110}#cli-names`,
  text: {
    match: (rel) => rel === "package.json",
    transform: (text) =>
      text
        .replace(MEGH_COMMAND, (all, megh: string, name: string) =>
          Object.hasOwn(RENAMED_COMMANDS, name) ? megh + RENAMED_COMMANDS[name] : all,
        )
        .replace(BUILD_PROJECT, "$1--project"),
  },
};

const MAIL_TRANSPORTS = ["Smtp", "Log", "Array", "Failover", "SendGrid", "Mailgun", "Postmark", "Resend"];

export const codemods0110: Codemod[] = [
  workers,
  renameMethod("use-workers", "useWorker", "useWorkers"),
  inlineMiddlewares,
  testApplication,
  listenerHandle,
  httpResponse,
  envNames,
  cliNames,
  columnNaming(`${GUIDE_0110}#column-names`),
  rename("UseMiddleware", "UseMiddlewares"),
  rename("Injectable", "AppService"),
  rename("Queue", "AppQueue"),
  rename("IRequest", "HttpRequest"),
  rename("IResponse", "HttpReply"),
  ...MAIL_TRANSPORTS.map((name) => rename(`${name}Transport`, `${name}MailTransport`)),
  rename("ValidationErrorException", "ValidationException"),
  rename("InternalErrorException", "InternalServerErrorException"),
  rename("EnvironmentVariableNotFound", "EnvironmentVariableError"),
  rename("OAuthError", "OAuthException", "@meghjs/oauth"),
];

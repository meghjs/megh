import { Node, SyntaxKind } from "ts-morph";
import { coreImports } from "../ast";
import type { Codemod } from "../codemod";
import type { DependencyChange } from "../registry";
import { ORM_EXPORTS, splitOrmImports } from "../../utils/orm-imports";
import { importsPackage } from "../../commands/upgrade";

/**
 * Codemods for 0.10.0. Each one follows a section of the upgrade guide
 * (docs/content/getting-started/upgrading-0.10.md).
 */

export const GUIDE_0100 = "https://meghjs.github.io/getting-started/upgrading-0.10";

/** The ORM moved from `@meghjs/core` to `@meghjs/orm`. */
const ormPackage: Codemod = {
  id: "orm-package",
  version: "0.10.0",
  title: "Megh ORM imports move to @meghjs/orm",
  guide: `${GUIDE_0100}#the-orm-is-its-own-package`,
  transform(sf, ctx) {
    for (const decl of sf.getImportDeclarations()) {
      if (decl.getModuleSpecifierValue() !== "@meghjs/core") continue;
      const text = decl.getText();
      const split = splitOrmImports(text);
      if (split !== text) ctx.replace(decl, split);
    }
    // Re-exports and `core.Model` through a namespace import: by hand.
    for (const decl of sf.getExportDeclarations()) {
      if (decl.getModuleSpecifierValue() !== "@meghjs/core") continue;
      const names = decl.getNamedExports().map((e) => e.getNameNode().getText()).filter((n) => ORM_EXPORTS.has(n));
      if (names.length) ctx.manual(decl, `Re-export ${names.join(", ")} from "@meghjs/orm" instead of "@meghjs/core".`);
    }
    const { namespaces } = coreImports(sf);
    if (namespaces.size) {
      sf.forEachDescendant((node) => {
        if (!Node.isPropertyAccessExpression(node)) return;
        const target = node.getExpression();
        if (Node.isIdentifier(target) && namespaces.has(target.getText()) && ORM_EXPORTS.has(node.getName())) {
          ctx.manual(node, `${node.getName()} is in @meghjs/orm now: import it from there.`);
        }
      });
    }
  },
};

/** bullmq, @redis/client and amqplib are optional peers of core now. */
const driverPeers: Codemod = {
  id: "driver-peers",
  version: "0.10.0",
  title: "Install the Redis or RabbitMQ driver your transport uses",
  guide: `${GUIDE_0100}#messaging-drivers-are-optional`,
  project(ctx) {
    const texts = [...ctx.envFiles.values(), ...ctx.sources.values()];
    // A set (not commented-out) variable, or `transport: "redis"` in code.
    const uses = (transport: string) =>
      texts.some((t) =>
        new RegExp(`^[ \\t]*(export[ \\t]+)?MEGH_(MESSAGING|QUEUE)_TRANSPORT[ \\t]*=[ \\t]*["']?${transport}\\b|transport:\\s*["']${transport}["']`, "m").test(t),
      );
    if (uses("redis")) {
      ctx.manual("The redis transport needs its drivers, which @meghjs/core no longer installs: npm install bullmq @redis/client");
    }
    if (uses("rabbitmq")) {
      ctx.manual("The rabbitmq transport needs its driver, which @meghjs/core no longer installs: npm install amqplib");
    }
  },
};

/** `app.registerFastifyPlugin()` is renamed `app.useFastifyPlugin()`. */
const useFastifyPlugin: Codemod = {
  id: "use-fastify-plugin",
  version: "0.10.0",
  title: "registerFastifyPlugin() is now useFastifyPlugin()",
  guide: `${GUIDE_0100}#registerfastifyplugin-is-now-usefastifyplugin`,
  transform(sf, ctx) {
    for (const access of sf.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)) {
      if (access.getName() === "registerFastifyPlugin") ctx.replace(access.getNameNode(), "useFastifyPlugin");
    }
  },
};

export const codemods0100: Codemod[] = [ormPackage, driverPeers, useFastifyPlugin];

/** Add `@meghjs/orm` to apps that use the ORM. */
export const dependencies0100: DependencyChange = {
  version: "0.10.0",
  addAtTarget: ["@meghjs/orm"],
  when: (texts) =>
    texts.some((t) => importsPackage(t, "@meghjs/orm") || /\.use(MeghORM|Orm|Database)\s*\(/.test(t) || splitOrmImports(t) !== t),
  guide: `${GUIDE_0100}#the-orm-is-its-own-package`,
};

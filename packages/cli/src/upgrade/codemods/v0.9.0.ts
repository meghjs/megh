import { Node, SyntaxKind } from "ts-morph";
import type { SourceFile } from "ts-morph";
import { coreImports, renameCoreImport } from "../ast";
import type { CoreImports } from "../ast";
import type { Codemod } from "../codemod";

/**
 * Codemods for 0.9.0. Each one follows a section of the upgrade guide
 * (docs/content/getting-started/upgrading-next.md, which becomes the 0.9
 * guide at release).
 */

export const GUIDE_090 = "https://meghjs.github.io/next/getting-started/upgrading-next";

/** True when `name` in this file means something other than Megh's `name`. */
function nameTaken(sf: SourceFile, imports: CoreImports, name: string): boolean {
  if (imports.named.has(name)) return imports.named.get(name) !== name;
  const imported = sf
    .getImportDeclarations()
    .some(
      (d) =>
        d.getDefaultImport()?.getText() === name ||
        d.getNamespaceImport()?.getText() === name ||
        d.getNamedImports().some((s) => (s.getAliasNode() ?? s.getNameNode()).getText() === name),
    );
  if (imported) return true;
  const declared = [
    SyntaxKind.ClassDeclaration,
    SyntaxKind.FunctionDeclaration,
    SyntaxKind.InterfaceDeclaration,
    SyntaxKind.TypeAliasDeclaration,
    SyntaxKind.EnumDeclaration,
  ] as const;
  if (declared.some((kind) => sf.getDescendantsOfKind(kind).some((d) => d.getName() === name))) return true;
  return sf
    .getDescendantsOfKind(SyntaxKind.VariableDeclaration)
    .some((v) => Node.isIdentifier(v.getNameNode()) && v.getName() === name);
}

/** A codemod that renames one `@meghjs/core` export and its uses. */
function rename(id: string, from: string, to: string, anchor: string): Codemod {
  return {
    id,
    version: "0.9.0",
    title: `${from} → ${to}`,
    guide: `${GUIDE_090}#${anchor}`,
    transform(sf, ctx) {
      const imports = coreImports(sf);
      const spec = imports.specifiers.get(from);
      // `import { from }` (no alias) would become `to`: refuse when that name
      // already means something else in this file.
      if (spec && !spec.getAliasNode() && nameTaken(sf, imports, to)) {
        ctx.manual(
          spec,
          `Rename ${from} to Megh's ${to} by hand: this file already uses the name ${to} for something else.`,
        );
        return;
      }
      renameCoreImport(sf, ctx, from, to);
    },
  };
}

/**
 * Exports that 0.9.0 removed without a replacement. Megh uses them
 * internally; an app that imported one gets a manual step.
 */
export const REMOVED_090 = [
  // Metadata keys
  "ROUTE_META_KEY",
  "CONTROLLER_META_KEY",
  "PARAM_META_KEY",
  "QUERY_META_KEY",
  "REQUEST_BODY_META_KEY",
  "REQUEST_BODY_FILE_KEY",
  "REQUEST_BODY_FILES_KEY",
  "REQUEST_USER_META_KEY",
  "REQUEST_HEADER_META_KEY",
  "REQUEST_SESSION_META_KEY",
  "DATASOURCE_META_KEY",
  "AUTHORIZATION_META_KEY",
  "PUBLIC_META_KEY",
  "API_CONTROLLER_METADATA_KEY",
  "REQUEST_METADATA_KEY",
  "HTTP_CODE_META_KEY",
  "REDIRECT_META_KEY",
  "RESPONSE_HEADERS_META_KEY",
  "CATCH_META_KEY",
  "FILTERS_META_KEY",
  // Registries and internals
  "registerController",
  "getRegisteredControllers",
  "isController",
  "registerService",
  "getRegisteredServices",
  "createControllerDecorator",
  "getDeclaredFilters",
  "registerSocketSubscriber",
  "getSocketSubscribers",
  "isPrivate",
  "getPrivateChannelResolver",
  "EventSubscriberRegistry",
  "checkHelpers",
  "stringLength",
  "isLength",
  "ParamMetaOptions",
  "ParamMetaFilesOptions",
  "MethodParamMeta",
  "IRoute",
  "FuncRoute",
  // Helpers
  "isConstructor",
  "formatUrl",
  "parsedPath",
  "normalizePath",
  "sleep",
  "pick",
  "exclude",
  "autoCast",
  "normalizeQueryDeep",
  "transformObjectByInstanceToObject",
  "jsonToJs",
  "jsonToInstance",
  "getDataType",
  "isValidType",
  "isValidJsonString",
  "isClassValidatorClass",
  "validateObjectByInstance",
  "REQUEST_VALIDATION_OPTIONS",
  "formatValidationMessage",
];

const removedExports: Codemod = {
  id: "removed-exports",
  version: "0.9.0",
  title: "Internal exports removed from @meghjs/core",
  guide: `${GUIDE_090}#internal-exports-are-removed`,
  transform(sf, ctx) {
    const imports = coreImports(sf);
    const removed = new Set(REMOVED_090);
    for (const [name, spec] of imports.specifiers) {
      if (removed.has(name)) {
        ctx.manual(spec, `${name} is no longer exported from @meghjs/core: replace it with your own code.`);
      }
    }
    for (const ns of imports.namespaces) {
      for (const access of sf.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)) {
        const target = access.getExpression();
        if (Node.isIdentifier(target) && target.getText() === ns && removed.has(access.getName())) {
          ctx.manual(
            access,
            `${access.getName()} is no longer exported from @meghjs/core: replace it with your own code.`,
          );
        }
      }
    }
  },
};

/** A .gitignore line that already ignores the `.megh` folder at the root. */
const IGNORES_MEGH = /^\/?\.megh(\/(\*\*?)?)?$/;
/** The line `.megh/` goes after: the one ignoring the build output. */
const DIST_LINE = /^\/?dist(\/(\*\*?)?)?$/;

/** `megh serve` compiles into `.megh/build`, which projects should not commit. */
const gitignoreMegh: Codemod = {
  id: "gitignore-megh",
  version: "0.9.0",
  title: "Ignore .megh/ in .gitignore",
  guide: `${GUIDE_090}#megh-serve-compiles-into-megh-build`,
  text: {
    match: (rel) => rel === ".gitignore",
    transform(text) {
      const lines = text.split("\n");
      const bare = lines.map((l) => l.replace(/\r$/, "").trim());
      if (bare.some((l) => IGNORES_MEGH.test(l))) return text;
      const cr = text.includes("\r\n") ? "\r" : "";
      const dist = bare.findIndex((l) => DIST_LINE.test(l));
      // After the dist line, unless it is the last line without a newline.
      if (dist !== -1 && dist < lines.length - 1) {
        lines.splice(dist + 1, 0, `.megh/${cr}`);
        return lines.join("\n");
      }
      if (text === "") return ".megh/\n";
      const nl = cr + "\n";
      return text.endsWith("\n") ? `${text}.megh/${nl}` : `${text}${nl}.megh/${nl}`;
    },
  },
};

export const codemods090: Codemod[] = [
  gitignoreMegh,
  rename("validate-options", "ValidateOptons", "ValidateOptions", "renamed-exports"),
  rename("array-not-empty", "IsArrayNotEmpty", "ArrayNotEmpty", "isarraynotempty-is-now-arraynotempty"),
  rename("utility-alias", "Utility", "Injectable", "renamed-exports"),
  rename("helper-alias", "Helper", "Injectable", "renamed-exports"),
  rename("get-schema", "GetSchema", "generateSwaggerSchema", "renamed-exports"),
  rename("event-dispatch-options", "DispatchOption", "EventDispatchOptions", "renamed-exports"),
  rename("socket-dispatch-options", "DispatchOptions", "SocketDispatchOptions", "renamed-exports"),
  removedExports,
];

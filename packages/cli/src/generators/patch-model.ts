import fs from "fs";
import path from "path";
import { trackWrite } from "../utils/changes";
import { log } from "../utils/log";
import { isEsmProject, withJsExtensions } from "../utils/module-format";
import { adaptOrmImports } from "../utils/orm-imports";
import { matchQuotes } from "../utils/quotes";

export type ModelPatch = {
  /** Names to import from @meghjs/core. */
  core?: string[];
  /** Other import lines. */
  imports?: string[];
  /** Class members, each added when `has` does not match the source. */
  members: { has: RegExp; code: string }[];
};

/** Add relations / methods to a generated model. Returns whether it changed. */
export function patchModel(projectRoot: string, file: string, patch: ModelPatch): boolean {
  const rel = path.relative(projectRoot, file).split(path.sep).join("/");
  if (!fs.existsSync(file)) return false;
  let source = fs.readFileSync(file, "utf8");
  const members = patch.members.filter((m) => !m.has.test(source));
  if (!members.length) return false;
  if (!/@Table\s*\(/.test(source) || !/\n}\s*$/.test(source)) {
    log.warn(`${rel} is not a decorated Megh ORM model, so add these by hand:\n${members.map((m) => m.code).join("\n")}`);
    return false;
  }
  const coreImport = /import\s*\{([^}]*)\}\s*from\s*(["'])@meghjs\/core\2;?/;
  const match = source.match(coreImport);
  if (patch.core?.length) {
    if (match) {
      const names = new Set(match[1].split(",").map((s) => s.trim()).filter(Boolean));
      for (const n of patch.core) names.add(n);
      source = source.replace(coreImport, `import { ${[...names].sort().join(", ")} } from ${match[2]}@meghjs/core${match[2]};`);
    } else {
      source = matchQuotes(`import { ${patch.core.join(", ")} } from "@meghjs/core";\n`, source) + source;
    }
  }
  const esm = isEsmProject(projectRoot);
  for (const rawLine of patch.imports ?? []) {
    const line = matchQuotes(esm ? withJsExtensions(rawLine) : rawLine, source);
    if (source.includes(line)) continue;
    const at = source.match(coreImport);
    source = at ? source.replace(at[0], `${at[0]}\n${line}`) : `${line}\n${source}`;
  }
  const end = source.lastIndexOf("}");
  source = `${source.slice(0, end).trimEnd()}\n\n${matchQuotes(members.map((m) => m.code).join("\n\n"), source)}\n}\n`;
  trackWrite(file);
  fs.writeFileSync(file, adaptOrmImports(source, projectRoot), "utf8");
  log.success(`Model updated: ${rel}`);
  return true;
}

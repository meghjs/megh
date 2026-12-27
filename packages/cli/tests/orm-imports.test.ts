import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adaptOrmImports, splitOrmImports, usesOrmPackage } from "../src/utils/orm-imports";

describe("splitOrmImports", () => {
  it("moves the ORM's names out of a mixed core import", () => {
    const source = `import { AppService, Model, Table, type Row } from "@meghjs/core";\n\nexport class A {}\n`;
    expect(splitOrmImports(source)).toBe(
      `import { AppService } from "@meghjs/core";\nimport { Model, Table, type Row } from "@meghjs/orm";\n\nexport class A {}\n`,
    );
  });

  it("replaces an import that only has ORM names, keeping the quotes", () => {
    expect(splitOrmImports(`import { defineMigration } from '@meghjs/core';\nexport default 1;\n`)).toBe(
      `import { defineMigration } from '@meghjs/orm';\nexport default 1;\n`,
    );
  });

  it("keeps type-only imports type-only", () => {
    expect(splitOrmImports(`import type { Row, HttpRequest } from "@meghjs/core";\n`)).toBe(
      `import type { HttpRequest } from "@meghjs/core";\nimport { type Row } from "@meghjs/orm";\n`,
    );
  });

  it("merges into an @meghjs/orm import the file already has", () => {
    const source = `import { Model } from "@meghjs/orm";\nimport { Column, Injectable } from "@meghjs/core";\n`;
    expect(splitOrmImports(source)).toBe(
      `import { Model, Column } from "@meghjs/orm";\nimport { Injectable } from "@meghjs/core";\n`,
    );
  });

  it("keeps aliases", () => {
    expect(splitOrmImports(`import { Table as T, Get } from "@meghjs/core";\n`)).toBe(
      `import { Get } from "@meghjs/core";\nimport { Table as T } from "@meghjs/orm";\n`,
    );
  });

  it("leaves files without ORM names alone", () => {
    const source = `import { Controller, Get } from "@meghjs/core";\n`;
    expect(splitOrmImports(source)).toBe(source);
  });
});

describe("usesOrmPackage", () => {
  let tmp: string;
  const pkg = (deps: Record<string, string>) =>
    fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ name: "app", dependencies: deps }));
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "megh-orm-imports-"));
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("is true for apps on @meghjs/orm or a 0.10+ core", () => {
    pkg({ "@meghjs/core": "^0.9.0", "@meghjs/orm": "^0.10.0" });
    expect(usesOrmPackage(tmp)).toBe(true);
    pkg({ "@meghjs/core": "~0.10.0" });
    expect(usesOrmPackage(tmp)).toBe(true);
  });

  it("is false for apps on a core that still bundles the ORM", () => {
    pkg({ "@meghjs/core": "^0.9.2" });
    expect(usesOrmPackage(tmp)).toBe(false);
    const source = `import { Model } from "@meghjs/core";\n`;
    expect(adaptOrmImports(source, tmp)).toBe(source);
  });
});

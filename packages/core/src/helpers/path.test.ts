import fs from "fs";
import os from "os";
import path from "path";
import { pathToFileURL } from "url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PathHelper } from "./path";

let dir: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "megh-path-"));
  fs.writeFileSync(path.join(dir, "report.pdf"), "12345");
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("PathHelper", () => {
  it("gives the working directory and a module's folder", () => {
    expect(PathHelper.getCurrentDirectory()).toBe(process.cwd());
    const file = path.join(dir, "mod.js");
    expect(PathHelper.directoryOf(file)).toBe(dir);
    expect(PathHelper.directoryOf(pathToFileURL(file).href)).toBe(dir);
  });

  it("reads file info", async () => {
    const info = await PathHelper.getFileInfo(path.join(dir, "report.pdf"));
    expect(info).toMatchObject({
      name: "report",
      base: "report.pdf",
      extension: ".pdf",
      directory: dir,
      size: 5,
      isFile: true,
      isDirectory: false,
      mimeType: "application/pdf",
    });
    expect(info.modifiedAt).toBeInstanceOf(Date);
    expect(PathHelper.getFileInfoSync(dir)).toMatchObject({
      isDirectory: true,
      mimeType: null,
    });
    await expect(
      PathHelper.getFileInfo(path.join(dir, "missing")),
    ).rejects.toThrow();
  });

  it("checks whether a path stays inside a root", () => {
    expect(PathHelper.isInside(dir, "a/b.txt")).toBe(true);
    expect(PathHelper.isInside(dir, path.join(dir, "a"))).toBe(true);
    expect(PathHelper.isInside(dir, dir)).toBe(true);
    expect(PathHelper.isInside(dir, "../secret")).toBe(false);
    expect(PathHelper.isInside(dir, "a/../../secret")).toBe(false);
    expect(PathHelper.isInside(dir, dir + "-other")).toBe(false);
  });

  it("changes extensions and slashes", () => {
    expect(PathHelper.withExtension(path.join("src", "a.ts"), ".js")).toBe(
      path.join("src", "a.js"),
    );
    expect(PathHelper.withExtension("a", "json")).toBe("a.json");
    expect(PathHelper.toPosix("src\\features\\a.ts")).toBe("src/features/a.ts");
  });

  it("chains", async () => {
    const p = PathHelper(dir)
      .join("sub", "..", "report.txt")
      .withExtension(".pdf");
    expect(p.asString()).toBe(path.join(dir, "report.pdf"));
    expect(p.fileName()).toBe("report");
    expect(PathHelper.fileName("a/b.tar.gz")).toBe("b.tar");
    expect(p.mimeType()).toBe("application/pdf");
    expect(await p.exists()).toBe(true);
    expect((await p.info()).size).toBe(5);
    expect(
      PathHelper(path.join(dir, "x", "y.ts"))
        .parent()
        .asString(),
    ).toBe(path.join(dir, "x"));
    expect(PathHelper("src/a.ts").withBase("b.ts").toPosix().asString()).toBe(
      "src/b.ts",
    );
    expect(`${PathHelper("a").join("b").toPosix()}`).toBe("a/b");
  });

  it("starts from the working directory without a path", () => {
    expect(PathHelper().asString()).toBe(process.cwd());
  });
});

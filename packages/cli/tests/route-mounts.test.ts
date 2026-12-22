import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { routeList, runtimeRoutes, scanRoutes, staticRoutes } from "../src/commands/route-list";
import { mountRoute, readAppRouting, scanFeatures } from "../src/commands/route-mounts";

const REPO_ROOT = path.resolve(__dirname, "../../..");

const FILES: Record<string, string> = {
  "package.json": '{ "name": "mounts" }',
  "tsconfig.json": '{ "compilerOptions": { "experimentalDecorators": true, "emitDecoratorMetadata": true } }',
  "src/app.ts": `import { Megh } from '@meghjs/core';
const app = Megh.createApplication();
// app.setGlobalPrefix('/old');
app.setGlobalPrefix('/api', { exclude: ['/status'] });
app.useVersioning({ type: 'uri' });
export default app;
`,
  "src/controllers/home.controller.ts": `import { Controller, Get } from '@meghjs/core';
@Controller('/')
export class HomeController {
  @Get('/')
  index() {}
  @Get('/status')
  status() {}
}
@Controller('/')
export class OtherHomeController {
  @Get('/')
  index() {}
}
`,
  "src/features/vendors/vendors.controller.ts": `import { Controller, Get, Version } from '@meghjs/core';
@Controller('/')
export class VendorsController {
  @Get('/')
  index() {}
  @Version(['2', '3'])
  @Get('/:id')
  show() {}
}
`,
  "src/features/vendors/vendors.feature.ts": `import { Megh } from '@meghjs/core';
import { VendorsController } from './vendors.controller';
const vendors = Megh.createFeature('vendors');
vendors.usePrefix('/vendors').useVersion('1').useControllers([VendorsController]);
export default vendors;
`,
  "src/features/shop/vendors.controller.ts": `import { Controller, Get } from '@meghjs/core';
@Controller('/items')
export class VendorsController {
  @Get('/')
  list() {}
}
`,
  "src/features/shop/shop.feature.ts": `import { Megh } from '@meghjs/core';
export default Megh.createFeature('shop').usePrefix('shop').useControllers({ auto: true });
`,
};

const EXPECTED = [
  "GET /api",
  "GET /api",
  "GET /api/shop/items",
  "GET /api/v1/vendors",
  "GET /api/v2/vendors/:id",
  "GET /api/v3/vendors/:id",
  "GET /status",
];

describe("route:list with features, a global prefix and versions (#266)", () => {
  let root: string;
  beforeAll(() => {
    // Inside the workspace, so the compiled controllers resolve @meghjs/core.
    root = fs.mkdtempSync(path.join(REPO_ROOT, ".tmp-route-mounts-"));
    for (const [file, content] of Object.entries(FILES)) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), content);
    }
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["runtime", runtimeRoutes],
    ["static", staticRoutes],
  ] as const)("lists the paths the app serves (%s)", (_mode, list) => {
    const routes = list(root);
    expect(routes.map((r) => `${r.method} ${r.path}`).sort()).toEqual(EXPECTED);
    expect(routes.filter((r) => r.duplicate).map((r) => r.controller)).toEqual(["HomeController", "OtherHomeController"]);
    expect(routes.find((r) => r.path === "/api/v2/vendors/:id")).toMatchObject({ version: "2", handler: "show" });
  });

  it("warns about duplicates, except with --json", () => {
    const out = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    routeList({ cwd: root, static: true });
    expect(warn.mock.calls.join("\n")).toContain(
      "GET /api is declared 2 times: HomeController.index (src/controllers/home.controller.ts), OtherHomeController.index",
    );
    warn.mockClear();
    out.mockClear();
    routeList({ cwd: root, static: true, json: true });
    expect(warn).not.toHaveBeenCalled();
    expect(JSON.parse(out.mock.calls[0][0]).filter((r: any) => r.duplicate)).toHaveLength(2);
  });
});

describe("scanRoutes", () => {
  it("finds the handler past other decorators and their arguments", () => {
    const source = `/** Add @Authorized() above \`@Controller\`. */
@Controller('/categories')
export class CategoryController {
  @Get()
  @ApiResponse(200, Paginated(Category))
  @ApiResponse(400, 'no :(')
  // index(old)
  async index(@Query() query: Q) {}
  @Delete('/:id')
  @ApiResponse(200, { type: 'object', properties: wrap({ a: [1] }) })
  public delete(@Param('id') id: number) {}
}`;
    expect(scanRoutes(source, "a.ts").map((r) => `${r.method} ${r.path} ${r.handler}`)).toEqual([
      "GET /categories index",
      "DELETE /categories/:id delete",
    ]);
  });
});

describe("route mounts", () => {
  it("reports settings it can't read", () => {
    expect(readAppRouting("app.setGlobalPrefix(config.prefix); app.useVersioning(options);").unread).toEqual([
      "setGlobalPrefix()",
      "useVersioning()",
    ]);
  });

  it("keeps the path with header versioning, and uses the default version", () => {
    const app = readAppRouting("app.useVersioning({ type: 'header', defaultVersion: ['1', '2'] })");
    expect(mountRoute({ path: "/a" }, undefined, app)).toEqual([
      { path: "/a", version: "1" },
      { path: "/a", version: "2" },
    ]);
  });

  it("ignores versions while versioning is off", () => {
    expect(mountRoute({ path: "/a", versions: ["2"] }, { prefix: "x" }, readAppRouting(""))).toEqual([{ path: "/x/a" }]);
  });

  it("reads several features from one file", () => {
    const file = path.join(os.tmpdir(), "x.feature.ts");
    const [a, b] = scanFeatures(
      "Megh.createFeature('a').usePrefix('/a').useControllers([A, B]); Megh.createFeature('b').useControllers({ auto: true, path: 'src/b' })",
      file,
    );
    expect(a).toMatchObject({ prefix: "/a", controllers: [{ name: "A" }, { name: "B" }] });
    expect(b).toMatchObject({ prefix: "", scans: ["src/b"] });
  });
});

import "reflect-metadata";
import fs from "fs";
import os from "os";
import path from "path";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { MeghApplication } from "../core/application";
import { Controller } from "../http/controller";
import { Body, Session } from "../http/params";
import { Delete, Get, Post } from "../http/route-methods";
import { Results } from "../http/results";
import type { MeghSession } from "../http/session";
import { ViewEngine, setViewEngine } from "../view";
import { CsrfException, SkipCsrf, csrfToken, type CsrfOptions } from "./csrf";

const SECRET = "a".repeat(32);
const FORM = "application/x-www-form-urlencoded";

@Controller("/c")
class FormController {
  @Get("/form") form() {
    return Results.View("form");
  }
  @Get("/included") included() {
    return Results.View("included");
  }
  @Get("/plain") plain() {
    return Results.View("plain");
  }
  @Get("/token") token() {
    return { token: csrfToken() };
  }
  @Get("/json") json() {
    return { ok: true };
  }
  @Get("/page") page() {
    return Results.Inertia("Home");
  }
  @Get("/own") own() {
    return Results.View("form", { csrfToken: "mine" });
  }
  @Post("/save") save(@Body() body: Record<string, unknown>) {
    return { saved: body };
  }
  // Multipart fields are objects that point at each other: not JSON.
  @Post("/keys") keys(@Body() body: object) {
    return Object.keys(body);
  }
  @Delete("/item") remove() {
    return { removed: true };
  }
  @Post("/login") login(@Session() session: MeghSession) {
    session.regenerate().set("userId", 1);
    return { ok: true };
  }
  @Post("/logout") logout(@Session() session: MeghSession) {
    session.destroy();
    return { ok: true };
  }
  @Post("/clear") clear(@Session() session: MeghSession) {
    session.clear();
    return { ok: true };
  }
  @Post("/callback") @SkipCsrf() callback(@Body() body: unknown) {
    return { body };
  }
  @Post("/hooks/:name") hook() {
    return { hook: true };
  }
}

@SkipCsrf()
@Controller("/skipped")
class SkippedController {
  @Post("/a") a() {
    return { ok: true };
  }
}

let root: string;
beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "megh-csrf-"));
  const write = (name: string, html: string) =>
    fs.writeFileSync(path.join(root, `${name}.megh.html`), html);
  write("form", "<form method=\"post\">@csrf</form>");
  write("partial", "<meta content=\"{{ csrfToken() }}\">");
  write("included", "@include('partial')");
  write("plain", "<p>@include('text')</p>");
  write("text", "hello");
  write("app", "@inertia");
});
afterAll(() => {
  setViewEngine(undefined);
  fs.rmSync(root, { recursive: true, force: true });
});

const apps: MeghApplication[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

async function boot(
  options: CsrfOptions | null = {},
  setup?: (app: MeghApplication) => void,
  session: Parameters<MeghApplication["useSession"]>[0] = {},
) {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const app = MeghApplication.getInternalApp();
  app.useErrorLogger(false);
  // Before useSession(): the order of the two must not matter.
  if (options) app.useCsrf(options);
  app.useSession({ secret: SECRET, ...session });
  app.useViews(new ViewEngine({ root, cache: false }));
  app.useControllers([FormController, SkippedController]);
  setup?.(app);
  apps.push(app);
  await app.startForTest();
  return app;
}

type Res = { headers: Record<string, unknown>; body: string };
const cookies = (res: Res): Record<string, string> => {
  const raw = res.headers["set-cookie"];
  const list = raw === undefined ? [] : ([] as unknown[]).concat(raw);
  return Object.fromEntries(
    list.map((c) => String(c).split(";")[0].split(/=(.*)/s).slice(0, 2)),
  );
};
const header = (jar: Record<string, string>) =>
  Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
const tokenIn = (html: string) => /value="([^"]*)"/.exec(html)![1];

/** Open the form as a browser would: its token and the cookies it set. */
async function visit(app: MeghApplication) {
  const res = await app.inject("/c/form");
  return { token: tokenIn(res.body), jar: cookies(res) };
}

const post = (
  app: MeghApplication,
  url: string,
  o: {
    jar?: Record<string, string>;
    form?: Record<string, string>;
    headers?: Record<string, string>;
  } = {},
) =>
  app.inject({
    method: "POST",
    url,
    headers: {
      "content-type": FORM,
      ...(o.jar && { cookie: header(o.jar) }),
      ...o.headers,
    },
    payload: new URLSearchParams(o.form ?? {}).toString(),
  });

describe("useCsrf", () => {
  it("accepts the form token and hides it from the handler", async () => {
    const app = await boot();
    const { token, jar } = await visit(app);
    const res = await post(app, "/c/save", {
      jar,
      form: { _token: token, title: "x" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ saved: { title: "x" } });
  });

  it("accepts the X-CSRF-Token header on a JSON request", async () => {
    const app = await boot();
    const { token, jar } = await visit(app);
    const send = (headers: Record<string, string>) =>
      app.inject({
        method: "DELETE",
        url: "/c/item",
        headers: { cookie: header(jar), ...headers },
      });
    expect((await send({ "x-csrf-token": token })).statusCode).toBe(200);
    expect((await send({})).statusCode).toBe(403);
  });

  it("refuses a forged post: a session cookie and no token", async () => {
    const app = await boot();
    const { jar } = await visit(app);
    const res = await post(app, "/c/save", { jar, form: { title: "x" } });
    expect(res.statusCode).toBe(403);
    expect(res.json().message).toMatch(/CSRF token/);
  });

  it.each([
    ["empty", ""],
    ["garbage", "nope"],
    ["the right length", Buffer.alloc(64).toString("base64url")],
    ["too long", "a".repeat(5000)],
  ])("refuses a wrong token (%s)", async (_name, token) => {
    const app = await boot();
    const { jar } = await visit(app);
    const res = await post(app, "/c/save", { jar, form: { _token: token } });
    expect(res.statusCode).toBe(403);
  });

  it("refuses a token from another visitor's session", async () => {
    const app = await boot();
    const attacker = await visit(app);
    const victim = await visit(app);
    const res = await post(app, "/c/save", {
      jar: victim.jar,
      form: { _token: attacker.token },
    });
    expect(res.statusCode).toBe(403);
  });

  it("refuses login CSRF: a token without its session", async () => {
    const app = await boot();
    const { token } = await visit(app);
    const res = await post(app, "/c/login", { form: { _token: token } });
    expect(res.statusCode).toBe(403);
  });

  it("refuses a repeated _token field", async () => {
    const app = await boot();
    const { token, jar } = await visit(app);
    const res = await app.inject({
      method: "POST",
      url: "/c/save",
      headers: { "content-type": FORM, cookie: header(jar) },
      payload: `_token=x&_token=${token}`,
    });
    expect(res.statusCode).toBe(403);
  });

  it("changes the token at login", async () => {
    const app = await boot();
    const { token, jar } = await visit(app);
    const login = await post(app, "/c/login", { jar, form: { _token: token } });
    expect(login.statusCode).toBe(200);
    const after = { ...jar, ...cookies(login) };
    const old = await post(app, "/c/save", {
      jar: after,
      form: { _token: token },
    });
    expect(old.statusCode).toBe(403);

    const page = await app.inject({
      url: "/c/form",
      headers: { cookie: header(after) },
    });
    const fresh = await post(app, "/c/save", {
      jar: after,
      form: { _token: tokenIn(page.body) },
    });
    expect(fresh.statusCode).toBe(200);
  });

  it("masks the token, so each render differs and all of them work", async () => {
    const app = await boot();
    const { token, jar } = await visit(app);
    const again = await app.inject({
      url: "/c/form",
      headers: { cookie: header(jar) },
    });
    const second = tokenIn(again.body);
    expect(second).not.toBe(token);
    for (const _token of [token, second]) {
      const res = await post(app, "/c/save", { jar, form: { _token } });
      expect(res.statusCode).toBe(200);
    }
  });

  it("accepts tokens signed with an older session secret", async () => {
    const old = "o".repeat(32);
    const { MemorySessionStore } = await import("../http/session");
    const store = new MemorySessionStore();
    const before = await boot({}, undefined, { secret: old, store });
    const { token, jar } = await visit(before);
    const app = await boot({}, undefined, { secret: [SECRET, old], store });
    const res = await post(app, "/c/save", { jar, form: { _token: token } });
    expect(res.statusCode).toBe(200);
    store.close();
  });

  it("checks requests rerouted by _method", async () => {
    const app = await boot({}, (a) => void a.useMethodOverride());
    const { token, jar } = await visit(app);
    const form = { _method: "DELETE" };
    expect((await post(app, "/c/item", { jar, form })).statusCode).toBe(403);
    const ok = await post(app, "/c/item", {
      jar,
      form: { ...form, _token: token },
    });
    expect(ok.json()).toEqual({ removed: true });
  });

  it("reads the token from a multipart form", async () => {
    const app = await boot({}, (a) => void a.useMultipart());
    const { token, jar } = await visit(app);
    const send = (fields: Record<string, string>) =>
      app.inject({
        method: "POST",
        url: "/c/keys",
        headers: {
          "content-type": "multipart/form-data; boundary=b",
          cookie: header(jar),
        },
        payload:
          Object.entries(fields)
            .map(
              ([k, v]) =>
                `--b\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
            )
            .join("") + "--b--\r\n",
      });
    expect((await send({ title: "x" })).statusCode).toBe(403);
    const ok = await send({ _token: token, title: "x" });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual(["title"]);
  });

  it("reads the token through the app's own form parser", async () => {
    const app = await boot({}, (a) => {
      const parser = async (instance: any) =>
        instance.addContentTypeParser(
          FORM,
          { parseAs: "string" },
          (_r: unknown, body: string, done: any) =>
            done(null, Object.fromEntries(new URLSearchParams(body))),
        );
      (parser as any)[Symbol.for("skip-override")] = true;
      a.useFastifyPlugin(parser);
    });
    const { token, jar } = await visit(app);
    const res = await post(app, "/c/save", {
      jar,
      form: { _token: token, a: "1" },
    });
    expect(res.json()).toEqual({ saved: { a: "1" } });
  });

  it("checks inline routes, and answers unknown ones with 404", async () => {
    const app = await boot({}, (a) => {
      a.mapPost("/inline", () => ({ ok: true }));
    });
    expect((await post(app, "/inline")).statusCode).toBe(403);
    expect((await post(app, "/missing")).statusCode).toBe(404);
  });

  describe("requests it doesn't check", () => {
    it("bearer-token clients without a session", async () => {
      const app = await boot();
      const send = (authorization: string, jar?: Record<string, string>) =>
        post(app, "/c/save", { jar, headers: { authorization } });
      expect((await send("Bearer abc")).statusCode).toBe(200);
      // Browsers attach Basic credentials by themselves.
      expect((await send("Basic YTpi")).statusCode).toBe(403);
      expect((await send("Bearer")).statusCode).toBe(403);
      const { jar } = await visit(app);
      expect((await send("Bearer abc", jar)).statusCode).toBe(403);
    });

    it("@SkipCsrf() routes and controllers, still dropping _token", async () => {
      const app = await boot();
      const res = await post(app, "/c/callback", {
        form: { _token: "x", state: "s" },
      });
      expect(res.json()).toEqual({ body: { state: "s" } });
      expect((await post(app, "/skipped/a")).statusCode).toBe(200);
    });

    it.each<[string, (string | RegExp)[]]>([
      ["a route path", ["/c/hooks/:name"]],
      ["a prefix", ["/c/hooks/*"]],
      ["a global RegExp, on every request", [/^\/c\/hooks\//g]],
    ])("except: %s", async (_name, except) => {
      const app = await boot({ except });
      for (let i = 0; i < 3; i++) {
        expect((await post(app, "/c/hooks/x")).statusCode).toBe(200);
      }
      expect((await post(app, "/c/save")).statusCode).toBe(403);
      // The URL is the client's; only the matched route counts.
      expect((await post(app, "/c/save?x=/c/hooks/x")).statusCode).toBe(403);
    });
  });

  describe("in views", () => {
    it("starts a session only for a page that prints a token", async () => {
      const app = await boot();
      expect(cookies(await app.inject("/c/plain"))).toEqual({});
      expect(cookies(await app.inject("/c/json"))).toEqual({});
      expect(cookies(await app.inject("/c/form"))).toHaveProperty(
        "megh_session",
      );
    });

    it("has csrfToken() in included views and handlers", async () => {
      const app = await boot();
      const page = await app.inject("/c/included");
      const fromView = /content="([^"]+)"/.exec(page.body)![1];
      const jar = cookies(page);
      const json = await app.inject({
        url: "/c/token",
        headers: { cookie: header(jar) },
      });
      for (const token of [fromView, json.json().token]) {
        const res = await post(app, "/c/save", {
          jar,
          headers: { "x-csrf-token": token },
        });
        expect(res.statusCode).toBe(200);
      }
    });

    it("prints a csrfToken passed to the view, and nothing without useCsrf()", async () => {
      const app = await boot(null);
      expect(tokenIn((await app.inject("/c/own")).body)).toBe("mine");
      const res = await app.inject("/c/form");
      expect(tokenIn(res.body)).toBe("");
      expect(cookies(res)).toEqual({});
      expect((await post(app, "/c/save")).statusCode).toBe(200);
    });
  });

  describe("XSRF-TOKEN cookie", () => {
    const inertia = (a: MeghApplication) => void a.useInertia();

    it("is set on pages with useInertia(), readable, and accepted", async () => {
      const app = await boot({}, inertia);
      const page = await app.inject("/c/page");
      const raw = ([] as string[])
        .concat(page.headers["set-cookie"] as string[])
        .find((c) => c.startsWith("XSRF-TOKEN="))!;
      expect(raw).toMatch(/SameSite=Lax/);
      expect(raw).not.toMatch(/HttpOnly|Max-Age/);
      const jar = cookies(page);
      const res = await post(app, "/c/save", {
        jar,
        headers: { "x-xsrf-token": jar["XSRF-TOKEN"] },
      });
      expect(res.statusCode).toBe(200);
    });

    it("isn't enough by itself: the header has to repeat it", async () => {
      const app = await boot({}, inertia);
      const jar = cookies(await app.inject("/c/page"));
      expect((await post(app, "/c/save", { jar })).statusCode).toBe(403);
    });

    it("is replaced at login, and left alone while it's valid", async () => {
      const app = await boot({}, inertia);
      const jar = cookies(await app.inject("/c/page"));
      const same = await app.inject({
        url: "/c/page",
        headers: { cookie: header(jar) },
      });
      expect(cookies(same)).not.toHaveProperty("XSRF-TOKEN");

      const login = await post(app, "/c/login", {
        jar,
        headers: { "x-xsrf-token": jar["XSRF-TOKEN"] },
      });
      const after = { ...jar, ...cookies(login) };
      expect(after["XSRF-TOKEN"]).not.toBe(jar["XSRF-TOKEN"]);
      const res = await post(app, "/c/save", {
        jar: after,
        headers: { "x-xsrf-token": after["XSRF-TOKEN"] },
      });
      expect(res.statusCode).toBe(200);
    });

    it("isn't set after logout, on API answers, or when turned off", async () => {
      const app = await boot({}, inertia);
      const jar = cookies(await app.inject("/c/page"));
      const out = await post(app, "/c/logout", {
        jar,
        headers: { "x-xsrf-token": jar["XSRF-TOKEN"] },
      });
      expect(cookies(out)).not.toHaveProperty("XSRF-TOKEN");
      expect(cookies(await app.inject("/c/json"))).toEqual({});
      const off = await boot({ cookie: false }, inertia);
      expect(cookies(await off.inject("/c/page"))).toEqual({});
    });

    it("can be turned on without Inertia", async () => {
      const app = await boot({ cookie: true });
      expect(cookies(await app.inject("/c/form"))).toHaveProperty("XSRF-TOKEN");
    });
  });

  it("throws a CsrfException a filter can catch", async () => {
    const seen: unknown[] = [];
    const app = await boot({}, (a) => {
      a.useErrorHandler((error, ctx) => {
        seen.push(error);
        return ctx.reply.redirect("/c/form", 303);
      });
    });
    const res = await post(app, "/c/save");
    expect(res.statusCode).toBe(303);
    expect(seen[0]).toBeInstanceOf(CsrfException);
  });

  it("fails early when it's set up wrong", async () => {
    const app = MeghApplication.getInternalApp();
    app.useCsrf();
    apps.push(app);
    expect(() => app.useCsrf()).toThrow(/already on/);
    await expect(app.startForTest()).rejects.toThrow(/call app\.useSession/);
    const other = MeghApplication.getInternalApp();
    expect(() => other.useCsrf({ except: ["hooks"] })).toThrow(/starting with/);
    expect(() => other.useCsrf({ except: ["/a*"] })).toThrow(/only allowed/);
    expect(() => csrfToken()).toThrow(/useCsrf/);
  });
});

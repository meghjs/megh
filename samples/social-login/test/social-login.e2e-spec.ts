import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { MeghApplication } from "@meghjs/core";
import type { OAuthProfile } from "@meghjs/oauth";
import { UsersService } from "../src/services/users.service";
import { FakeGitHub } from "./fake-github";

const github = new FakeGitHub();
let app: MeghApplication;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await github.start();
  // The app reads this when it's imported, so start the fake first.
  process.env.GITHUB_ENTERPRISE_URL = github.url;
  app = (await import("../src/app")).default;
  await app.run(0, { host: "127.0.0.1" });
});

afterAll(async () => {
  await app?.close();
  await github.stop();
});

/** A browser: keeps cookies between requests. */
function browser() {
  const jar = new Map<string, string>();
  const remember = (headers: Record<string, unknown>) => {
    const set = headers["set-cookie"];
    for (const line of Array.isArray(set) ? set : set ? [set] : []) {
      const [pair, ...attrs] = String(line).split(";");
      const [name, value] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
      const expired = attrs.some((a) => /max-age=0\b/i.test(a.trim())) || value === "";
      if (expired) jar.delete(name.trim());
      else jar.set(name.trim(), value);
    }
  };
  const request = async (method: "GET" | "POST", url: string) => {
    const res = await app.inject({
      method,
      url,
      headers: { accept: "text/html", cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") },
    });
    remember(res.headers);
    return res;
  };
  return { request, jar };
}

describe("Sign in with GitHub", () => {
  it("sends a visitor to /login, through GitHub, and back to the page they wanted", async () => {
    const b = browser();
    const home = await b.request("GET", "/");
    expect(home.statusCode).toBe(302);
    expect(home.headers.location).toBe("/login");
    expect((await b.request("GET", "/login")).body).toContain("Continue with GitHub");

    const start = await b.request("GET", "/auth/github");
    expect(start.statusCode).toBe(302);
    const authorize = new URL(start.headers.location as string);
    expect(authorize.origin + authorize.pathname).toBe(`${github.url}/login/oauth/authorize`);
    expect(authorize.searchParams.get("redirect_uri")).toBe("http://localhost:4000/auth/github/callback");
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");

    const back = await b.request("GET", github.approve(authorize.toString()));
    expect(back.statusCode).toBe(302);
    expect(back.headers.location).toBe("/");

    const page = await b.request("GET", "/");
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("Signed in as The Octocat.");
    expect(page.body).toContain("octocat@example.com");
    expect(page.body).toContain("github:583231");
  });

  it("signs in as the same user the next time, and signs out", async () => {
    const sign = async () => {
      const b = browser();
      const start = await b.request("GET", "/auth/github");
      await b.request("GET", github.approve(start.headers.location as string));
      return b;
    };
    const first = await sign();
    const second = await sign();
    const id = (body: string) => body.match(/User ID<\/dt><dd class="mono">(\d+)/)?.[1];
    expect(id((await second.request("GET", "/")).body)).toBe(id((await first.request("GET", "/")).body));

    const out = await second.request("POST", "/logout");
    expect(out.headers.location).toBe("/login");
    expect((await second.request("GET", "/")).statusCode).toBe(302);
  });

  it("gives a new session ID on every sign-in (no session fixation)", async () => {
    const b = browser();
    const signIn = async () => {
      const start = await b.request("GET", "/auth/github");
      await b.request("GET", github.approve(start.headers.location as string));
      return b.jar.get("megh_session");
    };
    // A session that already holds data (here: a signed-in user) must not
    // keep its ID through a sign-in, or whoever planted it shares the result.
    const first = await signIn();
    expect(first).toBeTruthy();
    const second = await signIn();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it("shows why on the login page when the visitor cancels at GitHub", async () => {
    const b = browser();
    const start = await b.request("GET", "/auth/github");
    const back = await b.request("GET", github.deny(start.headers.location as string));
    expect(back.headers.location).toBe("/login");
    const login = await b.request("GET", "/login");
    expect(login.body).toContain("alert-danger");
    expect((await b.request("GET", "/")).statusCode).toBe(302);
  });

  it("refuses a callback started in another browser", async () => {
    const victim = browser();
    const attacker = browser();
    // The attacker starts a sign-in and gets GitHub's answer, then tries to
    // make the victim's browser finish it (login CSRF).
    const start = await attacker.request("GET", "/auth/github");
    const back = await victim.request("GET", github.approve(start.headers.location as string));
    expect(back.headers.location).toBe("/login");
    expect((await victim.request("GET", "/")).statusCode).toBe(302);
  });

  it("doesn't use an email GitHub hasn't verified", async () => {
    github.user = { id: 1001, login: "newbie", name: "", avatar_url: "" };
    github.emails = [{ email: "someone@example.com", primary: true, verified: false }];
    const b = browser();
    const start = await b.request("GET", "/auth/github");
    await b.request("GET", github.approve(start.headers.location as string));
    const page = (await b.request("GET", "/")).body;
    expect(page).toContain("None verified");
    expect(page).not.toContain("someone@example.com");
  });
});

describe("UsersService: linking accounts", () => {
  const profile = (over: Partial<OAuthProfile>): OAuthProfile => ({
    provider: "github",
    id: "1",
    email: null,
    emailVerified: false,
    name: "Someone",
    username: null,
    avatar: null,
    raw: {},
    ...over,
  });

  it("links a second provider account by a verified email", () => {
    const users = new UsersService();
    const a = users.findOrCreate(profile({ id: "1", email: "me@example.com", emailVerified: true }));
    const b = users.findOrCreate(profile({ provider: "google", id: "g1", email: "me@example.com", emailVerified: true }));
    expect(b.id).toBe(a.id);
    expect(a.accounts).toEqual(["github:1", "google:g1"]);
  });

  it("never links by an unverified email", () => {
    const users = new UsersService();
    const owner = users.findOrCreate(profile({ id: "1", email: "me@example.com", emailVerified: true }));
    // Someone added the owner's address to their account elsewhere, unverified.
    const other = users.findOrCreate(profile({ provider: "facebook", id: "f9", email: "me@example.com", emailVerified: false }));
    expect(other.id).not.toBe(owner.id);
    expect(other.email).toBeNull();
    expect(owner.accounts).toEqual(["github:1"]);
  });
});

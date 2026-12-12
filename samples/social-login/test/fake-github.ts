import { createServer, type IncomingMessage, type Server } from "http";
import type { AddressInfo } from "net";

/**
 * Just enough of GitHub (Enterprise Server URLs) for the sign-in: the token
 * endpoint and the user API. `approve()` plays the part of the person
 * clicking "Authorize" on github.com.
 */
export class FakeGitHub {
  url = "";
  user = { id: 583231, login: "octocat", name: "The Octocat", avatar_url: "https://avatars.example/octocat" };
  emails = [{ email: "octocat@example.com", primary: true, verified: true }];
  private server?: Server;
  private codes = new Set<string>();

  async start(): Promise<void> {
    this.server = createServer(async (req, res) => {
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const path = new URL(req.url ?? "/", "http://x").pathname;
      if (req.method === "POST" && path === "/login/oauth/access_token") {
        const form = new URLSearchParams(await body(req));
        const code = form.get("code") ?? "";
        if (!this.codes.delete(code)) return send(200, { error: "bad_verification_code" });
        return send(200, { access_token: "gho_test", token_type: "bearer", scope: "read:user,user:email" });
      }
      if (req.headers.authorization !== "Bearer gho_test") return send(401, { message: "Bad credentials" });
      if (path === "/api/v3/user") return send(200, this.user);
      if (path === "/api/v3/user/emails") return send(200, this.emails);
      send(404, { message: "Not Found" });
    });
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server?.close(resolve));
  }

  /** The URL GitHub would send the browser back to after "Authorize". */
  approve(authorizeUrl: string): string {
    const url = new URL(authorizeUrl);
    const code = `code-${Math.random().toString(36).slice(2)}`;
    this.codes.add(code);
    const back = new URL(url.searchParams.get("redirect_uri")!);
    back.searchParams.set("code", code);
    back.searchParams.set("state", url.searchParams.get("state")!);
    return back.pathname + back.search;
  }

  /** The URL GitHub sends the browser back to after "Cancel". */
  deny(authorizeUrl: string): string {
    const url = new URL(authorizeUrl);
    const back = new URL(url.searchParams.get("redirect_uri")!);
    back.searchParams.set("error", "access_denied");
    back.searchParams.set("state", url.searchParams.get("state")!);
    return back.pathname + back.search;
  }
}

function body(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
  });
}

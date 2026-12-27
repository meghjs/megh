import { describe, expect, it } from "vitest";
import { Results } from "../http/results";
import { ViewEngine } from "../view/engine";
import { HtmlString } from "../view/runtime";
import { safeUrl, sameSitePath } from "./urls";

const OFF_SITE = [
  "https://evil.example",
  "http:evil.example",
  "HTTPS://evil.example",
  "//evil.example",
  "///evil.example",
  "/\\evil.example",
  "\\\\evil.example",
  "/\t/evil.example",
  "\t//evil.example",
  " //evil.example",
  "\u00a0//evil.example",
  "/a\r\nset-cookie: x=1",
  "javascript:alert(1)",
  "",
  undefined,
  null,
  42,
];

describe("sameSitePath", () => {
  it("keeps paths on this site", () => {
    for (const path of ["/", "/a/b?c=1#d", "/go?to=https://x.example"])
      expect(sameSitePath(path)).toBe(path);
  });

  it.each([...OFF_SITE, "relative", "?page=2", "/" + "a".repeat(2048)])(
    "drops %j",
    (value) => expect(sameSitePath(value)).toBeUndefined(),
  );
});

describe("Results.Redirect", () => {
  it.each(OFF_SITE)("throws for %j", (value) => {
    expect(() => Results.Redirect(value as string)).toThrow(
      "Results.Redirect only redirects within this site",
    );
  });

  it("allows paths and relative URLs", () => {
    for (const url of ["/a", "edit", "../b", "?page=2", "#top", "/a?t=12:30"])
      expect(Results.Redirect(url).headers.location).toBe(url);
  });

  it("allows another site with allowExternal", () => {
    const result = Results.Redirect("https://docs.example.com", {
      allowExternal: true,
    });
    expect(result.statusCode).toBe(302);
    expect(result.headers.location).toBe("https://docs.example.com");
  });

  it("takes the status code as a number or an option", () => {
    expect(Results.Redirect("/a", 303).statusCode).toBe(303);
    expect(Results.Redirect("/a", { statusCode: 301 }).statusCode).toBe(301);
    expect(() => Results.Redirect("/a", { statusCode: 200 })).toThrow("3xx");
    expect(() => Results.Redirect("https://evil.example", 303)).toThrow();
  });

  it("leaves the query out of the error, which is logged", () => {
    let message = "";
    try {
      Results.Redirect("https://evil.example/cb?token=s3cret#also-s3cret");
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("https://evil.example/cb");
    expect(message).not.toContain("s3cret");
  });
});

describe("@url", () => {
  const views = new ViewEngine({ root: __dirname });
  const href = (u: unknown) =>
    views.renderString("<a href=\"@url(u)\">x</a>", { u });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " \u0001javascript:alert(1)",
    "java\nscript:alert(1)",
    "java\tscript\r:alert(1)",
    "vbscript:msgbox(1)",
    "data:text/html,<script>alert(1)</script>",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "blob:https://x.example/1",
    "file:///etc/passwd",
  ])("replaces %j with #", (u) => {
    expect(href(u)).toBe("<a href=\"#\">x</a>");
  });

  it("keeps web, mail, phone and relative URLs, and bitmap images", () => {
    for (const u of [
      "https://example.com/a",
      "http://example.com",
      "//cdn.example.com/a.png",
      "/a?t=12:30",
      "edit",
      "#top",
      "mailto:a@example.com",
      "tel:+8801",
      "data:image/png;base64,AAAA",
    ])
      expect(safeUrl(u)).toBe(u);
  });

  it("escapes, prints nothing for null, and doesn't trust HtmlString", () => {
    expect(href("/a?b=1&c=\"x\"")).toBe(
      "<a href=\"/a?b=1&amp;c=&quot;x&quot;\">x</a>",
    );
    expect(href(null)).toBe("<a href=\"\">x</a>");
    expect(href(new HtmlString("javascript&colon;alert(1)"))).toBe(
      "<a href=\"javascript&amp;colon;alert(1)\">x</a>",
    );
  });
});

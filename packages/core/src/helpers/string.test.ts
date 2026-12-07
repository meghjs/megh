import { describe, expect, it } from "vitest";
import { FluentString, StringHelper } from "./string";

describe("StringHelper case conversion", () => {
  it.each([
    [
      "UserProfile",
      "userProfile",
      "UserProfile",
      "user_profile",
      "user-profile",
      "User Profile",
    ],
    [
      "user_profile_id",
      "userProfileId",
      "UserProfileId",
      "user_profile_id",
      "user-profile-id",
      "User Profile Id",
    ],
    [
      "user-profile",
      "userProfile",
      "UserProfile",
      "user_profile",
      "user-profile",
      "User Profile",
    ],
    [
      "parseHTTPResponse",
      "parseHttpResponse",
      "ParseHttpResponse",
      "parse_http_response",
      "parse-http-response",
      "Parse Http Response",
    ],
    [
      "  hello   world ",
      "helloWorld",
      "HelloWorld",
      "hello_world",
      "hello-world",
      "Hello World",
    ],
    [
      "version2Beta",
      "version2Beta",
      "Version2Beta",
      "version_2_beta",
      "version-2-beta",
      "Version 2 Beta",
    ],
  ])("%s", (input, camel, pascal, snake, kebab, headline) => {
    expect(StringHelper.camelCase(input)).toBe(camel);
    expect(StringHelper.pascalCase(input)).toBe(pascal);
    expect(StringHelper.snakeCase(input)).toBe(snake);
    expect(StringHelper.kebabCase(input)).toBe(kebab);
    expect(StringHelper.headline(input)).toBe(headline);
  });

  it("handles non-ASCII letters", () => {
    expect(StringHelper.snakeCase("ÉcoleÉtudiant")).toBe("école_étudiant");
  });

  it("title-cases words and keeps the rest", () => {
    expect(StringHelper.titleCase("hello wORLD, it's me")).toBe(
      "Hello WORLD, It's Me",
    );
  });

  it("slugs with accents removed", () => {
    expect(StringHelper.slug("  Héllo, Wörld! 2026 ")).toBe("hello-world-2026");
    expect(StringHelper.slug("A B", "_")).toBe("a_b");
  });
});

describe("StringHelper shape and pieces", () => {
  it("limits by characters and words", () => {
    expect(StringHelper.limit("Hello world", 5)).toBe("Hello…");
    expect(StringHelper.limit("Hi", 5)).toBe("Hi");
    expect(StringHelper.limit("Hello world", 6, "...")).toBe("Hello...");
    expect(StringHelper.words("one two three four", 2)).toBe("one two…");
  });

  it("masks", () => {
    expect(StringHelper.mask("4111222233334444", "*", 0, 12)).toBe(
      "************4444",
    );
    expect(StringHelper.mask("secret", "#", -2)).toBe("secr##");
  });

  it("squishes whitespace", () => {
    expect(StringHelper.squish("  a \n\t b  c ")).toBe("a b c");
  });

  it("cuts before, after and between", () => {
    expect(StringHelper.before("user@example.com", "@")).toBe("user");
    expect(StringHelper.after("user@example.com", "@")).toBe("example.com");
    expect(StringHelper.between("[a] and [b]", "[", "]")).toBe("a");
    expect(StringHelper.between("no brackets", "[", "]")).toBe("");
  });

  it("strips tags and escapes HTML", () => {
    expect(StringHelper.stripTags("<p>Hi <b>there</b></p>")).toBe("Hi there");
    const q = String.fromCharCode(34);
    expect(StringHelper.escapeHtml(`<a href=${q}x${q}>'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });
});

describe("StringHelper checks", () => {
  it("checks content", () => {
    expect(StringHelper.contains("Hello", "ell")).toBe(true);
    expect(
      StringHelper.contains("Hello", ["x", "LL"], { ignoreCase: true }),
    ).toBe(true);
    expect(StringHelper.isEmpty("  ")).toBe(true);
    expect(StringHelper.isEmpty(null)).toBe(true);
    expect(StringHelper.isEmpty("a")).toBe(false);
  });

  it("checks formats", () => {
    expect(StringHelper.isEmail("a@example.com")).toBe(true);
    expect(StringHelper.isEmail("nope")).toBe(false);
    expect(StringHelper.isUrl("https://megh.dev/x")).toBe(true);
    expect(StringHelper.isUrl("ftp://megh.dev")).toBe(false);
    expect(StringHelper.isUrl("ftp://megh.dev", ["ftp"])).toBe(true);
    expect(StringHelper.isUuid(StringHelper.uuid())).toBe(true);
    expect(StringHelper.isUuid("123")).toBe(false);
  });
});

describe("StringHelper makers", () => {
  it("makes random alphanumeric strings", () => {
    const value = StringHelper.random(40);
    expect(value).toMatch(/^[A-Za-z0-9]{40}$/);
    expect(StringHelper.random()).toHaveLength(16);
  });

  it.each([
    ["post", "posts"],
    ["category", "categories"],
    ["box", "boxes"],
    ["person", "people"],
    ["Person", "People"],
    ["knife", "knives"],
    ["day", "days"],
    ["sheep", "sheep"],
  ])("plural(%s) = %s and back", (one, many) => {
    expect(StringHelper.plural(one)).toBe(many);
    expect(StringHelper.singular(many)).toBe(one);
  });

  it("keeps the singular for a count of 1", () => {
    expect(StringHelper.plural("item", 1)).toBe("item");
    expect(StringHelper.plural("item", 0)).toBe("items");
  });
});

describe("StringHelper chain", () => {
  it("chains and ends with asString", () => {
    const chain = StringHelper("  Hello World  ")
      .trim()
      .snakeCase()
      .append("_v2");
    expect(chain).toBeInstanceOf(FluentString);
    expect(chain.asString()).toBe("hello_world_v2");
  });

  it("never changes the chain it came from", () => {
    const base = StringHelper("abc");
    base.upperCase();
    expect(base.asString()).toBe("abc");
  });

  it("works in templates and JSON", () => {
    const s = StringHelper("Blog Post").slug();
    expect(`${s}`).toBe("blog-post");
    expect(JSON.parse(JSON.stringify({ s }))).toEqual({ s: "blog-post" });
  });

  it("supports when, pipe, replace and trim with characters", () => {
    const out = StringHelper("/users/")
      .trim("/")
      .when(true, (c) => c.prepend("api/"))
      .when(false, (c) => c.upperCase())
      .pipe((v) => v + "!")
      .replace("users", "teams")
      .asString();
    expect(out).toBe("api/teams!");
  });

  it("answers checks from the chain", () => {
    expect(StringHelper("a@b.co").isEmail()).toBe(true);
    expect(StringHelper("héllo").length).toBe(5);
  });

  it("treats null and undefined as empty", () => {
    expect(StringHelper(null).asString()).toBe("");
    expect(StringHelper(undefined).isEmpty()).toBe(true);
  });
});

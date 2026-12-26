import "reflect-metadata";
import { afterEach, describe, expect, it } from "vitest";
import { MeghApplication } from "../core/application";
import { LoggerService } from "../observability/logger";
import { validateDto } from "./compiler";
import { Length, Matches, MaxLength } from "./decorators";
import { isSlowPattern, warnAboutSlowPatterns } from "./slow-pattern";

describe("isSlowPattern", () => {
  it.each([
    /^(a+)+$/,
    /^(a*)*$/,
    /^(a|a)*$/,
    /^(a|aa)+$/,
    /^(A|a)+$/i,
    /^(a?b?c?)*$/,
    /^(.*,)+$/,
    /^(\w+){20}$/,
    /^(?=(a+)+$)/,
    /^([a-zA-Z0-9]+\s?)*$/,
    // An email pattern that is all over the web.
    /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/,
  ])("finds %s", (pattern) => expect(isSlowPattern(pattern)).toBe(true));

  it.each([
    /^[a-z]+(-[a-z]+)*$/,
    /^(\w+\.)+\w+$/,
    /^(\d{3})+$/,
    /^(\w{20})+$/,
    /^(\w+\b)+$/,
    /^((?!foo).)*$/,
    /^(['"])(?:(?!\1).)*\1$/,
    /^(\p{L}+[ '-])*\p{L}+$/u,
    /^[[a-z]--[aeiou]]+$/v,
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i,
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{8,}$/,
    /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/,
    // It can stop anywhere, so it never has to go back.
    /^(a+)+/,
  ])("leaves %s alone", (pattern) =>
    expect(isSlowPattern(pattern)).toBe(false),
  );

  it("gives up on huge patterns instead of slowing startup down", () => {
    const start = performance.now();
    expect(isSlowPattern(new RegExp(`^(${"(a?b?)*".repeat(300)})+$`))).toBe(
      false,
    );
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("the startup warning", () => {
  afterEach(() => {
    (LoggerService as any).root = undefined;
  });

  it("names the pattern and property, once", async () => {
    warnAboutSlowPatterns(); // Forget patterns other tests declared.
    const lines: any[] = [];
    LoggerService.configure({
      pretty: false,
      destination: { write: (line: string) => void lines.push(line) },
    });
    class SlowDto {
      @Matches(/^(a+)+$/) name!: string;
      @Matches("^(b*)*$", "i") code!: string;
      @Matches(/^[a-z]+(-[a-z]+)*$/) slug!: string;
    }
    void SlowDto;
    for (let i = 0; i < 2; i++) {
      const app = MeghApplication.getInternalApp({ autoloadPlugins: false });
      await app.startForTest();
      await app.close();
    }
    const warnings = lines
      .map((line) => JSON.parse(line))
      .filter((line) => line.module === "validation");
    expect(
      warnings.map((w) => [w.level, w.msg.split(" can block")[0]]),
    ).toEqual([
      [40, "@Matches(/^(a+)+$/) on SlowDto.name"],
      [40, "@Matches(/^(b*)*$/i) on SlowDto.code"],
    ]);
  });
});

describe("@Matches with a maximum length", () => {
  // Would take minutes if the pattern ran.
  const attack = "a".repeat(40) + "!";
  const constraints = (Dto: new () => object, value: unknown) =>
    validateDto(Dto, value).errors?.map((e) => Object.keys(e.constraints));

  it("doesn't run the pattern on a value that is too long", () => {
    class Before {
      @MaxLength(10) @Matches(/^(a+)+$/) x!: string;
    }
    class After {
      @Matches(/^(a+)+$/) @MaxLength(10) x!: string;
    }
    class Range {
      @Length(2, 10) @Matches(/^(a+)+$/) x!: string;
    }
    class Each {
      @MaxLength(10, { each: true })
      @Matches(/^(a+)+$/, { each: true })
      x!: string[];
    }
    expect(constraints(Before, { x: attack })).toEqual([["maxLength"]]);
    expect(constraints(After, { x: attack })).toEqual([["maxLength"]]);
    expect(constraints(Range, { x: attack })).toEqual([["isLength"]]);
    expect(constraints(Each, { x: ["aa", attack] })).toEqual([["maxLength"]]);
  });

  it("still runs it on any other value", () => {
    class Dto {
      @Length(2, 10) @Matches(/^a+$/) x!: string;
    }
    expect(constraints(Dto, { x: "aaa" })).toBeUndefined();
    expect(constraints(Dto, { x: "abc" })).toEqual([["matches"]]);
    expect(constraints(Dto, { x: "b" })![0].sort()).toEqual([
      "isLength",
      "matches",
    ]);
    expect(constraints(Dto, { x: 5 })![0]).toContain("matches");
  });
});

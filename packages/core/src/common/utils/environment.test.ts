import { afterEach, expect, it, vi } from "vitest";
import { isProduction } from "./environment";

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["production", true],
  ["", true],
  [undefined, true],
  ["development", false],
  ["test", false],
])("isProduction() with NODE_ENV=%s is %s", (env, expected) => {
  vi.stubEnv("NODE_ENV", env);
  expect(isProduction()).toBe(expected);
});

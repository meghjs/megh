import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProgram, runCli } from "../src/program";
import { RENAMED_COMMANDS } from "../src/renamed";

let err: string;
beforeEach(() => {
  err = "";
  const add = (...args: unknown[]) => void (err += args.join(" ") + "\n");
  vi.spyOn(console, "error").mockImplementation(add);
  vi.spyOn(console, "log").mockImplementation(add);
});
afterEach(() => vi.restoreAllMocks());

const run = async (...args: string[]) => {
  err = "";
  return runCli(args, { cwd: "/nowhere", writeOut: () => {}, writeErr: (s) => void (err += s) });
};

describe("names removed in 0.11", () => {
  it.each(Object.entries(RENAMED_COMMANDS))("%s fails and names %s", async (old, now) => {
    expect(await run(old, "s3cret")).toBe(1);
    expect(err).toContain(`megh ${now}`);
    // The value to hash must not reach the terminal or a CI log.
    expect(err).not.toContain("s3cret");
    expect(await run("help", old)).toBe(1);
    expect(err).toContain(`megh ${now}`);
  });

  it.each([
    [["make:controller", "user", "-rt", "domain"], "--root"],
    [["m:s", "user", "-nt"], "--notest"],
    [["new", "shop", "-m"], "--minimal"],
    [["build", "-p", "tsconfig.prod.json"], "--project"],
    [["make:agent", "helper", "-p", "openai"], "--provider"],
    [["m:agent", "helper", "-mgpt-5"], "--model"],
    [["make:agent", "helper", "-t", "a,b"], "--tags"],
  ])("%j fails and names %s", async (args, flag) => {
    expect(await run(...args)).toBe(1);
    expect(err).toContain(`Use \`${flag}\``);
  });
});

describe("naming rules", () => {
  const { program } = createProgram();

  it("a short flag is one letter with one meaning in every command", () => {
    const meaning = new Map<string, string>();
    for (const cmd of [program, ...program.commands]) {
      for (const { short, long } of cmd.options) {
        if (!short) continue;
        expect(short, cmd.name()).toMatch(/^-[a-z]$/);
        expect(long, `${short} in ${cmd.name()}`).toBe(meaning.get(short) ?? long);
        meaning.set(short, long!);
      }
    }
    expect(meaning.get("-m")).toBe("--model");
    expect(meaning.get("-t")).toBe("--table");
    expect(meaning.get("-p")).toBe("--port");
  });

  it("no command or alias uses a removed name", () => {
    const names = program.commands.flatMap((c) => [c.name(), ...c.aliases()]);
    expect(names.filter((n) => n in RENAMED_COMMANDS)).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });
});

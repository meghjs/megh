import { CliError } from "./errors";

/** Commands renamed in 0.11, with their old aliases. The old names are gone. */
export const RENAMED_COMMANDS: Record<string, string> = {
  "make:agents": "agents:init",
  "make:hash": "hash:make",
  "make:messaging": "messaging:table",
  "sync:model": "model:sync",
  "update:model": "model:sync",
  "s:m": "model:sync",
  "u:m": "model:sync",
};

/** Two-letter flags removed in 0.11, from every command. */
const REMOVED_FLAGS: Record<string, string> = { "-rt": "--root", "-nt": "--notest" };

/** Short flags removed in 0.11 because they meant something else in another command. */
const REMOVED_SHORT_FLAGS: Record<string, Record<string, string>> = {
  new: { "-m": "--minimal" },
  build: { "-p": "--project" },
  "make:agent": { "-p": "--provider", "-m": "--model", "-t": "--tags" },
  "m:agent": { "-p": "--provider", "-m": "--model", "-t": "--tags" },
};

/**
 * Throw when `args` use a name removed in 0.11, naming its replacement. The
 * message never repeats the rest of the line: it can hold a password to hash.
 */
export function rejectRenamed(args: string[]): void {
  const command = args[0] === "help" ? args[1] : args[0];
  if (command === undefined) return;
  if (Object.hasOwn(RENAMED_COMMANDS, command)) {
    throw new CliError(`\`megh ${command}\` is now \`megh ${RENAMED_COMMANDS[command]}\`.`);
  }
  const short = Object.hasOwn(REMOVED_SHORT_FLAGS, command) ? REMOVED_SHORT_FLAGS[command] : {};
  for (const arg of args.slice(1)) {
    if (arg === "--") return;
    const flag = Object.hasOwn(REMOVED_FLAGS, arg) ? arg : arg.slice(0, 2);
    const to = REMOVED_FLAGS[flag] ?? short[flag];
    if (to) throw new CliError(`\`${flag}\` was removed from \`megh ${command}\` in 0.11. Use \`${to}\`.`);
  }
}

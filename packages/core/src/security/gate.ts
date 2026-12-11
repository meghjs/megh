/**
 * Gates: named permission checks, written once and used in controllers
 * (`gate.authorize(...)`, `await gate.authorizeAsync(...)`) and views
 * (`@can(...)`).
 *
 *   app.defineGate("edit-post", (user: User, post: Post) => user.id === post.authorId);
 *   app.defineGate("manage-team", async (user: User, teamId: number) =>
 *     teamRepo.isAdmin(user.id, teamId),
 *   );
 *
 *   // controller
 *   gate.authorize("edit-post", post);            // 401 / 403 when denied
 *   await gate.authorizeAsync("manage-team", id); // supports async checks
 *
 *   // view (synchronous gates only)
 *   @can('edit-post', post) <a href="...">Edit</a> @endcan
 */
import { Injectable } from "../di";
import { SystemUseError } from "../common/exceptions/system-exception";
import {
  ForbiddenException,
  UnauthorizedException,
} from "../errors/http-exceptions";
import {
  getRequestGates,
  requestContext,
} from "../observability/request-context";

/**
 * A permission check. It gets the authenticated user and the arguments
 * passed to `@can` / `allows` / `allowsAsync`.
 *
 * Sync checks work everywhere (`allows`, `authorize`, `@can`). Async checks
 * work with `allowsAsync`, `deniesAsync`, and `authorizeAsync`.
 */
export type GateCheck<TUser = any, TArgs extends unknown[] = any[]> = (
  user: TUser,
  ...args: TArgs
) => boolean | Promise<boolean>;

/** @internal Per-application gate map. */
export type GateRegistry = Map<string, GateCheck>;

/** Fallback registry when `gate` is called outside an HTTP request. */
let fallbackRegistry: GateRegistry = new Map();

/** @internal Create a fresh, app-scoped gate registry. */
export function createGateRegistry(): GateRegistry {
  return new Map();
}

/** @internal Register a gate. `app.defineGate()` calls this with the app's registry. */
export function defineGate(
  name: string,
  check: GateCheck,
  registry: GateRegistry = fallbackRegistry,
) {
  if (typeof name !== "string" || !name) {
    throw new SystemUseError("[Megh] A gate needs a name.");
  }
  if (typeof check !== "function") {
    throw new SystemUseError(
      `[Megh] Gate "${name}" needs a check function, e.g. (user, post) => user.id === post.authorId.`,
    );
  }
  if (registry.has(name)) {
    throw new SystemUseError(`[Megh] Gate "${name}" is already defined.`);
  }
  registry.set(name, check);
  // Keep out-of-request `gate.forUser(...)` working for single-app scripts and tests.
  fallbackRegistry = registry;
}

/** @internal Detach a closed app's registry if it was the fallback. */
export function releaseGateRegistry(registry: GateRegistry) {
  if (fallbackRegistry === registry) {
    fallbackRegistry = new Map();
  }
}

/** @internal Remove every gate from the fallback registry (tests). */
export function clearGates() {
  fallbackRegistry.clear();
  fallbackRegistry = new Map();
}

function getCheck(registry: GateRegistry, name: string): GateCheck {
  const check = registry.get(name);
  if (!check) {
    throw new SystemUseError(
      `[Megh] No gate named "${name}". Define it with app.defineGate("${name}", check).`,
    );
  }
  return check;
}

function runSync(
  registry: GateRegistry,
  name: string,
  user: unknown,
  args: unknown[],
): boolean {
  const check = getCheck(registry, name);
  // Guests are denied without calling the check.
  if (user == null) return false;
  const result: unknown = check(user, ...args);
  if (result && typeof (result as Promise<unknown>).then === "function") {
    // Nobody awaits this Promise: keep a later rejection from going unhandled.
    (result as Promise<unknown>).then(undefined, () => undefined);
    throw new SystemUseError(
      `[Megh] Gate "${name}" returned a Promise. Gates used with allows()/authorize()/@can must answer synchronously; use allowsAsync()/authorizeAsync() or pre-load data before rendering views.`,
    );
  }
  return result === true;
}

async function runAsync(
  registry: GateRegistry,
  name: string,
  user: unknown,
  args: unknown[],
): Promise<boolean> {
  const check = getCheck(registry, name);
  if (user == null) return false;
  const result = await check(user, ...args);
  return result === true;
}

/**
 * Checks gates for the current request's user (what `useAuthentication()`
 * resolved). Inject it, use `app.gate`, or use the exported {@link gate}.
 */
@Injectable()
export class Gate {
  private boundRegistry?: GateRegistry;

  /** @internal Create a Gate bound to a specific app's registry (`app.gate`). */
  static forRegistry(registry: GateRegistry): Gate {
    const g = new Gate();
    g.boundRegistry = registry;
    return g;
  }

  private resolveRegistry(): GateRegistry {
    return (
      this.boundRegistry ??
      (getRequestGates() as GateRegistry | undefined) ??
      fallbackRegistry
    );
  }

  /** Does the current user pass `name` synchronously? Guests never do. */
  allows(name: string, ...args: unknown[]): boolean {
    return runSync(this.resolveRegistry(), name, requestContext.user, args);
  }

  denies(name: string, ...args: unknown[]): boolean {
    return !this.allows(name, ...args);
  }

  /**
   * Throw unless the current user passes `name` synchronously: 401 for a
   * guest, 403 for a user who is denied.
   */
  authorize(name: string, ...args: unknown[]): void {
    const user = requestContext.user;
    if (!runSync(this.resolveRegistry(), name, user, args)) {
      if (user == null) throw new UnauthorizedException("Unauthorized");
      throw new ForbiddenException("Forbidden");
    }
  }

  /** Does the current user pass `name` (supports both sync and async gates)? */
  async allowsAsync(name: string, ...args: unknown[]): Promise<boolean> {
    return runAsync(this.resolveRegistry(), name, requestContext.user, args);
  }

  async deniesAsync(name: string, ...args: unknown[]): Promise<boolean> {
    return !(await this.allowsAsync(name, ...args));
  }

  /**
   * Throw unless the current user passes `name` (supports sync and async
   * gates): 401 for a guest, 403 for a user who is denied.
   */
  async authorizeAsync(name: string, ...args: unknown[]): Promise<void> {
    const user = requestContext.user;
    if (!(await runAsync(this.resolveRegistry(), name, user, args))) {
      if (user == null) throw new UnauthorizedException("Unauthorized");
      throw new ForbiddenException("Forbidden");
    }
  }

  /** Check gates for another user, e.g. in a job or an admin screen. */
  forUser(user: unknown) {
    const registry = this.resolveRegistry();
    return {
      allows: (name: string, ...args: unknown[]) =>
        runSync(registry, name, user, args),
      denies: (name: string, ...args: unknown[]) =>
        !runSync(registry, name, user, args),
      authorize: (name: string, ...args: unknown[]) => {
        if (!runSync(registry, name, user, args)) {
          if (user == null) throw new UnauthorizedException("Unauthorized");
          throw new ForbiddenException("Forbidden");
        }
      },
      allowsAsync: (name: string, ...args: unknown[]) =>
        runAsync(registry, name, user, args),
      deniesAsync: async (name: string, ...args: unknown[]) =>
        !(await runAsync(registry, name, user, args)),
      authorizeAsync: async (name: string, ...args: unknown[]) => {
        if (!(await runAsync(registry, name, user, args))) {
          if (user == null) throw new UnauthorizedException("Unauthorized");
          throw new ForbiddenException("Forbidden");
        }
      },
    };
  }

  /** Is a gate with this name defined? */
  has(name: string): boolean {
    return this.resolveRegistry().has(name);
  }
}

/** The {@link Gate}, for code outside DI. */
export const gate = new Gate();

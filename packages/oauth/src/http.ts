import { SystemUseError } from "./core";
import { OAuthException, type OAuthErrorReason } from "./errors";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Whether `url` is on localhost (tests, a local identity server). */
export function isLocalUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * Throw unless `url` is absolute and https. Plain http is allowed for
 * localhost only, and only when `allowLocalHttp` is set.
 */
export function assertSecureUrl(
  url: string,
  what: string,
  allowLocalHttp = false,
): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SystemUseError(
      `[Megh OAuth] ${what} must be an absolute URL; got ${JSON.stringify(url)}.`,
    );
  }
  if (parsed.protocol === "https:") return parsed;
  if (
    parsed.protocol === "http:" &&
    allowLocalHttp &&
    LOCAL_HOSTS.has(parsed.hostname)
  ) {
    return parsed;
  }
  throw new SystemUseError(
    `[Megh OAuth] ${what} must use https${allowLocalHttp ? " (http only for localhost)" : ""}; got ${parsed.origin}.`,
  );
}

export interface HttpSettings {
  provider: string;
  displayName: string;
  timeoutMs: number;
  headers?: Readonly<Record<string, string>>;
}

/**
 * A request to a provider. Returns the parsed JSON and the status; network
 * failures, timeouts and non-JSON answers become an `OAuthException`.
 */
export async function requestJson(
  url: string,
  init: RequestInit,
  settings: HttpSettings,
  failure: OAuthErrorReason,
): Promise<{ status: number; body: Record<string, unknown> }> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(settings.timeoutMs),
      headers: {
        accept: "application/json",
        "user-agent": "megh-oauth",
        ...settings.headers,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    throw new OAuthException(
      "provider_unreachable",
      settings.provider,
      `${settings.displayName} didn't answer. Try again.`,
    );
  }
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  if (body === null || typeof body !== "object") {
    throw new OAuthException(
      response.ok ? "provider_unreachable" : failure,
      settings.provider,
      `${settings.displayName} sent an unexpected answer (HTTP ${response.status}).`,
    );
  }
  return { status: response.status, body: body as Record<string, unknown> };
}

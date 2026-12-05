import { describe, expect, it } from "vitest";
import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpExceptions,
  NotAcceptableException,
  RequestTimeoutException,
} from "./http-exceptions";

describe("HttpExceptions", () => {
  it.each([
    ["notAcceptable", NotAcceptableException, 406],
    ["requestTimeout", RequestTimeoutException, 408],
    ["badGateway", BadGatewayException, 502],
    ["gatewayTimeout", GatewayTimeoutException, 504],
  ] as const)("%s builds a %s with status %i", (key, cls, status) => {
    const cause = new Error("upstream");
    const error = HttpExceptions[key]("nope", {
      cause,
      headers: { "Retry-After": 5 },
    });
    expect(error).toBeInstanceOf(cls);
    expect(error.statusCode).toBe(status);
    expect(error.message).toBe("nope");
    expect(error.cause).toBe(cause);
    expect(error.headers).toEqual({ "Retry-After": 5 });
  });
});

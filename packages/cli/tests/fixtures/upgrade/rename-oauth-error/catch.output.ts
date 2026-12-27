import { OAuthException, OAuthManager } from "@meghjs/oauth";

export const failed = (error: unknown) => error instanceof OAuthException;

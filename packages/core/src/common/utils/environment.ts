/**
 * Whether the app runs in production: `NODE_ENV` is `production`, or isn't
 * set, as when a build is started with plain `node dist/serve.js`.
 */
export function isProduction(): boolean {
  return (process.env.NODE_ENV || "production") === "production";
}

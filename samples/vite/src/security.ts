import type { SecurityHeadersOptions } from '@meghjs/core';

/**
 * The Vite dev server's origin. The megh() plugin pins its port
 * (strictPort), so it never moves; vite.config.mts reads the same VITE_PORT.
 */
const VITE_DEV_SERVER = `http://localhost:${Number(process.env.VITE_PORT) || 5173}`;

/**
 * Megh's default CSP allows scripts only from 'self'. In production that's
 * right: the build is served by Megh at /build/. In development the page
 * loads its modules, CSS, images and the HMR client from the Vite dev
 * server on another port, and HMR talks over a WebSocket, so that origin
 * is added. Without this the browser blocks
 * http://localhost:5173/build/@vite/client.
 */
export function securityHeaders(dev: boolean): SecurityHeadersOptions {
  if (!dev) return {};
  const ws = VITE_DEV_SERVER.replace(/^http/, 'ws');
  return {
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'", VITE_DEV_SERVER],
        styleSrc: ["'self'", 'https:', "'unsafe-inline'", VITE_DEV_SERVER],
        imgSrc: ["'self'", 'data:', VITE_DEV_SERVER],
        fontSrc: ["'self'", 'https:', 'data:', VITE_DEV_SERVER],
        connectSrc: ["'self'", VITE_DEV_SERVER, ws],
        // Plain http on localhost while developing: don't ask for https.
        upgradeInsecureRequests: false,
      },
    },
  };
}

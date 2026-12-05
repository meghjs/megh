import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { securityHeaders } from '../src/security';
import app from '../src/app';

// In-process with Fastify's inject(). Needs a build: npm run build:frontend.
describe('Vite sample (e2e)', () => {
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await app.run(0);
  });

  afterAll(async () => {
    await app.close();
  });

  it('sends the page with the tags for the built entry', async () => {
    const res = await app.inject('/');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.body).toMatch(/<script type="module" src="\/build\/assets\/app-[\w-]+\.js"><\/script>/);
    expect(res.body).toMatch(/<link rel="stylesheet" href="\/build\/assets\/app-[\w-]+\.css" \/>/);
    expect(res.body).not.toMatch(/<script>/); // no inline script for the CSP to block
  });

  it('serves the built files at /build/', async () => {
    const page = await app.inject('/');
    const src = page.body.match(/src="(\/build\/assets\/[^"]+\.js)"/)![1];
    const res = await app.inject(src);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
  });

  it('sends a CSP that allows scripts only from its own origin', async () => {
    const res = await app.inject('/');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['content-security-policy']).not.toContain('localhost:5173');
  });

  it('lists, creates and deletes notes', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/notes', payload: { text: 'Buy milk' } });
    expect(created.statusCode).toBe(201);
    const { id } = created.json().data; // Results.Created sends { data }

    const list = await app.inject('/api/notes');
    expect(list.json()[0]).toMatchObject({ id, text: 'Buy milk' });

    const removed = await app.inject({ method: 'DELETE', url: `/api/notes/${id}` });
    expect(removed.statusCode).toBe(204);
    const again = await app.inject({ method: 'DELETE', url: `/api/notes/${id}` });
    expect(again.statusCode).toBe(404);
  });

  it('answers an invalid note with 400 and the message', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/notes', payload: { text: 'x' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('A note needs at least 2 characters.');
  });
});

describe('securityHeaders()', () => {
  it('opens the CSP to the Vite dev server in development only', () => {
    const dev = securityHeaders(true).contentSecurityPolicy as { directives: Record<string, unknown> };
    expect(dev.directives.scriptSrc).toContain('http://localhost:5173');
    expect(dev.directives.connectSrc).toContain('ws://localhost:5173');
    expect(securityHeaders(false)).toEqual({});
  });
});

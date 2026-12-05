import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import app from '../src/app';
import { Vite } from '@meghjs/core';

// Sends the requests the Inertia client sends (X-Inertia, X-Inertia-Version,
// partial reload headers), in-process with Fastify's inject().
const version = new Vite().version();
const HOST = 'localhost';
const visit = (headers: Record<string, string> = {}) => ({
  'x-inertia': 'true',
  'x-inertia-version': version,
  'x-requested-with': 'XMLHttpRequest',
  accept: 'text/html, application/xhtml+xml',
  host: HOST,
  ...headers,
});

/** A browser's cookie jar for one user: keeps the session cookie across requests. */
function browser() {
  let cookie = '';
  const send = async (opts: { method?: string; url: string; payload?: object; headers?: Record<string, string> }) => {
    const res = await app.inject({
      method: (opts.method ?? 'GET') as 'GET',
      url: opts.url,
      payload: opts.payload,
      headers: visit({ ...(cookie && { cookie }), ...opts.headers }),
    });
    const set = res.headers['set-cookie'];
    const session = (Array.isArray(set) ? set : set ? [set] : []).map(String).find((c) => c.startsWith('megh_session='));
    if (session) cookie = session.split(';')[0];
    return res;
  };
  return {
    send,
    get: (url: string) => send({ url }),
    login: (email: string, password = 'password') =>
      send({ method: 'POST', url: '/login', payload: { email, password }, headers: { referer: `http://${HOST}/login` } }),
  };
}

describe('Inertia auth sample (e2e)', () => {
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await app.run(0);
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves the public landing page as HTML with the page object', async () => {
    const res = await app.inject('/');
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    const json = res.body.match(/<script data-page="app" type="application\/json">(.*?)<\/script>/)![1];
    const page = JSON.parse(json);
    expect(page.component).toBe('Welcome');
    expect(page.props.auth).toEqual({ user: null, permissions: [] });
  });

  it('sends a guest to the login page, then back to the page they asked for', async () => {
    const b = browser();
    const guest = await b.get('/contacts');
    expect(guest.statusCode).toBe(302);
    expect(guest.headers.location).toBe('/login');

    const login = await b.login('viewer@example.com');
    expect(login.statusCode).toBe(303);
    expect(login.headers.location).toBe('/contacts');

    const page = (await b.get('/contacts')).json();
    expect(page.component).toBe('Contacts/Index');
    expect(page.props.auth.user).toMatchObject({ email: 'viewer@example.com', role: 'viewer' });
    expect(page.props.auth.user.password).toBeUndefined();
    expect(page.props.auth.permissions).toEqual(['contacts.view']);
  });

  it('rejects a wrong password as a field error, and throttles repeated failures', async () => {
    const b = browser();
    const bad = await b.login('editor@example.com', 'nope');
    expect(bad.statusCode).toBe(303);
    expect((await b.get('/login')).json().props.errors).toEqual({ email: "Those credentials don't match an account." });

    // Another address, so the lock-out doesn't reach the other tests' logins.
    for (let i = 0; i < 6; i++) await b.login('ghost@example.com', 'nope');
    expect((await b.get('/login')).json().props.errors.email).toMatch(/Too many login attempts. Try again in \d+ seconds/);
  });

  it('checks permissions: a viewer gets the Error page for an editor route', async () => {
    const b = browser();
    await b.login('viewer@example.com');
    const res = await b.get('/contacts/create');
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ component: 'Error', props: { status: 403 } });

    const del = await b.send({ method: 'DELETE', url: '/contacts/1' });
    expect(del.statusCode).toBe(403);
    expect((await b.get('/users')).statusCode).toBe(403);
  });

  it('lets an editor add, edit and delete a contact', async () => {
    const b = browser();
    await b.login('editor@example.com');

    const invalid = await b.send({
      method: 'POST',
      url: '/contacts',
      payload: { name: 'A', email: 'nope' },
      headers: { referer: `http://${HOST}/contacts/create` },
    });
    expect(invalid.headers.location).toBe('/contacts/create');
    expect((await b.get('/contacts/create')).json().props.errors).toEqual({
      name: 'Name must be at least 2 characters.',
      email: 'Enter a valid email address.',
    });

    await b.send({ method: 'POST', url: '/contacts', payload: { name: 'Cy Diaz', email: 'cy@example.com' } });
    const list = (await b.get('/contacts')).json();
    expect(list.props.flash.success).toBe('Added Cy Diaz.');
    const added = list.props.contacts.find((c: { name: string }) => c.name === 'Cy Diaz');
    expect(added.addedBy).toBe('Eddie Editor');

    const put = await b.send({ method: 'PUT', url: `/contacts/${added.id}`, payload: { name: 'Cy Díaz', email: 'cy@example.com' } });
    expect(put.statusCode).toBe(303);
    const del = await b.send({ method: 'DELETE', url: `/contacts/${added.id}` });
    expect(del.statusCode).toBe(303);
    expect((await b.get('/contacts')).json().props.flash.success).toBe('Deleted Cy Díaz.');
  });

  it('reloads only the stats prop on a partial reload', async () => {
    const b = browser();
    await b.login('viewer@example.com');
    const res = await b.send({
      url: '/contacts',
      headers: { 'x-inertia-partial-component': 'Contacts/Index', 'x-inertia-partial-data': 'stats' },
    });
    expect(Object.keys(res.json().props).sort()).toEqual(['errors', 'stats']);
  });

  it('registers a new user as a viewer, whom an admin can promote', async () => {
    const newbie = browser();
    const reg = await newbie.send({
      method: 'POST',
      url: '/register',
      payload: { name: 'Nia New', email: 'nia@example.com', password: 'longenough', password_confirmation: 'longenough' },
    });
    expect(reg.headers.location).toBe('/dashboard');
    const dash = (await newbie.get('/dashboard')).json();
    expect(dash.props.auth.user).toMatchObject({ name: 'Nia New', role: 'viewer' });

    const admin = browser();
    await admin.login('admin@example.com');
    const nia = (await admin.get('/users')).json().props.users.find((u: { email: string }) => u.email === 'nia@example.com');
    await admin.send({ method: 'PUT', url: `/users/${nia.id}/role`, payload: { role: 'editor' } });

    expect((await newbie.get('/contacts/create')).statusCode).toBe(200);
  });

  it("won't let an admin change their own role", async () => {
    const admin = browser();
    await admin.login('admin@example.com');
    const me = (await admin.get('/dashboard')).json().props.auth.user;
    await admin.send({ method: 'PUT', url: `/users/${me.id}/role`, payload: { role: 'viewer' } });
    const page = (await admin.get('/users')).json();
    expect(page.props.flash.error).toMatch(/own role/);
    expect(page.props.auth.user.role).toBe('admin');
  });

  it('resets a forgotten password with the emailed link', async () => {
    const b = browser();
    await b.send({ method: 'POST', url: '/forgot-password', payload: { email: 'viewer@example.com' } });
    const link: string = (await b.get('/forgot-password')).json().props.flash.resetLink;
    const url = new URL(link);
    const token = url.pathname.split('/').pop()!;

    const reset = await b.send({
      method: 'POST',
      url: '/reset-password',
      payload: { token, email: 'viewer@example.com', password: 'a-new-password', password_confirmation: 'a-new-password' },
    });
    expect(reset.headers.location).toBe('/login');
    expect((await b.login('viewer@example.com', 'a-new-password')).headers.location).toBe('/dashboard');

    // The link works once.
    const again = await b.send({
      method: 'POST',
      url: '/reset-password',
      payload: { token, email: 'viewer@example.com', password: 'password', password_confirmation: 'password' },
      headers: { referer: `http://${HOST}${url.pathname}${url.search}` },
    });
    expect(again.headers.location).toBe(url.pathname + url.search);
  });

  it('logs out', async () => {
    const b = browser();
    await b.login('editor@example.com');
    const out = await b.send({ method: 'POST', url: '/logout' });
    expect(out.headers.location).toBe('/');
    expect((await b.get('/dashboard')).headers.location).toBe('/login');
  });

  it('shows the Error page for an unknown URL', async () => {
    const res = await app.inject({ url: '/nowhere', headers: visit() });
    expect(res.statusCode).toBe(404);
    expect(res.json().component).toBe('Error');
  });

  it('asks the browser to reload when the assets changed', async () => {
    const res = await app.inject({ url: '/', headers: visit({ 'x-inertia-version': 'stale' }) });
    expect(res.statusCode).toBe(409);
    expect(res.headers['x-inertia-location']).toMatch(/\/$/);
  });
});

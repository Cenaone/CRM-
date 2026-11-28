import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/app.js';

async function withServer(app: ReturnType<typeof createApp>, run: (url: string) => Promise<void>) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

describe('Server-verified authentication before provider access', () => {
  it('rejects anonymous requests and forged user IDs on every paid route without calling providers', async () => {
    let calls = 0;
    const app = createApp({ env: { APIFY_API_TOKEN: 'test-only' }, fetchImpl: async () => { calls++; throw new Error('Must not call provider'); } });
    await withServer(app, async url => {
      for (const route of ['meta-ads/search', 'analyze-ad', 'generate-whatsapp-pitch', 'search-instagram-profile', 'extract-instagram-followers']) {
        const response = await fetch(`${url}/api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': 'forged-admin' }, body: '{}' });
        assert.equal(response.status, 401, route);
      }
      const response = await fetch(`${url}/api/auth/me`, { headers: { Authorization: 'Bearer demo-token-admin', 'x-user-id': 'admin' } });
      assert.equal(response.status, 401);
    });
    assert.equal(calls, 0);
  });
  it('does not authenticate a bearer token when Supabase is missing', async () => {
    await withServer(createApp({ env: {} }), async url => {
      const response = await fetch(`${url}/api/auth/me`, { headers: { Authorization: 'Bearer unverified' } });
      assert.equal(response.status, 503);
    });
  });
  it('rejects an invalid token and ignores a forged identity for a valid token', async () => {
    const app = createApp({ env: {}, verifyAccessToken: async token => token === 'valid' ? { id: 'verified-account' } : null });
    await withServer(app, async url => {
      assert.equal((await fetch(`${url}/api/auth/me`, { headers: { Authorization: 'Bearer invalid' } })).status, 401);
      const response = await fetch(`${url}/api/auth/me`, { headers: { Authorization: 'Bearer valid', 'x-user-id': 'forged-admin' } });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).userId, 'verified-account');
    });
  });
  it('fails closed if the identity provider is unavailable while keeping health public', async () => {
    const app = createApp({ env: {}, verifyAccessToken: async () => { throw new Error('Network unavailable'); } });
    await withServer(app, async url => {
      assert.equal((await fetch(`${url}/api/auth/me`, { headers: { Authorization: 'Bearer valid' } })).status, 503);
      assert.equal((await fetch(`${url}/api/health`)).status, 200);
    });
  });
});

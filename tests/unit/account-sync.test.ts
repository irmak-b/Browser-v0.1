import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';
import { SyncAccount } from '../../src/main/browser/account';
import type { PageVisit } from '../../src/main/browser/history';

test('account sync keeps tokens in main and only sends opted-in visits and account bookmarks', async () => {
  const token = 'a'.repeat(64);
  const bookmarkId = '88e5c084-3e5f-457c-8a2f-5e8488f1f8fa';
  const recorded: { path: string; data: unknown; authorized: boolean }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://sync.example.test');
    assert.equal(init?.redirect, 'error');
    const path = url.pathname;
    const authorized = new Headers(init?.headers).get('Authorization') === `Bearer ${token}`;
    recorded.push({ path, data: init?.body ? JSON.parse(String(init.body)) : null, authorized });
    if (path === '/api/v1/auth/login') return Response.json({ email: 'test@example.test', token, expiresAt: new Date(Date.now() + 3600000).toISOString() });
    if (!authorized) return new Response(null, { status: 401 });
    if (path === '/api/v1/bookmarks') return Response.json([{ id: bookmarkId, title: 'Test bookmark', url: 'https://example.test/' }]);
    return new Response(null, { status: 204 });
  };
  const account = new SyncAccount('https://sync.example.test/');
  try {
    assert.equal(new SyncAccount('http://127.0.0.1:9999/').snapshot().configured, false);
    await assert.rejects(account.listBookmarks(), { code: 'UNAUTHORIZED' });
    const login = await account.enter('test@example.test', 'test-only-account-password', false);
    assert.equal(login.email, 'test@example.test');
    assert.ok(!('token' in login));
    const visit: PageVisit = { eventId: '53cecb27-5b07-434f-96df-0b903988d133', url: 'https://example.test/', title: 'Example',
      visitedAtUtc: new Date().toISOString(), source: 'navigate', developmentFixture: false, profileKey: 'private-local-key', navigationToken: 'local-token' };
    account.capture(visit);
    assert.equal(account.snapshot().pending, 0);
    account.setHistory(true);
    account.capture({ ...visit, developmentFixture: true });
    assert.equal(account.snapshot().pending, 0);
    account.capture(visit);
    account.metadata(visit.eventId, 'New title');
    for (let i = 0; account.snapshot().pending && i < 50; i++) await wait(20);
    assert.equal(account.snapshot().pending, 0);
    assert.deepEqual(recorded.find(row => row.path.endsWith(visit.eventId))?.data, { url: visit.url, title: visit.title, at: visit.visitedAtUtc });
    await account.saveBookmark({ title: 'Test bookmark', url: 'https://example.test/' }, bookmarkId);
    assert.equal((await account.listBookmarks())[0]?.id, bookmarkId);
    assert.ok(recorded.slice(1).every(row => row.authorized));
    await account.exit();
    assert.equal(account.connected, false);
    await assert.rejects(account.listBookmarks(), { code: 'UNAUTHORIZED' });
  } finally {
    account.dispose();
    globalThis.fetch = originalFetch;
  }
});

test('local loopback auth refreshes an expiring token before vault access and preserves HTTP errors', async () => {
  const originalFetch = globalThis.fetch;
  const oldToken = 'b'.repeat(64);
  const newToken = 'c'.repeat(64);
  const paths: string[] = [];
  let logins = 0;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    paths.push(`${init?.method ?? 'GET'} ${url.pathname}`);
    if (url.pathname === '/api/v1/auth/login') {
      logins++;
      if (logins > 1) return Response.json({ error: 'invalid_credentials', message: 'Email or password is incorrect.' }, { status: 401 });
      return Response.json({ email: 'local@example.test', token: oldToken, expiresAt: new Date(Date.now() - 1000).toISOString() });
    }
    if (url.pathname === '/api/v1/auth/refresh') {
      assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${oldToken}`);
      return Response.json({ email: 'local@example.test', token: newToken, expiresAt: new Date(Date.now() + 3600000).toISOString() });
    }
    if (url.pathname === '/api/v1/vault') {
      assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${newToken}`);
      return Response.json({ masterRecord: null, entries: [] });
    }
    if (url.pathname === '/api/v1/auth/logout') return new Response(null, { status: 204 });
    return Response.json({ error: 'invalid_credentials', message: 'Email or password is incorrect.' }, { status: 401 });
  };
  const account = new SyncAccount('http://127.0.0.1:3000/', true);
  try {
    assert.equal(account.snapshot().configured, true);
    await account.enter('local@example.test', 'test-only-password', false);
    assert.deepEqual(await account.vaultState(), { masterRecord: null, entries: [] });
    assert.deepEqual(paths.slice(0, 3), [
      'POST /api/v1/auth/login',
      'POST /api/v1/auth/refresh',
      'GET /api/v1/vault',
    ]);
    await account.exit();

    await assert.rejects(
      account.enter('local@example.test', 'bad-password', false),
      { message: /HTTP 401.*invalid_credentials.*Email or password is incorrect/ },
    );
  } finally {
    account.dispose();
    globalThis.fetch = originalFetch;
  }
});

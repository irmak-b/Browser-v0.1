import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { SyncAccount } from '../../src/main/browser/account';
import { MASCOT_STREAM_TYPE } from '../../src/shared/mascot';

const require = createRequire(import.meta.url);
const { createApp } = require('../../backend/app.js');
const { sessionHash } = require('../../backend/auth.js');

test('mascot relay authorizes team sessions before calling the Worker and streams into the browser', async () => {
  const teamToken = 'a'.repeat(64), otherToken = 'b'.repeat(64), workerToken = 'c'.repeat(64);
  const sessions = new Map([[sessionHash(teamToken), 'team'], [sessionHash(otherToken), 'other']]);
  const db = {
    async query(sql: string, [parameter]: [string]) {
      if (sql.includes('SELECT account_id FROM browser_sync.sessions')) {
        const id = sessions.get(parameter);
        return { rows: id ? [{ account_id: id }] : [] };
      }
      if (sql.includes('DELETE FROM browser_sync.sessions')) {
        sessions.delete(parameter);
        return { rows: [] };
      }
      assert.match(sql, /SELECT email FROM browser_sync.accounts/);
      return { rows: [{ email: `${parameter}@example.test` }] };
    },
  };
  const server = createApp(db, { mascot: { url: 'https://mascot.example.test/', token: workerToken,
    emails: '  TEAM@example.test  ' } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const payload = { messages: [{ role: 'user', content: 'Merhaba' }], persona: 'cyber' };
  let forwarded = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.href === `${base}/api/v1/auth/login`) return Response.json({ email: 'team@example.test', token: teamToken });
    if (url.origin === base) return original(input, init);
    assert.equal(url.href, 'https://mascot.example.test/chat');
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${workerToken}`);
    assert.deepEqual(JSON.parse(String(init?.body)), payload);
    forwarded++;
    return new Response('{"type":"reply","text":"Merhaba!"}\n', { headers: { 'Content-Type': MASCOT_STREAM_TYPE } });
  };
  const account = new SyncAccount(base, true);
  const request = (token?: string) => original(`${base}/api/v1/mascot/chat`, {
    method: 'POST', body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  try {
    assert.equal((await request()).status, 401);
    assert.equal((await request(otherToken)).status, 403);
    assert.equal(forwarded, 0);
    assert.throws(() => account.mascotRequest(), { code: 'UNAUTHORIZED' });
    await account.enter('team@example.test', 'test-only-password', false);
    const send = account.mascotRequest()!;
    const response = await send(JSON.stringify(payload), new AbortController().signal);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Type') ?? '', /application\/x-ndjson/);
    assert.equal(await response.text(), '{"type":"reply","text":"Merhaba!"}\n');
    assert.equal(forwarded, 1);
    await account.exit();
    await assert.rejects(send(JSON.stringify(payload), new AbortController().signal), { code: 'OPERATION_CANCELLED' });
    assert.equal((await request(teamToken)).status, 401);
    assert.equal(forwarded, 1);
  } finally {
    account.dispose();
    globalThis.fetch = original;
    server.close();
    server.closeAllConnections();
  }
});

const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const { createApp } = require('./app');
const { encodePassword, sessionHash } = require('./auth');

const accountA = '00000000-0000-4000-8000-000000000001';
const accountB = '00000000-0000-4000-8000-000000000002';
const tokenA = 'a'.repeat(64);
const tokenB = 'b'.repeat(64);
const now = () => new Date(Date.now() + 24 * 60 * 60 * 1000);

function createDatabase() {
  const accounts = new Map([
    [accountA, { id: accountA, email: 'a@example.test', password_hash: null }],
    [accountB, { id: accountB, email: 'b@example.test', password_hash: null }],
  ]);
  const sessions = new Map([
    [sessionHash(tokenA), { account_id: accountA, expires_at: now() }],
    [sessionHash(tokenB), { account_id: accountB, expires_at: now() }],
  ]);
  const masters = new Map();
  const entries = new Map();
  let failVaultRead = false;

  async function query(sql, values = []) {
    if (sql.startsWith('INSERT INTO browser_sync.accounts')) {
      const [id, email, password_hash] = values;
      if ([...accounts.values()].some(account => account.email === email)) return { rows: [] };
      const account = { id, email, password_hash };
      accounts.set(id, account);
      return { rows: [{ id, email }] };
    }
    if (sql.includes('SELECT account_id FROM browser_sync.sessions')) {
      const session = sessions.get(values[0]);
      return { rows: session && session.expires_at > new Date() ? [{ account_id: session.account_id }] : [] };
    }
    if (sql.startsWith('SELECT id, email, password_hash FROM browser_sync.accounts')) {
      const account = [...accounts.values()].find(item => item.email === values[0]);
      return { rows: account ? [{ ...account }] : [] };
    }
    if (sql.startsWith('INSERT INTO browser_sync.sessions')) {
      sessions.set(values[0], { account_id: values[1], expires_at: values[2] });
      return { rows: [] };
    }
    if (sql.startsWith('UPDATE browser_sync.sessions AS s')) {
      const session = sessions.get(values[0]);
      if (!session) return { rows: [] };
      sessions.delete(values[0]);
      sessions.set(values[1], { account_id: session.account_id, expires_at: values[2] });
      const account = accounts.get(session.account_id);
      return { rows: account ? [{ id: account.id, email: account.email }] : [] };
    }
    if (sql.startsWith('DELETE FROM browser_sync.sessions')) {
      sessions.delete(values[0]);
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO browser_sync.vault_master_keys')) {
      if (masters.has(values[0])) return { rows: [] };
      masters.set(values[0], { salt: values[1], key_hash: values[2] });
      return { rows: [{ account_id: values[0] }] };
    }
    if (sql.startsWith('DELETE FROM browser_sync.vault_entries')) {
      const entry = entries.get(values[1]);
      if (!entry || entry.account_id !== values[0]) return { rows: [], rowCount: 0 };
      entries.delete(values[1]);
      return { rows: [{ id: values[1] }], rowCount: 1 };
    }
    if (sql.startsWith('SELECT salt, key_hash FROM browser_sync.vault_master_keys')) {
      if (failVaultRead) {
        const error = new Error('permission denied for schema browser_sync');
        error.code = '42501';
        throw error;
      }
      const master = masters.get(values[0]);
      return { rows: master ? [{ ...master }] : [] };
    }
    if (sql.startsWith('SELECT id, label, hint, version, salt, iv, auth_tag, ciphertext')) {
      return { rows: [...entries.values()].filter(entry => entry.account_id === values[0]).map(entry => ({ ...entry })) };
    }
    throw new Error(`Unexpected pool query: ${sql}`);
  }

  return {
    query,
    accounts,
    sessions,
    masters,
    entries,
    set failVaultRead(value) { failVaultRead = value; },
    async connect() {
      return {
        async query(sql, values = []) {
          if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
          if (sql.startsWith('SELECT id FROM browser_sync.accounts WHERE id = $1 FOR UPDATE')) {
            return { rows: accounts.has(values[0]) ? [{ id: values[0] }] : [] };
          }
          if (sql.startsWith('SELECT account_id FROM browser_sync.vault_master_keys')) {
            return { rows: masters.has(values[0]) ? [{ account_id: values[0] }] : [] };
          }
          if (sql.startsWith('SELECT count(*)::integer AS count FROM browser_sync.vault_entries')) {
            return { rows: [{ count: [...entries.values()].filter(entry => entry.account_id === values[0]).length }] };
          }
          if (sql.startsWith('INSERT INTO browser_sync.vault_master_keys')) {
            if (masters.has(values[0])) return { rows: [] };
            masters.set(values[0], { salt: values[1], key_hash: values[2] });
            return { rows: [{ account_id: values[0] }] };
          }
          if (sql.startsWith('INSERT INTO browser_sync.vault_entries')) {
            const [id, account_id, label, version, salt, iv, auth_tag, ciphertext] = values;
            entries.set(id, { id, account_id, label, hint: '********', version, salt, iv, auth_tag, ciphertext });
            return { rows: [{ id }] };
          }
          throw new Error(`Unexpected client query: ${sql}`);
        },
        release() {},
      };
    },
  };
}

async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, base: `http://127.0.0.1:${server.address().port}/api/v1` };
}

test('signup stays disabled by default and succeeds when explicitly enabled for local tests', async () => {
  const disabled = await listen(createApp(createDatabase()));
  try {
    assert.deepEqual(await (await fetch(`${disabled.base}/status`)).json(), { signup: false });
    const response = await fetch(`${disabled.base}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'new@example.test', password: 'test-only-password-123' }),
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, 'signup_disabled');
  } finally {
    disabled.server.close();
    disabled.server.closeAllConnections();
  }

  const db = createDatabase();
  const enabled = await listen(createApp(db, { allowSignup: true }));
  try {
    assert.deepEqual(await (await fetch(`${enabled.base}/status`)).json(), { signup: true });
    const response = await fetch(`${enabled.base}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ' New@example.test ', password: 'test-only-password-123' }),
    });
    assert.equal(response.status, 200);
    const account = await response.json();
    assert.equal(account.email, 'new@example.test');
    assert.ok(account.id);
    assert.match(account.token, /^[0-9a-f]{64}$/);
    assert.notEqual(db.accounts.get(account.id).password_hash, 'test-only-password-123');
    assert.ok(db.sessions.has(sessionHash(account.token)));
  } finally {
    enabled.server.close();
    enabled.server.closeAllConnections();
  }
});

test('auth contract returns refreshable sessions and logout revokes the active token', async () => {
  const db = createDatabase();
  db.accounts.get(accountA).password_hash = await encodePassword('test-only-password');
  const { server, base } = await listen(createApp(db));
  try {
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test', password: 'test-only-password' }),
    });
    assert.equal(login.status, 200);
    const data = await login.json();
    assert.deepEqual(Object.keys(data).sort(), ['email', 'expiresAt', 'id', 'token']);
    assert.equal(data.email, 'a@example.test');
    assert.match(data.token, /^[0-9a-f]{64}$/);
    assert.ok(Date.parse(data.expiresAt) > Date.now());

    const refresh = await fetch(`${base}/auth/refresh`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${data.token}` },
    });
    assert.equal(refresh.status, 200);
    const renewed = await refresh.json();
    assert.notEqual(renewed.token, data.token);
    assert.equal(renewed.email, data.email);
    assert.ok(Date.parse(renewed.expiresAt) > Date.now());

    assert.equal((await fetch(`${base}/auth/logout`, {
      method: 'POST', headers: { Authorization: `Bearer ${renewed.token}` },
    })).status, 204);
    const afterLogout = await fetch(`${base}/vault`, { headers: { Authorization: `Bearer ${renewed.token}` } });
    assert.equal(afterLogout.status, 401);
    assert.match((await afterLogout.json()).message, /session/i);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test('vault endpoints store only encrypted payloads and isolate records by account', async () => {
  const db = createDatabase();
  const { server, base } = await listen(createApp(db));
  const vault = `${base}/vault`;
  const headersA = { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' };
  const headersB = { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' };
  const masterA = { salt: '1'.repeat(32), keyHash: '2'.repeat(64) };
  const masterB = { salt: '3'.repeat(32), keyHash: '4'.repeat(64) };
  const payload = { version: 1, salt: '5'.repeat(32), iv: '6'.repeat(24), authTag: '7'.repeat(32), ciphertext: '8'.repeat(32) };

  try {
    assert.equal((await fetch(vault)).status, 401);
    assert.deepEqual(await (await fetch(vault, { headers: headersA })).json(), { masterRecord: null, entries: [] });
    assert.deepEqual(await (await fetch(vault, { headers: headersB })).json(), { masterRecord: null, entries: [] });

    assert.equal((await fetch(`${vault}/master`, { method: 'PUT', headers: headersA, body: JSON.stringify(masterA) })).status, 204);
    assert.equal((await fetch(`${vault}/master`, { method: 'PUT', headers: headersB, body: JSON.stringify(masterB) })).status, 204);
    const rawMasterKey = await fetch(`${vault}/master`, {
      method: 'PUT', headers: headersA, body: JSON.stringify({ ...masterA, masterKey: 'must-not-be-sent' }),
    });
    assert.equal(rawMasterKey.status, 400);

    const rawSecret = await fetch(`${vault}/entries`, {
      method: 'POST', headers: headersA,
      body: JSON.stringify({ label: 'Site', hint: '********', payload: { ...payload, password: 'plain-test-secret' } }),
    });
    assert.equal(rawSecret.status, 400);
    const added = await fetch(`${vault}/entries`, {
      method: 'POST', headers: headersA, body: JSON.stringify({ label: 'Site', hint: '********', payload }),
    });
    assert.equal(added.status, 201);
    const { id } = await added.json();
    assert.match(id, /^[0-9a-f-]{36}$/i);

    const stateA = await (await fetch(vault, { headers: headersA })).json();
    const stateB = await (await fetch(vault, { headers: headersB })).json();
    assert.deepEqual(stateA.masterRecord, { salt: masterA.salt, keyHash: masterA.keyHash });
    assert.equal(stateA.entries[0].id, id);
    assert.equal(stateA.entries[0].hint, '********');
    assert.deepEqual(stateB.masterRecord, { salt: masterB.salt, keyHash: masterB.keyHash });
    assert.deepEqual(stateB.entries, []);
    assert.equal(db.entries.get(id).account_id, accountA);
    assert.equal(JSON.stringify([...db.masters.values(), ...db.entries.values()]).includes('plain-test-secret'), false);

    assert.equal((await fetch(`${vault}/entries/${id}`, { method: 'DELETE', headers: headersB })).status, 404);
    assert.equal((await (await fetch(vault, { headers: headersA })).json()).entries.length, 1);
    assert.equal((await fetch(`${vault}/entries/${id}`, { method: 'DELETE', headers: headersA })).status, 204);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test('database failures report status and SQLSTATE while logging technical details', async () => {
  const db = createDatabase();
  db.failVaultRead = true;
  const { server, base } = await listen(createApp(db));
  const originalError = console.error;
  let logged;
  console.error = (...args) => { logged = args; };
  try {
    const response = await fetch(`${base}/vault`, { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: 'service_unavailable', message: 'The service could not complete this request.', code: '42501',
    });
    assert.equal(logged[0], 'Backend API isteği başarısız.');
    assert.equal(logged[1].code, '42501');
    assert.equal(logged[1].message, 'permission denied for schema browser_sync');
  } finally {
    console.error = originalError;
    server.close();
    server.closeAllConnections();
  }
});

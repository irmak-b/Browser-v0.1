const express = require('express');
const { randomUUID, randomBytes } = require('node:crypto');
const { encodePassword, checkPassword, sessionHash, authLimiter, bearer } = require('./auth');
const { createMascotHandler } = require('./mascot');

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hex = (value, length) => typeof value === 'string' && value.length === length && /^[0-9a-f]+$/i.test(value);

function invalid(res, message = 'Request data is invalid.') { return res.status(400).json({ error: 'invalid_input', message }); }
function allowed(body, keys) {
  return body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).every(key => keys.includes(key));
}

function validEncryptedPayload(value) {
  return allowed(value, ['version', 'salt', 'iv', 'authTag', 'ciphertext']) && value.version === 1
    && hex(value.salt, 32) && hex(value.iv, 24) && hex(value.authTag, 32)
    && typeof value.ciphertext === 'string' && value.ciphertext.length > 0 && value.ciphertext.length <= 32768
    && value.ciphertext.length % 2 === 0 && /^[0-9a-f]+$/i.test(value.ciphertext);
}

function urlFor(value, history = false) {
  if (typeof value !== 'string' || value.length > 8192 || /[\u0000-\u0020\u007f\\]/.test(value)) return null;
  const url = URL.parse(value);
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  if (history) { url.search = ''; url.hash = ''; }
  return url.href.length <= 8192 ? url.href : null;
}

async function withAccountLock(db, account, operation) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM browser_sync.accounts WHERE id = $1 FOR UPDATE', [account]);
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

function createApp(db, { allowSignup = false, mascot } = {}) {
  const app = express();
  const throttle = authLimiter();
  const jsonBody = express.json({ limit: '20kb' });
  app.disable('x-powered-by');
  app.use((req, res, next) => req.method === 'POST' && req.path === '/api/v1/mascot/chat' ? next() : jsonBody(req, res, next));
  app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/', (_req, res) => res.send('YMH303 Backend servisi aktif!'));
  const api = express.Router();
  app.use('/api/v1', api);
  app.use(['/api/users', '/api/history'], (_req, res) => res.status(410).json({ error: 'use_authenticated_api' }));
  api.get('/status', (_req, res) => res.json({ signup: allowSignup }));

  async function issue(account, res) {
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await db.query('INSERT INTO browser_sync.sessions (token_hash, account_id, expires_at) VALUES ($1, $2, $3)', [sessionHash(token), account.id, expiresAt]);
    return res.json({ id: account.id, email: account.email, token, expiresAt: expiresAt.toISOString() });
  }

  async function enter(req, res, signup) {
    if (signup && !allowSignup) return res.status(403).json({ error: 'signup_disabled', message: 'Account registration is disabled.' });
    const input = req.body;
    if (!allowed(input, ['email', 'password']) || typeof input.email !== 'string' || typeof input.password !== 'string') return invalid(res);
    const email = input.email.trim().toLowerCase();
    if (email.length > 254 || !emailPattern.test(email) || !input.password.length || Buffer.byteLength(input.password) > 512
      || (signup && input.password.length < 12)) return invalid(res);
    return throttle(req, res, async () => {
      if (signup) {
        const hash = await encodePassword(input.password);
        const { rows: [account] } = await db.query(
          'INSERT INTO browser_sync.accounts (id, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id, email',
          [randomUUID(), email, hash]);
        return account ? issue(account, res) : res.status(409).json({ error: 'signup_unavailable', message: 'An account with this email already exists.' });
      }
      const { rows: [account] } = await db.query('SELECT id, email, password_hash FROM browser_sync.accounts WHERE email = $1', [email]);
      const valid = await checkPassword(input.password, account?.password_hash);
      return valid && account ? issue(account, res) : res.status(401).json({ error: 'invalid_credentials', message: 'Email or password is incorrect.' });
    });
  }

  api.post('/auth/signup', (req, res) => enter(req, res, true));
  api.post('/auth/login', (req, res) => enter(req, res, false));
  api.use(async (req, res, next) => {
    const token = bearer.exec(req.get('Authorization') ?? '')?.[1];
    if (!token) return res.status(401).json({ error: 'unauthorized', message: 'A valid Bearer session is required.' });
    req.sessionHash = sessionHash(token);
    const { rows: [session] } = await db.query('SELECT account_id FROM browser_sync.sessions WHERE token_hash = $1 AND expires_at > now()', [req.sessionHash]);
    if (!session) return res.status(401).json({ error: 'unauthorized', message: 'The session is invalid or expired.' });
    req.account = session.account_id;
    req.sessionToken = token;
    next();
  });
  api.post('/auth/refresh', async (req, res) => {
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const { rows: [account] } = await db.query(
      `UPDATE browser_sync.sessions AS s SET token_hash = $2, expires_at = $3
       FROM browser_sync.accounts AS a
       WHERE s.token_hash = $1 AND a.id = s.account_id
       RETURNING a.id, a.email`,
      [sessionHash(req.sessionToken), sessionHash(token), expiresAt]);
    if (!account) return res.status(401).json({ error: 'unauthorized', message: 'The session could not be renewed.' });
    return res.json({ id: account.id, email: account.email, token, expiresAt: expiresAt.toISOString() });
  });
  api.post('/auth/logout', async (req, res) => {
    await db.query('DELETE FROM browser_sync.sessions WHERE token_hash = $1', [req.sessionHash]);
    res.sendStatus(204);
  });
  api.post('/mascot/chat', express.json({ limit: '32kb' }), createMascotHandler(db, mascot));

  api.get('/vault', async (req, res) => {
    const { rows: [master] } = await db.query(
      'SELECT salt, key_hash FROM browser_sync.vault_master_keys WHERE account_id = $1',
      [req.account]);
    const { rows } = await db.query(
      `SELECT id, label, hint, version, salt, iv, auth_tag, ciphertext
       FROM browser_sync.vault_entries WHERE account_id = $1
       ORDER BY created_at DESC, id DESC`,
      [req.account]);
    return res.json({
      masterRecord: master ? { salt: master.salt, keyHash: master.key_hash } : null,
      entries: rows.map(row => ({
        id: row.id,
        label: row.label,
        hint: row.hint,
        payload: {
          version: row.version,
          salt: row.salt,
          iv: row.iv,
          authTag: row.auth_tag,
          ciphertext: row.ciphertext,
        },
      })),
    });
  });
  api.put('/vault/master', async (req, res) => {
    if (!allowed(req.body, ['salt', 'keyHash']) || !hex(req.body.salt, 32) || !hex(req.body.keyHash, 64)) {
      return invalid(res, 'salt and keyHash must be valid hexadecimal verifier values.');
    }
    const { rows: [created] } = await db.query(
      `INSERT INTO browser_sync.vault_master_keys (account_id, salt, key_hash)
       VALUES ($1, $2, $3) ON CONFLICT (account_id) DO NOTHING RETURNING account_id`,
      [req.account, req.body.salt.toLowerCase(), req.body.keyHash.toLowerCase()]);
    return created ? res.sendStatus(204) : res.status(409).json({
      error: 'master_already_set', message: 'A Master Key is already configured for this account.',
    });
  });
  api.post('/vault/entries', async (req, res) => {
    if (!allowed(req.body, ['label', 'hint', 'payload'])
      || typeof req.body.label !== 'string' || !req.body.label.trim() || req.body.label.length > 256
      || req.body.hint !== '********' || !validEncryptedPayload(req.body.payload)) {
      return invalid(res, 'Only a label, fixed masked hint and AES-256-GCM encrypted payload are accepted.');
    }
    const payload = req.body.payload;
    const created = await withAccountLock(db, req.account, async client => {
      const { rows: [master] } = await client.query(
        'SELECT account_id FROM browser_sync.vault_master_keys WHERE account_id = $1',
        [req.account]);
      if (!master) return { error: 'master_not_set' };
      const { rows: [count] } = await client.query(
        'SELECT count(*)::integer AS count FROM browser_sync.vault_entries WHERE account_id = $1',
        [req.account]);
      if (count.count >= 200) return { error: 'vault_limit' };
      const label = req.body.label.trim();
      const id = randomUUID();
      await client.query(
        `INSERT INTO browser_sync.vault_entries
         (id, account_id, label, hint, version, salt, iv, auth_tag, ciphertext)
         VALUES ($1, $2, $3, '********', $4, $5, $6, $7, $8)`,
        [id, req.account, label, payload.version, payload.salt.toLowerCase(), payload.iv.toLowerCase(),
          payload.authTag.toLowerCase(), payload.ciphertext.toLowerCase()]);
      return { id, label, hint: '********' };
    });
    if (created.error === 'master_not_set') return res.status(409).json({
      error: created.error, message: 'Set a Master Key for this account before adding passwords.',
    });
    if (created.error === 'vault_limit') return res.status(409).json({
      error: created.error, message: 'The vault can store at most 200 entries.',
    });
    return res.status(201).json(created);
  });
  api.delete('/vault/entries/:id', async (req, res) => {
    if (!uuid.test(req.params.id)) return invalid(res, 'Entry id must be a UUID.');
    const { rowCount } = await db.query(
      'DELETE FROM browser_sync.vault_entries WHERE account_id = $1 AND id = $2',
      [req.account, req.params.id]);
    return rowCount ? res.sendStatus(204) : res.status(404).json({
      error: 'entry_not_found', message: 'The vault entry was not found for this account.',
    });
  });

  api.get('/history', async (req, res) => {
    const { rows } = await db.query('SELECT event_id AS id, url, title, visited_at AS at FROM browser_sync.history WHERE account_id = $1 ORDER BY visited_at DESC, event_id LIMIT 100', [req.account]);
    res.json(rows);
  });
  api.put('/history/:id', async (req, res) => {
    if (!uuid.test(req.params.id) || !allowed(req.body, ['url', 'title', 'at'])) return invalid(res);
    const { title, at } = req.body;
    const url = urlFor(req.body.url, true);
    if (!url || typeof title !== 'string' || title.length > 512 || typeof at !== 'string'
      || at.length > 30 || !Number.isFinite(Date.parse(at))) return invalid(res);
    await withAccountLock(db, req.account, client => client.query(`INSERT INTO browser_sync.history (account_id, event_id, url, title, visited_at)
      SELECT $1, $2, $3, $4, $5 WHERE $5::timestamptz > (SELECT history_cutoff FROM browser_sync.accounts WHERE id = $1)
      ON CONFLICT (account_id, event_id) DO NOTHING`, [req.account, req.params.id, url, title, new Date(at)]));
    res.sendStatus(204);
  });
  api.patch('/history/:id', async (req, res) => {
    if (!uuid.test(req.params.id) || !allowed(req.body, ['title']) || typeof req.body.title !== 'string' || req.body.title.length > 512) return invalid(res);
    await db.query('UPDATE browser_sync.history SET title = $3 WHERE account_id = $1 AND event_id = $2', [req.account, req.params.id, req.body.title]);
    res.sendStatus(204);
  });
  api.delete('/history', async (req, res) => {
    await withAccountLock(db, req.account, async client => {
      await client.query('UPDATE browser_sync.accounts SET history_cutoff = clock_timestamp() WHERE id = $1', [req.account]);
      await client.query('DELETE FROM browser_sync.history WHERE account_id = $1', [req.account]);
    });
    res.sendStatus(204);
  });

  api.get('/bookmarks', async (req, res) => {
    const { rows } = await db.query('SELECT id, title, url FROM browser_sync.bookmarks WHERE account_id = $1 ORDER BY created_at DESC, id LIMIT 500', [req.account]);
    res.json(rows);
  });
  api.put('/bookmarks/:id', async (req, res) => {
    if (!uuid.test(req.params.id) || !allowed(req.body, ['title', 'url'])) return invalid(res);
    const { title } = req.body;
    const url = urlFor(req.body.url);
    if (!url || typeof title !== 'string' || !title.trim() || title.length > 256) return invalid(res);
    const { rows: [record] } = await withAccountLock(db, req.account, client => client.query(`INSERT INTO browser_sync.bookmarks (account_id, id, title, url)
      SELECT $1, $2, $3, $4 WHERE (SELECT count(*) FROM browser_sync.bookmarks WHERE account_id = $1) < 500
      OR EXISTS (SELECT 1 FROM browser_sync.bookmarks WHERE account_id = $1 AND id = $2)
      ON CONFLICT (account_id, id) DO UPDATE SET title = EXCLUDED.title, url = EXCLUDED.url RETURNING id, title, url`,
    [req.account, req.params.id, title.trim(), url]));
    return record ? res.json(record) : res.status(409).json({ error: 'bookmark_limit' });
  });
  api.delete('/bookmarks/:id', async (req, res) => {
    if (!uuid.test(req.params.id)) return invalid(res);
    await db.query('DELETE FROM browser_sync.bookmarks WHERE account_id = $1 AND id = $2', [req.account, req.params.id]);
    res.sendStatus(204);
  });

  const personas = ['default', 'creational', 'cyber', 'developer'];
  api.get('/me/persona', async (req, res) => {
    const { rows: [row] } = await db.query('SELECT persona FROM browser_sync.profiles WHERE account_id = $1', [req.account]);
    res.json({ persona: row?.persona ?? null });
  });
  api.put('/me/persona', async (req, res) => {
    if (!allowed(req.body, ['persona']) || !personas.includes(req.body.persona)) return invalid(res);
    await db.query(`INSERT INTO browser_sync.profiles (account_id, persona) VALUES ($1, $2)
      ON CONFLICT (account_id) DO UPDATE SET persona = EXCLUDED.persona, updated_at = now()`, [req.account, req.body.persona]);
    res.json({ persona: req.body.persona });
  });

  app.use((req, res) => res.status(404).json({ error: 'not_found', message: `No route for ${req.method} ${req.path}.` }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error?.status === 400 || error?.status === 413 ? error.status : 503;
    const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code) ? error.code : undefined;
    console.error('Backend API isteği başarısız.', { method: req.method, path: req.path, code, message: error?.message });
    return res.status(status).json({
      error: status === 503 ? 'service_unavailable' : 'invalid_input',
      message: status === 503 ? 'The service could not complete this request.' : 'Request data is invalid.',
      ...(code ? { code } : {}),
    });
  });
  return app;
}

module.exports = { createApp };
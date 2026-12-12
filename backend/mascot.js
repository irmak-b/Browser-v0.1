const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { authLimiter } = require('./auth');

const streamType = 'application/x-ndjson';

function createMascotHandler(db, settings = {}) {
  const origin = URL.parse(settings.url ?? '');
  const worker = origin?.protocol === 'https:' && !origin.username && !origin.password
    && origin.pathname === '/' && !origin.search && !origin.hash && /^[0-9a-f]{64}$/.test(settings.token ?? '')
    ? new URL('/chat', origin) : null;
  const emails = new Set((settings.emails ?? '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean));
  const throttle = authLimiter(req => req.account, { windowLimit: 5, parallelLimit: 5 });

  return async (req, res) => {
    if (!worker || !emails.size) return res.status(503).json({ error: 'mascot_not_configured' });
    const { rows: [account] } = await db.query('SELECT email FROM browser_sync.accounts WHERE id = $1', [req.account]);
    if (!emails.has(account?.email)) return res.status(403).json({ error: 'mascot_access_denied' });
    const { messages, persona, research } = req.body ?? {};
    if (!req.is('application/json') || !Array.isArray(messages) || typeof persona !== 'string') {
      return res.status(400).json({ error: 'invalid_input' });
    }

    return throttle(req, res, async () => {
      const disconnect = new AbortController();
      const onClose = () => { if (!res.writableFinished) disconnect.abort(); };
      res.once('close', onClose);
      if (res.destroyed) disconnect.abort();
      const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(28_000)]);
      try {
        const upstream = await fetch(worker, {
          method: 'POST', redirect: 'error', signal,
          headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json', Accept: streamType },
          body: JSON.stringify({ messages, persona, research }),
        });
        const type = upstream.headers.get('Content-Type')?.split(';')[0];
        if ((upstream.status === 200 && (type === streamType || type === 'application/json'))
          || (upstream.status === 429 && type === 'application/json')) {
          res.status(upstream.status).type(type);
          if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), res, { signal });
          else res.end();
        } else {
          void upstream.body?.cancel().catch(() => undefined);
          return upstream.status === 400
            ? res.status(400).json({ error: 'invalid_input' })
            : res.status(502).json({ error: 'mascot_unavailable' });
        }
      } catch {
        if (!res.headersSent && !res.destroyed) res.status(502).json({ error: 'mascot_unavailable' });
      } finally { res.off('close', onClose); }
    });
  };
}

module.exports = { createMascotHandler };

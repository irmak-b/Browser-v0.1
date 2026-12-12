const { randomBytes, createHash, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const dummy = `${'0'.repeat(32)}:${'0'.repeat(64)}`;
const bearer = /^Bearer ([0-9a-f]{64})$/;

async function encodePassword(password) {
  const salt = randomBytes(16);
  const digest = await derive(password, salt, 32, options);
  return `${salt.toString('hex')}:${digest.toString('hex')}`;
}

async function checkPassword(password, stored) {
  const hasHash = typeof stored === 'string' && /^[0-9a-f]{32}:[0-9a-f]{64}$/.test(stored);
  const [salt, hash] = (hasHash ? stored : dummy).split(':');
  const digest = await derive(password, Buffer.from(salt, 'hex'), 32, options);
  return timingSafeEqual(digest, Buffer.from(hash, 'hex')) && hasHash;
}

function sessionHash(token) {
  return createHash('sha256').update(token, 'ascii').digest('hex');
}

function authLimiter(keyFor = req => req.ip, { parallelLimit = 2, windowLimit = 8 } = {}) {
  const hits = new Map();
  let parallel = 0;
  return async (req, res, action) => {
    const now = Date.now();
    if (hits.size >= 1024) for (const [key, hit] of hits) if (hit.expires <= now) hits.delete(key);
    const key = keyFor(req);
    const previous = hits.get(key);
    if (parallel >= parallelLimit || (!previous && hits.size >= 1024) || (previous?.expires > now && previous.count >= windowLimit)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    hits.set(key, previous?.expires > now ? { ...previous, count: previous.count + 1 } : { expires: now + 60_000, count: 1 });
    parallel++;
    try { return await action(); } finally { parallel--; }
  };
}

module.exports = { encodePassword, checkPassword, sessionHash, authLimiter, bearer };

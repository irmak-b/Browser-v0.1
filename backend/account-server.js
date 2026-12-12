require('dotenv').config({ quiet: true });
const { Pool } = require('pg');
const { createApp } = require('./app');

const connection = URL.parse(process.env.DATABASE_URL ?? '');
if (!connection || !['postgres:', 'postgresql:'].includes(connection.protocol)) {
  console.error('Sunucu için geçerli bir DATABASE_URL gerekli.');
  process.exit(1);
}

// The connection string's SSL switches can otherwise override pg's object.
for (const option of ['sslmode', 'ssl', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) connection.searchParams.delete(option);
const pool = new Pool({ connectionString: connection.href, ssl: { rejectUnauthorized: true }, enableChannelBinding: true });
pool.on('error', () => { console.error('PostgreSQL bağlantısı kesildi.'); });

async function start() {
  try {
    await pool.query('SELECT 1 FROM browser_sync.accounts LIMIT 0');
    createApp(pool, {
      allowSignup: process.env.BROWSER_CORE_ALLOW_SIGNUP === '1',
      mascot: { url: process.env.MASCOT_WORKER_URL, token: process.env.MASCOT_WORKER_TOKEN, emails: process.env.MASCOT_ALLOWED_EMAILS },
    }).listen(Number(process.env.PORT ?? 3000));
  } catch {
    console.error('Backend başlatılamadı. PostgreSQL bağlantısını ve browser_sync şemasını kontrol edin.');
    await pool.end();
    process.exitCode = 1;
  }
}
void start();

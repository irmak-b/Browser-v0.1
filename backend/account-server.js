require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });
const { Pool } = require('pg');
const { createApp } = require('./app');

const connection = URL.parse(process.env.DATABASE_URL ?? '');
if (!connection || !['postgres:', 'postgresql:'].includes(connection.protocol)) {
  console.error('Sunucu için geçerli bir DATABASE_URL gerekli.');
  process.exit(1);
}

// The connection string's SSL switches can otherwise override pg's object.
for (const option of ['sslmode', 'ssl', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) connection.searchParams.delete(option);
const pool = new Pool({
  connectionString: connection.href,
  ssl: { rejectUnauthorized: true },
  enableChannelBinding: true,
  connectionTimeoutMillis: 30000,
});
pool.on('error', error => console.error('PostgreSQL bağlantısı kesildi.', { code: error.code, message: error.message }));

async function start() {
  try {
    await pool.query('SELECT 1 FROM browser_sync.accounts LIMIT 0');
    await pool.query('SELECT account_id, salt, key_hash FROM browser_sync.vault_master_keys LIMIT 0');
    await pool.query('SELECT id, account_id, version, salt, iv, auth_tag, ciphertext FROM browser_sync.vault_entries LIMIT 0');
    const port = Number(process.env.PORT ?? 3000);
    const allowSignup = process.env.BROWSER_CORE_ALLOW_SIGNUP === '1';
    createApp(pool, {
      allowSignup,
      mascot: { url: process.env.MASCOT_WORKER_URL, token: process.env.MASCOT_WORKER_TOKEN, emails: process.env.MASCOT_ALLOWED_EMAILS },
    }).listen(port, () => console.log(
      `Backend servisi ${port} portunda çalışıyor. Yeni hesap kaydı ${allowSignup ? 'açık' : 'kapalı'}.`,
    ));
  } catch (error) {
    console.error('Backend başlatılamadı. PostgreSQL bağlantısını ve browser_sync şemasını kontrol edin.', {
      code: error.code,
      message: error.message,
    });
    await pool.end();
    process.exitCode = 1;
  }
}
void start();

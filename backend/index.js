require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Şifreleri veritabanında açık metin (plain-text) tutmamak için AES-256 şifreleme
const ENCRYPTION_KEY = crypto
  .createHash('sha256')
  .update(String(process.env.DATABASE_URL || 'wizuard-secret-key'))
  .digest();

function encryptPassword(plainText) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return `${iv.toString('hex')}:${encrypted}`;
}

function decryptPassword(encryptedText) {
  const [ivHex, contentHex] = encryptedText.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
  let decrypted = decipher.update(contentHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

// 0. Sağlık Kontrolü
app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Wizuard Backend & Neon PostgreSQL aktif' });
});

// 1. Kullanıcılar & Persona Eşitleme
app.post('/api/users', async (req, res) => {
  try {
    const { username, email, theme_key, profile_data } = req.body;
    const result = await pool.query(
      `INSERT INTO users (username, email, theme_key, profile_data)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE
       SET email = EXCLUDED.email,
           theme_key = EXCLUDED.theme_key,
           profile_data = COALESCE(EXCLUDED.profile_data, users.profile_data)
       RETURNING *`,
      [username, email, theme_key || 'default', profile_data || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Tarayıcı Geçmişi
app.post('/api/history', async (req, res) => {
  try {
    const { user_id, url, title, is_recommended } = req.body;
    const result = await pool.query(
      `INSERT INTO history (user_id, url, title, is_recommended)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [user_id || 1, url, title, is_recommended || false]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/history/:userId', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM history WHERE user_id = $1 ORDER BY visited_at DESC',
      [req.params.userId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Yer İmleri (Bookmarks)
app.post('/api/bookmarks', async (req, res) => {
  try {
    const { user_id, url, title } = req.body;
    const result = await pool.query(
      'INSERT INTO bookmarks (user_id, url, title) VALUES ($1, $2, $3) RETURNING *',
      [user_id || 1, url, title]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/bookmarks/:userId', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM bookmarks WHERE user_id = $1 ORDER BY created_at DESC',
      [req.params.userId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/bookmarks/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM bookmarks WHERE id = $1', [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Şifreli Parola Kasası (Saved Passwords)
app.post('/api/passwords', async (req, res) => {
  try {
    const { user_id, site_url, site_name, account_username, password } = req.body;
    const encrypted = encryptPassword(password);
    const result = await pool.query(
      `INSERT INTO saved_passwords (user_id, site_url, site_name, account_username, encrypted_password)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, user_id, site_url, site_name, account_username, created_at`,
      [user_id || 1, site_url, site_name || site_url, account_username, encrypted]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/passwords/:userId', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM saved_passwords WHERE user_id = $1 ORDER BY created_at DESC',
      [req.params.userId]
    );
    const decryptedRows = result.rows.map((row) => ({
      ...row,
      password: decryptPassword(row.encrypted_password)
    }));
    res.json(decryptedRows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/passwords/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM saved_passwords WHERE id = $1', [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. "Veritabanını gör" Paneli Uçları (Başlık - Değer)
app.post('/api/records', async (req, res) => {
  try {
    const { title, value } = req.body;
    const result = await pool.query(
      'INSERT INTO kv_records (title, value) VALUES ($1, $2) RETURNING *',
      [title, value]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/records', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM kv_records ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Backend servisi ${PORT} portunda çalışıyor...`);
});
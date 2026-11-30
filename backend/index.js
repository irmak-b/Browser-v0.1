require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Test ucu (Tarayıcıdan çalışıp çalışmadığını görmek için)
app.get('/', (req, res) => {
  res.send('YMH303 Backend servisi aktif!');
});

// Kullanıcı ve tema kaydetme/güncelleme
app.post('/api/users', async (req, res) => {
  const { username, email, theme_key, profile_data } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO users (username, email, theme_key, profile_data)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE 
       SET theme_key = EXCLUDED.theme_key, profile_data = EXCLUDED.profile_data
       RETURNING *`,
      [username, email, theme_key, profile_data]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Kullanıcının geçmişini kaydetme
app.post('/api/history', async (req, res) => {
  const { user_id, url, title, is_recommended } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO history (user_id, url, title, is_recommended)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [user_id, url, title, is_recommended || false]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Kullanıcının geçmişini çekme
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

app.listen(process.env.PORT || 3000, () => {
  console.log('Backend servisi 3000 portunda çalışıyor...');
});
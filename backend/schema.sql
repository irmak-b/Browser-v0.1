BEGIN;

CREATE SCHEMA IF NOT EXISTS browser_sync;

CREATE TABLE IF NOT EXISTS browser_sync.accounts (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  history_cutoff timestamptz NOT NULL DEFAULT '-infinity'
);

CREATE TABLE IF NOT EXISTS browser_sync.sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES browser_sync.accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS browser_sync_session_expiry ON browser_sync.sessions (expires_at);

CREATE TABLE IF NOT EXISTS browser_sync.history (
  account_id uuid NOT NULL REFERENCES browser_sync.accounts(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  url text NOT NULL,
  title text NOT NULL,
  visited_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, event_id)
);
CREATE INDEX IF NOT EXISTS browser_sync_history_order ON browser_sync.history (account_id, visited_at DESC);

CREATE TABLE IF NOT EXISTS browser_sync.bookmarks (
  account_id uuid NOT NULL REFERENCES browser_sync.accounts(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  title text NOT NULL,
  url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, id)
);
CREATE INDEX IF NOT EXISTS browser_sync_bookmark_order ON browser_sync.bookmarks (account_id, created_at DESC);

COMMIT;

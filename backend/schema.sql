BEGIN;

CREATE SCHEMA IF NOT EXISTS browser_sync;

CREATE TABLE IF NOT EXISTS browser_sync.accounts (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  history_cutoff timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE TABLE IF NOT EXISTS browser_sync.profiles (
  account_id uuid PRIMARY KEY REFERENCES browser_sync.accounts(id) ON DELETE CASCADE,
  persona text NOT NULL,
  answers jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Apply to existing installations too. Existing profile data is preserved.
ALTER TABLE browser_sync.profiles DROP CONSTRAINT IF EXISTS profiles_persona_check;
ALTER TABLE browser_sync.profiles ADD CONSTRAINT profiles_persona_check
  CHECK (persona IN ('default','creational','cyber','developer'));

ALTER TABLE browser_sync.accounts ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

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

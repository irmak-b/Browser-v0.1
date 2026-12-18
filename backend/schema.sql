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

-- Preserve the prior user-scoped verifier table under a legacy name before installing
-- the account-scoped schema used by this backend.
DO $$
BEGIN
  IF to_regclass('browser_sync.vault_master_keys') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'browser_sync' AND table_name = 'vault_master_keys' AND column_name = 'user_id'
     )
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'browser_sync' AND table_name = 'vault_master_keys' AND column_name = 'account_id'
     )
     AND to_regclass('browser_sync.vault_master_keys_legacy_user_id') IS NULL THEN
    ALTER TABLE browser_sync.vault_master_keys RENAME TO vault_master_keys_legacy_user_id;
  END IF;
END $$;

-- A verifier is scoped directly to the authenticated browser account. Never store the Master Key.
CREATE TABLE IF NOT EXISTS browser_sync.vault_master_keys (
  account_id uuid PRIMARY KEY REFERENCES browser_sync.accounts(id) ON DELETE CASCADE,
  salt text NOT NULL CHECK (salt ~ '^[0-9a-f]{32}$'),
  key_hash text NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Each entry stores only the encrypted AES-256-GCM envelope and non-secret display metadata.
CREATE TABLE IF NOT EXISTS browser_sync.vault_entries (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES browser_sync.accounts(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 256),
  hint text NOT NULL DEFAULT '********' CHECK (hint = '********'),
  version smallint NOT NULL CHECK (version = 1),
  salt text NOT NULL CHECK (salt ~ '^[0-9a-f]{32}$'),
  iv text NOT NULL CHECK (iv ~ '^[0-9a-f]{24}$'),
  auth_tag text NOT NULL CHECK (auth_tag ~ '^[0-9a-f]{32}$'),
  ciphertext text NOT NULL CHECK (
    length(ciphertext) BETWEEN 2 AND 32768 AND mod(length(ciphertext), 2) = 0 AND ciphertext ~ '^[0-9a-f]+$'
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS browser_sync_vault_entries_order
  ON browser_sync.vault_entries (account_id, created_at DESC, id DESC);

COMMIT;

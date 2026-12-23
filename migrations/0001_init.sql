CREATE TABLE IF NOT EXISTS vitalis_profiles (
  sub TEXT PRIMARY KEY,
  profile_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vitalis_sessions (
  sid_hash TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  email TEXT,
  name TEXT,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vitalis_oauth_states (
  state_hash TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  return_to TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vitalis_oauth_codes (
  code_hash TEXT PRIMARY KEY,
  session_token TEXT NOT NULL,
  user_json TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vitalis_sessions_expires ON vitalis_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_vitalis_oauth_states_expires ON vitalis_oauth_states(expires_at);
CREATE INDEX IF NOT EXISTS idx_vitalis_oauth_codes_expires ON vitalis_oauth_codes(expires_at);

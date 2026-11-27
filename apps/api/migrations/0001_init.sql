-- Codifykit Sales Tracker — initial schema (BUILD_PLAN §6).
-- All timestamps are UTC ISO strings. day_ist is the IST calendar day 'YYYY-MM-DD'.
PRAGMA foreign_keys = ON;

CREATE TABLE orgs (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE teams (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL, head_user_id TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_teams_org ON teams(org_id);

CREATE TABLE users (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES orgs(id),
  team_id TEXT REFERENCES teams(id),
  role TEXT NOT NULL CHECK (role IN ('admin','head','exec')),
  full_name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL, pass_salt TEXT NOT NULL, pass_iter INTEGER NOT NULL DEFAULT 100000,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  totp_secret TEXT,                       -- admin/head 2FA (AES-GCM encrypted)
  totp_pending TEXT,                      -- secret being set up, not yet confirmed
  totp_last_counter INTEGER,              -- blocks code replay
  device_id_hash TEXT, device_label TEXT, device_bound_at TEXT,
  platform TEXT CHECK (platform IN ('android','ios_pwa','web')),
  is_active INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TEXT,
  consented_at TEXT,                      -- tracking consent (DPDP Act 2023)
  last_login_at TEXT, last_seen_at TEXT, idle_alerted_at TEXT,
  password_changed_at TEXT,
  created_by TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_users_org_team ON users(org_id, team_id, role);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('web','app')),
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, ip TEXT, ua TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id, revoked_at);

CREATE TABLE imports (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, team_id TEXT, file_name TEXT, by_user TEXT NOT NULL,
  total INTEGER, inserted INTEGER, duplicates INTEGER, errors INTEGER, options_json TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_imports_org ON imports(org_id, created_at DESC);

CREATE TABLE leads (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, team_id TEXT,
  business_name TEXT NOT NULL, category TEXT, area TEXT,
  phone_raw TEXT, phone_e164 TEXT NOT NULL, phone_type TEXT,
  whatsapp_e164 TEXT, email TEXT, website TEXT, instagram TEXT, facebook TEXT, maps_url TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  problems TEXT NOT NULL DEFAULT '[]', services TEXT NOT NULL DEFAULT '[]',
  opening_line_template TEXT, whatsapp_text_template TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN
    ('new','call_back','no_answer','interested','meeting','won','not_interested','wrong_number')),
  attempts INTEGER NOT NULL DEFAULT 0, notes TEXT, extra_json TEXT,
  next_follow_up_at TEXT,
  assigned_to TEXT REFERENCES users(id), assigned_by TEXT, assigned_at TEXT,
  import_id TEXT, last_called_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (org_id, phone_e164)
);
CREATE INDEX idx_leads_assignee ON leads(assigned_to, status, score DESC);
CREATE INDEX idx_leads_team ON leads(team_id, status);
CREATE INDEX idx_leads_org_score ON leads(org_id, score DESC);

CREATE TABLE calls (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, team_id TEXT, user_id TEXT NOT NULL, lead_id TEXT NOT NULL,
  phone_e164 TEXT NOT NULL,
  started_at TEXT NOT NULL, duration_sec INTEGER NOT NULL DEFAULT 0,
  day_ist TEXT NOT NULL,                         -- 'YYYY-MM-DD' in IST
  source TEXT NOT NULL CHECK (source IN ('android_calllog','pwa_estimate')),
  origin TEXT NOT NULL DEFAULT 'app' CHECK (origin IN ('app','sync')),
  device_call_id TEXT,                           -- Android CallLog _ID, for dedupe
  outcome TEXT CHECK (outcome IN ('interested','call_back','not_interested','not_picked','wrong_number','meeting','won')),
  reason TEXT, notes TEXT, follow_up_at TEXT,
  flagged TEXT, completed_at TEXT, created_at TEXT NOT NULL,
  UNIQUE (user_id, device_call_id)
);
CREATE INDEX idx_calls_user_day ON calls(user_id, day_ist);
CREATE INDEX idx_calls_org_day ON calls(org_id, day_ist);
CREATE INDEX idx_calls_team_day ON calls(team_id, day_ist);
CREATE INDEX idx_calls_lead ON calls(lead_id, started_at DESC);

CREATE TABLE follow_ups (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, team_id TEXT, lead_id TEXT NOT NULL, user_id TEXT NOT NULL,
  due_at TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('call_back','interested','retry','meeting')),
  note TEXT, done_at TEXT, reminded_at TEXT, missed_notified_at TEXT, created_from_call TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_fu_user_due ON follow_ups(user_id, done_at, due_at);
CREATE INDEX idx_fu_org_due ON follow_ups(org_id, done_at, due_at);
CREATE INDEX idx_fu_lead ON follow_ups(lead_id, done_at);

CREATE TABLE targets (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('org','team','user')), scope_id TEXT NOT NULL,
  min_calls INTEGER NOT NULL DEFAULT 10, min_connected INTEGER, min_talk_minutes INTEGER,
  inherit INTEGER NOT NULL DEFAULT 0,            -- 1 = override removed, fall back to the next level
  effective_from TEXT NOT NULL,                  -- IST day
  set_by TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX idx_targets_scope ON targets(scope, scope_id, effective_from DESC);
CREATE INDEX idx_targets_org ON targets(org_id);

CREATE TABLE push_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('expo','webpush')),
  token TEXT NOT NULL, created_at TEXT NOT NULL, last_used_at TEXT, UNIQUE (user_id, token)
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY, org_id TEXT, user_id TEXT NOT NULL, type TEXT NOT NULL, title TEXT, body TEXT,
  data_json TEXT, read_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_notif_user ON notifications(user_id, read_at, created_at DESC);

CREATE TABLE target_results (            -- one row per exec per closed IST day
  user_id TEXT NOT NULL, day_ist TEXT NOT NULL, min_calls INTEGER NOT NULL,
  calls INTEGER NOT NULL, connected INTEGER NOT NULL, talk_sec_verified INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('hit','close','missed')), PRIMARY KEY (user_id, day_ist)
);

CREATE TABLE settings (org_id TEXT PRIMARY KEY, json TEXT NOT NULL);   -- alert window, idle minutes, flags

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, actor_id TEXT, action TEXT NOT NULL,
  target_type TEXT, target_id TEXT, meta_json TEXT, ip TEXT, created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_org ON audit_log(org_id, created_at DESC);
CREATE INDEX idx_audit_action ON audit_log(org_id, action, created_at DESC);

CREATE TABLE rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start TEXT NOT NULL);

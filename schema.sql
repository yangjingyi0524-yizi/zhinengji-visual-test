PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  draft_json TEXT NOT NULL CHECK (json_valid(draft_json)),
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  file_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS survey_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  version_no INTEGER NOT NULL CHECK (version_no > 0),
  config_json TEXT NOT NULL CHECK (json_valid(config_json)),
  created_at TEXT NOT NULL,
  UNIQUE (project_id, version_no)
) STRICT;

CREATE TABLE IF NOT EXISTS version_assets (
  version_id TEXT NOT NULL REFERENCES survey_versions(id),
  asset_id TEXT NOT NULL REFERENCES assets(id),
  PRIMARY KEY (version_id, asset_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES survey_versions(id),
  mode TEXT NOT NULL CHECK (mode IN ('remote','interview')),
  submission_key TEXT NOT NULL,
  submitter_name TEXT,
  is_test INTEGER NOT NULL CHECK (is_test IN (0,1)),
  submitted_at TEXT NOT NULL,
  answers_json TEXT NOT NULL CHECK (json_valid(answers_json)),
  UNIQUE (version_id, submission_key)
) STRICT;

CREATE INDEX IF NOT EXISTS responses_filters ON responses(version_id, mode, is_test);

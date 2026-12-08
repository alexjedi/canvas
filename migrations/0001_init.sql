CREATE TABLE folders (
  id TEXT PRIMARY KEY,
  parent TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  position REAL NOT NULL
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  folder TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  trashed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE links (
  hash TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  role TEXT NOT NULL,
  created INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX links_project ON links (project);

CREATE TABLE logins (
  at INTEGER NOT NULL
);

// The SQLite database: accounts, login sessions and contact messages.
import Database from 'better-sqlite3';

export function openDatabase(file) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('secure_delete = ON'); // Overwrites what is deleted, instead of only forgetting where it was.
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY,
      username      TEXT NOT NULL,
      username_key  TEXT NOT NULL UNIQUE,   -- lower case, so "Asha" and "asha" are the same person
      password      TEXT NOT NULL,          -- scrypt hash, never the password itself
      recovery      TEXT NOT NULL,          -- hash of the recovery code
      progress      TEXT NOT NULL,
      created_at    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash    TEXT PRIMARY KEY,       -- hash of the value in the browser's cookie
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id            INTEGER PRIMARY KEY,
      name          TEXT NOT NULL,
      reply_to      TEXT NOT NULL,
      body          TEXT NOT NULL,
      created_at    INTEGER NOT NULL
    );
  `);
  return db;
}

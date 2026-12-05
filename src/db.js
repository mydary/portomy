// Database: libSQL (SQLite-compatible). Di Vercel pakai Turso; di laptop otomatis file data/porto.sqlite
const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');
const { root } = require('./config');

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
      tech TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS articles (id INTEGER PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL,
      summary TEXT NOT NULL, content TEXT NOT NULL, image TEXT NOT NULL DEFAULT '', published INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS login_attempts (ip TEXT NOT NULL, at INTEGER NOT NULL);
`;

let client = null;
let ready = null;

function getClient() {
  if (client) return client;
  const url = process.env.TURSO_DATABASE_URL;
  if (url) {
    client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  } else {
    if (process.env.VERCEL) throw new Error('TURSO_DATABASE_URL belum diatur di Environment Variables Vercel.');
    fs.mkdirSync(path.join(root, 'data'), { recursive: true });
    client = createClient({ url: 'file:' + path.join(root, 'data', 'porto.sqlite') });
  }
  return client;
}

async function init() {
  if (!ready) ready = getClient().executeMultiple(SCHEMA).catch((err) => { ready = null; throw err; });
  return ready;
}

async function q(sql, args = []) {
  await init();
  const rs = await getClient().execute({ sql, args });
  return {
    columns: rs.columns,
    rows: rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]]))),
    firstValue: rs.rows.length ? rs.rows[0][0] : null,
  };
}

const all = async (sql, args) => (await q(sql, args)).rows;
const get = async (sql, args) => (await q(sql, args)).rows[0] || null;
const val = async (sql, args) => (await q(sql, args)).firstValue;
const run = async (sql, args) => { await q(sql, args); };

async function settings() {
  const rows = await all('SELECT name, value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.name, String(r.value ?? '')]));
}

module.exports = { q, all, get, val, run, settings };

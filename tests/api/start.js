// Starts the real server on a free port, with an empty database in a temporary folder.
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../../server/app.js';
import { openDatabase } from '../../server/db.js';

const many = { limit: 10_000 };
export const NO_LIMITS = { everything: many, account: many, wrongPasswords: many, contact: many, explain: many };

/** A very small browser: it keeps its cookie and sends the headers a real one would. */
class Visitor {
  cookie = '';

  constructor(url) {
    this.url = url;
  }

  async send(method, address, body, headers = {}) {
    const response = await fetch(`${this.url}/api/${address}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', Cookie: this.cookie, ...headers },
      body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
    });
    const cookie = response.headers.getSetCookie()[0];
    if (cookie) this.cookie = /^edusetu_session=;/.test(cookie) ? '' : cookie.split(';')[0];
    return { status: response.status, cookie, ...await response.json() };
  }

  get(address, headers) { return this.send('GET', address, undefined, headers); }
  post(address, body = {}, headers = {}) { return this.send('POST', address, body, headers); }
  signUp(username, password = 'long enough 1', progress) { return this.post('signup', { username, password, progress }); }
}

export async function startServer(t, options = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'edusetu-'));
  const file = path.join(folder, 'test.db');
  const errors = [];
  let db;
  let server;

  const site = {
    file,
    errors,
    get db() { return db; },
    visitor: () => new Visitor(site.url),
    async open() {
      db = openDatabase(file);
      server = createApp({ db, limits: NO_LIMITS, log: (error) => errors.push(error), ...options }).listen(0, '127.0.0.1');
      await once(server, 'listening');
      site.url = `http://127.0.0.1:${server.address().port}`;
    },
    async close() {
      server.close();
      server.closeAllConnections();
      await once(server, 'close');
      db.close();
    },
  };
  await site.open();
  t.after(async () => {
    await site.close();
    rmSync(folder, { recursive: true, force: true });
  });
  return site;
}

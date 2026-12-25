// The web server: it serves the site in public/ and a small API for accounts,
// progress, contact messages and (if switched on) AI explanations.
import compression from 'compression';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { cleanProgress, emptyProgress, mergeProgress } from '../public/js/progress.js';
import { languages, lessonKeys, publicDir, quizLength } from './content.js';
import { checkPassword, hashPassword, newRecoveryCode, newToken, quickHash, sameHash, tidyRecoveryCode } from './passwords.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SESSION_LENGTH = 30 * 24 * HOUR;
const COOKIE = 'edusetu_session';
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyui',
  'qwerty123', '11111111', '00000000', 'abcd1234', 'abc12345', 'iloveyou', 'india123', 'edusetu123',
]);

/** Something the visitor can put right. The code tells the page which message to show. */
class Problem extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

// A whole class can share one school connection, so these limits are not tight.
const LIMITS = {
  everything: { windowMs: 5 * MINUTE, limit: 600 },
  account: { windowMs: 15 * MINUTE, limit: 60 },
  wrongPasswords: { windowMs: 15 * MINUTE, limit: 10 },
  contact: { windowMs: HOUR, limit: 10 },
  explain: { windowMs: HOUR, limit: 30 },
};

const text = (value, longest) => (typeof value === 'string' ? value.normalize('NFC').trim().slice(0, longest) : '');
const usernameKey = (value) => text(value, 100).toLowerCase();

function readUsername(value) {
  const username = text(value, 100);
  // Letters of any script are fine: "आशा" is as good a username as "asha".
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N}._-]{2,29}$/u.test(username)) throw new Problem(400, 'username_rule');
  return username;
}

function readNewPassword(value, username) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 200) throw new Problem(400, 'password_rule');
  if (COMMON_PASSWORDS.has(value.toLowerCase()) || value.toLowerCase() === username.toLowerCase()) {
    throw new Problem(400, 'password_common');
  }
  return value;
}

/** Only pages of this site may send changes. Browsers fill in these headers themselves. */
function sameSiteOnly(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const site = req.get('Sec-Fetch-Site');
  const origin = req.get('Origin');
  const ours = site ? site === 'same-origin' : !origin || origin.replace(/^https?:\/\//, '') === req.get('Host');
  if (!ours || !req.is('application/json')) throw new Problem(403, 'bad_request');
  return next();
}

export function createApp({ db, development = false, trustProxy = false, explain = null, limits = {}, log = console.error }) {
  const app = express();
  if (trustProxy) app.set('trust proxy', trustProxy);

  const limiter = (name, options) => rateLimit({
    ...LIMITS[name],
    ...limits[name],
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => next(new Problem(429, 'too_many')),
    ...options,
  });

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  }));
  app.use(compression());

  // ---- Accounts and sessions ----

  const query = {
    userByName: db.prepare('SELECT * FROM users WHERE username_key = ?'),
    addUser: db.prepare(`INSERT INTO users (username, username_key, password, recovery, progress, created_at)
                         VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`),
    setPassword: db.prepare('UPDATE users SET password = ?, recovery = ? WHERE id = ? AND recovery = ?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
    getProgress: db.prepare('SELECT progress FROM users WHERE id = ?').pluck(),
    setProgress: db.prepare('UPDATE users SET progress = ? WHERE id = ?'),
    userBySession: db.prepare(`SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
                               WHERE token_hash = ? AND expires_at > ?`),
    addSession: db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    deleteUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    deleteOldSessions: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    addMessage: db.prepare('INSERT INTO messages (name, reply_to, body, created_at) VALUES (?, ?, ?, ?)'),
  };

  const sessionHash = (req) => {
    const token = req.get('Cookie')?.match(/(?:^|;\s*)edusetu_session=([\w-]{43})(?:;|$)/)?.[1];
    return token ? quickHash(token) : null;
  };
  const currentUser = (req) => {
    const hash = sessionHash(req);
    return hash ? query.userBySession.get(hash, Date.now()) : undefined;
  };
  const loggedIn = (req, res, next) => {
    req.user = currentUser(req);
    next(req.user ? undefined : new Problem(401, 'login_needed'));
  };
  const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' });

  function startSession(req, res, userId) {
    const token = newToken();
    query.deleteOldSessions.run(Date.now());
    query.addSession.run(quickHash(token), userId, Date.now() + SESSION_LENGTH);
    res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_LENGTH });
  }

  /** Joins progress from a browser with what is stored, and stores the result. */
  const joinProgress = db.transaction((userId, incoming) => {
    const merged = mergeProgress(
      JSON.parse(query.getProgress.get(userId)),
      cleanProgress(incoming, lessonKeys, quizLength),
    );
    query.setProgress.run(JSON.stringify(merged), userId);
    return merged;
  });

  // Checked when a username doesn't exist, so that both cases take the same time.
  const nobody = hashPassword(newToken());

  /** While a password was being checked, the account may have been deleted or got a new password. */
  const isCurrent = (user) => query.userByName.get(user.username_key)?.password === user.password;
  async function passwordFits(user, password) {
    const correct = await checkPassword(typeof password === 'string' ? password.slice(0, 200) : '', user?.password ?? await nobody);
    return correct && Boolean(user) && isCurrent(user);
  }

  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(limiter('everything'), sameSiteOnly, express.json({ limit: '64kb' }), (req, res, next) => {
    req.body ??= {};
    next();
  });
  const accountLimit = limiter('account');
  const wrongPasswords = limiter('wrongPasswords', {
    keyGenerator: (req) => req.user?.username_key || usernameKey(req.body.username) || 'nobody',
    skipSuccessfulRequests: true,
  });

  api.get('/health', (req, res) => res.json({ ok: true }));

  api.get('/me', (req, res) => {
    const user = currentUser(req);
    res.json({ user: user ? { username: user.username } : null });
  });

  api.post('/signup', accountLimit, async (req, res) => {
    const username = readUsername(req.body.username);
    const password = readNewPassword(req.body.password, username);
    const recoveryCode = newRecoveryCode();
    const { changes, lastInsertRowid: id } = query.addUser.run(
      username, usernameKey(username), await hashPassword(password), quickHash(tidyRecoveryCode(recoveryCode)),
      JSON.stringify(emptyProgress()), Date.now(),
    );
    if (!changes) throw new Problem(409, 'username_taken');
    startSession(req, res, id);
    res.status(201).json({ user: { username }, recoveryCode, progress: joinProgress(id, req.body.progress) });
  });

  api.post('/login', accountLimit, wrongPasswords, async (req, res) => {
    const user = query.userByName.get(usernameKey(req.body.username));
    if (!await passwordFits(user, req.body.password)) throw new Problem(401, 'bad_login');
    startSession(req, res, user.id);
    res.json({ user: { username: user.username }, progress: joinProgress(user.id, req.body.progress) });
  });

  api.post('/logout', (req, res) => {
    const hash = sessionHash(req);
    if (hash) query.deleteSession.run(hash);
    res.clearCookie(COOKIE, cookieOptions(req)).json({ user: null });
  });

  // There is no email address to send a reset link to, so a recovery code does that job.
  api.post('/recover', accountLimit, wrongPasswords, async (req, res) => {
    const user = query.userByName.get(usernameKey(req.body.username));
    const code = quickHash(tidyRecoveryCode(text(req.body.code, 100)));
    if (!user || !sameHash(code, user.recovery)) throw new Problem(401, 'bad_code');
    const password = await hashPassword(readNewPassword(req.body.password, user.username));
    const recoveryCode = newRecoveryCode();
    const { changes } = query.setPassword.run(password, quickHash(tidyRecoveryCode(recoveryCode)), user.id, code);
    if (!changes) throw new Problem(401, 'bad_code');
    query.deleteUserSessions.run(user.id);
    startSession(req, res, user.id);
    res.json({ user: { username: user.username }, recoveryCode, progress: joinProgress(user.id, req.body.progress) });
  });

  api.put('/progress', loggedIn, (req, res) => {
    res.json({ progress: joinProgress(req.user.id, req.body.progress) });
  });

  api.post('/delete-account', loggedIn, wrongPasswords, async (req, res) => {
    if (!await passwordFits(req.user, req.body.password)) throw new Problem(401, 'bad_password');
    query.deleteUser.run(req.user.id);
    db.pragma('wal_checkpoint(TRUNCATE)'); // Recent changes are in a file of their own. Empty that too.
    res.clearCookie(COOKIE, cookieOptions(req)).json({ user: null });
  });

  // ---- Contact messages and AI explanations ----

  api.post('/contact', limiter('contact'), (req, res) => {
    const message = text(req.body.message, 5000);
    if (message.length < 5 || message.length > 2000) throw new Problem(400, 'message_rule');
    // People can't see the "website" field. Only programs that send spam fill it in.
    if (!req.body.website) query.addMessage.run(text(req.body.name, 80), text(req.body.replyTo, 120), message, Date.now());
    res.status(201).json({ ok: true });
  });

  api.post('/explain', loggedIn, limiter('explain', { keyGenerator: (req) => req.user.username_key }), async (req, res) => {
    const question = text(req.body.question, 300);
    if (!explain) throw new Problem(404, 'ai_off');
    if (!question || !languages.includes(req.body.lang)) throw new Problem(400, 'bad_request');
    try {
      res.json(await explain({ question, lang: req.body.lang }) ?? { answer: null });
    } catch (error) {
      log(`AI explanation failed: ${error.message}`);
      throw new Problem(502, 'ai_failed');
    }
  });

  api.use((req, res, next) => next(new Problem(404, 'not_found')));
  app.use('/api', api);

  // ---- The site itself ----

  // The site asks for this file to find out what this copy can do. On a plain file
  // host the visitor gets public/config.json instead, which says there is no server.
  app.get('/config.json', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ server: true, ai: Boolean(explain) });
  });

  // While you work on the site, pages saved for offline use would hide your changes.
  if (development) {
    app.get('/sw.js', (req, res) => {
      res.type('js').set('Cache-Control', 'no-store').send(`
        self.addEventListener('install', () => self.skipWaiting());
        self.addEventListener('activate', (event) => event.waitUntil((async () => {
          for (const name of await caches.keys()) await caches.delete(name);
          await self.registration.unregister();
        })()));`);
    });
  }

  app.use(express.static(publicDir, {
    setHeaders: (res, file) => {
      const fixed = /\.(webp|png|woff2)$/.test(file);
      res.set('Cache-Control', fixed && !development ? 'public, max-age=2592000' : 'no-cache');
    },
  }));

  const notFoundPage = (res, status) => res.status(status).sendFile('404.html', { root: publicDir });
  app.use((req, res) => notFoundPage(res, 404));

  // Express knows an error handler by its four arguments.
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) log(error);
    if (!req.path.startsWith('/api')) return notFoundPage(res, status);
    const code = error instanceof Problem ? error.code : status < 500 ? 'bad_request' : 'server';
    return res.status(status).json({ error: code });
  });

  return app;
}

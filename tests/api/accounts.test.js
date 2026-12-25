import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { bestScore, emptyProgress, lessonDone, quizTaken } from '../../public/js/progress.js';
import { startServer } from './start.js';

const PASSWORD = 'correct horse 7';
const linear = 'algebra/linear';
const motion = 'physics/motion';

/** The bytes of all database files as text, also those that no query would show. */
function everythingStored(site) {
  const folder = path.dirname(site.file);
  return Buffer.concat(readdirSync(folder).map((name) => readFileSync(path.join(folder, name)))).toString('latin1');
}

// Hashing a password takes about half a second on purpose. Every test has its own
// server and database, so they can run at the same time.
describe('accounts', { concurrency: 4 }, () => {
  test('somebody signs up, logs out and comes back in another browser', async (t) => {
    const site = await startServer(t);
    const phone = site.visitor();
    assert.deepEqual((await phone.get('me')).user, null);

    const guest = lessonDone(emptyProgress(), linear);
    const signup = await phone.signUp('Asha', PASSWORD, guest);
    assert.equal(signup.status, 201);
    assert.deepEqual(signup.user, { username: 'Asha' });
    assert.match(signup.recoveryCode, /^([A-HJ-NP-Z2-9]{5}-){3}[A-HJ-NP-Z2-9]{5}$/);
    assert.deepEqual(signup.progress, guest, 'what was learned as a guest is kept');
    assert.deepEqual((await phone.get('me')).user, { username: 'Asha' });

    const laptop = site.visitor();
    const login = await laptop.post('login', { username: ' aSHA ', password: PASSWORD, progress: quizTaken(emptyProgress(), motion, 2) });
    assert.equal(login.status, 200);
    assert.deepEqual(login.user, { username: 'Asha' });
    assert.deepEqual(Object.keys(login.progress.lessons), [linear, motion], 'progress of both browsers is joined');

    await phone.post('logout');
    assert.equal((await phone.get('me')).user, null);
    assert.deepEqual((await laptop.get('me')).user, { username: 'Asha' }, 'the other browser stays logged in');
  });

  test('a copied cookie is useless after logging out', async (t) => {
    const site = await startServer(t);
    const [asha, thief] = [site.visitor(), site.visitor()];
    await asha.signUp('asha');
    thief.cookie = asha.cookie;
    await asha.post('logout');
    assert.equal((await thief.get('me')).user, null);
    assert.equal((await thief.send('PUT', 'progress', {})).status, 401);
  });

  test('accounts and logins survive a restart', async (t) => {
    const site = await startServer(t);
    const visitor = site.visitor();
    await visitor.signUp('asha', PASSWORD, lessonDone(emptyProgress(), linear));
    await site.close();
    await site.open();
    visitor.url = site.url;
    assert.deepEqual((await visitor.get('me')).user, { username: 'asha' });
    const { progress } = await visitor.send('PUT', 'progress', { progress: emptyProgress() });
    assert.ok(progress.lessons[linear].doneAt);
  });

  test('usernames follow the rules, in any script', async (t) => {
    const site = await startServer(t);
    await Promise.all(['asha', 'आशा', 'அன்பு', 'রিয়া_7', 'a.b-c', 'x'.repeat(30)].map(async (username) => {
      assert.equal((await site.visitor().signUp(username)).status, 201, username);
    }));
    for (const username of ['', 'ab', '_asha', 'asha k', 'a@b.in', '<b>asha</b>', 'x'.repeat(31), 'asha\u202e', null, 7, ['asha'], { $ne: '' }]) {
      const { status, error } = await site.visitor().signUp(username);
      assert.deepEqual([status, error], [400, 'username_rule'], JSON.stringify(username));
    }
    assert.equal((await site.visitor().signUp('ASHA')).error, 'username_taken');
    // The same letters can be stored in two ways. For people it is one name.
    assert.equal((await site.visitor().signUp('José')).status, 201);
    assert.equal((await site.visitor().signUp('Jose\u0301')).error, 'username_taken');
  });

  test('weak passwords are refused', async (t) => {
    const site = await startServer(t);
    const signUp = async (password) => (await site.visitor().signUp('asha-kumari', password)).error;
    for (const password of ['', 'short 1', 'x'.repeat(201), null, 12345678, ['longpassword']]) {
      assert.equal(await signUp(password), 'password_rule', JSON.stringify(password));
    }
    for (const password of ['password', 'PASSWORD123', '12345678', 'Asha-Kumari']) assert.equal(await signUp(password), 'password_common', password);
    assert.equal(site.db.prepare('SELECT count(*) FROM users').pluck().get(), 0);
  });

  test('five people who want the same name at the same moment: one gets it', async (t) => {
    const site = await startServer(t);
    const answers = await Promise.all(Array.from({ length: 5 }, () => site.visitor().signUp('asha')));
    assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 409, 409, 409, 409]);
    assert.equal(site.db.prepare('SELECT count(*) FROM users').pluck().get(), 1);
  });

  test('a wrong password and an unknown username look the same', async (t) => {
    const site = await startServer(t);
    await site.visitor().signUp('asha', PASSWORD);
    const visitor = site.visitor();
    const wrong = await visitor.post('login', { username: 'asha', password: 'wrong horse 7' });
    const unknown = await visitor.post('login', { username: 'nobody', password: PASSWORD });
    assert.deepEqual(wrong, unknown);
    assert.deepEqual([wrong.status, wrong.error, wrong.cookie], [401, 'bad_login', undefined]);
    await Promise.all([{}, { username: 'asha' }, { username: { a: 1 }, password: [] }, { username: "asha' --", password: '' }].map(async (body) => {
      assert.equal((await visitor.post('login', body)).status, 401);
    }));
  });

  test('passwords, recovery codes and cookies are not stored in readable form', async (t) => {
    const site = await startServer(t);
    const visitor = site.visitor();
    const { recoveryCode, cookie } = await visitor.signUp('asha', PASSWORD);
    assert.match(cookie, /; HttpOnly; SameSite=Strict$/);
    const stored = everythingStored(site);
    assert.ok(stored.includes('asha') && stored.includes('scrypt$32768$8$3$'));
    for (const secret of [PASSWORD, recoveryCode, recoveryCode.replaceAll('-', ''), visitor.cookie.split('=')[1]]) assert.ok(!stored.includes(secret));
  });

  test('the cookie is only sent over HTTPS when the site uses it', async (t) => {
    const site = await startServer(t, { trustProxy: 1 });
    const { cookie } = await site.visitor().post('signup', { username: 'asha', password: PASSWORD }, { 'X-Forwarded-Proto': 'https' });
    assert.match(cookie, /; Secure(;|$)/);
  });

  test('a login ends after 30 days', async (t) => {
    const site = await startServer(t);
    const visitor = site.visitor();
    await visitor.signUp('asha');
    const left = site.db.prepare('SELECT expires_at FROM sessions').pluck().get() - Date.now();
    assert.ok(Math.abs(left - 30 * 24 * 60 * 60 * 1000) < 60_000);
    site.db.prepare('UPDATE sessions SET expires_at = ?').run(Date.now() - 1);
    assert.equal((await visitor.get('me')).user, null);
  });

  test('the recovery code replaces a forgotten password, once', async (t) => {
    const site = await startServer(t);
    const [phone, laptop] = [site.visitor(), site.visitor()];
    const { recoveryCode } = await phone.signUp('asha', PASSWORD, lessonDone(emptyProgress(), linear));

    const wrong = await laptop.post('recover', { username: 'asha', code: 'AAAAA-AAAAA-AAAAA-AAAAA', password: 'new horse 88' });
    assert.deepEqual([wrong.status, wrong.error], [401, 'bad_code']);
    assert.equal((await laptop.post('recover', { username: 'asha', code: recoveryCode, password: 'short' })).error, 'password_rule');

    // Copied from paper: small letters, spaces instead of dashes.
    const code = recoveryCode.toLowerCase().replaceAll('-', ' ');
    const recovered = await laptop.post('recover', { username: 'Asha', code, password: 'new horse 88' });
    assert.equal(recovered.status, 200);
    assert.ok(recovered.progress.lessons[linear], 'the progress is still there');
    assert.notEqual(recovered.recoveryCode, recoveryCode);
    assert.deepEqual((await laptop.get('me')).user, { username: 'asha' });
    assert.equal((await phone.get('me')).user, null, 'other browsers are logged out');

    assert.equal((await site.visitor().post('login', { username: 'asha', password: PASSWORD })).status, 401);
    assert.equal((await site.visitor().post('login', { username: 'asha', password: 'new horse 88' })).status, 200);
    assert.equal((await site.visitor().post('recover', { username: 'asha', code, password: 'other horse 9' })).error, 'bad_code');
    assert.equal((await site.visitor().post('recover', { username: 'asha', code: recovered.recoveryCode, password: 'other horse 9' })).status, 200);
  });

  test('an account that changes while a password is being checked stays closed', async (t) => {
    const site = await startServer(t);
    const asha = site.visitor();
    const { recoveryCode } = await asha.signUp('asha', PASSWORD);
    /** Logs in, and changes the database while the server is still busy with the password. */
    const during = async (change) => {
      const visitor = site.visitor();
      const answer = visitor.post('login', { username: 'asha', password: PASSWORD });
      await setTimeout(50);
      change();
      return [(await answer).status, (await visitor.get('me')).user];
    };
    const { password } = site.db.prepare('SELECT password FROM users').get();
    assert.deepEqual(await during(() => site.db.prepare('UPDATE users SET password = ?').run(password.replace(/.{8}$/, 'AAAAAAA='))), [401, null]);
    site.db.prepare('UPDATE users SET password = ?').run(password);
    assert.deepEqual(await during(() => {}), [200, { username: 'asha' }]);

    const tries = await Promise.all([1, 2, 3].map((n) => site.visitor().post('recover', { username: 'asha', code: recoveryCode, password: `new horse ${n}` })));
    assert.deepEqual(tries.map(({ status }) => status).sort(), [200, 401, 401], 'a recovery code works once');

    site.db.prepare('UPDATE users SET password = ?').run(password);
    assert.deepEqual(await during(() => site.db.prepare('DELETE FROM users').run()), [401, null]);
    assert.deepEqual(site.errors, []);
  });

  test('progress from two browsers is joined, and nonsense is dropped', async (t) => {
    const site = await startServer(t);
    const [phone, laptop] = [site.visitor(), site.visitor()];
    await phone.signUp('asha', PASSWORD);
    await laptop.post('login', { username: 'asha', password: PASSWORD });

    await phone.send('PUT', 'progress', { progress: quizTaken(emptyProgress(), linear, 3) });
    const { progress } = await laptop.send('PUT', 'progress', { progress: lessonDone(quizTaken(emptyProgress(), linear, 1), motion) });
    assert.equal(bestScore(progress, linear), 3);
    assert.ok(progress.lessons[motion].doneAt);

    const future = Date.now() + 1e10;
    for (const nonsense of [undefined, null, [], 'x', { lessons: { x: { doneAt: 1 } }, days: { tomorrow: 1 } }, { clearedAt: 'now' }, { extra: 'x'.repeat(1000) }]) {
      const answer = await phone.send('PUT', 'progress', { progress: nonsense });
      assert.deepEqual([answer.status, answer.progress], [200, progress], JSON.stringify(nonsense)?.slice(0, 80));
    }
    const early = await phone.send('PUT', 'progress', { progress: { ...emptyProgress(), clearedAt: future } });
    assert.ok(early.progress.clearedAt <= Date.now(), 'nobody can clear the future');
    assert.equal((await site.visitor().send('PUT', 'progress', { progress })).error, 'login_needed');
  });

  test('deleting an account needs the password and removes everything', async (t) => {
    const site = await startServer(t);
    const [asha, ravi] = [site.visitor(), site.visitor()];
    await asha.signUp('asha-kumari', PASSWORD, lessonDone(emptyProgress(), linear));
    await ravi.signUp('ravi', PASSWORD);

    assert.equal((await site.visitor().post('delete-account', { password: PASSWORD })).error, 'login_needed');
    assert.deepEqual((({ status, error }) => [status, error])(await asha.post('delete-account', { password: 'wrong horse 7' })), [401, 'bad_password']);
    assert.ok((await asha.get('me')).user);

    assert.equal((await asha.post('delete-account', { password: PASSWORD })).status, 200);
    assert.equal(asha.cookie, '');
    assert.deepEqual(site.db.prepare('SELECT username FROM users').pluck().all(), ['ravi']);
    assert.equal(site.db.prepare('SELECT count(*) FROM sessions').pluck().get(), 1);
    assert.ok(!everythingStored(site).includes('asha-kumari'), 'no trace is left in the files');
    assert.equal((await site.visitor().post('login', { username: 'asha-kumari', password: PASSWORD })).status, 401);
    assert.deepEqual((await ravi.get('me')).user, { username: 'ravi' });
    assert.equal((await site.visitor().signUp('asha-kumari')).status, 201, 'the name is free again');
  });
});

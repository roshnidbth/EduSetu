// Everything around the accounts: files, limits, other sites, contact messages and AI answers.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import { describe, test } from 'node:test';
import { promisify } from 'node:util';
import { siteFiles } from '../../scripts/cache-list.js';
import { createExplainer } from '../../server/explain.js';
import { startServer } from './start.js';

/** Sends an address exactly as it is. fetch() would tidy up "/../" first. */
async function raw(site, address) {
  const request = http.get({ host: '127.0.0.1', port: new URL(site.url).port, path: address });
  const [response] = await once(request, 'response');
  let body = '';
  for await (const part of response) body += part;
  return { status: response.statusCode, headers: response.headers, body };
}

describe('requests', { concurrency: 4 }, () => {
  test('private files can\'t be opened, whatever the address looks like', async (t) => {
    const site = await startServer(t);
    const private_ = ['package.json', '.env', '.env.example', 'server/app.js', 'server/db.js', 'data/edusetu.db', 'data/database.db', 'users.json', '.git/config', 'node_modules/express/package.json'];
    const ways = ['/', '/../', '/..%2f', '/%2e%2e/', '/js/../../', '/js/..%5c..%5c', '/js/%2e%2e%2f%2e%2e%2f', '//', '/img/....//....//', '/%2e%2e%5c'];
    for (const file of private_) {
      for (const way of ways) {
        const { status, body } = await raw(site, way + file);
        assert.ok([400, 403, 404].includes(status), `${way}${file}: ${status}`);
        assert.doesNotMatch(body, /"express"|createApp|\[core\]|DATABASE_FILE|SQLite format/, way + file);
      }
    }
  });

  test('a broken address doesn\'t stop the server', async (t) => {
    const site = await startServer(t);
    for (const address of ['/%', '/%E0%A4%A', '/js/%', '/%00', '/api/%', `/${'a'.repeat(5000)}`]) {
      const { status } = await raw(site, address);
      assert.ok(status >= 400 && status < 500, `${address.slice(0, 20)}: ${status}`);
    }
    assert.equal((await raw(site, '/')).status, 200);
    assert.deepEqual(site.errors, []);
  });

  test('a missing page gives a helpful page and the right status', async (t) => {
    const site = await startServer(t);
    for (const address of ['/nothing-here', '/dashboard/index.html', '/js/missing.js']) {
      const { status, headers, body } = await raw(site, address);
      assert.equal(status, 404, address);
      assert.match(headers['content-type'], /^text\/html/);
      assert.match(body, /<main/);
    }
    const api = await raw(site, '/api/missing');
    assert.deepEqual([api.status, JSON.parse(api.body)], [404, { error: 'not_found' }]);
  });

  test('every file that is saved for offline use can be fetched, with the right type', async (t) => {
    const site = await startServer(t);
    const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', txt: 'text/plain' };
    for (const file of siteFiles()) {
      const { status, headers } = await raw(site, `/${file}`);
      assert.equal(status, 200, file);
      assert.ok(headers['content-type'].startsWith(types[file.split('.').pop()]), `${file}: ${headers['content-type']}`);
    }
  });

  test('the pages come with strict security rules', async (t) => {
    const site = await startServer(t);
    const { headers } = await raw(site, '/index.html');
    assert.equal(headers['content-security-policy'], "default-src 'self';object-src 'none';base-uri 'self';form-action 'self';frame-ancestors 'none'");
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['x-powered-by'], undefined);
    assert.equal((await raw(site, '/api/me')).headers['cache-control'], 'no-store');
  });

  test('other websites can\'t send anything in a visitor\'s name', async (t) => {
    const site = await startServer(t);
    const visitor = site.visitor();
    await visitor.signUp('asha');
    const refused = async (headers, body = {}) => assert.equal((await visitor.post('logout', body, headers)).status, 403, JSON.stringify(headers));
    await refused({ 'Sec-Fetch-Site': 'cross-site' });
    await refused({ 'Sec-Fetch-Site': 'same-site' });
    await refused({ 'Sec-Fetch-Site': '', Origin: 'https://example.com' });
    await refused({ 'Sec-Fetch-Site': '', Origin: 'null' });
    // This is what an ordinary HTML form on another site could send.
    await refused({ 'Content-Type': 'text/plain' }, '{}');
    await refused({ 'Content-Type': 'application/x-www-form-urlencoded' }, 'a=1');
    assert.ok((await visitor.get('me')).user, 'still logged in');
    assert.equal((await visitor.post('logout', {}, { 'Sec-Fetch-Site': '', Origin: site.url })).status, 200);
  });

  test('broken or huge messages get an answer, not a crash', async (t) => {
    const site = await startServer(t);
    const visitor = site.visitor();
    for (const body of ['{', '"text"', 'null', '7', '']) assert.ok((await visitor.post('login', body)).status < 500, body);
    const huge = await visitor.post('contact', { message: 'x'.repeat(100_000) });
    assert.deepEqual([huge.status, huge.error], [413, 'bad_request']);
    assert.deepEqual(site.errors, []);
  });

  test('ten wrong passwords lock one account for a while, not the others', async (t) => {
    const site = await startServer(t, { limits: { everything: { limit: 1000 }, account: { limit: 1000 } } });
    const right = { username: 'asha', password: 'long enough 1' };
    await Promise.all([site.visitor().signUp('asha'), site.visitor().signUp('ravi')]);
    const guess = () => site.visitor().post('login', { username: 'Asha', password: 'wrong guess 1' });

    await Promise.all(Array.from({ length: 9 }, guess));
    assert.equal((await site.visitor().post('login', right)).status, 200, 'nine mistakes are allowed');
    assert.equal((await guess()).status, 401, 'the right password did not count as a mistake');
    const locked = await site.visitor().post('login', right);
    assert.deepEqual([locked.status, locked.error], [429, 'too_many']);
    assert.equal((await site.visitor().post('login', { ...right, username: 'ravi' })).status, 200);
  });

  test('messages from the contact page are kept, spam is not', async (t) => {
    const site = await startServer(t, { limits: { contact: { limit: 6 } } });
    const visitor = site.visitor();
    const message = 'The second lesson has a mistake: <b>5 × 3 = 16</b>';
    assert.equal((await visitor.post('contact', { name: ' Asha ', replyTo: 'asha@example.com', message })).status, 201);
    assert.equal((await visitor.post('contact', { message: 'Bell \u0007 and \u001b[31mred\nsecond line' })).status, 201);
    assert.equal((await visitor.post('contact', { message: 'Buy my watches!', website: 'http://spam.example' })).status, 201);
    for (const wrong of ['', 'hm', 'x'.repeat(2001), null]) assert.equal((await visitor.post('contact', { message: wrong })).status, wrong === null ? 429 : 400);

    const stored = site.db.prepare('SELECT name, reply_to, body FROM messages').all();
    assert.equal(stored.length, 2);
    assert.deepEqual(stored[0], { name: 'Asha', reply_to: 'asha@example.com', body: message });

    const { stdout } = await promisify(execFile)(process.execPath, ['server/messages.js'], { env: { ...process.env, DATABASE_FILE: site.file } });
    assert.match(stdout, /Asha\nReply to: asha@example\.com\nThe second lesson/);
    assert.match(stdout, /Bell {2}and \[31mred\nsecond line/);
    assert.ok(!stdout.includes('\u001b') && !stdout.includes('watches'));
  });

  test('the page can find out what this copy of the site can do', async (t) => {
    const plain = await startServer(t);
    assert.deepEqual(JSON.parse((await raw(plain, '/config.json')).body), { server: true, ai: false });
    const withAi = await startServer(t, { explain: async () => null });
    assert.deepEqual(JSON.parse((await raw(withAi, '/config.json')).body), { server: true, ai: true });
  });
});

describe('AI explanations, with a made-up AI server', { concurrency: 4 }, () => {
  /** Pretends to be an AI server. reply(request, response) decides what it says. */
  async function aiServer(t, reply, timeout = 20_000) {
    const asked = [];
    const server = http.createServer(async (request, response) => {
      let body = '';
      for await (const part of request) body += part;
      asked.push({ url: request.url, key: request.headers.authorization, text: body, ...JSON.parse(body) });
      reply(response);
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { server.close(); server.closeAllConnections(); });
    const explain = createExplainer({ baseUrl: `http://127.0.0.1:${server.address().port}/v1`, model: 'test-model', apiKey: 'test-key', timeout });
    return { asked, explain };
  }
  const says = (content) => (response) => response.setHeader('Content-Type', 'application/json').end(JSON.stringify({ choices: [{ message: { content } }] }));

  test('the AI gets the question and the lesson, but not who is asking', async (t) => {
    const { asked, explain } = await aiServer(t, says('  Kinetic energy is the energy of moving things.  '));
    const site = await startServer(t, { explain });
    const visitor = site.visitor();
    assert.equal((await visitor.post('explain', { question: 'what is kinetic energy', lang: 'en' })).error, 'login_needed');
    await visitor.signUp('secret-asha');

    const { status, answer, lessons } = await visitor.post('explain', { question: 'what is kinetic energy', lang: 'en' });
    assert.deepEqual([status, answer, lessons[0]], [200, 'Kinetic energy is the energy of moving things.', 'physics/energy']);
    assert.equal(asked.length, 1);
    const [{ url, key, model, messages, text }] = asked;
    assert.deepEqual([url, key, model], ['/v1/chat/completions', 'Bearer test-key', 'test-model']);
    assert.match(messages[0].content, /Answer in English[^]*kinetic energy: ½mv²/);
    assert.deepEqual(messages[1], { role: 'user', content: 'what is kinetic energy' });
    assert.ok(!text.includes('secret-asha'));

    await visitor.post('explain', { question: 'गतिज ऊर्जा क्या है', lang: 'hi' });
    assert.match(asked[1].messages[0].content, /Answer in Hindi[^]*ऊर्जा/);
  });

  test('questions that the lessons don\'t cover never reach the AI', async (t) => {
    const { asked, explain } = await aiServer(t, says('Paris'));
    const site = await startServer(t, { explain });
    const visitor = site.visitor();
    await visitor.signUp('asha');
    assert.equal((await visitor.post('explain', { question: 'who won the cricket world cup', lang: 'en' })).answer, null);
    assert.equal((await visitor.post('explain', { question: '', lang: 'en' })).error, 'bad_request');
    assert.equal((await visitor.post('explain', { question: 'what is speed', lang: 'xx' })).error, 'bad_request');
    assert.equal(asked.length, 0);
  });

  test('when the AI server fails, the visitor gets a clear message', async (t) => {
    const failures = {
      'an error': (response) => response.writeHead(500).end('{}'),
      'no answer': says(''),
      'something else': (response) => response.end('<html>'),
      'silence': () => {},
    };
    await Promise.all(Object.entries(failures).map(async ([name, reply]) => {
      const { explain } = await aiServer(t, reply, name === 'silence' ? 300 : undefined);
      const site = await startServer(t, { explain });
      const visitor = site.visitor();
      await visitor.signUp('asha');
      const { status, error } = await visitor.post('explain', { question: 'what is speed', lang: 'en' });
      assert.deepEqual([status, error], [502, 'ai_failed'], name);
      assert.equal(site.errors.length, 1);
      assert.ok(!site.errors[0].includes('test-key'));
    }));
  });

  test('it is off unless it is switched on, and it has a limit', async (t) => {
    const off = await startServer(t);
    const visitor = off.visitor();
    await visitor.signUp('asha');
    assert.deepEqual((({ status, error }) => [status, error])(await visitor.post('explain', { question: 'what is speed', lang: 'en' })), [404, 'ai_off']);

    const { asked, explain } = await aiServer(t, says('Yes.'));
    const site = await startServer(t, { explain, limits: { explain: { limit: 2 } } });
    const ravi = site.visitor();
    await ravi.signUp('ravi');
    const answers = [];
    for (let i = 0; i < 3; i += 1) answers.push((await ravi.post('explain', { question: 'what is speed', lang: 'en' })).status);
    assert.deepEqual([answers, asked.length], [[200, 200, 429], 2]);
  });
});

// The site without the internet, and on a plain file host without a server of its own.
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApp } from '../../server/app.js';
import { publicDir } from '../../server/content.js';
import { openDatabase } from '../../server/db.js';
import { expect, lesson, link, signUp, siteText, takeQuiz, test } from './visitor.js';

test.use({
  serviceWorkers: 'allow',
  // For the test with a school's own network: another name for this computer.
  launchOptions: { args: ['--host-resolver-rules=MAP school.test localhost'] },
});
test.beforeEach(({ page }) => page.expectErrors()); // The browser reports every file it can't reach.

/** A server that belongs to one test, so that the test can switch it off. */
async function ownServer(app) {
  const server = app.listen(0, 'localhost');
  await once(server, 'listening');
  return {
    url: `http://localhost:${server.address().port}`,
    stop: async () => {
      server.close();
      server.closeAllConnections();
      await once(server, 'close');
    },
  };
}
const site = () => createApp({ db: openDatabase(':memory:') });
const offlineState = (page) => page.locator('#offline-state');
const READY = 'All lessons are saved on this device.';
const CANT = 'This browser can\'t save the lessons for offline use.';

test('after one visit, everything works without the internet', async ({ page }) => {
  const { url, stop } = await ownServer(site());
  await page.goto(url);
  await expect(offlineState(page)).toHaveText(READY);
  await stop();

  // This lesson was never opened before, and neither was this language.
  const consumer = lesson('economics/consumer', 'ta');
  await page.goto(`${url}/${link(consumer)}&lang=ta`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(consumer.title);
  await takeQuiz(page, consumer);
  await page.goto(`${url}/progress.html?lang=en`);
  await expect(page.locator('.banner')).toContainText('1 of 15 lessons done');

  await page.goto(`${url}/courses.html`);
  const pictures = await page.locator('main img').evaluateAll((images) => images.map((image) => image.complete && image.naturalWidth));
  expect(pictures).toEqual([800, 800, 800]);
  await page.locator('#helper-open').click();
  await page.locator('#helper-input').fill('what is inertia');
  await page.keyboard.press('Enter');
  await expect(page.locator('#helper .from-helper').last()).toContainText('Newton\'s laws of motion');

  for (const file of ['', 'about.html', 'activities.html', 'contact.html', 'privacy.html', 'login.html', 'signup.html']) {
    await page.goto(`${url}/${file}`);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('#header .logo')).toBeVisible();
  }
  await page.goto(`${url}/no-such-page.html`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page doesn\'t exist');
});

test('a newer version is offered, and used after a click', async ({ page }) => {
  let updated = false;
  const app = express();
  app.get('/content/en/site.json', (req, res, next) => {
    if (!updated) return next();
    const text = siteText('en');
    return res.json({ ...text, home: { ...text.home, title: 'The new version' } });
  });
  app.get('/sw.js', (req, res, next) => {
    if (!updated) return next();
    const worker = readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
    return res.type('js').send(worker.replace(/const VERSION = '.*'/, 'const VERSION = \'newer\''));
  });
  app.use(site());
  const { url, stop } = await ownServer(app);

  await page.goto(url);
  await expect(offlineState(page)).toHaveText(READY);
  updated = true;
  await page.reload();
  await expect(page.locator('#status')).toContainText('A newer version of this site is ready.');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(siteText('en').home.title);
  await page.getByRole('button', { name: 'Update now' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The new version');
  expect(await page.evaluate(() => caches.keys())).toEqual(['edusetu-newer']);
  await stop();
});

test('on a weak connection, the next visit carries on where the first one stopped', async ({ page }) => {
  let broken = true;
  const saved = [];
  const app = express();
  // The page is in English, so only the service worker asks for the other languages.
  app.use('/content/te', (req, res, next) => (broken ? res.sendStatus(503) : next()));
  app.use(['/content/hi', '/content/bn', '/content/ta'], (req, res, next) => {
    saved.push(req.originalUrl);
    setTimeout(next, 300); // These are still on their way when the others fail.
  });
  app.use(site());
  const { url, stop } = await ownServer(app);
  await page.goto(url);
  await expect(offlineState(page)).toHaveText('Not everything could be saved yet. The next page you open will try again.');
  expect(saved.length, 'a file that fails doesn\'t stop the others').toBe(12);
  broken = false;
  await page.reload();
  await expect(offlineState(page)).toHaveText(READY);
  expect(saved.length, 'no file is fetched twice').toBe(12);
  expect(new Set(saved).size).toBe(12);
  await stop();
});

test('a browser that refuses to save the site says so', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.serviceWorker.register = () => Promise.reject(new DOMException('Not allowed', 'SecurityError'));
  });
  await page.goto('index.html');
  await expect(offlineState(page)).toHaveText(CANT);
});

test('without https, as on a school\'s own network, lessons and accounts work', async ({ page }) => {
  const { url, stop } = await ownServer(site());
  const school = url.replace('localhost', 'school.test');
  await page.goto(school);
  expect(await page.evaluate(() => isSecureContext)).toBe(false);
  await expect(offlineState(page)).toHaveText(CANT);

  const variables = lesson('algebra/variables');
  await page.goto(`${school}/${link(variables)}`);
  await takeQuiz(page, variables);
  await signUp(page, 'asha', `${school}/signup.html`);
  await page.goto(`${school}/progress.html`);
  await expect(page.locator('.banner')).toContainText('Welcome back, asha!');
  await expect(page.locator('.banner')).toContainText('1 of 15 lessons done');
  await expect(page.locator('main')).toContainText('Your progress is saved in your account.');
  await stop();
});

test('it also works on a plain file host, in a folder', async ({ page }) => {
  const app = express();
  app.use('/EduSetu', express.static(publicDir));
  const { url, stop } = await ownServer(app);
  const linear = lesson('algebra/linear');

  await page.goto(`${url}/EduSetu/`);
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Start learning' }).click();
  await page.getByRole('link', { name: /^Linear equations/ }).click();
  await takeQuiz(page, linear);
  await page.getByRole('link', { name: 'My progress' }).click();
  await expect(page.locator('.banner')).toContainText('1 of 15');
  await expect(page.locator('.saving')).toContainText('This copy of the site has no accounts.');
  await expect(page.getByRole('link', { name: 'Create an account' })).toHaveCount(0);

  await page.goto(`${url}/EduSetu/signup.html`);
  await expect(page.locator('#account')).toContainText('This copy of the site has no accounts.');
  await page.goto(`${url}/EduSetu/contact.html`);
  await expect(page.getByRole('link', { name: 'Write on GitHub' })).toBeVisible();

  await page.goto(`${url}/EduSetu/`);
  await expect(offlineState(page)).toHaveText(READY);
  await stop();
  await page.goto(`${url}/EduSetu/${link(lesson('physics/waves'))}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waves and sound');
});

import { courses, expect, lesson, link, newName, signUp, siteText, test } from './visitor.js';

async function ask(page, question) {
  if (!await page.locator('#helper').isVisible()) await page.locator('#helper-open').click();
  await page.locator('#helper-input').fill(question);
  await page.keyboard.press('Enter');
}
const last = (page) => page.locator('#helper .chat li.from-helper').last();

test('it answers from the lessons, and the chat stays open for reading on', async ({ page }) => {
  await page.goto('/');
  await ask(page, 'why does a straw look bent in water?');
  await expect(last(page)).toContainText('From the lesson “Light and optics”');
  await last(page).getByRole('link', { name: 'From the lesson “Light and optics”' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Light and optics');
  await page.locator('#helper-open').click();
  await expect(page.locator('#helper .from-you')).toContainText('why does a straw look bent in water?');

  await ask(page, 'who won the football match yesterday');
  await expect(last(page)).toContainText('I couldn\'t find that in the lessons.');
  await expect(last(page).getByRole('link')).toHaveText(courses('en').map(({ title }) => title));
  await page.getByRole('button', { name: 'Clear the chat' }).click();
  await expect(page.locator('#helper .chat li')).toHaveCount(1);
});

test('it solves equations step by step', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '2x + 3 = 11' }).click();
  await expect(last(page).locator('.steps li').last()).toHaveText('Check: with x = 4, both sides become 11.');
  await ask(page, 'x² − 5x + 6 = 0');
  await expect(last(page)).toContainText('x = 2 or x = 3');
});

test('it follows short requests', async ({ page }) => {
  await page.goto('/');
  await ask(page, 'bigger text');
  await expect(page.locator('html')).toHaveAttribute('data-size', '1');
  await ask(page, 'dark mode');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await ask(page, 'next lesson');
  await expect(last(page)).toHaveText('There is no next lesson here.');
  await ask(page, 'open light and optics');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Light and optics');
});

test('it works in the language of the page', async ({ page }) => {
  const hi = siteText('hi');
  await page.goto('/?lang=hi');
  await ask(page, 'घर्षण क्या है');
  await expect(last(page)).toContainText(lesson('physics/newton', 'hi').title);
  await ask(page, hi.commands.dark[0]);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('what somebody types is shown as text, never as HTML', async ({ page }) => {
  await page.goto('/');
  await ask(page, '<img src=x onerror="document.title=1"> <b>speed</b>');
  await expect(page.locator('#helper .from-you')).toContainText('<img src=x');
  await expect(page.locator('#helper .from-you img, #helper .from-you b')).toHaveCount(0);
});

test('the AI button is only there for people who are logged in', async ({ page }) => {
  await page.goto('/');
  await ask(page, 'what is friction');
  await expect(last(page)).toContainText('Friction');
  await expect(page.getByRole('button', { name: 'Ask AI to explain more' })).toHaveCount(0);

  await signUp(page, newName());
  await page.goto('/');
  await ask(page, 'what is friction');
  await last(page).getByRole('button', { name: 'Ask AI to explain more' }).click();
  await expect(last(page)).toContainText('A made-up explanation of “what is friction”.');
  await expect(last(page)).toContainText('Written by AI. It can be wrong');
});

/** Browsers for tests have no voices and no microphone, so these stand in for them. */
function pretendSpeech({ voices, hears, pace = 10 }) {
  window.spoken = [];
  const queue = [];
  const speech = {
    getVoices: () => voices.map((lang) => ({ lang, name: lang, localService: true })),
    addEventListener: () => {},
    speak: (utterance) => {
      window.spoken.push({ text: utterance.text, lang: utterance.lang, rate: utterance.rate, marked: document.querySelector('.speaking')?.textContent });
      queue.push(setTimeout(() => utterance.onend(), pace));
    },
    cancel: () => queue.splice(0).forEach(clearTimeout),
  };
  Object.defineProperty(window, 'speechSynthesis', { value: speech });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.SpeechRecognition = class {
    start() {
      setTimeout(() => {
        if (hears) this.onresult({ results: [[{ transcript: hears }]] });
        else this.onerror({ error: 'not-allowed' });
        this.onend();
      }, 10);
    }
  };
}

test('questions can be asked by voice', async ({ page }) => {
  await page.addInitScript(pretendSpeech, { voices: ['en-IN'], hears: 'open linear equations' });
  await page.goto('/');
  await page.locator('#helper-open').click();
  await page.getByRole('button', { name: 'Speak your question' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Linear equations');
});

test('a blocked microphone is explained', async ({ page }) => {
  await page.addInitScript(pretendSpeech, { voices: ['en-IN'], hears: null });
  await page.goto('/');
  await page.locator('#helper-open').click();
  await page.getByRole('button', { name: 'Speak your question' }).click();
  await expect(page.locator('.helper-note')).toHaveText('The microphone is blocked. You can allow it in your browser\'s settings.');
});

test('a whole lesson is read aloud in order, with the current part marked', async ({ page }) => {
  await page.addInitScript(pretendSpeech, { voices: ['en-US', 'en-IN'] });
  await page.goto(link(lesson('algebra/quadratic')));
  await page.locator('#listen').click();
  await expect(page.locator('#reading-bar')).toBeVisible();
  await expect(page.locator('#reading-bar')).toBeHidden();
  await expect(page.locator('.speaking')).toHaveCount(0);

  const spoken = await page.evaluate(() => window.spoken);
  const all = spoken.map(({ text }) => text).join(' ');
  expect(spoken[0]).toMatchObject({ text: 'Quadratic equations', lang: 'en-IN', rate: 1, marked: 'Quadratic equations' });
  expect(all).toContain('squared');
  expect(all).not.toMatch(/[²−√*]|Quick quiz|Mark as done/);
  const { points } = lesson('algebra/quadratic');
  expect(all.indexOf('Worked example')).toBeLessThan(all.lastIndexOf('Remember'));
  expect(spoken.at(-1).marked).toBe(points.at(-1).replaceAll('**', ''));
});

test('reading can be paused, carried on and stopped', async ({ page }) => {
  await page.addInitScript(pretendSpeech, { voices: ['en-IN'], pace: 300 });
  await page.goto(link(lesson('physics/motion')));
  const count = () => page.evaluate(() => window.spoken.length);
  await page.locator('#listen').click();
  await page.getByRole('button', { name: 'Pause' }).click();
  const paused = await count();
  await page.waitForTimeout(500);
  expect(await count()).toBe(paused);
  await page.getByRole('button', { name: 'Carry on' }).click();
  await expect.poll(count).toBeGreaterThan(paused);
  const [before, after] = await page.evaluate((n) => [window.spoken[n - 1].text, window.spoken[n].text], paused);
  expect(after).toBe(before);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('#reading-bar')).toBeHidden();
  const stopped = await count();
  await page.waitForTimeout(500);
  expect(await count()).toBe(stopped);
});

test('a device without a voice for the language says so', async ({ page }) => {
  await page.addInitScript(pretendSpeech, { voices: ['en-US', 'hi-IN'] });
  await page.goto(`${link(lesson('physics/motion'))}&lang=te`);
  await page.locator('#listen').click();
  await expect(page.locator('#reading-bar')).toContainText(siteText('te').lesson.noVoice);
  expect(await page.evaluate(() => window.spoken)).toEqual([]);
});

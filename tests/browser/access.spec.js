// Can everybody use it? Automatic checks with axe, the keyboard alone, small screens and big text.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, languages, lesson, link, takeQuiz, test } from './visitor.js';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const linear = lesson('algebra/linear');
const PAGES = ['index.html', 'courses.html', link(linear), 'progress.html', 'activities.html', 'about.html', 'privacy.html', 'contact.html', 'login.html', 'signup.html', 'recover.html', 'no-such-page'];

/** Settings and some progress, as if the visitor had been here before. */
async function returningVisitor(page, settings) {
  const now = Date.now();
  await page.addInitScript(({ settings: chosen, progress }) => {
    localStorage.setItem('edusetu.settings', JSON.stringify(chosen));
    localStorage.setItem('edusetu.progress', JSON.stringify(progress));
  }, {
    settings,
    progress: {
      clearedAt: 0,
      lessons: { 'algebra/variables': { openedAt: now, doneAt: now, scores: { 3: now } }, 'physics/motion': { openedAt: now } },
      days: { [new Date(now).toLocaleDateString('en-CA')]: now },
    },
  });
}
async function open(page, address) {
  if (address === 'no-such-page') page.expectErrors(); // The browser reports the 404.
  await page.goto(address);
  await expect(page.locator('#helper-open')).toBeAttached();
}
async function expectNoProblems(page, where) {
  await page.evaluate(axe);
  const problems = await page.evaluate(async () => {
    const { violations } = await window.axe.run(document, { resultTypes: ['violations'] });
    return violations.map(({ id, help, nodes }) => `${id} (${help}): ${nodes.slice(0, 3).map((node) => node.target.join(' ')).join(', ')}`);
  });
  expect(problems, where).toEqual([]);
}

for (const [name, settings] of Object.entries({
  'light colours': { lang: 'en', theme: 'light' },
  'dark colours': { lang: 'en', theme: 'dark' },
  'high contrast': { lang: 'en', theme: 'contrast' },
  'Hindi, big text': { lang: 'hi', theme: 'light', size: 3, spacing: true },
})) {
  test(`axe finds no problems on any page: ${name}`, async ({ page }) => {
    await returningVisitor(page, settings);
    for (const address of PAGES) {
      await open(page, address);
      await expectNoProblems(page, address);
    }
  });

  test(`axe finds no problems in what opens on a page: ${name}`, async ({ page }) => {
    await returningVisitor(page, settings);
    await open(page, link(linear));
    await takeQuiz(page, linear, 1);
    await expectNoProblems(page, 'checked quiz');
    await page.locator('#helper-open').click();
    for (const question of ['2x + 3 = 11', 'friction']) {
      await page.locator('#helper-input').fill(question);
      await page.keyboard.press('Enter');
    }
    await expectNoProblems(page, 'study helper');
    await page.keyboard.press('Escape');
    await page.locator('#settings-open').click();
    await expectNoProblems(page, 'settings');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 375, height: 700 });
    await page.locator('.menu-button').click();
    await expectNoProblems(page, 'menu on a phone');
    await open(page, 'progress.html');
    await page.locator('#clear').click();
    await expectNoProblems(page, 'question before clearing');
  });
}

test('a lesson can be done with the keyboard alone', async ({ page }) => {
  await open(page, link(linear));
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await expect(page.locator('.skip')).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();

  const reach = async (target) => {
    for (let i = 0; i < 40; i += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`The Tab key never reached ${target}`);
  };
  const slider = page.getByRole('slider');
  await reach(slider);
  await slider.press('Home');
  const start = Number(await slider.inputValue());
  for (let i = start; i < 4; i += 1) await slider.press('ArrowRight');
  await expect(page.locator('.figure-message')).toContainText('Balanced!');

  for (const [number, question] of linear.quiz.entries()) {
    const right = page.locator(`[name="question-${number}"][value="${question.right}"]`);
    const first = page.locator(`[name="question-${number}"]`).first();
    await reach(first);
    await page.keyboard.press('Space');
    while (!await right.isChecked()) await page.keyboard.press('ArrowDown');
    await expect(right).toBeFocused();
  }
  await reach(page.getByRole('button', { name: 'Check my answers' }));
  await page.keyboard.press('Enter');
  await expect(page.locator('#quiz-result')).toBeFocused();
  await expect(page.locator('#quiz-result')).toContainText('You got 3 of 3.');
});

test('windows open and close with the keyboard, and give the focus back', async ({ page }) => {
  await open(page, 'index.html');
  await page.locator('#settings-open').focus();
  await page.keyboard.press('Enter');
  const settings = page.locator('#settings');
  await expect(settings).toBeVisible();
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    // The browser's own buttons come after the last one in the window.
    const place = await page.evaluate(() => document.activeElement === document.body || document.querySelector('#settings').contains(document.activeElement));
    expect(place, 'the focus stays in the window').toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(page.locator('#settings-open')).toBeFocused();

  await page.locator('#helper-open').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#helper-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#helper')).toBeHidden();
  await expect(page.locator('#helper-open')).toBeFocused();
});

test('the menu on a phone opens and closes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await open(page, 'index.html');
  const button = page.getByRole('button', { name: 'Menu' });
  await expect(page.locator('#menu')).toBeHidden();
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#menu').getByRole('link', { name: 'Activities' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Activities to try at home');
});

test('nothing moves for people who asked for less movement', async ({ page }) => {
  await returningVisitor(page, { lang: 'en', calm: true });
  await open(page, 'index.html');
  await expect(page.locator('html')).toHaveAttribute('data-calm', '');
  const moving = await page.evaluate(() => document.getAnimations().filter((animation) => animation.effect.getComputedTiming().duration > 1).length);
  expect(moving).toBe(0);
});

for (const lang of languages) {
  test(`${lang}: pages fit on small screens and with big text`, async ({ page }) => {
    await returningVisitor(page, { lang });
    for (const address of PAGES) {
      await open(page, address);
      await expect(page.locator('html')).not.toHaveClass(/translating/);
      await page.evaluate(() => document.fonts.ready);
      for (const [width, size] of [[320, 0], [360, 3], [768, 2], [1280, 3]]) {
        await page.setViewportSize({ width, height: 740 });
        const problems = await page.evaluate((chosen) => {
          const root = document.documentElement;
          root.dataset.size = chosen;
          root.toggleAttribute('data-spacing', chosen > 0);
          window.dispatchEvent(new Event('resize'));
          const found = [];
          if (root.scrollWidth > root.clientWidth) {
            const wide = [...document.querySelectorAll('body *')].filter((element) => element.getBoundingClientRect().right > root.clientWidth + 1 && !element.closest('svg'));
            found.push(`${root.scrollWidth - root.clientWidth}px too wide: ${wide.slice(0, 3).map((element) => `${element.tagName}.${element.className}`)}`);
          }
          const title = document.querySelector('h1').firstChild;
          for (const { 0: word, index } of title.data.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(title, index);
            range.setEnd(title, index + word.length);
            if (new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1) found.push(`"${word}" is broken into two lines`);
          }
          return found;
        }, size);
        expect(problems, `${address}, ${width}px wide, text size ${size}`).toEqual([]);
      }
    }
  });
}

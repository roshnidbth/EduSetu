import { expect, languages, lesson, link, siteText, test } from './visitor.js';

const html = (page) => page.locator('html');

test('the language can be changed on every page and is remembered', async ({ page }) => {
  const [hi, bn] = [siteText('hi'), siteText('bn')];
  await page.goto('/');
  await page.locator('#language-hi').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(hi.home.title);
  await expect(html(page)).toHaveAttribute('lang', 'hi');
  await expect(page.locator('#language-hi')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#language-hi')).toBeFocused();

  await page.locator('#start').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(hi.courses.title);
  await expect(page).toHaveTitle(hi.courses.page);
  await page.locator('#language').selectOption('bn');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(bn.courses.title);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(bn.courses.title);
});

test('a link can choose the language, and the visitor can still change it', async ({ page }) => {
  await page.goto('courses.html?lang=ta');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(siteText('ta').courses.title);
  await expect(page).toHaveURL(/courses\.html$/);
  await page.locator('#language').selectOption('en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Courses');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Courses');
  await page.goto('courses.html?lang=xx');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Courses');
});

for (const [locale, lang] of [['te-IN', 'te'], ['bn-BD', 'bn'], ['fr-FR', 'en']]) {
  test(`the first visit with a ${locale} browser is in ${lang}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ locale, baseURL, serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(siteText(lang).home.title);
    await context.close();
  });
}

test('changing the language in the middle of a lesson keeps answers and pictures', async ({ page }) => {
  await page.goto(link(lesson('algebra/linear')));
  await page.getByRole('slider').fill('6');
  await page.locator('[name="question-1"][value="2"]').check();
  const order = () => page.locator('[name="question-1"]').evaluateAll((inputs) => inputs.map((input) => input.value));
  const before = await order();
  await page.locator('#language').selectOption('te');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(lesson('algebra/linear', 'te').title);
  await expect(page.getByRole('slider')).toHaveValue('6');
  await expect(page.locator('[name="question-1"][value="2"]')).toBeChecked();
  expect(await order()).toEqual(before);
});

test('text size, colours and spacing change the page and are there again on the next one', async ({ page }) => {
  await page.goto('/');
  const style = () => page.locator('p.lead').evaluate((element) => {
    const { fontSize, letterSpacing, color } = getComputedStyle(element);
    return { fontSize: parseFloat(fontSize), letterSpacing, color, background: getComputedStyle(document.body).backgroundColor };
  });
  const start = await style();
  await page.locator('#settings-open').click();
  const settings = page.getByRole('dialog', { name: 'Reading and display' });
  await settings.getByText('Largest').click();
  await settings.getByText('High contrast').click();
  await settings.getByText('More space between letters and lines').click();
  await settings.getByRole('button', { name: 'Close' }).click();
  const changed = await style();
  expect(changed.fontSize).toBeCloseTo(start.fontSize * 1.625, 0);
  expect(changed.letterSpacing).not.toBe(start.letterSpacing);
  expect([changed.color, changed.background]).not.toEqual([start.color, start.background]);

  await page.goto('about.html');
  await expect(html(page)).toHaveAttribute('data-theme', 'contrast');
  await expect(html(page)).toHaveAttribute('data-size', '3');
  await page.locator('#settings-open').click();
  await expect(settings.getByRole('radio', { name: 'Largest' })).toBeChecked();
  await settings.getByRole('button', { name: 'Back to the start settings' }).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'auto');
  await expect(html(page)).not.toHaveAttribute('data-spacing');
});

test('two open tabs stay alike', async ({ page, context }) => {
  await page.goto('/');
  const other = await context.newPage();
  await other.goto('/');
  await other.locator('#fit-controls').getByText('Dark').click();
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await other.locator('#language-hi').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(siteText('hi').home.title);
});

for (const lang of languages.filter((other) => other !== 'en')) {
  test(`${lang}: no page has English left on it`, async ({ page }) => {
    for (const file of ['index', 'courses', 'progress', 'activities', 'about', 'contact', 'privacy', 'login', 'signup', 'recover']) {
      await page.goto(`${file}.html?lang=${lang}`);
      await expect(html(page)).not.toHaveClass(/translating/);
      await expect(page.locator('.translated')).toBeVisible();
      const english = await page.locator('main').evaluate((main) => {
        const text = (main.innerText.match(/\b[a-z]{4,} [a-z]{3,}\b/gi) ?? []);
        return text.filter((words) => !/EduSetu|GitHub/i.test(words));
      });
      expect(english, file).toEqual([]);
    }
  });
}

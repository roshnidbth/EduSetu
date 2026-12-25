import { expect, languages, lesson, lessons, link, takeQuiz, test } from './visitor.js';

test('a guest learns a lesson and sees it in their progress', async ({ page }) => {
  const linear = lesson('algebra/linear');
  await page.goto('/');
  await page.getByRole('link', { name: 'Start learning' }).click();
  await page.getByRole('link', { name: /^Linear equations/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Linear equations');

  const slider = page.getByRole('slider');
  await slider.fill('1');
  await expect(page.locator('.figure-message')).toContainText('too light');
  await slider.fill('4');
  await expect(page.locator('.figure-message')).toHaveText('Left side: 2 × 4 + 3 = 11. Balanced! So x = 4.');

  await takeQuiz(page, linear);
  await expect(page.locator('#quiz-result')).toHaveText('You got 3 of 3. Lesson finished!');
  await expect(page.locator('#lesson-end .finished')).toBeVisible();

  await page.locator('#next-lesson').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quadratic equations');

  await page.getByRole('link', { name: 'My progress' }).click();
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page.locator('.banner')).toContainText('1 of 15 lessons done');
    await expect(page.locator('.streak-count')).toHaveText('1 day in a row');
    await expect(page.locator('.day.active')).toHaveCount(1);
    await expect(page.locator('.activity li')).toHaveCount(2);
    await expect(page.locator('.activity')).toContainText('Quiz: 3 of 3');
  }
  await page.goto('/');
  await expect(page.locator('#start')).toHaveText('Continue: Quadratic equations');
});

test('a quiz with one right answer explains the mistakes and can be tried again', async ({ page }) => {
  const motion = lesson('physics/motion');
  await page.goto(link(motion));
  await page.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.getByRole('alert')).toHaveText('Please answer every question first.');

  await takeQuiz(page, motion, 1);
  await expect(page.locator('#quiz-result')).toContainText('You got 1 of 3.');
  await expect(page.locator('.question.right')).toHaveCount(1);
  const wrong = page.locator('.question.wrong').first();
  await expect(wrong).toContainText(motion.quiz[1].a[motion.quiz[1].right]);
  await expect(wrong).toContainText(motion.quiz[1].why);
  await expect(page.locator('#mark-done')).toBeVisible();

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#quiz input:checked')).toHaveCount(0);
  await takeQuiz(page, motion, 2);
  await expect(page.locator('#quiz-result')).toContainText('Lesson finished!');
});

test('finishing every lesson of a course is noticed, and progress can be cleared', async ({ page }) => {
  const economics = lessons().filter(({ course }) => course === 'economics');
  for (const [index, one] of economics.entries()) {
    await page.goto(link(one));
    await page.locator('#mark-done').click();
    await expect(page.locator('.course-done')).toHaveCount(index === 4 ? 1 : 0);
  }
  await page.goto('courses.html');
  await expect(page.locator('#economics .progress')).toHaveText('5 of 5 lessons done');
  await expect(page.locator('#algebra .progress')).toHaveText('0 of 5 lessons done');

  await page.goto('progress.html');
  await page.getByRole('button', { name: 'Clear my progress' }).click();
  await page.getByRole('button', { name: 'No, keep them' }).click();
  await expect(page.locator('.banner')).toContainText('5 of 15');
  await page.getByRole('button', { name: 'Clear my progress' }).click();
  await page.getByRole('button', { name: 'Yes, clear them' }).click();
  await expect(page.locator('.banner')).toContainText('Welcome!');
  await expect(page.locator('.day.active')).toHaveCount(0);
});

test('an address without a real lesson leads back to the courses', async ({ page }) => {
  await page.goto('lesson.html?course=algebra&lesson=constructor');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('There is no such lesson.');
  await page.getByRole('link', { name: 'See all courses' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Courses');
});

for (const lang of languages) {
  test(`${lang}: every lesson opens, and every slider changes its picture`, async ({ page }) => {
    for (const one of lessons(lang)) {
      await page.goto(`${link(one)}&lang=${lang}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(one.title);
      await expect(page.locator('#quiz fieldset')).toHaveCount(3);
      const result = await page.evaluate(() => {
        const look = () => document.querySelector('.figure').innerHTML;
        const sentences = [];
        const stuck = [];
        for (const slider of document.querySelectorAll('.figure input')) {
          for (const value of [slider.max, slider.min]) {
            const before = look();
            if (slider.value === value) continue;
            slider.value = value;
            slider.dispatchEvent(new Event('input'));
            if (look() === before) stuck.push(slider.id);
            sentences.push(document.querySelector('.figure-message').textContent);
          }
        }
        return { stuck, sentences };
      });
      expect(result.stuck, one.key).toEqual([]);
      expect(result.sentences.length, one.key).toBeGreaterThan(0);
      for (const sentence of result.sentences) expect(sentence, one.key).not.toMatch(/\{|undefined|NaN/);
    }
  });
}

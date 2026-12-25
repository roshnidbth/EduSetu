// What the browser tests have in common.
import { expect, test as base } from '@playwright/test';
import { courses, languages, siteText } from '../../server/content.js';

export { courses, expect, languages, siteText };
export const lessons = (lang = 'en') => courses(lang).flatMap((course) => course.lessons);
export const lesson = (key, lang) => lessons(lang).find((other) => other.key === key);
export const link = ({ course, id }) => `lesson.html?course=${course}&lesson=${id}`;

/** Every test fails if a page has an error, even when everything looks right. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.expectErrors = () => { errors.ignored = true; };
    await use(page);
    if (!errors.ignored) expect(errors).toEqual([]);
  },
});

/** Answers the quiz on the page with a number of right answers. */
export async function takeQuiz(page, { quiz }, right = quiz.length) {
  for (const [number, question] of quiz.entries()) {
    const choice = number < right ? question.right : (question.right + 1) % question.a.length;
    await page.locator(`[name="question-${number}"][value="${choice}"]`).check();
  }
  await page.locator('#quiz form .button').click();
  await expect(page.locator('#quiz-result')).toBeFocused();
}

export const newName = () => `learner-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const PASSWORD = 'green river 42';

/** Creates an account on the sign-up page and gives back the recovery code. */
export async function signUp(page, username, address = 'signup.html') {
  await page.goto(address);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Write this code down' })).toBeFocused();
  return page.locator('#recovery-code').textContent();
}

export async function logOut(page) {
  await page.locator('#logout').click();
  await page.waitForURL(/index\.html$/);
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
}

export async function logIn(page, username, password = PASSWORD) {
  await page.goto('login.html');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.locator('#account').getByRole('button', { name: 'Log in' }).click();
}

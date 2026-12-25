import { expect, lesson, link, logIn, logOut, newName, PASSWORD, signUp, siteText, takeQuiz, test } from './visitor.js';

const linear = lesson('algebra/linear');
const motion = lesson('physics/motion');
const saving = (page) => page.locator('.saving');

/** A second browser, for example the phone of the same person. */
async function anotherBrowser(browser, baseURL) {
  const context = await browser.newContext({ baseURL, locale: 'en-IN', serviceWorkers: 'block' });
  return context.newPage();
}

test('an account brings the progress of a guest to another device, and back', async ({ page, browser, baseURL }) => {
  const username = newName();
  await page.goto(link(linear));
  await takeQuiz(page, linear);
  const code = await signUp(page, username);
  expect(code).toMatch(/^(\w{5}-){3}\w{5}$/);
  await page.getByRole('link', { name: 'I\'ve written it down' }).click();
  await expect(page.locator('.banner')).toContainText(`Welcome back, ${username}!`);
  await expect(page.locator('.banner')).toContainText('1 of 15');
  await expect(saving(page)).toContainText('Your progress is saved in your account.');

  const phone = await anotherBrowser(browser, baseURL);
  await logIn(phone, username.toUpperCase());
  await expect(phone.locator('.banner')).toContainText('1 of 15');
  await phone.goto(link(motion));
  await takeQuiz(phone, motion, 2);
  await phone.goto('progress.html');
  await expect(phone.locator('.banner')).toContainText('2 of 15');
  await expect(saving(phone)).toContainText('Your progress is saved in your account.');

  await page.reload();
  await expect(page.locator('.banner')).toContainText('2 of 15');
  await phone.context().close();
});

test('mistakes in the forms are explained', async ({ page }) => {
  page.expectErrors(); // The browser reports every refused request.
  const username = newName();
  await signUp(page, username);
  await logOut(page);

  await logIn(page, username, 'something else');
  await expect(page.getByRole('alert')).toHaveText('The username or password is wrong.');

  await page.goto('signup.html');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill('12345678');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('That password is too easy to guess. Please choose another one.');
  await page.getByLabel('Show the password').check();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('Somebody already has that username. Please choose another one.');

  await page.goto('login.html?lang=hi');
  await page.locator('#username').fill(username);
  await page.locator('#password').fill('something else');
  await page.locator('#account form .button').click();
  await expect(page.getByRole('alert')).toHaveText(siteText('hi').errors.bad_login);
});

test('a forgotten password is replaced with the recovery code', async ({ page }) => {
  const username = newName();
  const code = await signUp(page, username);
  await page.goto('progress.html');
  await logOut(page);
  await page.getByRole('link', { name: 'Log in' }).click();
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Recovery code').fill(code);
  await page.getByLabel('New password').fill('blue mountain 9');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.locator('#recovery-code')).not.toHaveText(code);
  await page.goto('progress.html');
  await logOut(page);
  await logIn(page, username, 'blue mountain 9');
  await expect(page.locator('.banner')).toBeVisible();
});

test('after logging out, the next person at the computer sees nothing', async ({ page }) => {
  const username = newName();
  await signUp(page, username);
  await page.goto(link(linear));
  await page.locator('#mark-done').click();
  await page.goto('progress.html');
  await expect(page.locator('.banner')).toContainText('1 of 15');
  await logOut(page);
  await page.goto('progress.html');
  await expect(page.locator('.banner')).toContainText('Welcome!');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(username);

  await logIn(page, username);
  await expect(page.locator('.banner')).toContainText('1 of 15');
});

test('without a connection, progress waits on the device and is sent later', async ({ page, context, browser, baseURL }) => {
  page.expectErrors();
  const username = newName();
  await signUp(page, username);
  await page.goto(link(linear));
  await expect(page.locator('#mark-done')).toBeVisible();
  await context.setOffline(true);
  await expect(page.locator('#status')).toContainText('You\'re offline.');
  await takeQuiz(page, linear);
  const sent = page.waitForResponse((response) => response.url().endsWith('/api/progress') && response.ok());
  await context.setOffline(false);
  await sent;
  await expect(page.locator('#status')).toBeEmpty();

  const phone = await anotherBrowser(browser, baseURL);
  await logIn(phone, username);
  await expect(phone.locator('.banner')).toContainText('1 of 15');
  await phone.context().close();
});

test('when a login has ended, nothing that was learned gets lost', async ({ page, context }) => {
  page.expectErrors();
  const username = newName();
  await signUp(page, username);
  await context.clearCookies();
  await page.goto(link(linear));
  await page.locator('#mark-done').click();
  await page.goto('progress.html');
  await expect(saving(page)).toContainText('You were logged out.');
  await expect(page.locator('.banner')).toContainText('1 of 15');
  await saving(page).getByRole('link', { name: 'Log in again' }).click();
  await expect(page.getByLabel('Username')).toHaveValue(username);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('#account').getByRole('button', { name: 'Log in' }).click();
  await expect(page.locator('.banner')).toContainText('1 of 15');
  await expect(saving(page)).toContainText('Your progress is saved in your account.');

  // Logging out normally clears the device. Here it has the only copy of the second lesson.
  await context.clearCookies();
  await page.goto(link(motion));
  await page.locator('#mark-done').click();
  await logOut(page);
  await page.goto('progress.html');
  await expect(page.locator('.banner')).toContainText('Welcome!');
  await logIn(page, username);
  await expect(page.locator('.banner')).toContainText('2 of 15');
});

test('an account can be deleted', async ({ page }) => {
  page.expectErrors();
  const username = newName();
  await signUp(page, username);
  await page.goto('progress.html');
  await page.locator('#delete-account').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Password').fill('not my password');
  await dialog.getByRole('button', { name: 'Delete my account' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('The password is wrong.');
  await dialog.getByLabel('Password').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.locator('#delete-account')).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  await logIn(page, username);
  await expect(page.getByRole('alert')).toHaveText('The username or password is wrong.');
});

test('the contact form sends a message', async ({ page }) => {
  await page.goto('contact.html');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByLabel('Your message')).toBeFocused();
  await page.getByLabel('Your message').fill('The Hindi word for “slope” sounds odd.');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('#sent')).toBeFocused();
  await expect(page.locator('#sent')).toHaveText('Thank you! Your message has been saved.');
});

// What every page has in common: the header, footer, settings, study helper, reading
// aloud, translations and offline use. A page calls start() with a function that draws
// its own part. That function runs again when the language changes.
import { errorText, loadConfig } from './api.js';
import { loadLanguage, translator } from './content.js';
import { find, h, icon } from './dom.js';
import { createHelper } from './helper.js';
import { saveForOffline } from './offline.js';
import { controls, settingsDialog } from './settings.js';
import { createReader } from './speech.js';
import { changes, getAccount, getSettings, logOut, saveSettings, syncProgress } from './store.js';

const root = document.documentElement;
const GITHUB = 'https://github.com/roshnidbth/EduSetu';
const NOT_READ = '[data-no-read], nav, form, .visually-hidden, [hidden], svg';

const page = { offlineState: 'saving', config: null };
let drawPage = () => {};
let helper;
let newVersion = null;

const reader = createReader((state) => {
  drawReadingBar(state);
  document.dispatchEvent(new CustomEvent('reading', { detail: state }));
});

/** Finds the headings and texts in a part of the page, in reading order. */
export function readableParts(area) {
  const parts = 'h1, h2, h3, p, li, legend, output';
  return [...area.querySelectorAll(parts)]
    .filter((element) => !element.closest(NOT_READ) && element.checkVisibility() && !element.querySelector(parts))
    .map((element) => ({ element, text: element.textContent }))
    .filter(({ text }) => text.trim());
}

page.read = (parts = readableParts(find('main'))) => {
  const { speed, calm } = getSettings();
  return reader.play(parts, { locale: page.locale, signs: page.site.speak, speed, calm });
};

const changeSize = (step) => {
  saveSettings({ size: Math.max(0, Math.min(3, Number(getSettings().size) + step)) });
  return 'changed';
};
const changeTheme = (theme) => {
  saveSettings({ theme });
  return 'changed';
};

/** What the study helper can do when asked. Each gives back the name of its reply in site.json. */
page.actions = {
  read: () => { page.read(); return 'reading'; },
  stop: () => { reader.stop(); return 'stopped'; },
  next: () => {
    const link = find('#next-lesson');
    if (link) location.href = link.href;
    return link ? 'changed' : 'noNext';
  },
  bigger: () => changeSize(1),
  smaller: () => changeSize(-1),
  dark: () => changeTheme('dark'),
  light: () => changeTheme('light'),
  contrast: () => changeTheme('contrast'),
};
page.openHelper = (question) => helper.open(question);

// ---- Parts of the page ----

/** Puts the text of the current language into elements like <h1 data-text="home.title">. */
function fillText() {
  const { t } = page;
  for (const element of document.querySelectorAll('[data-text]')) element.textContent = t(element.dataset.text);
  for (const attribute of ['aria-label', 'alt', 'content']) {
    for (const element of document.querySelectorAll(`[data-text-${attribute}]`)) {
      element.setAttribute(attribute, t(element.getAttribute(`data-text-${attribute}`)));
    }
  }
}

function drawHeader() {
  const { t } = page;
  const here = location.pathname.split('/').pop() || 'index.html';
  const link = (href, name) => h('li', null, h('a', { href, 'aria-current': href === here && 'page' }, t(name)));

  const menu = h('nav', { id: 'menu', 'aria-label': t('nav.main') }, h('ul', null,
    link('index.html', 'nav.home'),
    link('courses.html', 'nav.courses'),
    link('progress.html', 'nav.progress'),
    link('activities.html', 'nav.activities'),
    link('about.html', 'nav.about')));

  find('#header').replaceChildren(h('div', { class: 'header-inner' },
    h('a', { class: 'logo', href: 'index.html' }, h('img', { src: 'img/icon.svg', alt: '', width: 34, height: 34 }), 'EduSetu'),
    h('button', {
      class: 'menu-button',
      'aria-expanded': 'false',
      'aria-controls': 'menu',
      onclick: ({ currentTarget: button }) => {
        const open = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(open));
        menu.classList.toggle('open', open);
      },
    }, icon('menu'), t('nav.menu')),
    menu,
    h('div', { class: 'header-tools' },
      h('label', { class: 'language-select' }, icon('translate'), h('span', { class: 'visually-hidden' }, t('nav.language')),
        h('select', { id: 'language', onchange: (event) => saveSettings({ lang: event.target.value }) },
          page.languages.map(({ code, name }) => h('option', { value: code, lang: code, selected: code === page.lang }, name)))),
      h('button', {
        id: 'settings-open', class: 'icon-button', 'aria-haspopup': 'dialog', 'aria-label': t('nav.settings'), title: t('nav.settings'),
        onclick: () => find('#settings').showModal(),
      }, icon('display')),
      page.config?.server && (getAccount()
        ? h('button', { id: 'logout', class: 'button small quiet', onclick: leave }, t('nav.logout'))
        : h('a', { class: 'button small', href: 'login.html' }, t('nav.login'))))));
  fitHeader();
}

/** Long words and big text need more room. If the links don't fit, they move behind the "Menu" button. */
function fitHeader() {
  const bar = find('.header-inner');
  if (!bar) return;
  bar.classList.remove('compact');
  bar.classList.toggle('compact', bar.scrollWidth > bar.clientWidth);
}

async function leave(event) {
  event.currentTarget.disabled = true;
  try {
    await logOut();
    location.href = 'index.html';
  } catch (error) {
    showMessage(errorText(page, error));
    find('#logout').disabled = false;
  }
}

function drawFooter() {
  const { t } = page;
  const link = (href, name) => h('li', null, h('a', { href }, t(name)));
  find('#footer').replaceChildren(h('div', { class: 'footer-inner' },
    h('p', null, h('strong', null, 'EduSetu'), ' · ', t('tagline')),
    h('ul', null, link('about.html', 'nav.about'), link('contact.html', 'nav.contact'), link('privacy.html', 'nav.privacy'), link(GITHUB, 'nav.code')),
    t('nav.translated') && h('p', { class: 'translated' }, t('nav.translated'), ' ', h('a', { href: 'contact.html' }, t('nav.contact')))));
}

let message = '';
function showMessage(text) {
  message = text;
  drawStatus();
}
function drawStatus() {
  const { t } = page;
  find('#status').replaceChildren(...[
    !navigator.onLine && h('p', null, icon('offline'), t('status.offline')),
    newVersion && h('p', null, t('status.newVersion'), ' ', h('button', { class: 'button small', onclick: newVersion }, t('status.update'))),
    message && h('p', null, message),
  ].filter(Boolean));
}

function drawReadingBar(state) {
  const { t } = page;
  const bar = find('#reading-bar');
  const button = (name, text, onclick) => h('button', { class: 'button small', onclick }, icon(name), text);
  bar.replaceChildren(...{
    playing: () => [button('pause', t('lesson.pause'), () => reader.pause()), button('stop', t('lesson.stop'), () => reader.stop())],
    paused: () => [button('play', t('lesson.resume'), () => reader.resume()), button('stop', t('lesson.stop'), () => reader.stop())],
    stopped: () => [],
    'no-voice': () => [h('p', null, t('lesson.noVoice')), button('close', t('status.close'), () => reader.stop())],
  }[state]());
  bar.hidden = state === 'stopped';
}

function draw() {
  const focused = document.activeElement?.id;
  const helperWasOpen = helper?.isOpen;
  const settingsWereOpen = find('#settings')?.open;
  fillText();
  drawHeader();
  drawFooter();
  drawStatus();

  helper = createHelper(page);
  find('#tools').replaceChildren(settingsDialog(page), helper.dialog, helper.opener);
  if (helperWasOpen) helper.open();
  if (settingsWereOpen) {
    find('#settings').showModal();
    find('#settings [data-setting="lang"]:checked').focus();
  }
  drawPage(page);
  if (focused) document.getElementById(focused)?.focus();
}

// ---- Starting ----

async function showLanguage() {
  const lang = root.lang;
  const content = await loadLanguage(lang);
  if (root.lang !== lang) return;
  reader.stop();
  Object.assign(page, content, {
    lang,
    locale: content.languages.find((language) => language.code === lang).locale,
    t: translator(content.site),
    index: null,
  });
  draw();
  root.classList.remove('translating');
}

function showLoadError() {
  // The language files didn't arrive, so this text can only be in English.
  root.classList.remove('translating');
  find('#status').replaceChildren(h('p', null, "This page couldn't load. Check your connection and try again. ",
    h('button', { class: 'button small', onclick: () => location.reload() }, 'Try again')));
}

/** Pages use these controls too, such as the "Make the page fit you" part of the home page. */
export { controls };

export async function start(drawFunction) {
  drawPage = drawFunction;
  find('#header').after(h('div', { id: 'status', class: 'status', role: 'status' }));
  document.body.append(h('div', { id: 'reading-bar', class: 'reading-bar', hidden: true }), h('div', { id: 'tools' }));
  try { page.config = JSON.parse(localStorage.getItem('edusetu.config')); } catch { /* It is loaded below. */ }

  const configLoaded = loadConfig().then((config) => {
    const changed = JSON.stringify(config) !== JSON.stringify(page.config);
    page.config = config;
    return changed;
  });
  try {
    await showLanguage();
  } catch {
    return showLoadError();
  }
  if (await configLoaded) draw();

  changes.addEventListener('settings', () => {
    fitHeader();
    if (root.lang !== page.lang) showLanguage().catch(showLoadError);
  });
  addEventListener('resize', fitHeader);
  document.fonts.ready.then(fitHeader);
  changes.addEventListener('account', draw);
  addEventListener('online', drawStatus);
  addEventListener('offline', drawStatus);
  saveForOffline((state, update) => {
    if (state === 'update') { newVersion = update; drawStatus(); return; }
    page.offlineState = state;
    document.dispatchEvent(new Event('offline-state'));
  });
  if (page.config.server) syncProgress();
  return page;
}

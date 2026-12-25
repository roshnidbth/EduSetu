import { find, h, icon } from '../dom.js';
import { lessonLink, progressBar } from '../parts.js';
import { nextLesson } from '../progress.js';
import { controls, start } from '../site.js';
import { changes, getProgress, saveSettings } from '../store.js';

let page;

function drawOffline() {
  const [name, symbol] = { ready: ['offlineReady', 'saved'], saving: ['offlineSaving', 'clock'], later: ['offlineLater', 'clock'], no: ['offlineNo', 'offline'] }[page.offlineState];
  find('#offline-state').replaceChildren(icon(symbol), page.t(`home.${name}`));
}

function drawProgress() {
  const { t } = page;
  const progress = getProgress();
  const next = page.lessons.get(nextLesson(progress, [...page.lessons.keys()]));
  const begun = next && Object.keys(progress.lessons).length > 0;
  const button = find('#start');
  button.textContent = begun ? t('home.continue', { lesson: next.title }) : t('home.start');
  button.href = begun ? lessonLink(next) : 'courses.html';

  find('#course-cards').replaceChildren(...page.courses.map((course) => h('li', { class: 'course-card' },
    h('img', { src: course.image, alt: '', width: 800, height: 457, loading: 'lazy' }),
    h('div', { class: 'course-card-text' },
      h('p', { class: 'subject' }, course.subject),
      h('h3', null, h('a', { href: `courses.html#${course.id}` }, course.title)),
      h('p', null, course.about),
      progressBar(page, course, progress)))));
}

// Without offline use, the answer comes at once, even before start() is finished.
document.addEventListener('offline-state', drawOffline);

await start((current) => {
  page = current;
  const { t } = page;
  find('#languages').replaceChildren(...page.languages.map(({ code, name, letter }) => h('button', {
    id: `language-${code}`,
    class: 'lantern',
    lang: code,
    'aria-pressed': String(code === page.lang),
    onclick: () => saveSettings({ lang: code }),
  }, h('span', { class: 'lantern-letter', 'aria-hidden': 'true' }, letter), h('span', { class: 'lantern-name' }, name))));

  find('#fit-controls').replaceChildren(
    ...['size', 'theme', 'spacing'].map((name) => controls[name](page, 'home')),
    h('button', {
      class: 'button',
      onclick: () => page.read([...find('#sample').children].map((element) => ({ element, text: element.textContent }))),
    }, icon('sound'), t('lesson.listen')));

  find('#questions').replaceChildren(...t('home.helperQuestions').map((question) => h('li', null,
    h('button', { class: 'chip', onclick: () => page.openHelper(question) }, question))));

  drawProgress();
  drawOffline();
});

changes.addEventListener('progress', drawProgress);

import { call, errorText } from '../api.js';
import { find, h, icon } from '../dom.js';
import { askFirst, lessonLink, progressBar } from '../parts.js';
import { calendar, doneCount, nextLesson, recentActivity, streak } from '../progress.js';
import { start } from '../site.js';
import { changes, clearAll, forgetAccount, getAccount, getProgress, saveState } from '../store.js';

let page;

function timeAgo(time) {
  const format = new Intl.RelativeTimeFormat(`${page.locale}-u-nu-latn`, { numeric: 'auto' });
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 24 * 60) return format.format(-Math.round(minutes / 60), 'hour');
  return format.format(-Math.round(minutes / (24 * 60)), 'day');
}

function drawBanner(progress) {
  const { t } = page;
  const keys = [...page.lessons.keys()];
  const done = doneCount(progress, keys);
  const begun = Object.keys(progress.lessons).length > 0;
  const account = getAccount();
  const next = page.lessons.get(nextLesson(progress, keys));
  return h('section', { class: 'banner' },
    h('h1', null, account && begun ? t('progress.welcomeName', { name: account.username }) : begun ? t('progress.welcomeBack') : t('progress.welcome')),
    h('p', null, begun ? t('progress.summary', { done, total: keys.length }) : t('progress.start')),
    next && h('p', { class: 'up-next' }, h('span', null, t('progress.next')), h('a', { class: 'button light', href: lessonLink(next) }, next.title, icon('next'))));
}

function drawActivity(progress) {
  const { t } = page;
  const items = recentActivity(progress).filter(({ key }) => page.lessons.has(key));
  return h('section', { class: 'card activity', 'aria-labelledby': 'activity-title' },
    h('h2', { id: 'activity-title' }, t('progress.activity')),
    items.length
      ? h('ul', null, items.map(({ key, type, time, score }) => {
        const lesson = page.lessons.get(key);
        return h('li', null,
          h('span', { class: `activity-icon ${type}` }, icon({ done: 'check', quiz: 'bulb', opened: 'book' }[type])),
          h('span', null,
            h('a', { href: lessonLink(lesson) }, lesson.title),
            h('small', null, [t(`progress.${type}`), score !== undefined && t('courses.score', { score, of: lesson.quiz.length }), timeAgo(time)].filter(Boolean).join(' · '))));
      }))
      : h('p', null, t('progress.noActivity')));
}

function drawStreak(progress) {
  const { t, locale } = page;
  const { count, today } = streak(progress);
  const format = (options) => new Intl.DateTimeFormat(`${locale}-u-nu-latn`, options);
  const weekday = format({ weekday: 'narrow' });
  const wholeDate = format({ day: 'numeric', month: 'long' });
  const days = calendar(progress);
  return h('section', { class: 'card streak', 'aria-labelledby': 'streak-title' },
    h('h2', { id: 'streak-title' }, t('progress.streak')),
    h('p', { class: 'streak-count' }, h('strong', null, count), ' ', t(count === 1 ? 'progress.streakOne' : 'progress.streakMany')),
    h('p', null, t(today ? 'progress.streakToday' : count ? 'progress.streakKeep' : 'progress.streakStart')),
    h('ul', { class: 'calendar', 'aria-label': t('progress.calendar') },
      days.slice(0, 7).map(({ time }) => h('li', { class: 'weekday', 'aria-hidden': 'true' }, weekday.format(time))),
      days.map(({ time, active, today: isToday, future }) => h('li', {
        class: ['day', active && 'active', isToday && 'today', future && 'future'].filter(Boolean).join(' '),
        'aria-hidden': !active && 'true',
      }, h('span', { 'aria-hidden': 'true' }, new Date(time).getDate()),
      active && h('span', { class: 'visually-hidden' }, `${wholeDate.format(time)}: ${t('progress.dayActive')}`)))));
}

function askToClear() {
  const { t } = page;
  askFirst({ text: t('progress.clearAsk'), yes: t('progress.clearYes'), no: t('progress.keep'), onYes: () => { clearAll(); } });
}

function askToDelete() {
  const { t } = page;
  askFirst({
    text: t('progress.deleteAsk'),
    yes: t('progress.deleteYes'),
    no: t('progress.cancel'),
    field: h('p', { class: 'field' }, h('label', { for: 'delete-password' }, t('account.password')),
      h('input', { id: 'delete-password', name: 'password', type: 'password', autocomplete: 'current-password', required: true })),
    onYes: async (form) => {
      try {
        await call('POST', 'delete-account', { password: form.get('password') });
        forgetAccount();
        return null;
      } catch (error) {
        return errorText(page, error);
      }
    },
  });
}

function drawAccount(progress) {
  const { t } = page;
  const state = saveState();
  const hasServer = page.config?.server;
  return h('section', { class: 'card saving' },
    h('p', null, icon(state === 'saved' ? 'saved' : 'person'), h('span', null, state === 'guest' && !hasServer ? t('account.noServer') : t(`progress.${state}`))),
    h('div', { class: 'buttons' },
      state === 'guest' && hasServer && h('a', { class: 'button', href: 'signup.html' }, t('nav.signup')),
      state === 'expired' && h('a', { class: 'button', href: 'login.html' }, t('nav.loginAgain')),
      Object.keys(progress.lessons).length > 0 && h('button', { id: 'clear', class: 'button quiet', onclick: askToClear }, t('progress.clear')),
      getAccount() && h('button', { id: 'delete-account', class: 'button quiet', onclick: askToDelete }, t('progress.delete'))));
}

function draw() {
  const progress = getProgress();
  find('#progress').replaceChildren(
    drawBanner(progress),
    h('div', { class: 'two-columns' }, drawActivity(progress), drawStreak(progress)),
    h('section', { 'aria-labelledby': 'your-courses' },
      h('h2', { id: 'your-courses' }, page.t('progress.courses')),
      h('ul', { class: 'course-progress' }, page.courses.map((course) => h('li', { class: 'card' },
        h('p', { class: 'subject' }, course.subject),
        h('h3', null, h('a', { href: `courses.html#${course.id}` }, course.title)),
        progressBar(page, course, progress))))),
    drawAccount(progress));
}

await start((current) => {
  page = current;
  draw();
});
changes.addEventListener('progress', draw);

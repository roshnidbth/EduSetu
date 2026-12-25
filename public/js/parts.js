// Pieces that more than one page uses.
import { h, icon } from './dom.js';
import { bestScore, doneCount, isDone } from './progress.js';

export const lessonLink = ({ course, id }) => `lesson.html?course=${course}&lesson=${id}`;

export function progressBar({ t }, course, progress) {
  const keys = course.lessons.map((lesson) => lesson.key);
  const done = doneCount(progress, keys);
  const text = t('courses.count', { done, total: keys.length });
  return h('div', { class: 'progress' },
    h('div', { class: 'progress-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${(100 * done) / keys.length}%` } })),
    h('p', null, text));
}

/** The lessons of a course with ticks for the finished ones. */
export function lessonList({ t }, course, progress, current) {
  return h('ol', { class: 'lesson-list' }, course.lessons.map((lesson) => {
    const done = isDone(progress, lesson.key);
    const score = bestScore(progress, lesson.key);
    return h('li', { class: done && 'done' },
      h('a', { href: lessonLink(lesson), 'aria-current': lesson.key === current && 'page' },
        h('span', { class: 'tick', 'aria-hidden': 'true' }, done && icon('check')),
        h('span', { class: 'lesson-name' }, lesson.title),
        h('span', { class: 'lesson-info' },
          done && h('span', { class: 'visually-hidden' }, `${t('courses.done')}. `),
          score === undefined ? t('courses.minutes', { n: lesson.minutes }) : t('courses.score', { score, of: lesson.quiz.length }))));
  }));
}

/** Shows a window with a question and gives back what was chosen: null or the values of its fields. */
export function askFirst({ text, yes, no, field, onYes }) {
  const note = h('p', { class: 'form-error', role: 'alert' });
  const dialog = h('dialog', { class: 'dialog', 'aria-labelledby': 'ask-text' }, h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const button = event.submitter;
      note.textContent = '';
      button.disabled = true;
      const problem = await onYes(new FormData(event.target));
      button.disabled = false;
      if (problem) note.textContent = problem;
      else dialog.close();
    },
  },
  h('p', { id: 'ask-text' }, text),
  field,
  note,
  h('div', { class: 'buttons' },
    h('button', { type: 'button', class: 'button quiet', onclick: () => dialog.close() }, no),
    h('button', { class: 'button danger' }, yes))));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

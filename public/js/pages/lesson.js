import { find, h, icon, rich } from '../dom.js';
import { buildFigure } from '../figures.js';
import { lessonLink, lessonList } from '../parts.js';
import { isDone, lessonDone, lessonOpened, quizTaken } from '../progress.js';
import { readableParts, start } from '../site.js';
import { changes, getProgress, updateProgress } from '../store.js';

const address = new URLSearchParams(location.search);
const key = `${address.get('course')}/${address.get('lesson')}`;

// These stay as they are when the language changes in the middle of a lesson.
const figureValues = {};
let quiz = newQuiz();
let page;
let lesson;

function newQuiz() {
  return { order: null, chosen: [], checked: false };
}

function shuffled(count) {
  const order = Array.from({ length: count }, (_, index) => index);
  for (let i = count - 1; i > 0; i -= 1) {
    const other = Math.floor(Math.random() * (i + 1));
    [order[i], order[other]] = [order[other], order[i]];
  }
  return order;
}

function drawText() {
  const { t } = page;
  return [
    h('p', { class: 'intro' }, rich(lesson.intro)),
    lesson.sections.map((section) => [h('h2', null, section.h), section.p.map((text) => h('p', null, rich(text)))]),
    h('section', { class: 'card try', 'aria-labelledby': 'try-title', 'data-no-read': true },
      h('h2', { id: 'try-title' }, t('lesson.try')),
      h('p', null, lesson.figure.text.do),
      buildFigure(lesson.figure, figureValues)),
    h('section', { class: 'card', 'aria-labelledby': 'example-title' },
      h('h2', { id: 'example-title' }, t('lesson.example')),
      h('p', { class: 'example-question' }, lesson.example.q),
      h('ol', { class: 'steps' }, lesson.example.steps.map((step) => h('li', null, step)))),
    h('section', { class: 'card remember', 'aria-labelledby': 'points-title' },
      h('h2', { id: 'points-title' }, t('lesson.points')),
      h('ul', null, lesson.points.map((point) => h('li', null, point)))),
  ];
}

function drawQuiz() {
  const { t } = page;
  const total = lesson.quiz.length;
  quiz.order ??= lesson.quiz.map((question) => shuffled(question.a.length));
  const score = lesson.quiz.filter((question, number) => quiz.chosen[number] === question.right).length;

  const questions = lesson.quiz.map((question, number) => {
    const order = quiz.order[number];
    const right = quiz.chosen[number] === question.right;
    const spoken = [question.q, ...order.map((option) => question.a[option])].join('. ');
    const fieldset = h('fieldset', { class: ['question', quiz.checked && (right ? 'right' : 'wrong')].filter(Boolean).join(' ') },
      h('legend', null, h('span', { class: 'question-number' }, t('quiz.question', { n: number + 1 })), ' ', question.q),
      h('button', {
        type: 'button', class: 'icon-button listen', 'aria-label': `${t('lesson.listenTo')} ${number + 1}`, title: t('lesson.listenTo'),
        onclick: () => page.read([{ element: fieldset, text: spoken }]),
      }, icon('sound')),
      order.map((option) => h('label', { class: 'option' },
        h('input', {
          type: 'radio', name: `question-${number}`, value: option, checked: quiz.chosen[number] === option, disabled: quiz.checked,
          onchange: () => { quiz.chosen[number] = option; },
        }),
        h('span', null, question.a[option]))),
      quiz.checked && h('p', { class: 'feedback' }, icon(right ? 'check' : 'close'), h('span', null,
        h('strong', null, right ? t('quiz.right') : t('quiz.wrong', { answer: question.a[question.right] })), ' ', question.why)));
    return fieldset;
  });

  const note = h('p', { class: 'form-error', role: 'alert' });
  const result = quiz.checked && h('p', { id: 'quiz-result', class: 'quiz-result', tabindex: -1 },
    h('strong', null, t('quiz.result', { score, of: total })), ' ', score * 3 >= total * 2 ? t('quiz.pass') : t('quiz.fail'));

  find('#quiz').replaceChildren(
    h('h2', { id: 'quiz-title' }, t('quiz.title')),
    h('form', {
      onsubmit: (event) => {
        event.preventDefault();
        if (quiz.checked) quiz = newQuiz();
        else if (quiz.chosen.filter((choice) => choice !== undefined).length < total) {
          note.textContent = t('quiz.missing');
          return;
        } else finishQuiz();
        drawQuiz();
        find(quiz.checked ? '#quiz-result' : '#quiz input').focus();
      },
    }, result, questions, note, h('button', { class: 'button' }, quiz.checked ? t('quiz.again') : t('quiz.check'))));
}

function finishQuiz() {
  quiz.checked = true;
  const score = lesson.quiz.filter((question, number) => quiz.chosen[number] === question.right).length;
  updateProgress((progress) => {
    const next = quizTaken(progress, key, score);
    // Two out of three right answers finish the lesson.
    return score * 3 >= lesson.quiz.length * 2 && !isDone(next, key) ? lessonDone(next, key) : next;
  });
}

/** On a wide page the list of lessons is a column next to the text, so it starts open. */
const listIsBeside = () => getComputedStyle(find('#lesson')).display === 'grid';

function drawProgress() {
  if (!lesson) return;
  const { t } = page;
  const progress = getProgress();
  const course = page.courses.find(({ id }) => id === lesson.course);
  const position = course.lessons.indexOf(lesson);
  const [previous, next] = [course.lessons[position - 1], course.lessons[position + 1]];
  const everythingDone = course.lessons.every((other) => isDone(progress, other.key));
  const listOpen = find('#lesson-menu details')?.open;

  find('#lesson-menu').replaceChildren(h('details', { open: listOpen ?? listIsBeside() },
    h('summary', null, t('lesson.all', { course: course.title })),
    lessonList(page, course, progress, key)));

  const link = (other, name, attributes, arrow) => other && h('a', { href: lessonLink(other), ...attributes },
    h('span', { class: 'direction' }, arrow === 'back' && icon('back'), t(name), arrow === 'next' && icon('next')), h('span', null, other.title));
  find('#lesson-end').replaceChildren(...[
    isDone(progress, key)
      ? h('p', { class: 'finished' }, icon('check'), t('lesson.isDone'))
      : h('button', { id: 'mark-done', class: 'button quiet', onclick: () => updateProgress((old) => lessonDone(old, key)) }, icon('check'), t('lesson.markDone')),
    everythingDone && h('p', { class: 'course-done' }, t('lesson.courseDone')),
    h('nav', { class: 'lesson-nav', 'aria-label': t('lesson.all', { course: course.title }) },
      link(previous, 'lesson.previous', { class: 'previous' }, 'back'),
      link(next, 'lesson.next', { class: 'next', id: 'next-lesson' }, 'next')),
  ].filter(Boolean));
}

function drawListenButton(state = 'stopped') {
  const button = find('#listen');
  if (button) button.disabled = state === 'playing' || state === 'paused';
}

function draw(current) {
  page = current;
  const { t } = page;
  lesson = page.lessons.get(key);
  const main = find('#lesson');
  if (!lesson) {
    main.replaceChildren(h('h1', null, t('lesson.notFound')), h('p', null, h('a', { class: 'button', href: 'courses.html' }, t('lesson.toCourses'))));
    return;
  }
  const course = page.courses.find(({ id }) => id === lesson.course);
  document.title = `${lesson.title} · EduSetu`;
  main.replaceChildren(
    h('div', { id: 'lesson-menu', class: 'lesson-menu', 'data-no-read': true }),
    h('article', { id: 'lesson-text', class: 'lesson-text' },
      h('p', { class: 'breadcrumb', 'data-no-read': true }, h('a', { href: 'courses.html' }, t('nav.courses')), ' / ', h('a', { href: `courses.html#${course.id}` }, course.title)),
      h('h1', null, lesson.title),
      h('p', { class: 'lesson-tools', 'data-no-read': true },
        h('button', { id: 'listen', class: 'button', onclick: () => page.read(readableParts(find('#lesson-text'))) }, icon('sound'), t('lesson.listen')),
        h('span', null, icon('clock'), t('courses.minutes', { n: lesson.minutes }))),
      drawText(),
      h('section', { id: 'quiz', class: 'quiz', 'aria-labelledby': 'quiz-title', 'data-no-read': true }),
      h('div', { id: 'lesson-end', class: 'lesson-end', 'data-no-read': true })));
  drawQuiz();
  drawProgress();
}

await start(draw);
if (lesson) {
  updateProgress((progress) => lessonOpened(progress, key));
  drawProgress();
}
changes.addEventListener('progress', drawProgress);
document.addEventListener('reading', ({ detail }) => drawListenButton(detail));

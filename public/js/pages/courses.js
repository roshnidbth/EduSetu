import { find, h } from '../dom.js';
import { lessonList, progressBar } from '../parts.js';
import { start } from '../site.js';
import { changes, getProgress } from '../store.js';

let page;

function draw() {
  const progress = getProgress();
  find('#courses').replaceChildren(...page.courses.map((course) => h('section', { id: course.id, class: 'course', 'aria-labelledby': `${course.id}-title` },
    h('div', { class: 'course-head' },
      h('img', { src: course.image, alt: '', width: 800, height: 457 }),
      h('p', { class: 'subject' }, course.subject),
      h('h2', { id: `${course.id}-title` }, course.title),
      h('p', null, course.about),
      progressBar(page, course, progress)),
    lessonList(page, course, progress))));
}

await start((current) => {
  page = current;
  draw();
});
changes.addEventListener('progress', draw);
// The courses are drawn after the page has loaded, so go to the chosen one now.
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();

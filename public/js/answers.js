// Decides how to answer a message to the study helper: by doing something, with the
// steps of an equation, or with a part of a lesson. It never needs the internet.
import { findCommand } from './commands.js';
import { buildIndex, searchLessons } from './search.js';
import { solve } from './solver.js';

export function linkTo(key) {
  const [course, lesson] = key.split('/');
  return `lesson.html?course=${course}&lesson=${lesson}`;
}

/** Everything that can be opened by name. */
function places({ t, courses }) {
  return [
    { name: t('nav.home'), href: 'index.html' },
    { name: t('nav.courses'), href: 'courses.html' },
    { name: t('nav.progress'), href: 'progress.html' },
    { name: t('nav.activities'), href: 'activities.html' },
    { name: t('nav.about'), href: 'about.html' },
    { name: t('nav.contact'), href: 'contact.html' },
    { name: t('nav.privacy'), href: 'privacy.html' },
    ...courses.flatMap((course) => [
      { name: course.title, href: `courses.html#${course.id}` },
      { name: course.subject, href: `courses.html#${course.id}` },
      ...course.lessons.map((lesson) => ({ name: lesson.title, href: linkTo(lesson.key) })),
    ]),
  ];
}

/** page is { t, site, courses }, the text of the site in one language. */
export function answer(message, page) {
  const command = findCommand(message, page.site.commands, places(page));
  if (command) return { type: 'command', ...command };
  const steps = solve(message);
  if (steps) return { type: 'steps', steps };
  page.index ??= buildIndex(page.courses);
  const found = searchLessons(page.index, message, page.site.skipWords);
  return found.length ? { type: 'found', question: message, found } : { type: 'nothing' };
}

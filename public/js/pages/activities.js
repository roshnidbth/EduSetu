import { find, h } from '../dom.js';
import { lessonLink } from '../parts.js';
import { start } from '../site.js';

await start(({ t, lessons }) => {
  find('#activities').replaceChildren(...t('activities.list').map((activity, index) => h('article', { class: 'card activity-card' },
    h('img', { src: `img/activity-${index + 1}.svg`, alt: '', width: 320, height: 200 }),
    h('div', null,
      h('h2', null, activity.title),
      h('h3', null, t('activities.need')),
      h('p', null, activity.need),
      h('h3', null, t('activities.steps')),
      h('ol', { class: 'steps' }, activity.steps.map((step) => h('li', null, step))),
      h('h3', null, t('activities.why')),
      h('p', null, activity.why),
      h('p', null, h('a', { href: lessonLink(lessons.get(activity.key)) }, `${t('activities.lesson')}: ${lessons.get(activity.key).title}`))))));
});

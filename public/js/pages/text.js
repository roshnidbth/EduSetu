// Pages with only text: About, Privacy and "page not found".
import { find, h } from '../dom.js';
import { start } from '../site.js';

await start(({ t }) => {
  for (const list of ['for', 'limits']) {
    find(`#about-${list}`)?.replaceChildren(...t(`about.${list}`).map((text) => h('li', null, text)));
  }
  find('#privacy')?.replaceChildren(...t('privacy.parts').flatMap((part) => [h('h2', null, part.h), h('p', null, part.p)]));
});

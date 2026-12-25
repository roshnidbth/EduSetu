import { call, errorText } from '../api.js';
import { find, h } from '../dom.js';
import { start } from '../site.js';

let sent = false;

await start((page) => {
  const { t, config } = page;
  const area = find('#contact');
  if (!config) return;
  if (!config.server) {
    area.replaceChildren(h('div', { class: 'card' }, h('p', null, t('contact.noServer')),
      h('p', null, h('a', { class: 'button', href: 'https://github.com/roshnidbth/EduSetu/issues' }, t('contact.github')))));
    return;
  }
  if (sent) {
    area.replaceChildren(h('p', { class: 'card', role: 'status' }, t('contact.sent')));
    return;
  }
  const note = h('p', { class: 'form-error', role: 'alert' });
  area.replaceChildren(h('form', {
    class: 'card',
    onsubmit: async (event) => {
      event.preventDefault();
      const button = event.target.querySelector('.button');
      note.textContent = '';
      button.disabled = true;
      try {
        await call('POST', 'contact', Object.fromEntries(new FormData(event.target)));
        sent = true;
        area.replaceChildren(h('p', { id: 'sent', class: 'card', role: 'status', tabindex: -1 }, t('contact.sent')));
        find('#sent').focus();
      } catch (error) {
        note.textContent = errorText(page, error);
        button.disabled = false;
      }
    },
  },
  h('p', { class: 'field' }, h('label', { for: 'name' }, t('contact.name')), h('input', { id: 'name', name: 'name', maxlength: 80, autocomplete: 'nickname' })),
  h('p', { class: 'field' }, h('label', { for: 'replyTo' }, t('contact.reply')), h('input', { id: 'replyTo', name: 'replyTo', maxlength: 120, autocomplete: 'off' })),
  h('p', { class: 'field' }, h('label', { for: 'message' }, t('contact.message')), h('textarea', { id: 'message', name: 'message', rows: 6, minlength: 5, maxlength: 2000, required: true })),
  // Hidden from people. Programs that send spam fill it in and give themselves away.
  h('p', { class: 'trap', 'aria-hidden': 'true' }, h('label', { for: 'website' }, 'Website'), h('input', { id: 'website', name: 'website', tabindex: -1, autocomplete: 'off' })),
  note,
  h('button', { class: 'button' }, t('contact.send'))));
});

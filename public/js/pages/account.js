// The pages for logging in, creating an account and setting a new password.
import { call, errorText } from '../api.js';
import { find, h } from '../dom.js';
import { start } from '../site.js';
import { getAccount, getGuestProgress, hasGuestProgress, loggedIn } from '../store.js';

const kind = document.body.dataset.form;
let newCode = null;

function field(name, label, help, attributes) {
  return h('p', { class: 'field' },
    h('label', { for: name }, label),
    h('input', { id: name, name, required: true, 'aria-describedby': help && `${name}-help`, ...attributes }),
    help && h('small', { id: `${name}-help` }, help));
}

function draw(page) {
  const { t, config } = page;
  const area = find('#account');
  if (!config) return;
  if (!config.server) {
    area.replaceChildren(h('p', { class: 'card' }, t('account.noServer')), h('p', null, h('a', { class: 'button', href: 'courses.html' }, t('home.start'))));
    return;
  }
  if (newCode) {
    find('#account-lead').hidden = true;
    area.replaceChildren(h('div', { class: 'card code' },
      h('h2', { id: 'code-title', tabindex: -1 }, t('account.codeTitle')),
      h('p', { id: 'recovery-code', class: 'recovery-code', translate: 'no' }, newCode),
      h('p', null, t('account.codeText')),
      h('a', { class: 'button', href: 'progress.html' }, t('account.codeDone'))));
    return;
  }

  const isNew = kind !== 'login';
  const note = h('p', { class: 'form-error', role: 'alert' });
  const password = field('password', t(kind === 'recover' ? 'account.newPassword' : 'account.password'), isNew && t('account.passwordHelp'), {
    type: 'password', autocomplete: isNew ? 'new-password' : 'current-password', minlength: isNew && 8, maxlength: 200,
  });
  const link = (href, text) => h('li', null, h('a', { href }, t(text)));

  area.replaceChildren(h('form', {
    class: 'card',
    onsubmit: async (event) => {
      event.preventDefault();
      const form = new FormData(event.target);
      const button = event.target.querySelector('.button');
      const useGuest = form.has('guest');
      note.textContent = '';
      button.disabled = true;
      try {
        const answer = await call('POST', kind, {
          username: form.get('username'),
          password: form.get('password'),
          code: form.get('code'),
          progress: useGuest ? getGuestProgress() : undefined,
        });
        newCode = answer.recoveryCode ?? null;
        loggedIn(answer, { usedGuestProgress: useGuest });
        if (newCode) find('#code-title').focus();
        else location.href = 'progress.html';
      } catch (error) {
        note.textContent = errorText(page, error);
        button.disabled = false;
      }
    },
  },
  field('username', t('account.username'), kind === 'signup' && t('account.usernameHelp'), { autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: 30, value: getAccount()?.username }),
  kind === 'recover' && field('code', t('account.code'), null, { autocomplete: 'off', spellcheck: 'false', maxlength: 40 }),
  password,
  h('label', { class: 'switch' },
    h('input', { type: 'checkbox', onchange: (event) => { find('input', password).type = event.target.checked ? 'text' : 'password'; } }),
    h('span', null, t('account.showPassword'))),
  hasGuestProgress() && h('label', { class: 'switch' },
    h('input', { type: 'checkbox', name: 'guest', checked: true }),
    h('span', null, t('account.addGuest'))),
  note,
  h('button', { class: 'button' }, t(`account.${kind}`))),
  h('ul', { class: 'account-links' },
    kind === 'login' && [link('signup.html', 'account.noAccount'), link('recover.html', 'account.forgot')],
    kind !== 'login' && link('login.html', 'account.haveAccount'),
    link('courses.html', 'account.without')));
}

await start(draw);

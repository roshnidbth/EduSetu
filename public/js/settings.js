// The controls for language, text size, colours and reading aloud.
import { h, icon } from './dom.js';
import { changes, getSettings, saveSettings, START_SETTINGS } from './store.js';

function choice(prefix, name, title, options) {
  const current = String(getSettings()[name]);
  return h('fieldset', { class: `choice choice-${name}` },
    h('legend', null, title),
    options.map(({ value, text, attributes }) => h('label', null,
      h('input', {
        type: 'radio', name: `${prefix}-${name}`, value, checked: String(value) === current, 'data-setting': name,
        onchange: () => saveSettings({ [name]: value }),
      }),
      h('span', attributes, text))));
}

const onOff = (name, text) => h('label', { class: 'switch' },
  h('input', {
    type: 'checkbox', role: 'switch', checked: getSettings()[name], 'data-setting': name,
    onchange: (event) => saveSettings({ [name]: event.target.checked }),
  }),
  h('span', null, text));

export const controls = {
  language: (page, prefix) => choice(prefix, 'lang', page.t('settings.language'),
    page.languages.map(({ code, name }) => ({ value: code, text: name, attributes: { lang: code } }))),
  size: ({ t }, prefix) => choice(prefix, 'size', t('settings.size'),
    t('settings.sizes').map((text, value) => ({ value, text }))),
  theme: ({ t }, prefix) => choice(prefix, 'theme', t('settings.theme'),
    Object.entries(t('settings.themes')).map(([value, text]) => ({ value, text }))),
  speed: ({ t }, prefix) => choice(prefix, 'speed', t('settings.speed'),
    Object.entries(t('settings.speeds')).map(([value, text]) => ({ value, text }))),
  spacing: ({ t }) => onOff('spacing', t('settings.spacing')),
  calm: ({ t }) => onOff('calm', t('settings.calm')),
};

// The same setting can be on the page and in the dialog. Keep them alike.
changes.addEventListener('settings', () => {
  const settings = getSettings();
  for (const input of document.querySelectorAll('[data-setting]')) {
    const value = settings[input.dataset.setting];
    input.checked = input.type === 'checkbox' ? value : input.value === String(value);
  }
});

export function settingsDialog(page) {
  const { t } = page;
  const dialog = h('dialog', { id: 'settings', class: 'dialog', 'aria-labelledby': 'settings-title' },
    h('div', { class: 'dialog-head' },
      h('h2', { id: 'settings-title' }, t('settings.title')),
      h('button', { class: 'icon-button', 'aria-label': t('status.close'), onclick: () => dialog.close() }, icon('close'))),
    ['language', 'size', 'theme', 'speed'].map((name) => controls[name](page, 'dialog')),
    h('div', { class: 'switches' }, controls.spacing(page), controls.calm(page)),
    h('button', { class: 'button quiet', onclick: () => saveSettings(START_SETTINGS) }, t('settings.reset')));
  closeOnOutsideClick(dialog);
  return dialog;
}

export function closeOnOutsideClick(dialog) {
  dialog.addEventListener('click', (event) => {
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    const outside = event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
    // A key press on a button also counts as a click, at place 0, 0.
    if (outside && event.target === dialog) dialog.close();
  });
}

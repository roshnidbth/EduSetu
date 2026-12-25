// The window of the study helper: a small chat. What it answers is decided in answers.js,
// in the browser. Only the button "Ask AI to explain more" sends anything to a server,
// and most copies of the site don't have it.
import { answer, linkTo } from './answers.js';
import { call, errorText } from './api.js';
import { h, icon } from './dom.js';
import { canListen, listen } from './speech.js';
import { getAccount } from './store.js';

const KEEP = 30;

// The chat lasts until the tab is closed, so it is still there on the next page.
const readChat = () => { try { return JSON.parse(sessionStorage.getItem('edusetu.chat')) ?? []; } catch { return []; } };
const saveChat = (chat) => { try { sessionStorage.setItem('edusetu.chat', JSON.stringify(chat.slice(-KEEP))); } catch { /* Not important. */ } };

export function createHelper(page) {
  const { t } = page;
  const list = h('ol');
  // New messages in a "log" are read out by screen readers. The arrow keys scroll it.
  const log = h('div', { class: 'chat', role: 'log', 'aria-label': t('helper.title'), tabindex: 0 }, list);
  const input = h('input', { id: 'helper-input', type: 'text', maxlength: 300, autocomplete: 'off', placeholder: t('helper.placeholder'), 'aria-label': t('helper.placeholder') });
  const note = h('p', { class: 'helper-note', role: 'status' });
  let chat = readChat();

  function readButton(text) {
    return h('button', { class: 'link-button', onclick: (event) => page.read([{ element: event.target.closest('li'), text }]) }, icon('sound'), t('helper.read'));
  }

  const draw = {
    you: ({ text }) => [h('span', { class: 'visually-hidden' }, `${t('helper.you')}: `), text],
    text: ({ text }) => text,
    nothing: () => [
      h('p', null, t('helper.nothing')),
      h('ul', null, page.courses.map((course) => h('li', null, h('a', { href: `courses.html#${course.id}` }, course.title)))),
    ],
    steps: ({ steps }) => {
      const lines = steps.map(({ key, values }) => t(`solve.${key}`, values));
      return [lines.length > 1 ? h('ol', { class: 'steps' }, lines.map((text) => h('li', null, text))) : lines[0], readButton(lines.join(' '))];
    },
    found: ({ question, found: [best, ...others] }) => {
      const name = (key) => page.lessons.get(key)?.title;
      return [
        h('p', null, h('strong', null, best.heading)),
        h('p', null, best.text),
        h('p', { class: 'helper-source' }, h('a', { href: linkTo(best.key) }, t('helper.from', { lesson: name(best.key) }))),
        others.length > 0 && h('p', { class: 'helper-source' }, `${t('helper.more')}: `,
          others.map(({ key }, index) => [index > 0 && ', ', h('a', { href: linkTo(key) }, name(key))])),
        readButton(`${best.heading}. ${best.text}`),
        page.config?.ai && getAccount() && h('button', { class: 'link-button', onclick: (event) => askAi(question, event.currentTarget) }, icon('bulb'), t('helper.ai')),
      ];
    },
    ai: ({ text }) => [h('p', { class: 'ai-text' }, text), h('p', { class: 'helper-source' }, t('helper.aiNote')), readButton(text)],
  };

  function show(entry) {
    const item = h('li', { class: entry.type === 'you' ? 'from-you' : 'from-helper' }, draw[entry.type](entry));
    list.append(item);
    log.scrollTop = item.offsetTop - log.offsetTop - 8;
  }
  function add(entry) {
    chat.push(entry);
    saveChat(chat);
    show(entry);
  }
  function drawAll() {
    list.replaceChildren(h('li', { class: 'from-helper' }, t('helper.hello')));
    chat.forEach(show);
  }

  async function askAi(question, button) {
    button.disabled = true;
    note.textContent = t('helper.aiWait');
    try {
      const { answer: text } = await call('POST', 'explain', { question, lang: page.lang });
      note.textContent = '';
      add(text ? { type: 'ai', text } : { type: 'nothing' });
    } catch (error) {
      note.textContent = errorText(page, error);
      button.disabled = false;
    }
  }

  function follow({ action, place }) {
    if (action === 'open') {
      add({ type: 'text', text: t('helper.opening', { name: place.name }) });
      location.href = place.href;
      return;
    }
    const done = page.actions[action]();
    add({ type: 'text', text: t(`helper.${done}`) });
  }

  function ask(message) {
    const question = message.trim();
    if (!question) return;
    note.textContent = '';
    add({ type: 'you', text: question });
    const reply = answer(question, page);
    if (reply.type === 'command') follow(reply);
    else add(reply);
  }

  async function speak(event) {
    const button = event.currentTarget;
    button.classList.add('listening');
    note.textContent = `${t('helper.listening')} ${t('helper.voiceNote')}`;
    page.actions.stop();
    try {
      ask(await listen(page.locale));
    } catch (error) {
      note.textContent = t(`helper.${{ blocked: 'blocked', offline: 'voiceOffline', nothing: 'heardNothing' }[error.message]}`);
    } finally {
      button.classList.remove('listening');
    }
  }

  const dialog = h('dialog', { id: 'helper', class: 'helper', 'aria-labelledby': 'helper-title' },
    h('div', { class: 'dialog-head' },
      h('h2', { id: 'helper-title' }, t('helper.title')),
      h('button', { class: 'icon-button', 'aria-label': t('status.close'), onclick: () => close() }, icon('close'))),
    log,
    note,
    h('form', {
      class: 'helper-form',
      onsubmit: (event) => {
        event.preventDefault();
        ask(input.value);
        input.value = '';
      },
    },
    input,
    canListen && h('button', { type: 'button', class: 'icon-button', 'aria-label': t('helper.speak'), title: t('helper.speak'), onclick: speak }, icon('mic')),
    h('button', { class: 'icon-button filled', 'aria-label': t('helper.ask'), title: t('helper.ask') }, icon('send'))),
    h('button', { class: 'link-button clear-chat', onclick: () => { chat = []; saveChat(chat); drawAll(); input.focus(); } }, t('helper.clear')));

  const opener = h('button', { id: 'helper-open', class: 'helper-open', 'aria-haspopup': 'dialog', onclick: () => open() }, icon('chat'), h('span', null, t('helper.open')));

  function open(question) {
    if (!dialog.open) dialog.show();
    opener.hidden = true;
    drawAll();
    input.focus();
    if (question) ask(question);
  }
  function close() {
    dialog.close();
    opener.hidden = false;
    opener.focus();
  }
  dialog.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });

  return { dialog, opener, open, get isOpen() { return dialog.open; } };
}

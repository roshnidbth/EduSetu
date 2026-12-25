// What the browser remembers: settings, progress and who is logged in.
// Progress is always written here first, so it works offline. If somebody is logged
// in, it is then sent to the server as well.
import { clearProgress, emptyProgress, mergeProgress } from './progress.js';
import { ApiError, call } from './api.js';

/** Fires "settings", "progress" and "account" when one of them changes. */
export const changes = new EventTarget();
const announce = (name) => changes.dispatchEvent(new Event(name));

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`edusetu.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(`edusetu.${key}`);
    else localStorage.setItem(`edusetu.${key}`, JSON.stringify(value));
  } catch { /* Storage is full or blocked. The page still works, it just can't remember. */ }
}

// ---- Settings ----

export const START_SETTINGS = { theme: 'auto', size: 0, spacing: false, calm: false, speed: 'normal' };
export const getSettings = () => ({ ...START_SETTINGS, ...read('settings', {}), lang: document.documentElement.lang });

export function saveSettings(patch) {
  const settings = { ...getSettings(), ...patch };
  write('settings', settings);
  showSettings(settings);
  announce('settings');
}

function showSettings(settings) {
  const root = document.documentElement;
  root.lang = settings.lang;
  root.dataset.theme = settings.theme;
  root.dataset.size = settings.size;
  root.toggleAttribute('data-spacing', settings.spacing);
  root.toggleAttribute('data-calm', settings.calm);
}

// ---- Accounts and progress ----

export const getAccount = () => read('account', null);
const owner = (account = getAccount()) => (account ? `progress.${account.username.toLowerCase()}` : 'progress');

export const getProgress = () => ({ ...emptyProgress(), ...read(owner(), {}) });
export const getGuestProgress = () => ({ ...emptyProgress(), ...read('progress', {}) });
export const hasGuestProgress = () => Object.keys(getGuestProgress().lessons).length > 0;

/** Changes the progress on this device, then sends it to the account, if there is one. */
export function updateProgress(change) {
  write(owner(), change(getProgress()));
  announce('progress');
  return syncProgress();
}

/** Remembers whether everything has reached the server: "guest", "saved", "waiting" or "expired". */
let state = 'waiting';
export const saveState = () => (getAccount() ? state : 'guest');

let running = null;
let unsent = false;
export function syncProgress() {
  if (!getAccount()) return Promise.resolve();
  unsent = true;
  running ??= (async () => {
    try {
      // Something may be learned while a request is on its way, so check again afterwards.
      while (unsent) {
        unsent = false;
        const { progress } = await call('PUT', 'progress', { progress: getProgress() });
        if (!getAccount()) return;
        write(owner(), mergeProgress(getProgress(), progress));
      }
      state = 'saved';
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      state = error.code === 'login_needed' ? 'expired' : 'waiting';
    } finally {
      running = null;
    }
    announce('progress');
  })();
  return running;
}

export function loggedIn({ user, progress }, { usedGuestProgress }) {
  write('account', { username: user.username });
  write(owner(), mergeProgress(getProgress(), progress));
  if (usedGuestProgress) write('progress', null);
  state = 'saved';
  announce('account');
}

/** Takes the learner's progress off this device, because the next user may be someone else. */
export function forgetAccount({ keepProgress = false } = {}) {
  if (!keepProgress) write(owner(), null);
  write('account', null);
  announce('account');
}

export async function logOut() {
  await syncProgress();
  await call('POST', 'logout', {});
  // If the login had ended already, the server doesn't have the latest progress.
  // It stays on the device, out of sight, until the same person logs in again.
  forgetAccount({ keepProgress: state !== 'saved' });
}

export const clearAll = () => updateProgress(() => clearProgress());

// Another tab changed something, or the internet is back.
addEventListener('storage', ({ key }) => {
  if (key === 'edusetu.settings') { showSettings({ ...getSettings(), ...read('settings', {}) }); announce('settings'); }
  if (key?.startsWith('edusetu.progress')) announce('progress');
  if (key === 'edusetu.account') announce('account');
});
addEventListener('online', () => syncProgress());

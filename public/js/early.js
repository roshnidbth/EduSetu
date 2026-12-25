// Runs before the page is drawn, so that it appears in the right language, size and
// colours straight away. The rest of the settings code is in store.js.
{
  const root = document.documentElement;
  const languages = ['en', 'hi', 'bn', 'ta', 'te'];
  let settings = {};
  try {
    settings = JSON.parse(localStorage.getItem('edusetu.settings')) ?? {};
  } catch { /* Storage is blocked. The start settings are fine. */ }

  // A link can ask for a language (?lang=hi). From then on it is the visitor's choice.
  const address = new URL(location.href);
  const asked = address.searchParams.get('lang');
  if (languages.includes(asked)) {
    settings.lang = asked;
    address.searchParams.delete('lang');
    try {
      localStorage.setItem('edusetu.settings', JSON.stringify(settings));
      history.replaceState(null, '', address);
    } catch { /* Without storage, the language stays in the address. */ }
  }

  // The visitor's own choice, or else the browser's language.
  const wanted = [settings.lang, ...navigator.languages.map((language) => language.split('-')[0])];
  root.lang = wanted.find((language) => languages.includes(language)) ?? 'en';

  root.dataset.theme = settings.theme ?? 'auto';
  root.dataset.size = settings.size ?? 0;
  root.toggleAttribute('data-spacing', Boolean(settings.spacing));
  root.toggleAttribute('data-calm', Boolean(settings.calm));

  // The page is written in English. Hide it for a moment until the translation is in.
  if (root.lang !== 'en') {
    root.classList.add('translating');
    setTimeout(() => root.classList.remove('translating'), 4000);
  }
}

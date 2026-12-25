// Understands short requests such as "open linear equations" or "bigger text", so that
// the site can be used by voice. The phrases for each language are in site.json.
import { similarity, words } from './search.js';

const tidy = (text) => words(text).join(' ');

/** How well a name fits what was said, from 0 to 1. */
function fit(said, name) {
  const [asked, title] = [words(said), words(name)];
  if (!asked.length || !title.length) return 0;
  const part = (these, those) => these
    .reduce((sum, word) => sum + Math.max(...those.map((other) => similarity(word, other))), 0) / these.length;
  return part(asked, title) * 0.65 + part(title, asked) * 0.35;
}

/** places is a list of { name, href }. Gives { action } or { action: 'open', place }, or null. */
export function findCommand(message, commands, places) {
  const said = tidy(message);
  const length = said.split(' ').length;
  for (const [action, phrases] of Object.entries(commands)) {
    if (action === 'open') continue;
    const found = phrases.map(tidy)
      .some((phrase) => ` ${said} `.includes(` ${phrase} `) && length <= phrase.split(' ').length + 1);
    if (found) return { action };
  }
  // In English the verb comes first ("open physics"). In the other languages it often comes last.
  for (const phrase of commands.open.map(tidy)) {
    const rest = said.startsWith(`${phrase} `) ? said.slice(phrase.length)
      : said.endsWith(` ${phrase}`) ? said.slice(0, -phrase.length) : '';
    const best = places
      .map((place) => ({ place, score: rest && fit(rest, place.name) }))
      .sort((a, b) => b.score - a.score)[0];
    if (best?.score >= 0.6) return { action: 'open', place: best.place };
  }
  return null;
}

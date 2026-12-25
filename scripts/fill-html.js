// Copies the English text from public/content/en/site.json into the HTML pages, so that
// they can be read before the language files have loaded. Run "npm run fill-html" after
// changing English text. A test checks that the pages are up to date.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const site = JSON.parse(readFileSync(path.join(publicDir, 'content/en/site.json'), 'utf8'));
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

function lookUp(name) {
  const text = name.split('.').reduce((part, key) => part?.[key], site);
  if (typeof text !== 'string') throw new Error(`There is no text called "${name}" in site.json`);
  return escape(text);
}

export const pages = () => readdirSync(publicDir).filter((file) => file.endsWith('.html'));

export function filled(file) {
  return readFileSync(path.join(publicDir, file), 'utf8')
    // <h1 data-text="home.title">...</h1>
    .replace(/(<(\w+)[^>]* data-text="([\w.]+)"[^>]*>)[^<]*(<\/\2>)/g, (all, open, tag, name, close) => open + lookUp(name) + close)
    // <img alt="..." data-text-alt="about.pictureAlt">
    .replace(/ ([\w-]+)="[^"]*" data-text-\1="([\w.]+)"/g, (all, attribute, name) => ` ${attribute}="${lookUp(name)}" data-text-${attribute}="${name}"`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const file of pages()) writeFileSync(path.join(publicDir, file), filled(file));
  console.log(`Filled in ${pages().length} pages.`);
}

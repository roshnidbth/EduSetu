// The files of the site: links that work, text that exists, and generated parts that are up to date.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { freshWorker, siteFiles } from '../../scripts/cache-list.js';
import { filled, pages } from '../../scripts/fill-html.js';
import { courses, publicDir, siteText, structure } from '../../server/content.js';

const read = (file) => readFileSync(path.join(publicDir, file), 'utf8');
const scripts = readdirSync(path.join(publicDir, 'js'), { recursive: true })
  .map((file) => `js/${file}`.replaceAll('\\', '/')).filter((file) => file.endsWith('.js'));
const site = siteText('en');
const lookUp = (name) => name.split('.').reduce((part, key) => part?.[key], site);

test('the HTML pages contain the current English text ("npm run fill-html")', () => {
  for (const file of pages()) assert.equal(filled(file), read(file), file);
});

test('the list of files for offline use is up to date ("npm run cache-list")', () => {
  assert.equal(freshWorker().replaceAll('\r\n', '\n'), read('sw.js').replaceAll('\r\n', '\n'));
});

test('the files for offline use are as small as the site says', () => {
  const megabytes = siteFiles().reduce((sum, file) => sum + statSync(path.join(publicDir, file)).size, 0) / 1024 / 1024;
  assert.ok(megabytes < 1.05, `${megabytes.toFixed(2)} MB`);
});

test('every page has a title, a description, a language and the parts that all pages share', () => {
  assert.equal(pages().length, 12);
  for (const file of pages()) {
    const html = read(file);
    assert.match(html, /<html lang="en"/, file);
    assert.match(html, /<title[^>]*>[^<]{5,}<\/title>/, file);
    if (file !== '404.html') assert.match(html, /<meta name="description" content="[^"]{20,}"/, file);
    assert.match(html, /<meta name="viewport" content="width=device-width/, file);
    assert.match(html, /<main[ >]/, file);
    assert.match(html, /<noscript>/, file);
    assert.doesNotMatch(html, /\sstyle=|\son\w+=|<script(?![^>]*\ssrc=)/, `${file}: the security rules block inline styles and scripts`);
  }
});

test('every link and file name on the site leads somewhere', () => {
  const check = (from, link) => {
    if (/^(?:https?:|mailto:|data:|#|\?)/.test(link)) return;
    const base = from.endsWith('.css') || from.startsWith('js/') ? path.posix.dirname(from) : '.';
    const file = path.posix.join(base, link.split(/[?#]/)[0]);
    assert.ok(existsSync(path.join(publicDir, file)), `${from} mentions ${link}`);
  };
  for (const file of pages()) {
    for (const [, link] of read(file).matchAll(/\s(?:href|src)="([^"]+)"/g)) if (link !== '/') check(file, link);
  }
  for (const file of scripts) {
    for (const [, link] of read(file).matchAll(/from '(\.[^']+)'/g)) check(file, link);
    // Links in scripts count from the page, not from the script.
    for (const [, link] of read(file).matchAll(/['"`]([\w-]+\.html)/g)) check('index.html', link);
  }
  for (const [, link] of read('css/site.css').matchAll(/url\(['"]?([^'")]+)/g)) check('css/site.css', link);
  for (const { src } of JSON.parse(read('manifest.webmanifest')).icons) check('manifest.webmanifest', src);
  for (const course of structure.courses) check('index.html', course.image);
});

test('nothing on the site is loaded from another address', () => {
  // The first one is only a name. The other two are links that a visitor can follow.
  const allowed = ['http://www.w3.org/2000/svg', 'https://github.com/roshnidbth/EduSetu', 'https://github.com/roshnidbth/EduSetu/issues'];
  for (const file of [...pages(), ...scripts, 'css/site.css', 'sw.js', 'manifest.webmanifest']) {
    for (const [address] of read(file).matchAll(/https?:\/\/[^\s'"`<>)]+/g)) assert.ok(allowed.includes(address), `${file}: ${address}`);
  }
});

test('every text that the code asks for exists', () => {
  const asked = [];
  for (const file of scripts) {
    for (const [, name] of read(file).matchAll(/['"`]([a-z]\w*(?:\.\w+)+)['"`]/g)) if (name.split('.')[0] in site && !/\.(?:html|json)$/.test(name)) asked.push([file, name]);
  }
  for (const file of pages()) {
    for (const [, name] of read(file).matchAll(/data-text(?:-[\w-]+)?="([^"]+)"/g)) asked.push([file, name]);
  }
  assert.ok(asked.length > 150);
  for (const [file, name] of asked) assert.notEqual(lookUp(name), undefined, `${file} asks for ${name}`);
});

test('every icon that the code asks for exists', () => {
  const known = [...read('img/icons.svg').matchAll(/<symbol id="([\w-]+)"/g)].map(([, name]) => name);
  assert.ok(known.length > 15);
  for (const file of [...scripts, ...pages()]) {
    for (const [, name] of read(file).matchAll(/(?:\bicon\('|icons\.svg#)([\w-]+)/g)) assert.ok(known.includes(name), `${file} asks for the icon ${name}`);
  }
});

test('activities lead to lessons that exist', () => {
  const keys = courses('en').flatMap((course) => course.lessons.map((lesson) => lesson.key));
  for (const { key } of site.activities.list) assert.ok(keys.includes(key), key);
});

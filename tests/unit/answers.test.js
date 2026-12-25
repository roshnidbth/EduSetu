// The study helper's answers in all five languages, without a browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { answer } from '../../public/js/answers.js';
import { translator } from '../../public/js/content.js';
import { similarity } from '../../public/js/search.js';
import { courses, languages, siteText } from '../../server/content.js';

const questions = JSON.parse(readFileSync(new URL('../questions.json', import.meta.url), 'utf8'));
const page = (lang) => {
  const site = siteText(lang);
  return { lang, site, t: translator(site), courses: courses(lang) };
};

/** What the helper did, in one short text. */
function outcome(message, current) {
  const reply = answer(message, current);
  if (reply.type === 'command') return reply.place ? `open ${reply.place.href}` : reply.action;
  if (reply.type === 'found') return reply.found[0].key;
  return reply.type;
}

for (const lang of languages) {
  const current = page(lang);
  const { site } = current;

  test(`${lang}: the phrases shown as examples work`, () => {
    const shown = (text) => [...text.matchAll(/“([^”]+)”/g)].map(([, phrase]) => phrase);
    assert.deepEqual(shown(site.helper.hello).map((phrase) => outcome(phrase, current)), ['open lesson.html?course=physics&lesson=light', 'bigger']);
    assert.deepEqual(shown(site.about.for.join(' ')).map((phrase) => outcome(phrase, current)), ['open lesson.html?course=algebra&lesson=linear', 'bigger']);
    assert.equal(outcome(site.helper.hello.match(/2x[^.।,\p{L}]*11/u)[0], current), 'steps');
  });

  test(`${lang}: every phrase in the list of commands does what it should`, () => {
    for (const [action, phrases] of Object.entries(site.commands)) {
      if (action === 'open') continue;
      for (const phrase of phrases) assert.equal(outcome(phrase, current), action, phrase);
    }
  });

  test(`${lang}: every page, course and lesson opens by its name`, () => {
    // English says "open physics", the other languages say "physics open".
    const say = (name) => (lang === 'en' ? `${site.commands.open[0]} ${name}` : `${name} ${site.commands.open[0]}`);
    for (const [name, file] of Object.entries({ home: 'index', courses: 'courses', progress: 'progress', activities: 'activities', about: 'about', contact: 'contact', privacy: 'privacy' })) {
      assert.equal(outcome(say(site.nav[name]), current), `open ${file}.html`, name);
    }
    for (const course of current.courses) {
      assert.equal(outcome(say(course.title), current), `open courses.html#${course.id}`);
      for (const lesson of course.lessons) {
        assert.equal(outcome(say(lesson.title), current), `open lesson.html?course=${course.id}&lesson=${lesson.id}`);
      }
    }
  });

  test(`${lang}: the title of a lesson finds that lesson`, () => {
    for (const lesson of current.courses.flatMap((course) => course.lessons)) {
      const { found = [] } = answer(lesson.title, current);
      assert.ok(found.some(({ key }) => key === lesson.key), `${lesson.title}: ${found.map(({ key }) => key)}`);
    }
  });
}

test('students\' questions find the right lesson', (t) => {
  // "tune" was used while adjusting the search. "check" was kept aside and measured once at the end.
  const right = { tune: 0, check: 0 };
  const quiet = { tune: 0, check: 0 };
  const total = { tune: 0, check: 0, tuneOther: 0, checkOther: 0 };
  for (const lang of languages) {
    const current = page(lang);
    for (const half of ['tune', 'check']) {
      for (const [question, keys] of Object.entries(questions[lang][half])) {
        total[half] += 1;
        if (keys.includes(outcome(question, current))) right[half] += 1;
        else t.diagnostic(`${lang}, ${half}: "${question}" gave ${outcome(question, current)}`);
      }
      for (const question of questions[lang].other[half]) {
        total[`${half}Other`] += 1;
        if (outcome(question, current) === 'nothing') quiet[half] += 1;
        else t.diagnostic(`${lang}, ${half}: "${question}" has no answer in the lessons, but gave ${outcome(question, current)}`);
      }
    }
  }
  t.diagnostic(`Right lesson first: ${right.tune} of ${total.tune} (used for adjusting), ${right.check} of ${total.check} (kept aside)`);
  t.diagnostic(`"Not in the lessons": ${quiet.tune} of ${total.tuneOther} (used for adjusting), ${quiet.check} of ${total.checkOther} (kept aside)`);
  assert.ok(right.tune >= 49 && right.check >= 46, 'fewer right lessons than before');
  assert.ok(quiet.tune >= 15 && quiet.check >= 14, 'more made-up matches than before');
});

test('words with another ending or a small mistake are recognised, different words are not', () => {
  for (const [a, b] of [['equation', 'equations'], ['accelaration', 'acceleration'], ['வேகம்', 'வேகத்துக்கும்'], ['गति', 'गति']]) {
    assert.ok(similarity(a, b) > 0.5, `${a} and ${b}`);
    assert.equal(similarity(a, b), similarity(b, a));
  }
  for (const [a, b] of [['rice', 'price'], ['cat', 'car'], ['light', 'weight'], ['', 'x']]) assert.equal(similarity(a, b), 0, `${a} and ${b}`);
});

test('strange messages are answered quickly and without errors', () => {
  const current = page('en');
  const start = performance.now();
  for (const message of ['', '   ', '?!…', '😀', 'constructor', '__proto__', 'open', 'open open open', 'a'.repeat(300), 'word '.repeat(60), '<img src=x>', '\u0000']) {
    assert.ok(answer(message, current).type, message);
  }
  assert.ok(performance.now() - start < 2000);
});

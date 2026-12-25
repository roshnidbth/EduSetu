// The lessons and translations: nothing missing, nothing broken.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { figureTypes } from '../../public/js/figures.js';
import { courses, languages, lessonKeys, quizLength, siteText, structure } from '../../server/content.js';

// Each language has as many ways to say something as it needs.
const FREE_LISTS = ['commands.', 'skipWords'];

/** All texts of a file as { "home.title": "…", "about.for.0": "…" }. */
function flat(value, path = '', result = {}) {
  if (value && typeof value === 'object' && !FREE_LISTS.some((name) => path.startsWith(name))) {
    for (const [key, part] of Object.entries(value)) flat(part, path ? `${path}.${key}` : key, result);
  } else {
    result[path] = value;
  }
  return result;
}
const numbers = (text) => [...new Set(text.match(/\d+(?:[.,]\d+)*/g))].sort();
const holes = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
const scripts = { hi: /\p{Script=Devanagari}/u, bn: /\p{Script=Bengali}/u, ta: /\p{Script=Tamil}/u, te: /\p{Script=Telugu}/u };
const english = flat(siteText('en'));

test('there are three courses with five lessons in five languages', () => {
  assert.deepEqual(languages, ['en', 'hi', 'bn', 'ta', 'te']);
  assert.equal(structure.courses.length, 3);
  assert.equal(lessonKeys.length, 15);
});

for (const lang of languages) {
  test(`${lang}: all text of the site is there`, () => {
    const texts = flat(siteText(lang));
    assert.deepEqual(Object.keys(texts).sort(), Object.keys(english).sort());
    for (const [path, text] of Object.entries(texts)) {
      if (Array.isArray(text)) {
        assert.ok(text.length && text.every((line) => typeof line === 'string' && line.trim()), path);
        continue;
      }
      // English is not a translation, so it doesn't need the note about translations.
      if (path === 'nav.translated' && lang === 'en') continue;
      assert.ok(typeof text === 'string' && text.trim(), `${path} is empty`);
      assert.deepEqual(holes(text), holes(english[path]), `${path} has other {names} than the English text`);
      if (lang !== 'en' && text === english[path]) assert.doesNotMatch(text, /[a-z]{3,} [a-z]{3,}/, `${path} is still English`);
    }
  });

  test(`${lang}: every lesson is complete`, () => {
    for (const course of courses(lang)) {
      for (const name of ['title', 'subject', 'about']) assert.ok(course[name]?.trim(), `${course.id}: ${name}`);
      for (const lesson of course.lessons) {
        const same = courses('en').find(({ id }) => id === course.id).lessons.find(({ id }) => id === lesson.id);
        const where = `${lang} ${lesson.key}`;
        assert.ok(lesson.title.trim() && lesson.intro.trim(), where);
        assert.deepEqual(lesson.sections.map((section) => section.p.length), same.sections.map((section) => section.p.length), `${where}: sections`);
        assert.equal(lesson.example.steps.length, same.example.steps.length, `${where}: example`);
        assert.equal(lesson.points.length, same.points.length, `${where}: points`);
        assert.equal(lesson.quiz.length, quizLength, `${where}: quiz`);
        lesson.quiz.forEach((question, index) => {
          assert.ok(question.q.trim() && question.why.trim(), `${where}: question ${index + 1}`);
          assert.equal(new Set(question.a).size, 3, `${where}: question ${index + 1} needs three different options`);
        });
        assert.ok(figureTypes.includes(lesson.figure.type), `${where}: drawing`);
        assert.deepEqual(Object.keys(flat(lesson.figure)).sort(), Object.keys(flat(same.figure)).sort(), `${where}: text of the drawing`);
        const all = JSON.stringify(lesson);
        assert.equal(all.split('**').length % 2, 1, `${where}: a "**" is missing`);
        if (scripts[lang]) assert.match(lesson.intro, scripts[lang], `${where}: wrong script`);
        // A changed number would make an answer wrong. (Explanations may say "3 lakh" for 300,000.)
        const parts = ({ quiz, example, points }) => flat({ quiz, example, points });
        const sameParts = parts(same);
        for (const [path, text] of Object.entries(parts(lesson))) {
          if (typeof text === 'string') assert.deepEqual(numbers(text), numbers(sameParts[path]), `${where}, ${path}: ${text}`);
        }
      }
    }
  });
}

test('the right answers are spread over all three places', () => {
  const places = structure.courses.flatMap((course) => course.lessons.flatMap((lesson) => lesson.answers));
  assert.ok(places.every((place) => [0, 1, 2].includes(place)));
  for (const place of [0, 1, 2]) assert.ok(places.filter((other) => other === place).length >= 10);
});

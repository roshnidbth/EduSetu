import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bestScore, calendar, cleanProgress, clearProgress, dayKey, doneCount, emptyProgress, isDone, lessonDone, lessonOpened,
  mergeProgress, nextLesson, quizTaken, recentActivity, streak,
} from '../../public/js/progress.js';

const DAY = 24 * 60 * 60 * 1000;
const noon = new Date(2026, 11, 24, 12).getTime();
const keys = ['algebra/variables', 'algebra/linear', 'physics/motion', 'physics/newton'];

test('opening, finishing and quiz results are recorded', () => {
  let progress = lessonOpened(emptyProgress(), keys[0], noon);
  assert.deepEqual(progress.lessons, { [keys[0]]: { openedAt: noon } });
  assert.deepEqual(progress.days, {}, 'only opening a lesson is not a day of learning');

  progress = quizTaken(progress, keys[0], 1, noon + 1);
  progress = lessonDone(progress, keys[0], noon + 2);
  assert.deepEqual(progress.lessons[keys[0]], { openedAt: noon, scores: { 1: noon + 1 }, doneAt: noon + 2 });
  assert.ok(progress.days['2026-12-24']);
  assert.ok(isDone(progress, keys[0]));
  assert.equal(doneCount(progress, keys), 1);
});

test('a worse quiz result does not replace a better one', () => {
  const good = quizTaken(emptyProgress(), keys[0], 3, noon);
  const later = quizTaken(good, keys[0], 1, noon + 5);
  assert.equal(bestScore(later, keys[0]), 3);
  assert.equal(bestScore(quizTaken(later, keys[1], 0, noon), keys[1]), 0, 'no right answers is a result too');
  assert.equal(bestScore(later, keys[2]), undefined);
  assert.deepEqual(good.lessons[keys[0]].scores, { 3: noon }, 'the old record is not changed');
});

test('two devices can be joined in any order', () => {
  // Makes many random records, the way two phones and a laptop could have them.
  let seed = 7;
  const random = (limit) => { seed = (seed * 16807) % 2147483647; return seed % limit; };
  const record = () => {
    let progress = random(6) === 0 ? clearProgress(noon + random(10) * DAY) : emptyProgress();
    for (let i = random(12); i > 0; i -= 1) {
      const [key, time] = [keys[random(keys.length)], noon + random(20) * DAY + random(1000)];
      progress = [lessonOpened, lessonDone, (old, name, when) => quizTaken(old, name, random(4), when)][random(3)](progress, key, time);
    }
    return progress;
  };
  for (let i = 0; i < 500; i += 1) {
    const [a, b, c] = [record(), record(), record()];
    const merged = mergeProgress(a, b);
    assert.deepEqual(merged, mergeProgress(b, a), 'the order does not matter');
    assert.deepEqual(mergeProgress(merged, c), mergeProgress(a, mergeProgress(b, c)), 'nor does the grouping');
    assert.deepEqual(mergeProgress(merged, a), merged, 'sending the same record again changes nothing');
  }
});

test('clearing also clears a copy that was offline, but keeps what came later', () => {
  const phone = lessonDone(emptyProgress(), keys[0], noon);
  const laptop = lessonDone(clearProgress(noon + 10), keys[1], noon + 20);
  const merged = mergeProgress(phone, laptop);
  assert.deepEqual(Object.keys(merged.lessons), [keys[1]]);
  assert.equal(merged.clearedAt, noon + 10);
});

test('a record from outside is cut down to what a real one can contain', () => {
  const clean = (input) => cleanProgress(input, keys, 3, noon);
  for (const nonsense of [null, 'x', 7, [], { lessons: 'x', days: 5 }, { lessons: null }]) {
    assert.deepEqual(clean(nonsense), emptyProgress());
  }
  const dirty = JSON.parse(`{
    "clearedAt": -5, "extra": "${'x'.repeat(50)}",
    "lessons": {
      "algebra/variables": { "openedAt": 5, "doneAt": "yesterday", "scores": { "99": 5, "x": 5 }, "note": "<script>" },
      "algebra/linear": { "scores": { "2": ${noon + 90 * DAY}, "3": "all of them" } },
      "physics/motion": { "scores": "many" },
      "no/such-lesson": { "openedAt": 5 },
      "__proto__": { "openedAt": 5 }
    },
    "days": { "2026-12-24": 5, "2026-12-25": 5, "2027-01-20": 5, "today": 5, "__proto__": 5 }
  }`);
  assert.deepEqual(clean(dirty), {
    clearedAt: 0,
    lessons: { 'algebra/variables': { openedAt: 5 }, 'algebra/linear': { scores: { 2: noon } } },
    days: { '2026-12-24': 5, '2026-12-25': 5 },
  });
  assert.equal({}.openedAt, undefined);
});

test('the streak counts days in a row', () => {
  const learnedOn = (...daysAgo) => daysAgo.reduce((progress, days) => lessonDone(progress, keys[0], noon - days * DAY), emptyProgress());
  assert.deepEqual(streak(emptyProgress(), noon), { count: 0, today: false });
  assert.deepEqual(streak(learnedOn(0), noon), { count: 1, today: true });
  assert.deepEqual(streak(learnedOn(1, 2, 3), noon), { count: 3, today: false }, 'there is still time to learn something today');
  assert.deepEqual(streak(learnedOn(0, 1, 3, 4), noon), { count: 2, today: true });
  assert.deepEqual(streak(learnedOn(2, 3), noon), { count: 0, today: false });
});

test('the calendar shows five whole weeks up to this one', () => {
  const days = calendar(lessonDone(emptyProgress(), keys[0], noon), noon);
  assert.equal(days.length, 35);
  assert.equal(new Date(days[0].time).getDay(), 0);
  assert.deepEqual(days.filter((day) => day.today).map((day) => dayKey(day.time)), ['2026-12-24']);
  assert.deepEqual(days.filter((day) => day.active).map((day) => dayKey(day.time)), ['2026-12-24']);
  assert.equal(days.filter((day) => day.future).length, 2, 'the 24th is a Thursday');
});

test('the next lesson is the one left half-way, or the next one in the same course', () => {
  assert.equal(nextLesson(emptyProgress(), keys), keys[0]);
  assert.equal(nextLesson(lessonDone(emptyProgress(), 'physics/motion', noon), keys), 'physics/newton');
  const halfWay = lessonOpened(lessonDone(emptyProgress(), 'physics/motion', noon), 'algebra/linear', noon - DAY);
  assert.equal(nextLesson(halfWay, keys), 'algebra/linear');
  assert.equal(nextLesson(keys.reduce((progress, key) => lessonDone(progress, key, noon), emptyProgress()), keys), null);
});

test('recent activity has one line for each lesson, newest first', () => {
  let progress = lessonOpened(emptyProgress(), keys[0], noon);
  progress = lessonDone(quizTaken(progress, keys[1], 2, noon + 1), keys[1], noon + 2);
  progress = quizTaken(progress, keys[2], 0, noon + 3);
  assert.deepEqual(recentActivity(progress), [
    { key: keys[2], type: 'quiz', time: noon + 3, score: 0 },
    { key: keys[1], type: 'done', time: noon + 2, score: 2 },
    { key: keys[0], type: 'opened', time: noon },
  ]);
});

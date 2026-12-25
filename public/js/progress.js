// How progress is recorded and joined. The browser and the server both use this file.
//
// A record only holds times: when a lesson was last opened, when it was finished, when
// each quiz score was last reached, and so on. Joining two copies keeps the newest time
// of each and drops what is older than the last "clear". That gives the same result in
// any order, so a phone that was offline for a week can catch up without losing anything.

const DAYS_KEPT = 400;

export const emptyProgress = () => ({ clearedAt: 0, lessons: {}, days: {} });

/** The date on this device, such as "2026-12-24". */
export function dayKey(time) {
  const date = new Date(time);
  const two = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const copy = (progress) => structuredClone(progress);

export function lessonOpened(progress, key, now = Date.now()) {
  const next = copy(progress);
  next.lessons[key] = { ...next.lessons[key], openedAt: now };
  return next;
}

export function lessonDone(progress, key, now = Date.now()) {
  const next = copy(progress);
  next.lessons[key] = { ...next.lessons[key], doneAt: now };
  next.days[dayKey(now)] = now;
  return next;
}

export function quizTaken(progress, key, score, now = Date.now()) {
  const next = copy(progress);
  next.lessons[key] = joinLessons(next.lessons[key], { scores: { [score]: now } }, 0);
  next.days[dayKey(now)] = now;
  return next;
}

export const clearProgress = (now = Date.now()) => ({ ...emptyProgress(), clearedAt: now });

/** Joins two lists of times, such as { openedAt: 5, doneAt: 9 }. */
function newest(a, b, clearedAt) {
  const times = {};
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const time = Math.max(a[name] ?? 0, b[name] ?? 0);
    if (time > clearedAt) times[name] = time;
  }
  return times;
}

function joinLessons({ scores: scoresA = {}, ...a } = {}, { scores: scoresB = {}, ...b } = {}, clearedAt = 0) {
  const lesson = newest(a, b, clearedAt);
  const scores = newest(scoresA, scoresB, clearedAt);
  if (Object.keys(scores).length) lesson.scores = scores;
  return lesson;
}

export function mergeProgress(a, b) {
  const clearedAt = Math.max(a.clearedAt, b.clearedAt);
  const merged = { clearedAt, lessons: {}, days: {} };
  for (const key of new Set([...Object.keys(a.lessons), ...Object.keys(b.lessons)])) {
    const lesson = joinLessons(a.lessons[key], b.lessons[key], clearedAt);
    if (Object.keys(lesson).length) merged.lessons[key] = lesson;
  }
  const days = Object.entries(newest(a.days, b.days, clearedAt)).sort(([dayA], [dayB]) => (dayA < dayB ? -1 : 1));
  merged.days = Object.fromEntries(days.slice(-DAYS_KEPT));
  return merged;
}

/** Keeps only what a real progress record can contain. Use it on anything that comes from outside. */
export function cleanProgress(input, lessonKeys, quizLength, now = Date.now()) {
  const clean = emptyProgress();
  const time = (value) => (Number.isSafeInteger(value) && value > 0 ? Math.min(value, now) : 0);
  if (!input || typeof input !== 'object') return clean;
  clean.clearedAt = time(input.clearedAt);
  for (const key of lessonKeys) {
    const lesson = Object.hasOwn(input.lessons ?? {}, key) ? input.lessons[key] : null;
    if (!lesson || typeof lesson !== 'object') continue;
    const kept = {};
    if (time(lesson.openedAt)) kept.openedAt = time(lesson.openedAt);
    if (time(lesson.doneAt)) kept.doneAt = time(lesson.doneAt);
    for (let score = 0; score <= quizLength; score += 1) {
      if (time(lesson.scores?.[score])) kept.scores = { ...kept.scores, [score]: time(lesson.scores[score]) };
    }
    if (Object.keys(kept).length) clean.lessons[key] = kept;
  }
  // A learner in another time zone can already be in tomorrow, but no further.
  const lastDay = dayKey(now + 24 * 60 * 60 * 1000);
  const days = Object.entries(input.days ?? {})
    .filter(([day, value]) => /^20\d\d-[01]\d-[0-3]\d$/.test(day) && day <= lastDay && time(value));
  for (const [day, value] of days.slice(-DAYS_KEPT)) clean.days[day] = time(value);
  return clean;
}

/** Days in a row with something learned. Today only counts once something is done today. */
export function streak(progress, now = Date.now()) {
  const day = new Date(now);
  day.setHours(12, 0, 0, 0);
  const today = Boolean(progress.days[dayKey(day)]);
  if (!today) day.setDate(day.getDate() - 1);
  let count = 0;
  while (progress.days[dayKey(day)]) {
    count += 1;
    day.setDate(day.getDate() - 1);
  }
  return { count, today };
}

/** Whole weeks from Sunday to Saturday, ending with this week. */
export function calendar(progress, now = Date.now(), weeks = 5) {
  const today = new Date(now);
  today.setHours(12, 0, 0, 0);
  const day = new Date(today);
  day.setDate(day.getDate() - day.getDay() - 7 * (weeks - 1));
  return Array.from({ length: weeks * 7 }, () => {
    const cell = { time: day.getTime(), active: Boolean(progress.days[dayKey(day)]), today: +day === +today, future: day > today };
    day.setDate(day.getDate() + 1);
    return cell;
  });
}

export const isDone = (progress, key) => Boolean(progress.lessons[key]?.doneAt);
export const doneCount = (progress, keys) => keys.filter((key) => isDone(progress, key)).length;

/** The best quiz score for a lesson, or undefined if the quiz wasn't taken. */
export const bestScore = (progress, key) => Object.keys(progress.lessons[key]?.scores ?? {}).map(Number).sort().at(-1);

/** One line for each lesson, newest first: finished, quiz taken, or only opened. */
export function recentActivity(progress, limit = 5) {
  return Object.entries(progress.lessons)
    .map(([key, { openedAt = 0, doneAt = 0, scores = {} }]) => {
      const scoredAt = Math.max(0, ...Object.values(scores));
      const score = bestScore(progress, key);
      if (doneAt) return { key, type: 'done', time: Math.max(doneAt, scoredAt), score };
      if (scoredAt) return { key, type: 'quiz', time: scoredAt, score };
      return { key, type: 'opened', time: openedAt };
    })
    .sort((a, b) => b.time - a.time)
    .slice(0, limit);
}

/** What to learn next: the lesson left half-way, or the next one in the same course. */
export function nextLesson(progress, keys) {
  const open = keys.filter((key) => !isDone(progress, key));
  const started = open
    .filter((key) => progress.lessons[key]?.openedAt)
    .sort((a, b) => progress.lessons[b].openedAt - progress.lessons[a].openedAt);
  if (started.length) return started[0];
  const lastDone = keys
    .filter((key) => isDone(progress, key))
    .sort((a, b) => progress.lessons[b].doneAt - progress.lessons[a].doneAt)[0];
  const sameCourse = lastDone && open.find((key) => key.split('/')[0] === lastDone.split('/')[0]);
  return sameCourse || open[0] || null;
}

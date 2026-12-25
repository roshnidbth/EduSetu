// Finds the part of the lessons that answers a question. It runs in the browser,
// so it works offline and nobody else sees the question.
//
// Each lesson is cut into passages. A passage scores points for every word it shares
// with the question. Rare words count for more, and so do words in a heading and
// words that the passage explains (the bold ones).

export const words = (text) => text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

const plain = (text) => text.replaceAll('**', '');
const boldParts = (text) => (text.match(/\*\*[^*]+\*\*/g) ?? []).map(words);

// Bengali, Tamil and Telugu put endings on their words where English uses "of" or "in":
// வேகம் (speed) becomes வேகத்துக்கும் (and to speed). There the beginning is what counts.
const addsEndings = /^[\p{Script=Bengali}\p{Script=Tamil}\p{Script=Telugu}]/u;

function pairs(word) {
  const found = new Set();
  for (let i = 0; i < word.length - 1; i += 1) found.add(word.slice(i, i + 2));
  return found;
}

/**
 * 1 for the same word, 0 for a different one, and something in between for words that
 * only have another ending ("equation" and "equations") or a small spelling mistake.
 */
export function similarity(a, b) {
  if (a === b) return 1;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length < 4 || short[0] !== long[0]) return 0;
  let same = 0;
  while (same < short.length && short[same] === long[same]) same += 1;
  let best = same / long.length;
  if (addsEndings.test(short) && same >= 3) best = Math.max(best, same / short.length);
  if (short.length >= long.length / 2) {
    const [pairsA, pairsB] = [pairs(a), pairs(b)];
    const shared = [...pairsA].filter((pair) => pairsB.has(pair)).length;
    best = Math.max(best, (2 * shared) / (pairsA.size + pairsB.size));
  }
  return best >= 0.6 ? best * 0.9 : 0;
}

export function buildIndex(courses) {
  const passages = courses.flatMap((course) => course.lessons.flatMap((lesson) => {
    const passage = (heading, text, value = 1) => ({
      key: lesson.key, lesson: lesson.title, heading, text: plain(text), value, explains: boldParts(text),
    });
    return [
      passage(lesson.title, lesson.intro),
      ...lesson.sections.map((section) => passage(section.h, section.p.join(' '))),
      // An explanation is a better answer than an example that uses the same words.
      passage(lesson.example.q, lesson.example.steps.join(' '), 0.75),
      passage(lesson.title, lesson.points.join(' ')),
    ];
  }));

  const passagesWith = new Map();
  for (const passage of passages) {
    passage.counts = new Map();
    const add = (text, weight) => {
      for (const word of words(text)) passage.counts.set(word, (passage.counts.get(word) ?? 0) + weight);
    };
    add(passage.text, 1);
    add(passage.heading, 2);
    add(passage.lesson, 1);
    for (const word of passage.counts.keys()) passagesWith.set(word, (passagesWith.get(word) ?? 0) + 1);
  }
  return { passages, passagesWith };
}

/** From 0 to 1: how well a term the passage explains fits the words of the question. */
function explains(passage, asked) {
  const fit = (these, those) => these
    .reduce((sum, word) => sum + Math.max(...those.map((other) => similarity(word, other))), 0) / these.length;
  return Math.max(0, ...passage.explains.map((term) => fit(term, asked) * fit(asked, term)));
}

export function searchLessons({ passages, passagesWith }, question, skipWords = []) {
  const skip = new Set(skipWords.flatMap(words));
  const asked = [...new Set(words(question))].filter((word) => !skip.has(word) && !/^\p{N}+$/u.test(word));
  if (!asked.length) return [];

  const known = [...passagesWith.keys()];
  const terms = asked.map((word) => {
    const matches = known
      .map((other) => ({ other, alike: similarity(word, other) }))
      .filter(({ alike }) => alike > 0)
      .sort((a, b) => b.alike - a.alike);
    // A word that is nowhere in the lessons counts as very rare, so the answer gets less sure.
    const weight = Math.log(1 + passages.length / (passagesWith.get(matches[0]?.other) ?? 0.5));
    return { matches, weight };
  });
  const possible = terms.reduce((sum, { weight }) => sum + weight, 0);

  const results = passages.map((passage) => {
    let score = 0;
    let matched = 0;
    for (const { matches, weight } of terms) {
      const here = matches.filter(({ other }) => passage.counts.has(other));
      if (!here.length) continue;
      const often = ({ other }) => (2.2 * passage.counts.get(other)) / (passage.counts.get(other) + 1.2);
      score += weight * Math.max(...here.map((match) => match.alike * often(match)));
      matched += weight * here[0].alike;
    }
    // How much of the question this passage speaks about, from 0 to 1.
    const sure = matched / possible;
    return { passage, sure, score: score * sure * passage.value * (1 + 2 * explains(passage, asked) ** 2) };
  });

  const good = results.filter((result) => result.sure >= 0.5).sort((a, b) => b.score - a.score);
  const seen = new Set();
  return good
    .filter(({ passage, score }) => score >= good[0].score * 0.5 && !seen.has(passage.key) && seen.add(passage.key))
    .slice(0, 3)
    .map(({ passage, score, sure }) => ({
      key: passage.key, lesson: passage.lesson, heading: passage.heading, text: passage.text, score, sure,
    }));
}

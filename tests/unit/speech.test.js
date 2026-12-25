import assert from 'node:assert/strict';
import { test } from 'node:test';
import { speakable } from '../../public/js/speech.js';
import { languages, siteText } from '../../server/content.js';

test('signs are read as words', () => {
  const { speak } = siteText('en');
  const read = (text) => speakable(text, speak);
  assert.equal(read('A samosa costs ₹12.50.'), 'A samosa costs 12.50 rupees.');
  assert.doesNotMatch(read('**Speed** = distance ÷ time'), /[*=÷]/);
  assert.doesNotMatch(read('x² − 5x + 6 = 0'), /[²−+=]/);
});

test('every sign has a word in every language', () => {
  for (const lang of languages) {
    const { speak } = siteText(lang);
    for (const sign of Object.keys(siteText('en').speak)) {
      assert.ok(speak[sign]?.trim(), `${lang}: ${sign}`);
      assert.ok(!speakable(`3 ${sign} 4`, speak).includes(sign), `${lang}: ${sign} is not replaced`);
    }
  }
});

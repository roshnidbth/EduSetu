import assert from 'node:assert/strict';
import { test } from 'node:test';
import { solve } from '../../public/js/solver.js';

/** The answer in the last useful step, such as "x = 4" or "2, 3". */
function answer(message) {
  const steps = solve(message);
  if (!steps) return null;
  const { key, values } = steps.findLast((step) => step.key !== 'collect' && step.key !== 'divide');
  if (key === 'check') return values.eq;
  if (key === 'twoRoots' || key === 'twoAbout') return `${key === 'twoAbout' ? 'about ' : ''}${values.n1}, ${values.n2}`;
  return key === 'oneRoot' || key === 'value' ? values.n : key;
}

test('equations with one letter are solved exactly', () => {
  const list = {
    '2x + 3 = 11': 'x = 4',
    'solve 3x − 4 = 11 for x': 'x = 5',
    'Please solve: 5(x - 2) = 3x + 4': 'x = 7',
    '3y = 1': 'y = 1/3',
    '0.5a + 1.25 = 2': 'a = 3/2',
    '10 = 4 - 2n': 'n = −3',
    '(x + 1)/2 = 3': 'x = 5',
    'x = 7': 'x = 7',
    'x + 1 = x + 1': 'always',
    'x + 1 = x + 2': 'never',
    'x² − 5x + 6 = 0': '2, 3',
    'x^2 + 7x + 10 = 0': '−5, −2',
    'x² = 9': '−3, 3',
    '2x² + 4x + 2 = 0': '−1',
    'x² + 2x + 5 = 0': 'noReal',
    'x² = 2': 'about −1.41, 1.41',
    '6x² - x - 1 = 0': '−1/3, 1/2',
    '(x - 1)(x - 4) = 0': '1, 4',
    'इसे हल करो 2x + 3 = 11': 'x = 4',
    '2x + 3 = 11 ను సాధించండి': 'x = 4',
  };
  for (const [question, expected] of Object.entries(list)) assert.equal(answer(question), expected, question);
});

test('every answer fits the equation it came from', () => {
  for (let a = -4; a <= 4; a += 1) {
    for (let b = -4; b <= 4; b += 1) {
      for (let c = -4; c <= 4; c += 1) {
        const steps = solve(`${a}x² + ${b}x + ${c} = 0`);
        const last = steps.at(-1);
        const value = (text) => { const [top, bottom = 1] = text.replace('−', '-').split('/').map(Number); return top / bottom; };
        const roots = { twoRoots: ['n1', 'n2'], twoAbout: ['n1', 'n2'], oneRoot: ['n'] }[last.key]?.map((name) => value(last.values[name]))
          ?? (last.key === 'check' ? [value(last.values.eq.split(' = ')[1])] : []);
        const allowed = last.key === 'twoAbout' ? 0.15 : 1e-9;
        for (const x of roots) assert.ok(Math.abs(a * x * x + b * x + c) < allowed, `${a}x² + ${b}x + ${c} at ${x}`);
        const inside = b * b - 4 * a * c;
        const count = a ? Math.sign(inside) + 1 : b ? 1 : 0;
        assert.equal(roots.length, count, `${a}x² + ${b}x + ${c} has ${count} answers`);
      }
    }
  }
});

test('plain sums are worked out', () => {
  assert.equal(answer('12 × (3 + 4)'), '84');
  assert.equal(answer('7 ÷ 2'), '7/2');
  assert.equal(answer('2^3 - 10 ='), '−2');
});

test('what it cannot solve, it says so', () => {
  for (const question of ['x^3 = 8', 'x + y = 5', '1/x = 2', 'x^9 = 1', '5/0 + x = 1']) {
    assert.equal(answer(question), 'tooHard', question);
  }
});

test('ordinary questions are left to the lessons', () => {
  for (const question of ['What is friction?', 'why = ?', '', '300 years', 'F = ma', 'lesson 3', '10-12 students', 'x', '= 5', '2 +']) {
    const steps = solve(question);
    assert.ok(steps === null || question === 'F = ma' || question === '10-12 students', `${question}: ${JSON.stringify(steps)}`);
  }
});

test('long or strange input is handled quickly', () => {
  const start = performance.now();
  for (const text of ['('.repeat(5000), '9'.repeat(5000), 'x='.repeat(3000), '((((x+1)^4)^4)^4)^4 = 1', '-'.repeat(200), `${'(x+1)'.repeat(60)}=0`]) solve(text);
  assert.ok(performance.now() - start < 1000);
});

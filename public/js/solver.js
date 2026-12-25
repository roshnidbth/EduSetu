// Solves equations with one letter, up to squares, and lists the steps.
// All arithmetic uses fractions of whole numbers, so 1/3 stays exactly 1/3.

const SUPERSCRIPTS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4' };
const MATH = String.raw`\d+\-−–*×·/÷^⁰¹²³⁴().=\s`;

class NotMath extends Error {}
class TooHard extends Error {}

const abs = (n) => (n < 0n ? -n : n);
const gcd = (a, b) => (b ? gcd(b, a % b) : abs(a));

class Fraction {
  constructor(top, bottom = 1n) {
    if (bottom === 0n) throw new TooHard('Division by zero');
    const shared = (gcd(top, bottom) || 1n) * (bottom < 0n ? -1n : 1n);
    this.top = top / shared;
    this.bottom = bottom / shared;
  }
  plus(other) { return new Fraction(this.top * other.bottom + other.top * this.bottom, this.bottom * other.bottom); }
  minus(other) { return this.plus(other.negative()); }
  times(other) { return new Fraction(this.top * other.top, this.bottom * other.bottom); }
  over(other) { return new Fraction(this.top * other.bottom, this.bottom * other.top); }
  negative() { return new Fraction(-this.top, this.bottom); }
  isZero() { return this.top === 0n; }
  isOne() { return this.top === 1n && this.bottom === 1n; }
  toNumber() { return Number(this.top) / Number(this.bottom); }
  toString() { return `${this.top < 0n ? '−' : ''}${abs(this.top)}${this.bottom === 1n ? '' : `/${this.bottom}`}`; }
}

const ZERO = new Fraction(0n);
const whole = (number) => new Fraction(BigInt(number));

// A polynomial is a list of fractions: [6, −5, 1] is 6 − 5x + x².
const tidy = (terms) => {
  const result = [...terms];
  while (result.length > 1 && result.at(-1).isZero()) result.pop();
  return result;
};
const add = (a, b) => tidy(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? ZERO).plus(b[i] ?? ZERO)));
const negate = (a) => a.map((term) => term.negative());
const multiply = (a, b) => {
  const result = Array(a.length + b.length - 1).fill(ZERO);
  a.forEach((x, i) => b.forEach((y, j) => { result[i + j] = result[i + j].plus(x.times(y)); }));
  if (tidy(result).length > 5) throw new TooHard('The powers are too high');
  return tidy(result);
};

/** Reads something like "2(x + 3) − 4x" into a polynomial. */
function read(source, letter) {
  const text = source
    .replace(/[⁰¹²³⁴]+/g, (signs) => `^${[...signs].map((sign) => SUPERSCRIPTS[sign]).join('')}`)
    .replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  let position = 0;
  const next = () => text[position];
  const take = (sign) => next() === sign && Boolean(position += 1);

  function sum() {
    let result = product();
    for (;;) {
      if (take('+')) result = add(result, product());
      else if (take('-')) result = add(result, negate(product()));
      else return result;
    }
  }
  function product() {
    let result = signed();
    for (;;) {
      if (take('*')) result = multiply(result, signed());
      else if (take('/')) {
        const divisor = signed();
        if (divisor.length > 1) throw new TooHard('Division by a letter');
        result = result.map((term) => term.over(divisor[0]));
      } else if (next() && /[a-z(\d]/i.test(next())) result = multiply(result, power());
      else return result;
    }
  }
  function signed() {
    if (take('-')) return negate(signed());
    if (take('+')) return signed();
    return power();
  }
  function power() {
    const base = value();
    if (!take('^')) return base;
    const digits = /^\d+/.exec(text.slice(position))?.[0];
    if (!digits) throw new NotMath('A power needs a number');
    position += digits.length;
    if (Number(digits) > 4) throw new TooHard('The powers are too high');
    let result = [whole(1)];
    for (let i = 0; i < Number(digits); i += 1) result = multiply(result, base);
    return result;
  }
  function value() {
    if (take('(')) {
      const inside = sum();
      if (!take(')')) throw new NotMath('A bracket is missing');
      return inside;
    }
    const number = /^(\d+)(?:\.(\d+))?/.exec(text.slice(position));
    if (number) {
      position += number[0].length;
      const decimals = number[2] ?? '';
      return [new Fraction(BigInt(number[1] + decimals), 10n ** BigInt(decimals.length))];
    }
    if (letter && next()?.toLowerCase() === letter) {
      position += 1;
      return [ZERO, whole(1)];
    }
    throw new NotMath('Something is missing');
  }

  const result = sum();
  if (position < text.length) throw new NotMath('Something is left over');
  return result;
}

const POWERS = ['', '', '²', '³', '⁴'];

/** Writes a polynomial the way a textbook does: "x² − 5x + 6". */
function write(terms, letter) {
  const parts = terms
    .map((term, power) => ({ term, power }))
    .filter(({ term }) => !term.isZero())
    .reverse()
    .map(({ term, power }, index) => {
      const size = new Fraction(abs(term.top), term.bottom);
      const number = size.bottom === 1n || !power ? `${size}` : `(${size})`;
      const body = power ? `${size.isOne() ? '' : number}${letter}${POWERS[power]}` : number;
      if (!index) return `${term.top < 0n ? '−' : ''}${body}`;
      return `${term.top < 0n ? '−' : '+'} ${body}`;
    });
  return parts.join(' ') || '0';
}

const squareRoot = (n) => {
  if (n < 0n) return null;
  let root = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (root * root > n) root -= 1n;
  while ((root + 1n) * (root + 1n) <= n) root += 1n;
  return root * root === n ? root : null;
};
const exactRoot = (fraction) => {
  const [top, bottom] = [squareRoot(fraction.top), squareRoot(fraction.bottom)];
  return top === null || bottom === null ? null : new Fraction(top, bottom);
};
const rounded = (number) => String(Math.round(number * 100) / 100).replace('-', '−');

function linear(left, right, letter) {
  const steps = [];
  const factor = add(left, negate(right))[1] ?? ZERO;
  const number = right[0].minus(left[0]);
  if (factor.isZero()) return [{ key: number.isZero() ? 'always' : 'never', values: { x: letter } }];

  const answer = number.over(factor);
  const collected = `${write([ZERO, factor], letter)} = ${number}`;
  if (collected !== `${write(left, letter)} = ${write(right, letter)}`) {
    steps.push({ key: 'collect', values: { x: letter, eq: collected } });
  }
  if (!factor.isOne()) steps.push({ key: 'divide', values: { n: `${factor}`, eq: `${letter} = ${answer}` } });
  const both = left.reduce((sum, term, power) => sum.plus(power ? term.times(answer) : term), ZERO);
  steps.push({ key: 'check', values: { eq: `${letter} = ${answer}`, n: `${both}` } });
  return steps;
}

function quadratic(left, right, letter) {
  const terms = add(left, negate(right));
  const [c, b, a] = terms;
  const steps = [];
  const standard = `${write(terms, letter)} = 0`;
  if (standard !== `${write(left, letter)} = ${write(right, letter)}`) steps.push({ key: 'standard', values: { eq: standard } });
  steps.push({ key: 'abc', values: { a: `${a}`, b: `${b}`, c: `${c}` } });

  const inside = b.times(b).minus(whole(4).times(a).times(c));
  steps.push({ key: 'disc', values: { d: `${inside}` } });
  if (inside.top < 0n) return [...steps, { key: 'noReal', values: {} }];

  const twoA = whole(2).times(a);
  if (inside.isZero()) return [...steps, { key: 'oneRoot', values: { x: letter, n: `${b.negative().over(twoA)}` } }];

  const root = exactRoot(inside);
  if (root) {
    const answers = [b.negative().minus(root).over(twoA), b.negative().plus(root).over(twoA)]
      .sort((p, q) => p.toNumber() - q.toNumber());
    return [...steps, { key: 'twoRoots', values: { x: letter, n1: `${answers[0]}`, n2: `${answers[1]}` } }];
  }
  const answers = [-1, 1]
    .map((sign) => (-b.toNumber() + sign * Math.sqrt(inside.toNumber())) / twoA.toNumber())
    .sort((p, q) => p - q);
  return [...steps, { key: 'twoAbout', values: { x: letter, n1: rounded(answers[0]), n2: rounded(answers[1]) } }];
}

const spaced = (text) => text.replace(/\s+/g, '').replace(/[-–]/g, '−').replace(/\^2/g, '²').replace(/\^3/g, '³')
  .replace(/\*/g, '×').replace(/([=+×÷]|(?<=[\da-z)²³])−)/gi, ' $1 ');

/**
 * Looks for an equation (or a plain sum) in a message.
 * Gives null if there is none, or a list of steps: { key, values }.
 */
export function solve(message) {
  const question = message.slice(0, 200).replace(/\bfor [a-z]\b|\b[a-z] *= *\?/gi, ' ');
  // Words split the message; what is left between them can be maths.
  const pieces = question.split(new RegExp(`[a-z]{2,}|[^a-z${MATH}]+`, 'i')).map((piece) => piece.trim());
  const equation = pieces.find((piece) => /^[^=]*[a-z\d][^=]*=[^=]*[a-z\d][^=]*$/i.test(piece) && /[a-z]/i.test(piece));

  try {
    if (!equation) {
      const sum = question.trim().replace(/\s*(=\s*)?\??$/, '');
      const isSum = new RegExp(`^[${MATH}]+$`).test(sum) && /\d\s*[-+−–*×·/÷^(]\s*[\d(]/.test(sum) && !sum.includes('=');
      return isSum ? [{ key: 'value', values: { sum: spaced(sum), n: `${read(sum)[0]}` } }] : null;
    }
    const letters = new Set(equation.toLowerCase().match(/[a-z]/g));
    if (letters.size > 1) throw new TooHard('More than one letter');
    const [letter] = letters;
    const [left, right] = equation.split('=').map((side) => read(side, letter));
    const start = spaced(equation);
    const simple = `${write(left, letter)} = ${write(right, letter)}`;
    const steps = [{ key: 'start', values: { eq: start } }];
    if (simple !== start) steps.push({ key: 'simplify', values: { eq: simple } });
    const degree = add(left, negate(right)).length - 1;
    if (degree > 2) throw new TooHard('The powers are too high');
    return [...steps, ...(degree === 2 ? quadratic : linear)(left, right, letter)];
  } catch (error) {
    if (error instanceof TooHard) return [{ key: 'tooHard', values: {} }];
    if (error instanceof NotMath) return null;
    throw error;
  }
}

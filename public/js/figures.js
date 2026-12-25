// The pictures in the lessons that change when you move a slider.
//
// Each figure has a list of sliders and a draw function. The draw function gets the
// slider values and gives back the drawing and one sentence that says what it shows.
// That sentence is on the page too, so nothing depends on seeing the picture.
import { fillIn } from './content.js';
import { h, svg } from './dom.js';

const WIDTH = 480;
const number = (value) => String(Math.round(value * 100) / 100).replace('-', '−');

// ---- Drawing helpers ----

const line = (x1, y1, x2, y2, style = 'f-axis') => svg('line', { x1, y1, x2, y2, class: style });
const box = (x, y, width, height, style) => svg('rect', { x, y, width, height, class: style });
const dot = (cx, cy, r = 6, style = 'f-accent') => svg('circle', { cx, cy, r, class: style });
const label = (x, y, text, anchor = 'middle', style = 'f-text') => svg('text', { x, y, 'text-anchor': anchor, class: style }, String(text));

function arrow(x1, y1, x2, y2, style) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const corner = (turn, size) => `${x2 - size * Math.cos(angle + turn)},${y2 - size * Math.sin(angle + turn)}`;
  return [
    svg('line', { x1, y1, x2: x2 - 8 * Math.cos(angle), y2: y2 - 8 * Math.sin(angle), class: `${style}-line` }),
    svg('polygon', { points: `${x2},${y2} ${corner(0.45, 15)} ${corner(-0.45, 15)}`, class: style }),
  ];
}

/** Two axes with numbers. Gives back the drawing and functions from values to places. */
function axes({ x, y, xLabel = '', yLabel = '', height = 290 }) {
  const area = { left: 52, right: WIDTH - 14, top: yLabel ? 42 : 12, bottom: height - (xLabel ? 54 : 32) };
  const X = (value) => area.left + ((value - x.min) / (x.max - x.min)) * (area.right - area.left);
  const Y = (value) => area.bottom - ((value - y.min) / (y.max - y.min)) * (area.bottom - area.top);
  const ticks = ({ min, max, step }) => Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step);
  const zeroX = X(Math.max(0, x.min));
  const zeroY = Y(Math.max(0, y.min));
  return {
    X,
    Y,
    height,
    art: [
      ticks(x).map((value) => [line(X(value), area.top, X(value), area.bottom, 'f-grid'), label(X(value), area.bottom + 23, number(value), 'middle', 'f-small')]),
      ticks(y).map((value) => [line(area.left, Y(value), area.right, Y(value), 'f-grid'), label(area.left - 8, Y(value) + 5, number(value), 'end', 'f-small')]),
      line(area.left, zeroY, area.right, zeroY),
      line(zeroX, area.top, zeroX, area.bottom),
      xLabel && label((area.left + area.right) / 2, height - 6, xLabel),
      yLabel && label(6, 20, yLabel, 'start'),
    ],
  };
}

function path(points, style) {
  return svg('path', { d: points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '), class: style });
}

/** Bars for "one more worker" and "one more glass": the first ones are filled, the rest are only outlined. */
function extraBars(values, count, title) {
  const highest = Math.max(...values);
  const lowest = Math.min(0, ...values);
  const scale = 160 / (highest - lowest);
  const zero = 62 + highest * scale;
  const step = 420 / values.length;
  return {
    height: 272,
    art: [
      label(6, 20, title, 'start'),
      line(24, zero, WIDTH - 24, zero),
      values.map((value, index) => {
        const x = 30 + index * step + step * 0.15;
        const style = index + 1 === count ? 'f-accent' : index < count ? 'f-soft' : 'f-empty';
        const top = value >= 0 ? zero - value * scale : zero;
        return [
          box(x, top, step * 0.7, Math.max(Math.abs(value) * scale, 1), style),
          index < count && label(x + step * 0.35, value >= 0 ? top - 7 : top + Math.abs(value) * scale + 17, number(value)),
          label(x + step * 0.35, 266, index + 1, 'middle', 'f-small'),
        ];
      }),
    ],
  };
}

const total = (values, count) => values.slice(0, count).reduce((sum, value) => sum + value, 0);
const LOAVES = [10, 14, 12, 9, 6, 3, 1, -1];
const LASSI = [10, 7, 4, 1, -2];

function market(text) {
  return axes({ x: { min: 0, max: 160, step: 20 }, y: { min: 0, max: 160, step: 40 }, xLabel: text.quantity, yLabel: text.price });
}

// ---- The figures ----

const FIGURES = {
  sticks: {
    sliders: (text) => [{ id: 'n', label: text.n, min: 1, max: 8, start: 3 }],
    draw({ n }, text) {
      const size = 50;
      const left = (WIDTH - n * size) / 2;
      const [top, bottom] = [45, 45 + size];
      const squares = Array.from({ length: n }, (_, index) => {
        const x = left + index * size;
        return [
          line(x + 5, top, x + size - 5, top, 'f-stick'),
          line(x + 5, bottom, x + size - 5, bottom, 'f-stick'),
          line(x + size, top + 5, x + size, bottom - 5, 'f-stick'),
        ];
      });
      return {
        height: 140,
        art: [line(left, top + 5, left, bottom - 5, 'f-stick f-first'), squares],
        message: fillIn(text.result, { n, v: 3 * n + 1 }),
      };
    },
  },

  balance: {
    sliders: (text) => [{ id: 'x', label: text.x, min: 0, max: 8, start: 1 }],
    draw({ x }, text) {
      const weight = 2 * x + 3;
      const angle = Math.max(-12, Math.min(12, (11 - weight) * 1.7)) * (Math.PI / 180);
      const [middle, top, arm] = [WIDTH / 2, 50, 140];
      const end = (side) => [middle + side * arm * Math.cos(angle), top + side * arm * Math.sin(angle)];
      const pan = ([px, py], things) => [
        line(px, py, px - 62, py + 95, 'f-thread'),
        line(px, py, px + 62, py + 95, 'f-thread'),
        box(px - 72, py + 95, 144, 7, 'f-solid'),
        things(px, py + 93),
      ];
      const block = (bx, by) => box(bx, by - 17, 17, 17, 'f-second');
      const bag = (bx, by) => [box(bx, by - 38, 34, 38, 'f-accent'), label(bx + 17, by - 13, 'x', 'middle', 'f-on-accent')];
      return {
        height: 250,
        art: [
          svg('polygon', { points: `${middle},${top} ${middle - 26},236 ${middle + 26},236`, class: 'f-solid' }),
          svg('line', { x1: end(-1)[0], y1: end(-1)[1], x2: end(1)[0], y2: end(1)[1], class: 'f-beam' }),
          dot(middle, top, 7),
          pan(end(-1), (px, py) => [bag(px - 65, py), bag(px - 27, py), [0, 1, 2].map((i) => block(px + 12 + (i % 3) * 18, py))]),
          pan(end(1), (px, py) => Array.from({ length: 11 }, (_, i) => block(px - 46 + (i % 5) * 18, py - Math.floor(i / 5) * 18))),
        ],
        message: fillIn(weight < 11 ? text.low : weight > 11 ? text.high : text.equal, { x, v: weight }),
      };
    },
  },

  parabola: {
    sliders: (text) => [{ id: 'c', label: text.c, min: 0, max: 8, step: 0.25, start: 6 }],
    draw({ c }, text) {
      const { X, Y, height, art } = axes({ x: { min: -1, max: 6, step: 1 }, y: { min: -8, max: 8, step: 4 } });
      const points = Array.from({ length: 141 }, (_, i) => -1 + i / 20)
        .map((x) => [x, x * x - 5 * x + c]).filter(([, y]) => y <= 8);
      const inside = 25 - 4 * c;
      const roots = inside < 0 ? [] : [...new Set([(5 - Math.sqrt(inside)) / 2, (5 + Math.sqrt(inside)) / 2])];
      return {
        height,
        art: [art, path(points.map(([x, y]) => [X(x), Y(y)]), 'f-accent-line'), roots.map((root) => dot(X(root), Y(0), 7, 'f-second'))],
        message: fillIn([text.none, text.one, text.two][roots.length], { a: number(roots[0]), b: number(roots[1]) }),
      };
    },
  },

  line: {
    sliders: (text) => [
      { id: 'm', label: text.m, min: -3, max: 3, step: 0.5, start: 2 },
      { id: 'c', label: text.c, min: -4, max: 4, start: 1 },
    ],
    draw({ m, c }, text) {
      const { X, Y, height, art } = axes({ x: { min: -8, max: 8, step: 2 }, y: { min: -6, max: 6, step: 2 }, height: 310 });
      const points = Array.from({ length: 1601 }, (_, i) => -8 + i / 100).map((x) => [x, m * x + c]).filter(([, y]) => Math.abs(y) <= 6);
      const slope = m === 0 ? '' : `${m === 1 ? '' : m === -1 ? '−' : number(m)}x`;
      const rest = !slope ? number(c) : c ? ` ${c < 0 ? '−' : '+'} ${Math.abs(c)}` : '';
      const step = Math.abs(m + c) <= 6 && m !== 0;
      return {
        height,
        art: [
          art,
          step && [line(X(0), Y(c), X(1), Y(c), 'f-second-line'), line(X(1), Y(c), X(1), Y(m + c), 'f-second-line')],
          path([points[0], points.at(-1)].map(([x, y]) => [X(x), Y(y)]), 'f-accent-line'),
          dot(X(0), Y(c), 7, 'f-second'),
        ],
        message: fillIn(text.result, { eq: `y = ${slope}${rest}`, m: number(m), c: number(c) }),
      };
    },
  },

  area: {
    sliders: (text) => [
      { id: 'a', label: text.a, min: 1, max: 5, start: 2 },
      { id: 'b', label: text.b, min: 1, max: 5, start: 3 },
    ],
    draw({ a, b }, text) {
      const [x, unit, left, top] = [110, 24, 130, 34];
      const [wide, high] = [a * unit, b * unit];
      const cell = (cx, cy, width, height, content, style) => [
        box(cx, cy, width, height, style),
        label(cx + width / 2, cy + height / 2 + 6, content, 'middle', style === 'f-accent' ? 'f-on-accent' : 'f-text'),
      ];
      const times = (n) => (n === 1 ? 'x' : `${n}x`);
      return {
        height: top + x + 5 * unit + 12,
        art: [
          label(left + x / 2, top - 12, 'x'), label(left + x + wide / 2, top - 12, a),
          label(left - 16, top + x / 2 + 6, 'x'), label(left - 16, top + x + high / 2 + 6, b),
          cell(left, top, x, x, 'x²', 'f-accent'),
          cell(left + x, top, wide, x, times(a), 'f-soft'),
          cell(left, top + x, x, high, times(b), 'f-soft'),
          cell(left + x, top + x, wide, high, a * b, 'f-second-soft'),
        ],
        message: fillIn(text.result, { a, b, s: a + b, p: a * b }),
      };
    },
  },

  journey: {
    sliders: (text) => [{ id: 'v', label: text.speed, min: 1, max: 10, start: 5 }],
    draw({ v }, text) {
      const { X, Y, height, art } = axes({ x: { min: 0, max: 10, step: 2 }, y: { min: 0, max: 100, step: 20 }, xLabel: text.time, yLabel: text.distance });
      return {
        height,
        art: [art, line(X(10), Y(0), X(10), Y(10 * v), 'f-dashed'), path([[X(0), Y(0)], [X(10), Y(10 * v)]], 'f-accent-line'), dot(X(10), Y(10 * v), 7, 'f-second')],
        message: fillIn(text.result, { v, d: 10 * v }),
      };
    },
  },

  push: {
    sliders: (text) => [{ id: 'f', label: text.push, min: 0, max: 60, step: 5, start: 10 }],
    draw({ f }, text) {
      const friction = Math.min(f, 20);
      const net = f - friction;
      return {
        height: 210,
        art: [
          line(20, 170, WIDTH - 20, 170, 'f-beam'),
          box(200, 80, 90, 88, 'f-solid'),
          label(245, 131, '10 kg', 'middle', 'f-on-solid'),
          f > 0 && [arrow(196 - 18 - f * 2, 108, 196, 108, 'f-accent'), label(192, 88, `${text.you}: ${f} N`, 'end')],
          friction > 0 && [arrow(294 + 18 + friction * 2, 156, 294, 156, 'f-second'), label(300, 138, `${text.friction}: ${friction} N`, 'start')],
        ],
        message: fillIn(net ? text.moving : text.still, { f, n: net, a: number(net / 10) }),
      };
    },
  },

  fall: {
    sliders: (text) => [{ id: 'h', label: text.height, min: 0, max: 10, start: 7 }],
    draw({ h: height }, text) {
      const y = (metres) => 220 - metres * 18;
      const [potential, kinetic] = [height * 10, 100 - height * 10];
      const bar = (x, value, name, style) => [
        box(x, 220 - value * 1.6, 70, Math.max(value * 1.6, 1), style),
        label(x + 35, 212 - value * 1.6, `${value} J`),
        label(x + 35, 242, name),
      ];
      return {
        height: 252,
        art: [
          line(60, 220, WIDTH - 20, 220),
          line(60, y(10), 60, y(0)),
          [0, 2, 4, 6, 8, 10].map((metres) => [line(54, y(metres), 60, y(metres)), label(48, y(metres) + 5, metres, 'end', 'f-small')]),
          line(60, y(height), 105, y(height), 'f-dashed'),
          dot(120, Math.min(y(height), 206), 14),
          bar(195, potential, text.potential, 'f-second'),
          bar(355, kinetic, text.kinetic, 'f-accent'),
        ],
        message: fillIn(text.result, { h: height, p: potential, k: kinetic }),
      };
    },
  },

  wave: {
    sliders: (text) => [
      { id: 'f', label: text.frequency, min: 2, max: 8, start: 3 },
      { id: 'a', label: text.amplitude, min: 1, max: 4, start: 2 },
    ],
    draw({ f, a }, text) {
      const [left, wide, middle] = [30, 420, 120];
      const size = a * 17;
      const crest = left + wide / f / 4;
      const next = crest + wide / f;
      const points = Array.from({ length: 421 }, (_, i) => [left + i, middle - size * Math.sin((i / wide) * f * 2 * Math.PI)]);
      const level = (value, limits) => limits.filter((limit) => value >= limit).length;
      return {
        height: 230,
        art: [
          line(left, middle, left + wide, middle, 'f-dashed'),
          path(points, 'f-accent-line'),
          arrow(crest, middle, crest, middle - size, 'f-second'),
          line(crest, 30, crest, middle - size - 4, 'f-dashed'), line(next, 30, next, middle - size - 4, 'f-dashed'),
          arrow(crest, 34, next, 34, 'f-second'), arrow(next, 34, crest, 34, 'f-second'),
          label(crest, 20, text.wavelength, 'start'),
          label(left, 218, `↑ ${text.amplitude}`, 'start'),
        ],
        message: fillIn(text.result, { pitch: text.pitch[level(f, [4, 6])], loudness: text.loudness[level(a, [2, 4])] }),
      };
    },
  },

  mirror: {
    sliders: (text) => [{ id: 'a', label: text.angle, min: 10, max: 80, step: 5, start: 40 }],
    draw({ a }, text) {
      const [x, y] = [WIDTH / 2, 215];
      const angle = a * (Math.PI / 180);
      const at = (length, side) => [x + side * length * Math.sin(angle), y - length * Math.cos(angle)];
      const arc = (side) => svg('path', { d: `M${x} ${y - 60} A60 60 0 0 ${side > 0 ? 1 : 0} ${at(60, side).join(' ')}`, class: 'f-second-line' });
      // A small angle has no room for its number, so that goes outside the ray.
      const middle = (side) => (a < 30
        ? [x + side * (82 * Math.sin(angle) + 24), y - 82 * Math.cos(angle) + 5]
        : [x + side * 82 * Math.sin(angle / 2), y - 82 * Math.cos(angle / 2) + 5]);
      return {
        height: 250,
        art: [
          line(40, y, WIDTH - 40, y, 'f-beam'),
          Array.from({ length: 20 }, (_, i) => line(50 + i * 20, y + 12, 60 + i * 20, y + 2, 'f-grid')),
          label(WIDTH - 40, y + 30, text.mirror, 'end'),
          line(x, 30, x, y, 'f-dashed'), label(x, 20, text.normal),
          svg('line', { x1: at(185, -1)[0], y1: at(185, -1)[1], x2: x, y2: y, class: 'f-accent-line' }),
          arrow(...at(185, -1), ...at(90, -1), 'f-accent'),
          arrow(x, y, ...at(185, 1), 'f-accent'),
          arc(-1), arc(1),
          label(...middle(-1), `${a}°`), label(...middle(1), `${a}°`),
        ],
        message: fillIn(text.result, { a }),
      };
    },
  },

  choice: {
    sliders: (text) => [{ id: 'n', label: text.snacks, min: 0, max: 5, start: 2 }],
    draw({ n }, text) {
      const pens = 10 - 2 * n;
      return {
        height: 190,
        art: [
          label(20, 30, text.snacks, 'start'),
          Array.from({ length: 5 }, (_, i) => svg('path', { d: `M${40 + i * 62} 84 l22 -38 l22 38 z`, class: i < n ? 'f-accent' : 'f-empty' })),
          label(20, 122, text.pens, 'start'),
          Array.from({ length: 10 }, (_, i) => svg('path', { d: `M${40 + i * 31} 138 h12 v30 l-6 10 l-6 -10 z`, class: i < pens ? 'f-second' : 'f-empty' })),
        ],
        message: fillIn(text.result, { n, p: pens }),
      };
    },
  },

  market: {
    sliders: (text) => [{ id: 'p', label: text.price, min: 20, max: 100, step: 10, start: 40 }],
    draw({ p }, text) {
      const { X, Y, height, art } = axes({ x: { min: 0, max: 120, step: 20 }, y: { min: 0, max: 120, step: 20 }, xLabel: text.quantity, yLabel: text.price });
      const [wanted, offered] = [120 - p, p];
      return {
        height,
        art: [
          art,
          path([[X(100), Y(20)], [X(20), Y(100)]], 'f-accent-line'), label(X(20) + 8, Y(100) - 8, text.demand, 'start'),
          path([[X(20), Y(20)], [X(100), Y(100)]], 'f-second-line'), label(X(100) - 10, Y(100) - 8, text.supply, 'end'),
          line(X(0), Y(p), X(Math.max(wanted, offered)), Y(p), 'f-dashed'),
          dot(X(wanted), Y(p), 7), dot(X(offered), Y(p), 7, 'f-second'),
        ],
        message: fillIn(text.result, { p, d: wanted, s: offered }),
      };
    },
  },

  shift: {
    sliders: (text) => [{ id: 'level', label: text.level, min: 1, max: 9, start: 5 }],
    draw({ level }, text) {
      const { X, Y, height, art } = market(text);
      const demand = 70 + 10 * level;
      const meeting = demand / 2;
      const demandLine = (size, style) => path([[X(size - 10), Y(10)], [X(10), Y(size - 10)]], style);
      return {
        height,
        art: [
          art,
          level !== 5 && demandLine(120, 'f-dashed'),
          demandLine(demand, 'f-accent-line'), label(X(10) + 4, Y(demand - 10) - 10, text.demand, 'start'),
          path([[X(10), Y(10)], [X(125), Y(125)]], 'f-second-line'), label(X(125) + 6, Y(125) + 2, text.supply, 'start'),
          line(X(0), Y(meeting), X(meeting), Y(meeting), 'f-dashed'), line(X(meeting), Y(0), X(meeting), Y(meeting), 'f-dashed'),
          dot(X(meeting), Y(meeting), 8, 'f-solid'),
        ],
        message: fillIn(text.result, { p: meeting, q: meeting }),
      };
    },
  },

  workers: {
    sliders: (text) => [{ id: 'n', label: text.workers, min: 1, max: 8, start: 3 }],
    draw: ({ n }, text) => ({
      ...extraBars(LOAVES, n, text.extra),
      message: fillIn(text.result, { n, m: number(LOAVES[n - 1]), t: total(LOAVES, n) }),
    }),
  },

  glasses: {
    sliders: (text) => [{ id: 'n', label: text.glasses, min: 1, max: 5, start: 2 }],
    draw: ({ n }, text) => ({
      ...extraBars(LASSI, n, text.extra),
      message: fillIn(text.result, { n, m: number(LASSI[n - 1]), t: total(LASSI, n) }),
    }),
  },
};

export const figureTypes = Object.keys(FIGURES);

let sliderCount = 0;

/** Builds a figure. "values" keeps the slider positions, for example when the language changes. */
export function buildFigure({ type, text }, values = {}) {
  const { sliders, draw } = FIGURES[type];
  const drawing = h('div', { class: 'figure-drawing' });
  const message = h('output', { class: 'figure-message' });

  const update = () => {
    const { height, art, message: sentence } = draw(values, text);
    drawing.replaceChildren(svg('svg', { viewBox: `0 0 ${WIDTH} ${height}`, role: 'img', 'aria-label': sentence }, art));
    message.textContent = sentence;
  };
  const controls = sliders(text).map(({ id, label: name, min, max, step = 1, start }) => {
    sliderCount += 1;
    values[id] ??= start;
    const shown = h('span', { class: 'slider-value' }, number(values[id]));
    return h('div', { class: 'slider' },
      h('label', { for: `slider-${sliderCount}` }, name),
      h('input', {
        id: `slider-${sliderCount}`, type: 'range', min, max, step, value: values[id],
        oninput: (event) => {
          values[id] = Number(event.target.value);
          shown.textContent = number(values[id]);
          update();
        },
      }),
      shown);
  });
  update();
  return h('div', { class: 'figure' }, drawing, controls, message);
}

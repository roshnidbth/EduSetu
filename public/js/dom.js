// Small helpers for building pages. Text is always added as text, never as HTML.

const SVG = 'http://www.w3.org/2000/svg';

function fill(element, attributes, children) {
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'style') for (const [key, setting] of Object.entries(value)) element.style.setProperty(key, setting);
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat(Infinity).filter((child) => child || child === 0));
  return element;
}

/** h('p', { class: 'lead' }, 'Hello') makes <p class="lead">Hello</p>. */
export const h = (tag, attributes, ...children) => fill(document.createElement(tag), attributes, children);

/** The same, for SVG drawings. */
export const svg = (tag, attributes, ...children) => fill(document.createElementNS(SVG, tag), attributes, children);

export const icon = (name) => svg('svg', { class: 'icon', 'aria-hidden': 'true' }, svg('use', { href: `img/icons.svg#${name}` }));

/** Turns **words** in a lesson into bold text. */
export const rich = (text) => text.split('**').map((part, index) => (index % 2 ? h('strong', null, part) : part));

export const find = (selector, inside = document) => inside.querySelector(selector);

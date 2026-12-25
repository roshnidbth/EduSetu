// Reading aloud and voice typing. Both are built into the browser.

const speech = globalThis.speechSynthesis;
const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
const RATES = { slow: 0.75, normal: 1, fast: 1.25 };

/** Signs are read as words: "₹90" becomes "90 rupees" and "x²" becomes "x squared". */
export function speakable(text, signs) {
  let result = text.replaceAll('**', '').replace(/₹\s?(\d[\d,.]*\d|\d)/g, (all, number) => `${number} ${signs['₹']}`);
  for (const sign of Object.keys(signs).sort((a, b) => b.length - a.length)) {
    result = result.replaceAll(sign, ` ${signs[sign]} `);
  }
  return result.replace(/\s+/g, ' ').replace(/ ([.,:;?!।])/g, '$1').trim();
}

function sentences(text, lang) {
  if (!Intl.Segmenter) return [text];
  return Array.from(new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(text), (part) => part.segment.trim())
    .filter(Boolean);
}

async function allVoices() {
  if (!speech.getVoices().length) {
    // Browsers load their voices late. Some never say which ones they have.
    await new Promise((resolve) => {
      speech.addEventListener('voiceschanged', resolve, { once: true });
      setTimeout(resolve, 1500);
    });
  }
  return speech.getVoices();
}

/** The best voice for a language, or null if this device has none. */
async function findVoice(locale) {
  const voices = await allVoices();
  const code = (voice) => voice.lang.replace('_', '-').toLowerCase();
  const fitting = voices.filter((voice) => code(voice).split('-')[0] === locale.split('-')[0]
    && (navigator.onLine || voice.localService));
  return fitting.find((voice) => code(voice) === locale.toLowerCase()) ?? fitting[0] ?? null;
}

/**
 * Reads parts of a page aloud, one sentence at a time, and marks the part it is reading.
 * onChange gets "playing", "paused", "stopped" or "no-voice".
 */
export function createReader(onChange) {
  let queue = [];
  let position = 0;
  let options = {};
  let state = 'stopped';
  let turn = 0;

  const set = (next) => {
    state = next;
    if (next === 'stopped' || next === 'no-voice') queue = [];
    mark(next === 'playing' ? queue[position]?.element : null);
    onChange(next);
  };
  const mark = (element) => {
    for (const old of document.querySelectorAll('.speaking')) if (old !== element) old.classList.remove('speaking');
    if (!element || element.classList.contains('speaking')) return;
    element.classList.add('speaking');
    const { top, bottom } = element.getBoundingClientRect();
    if (top < 90 || bottom > innerHeight - 40) {
      element.scrollIntoView({ block: 'center', behavior: options.calm ? 'auto' : 'smooth' });
    }
  };

  function next() {
    if (position >= queue.length) return set('stopped');
    const mine = turn;
    const utterance = new SpeechSynthesisUtterance(queue[position].text);
    utterance.lang = options.locale;
    utterance.voice = options.voice;
    utterance.rate = RATES[options.speed];
    utterance.onend = () => {
      if (mine !== turn) return;
      position += 1;
      next();
    };
    utterance.onerror = ({ error }) => {
      if (mine === turn && error !== 'canceled' && error !== 'interrupted') set('stopped');
    };
    mark(queue[position].element);
    return speech.speak(utterance);
  }
  // Pausing works differently in every browser. Stopping and starting the sentence again works everywhere.
  const silence = () => {
    turn += 1;
    speech?.cancel();
  };

  addEventListener('pagehide', silence);
  return {
    get state() { return state; },
    async play(parts, { locale, signs, speed, calm }) {
      silence();
      const mine = turn;
      const voice = speech ? await findVoice(locale) : null;
      if (mine !== turn) return;
      if (!voice && (!speech || speech.getVoices().length)) { set('no-voice'); return; }
      options = { locale, speed, calm, voice };
      queue = parts.flatMap(({ element, text }) => sentences(speakable(text, signs), locale).map((sentence) => ({ element, text: sentence })));
      position = 0;
      set('playing');
      next();
    },
    pause() { silence(); set('paused'); },
    resume() { silence(); set('playing'); next(); },
    stop() { silence(); set('stopped'); },
  };
}

export const canListen = Boolean(Recognition);

/** Turns one spoken sentence into text. Fails with "blocked", "offline" or "nothing". */
export function listen(locale) {
  return new Promise((resolve, reject) => {
    const recognition = new Recognition();
    recognition.lang = locale;
    recognition.onresult = ({ results }) => resolve(results[0][0].transcript);
    recognition.onerror = ({ error }) => {
      const blocked = error === 'not-allowed' || error === 'service-not-allowed' || error === 'audio-capture';
      reject(new Error(blocked ? 'blocked' : error === 'network' ? 'offline' : 'nothing'));
    };
    recognition.onend = () => reject(new Error('nothing'));
    recognition.start();
  });
}

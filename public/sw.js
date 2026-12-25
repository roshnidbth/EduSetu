// Keeps a copy of the whole site on the device, so that it opens without the internet.
// "npm run cache-list" fills in the next two lines. A test checks that they are up to date.
const VERSION = 'd7b607275b8b';
const FILES = [
  '404.html',
  'about.html',
  'activities.html',
  'contact.html',
  'content/bn/algebra.json',
  'content/bn/economics.json',
  'content/bn/physics.json',
  'content/bn/site.json',
  'content/courses.json',
  'content/en/algebra.json',
  'content/en/economics.json',
  'content/en/physics.json',
  'content/en/site.json',
  'content/hi/algebra.json',
  'content/hi/economics.json',
  'content/hi/physics.json',
  'content/hi/site.json',
  'content/ta/algebra.json',
  'content/ta/economics.json',
  'content/ta/physics.json',
  'content/ta/site.json',
  'content/te/algebra.json',
  'content/te/economics.json',
  'content/te/physics.json',
  'content/te/site.json',
  'courses.html',
  'css/site.css',
  'fonts/open-sans-latin-400-normal.woff2',
  'fonts/open-sans-latin-700-normal.woff2',
  'fonts/open-sans-licence.txt',
  'fonts/poppins-latin-600-normal.woff2',
  'fonts/poppins-latin-700-normal.woff2',
  'fonts/poppins-licence.txt',
  'img/activity-1.svg',
  'img/activity-2.svg',
  'img/activity-3.svg',
  'img/classroom.webp',
  'img/course-algebra.webp',
  'img/course-economics.webp',
  'img/course-physics.webp',
  'img/icon-192.png',
  'img/icon-512.png',
  'img/icon.svg',
  'img/icons-licence.txt',
  'img/icons.svg',
  'index.html',
  'js/answers.js',
  'js/api.js',
  'js/commands.js',
  'js/content.js',
  'js/courses.js',
  'js/dom.js',
  'js/early.js',
  'js/figures.js',
  'js/helper.js',
  'js/offline.js',
  'js/pages/account.js',
  'js/pages/activities.js',
  'js/pages/contact.js',
  'js/pages/courses.js',
  'js/pages/home.js',
  'js/pages/lesson.js',
  'js/pages/progress.js',
  'js/pages/text.js',
  'js/parts.js',
  'js/progress.js',
  'js/search.js',
  'js/settings.js',
  'js/site.js',
  'js/solver.js',
  'js/speech.js',
  'js/store.js',
  'lesson.html',
  'login.html',
  'manifest.webmanifest',
  'privacy.html',
  'progress.html',
  'recover.html',
  'signup.html',
];

const CACHE = `edusetu-${VERSION}`;
const SITE = self.registration.scope;
const address = (file) => new URL(file, SITE).href;

async function saveEverything() {
  const cache = await caches.open(CACHE);
  // On a weak connection this may need several tries. Files that arrived already are kept.
  const saved = new Set((await cache.keys()).map((request) => request.url));
  const missing = FILES.map(address).filter((url) => !saved.has(url));
  const work = async () => {
    while (missing.length) {
      const url = missing.pop();
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      await cache.put(url, response);
    }
  };
  // A file that fails doesn't stop the others, so that the next try has less left to do.
  const results = await Promise.allSettled(Array.from({ length: 6 }, work));
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

async function removeOldVersions() {
  for (const name of await caches.keys()) {
    if (name.startsWith('edusetu-') && name !== CACHE) await caches.delete(name);
  }
  await self.clients.claim();
}

async function answer(request, path) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(address(path || 'index.html'));
  if (saved) return saved;
  try {
    return await fetch(request);
  } catch (error) {
    if (request.mode === 'navigate') return cache.match(address('404.html'));
    throw error;
  }
}

self.addEventListener('install', (event) => event.waitUntil(saveEverything()));
self.addEventListener('activate', (event) => event.waitUntil(removeOldVersions()));
self.addEventListener('message', (event) => { if (event.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', (event) => {
  const url = event.request.url.split(/[?#]/)[0];
  if (event.request.method !== 'GET' || !url.startsWith(SITE)) return;
  const path = url.slice(SITE.length);
  if (path.startsWith('api/') || path === 'config.json') return;
  event.respondWith(answer(event.request, path));
});

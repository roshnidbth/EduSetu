// Loads the lessons and all other text in one language.
import { joinCourses } from './courses.js';

const loaded = new Map();

function load(file) {
  if (!loaded.has(file)) {
    const request = fetch(`content/${file}`).then((response) => {
      if (!response.ok) throw new Error(`${file}: ${response.status}`);
      return response.json();
    });
    request.catch(() => loaded.delete(file));
    loaded.set(file, request);
  }
  return loaded.get(file);
}

export async function loadLanguage(lang) {
  const structure = await load('courses.json');
  const [site, ...texts] = await Promise.all([
    load(`${lang}/site.json`),
    ...structure.courses.map((course) => load(`${lang}/${course.id}.json`)),
  ]);
  const courses = joinCourses(structure, texts);
  const lessons = new Map(courses.flatMap((course) => course.lessons.map((lesson) => [lesson.key, lesson])));
  return { site, courses, lessons, languages: structure.languages };
}

/** Finds "home.title" in the site text and puts values in place of {names}. */
export function translator(site) {
  return (path, values = {}) => {
    const text = path.split('.').reduce((part, name) => part?.[name], site);
    if (typeof text !== 'string') return text ?? path;
    return fillIn(text, values);
  };
}

export const fillIn = (text, values) => text.replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);

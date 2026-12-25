// Reads the lessons from public/content, so that the server and the site always agree.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinCourses } from '../public/js/courses.js';

export const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (file) => JSON.parse(readFileSync(path.join(publicDir, 'content', file), 'utf8'));

export const structure = read('courses.json');
export const languages = structure.languages.map((language) => language.code);
export const lessonKeys = structure.courses.flatMap((course) => course.lessons.map((lesson) => `${course.id}/${lesson.id}`));
export const quizLength = 3;

export const siteText = (lang) => read(`${lang}/site.json`);
export const courses = (lang) => joinCourses(structure, structure.courses.map((course) => read(`${lang}/${course.id}.json`)));

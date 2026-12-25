// Writes the list of files to save for offline use, and a version made from their
// contents, into public/sw.js. Run "npm run cache-list" after changing anything in public/.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const NOT_SAVED = new Set(['sw.js', 'config.json']);

export const siteFiles = () => readdirSync(publicDir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(publicDir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
  .filter((file) => !NOT_SAVED.has(file))
  .sort();

/** The text of sw.js as it should be for the files that are in public/ now. */
export function freshWorker() {
  const files = siteFiles();
  const hash = createHash('sha256');
  for (const file of files) {
    const content = readFileSync(path.join(publicDir, file));
    // Line endings differ between Windows and Linux, but the version should not.
    const isText = !/\.(webp|png|woff2)$/.test(file);
    hash.update(file).update(isText ? content.toString('utf8').replaceAll('\r\n', '\n') : content);
  }
  const version = hash.digest('hex').slice(0, 12);
  return readFileSync(path.join(publicDir, 'sw.js'), 'utf8')
    .replace(/const VERSION = '.*';/, `const VERSION = '${version}';`)
    .replace(/const FILES = \[[^\]]*\];/, `const FILES = [\n${files.map((file) => `  '${file}',\n`).join('')}];`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  writeFileSync(path.join(publicDir, 'sw.js'), freshWorker());
  console.log(`${siteFiles().length} files will be saved for offline use.`);
}

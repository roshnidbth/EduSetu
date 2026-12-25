// Prints the messages sent through the contact page: npm run messages
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));
const file = path.resolve(root, process.env.DATABASE_FILE || 'data/edusetu.db');

if (!existsSync(file)) {
  console.log('No messages yet.');
} else {
  const db = openDatabase(file);
  const messages = db.prepare('SELECT * FROM messages ORDER BY created_at').all();
  if (!messages.length) console.log('No messages yet.');
  // Control characters are removed so that a message can't change how the terminal behaves.
  const plain = (text) => text.replace(/[^\P{C}\n]/gu, '');
  for (const message of messages) {
    console.log(`\n${new Date(message.created_at).toLocaleString()}  ${plain(message.name) || 'No name'}`);
    if (message.reply_to) console.log(`Reply to: ${plain(message.reply_to)}`);
    console.log(plain(message.body));
  }
  db.close();
}

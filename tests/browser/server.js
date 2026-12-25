// The server for the browser tests: the real one, with a database that only lives in
// memory, higher limits, and a made-up AI model.
import { createApp } from '../../server/app.js';
import { openDatabase } from '../../server/db.js';

const many = { limit: 100_000 };
createApp({
  db: openDatabase(':memory:'),
  limits: { everything: many, account: many, wrongPasswords: many, contact: many, explain: many },
  explain: async ({ question }) => ({ answer: `A made-up explanation of “${question}”.`, lessons: [] }),
}).listen(Number(process.env.PORT), 'localhost');

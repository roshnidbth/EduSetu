// Starts the EduSetu server. Settings come from the environment or a ".env" file.
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDatabase } from './db.js';
import { createExplainer } from './explain.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { PORT = '3000', HOST = '127.0.0.1', DATABASE_FILE = 'data/edusetu.db' } = process.env;
const { TRUST_PROXY, AI_BASE_URL, AI_MODEL, AI_API_KEY } = process.env;

const databaseFile = path.resolve(root, DATABASE_FILE);
mkdirSync(path.dirname(databaseFile), { recursive: true });
const db = openDatabase(databaseFile);

const app = createApp({
  db,
  development: process.argv.includes('--dev'),
  trustProxy: Number(TRUST_PROXY) || false,
  explain: AI_BASE_URL && AI_MODEL
    ? createExplainer({ baseUrl: AI_BASE_URL, model: AI_MODEL, apiKey: AI_API_KEY })
    : null,
});

const server = app.listen(Number(PORT), HOST, (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${PORT} is already in use. Choose another one, for example PORT=3001.`
      : `The server could not start: ${error.message}`);
    process.exit(1);
  }
  console.log(`EduSetu is running at http://localhost:${server.address().port}`);
});

function stop() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

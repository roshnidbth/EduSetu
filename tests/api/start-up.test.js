// Starts the server the way "npm start" does.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

function start(env) {
  const child = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, ...env } });
  let output = '';
  const words = new Promise((resolve) => {
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (part) => {
        output += part;
        if (output.includes('\n')) resolve(output);
      });
    }
    child.on('exit', () => resolve(output));
  });
  return { child, firstLine: words };
}

test('it makes its own database, says where it runs, and explains a port that is taken', async (t) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'edusetu-'));
  const DATABASE_FILE = path.join(folder, 'new folder', 'site.db');
  const { child, firstLine } = start({ PORT: '0', DATABASE_FILE });
  t.after(async () => {
    child.kill();
    if (child.exitCode === null && child.signalCode === null) await once(child, 'exit');
    rmSync(folder, { recursive: true, force: true });
  });
  const [address, port] = (await firstLine).match(/http:\/\/localhost:(\d+)/);
  assert.deepEqual(await (await fetch(`${address}/api/health`)).json(), { ok: true });
  assert.ok(existsSync(DATABASE_FILE));

  const second = start({ PORT: port, DATABASE_FILE });
  assert.match(await second.firstLine, new RegExp(`Port ${port} is already in use`));
  if (second.child.exitCode === null) await once(second.child, 'exit');
  assert.equal(second.child.exitCode, 1);
});

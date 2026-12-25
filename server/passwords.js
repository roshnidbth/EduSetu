// Passwords, recovery codes and session tokens. Only hashes are ever stored.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 3 };
const MEMORY = 64 * 1024 * 1024;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password.normalize('NFC'), salt, 32, { ...COST, maxmem: MEMORY });
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function checkPassword(password, stored) {
  const [, N, r, p, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash, 'base64');
  const actual = await scryptAsync(password.normalize('NFC'), Buffer.from(salt, 'base64'), expected.length, {
    N: Number(N), r: Number(r), p: Number(p), maxmem: MEMORY,
  });
  return timingSafeEqual(actual, expected);
}

// Letters and digits that are hard to mix up when written by hand (no I, L, O, U, 0 or 1).
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

export function newRecoveryCode() {
  const letters = Array.from({ length: 20 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]);
  return letters.join('').match(/.{5}/g).join('-');
}

export const tidyRecoveryCode = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

// Recovery codes and session tokens are long and random, so a fast hash is enough for them.
export const newToken = () => randomBytes(32).toString('base64url');
export const quickHash = (value) => createHash('sha256').update(value).digest('hex');
export const sameHash = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

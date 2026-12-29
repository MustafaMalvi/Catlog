'use strict';
const crypto = require('crypto');
const N = 32768, R = 8, P = 1, KEYLEN = 64, OPTS = { N, r: R, p: P, maxmem: 128 * 1024 * 1024 };
const scrypt = (pw, salt, n = N) => new Promise((res, rej) => crypto.scrypt(pw, salt, KEYLEN, { ...OPTS, N: n }, (e, k) => e ? rej(e) : res(k)));

async function hash(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${N}$${salt.toString('base64')}$${(await scrypt(pw, salt)).toString('base64')}`;
}
async function verify(pw, stored) {
  const [alg, n, s, h] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const want = Buffer.from(h || '', 'base64'), got = await scrypt(pw, Buffer.from(s || '', 'base64'), Number(n) || N);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
module.exports = { hash, verify };

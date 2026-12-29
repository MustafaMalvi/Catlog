// Usage: node scripts/create-admin.js <username>
// Creates an administrator, or resets that administrator's password (and signs them out everywhere).
require('dotenv').config();
const readline = require('readline');
const { db } = require('../lib/analytics');
const pw = require('../lib/password');
const username = (process.argv[2] || '').trim();
if (!/^[A-Za-z0-9._-]{3,40}$/.test(username)) { console.error('Usage: node scripts/create-admin.js <username>  (3-40 letters, numbers, . _ -)'); process.exit(1); }
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
let muted = false; const w = rl._writeToOutput; rl._writeToOutput = s => { if (!muted) w.call(rl, s); };
const lines = rl[Symbol.asyncIterator]();
const ask = async q => { process.stdout.write(q); muted = !!process.stdin.isTTY; const { value } = await lines.next(); muted = false; if (process.stdin.isTTY) process.stdout.write('\n'); return value || ''; };
(async () => {
  const a = await ask('New password (min 12 characters): '), b = await ask('Repeat password: ');
  rl.close();
  if (a !== b) { console.error('Passwords do not match.'); process.exit(1); }
  if (a.length < 12 || a.length > 200) { console.error('Password must be 12 to 200 characters.'); process.exit(1); }
  const h = await pw.hash(a), now = Math.floor(Date.now() / 1000);
  const ex = db.prepare('SELECT id FROM admins WHERE username=? COLLATE NOCASE').get(username);
  if (ex) { db.prepare('UPDATE admins SET hash=? WHERE id=?').run(h, ex.id); db.prepare('DELETE FROM sessions WHERE admin_id=?').run(ex.id); console.log('Password updated for ' + username); }
  else { db.prepare('INSERT INTO admins(username,hash,created) VALUES(?,?,?)').run(username, h, now); console.log('Administrator created: ' + username); }
  process.exit(0);
})();

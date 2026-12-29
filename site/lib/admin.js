'use strict';
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { db, stats, dayOf, validDay } = require('./analytics');
const pw = require('./password');

const E = process.env, PROD = E.NODE_ENV === 'production';
const COOKIE = PROD ? '__Host-adm' : 'adm';
const IDLE = 2 * 3600, ABSOLUTE = 12 * 3600;
const DIR = path.join(__dirname, '..', 'admin');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const DUMMY = '__dummy__';
let dummyHash; pw.hash(DUMMY).then(h => { dummyHash = h; });
const fails = new Map(); // per-username lockout, in addition to per-IP limiting

function session(req) {
  const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!m) return null;
  const id = sha(m.slice(COOKIE.length + 1)), now = Math.floor(Date.now() / 1000);
  const s = db.prepare('SELECT * FROM sessions WHERE id=?').get(id);
  if (!s || s.expires < now || now - s.last > IDLE) { if (s) db.prepare('DELETE FROM sessions WHERE id=?').run(id); return null; }
  db.prepare('UPDATE sessions SET last=? WHERE id=?').run(now, id);
  return { id, adminId: s.admin_id, csrf: s.csrf };
}

module.exports = function mount(app, { sameOrigin }) {
  const noStore = (req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }); next(); };
  const needAuth = (req, res, next) => { const s = session(req); if (!s) return req.path.startsWith('/api/') || req.path.endsWith('.js') ? res.status(401).json({ error: 'Not signed in.' }) : res.redirect('/admin/login'); req.admin = s; next(); };
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' } });
  const r = express.Router();
  r.use(noStore);

  r.get('/', (req, res) => res.redirect('/admin/analytics'));
  r.get('/login', (req, res) => session(req) ? res.redirect('/admin/analytics') : res.sendFile(path.join(DIR, 'login.html')));
  r.get('/assets/:f', (req, res, next) => ['admin.css', 'login.js'].includes(req.params.f) ? res.sendFile(path.join(DIR, req.params.f)) : next());

  r.post('/api/login', loginLimiter, async (req, res) => {
    if (!sameOrigin(req) || !req.is('application/json')) return res.status(403).json({ error: 'Request not allowed.' });
    const u = typeof req.body.username === 'string' ? req.body.username.trim().slice(0, 100) : '', p = typeof req.body.password === 'string' ? req.body.password.slice(0, 200) : '';
    const f = fails.get(u.toLowerCase()) || { n: 0, t: 0 };
    if (f.n >= 10 && Date.now() - f.t < 15 * 60 * 1000) return res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes and try again.' });
    const a = u && p ? db.prepare('SELECT * FROM admins WHERE username=? COLLATE NOCASE').get(u) : null;
    const ok = await pw.verify(p, a ? a.hash : dummyHash || DUMMY) && !!a;   // always run a hash so timing does not reveal valid usernames
    if (!ok) { fails.set(u.toLowerCase(), { n: f.n + 1, t: Date.now() }); return res.status(401).json({ error: 'Incorrect username or password.' }); }
    fails.delete(u.toLowerCase());
    const token = crypto.randomBytes(32).toString('base64url'), now = Math.floor(Date.now() / 1000);
    db.prepare('INSERT INTO sessions(id,admin_id,csrf,created,last,expires) VALUES(?,?,?,?,?,?)').run(sha(token), a.id, crypto.randomBytes(16).toString('hex'), now, now, now + ABSOLUTE);
    res.cookie(COOKIE, token, { httpOnly: true, secure: PROD, sameSite: 'strict', path: '/', maxAge: ABSOLUTE * 1000 });
    res.json({ ok: true });
  });

  r.get('/api/me', needAuth, (req, res) => res.json({ ok: true, csrf: req.admin.csrf }));
  r.post('/api/logout', needAuth, (req, res) => {
    if (!sameOrigin(req) || req.get('x-csrf-token') !== req.admin.csrf) return res.status(403).json({ error: 'Request not allowed.' });
    db.prepare('DELETE FROM sessions WHERE id=?').run(req.admin.id); res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true });
  });
  r.get('/api/stats', needAuth, (req, res) => {
    const today = dayOf(Date.now() / 1000), gran = ['day', 'week', 'month'].includes(req.query.granularity) ? req.query.granularity : 'day';
    const to = req.query.to || today, from = req.query.from || dayOf(Date.now() / 1000 - 29 * 86400);
    if (!validDay(from) || !validDay(to) || from > to || (Date.parse(to) - Date.parse(from)) / 864e5 > 800) return res.status(400).json({ error: 'Please choose a valid date range (up to about 2 years).' });
    res.json(stats(from, to, gran));
  });
  r.get('/analytics', needAuth, (req, res) => res.sendFile(path.join(DIR, 'dashboard.html')));
  r.get('/analytics/app.js', needAuth, (req, res) => res.type('js').sendFile(path.join(DIR, 'dashboard.js')));
  r.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/admin', r);
};

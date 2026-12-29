'use strict';
// First-party, cookie-free analytics. Stores NO IP addresses, user agents or personal data.
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const E = process.env;
const OFFSET_MIN = Number(E.TZ_OFFSET_MIN ?? 330);            // reporting timezone, default India (UTC+5:30)
const RETENTION = Number(E.ANALYTICS_RETENTION_DAYS) || 400;
const DB_PATH = E.DB_PATH || path.join(__dirname, '..', 'data', 'analytics.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL'); db.pragma('synchronous = NORMAL');
db.exec(`
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, ts INT, day TEXT, vid TEXT, type TEXT, path TEXT, cat TEXT, src TEXT, dev TEXT, br TEXT, os TEXT, cc TEXT, city TEXT, nv INT DEFAULT 0);
CREATE INDEX IF NOT EXISTS ev_day ON events(day, type);
CREATE TABLE IF NOT EXISTS engage(day TEXT, vid TEXT, sec INT DEFAULT 0, PRIMARY KEY(day, vid));
CREATE TABLE IF NOT EXISTS live(vid TEXT PRIMARY KEY, ts INT);
CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, created INT);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, admin_id INT, csrf TEXT, created INT, last INT, expires INT);
`);

const SECRET = E.ANALYTICS_SECRET || crypto.randomBytes(32).toString('hex');
const PAGES = { '/': '/', '/index.html': '/', '/asian-traders': '/asian-traders', '/asian-traders.html': '/asian-traders', '/privacy': '/privacy', '/privacy.html': '/privacy' };
const dayOf = ts => new Date((ts + OFFSET_MIN * 60) * 1000).toISOString().slice(0, 10);
const saltCache = new Map();
const vidOf = (day, ip, ua) => {
  if (!saltCache.has(day)) { if (saltCache.size > 3) saltCache.clear(); saltCache.set(day, crypto.createHmac('sha256', SECRET).update(day).digest()); }
  return crypto.createHmac('sha256', saltCache.get(day)).update(ip + '|' + ua).digest('hex').slice(0, 16); // changes daily, cannot be reversed to an IP
};

// ---- user-agent / referrer classification (raw values are never stored) ----
const BOT = /bot|crawl|spider|slurp|headless|preview|lighthouse|facebookexternalhit|curl|wget|python|node-fetch|monitor/i;
function parseUA(ua) {
  const dev = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? 'Tablet' : /Mobi|iPhone|Android/i.test(ua) ? 'Mobile' : 'Desktop';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  return { dev, br, os };
}
const SRC = [['WhatsApp', /whatsapp|^wa$|(^|\.)wa\.me$/], ['Instagram', /instagram|^ig$/], ['Facebook', /facebook|^fb$|fb\.com/], ['Google', /google/], ['Bing', /bing/], ['Other search', /duckduckgo|yahoo|ecosia|brave|baidu|yandex/], ['YouTube', /youtube|youtu\.be/], ['X / Twitter', /twitter|^t\.co$|^x\.com$/], ['LinkedIn', /linkedin|lnkd/], ['Telegram', /telegram|^t\.me$/]];
function sourceOf(ref, utm, host) {
  const u = String(utm || '').toLowerCase().slice(0, 30);
  for (const [n, re] of SRC) if (u && re.test(u)) return n;
  if (!ref) return 'Direct / unknown';
  let h; try { h = new URL(ref).hostname.toLowerCase(); } catch { return 'Direct / unknown'; }
  if (h === host) return 'Internal';
  for (const [n, re] of SRC) if (re.test(h)) return n;
  return 'Other: ' + h.replace(/^www\./, '').slice(0, 60);
}

// ---- ingestion ----
const q = {
  live: db.prepare('SELECT ts FROM live WHERE vid=?'),
  setLive: db.prepare('INSERT INTO live(vid,ts) VALUES(?,?) ON CONFLICT(vid) DO UPDATE SET ts=excluded.ts'),
  ev: db.prepare('INSERT INTO events(ts,day,vid,type,path,cat,src,dev,br,os,cc,city,nv) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)'),
  eng: db.prepare('INSERT INTO engage(day,vid,sec) VALUES(?,?,?) ON CONFLICT(day,vid) DO UPDATE SET sec=sec+excluded.sec')
};
function collect(req) {
  if (req.get('dnt') === '1' || req.get('sec-gpc') === '1') return;      // honour Do Not Track / Global Privacy Control
  const ua = String(req.get('user-agent') || '').slice(0, 300);
  if (!ua || BOT.test(ua)) return;
  const b = req.body || {}, type = b.t;
  const p = PAGES[String(b.p || '').split('?')[0]];
  if (!p || !['pv', 'ping', 'pdf_view', 'pdf_dl'].includes(type)) return;
  const now = Math.floor(Date.now() / 1000), day = dayOf(now), vid = vidOf(day, req.ip || '', ua);
  if (type === 'ping') {
    const s = Math.min(Math.max(parseInt(b.s, 10) || 0, 0), 30);
    q.setLive.run(vid, now); if (s) q.eng.run(day, vid, s); return;
  }
  const cat = typeof b.c === 'string' && /^[a-z0-9-]{1,60}$/.test(b.c) ? b.c : null;
  if (type === 'pv') {
    const lv = q.live.get(vid), nv = !lv || now - lv.ts > 1800 ? 1 : 0, ua2 = parseUA(ua);
    const cc = String(req.get('cf-ipcountry') || req.get('x-vercel-ip-country') || '').toUpperCase();
    const city = String(req.get('cf-ipcity') || req.get('x-vercel-ip-city') || '').replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 60) || null;
    q.ev.run(now, day, vid, 'pv', p, null, nv ? sourceOf(String(b.r || '').slice(0, 300), b.u, req.hostname) : null, ua2.dev, ua2.br, ua2.os, /^[A-Z]{2}$/.test(cc) && !['XX', 'T1'].includes(cc) ? cc : null, city, nv);
  } else {
    if (!cat) return; q.ev.run(now, day, vid, type, p, cat, null, null, null, null, null, null, 0);
  }
  q.setLive.run(vid, now);
}

// ---- reporting ----
const validDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && dayOf(Date.parse(s + 'T00:00:00Z') / 1000 - OFFSET_MIN * 60) === s;
function stats(from, to, gran) {
  const today = dayOf(Date.now() / 1000), A = [from, to], W = 'day BETWEEN ? AND ?';
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const key = { day: 'day', week: "date(day,'weekday 0','-6 days')", month: 'substr(day,1,7)' }[gran];
  const series = all(`SELECT ${key} k, SUM(type='pv') pv, COUNT(DISTINCT CASE WHEN type='pv' THEN day||vid END) u FROM events WHERE ${W} GROUP BY k ORDER BY k`, ...A);
  let out = series;
  if (gran === 'day') { const m = new Map(series.map(r => [r.k, r])); out = []; for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 864e5) { const k = new Date(t).toISOString().slice(0, 10); out.push(m.get(k) || { k, pv: 0, u: 0 }); } }
  const grp = (col, extra = '') => all(`SELECT ${col} k, COUNT(*) n FROM events WHERE type='pv' AND ${W} ${extra} AND ${col} IS NOT NULL GROUP BY ${col} ORDER BY n DESC LIMIT 10`, ...A);
  const eng = get('SELECT COALESCE(SUM(sec),0) s, COUNT(*) c FROM engage WHERE sec>0 AND ' + W, ...A);
  const asian = get(`SELECT COUNT(*) n, COUNT(DISTINCT day||vid) u FROM events WHERE type='pv' AND path='/asian-traders' AND ${W}`, ...A);
  const cnt = t => get(`SELECT COUNT(*) n FROM events WHERE type=? AND ${W}`, t, ...A).n;
  const uniq = (f, t) => get("SELECT COUNT(DISTINCT day||vid) n FROM events WHERE type='pv' AND day BETWEEN ? AND ?", f, t).n;
  return {
    range: { from, to, granularity: gran },
    kpis: {
      today: uniq(today, today), month: uniq(today.slice(0, 7) + '-01', today), uniqueRange: uniq(from, to), uniqueAll: uniq('0000-00-00', '9999-99-99'),
      pageviews: cnt('pv'), visits: get(`SELECT COUNT(*) n FROM events WHERE type='pv' AND nv=1 AND ${W}`, ...A).n,
      active: get('SELECT COUNT(*) n FROM live WHERE ts>=?', Math.floor(Date.now() / 1000) - 90).n,
      avgSeconds: eng.c ? Math.round(eng.s / eng.c) : 0, asianViews: asian.n, asianUnique: asian.u, pdfViews: cnt('pdf_view'), pdfDownloads: cnt('pdf_dl')
    },
    series: out, pages: all(`SELECT path k, COUNT(*) n FROM events WHERE type='pv' AND ${W} GROUP BY path ORDER BY n DESC LIMIT 10`, ...A),
    devices: grp('dev', 'AND nv=1'), sources: grp('src', 'AND nv=1 AND src!=\'Internal\''), browsers: grp('br', 'AND nv=1'), os: grp('os', 'AND nv=1'),
    countries: grp('cc', 'AND nv=1'), cities: grp('city', 'AND nv=1'),
    catalogues: all(`SELECT cat k, SUM(type='pdf_view') views, SUM(type='pdf_dl') dl FROM events WHERE type IN('pdf_view','pdf_dl') AND cat IS NOT NULL AND ${W} GROUP BY cat ORDER BY views DESC`, ...A)
  };
}
function prune() {
  const cutoff = dayOf(Date.now() / 1000 - RETENTION * 86400), now = Math.floor(Date.now() / 1000);
  db.prepare('DELETE FROM events WHERE day<?').run(cutoff); db.prepare('DELETE FROM engage WHERE day<?').run(cutoff);
  db.prepare('DELETE FROM live WHERE ts<?').run(now - 86400); db.prepare('DELETE FROM sessions WHERE expires<?').run(now);
}
prune(); setInterval(prune, 6 * 3600 * 1000).unref();
if (!E.ANALYTICS_SECRET) console.warn('WARNING: ANALYTICS_SECRET not set. Unique-visitor counts will reset on every restart.');
module.exports = { db, collect, stats, dayOf, validDay, sourceOf, parseUA };

'use strict';
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const analytics = require('./lib/analytics');
const mountAdmin = require('./lib/admin');

const E = process.env;
const PROD = E.NODE_ENV === 'production';
const PORT = Number(E.PORT) || 3000;
const SITE_URL = (
  E.SITE_URL ||
  (process.env.RENDER_EXTERNAL_HOSTNAME
    ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}`
    : `http://localhost:${PORT}`)
).replace(/\/+$/, '');
const ORIGIN = new URL(SITE_URL).origin;
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const CAT = path.join(ROOT, 'catalogues');
const SERVICES = ['Host my existing PDF catalogue', 'Host multiple catalogues', 'Update or replace a catalogue', 'Pricing information', 'Something else'];

const mailReady = () => Boolean(E.RESEND_API_KEY && E.MAIL_FROM && E.INQUIRY_TO_EMAIL);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8')); } catch { return d; } };
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max + 1) : '';
const oneLine = (v, max) => clean(v, max).replace(/\s+/g, ' ');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', Number(E.TRUST_PROXY) || 0);

// HTTPS enforcement in production
app.use((req, res, next) => {
  if (PROD && !req.secure) return res.redirect(301, SITE_URL + req.originalUrl);
  next();
});

app.use(helmet({
  useDefaults: true,
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://challenges.cloudflare.com'],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      frameSrc: ['https://challenges.cloudflare.com'],
      workerSrc: ["'self'", 'blob:'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      'upgrade-insecure-requests': PROD ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false
}));

app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false, skip: req => req.path === '/api/collect' }));
app.use(express.json({ limit: '10kb' }));

const sameOrigin = req => { const o = req.get('origin'); return PROD ? o === ORIGIN : (!o || o === ORIGIN); };

// ---- Analytics collection (public, write-only: returns nothing and exposes no data) ----
const collectLimiter = rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: false, legacyHeaders: false, handler: (req, res) => res.status(204).end() });
app.post('/api/collect', collectLimiter, (req, res) => {
  res.status(204).end();
  const o = req.get('origin'); if (o && o !== ORIGIN) return;
  try { analytics.collect(req); } catch (e) { console.error('[analytics]', e.message); }
});
mountAdmin(app, { sameOrigin });   // /admin/login, /admin/analytics and /admin/api/* (all require a signed-in administrator)

const inquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many inquiries from this connection. Please try again later.' }
});

// ---- Public config (only values that are safe to publish) ----
app.get('/api/config', (req, res) => {
  const c = readJson('contacts.json', {});
  const pick = o => Object.fromEntries(['phone', 'email', 'whatsapp', 'address'].map(k => [k, oneLine(o && o[k], 150)]));
  res.set('Cache-Control', 'no-store').json({
    turnstileSiteKey: E.TURNSTILE_SITE_KEY || '',
    contacts: { service: pick(c.service), asian: pick(c.asian) }
  });
});

// ---- Catalogue list (reads manifest on every request, so updates need no restart) ----
app.get('/api/catalogues', (req, res) => {
  const items = readJson('catalogues.json', []).filter(i => /^[a-z0-9-]+$/.test(i.id) && /^[a-z0-9-]+\.pdf$/.test(i.file))
    .flatMap(i => {
      try { return [{ id: i.id, title: oneLine(i.title, 100), description: oneLine(i.description, 300), file: i.file, sample: Boolean(i.sample), bytes: fs.statSync(path.join(CAT, i.file)).size }]; }
      catch { return []; }
    });
  res.set('Cache-Control', 'no-cache').json(items);
});

app.get('/catalogues/:f', (req, res, next) => {
  if (!/^[a-z0-9-]+\.pdf$/.test(req.params.f)) return next();
  res.type('application/pdf').sendFile(req.params.f, { root: CAT, dotfiles: 'deny', headers: { 'Content-Disposition': 'inline', 'Cache-Control': 'no-cache' } }, err => { if (err) next(); });
});

// ---- Inquiry ----
function validate(b) {
  b = b && typeof b === 'object' ? b : {};
  const d = {
    fullName: oneLine(b.fullName, 100), businessName: oneLine(b.businessName, 120), email: oneLine(b.email, 254),
    phone: oneLine(b.phone, 20), service: oneLine(b.service, 60), message: clean(b.message, 2000)
  };
  const f = {};
  if (d.fullName.length < 2 || d.fullName.length > 100) f.fullName = 'Please enter your full name.';
  if (d.businessName.length > 120) f.businessName = 'Business name is too long.';
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(d.email) || d.email.length > 254) f.email = 'Please enter a valid email address.';
  if (d.phone && !/^[0-9+()\-\s]{7,20}$/.test(d.phone)) f.phone = 'Please enter a valid phone number, or leave it blank.';
  if (!SERVICES.includes(d.service)) f.service = 'Please choose a service.';
  if (d.message.length < 10 || d.message.length > 2000) f.message = 'Please write a message of 10 to 2000 characters.';
  return { data: d, fields: f };
}

async function turnstileOk(token, ip) {
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret: E.TURNSTILE_SECRET_KEY, response: token, remoteip: ip || '' }),
    signal: AbortSignal.timeout(8000)
  });
  return r.ok && (await r.json()).success === true;
}

async function sendMail(d) {
  const text = `New catalogue hosting inquiry\n\nName: ${d.fullName}\nBusiness: ${d.businessName || '-'}\nEmail: ${d.email}\nPhone: ${d.phone || '-'}\nService: ${d.service}\n\nMessage:\n${d.message}\n`;
  const row = (k, v) => `<tr><td style="padding:4px 12px 4px 0;color:#555">${k}</td><td>${esc(v || '-')}</td></tr>`;
  const html = `<h2>New catalogue hosting inquiry</h2><table>${row('Name', d.fullName)}${row('Business', d.businessName)}${row('Email', d.email)}${row('Phone', d.phone)}${row('Service', d.service)}</table><p style="white-space:pre-wrap">${esc(d.message)}</p>`;
  const r = await fetch(E.RESEND_API_URL || 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${E.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: E.MAIL_FROM, to: [E.INQUIRY_TO_EMAIL], reply_to: d.email, subject: `New catalogue inquiry from ${d.fullName}`, text, html }),
    signal: AbortSignal.timeout(10000)
  });
  if (!r.ok) throw new Error('Mail provider responded ' + r.status);
}

app.post('/api/inquiry', inquiryLimiter, async (req, res) => {
  // CSRF defence: JSON-only + same-origin check (cross-site pages cannot send this without a CORS preflight, which is refused)
  const origin = req.get('origin');
  if (PROD ? origin !== ORIGIN : (origin && origin !== ORIGIN)) return res.status(403).json({ error: 'Request not allowed.' });
  if (!req.is('application/json')) return res.status(415).json({ error: 'Unsupported request.' });

  if (clean(req.body && req.body.website, 50)) return res.json({ ok: true }); // honeypot: bots only

  const { data, fields } = validate(req.body);
  if (Object.keys(fields).length) return res.status(400).json({ error: 'Please check the highlighted fields.', fields });
  if (!mailReady()) return res.status(503).json({ error: 'Our inquiry system is not available right now. Please try again later.' });

  try {
    if (E.TURNSTILE_SECRET_KEY) {
      const token = clean(req.body.turnstileToken, 2048);
      if (!token || !(await turnstileOk(token, req.ip))) return res.status(400).json({ error: 'Please complete the security check and try again.' });
    }
    await sendMail(data);
    res.json({ ok: true });
  } catch (err) {
    console.error('[inquiry] delivery failed:', err.message);
    res.status(502).json({ error: 'We could not send your inquiry. Your details are still in the form, so please try again.' });
  }
});

// ---- SEO files generated from SITE_URL ----
app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`));
app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>${SITE_URL}/</loc></url>\n<url><loc>${SITE_URL}/asian-traders</loc></url>\n<url><loc>${SITE_URL}/privacy</loc></url>\n</urlset>\n`));

// ---- Static files ----
app.use('/vendor/pdfjs', express.static(path.join(ROOT, 'node_modules/pdfjs-dist/build'), { index: false, maxAge: '30d' }));
app.use(express.static(PUB, { extensions: ['html'], maxAge: '1h', dotfiles: 'ignore' }));

app.use((req, res) => res.status(404).sendFile(path.join(PUB, '404.html')));
app.use((err, req, res, next) => { // eslint-disable-line
  if (err && err.type && String(err.type).startsWith('entity')) return res.status(400).json({ error: 'Invalid request.' });
  console.error('[server]', err && err.message);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

module.exports = app;
if (require.main === module) {
  if (PROD && !E.TURNSTILE_SECRET_KEY) console.warn('WARNING: TURNSTILE_SECRET_KEY not set. Inquiry form has no CAPTCHA protection.');
  if (!mailReady()) console.warn('WARNING: email is not configured. /api/inquiry will return 503 until RESEND_API_KEY, MAIL_FROM and INQUIRY_TO_EMAIL are set.');
  app.listen(PORT, () => console.log(`Listening on ${PORT} (${SITE_URL})`));
}

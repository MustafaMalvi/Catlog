# Catalogue Link: PDF catalogue hosting website

Two pages served by one small Node.js app:

- `/` is the service website (hero, services, how it works, why us, pricing placeholders, FAQ, large contact section with a real inquiry form).
- `/asian-traders` is the demonstration client page with several catalogues and a full PDF viewer.

It is a hosting and viewing service only. There are no product cards, carts or payments.

## Project layout
```
server.js              Express app: security headers, rate limits, /api/inquiry, /api/catalogues, static files
public/                Frontend (index.html, asian-traders.html, 404.html, css/, js/, img/)
catalogues/            The hosted PDF files
data/catalogues.json   Catalogue list shown on each business page
data/contacts.json     PUBLIC contact details (leave blank until verified)
scripts/add-catalogue.js   Validates and adds or replaces a PDF
scripts/make-samples.js    Regenerates the labelled sample PDFs
.env.example           Configuration template (no secrets)
```
No database is needed. State lives in `data/catalogues.json` and the `catalogues/` folder.

## Run locally
```
npm install
cp .env.example .env     # edit values; set NODE_ENV=development for local use
npm start                # http://localhost:3000
```
Without email settings the form shows an error (HTTP 503). It never pretends to send.

## Email setup (Resend)
1. Create an account at resend.com and verify your sending domain (DNS records).
2. Create an API key.
3. In `.env` (or your host's environment settings) set `RESEND_API_KEY`, `MAIL_FROM` (an address on the verified domain) and `INQUIRY_TO_EMAIL` (your private inbox).
4. Restart and send a test inquiry. The visitor's email is set as Reply-To, so you can reply directly.

To use another provider (SMTP, SendGrid, etc.), replace the `sendMail()` function in `server.js`. Keep credentials in environment variables.

## Spam protection (Cloudflare Turnstile)
Create a free Turnstile widget in Cloudflare for your domain. Put the site key in `TURNSTILE_SITE_KEY` and the secret in `TURNSTILE_SECRET_KEY`. When the secret is set, the server rejects submissions without a valid token. The site key is public by design. The secret never leaves the server.

## Deploy
Any host that runs Node 18.17+ works (Render, Railway, Fly.io, a VPS with Nginx or Caddy).
1. Upload the project (do not upload `.env` or `node_modules`).
2. Build command `npm install`, start command `npm start`.
3. Set the environment variables from `.env.example` in the host's dashboard.
4. Set `SITE_URL` to your final https address and `TRUST_PROXY=1` when behind the host's proxy.
5. Point your domain at the host and enable HTTPS (most hosts do this automatically). In production the app redirects http to https and sends HSTS.
6. Submit `https://your-domain/sitemap.xml` to Google Search Console. `robots.txt` and the sitemap are generated from `SITE_URL`.

Use a host with a persistent disk, or redeploy after changes, because PDFs and `data/` are plain files.

## Contact details
Edit `data/contacts.json`. Only non-empty values appear on the pages, and only after you fill them in. Do not put private numbers here. Everything in this file is public. The inbox that receives inquiries (`INQUIRY_TO_EMAIL`) is never sent to browsers.

## Adding and updating client PDFs
Upload is deliberately not available through the website, so there is no public upload endpoint to attack. Only people with server or deploy access can change PDFs.
```
node scripts/add-catalogue.js ./locks-2027.pdf locks "Locks Catalogue" "Optional description"
```
- A new `id` adds a catalogue. An existing `id` replaces its PDF, so the same link keeps working.
- The script checks the PDF header and end marker, the 50 MB limit, and rejects files with JavaScript, launch actions or embedded files.
- The change shows up immediately; no restart is needed.
- To remove a catalogue, delete its entry in `data/catalogues.json` and its file in `catalogues/`.
- A catalogue can be opened directly with `/asian-traders#locks` (the id after the #).
- Replace the four sample PDFs with real ones using the same ids. This also clears the "Sample" label.
- For a new client, copy `public/asian-traders.html` to a new page and give it its own catalogue list. Multi-client automation is not included.

## Security implemented
- Secrets only in environment variables; none in frontend code (checked).
- Server-side validation of every field, length limits, control-character stripping, HTML-escaped email body, single-line fields to prevent header injection.
- Rate limits: 5 inquiries per hour per visitor address, 300 requests per 15 minutes overall.
- Honeypot field and Cloudflare Turnstile verified on the server.
- CSRF defence: the endpoint accepts only JSON from the site's own origin (Origin check), which other websites cannot send without a refused CORS preflight. No cookies or sessions are used.
- Helmet security headers, strict Content-Security-Policy (scripts only from this site and Turnstile, no inline scripts or styles), frame-ancestors none, nosniff, HSTS, no-referrer.
- Generic error messages to visitors; details only in server logs.
- PDFs are served only from an allow-listed filename pattern, with the PDF content type. No directory listing, dotfiles denied, no server code in the upload folder.
- PDF.js runs with eval disabled and is self-hosted from `node_modules`.
- Request body limited to 10 KB.

## Remaining setup and limits
- Rate limiting is in memory. If you run several server copies, use a shared store.
- The PDF content check looks for known risky keys. It cannot see inside compressed streams, so only accept PDFs from clients you trust.
- Run `npm audit` and `npm update` regularly.
- No site can be made completely hacker-proof. Keep the host account protected with strong passwords and two-factor login.
- "Catalogue Link" is a working name. Search and replace it to rename. Add your own pricing in `public/index.html` (marked `[Plan name]`).
- No Open Graph preview image is included. Add a 1200x630 PNG and an `og:image` tag if you want link previews with a picture.
- Placeholder text in square brackets is intentional until you supply verified details.

---

# Private visitor analytics

First-party analytics are built in. Data stays in your own SQLite file (`data/analytics.db`). Nothing is sent to a third party and nothing is shown on public pages.

## Owner dashboard
- Sign in at `/admin/login`, then use `/admin/analytics`. Nothing links to these addresses from the public site, and search engines are told to ignore them.
- Shows visitors today and this month, unique visitors, page views, visits, active visitors now, average time on site, Asian Traders page visits, PDF views and downloads (per catalogue), most visited pages, traffic sources, devices, browsers, operating systems, countries and cities.
- Date filters: Today, Last 7 days, Last 30 days, This month, or any custom range. The graph can be daily, weekly or monthly.

## Create the administrator (once, on the server)
```
npm install
# put ANALYTICS_SECRET in .env first (see .env.example)
node scripts/create-admin.js yourusername
```
You are asked for a password (at least 12 characters), typed hidden. Run the same command again to reset a password. That also signs the account out everywhere. No default account exists, and no credentials are in any file.

## How it works
- The page tracker (`public/js/analytics.js`, about 0.6 KB gzipped) sends small background messages that do not block the page. The server answers with an empty response.
- **No cookies, no IP addresses and no browser strings are stored.** To count a visitor once per day, the server mixes IP and browser details with a secret and the date into a short code, then discards the inputs. The code changes daily, so it cannot be used to follow people over time.
- Visits from browsers that send Do Not Track or Global Privacy Control, from known bots, and from other websites are ignored.
- Only the pages `/`, `/asian-traders` and `/privacy` are counted. Catalogue opens (`pdf_view`) and downloads (`pdf_dl`) are separate events.
- A visit starts after 30 minutes without activity. Active visitors are those seen in the last 90 seconds. Time on site counts only seconds when the page is visible.
- Data older than `ANALYTICS_RETENTION_DAYS` (default 400) is deleted automatically.

## Things to know
- **Unique visitors are per day.** Someone who returns on another day counts again. That is the price of not using cookies or permanent IDs.
- **Country and city need your host.** The app reads Cloudflare (`CF-IPCountry`, `CF-IPCity`) or Vercel headers when present. In Cloudflare, enable "Add visitor location headers" for the city. Without them these panels stay empty. No location database is bundled.
- **WhatsApp traffic is often hidden.** WhatsApp and many apps send no referrer, so those visits show as "Direct / unknown". To count them, share links ending in `?utm_source=whatsapp` (also works for `instagram`, `facebook`, etc.).
- **Set `ANALYTICS_SECRET`** and keep it stable. If it changes, daily counts still work but the codes change.
- **Keep the database on persistent storage** (`DB_PATH`) and back it up. If your host wipes the disk on every deploy, you lose the data and the admin account.
- `TRUST_PROXY` must be set correctly behind a proxy, otherwise every visitor looks like the same address.
- Time on site can be inflated slightly by anyone who deliberately sends fake messages (limited to 120 per minute per address). Treat it as an estimate.
- **Privacy law:** because no cookies or personal profiles are used, many regions do not require a consent banner for this kind of counting. Rules differ by country, so confirm with a local adviser. A short `/privacy` page is included. Add your contact details to it.

## Admin security
- Passwords are hashed with scrypt and a unique salt. Plain passwords are never stored or logged.
- Login is limited to 8 failed attempts per 15 minutes per address, plus a lockout after 10 failures on the same username. Unknown usernames take the same time as wrong passwords, and the error message is the same.
- Sessions are random 256-bit tokens kept in the server database (only a hash of the token is stored), sent in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` and `__Host-` prefixed in production). They expire after 2 idle hours or 12 hours in total, and a fresh token is issued at every login.
- Every admin page script and data endpoint answers 401 or redirects to login without a valid session. Responses are marked `no-store` and `noindex`. Logout requires a CSRF token.
- The dashboard has no inline scripts, so the strict Content-Security-Policy still applies.
- Remaining steps for you: use a strong unique password, keep HTTPS on, and limit who can reach the server. For extra protection, you can also restrict `/admin` by IP address or Cloudflare Access at your host.

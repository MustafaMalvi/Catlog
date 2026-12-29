// Usage: node scripts/add-catalogue.js <file.pdf> <id> "<Title>" ["<Description>"]
// Adds a new catalogue, or REPLACES the PDF if <id> already exists. Validates the file first.
const fs = require('fs'), path = require('path');
const [src, id, title, desc = ''] = process.argv.slice(2);
const MAX = 50 * 1024 * 1024;
const fail = m => { console.error('Error: ' + m); process.exit(1); };
if (!src || !id || !title) fail('Usage: node scripts/add-catalogue.js <file.pdf> <id> "<Title>" ["<Description>"]');
if (!/^[a-z0-9-]{2,60}$/.test(id)) fail('id must be 2-60 characters: lowercase letters, numbers, hyphens.');
if (!fs.existsSync(src) || !fs.statSync(src).isFile()) fail('File not found.');
const buf = fs.readFileSync(src);
if (buf.length > MAX) fail('PDF is larger than 50 MB.');
if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') fail('File is not a PDF (missing %PDF- header).');
if (!buf.subarray(-2048).toString('latin1').includes('%%EOF')) fail('PDF looks truncated or corrupt (no %%EOF).');
const text = buf.toString('latin1');
for (const bad of ['/JavaScript', '/JS ', '/JS(', '/Launch', '/EmbeddedFile']) if (text.includes(bad)) fail(`PDF contains active or embedded content (${bad.trim()}). Re-export it as a plain PDF.`);
const root = path.join(__dirname, '..');
const file = id + '.pdf';
fs.writeFileSync(path.join(root, 'catalogues', file), buf);
const mf = path.join(root, 'data', 'catalogues.json');
const list = JSON.parse(fs.readFileSync(mf, 'utf8'));
const i = list.findIndex(x => x.id === id);
const entry = { id, title, description: desc || (i >= 0 ? list[i].description : ''), file, sample: false };
if (i >= 0) list[i] = entry; else list.push(entry);
fs.writeFileSync(mf, JSON.stringify(list, null, 2) + '\n');
console.log(`${i >= 0 ? 'Replaced' : 'Added'} "${title}" (${(buf.length / 1048576).toFixed(2)} MB). No restart needed.`);

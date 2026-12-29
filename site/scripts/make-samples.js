// Generates clearly labelled SAMPLE placeholder PDFs. Not Asian Traders content.
const fs = require('fs'), path = require('path');
function pdf(title) {
  const pages = [1, 2, 3, 4].map(n => [title, `Sample page ${n} of 4`, 'SAMPLE PLACEHOLDER - not real catalogue content']);
  const o = ['', '', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'], kids = [];
  pages.forEach(p => {
    const n = o.length + 1; kids.push(n + ' 0 R');
    const s = `0.71 0.33 0.04 rg 0 752 595 90 re f 0.1 g BT /F 32 Tf 50 640 Td (${p[0]}) Tj /F 18 Tf 0 -40 Td (${p[1]}) Tj 0 -30 Td (${p[2]}) Tj ET 0.75 G 50 100 495 400 re S`;
    o.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F 3 0 R>>>>/Contents ${n + 1} 0 R>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`);
  });
  o[0] = '<</Type/Catalog/Pages 2 0 R>>'; o[1] = `<</Type/Pages/Kids[${kids.join(' ')}]/Count ${kids.length}>>`;
  let f = '%PDF-1.4\n'; const off = o.map((b, i) => { const a = f.length; f += `${i + 1} 0 obj\n${b}\nendobj\n`; return a; });
  const x = f.length;
  f += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n` + off.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${o.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(f, 'latin1');
}
const dir = path.join(__dirname, '..', 'catalogues');
fs.mkdirSync(dir, { recursive: true });
[['door-handles', 'Door Handles (SAMPLE)'], ['locks', 'Locks (SAMPLE)'], ['hinges', 'Hinges (SAMPLE)'], ['other-collections', 'Other Collections (SAMPLE)']]
  .forEach(([id, t]) => fs.writeFileSync(path.join(dir, id + '.pdf'), pdf(t)));
console.log('Sample PDFs written to catalogues/');

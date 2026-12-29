(() => {
  const $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
  const iso = d => d.toISOString().slice(0, 10), now = new Date();
  const ago = n => { const d = new Date(now); d.setDate(d.getDate() - n); return iso(d); };
  const mmss = s => s >= 60 ? Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's' : s + 's';
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  let csrf = '';
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const sv = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };

  function kpi(l, v, s) { const c = el('div', 'card kpi'); c.append(el('b', null, v), el('span', null, l)); if (s) c.append(el('small', null, s)); return c; }
  function list(title, rows, fmt) {
    const c = el('div', 'card'); c.append(el('h2', null, title));
    if (!rows.length) c.append(el('p', 'empty', 'No data for this period.'));
    const max = Math.max(1, ...rows.map(r => r.n));
    rows.forEach(r => { const d = el('div', 'bar'), t = el('div'), i = el('i'); i.style.width = Math.max(3, r.n / max * 100) + '%'; t.append(i); d.append(el('span', null, fmt ? fmt(r.k) : r.k), t, el('span', null, r.n)); c.append(d); });
    return c;
  }
  function chart(rows) {
    const W = 900, H = 280, L = 44, B = 36, T = 12, R = 12, max = Math.max(5, ...rows.map(r => Math.max(r.pv, r.u)));
    const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Visitors and page views over time' });
    const x = i => L + (rows.length < 2 ? (W - L - R) / 2 : i * (W - L - R) / (rows.length - 1)), y = v => T + (H - T - B) * (1 - v / max);
    for (let g = 0; g <= 4; g++) { const v = Math.round(max * g / 4), yy = y(v); s.append(sv('line', { x1: L, x2: W - R, y1: yy, y2: yy, stroke: '#e3eaee' })); const t = sv('text', { x: L - 6, y: yy + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#4a5a66' }); t.textContent = v; s.append(t); }
    const step = Math.ceil(rows.length / 8);
    rows.forEach((r, i) => { if (i % step) return; const t = sv('text', { x: x(i), y: H - 12, 'text-anchor': 'middle', 'font-size': 11, fill: '#4a5a66' }); t.textContent = r.k.slice(rows.length > 40 || r.k.length < 8 ? 0 : 5); s.append(t); });
    [['pv', '#2563a8'], ['u', '#0b7a5e']].forEach(([k, col]) => {
      s.append(sv('polyline', { points: rows.map((r, i) => x(i) + ',' + y(r[k])).join(' '), fill: 'none', stroke: col, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
      if (rows.length <= 45) rows.forEach((r, i) => { const c = sv('circle', { cx: x(i), cy: y(r[k]), r: 3.5, fill: col }); const t = sv('title', {}); t.textContent = `${r.k}: ${r[k]} ${k === 'pv' ? 'page views' : 'visitors'}`; c.append(t); s.append(c); });
    });
    $('chart').replaceChildren(s);
  }
  async function load() {
    $('err').hidden = true;
    const p = new URLSearchParams({ from: $('from').value, to: $('to').value, granularity: $('gran').value });
    const r = await fetch('/admin/api/stats?' + p);
    if (r.status === 401) { location.href = '/admin/login'; return; }
    const d = await r.json();
    if (!r.ok) { $('err').textContent = d.error || 'Could not load statistics.'; $('err').hidden = false; return; }
    const k = d.kpis;
    $('kpis').replaceChildren(kpi('Visitors today', k.today), kpi('Visitors this month', k.month), kpi('Unique visitors (selected period)', k.uniqueRange, 'All time: ' + k.uniqueAll), kpi('Page views', k.pageviews, k.visits + ' visits'),
      kpi('Active now (estimate)', k.active, 'last 90 seconds'), kpi('Average time on site', mmss(k.avgSeconds), 'per visitor per day'), kpi('Asian Traders page', k.asianViews, k.asianUnique + ' unique visitors'),
      kpi('PDF catalogue views', k.pdfViews), kpi('PDF downloads', k.pdfDownloads));
    chart(d.series);
    const cat = el('div', 'card'); cat.append(el('h2', null, 'PDF views and downloads by catalogue'));
    if (!d.catalogues.length) cat.append(el('p', 'empty', 'No data for this period.'));
    d.catalogues.forEach(c => { const row = el('div', 'bar'); row.append(el('span', null, c.k), el('span', null, c.views + ' views'), el('span', null, c.dl + ' downloads')); cat.append(row); });
    $('lists').replaceChildren(list('Most visited pages (views)', d.pages), list('Traffic sources (visits)', d.sources), list('Devices (visits)', d.devices), cat,
      list('Browsers (visits)', d.browsers), list('Operating systems (visits)', d.os), list('Countries (visits)', d.countries, c => { try { return names.of(c); } catch { return c; } }), list('Cities (visits)', d.cities));
  }
  document.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('[data-p]').forEach(x => x.classList.toggle('on', x === b));
    const p = b.dataset.p; $('to').value = iso(now);
    $('from').value = p === 'today' ? iso(now) : p === 'month' ? iso(now).slice(0, 8) + '01' : ago(Number(p) - 1);
    load();
  }));
  $('apply').addEventListener('click', () => { document.querySelectorAll('[data-p]').forEach(x => x.classList.remove('on')); load(); });
  $('gran').addEventListener('change', load);
  $('out').addEventListener('click', async () => { await fetch('/admin/api/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrf } }); location.href = '/admin/login'; });
  $('from').value = ago(29); $('to').value = iso(now);
  fetch('/admin/api/me').then(r => r.json()).then(d => { csrf = d.csrf; }).catch(() => {}).finally(load);
})();

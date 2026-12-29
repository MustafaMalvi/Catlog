(() => {
  const $ = id => document.getElementById(id);
  const list = $('cat-list'), wrap = $('viewer-wrap'), viewer = $('viewer'), stage = $('stage'), info = $('v-info'), zoomEl = $('v-zoom');
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt) e.textContent = txt; return e; };
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js';
  let doc = null, page = 1, zoom = 1, job = 0, cur = null, items = [];

  const msg = (text, retry) => { stage.replaceChildren(); const d = el('div', 'v-msg', text); if (retry) { const b = el('button', 'btn', 'Try again'); b.type = 'button'; b.onclick = retry; d.append(el('br'), b); } stage.append(d); };

  async function draw() {
    if (!doc) return; const id = ++job;
    try {
      const p = await doc.getPage(page), w = Math.min(stage.clientWidth - 32, 900), base = w / p.getViewport({ scale: 1 }).width;
      const v = p.getViewport({ scale: base * zoom }), r = window.devicePixelRatio || 1, c = document.createElement('canvas');
      c.width = v.width * r; c.height = v.height * r; c.style.width = v.width + 'px'; c.style.height = v.height + 'px';
      await p.render({ canvasContext: c.getContext('2d'), viewport: v, transform: [r, 0, 0, r, 0, 0] }).promise;
      if (id !== job) return;
      stage.replaceChildren(c); info.textContent = `Page ${page} of ${doc.numPages}`; zoomEl.textContent = Math.round(zoom * 100) + '%';
    } catch { if (id === job) msg('This page could not be displayed.', draw); }
  }
  const go = n => { if (!doc) return; page = Math.max(1, Math.min(doc.numPages, n)); stage.scrollTo(0, 0); draw(); };
  const zm = d => { zoom = Math.max(.5, Math.min(3, zoom + d)); draw(); };

  async function open(item, push = true) {
    cur = item; wrap.hidden = false; $('v-title').textContent = item.title; $('v-sample').hidden = !item.sample;
    const dl = $('v-download'); dl.href = '/catalogues/' + item.file; dl.setAttribute('download', item.file);
    $('v-download2').href = dl.href; $('v-download2').setAttribute('download', item.file);
    info.textContent = 'Loading…'; msg('Loading catalogue…'); page = 1; zoom = 1;
    if (push) history.replaceState(null, '', '#' + item.id);
    wrap.scrollIntoView();
    try { if (doc) doc.destroy(); doc = await pdfjsLib.getDocument({ url: dl.href, isEvalSupported: false }).promise; if (cur !== item) return; if (window.track) track('pdf_view', item.id); draw(); }
    catch { doc = null; info.textContent = 'Error'; msg('This catalogue could not be loaded. Check your connection and try again.', () => open(item, false)); }
  }
  function close() { if (viewer.classList.contains('full')) fs(false); wrap.hidden = true; cur = null; if (doc) { doc.destroy(); doc = null; } history.replaceState(null, '', location.pathname); document.getElementById('catalogues').scrollIntoView(); }
  function fs(on) {
    viewer.classList.toggle('full', on); $('v-full').textContent = on ? 'Exit full screen' : 'Full screen'; document.body.style.overflow = on ? 'hidden' : '';
    if (on && viewer.requestFullscreen) viewer.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setTimeout(draw, 150);
  }

  $('v-prev').onclick = () => go(page - 1); $('v-next').onclick = () => go(page + 1);
  $('v-in').onclick = () => zm(.25); $('v-out').onclick = () => zm(-.25);
  $('v-full').onclick = () => fs(!viewer.classList.contains('full'));
  $('v-back').onclick = close;
  ['v-download', 'v-download2'].forEach(i => $(i).addEventListener('click', () => { if (cur && window.track) track('pdf_dl', cur.id); }));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && viewer.classList.contains('full')) fs(false); });
  document.addEventListener('keydown', e => {
    if (wrap.hidden || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight') go(page + 1); else if (e.key === 'ArrowLeft') go(page - 1); else if (e.key === 'Escape' && viewer.classList.contains('full')) fs(false);
  });
  let t0 = null;
  stage.addEventListener('touchstart', e => { const t = e.touches[0]; t0 = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, l: stage.scrollLeft <= 2, r: stage.scrollLeft + stage.clientWidth >= stage.scrollWidth - 2 } : null; }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (!t0 || e.touches.length) return; const dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) { if (dx < 0 && t0.r) go(page + 1); if (dx > 0 && t0.l) go(page - 1); } t0 = null;
  }, { passive: true });
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 200); });

  fetch('/api/catalogues').then(r => { if (!r.ok) throw 0; return r.json(); }).then(data => {
    items = data; list.replaceChildren();
    if (!items.length) { list.append(el('p', null, 'No catalogues have been published yet.')); return; }
    items.forEach(it => {
      const c = el('article', 'card cat-card'), ic = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ic.setAttribute('class', 'ic'); ic.setAttribute('aria-hidden', 'true');
      const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '/img/icons.svg#i-file'); ic.append(u);
      const h = el('h3', null, it.title); if (it.sample) h.append(el('span', 'badge', 'Sample'));
      const b = el('button', 'btn', 'Open catalogue'); b.type = 'button'; b.setAttribute('aria-label', 'Open ' + it.title); b.onclick = () => open(it);
      c.append(ic, h, el('p', null, it.description), el('div', 'meta', 'PDF, ' + (it.bytes / 1048576 < 0.1 ? Math.max(1, Math.round(it.bytes / 1024)) + ' KB' : (it.bytes / 1048576).toFixed(1) + ' MB')), b);
      list.append(c);
    });
    const hit = items.find(i => i.id === location.hash.slice(1)); if (hit) open(hit, false);
  }).catch(() => { list.replaceChildren(el('p', null, 'The catalogue list could not be loaded. Please refresh the page.')); });
})();

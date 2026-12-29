// Cookie-free, first-party analytics. Sends no personal data. Respects Do Not Track / Global Privacy Control.
(() => {
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl) { window.track = () => {}; return; }
  const send = o => {
    const b = JSON.stringify(o);
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/collect', new Blob([b], { type: 'application/json' }))) return; } catch (e) {}
    fetch('/api/collect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: b, keepalive: true }).catch(() => {});
  };
  const p = location.pathname, qs = new URLSearchParams(location.search);
  window.track = (t, c) => send({ t, p, c });
  send({ t: 'pv', p, r: document.referrer, u: qs.get('utm_source') || qs.get('ref') || '' });
  let last = Date.now();
  const flush = () => { const n = Date.now(); send({ t: 'ping', p, s: Math.round((n - last) / 1000) }); last = n; };
  setInterval(() => { if (document.visibilityState === 'visible') flush(); }, 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); else last = Date.now(); });
})();

const f = document.getElementById('f'), m = document.getElementById('m'), b = document.getElementById('b');
f.addEventListener('submit', async e => {
  e.preventDefault(); if (b.disabled) return;
  m.hidden = true; b.disabled = true; b.textContent = 'Signing in…';
  try {
    const r = await fetch('/admin/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: f.u.value, password: f.p.value }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.ok) { location.href = '/admin/analytics'; return; }
    m.textContent = d.error || 'Sign in failed. Please try again.'; m.hidden = false; f.p.value = '';
  } catch { m.textContent = 'Could not reach the server. Please try again.'; m.hidden = false; }
  b.disabled = false; b.textContent = 'Sign in';
});

(() => {
  const form = document.getElementById('inquiry-form'); if (!form) return;
  const btn = document.getElementById('submit-btn'), status = document.getElementById('form-status');
  const label = btn.querySelector('.lbl'), spin = btn.querySelector('.spin');
  let busy = false, token = '', widget = null;

  window.configReady.then(cfg => {
    if (!cfg.turnstileSiteKey) return;
    window.onTurnstileLoad = () => { widget = turnstile.render('#turnstile', { sitekey: cfg.turnstileSiteKey, callback: t => { token = t; }, 'expired-callback': () => { token = ''; }, 'error-callback': () => { token = ''; } }); };
    const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad'; s.async = true; document.head.appendChild(s);
  });

  const rules = {
    fullName: v => v.trim().length >= 2 || 'Please enter your full name.',
    email: v => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(v.trim()) || 'Please enter a valid email address.',
    phone: v => !v.trim() || /^[0-9+()\-\s]{7,20}$/.test(v.trim()) || 'Please enter a valid phone number, or leave it blank.',
    service: v => !!v || 'Please choose a service.',
    message: v => v.trim().length >= 10 || 'Please write at least 10 characters.'
  };
  const setErr = (name, msg) => {
    const f = form.elements[name], e = document.getElementById('err-' + name); if (!f || !e) return;
    e.textContent = msg || ''; f.setAttribute('aria-invalid', msg ? 'true' : 'false');
  };
  const show = (type, msg) => { status.className = 'status ' + type; status.textContent = msg; status.hidden = false; status.focus(); };
  const loading = on => { busy = on; btn.disabled = on; spin.hidden = !on; label.textContent = on ? 'Sending…' : 'Submit Inquiry'; };

  form.addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return;
    status.hidden = true;
    let first = null;
    for (const [n, rule] of Object.entries(rules)) { const r = rule(form.elements[n].value); setErr(n, r === true ? '' : r); if (r !== true && !first) first = form.elements[n]; }
    if (first) { first.focus(); return; }
    if (window.turnstile && widget !== null && !token) { show('bad', 'Please complete the security check below, then submit again.'); return; }
    loading(true);
    try {
      const body = Object.fromEntries(new FormData(form)); body.turnstileToken = token;
      const res = await fetch('/api/inquiry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) { form.reset(); token = ''; if (widget !== null) turnstile.reset(widget); show('ok', 'Thank you. Your inquiry has been sent. We will reply to the email address you provided.'); }
      else {
        if (data.fields) Object.entries(data.fields).forEach(([k, v]) => setErr(k, v));
        show('bad', data.error || 'Something went wrong. Please try again.');
        if (widget !== null) { turnstile.reset(widget); token = ''; }
      }
    } catch { show('bad', 'We could not reach the server. Check your connection and try again. Your details are still in the form.'); }
    finally { loading(false); }
  });
})();

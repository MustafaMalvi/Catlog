(() => {
  const toggle = document.querySelector('.menu-toggle'), nav = document.getElementById('nav-links');
  if (toggle && nav) {
    const set = o => { toggle.setAttribute('aria-expanded', String(o)); nav.classList.toggle('open', o); };
    toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
    nav.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') set(false); });
  }
  // active section highlight
  const links = [...document.querySelectorAll('#nav-links a[href^="#"]')];
  if ('IntersectionObserver' in window && links.length) {
    const byId = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      links.forEach(l => l.removeAttribute('aria-current'));
      const a = byId.get(e.target.id); if (a) a.setAttribute('aria-current', 'true');
    }), { rootMargin: '-40% 0px -55% 0px' });
    byId.forEach((a, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  }
  // public config + verified contact details (only shown when the owner has filled them in)
  window.configReady = fetch('/api/config').then(r => r.json()).catch(() => ({}));
  window.configReady.then(cfg => {
    const c = cfg.contacts || {};
    document.querySelectorAll('[data-contact]').forEach(li => {
      const [group, field] = li.dataset.contact.split('.');
      const v = c[group] && c[group][field]; if (!v) return;
      const val = li.querySelector('.val'); val.textContent = v;
      if (val.tagName === 'A') val.href = field === 'email' ? 'mailto:' + v : field === 'whatsapp' ? 'https://wa.me/' + v.replace(/\D/g, '') : 'tel:' + v.replace(/[^\d+]/g, '');
      li.hidden = false;
    });
    document.querySelectorAll('.contact-list').forEach(ul => {
      const empty = ul.nextElementSibling;
      if (empty && empty.classList.contains('contact-empty')) empty.hidden = !!ul.querySelector('li:not([hidden])');
      ul.hidden = !ul.querySelector('li:not([hidden])');
    });
  });
})();

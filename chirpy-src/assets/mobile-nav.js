(() => {
  const sidebar = document.getElementById('sidebar');
  const toggle = document.getElementById('sidebar-trigger');
  const mask = document.getElementById('mask');
  if (!sidebar || !toggle || !mask) return;

  const close = document.createElement('button');
  close.id = 'sidebar-close';
  close.type = 'button';
  close.setAttribute('aria-label', '关闭导航');
  close.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  sidebar.prepend(close);
  const isOpen = () => document.body.hasAttribute('sidebar-display');
  toggle.setAttribute('aria-controls', 'sidebar');
  toggle.setAttribute('aria-expanded', 'false');

  // Chirpy normally binds both clicks. Keep navigation working if its CDN dependencies fail.
  function fallback() {
    const expanded = document.body.toggleAttribute('sidebar-display');
    sidebar.classList.toggle('z-2', expanded);
    mask.classList.toggle('d-none', !expanded);
  }
  toggle.onclick ??= fallback;
  mask.onclick ??= fallback;

  function dismiss() {
    if (isOpen()) mask.click();
  }
  close.addEventListener('click', dismiss);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') dismiss();
  });
  new MutationObserver(() => {
    toggle.setAttribute('aria-expanded', String(isOpen()));
    (isOpen() ? close : toggle).focus({ preventScroll: true });
  }).observe(document.body, { attributes: true, attributeFilter: ['sidebar-display'] });
  window.addEventListener('pageshow', event => {
    if (event.persisted) dismiss();
  });
})();

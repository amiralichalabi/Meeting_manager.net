/* Mobile (Android-like) shell: bottom nav, "more" sheet, FAB, table→card labels. Active only ≤768px (CSS). */
(function () {
  const MQ = window.matchMedia('(max-width:768px)');
  const MAIN = ['dashboard', 'actions', 'meetings', 'calendar'];
  const $$ = s => [...document.querySelectorAll(s)];
  let built = false;

  function navBtn(src) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.sec = src.dataset.sec;
    b.innerHTML = src.querySelector('.nav-icon').innerHTML + '<span>' + src.querySelector('span:not(.nav-icon)').textContent + '</span>';
    b.onclick = () => { closeMore(); section(src.dataset.sec); };
    return b;
  }
  function build() {
    if (built) return;
    const src = $$('.nav button[data-sec]');
    if (!src.length) return;
    built = true;
    const nav = document.createElement('nav');
    nav.className = 'mnav'; nav.setAttribute('aria-label', 'منوی اصلی');
    MAIN.forEach(s => { const o = src.find(x => x.dataset.sec === s); if (o) nav.appendChild(navBtn(o)); });
    const more = document.createElement('button');
    more.type = 'button'; more.id = 'mMore';
    more.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg><span>بیشتر</span>';
    more.onclick = openMore;
    nav.appendChild(more);
    const scrim = document.createElement('div'); scrim.className = 'mscrim'; scrim.onclick = closeMore;
    const sheet = document.createElement('div'); sheet.className = 'msheet'; sheet.id = 'mSheet';
    const fab = document.createElement('button'); fab.className = 'mfab hide'; fab.id = 'mFab'; fab.type = 'button'; fab.textContent = '+'; fab.setAttribute('aria-label', '+');
    document.body.append(nav, scrim, sheet, fab);
    new MutationObserver(syncFab).observe($('quick'), { childList: true });
    new MutationObserver(labelTables).observe(document.querySelector('main'), { childList: true, subtree: true });
    window.addEventListener('mm:section', sync);
  }
  function openMore() {
    const sheet = document.getElementById('mSheet');
    const rest = $$('.nav button[data-sec]').filter(x => !MAIN.includes(x.dataset.sec) && !x.classList.contains('hide') && x.offsetParent !== null || (!MAIN.includes(x.dataset.sec) && x.style.display !== 'none' && !x.hidden));
    const g = document.createElement('div'); g.className = 'mgrid';
    rest.forEach(o => { const b = navBtn(o); if (o.dataset.sec === currentSection) b.classList.add('active'); g.appendChild(b); });
    const u = document.createElement('div'); u.className = 'muser'; u.textContent = ($('userName') || {}).textContent || '';
    const t = document.createElement('div'); t.className = 'mtools';
    $$('.user-actions button').forEach(o => {
      const b = document.createElement('button'); b.type = 'button';
      b.innerHTML = o.querySelector('svg') ? o.querySelector('svg').outerHTML : '';
      const l = document.createElement('span'); l.textContent = o.id === 'langBtn' ? o.textContent : (o.getAttribute('aria-label') || o.title || '');
      if (o.id === 'langBtn') { b.innerHTML = ''; l.style.fontWeight = 800; }
      b.appendChild(l);
      b.onclick = () => { closeMore(); o.click(); };
      t.appendChild(b);
    });
    sheet.replaceChildren(u, g, t);
    if (window.I18N && I18N.apply) try { I18N.apply(sheet); } catch (e) {}
    sheet.classList.add('open'); document.querySelector('.mscrim').classList.add('open');
  }
  function closeMore() { const s = document.getElementById('mSheet'); if (s) s.classList.remove('open'); const c = document.querySelector('.mscrim'); if (c) c.classList.remove('open'); }
  function sync() {
    $$('.mnav button[data-sec]').forEach(b => b.classList.toggle('active', b.dataset.sec === currentSection));
    const m = document.getElementById('mMore'); if (m) m.classList.toggle('active', !MAIN.includes(currentSection));
    syncFab(); labelTables();
  }
  function syncFab() {
    const f = document.getElementById('mFab'); if (!f) return;
    const first = $('quick').querySelector('button');
    f.classList.toggle('hide', !first);
    f.onclick = first ? () => first.click() : null;
  }
  function labelTables() {
    $$('main table.table').forEach(t => {
      if (t.dataset.lbl === '1') return;
      const heads = [...t.querySelectorAll('thead th')].map(h => h.textContent.trim());
      if (!heads.length) return;
      t.querySelectorAll('tbody tr').forEach(r => [...r.children].forEach((c, i) => { if (!c.dataset.label) c.dataset.label = heads[i] || ''; }));
      t.dataset.lbl = '1';
    });
  }
  function init() { if (MQ.matches) build(); }
  MQ.addEventListener && MQ.addEventListener('change', init);
  // the shell becomes visible only after login → build lazily on first section() call
  const orig = window.section;
  window.section = async function (n) { const r = await orig.apply(this, arguments); build(); if (built) sync(); return r; };
  document.addEventListener('DOMContentLoaded', init);
})();

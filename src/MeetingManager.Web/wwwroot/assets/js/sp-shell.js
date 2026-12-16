/* SamanSalamatPajouh Shell Enhancements: Live Jalali Clock, Animated Day/Night Toggle, Mini-Sidebar */
(function () {
  function syncThemeSwitch() {
    const sw = document.getElementById('spThemeSwitch');
    if (!sw) return;
    const isDark = document.body.classList.contains('dark');
    sw.classList.toggle('theme-switch--night', isDark);
    sw.setAttribute('aria-checked', String(isDark));
    sw.title = isDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تیره';
  }

  function updateClock() {
    const dateEl = document.getElementById('spClockDate');
    const timeEl = document.getElementById('spClockTime');
    if (!dateEl || !timeEl) return;
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const isEn = document.documentElement.dir === 'ltr';
    const rawTime = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    if (!isEn && typeof Jalali !== 'undefined') {
      const t = Jalali.today();
      dateEl.textContent = Jalali.longDate(t);
      timeEl.textContent = Jalali.toFa(rawTime);
    } else {
      dateEl.textContent = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      timeEl.textContent = rawTime;
    }
  }

  function toggleMiniSidebar() {
    const shell = document.getElementById('app');
    if (!shell) return;
    const mini = shell.classList.toggle('mini');
    try { localStorage.setItem('mm_side_mini', mini ? '1' : '0'); } catch (e) {}
  }

  function initHeader() {
    const top = document.querySelector('.main > .top');
    if (!top || top.dataset.spEnhanced) return;
    top.dataset.spEnhanced = '1';

    const titleWrap = top.firstElementChild;
    const quick = document.getElementById('quick');

    // Start group: Mini-sidebar toggle + Title/Subtitle
    const start = document.createElement('div');
    start.className = 'sp-top-start';
    const sideBtn = document.createElement('button');
    sideBtn.type = 'button';
    sideBtn.className = 'sp-icon-btn sp-side-toggle';
    sideBtn.title = 'جمع‌کردن / بازکردن منو';
    sideBtn.setAttribute('aria-label', 'تغییر اندازه منو');
    sideBtn.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>';
    sideBtn.onclick = toggleMiniSidebar;
    start.appendChild(sideBtn);
    if (titleWrap) start.appendChild(titleWrap);

    // End group: Quick actions + Live Clock + Day/Night Switch + Skin button
    const end = document.createElement('div');
    end.className = 'sp-top-end';
    if (quick) end.appendChild(quick);

    const utils = document.createElement('div');
    utils.className = 'sp-top-utils';
    utils.innerHTML = `
      <div class="sp-live-clock" aria-live="polite" title="تاریخ و ساعت زنده">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        <span id="spClockDate"></span>
        <span class="sp-live-clock__sep" aria-hidden="true">|</span>
        <span id="spClockTime" class="sp-live-clock__time"></span>
      </div>
      <button type="button" id="spThemeSwitch" class="theme-switch" role="switch" aria-checked="false" aria-label="تغییر حالت روز و شب" onclick="toggleTheme()">
        <svg class="theme-switch__art" width="72" height="36" viewBox="0 0 72 36" aria-hidden="true" focusable="false">
          <defs>
            <clipPath id="sp-ts-clip"><rect x="1" y="1" width="70" height="34" rx="17"/></clipPath>
            <linearGradient id="sp-ts-day" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#bce8f8"/><stop offset=".55" stop-color="#79cff1"/><stop offset="1" stop-color="#3ca9e7"/>
            </linearGradient>
            <linearGradient id="sp-ts-night" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#020625"/><stop offset=".58" stop-color="#343b5d"/><stop offset="1" stop-color="#85889b"/>
            </linearGradient>
          </defs>
          <g clip-path="url(#sp-ts-clip)">
            <rect class="sky sky--day" width="72" height="36" fill="url(#sp-ts-day)"/>
            <rect class="sky sky--night" width="72" height="36" fill="url(#sp-ts-night)"/>
            <g class="stars" fill="#fff">
              <circle cx="9" cy="9" r="1.2"/><circle cx="22" cy="22" r=".9"/><circle cx="31" cy="7" r="1"/><circle cx="39" cy="25" r=".8"/>
              <path d="M17 12l1.1 2.4 2.4 1.1-2.4 1.1L17 19l-1.1-2.4-2.4-1.1 2.4-1.1L17 12z"/>
            </g>
            <g class="clouds" fill="#eaf8fd" opacity=".6"><ellipse cx="46" cy="31" rx="23" ry="9"/><circle cx="39" cy="26" r="8"/><circle cx="55" cy="24" r="10"/></g>
            <g class="clouds" fill="#fff"><ellipse cx="54" cy="35" rx="27" ry="9"/><circle cx="45" cy="30" r="9"/><circle cx="63" cy="27" r="13"/></g>
            <g class="orb">
              <circle class="orb__halo" cx="17" cy="17" r="15" fill="#fff" opacity=".18"/>
              <circle class="orb__body" cx="17" cy="17" r="12.5" fill="#ffdc49"/>
              <g class="craters" fill="#c5c9d4" opacity=".35"><circle cx="13" cy="13" r="2.8"/><circle cx="21" cy="10" r="3.2"/><circle cx="18" cy="21" r="3.6"/></g>
            </g>
          </g>
          <rect class="theme-switch__border" x="1" y="1" width="70" height="34" rx="17" fill="none" stroke-width="2"/>
        </svg>
      </button>
      <button type="button" class="sp-icon-btn" title="پوسته و رنگ برنامه" aria-label="پوسته برنامه" onclick="openLook()">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.8-.4-1.2-.3-.4-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>
      </button>`;
    end.appendChild(utils);

    top.innerHTML = '';
    top.append(start, end);

    // Restore mini-sidebar preference
    try {
      if (localStorage.getItem('mm_side_mini') === '1') {
        document.getElementById('app')?.classList.add('mini');
      }
    } catch (e) {}

    // Wrap global toggleTheme so the animated switch always stays synced
    if (typeof window.toggleTheme === 'function' && !window.toggleTheme._spWrapped) {
      const orig = window.toggleTheme;
      window.toggleTheme = function () {
        orig.apply(this, arguments);
        syncThemeSwitch();
      };
      window.toggleTheme._spWrapped = true;
    }

    syncThemeSwitch();
    updateClock();
    setInterval(updateClock, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHeader);
  else initHeader();
})();
/* Bulk Task Status (loop-safe) + Inject Azure Excel INSIDE native "خروجی" dropdown menu */
const BulkUI = (() => {
  const selected = new Set();
  let obs = null;
  let isSyncing = false;
  let lastCount = -1;

  function withGuard(fn) {
    if (isSyncing) return;
    isSyncing = true;
    try {
      if (obs) obs.disconnect();
      fn();
    } finally {
      if (obs) {
        const main = document.querySelector('main');
        if (main) obs.observe(main, { childList: true, subtree: true });
      }
      isSyncing = false;
    }
  }

  function getActionRowIds() {
    const ids = [];
    document.querySelectorAll('#actions tbody tr').forEach(tr => {
      const btn = tr.querySelector('button[onclick*="openAction("]');
      const m = btn && btn.getAttribute('onclick').match(/openAction\((\d+)/);
      if (m) ids.push({ id: Number(m[1]), tr });
    });
    return ids;
  }

  function injectCheckboxes() {
    const sec = document.getElementById('actions');
    if (!sec || sec.classList.contains('hide')) return;
    const table = sec.querySelector('table.table');
    if (!table) return;

    const headRow = table.querySelector('thead tr');
    if (headRow) {
      const allBulk = headRow.querySelectorAll('.bulk-th');
      for (let i = 1; i < allBulk.length; i++) allBulk[i].remove();
      if (!headRow.querySelector('.bulk-th') && !headRow.querySelector('input[type="checkbox"]')) {
        const th = document.createElement('th');
        th.className = 'bulk-th';
        th.style.width = '44px';
        th.style.textAlign = 'center';
        th.innerHTML = '<input type="checkbox" id="bulkSelectAll" title="انتخاب همه" aria-label="انتخاب همه">';
        headRow.insertBefore(th, headRow.firstChild);
      }
      const allCb = headRow.querySelector('#bulkSelectAll, input[type="checkbox"]');
      if (allCb && !allCb.dataset.bulkBound) {
        allCb.dataset.bulkBound = '1';
        allCb.addEventListener('change', e => {
          const checked = e.target.checked;
          withGuard(() => {
            getActionRowIds().forEach(({ id, tr }) => {
              if (checked) selected.add(id); else selected.delete(id);
              const cb = tr.querySelector('.bulk-row-cb, input[type="checkbox"]');
              if (cb) cb.checked = checked;
              tr.classList.toggle('bulk-selected', checked);
            });
            syncBar(true);
          });
        });
      }
    }

    getActionRowIds().forEach(({ id, tr }) => {
      const existingBulk = tr.querySelectorAll('.bulk-td');
      for (let i = 1; i < existingBulk.length; i++) existingBulk[i].remove();

      let cb = tr.querySelector('.bulk-row-cb');
      if (!cb) {
        const existingCb = tr.querySelector('input[type="checkbox"]');
        if (existingCb) { cb = existingCb; cb.classList.add('bulk-row-cb'); }
        else {
          const td = document.createElement('td');
          td.className = 'bulk-td';
          td.style.textAlign = 'center';
          td.innerHTML = `<input type="checkbox" class="bulk-row-cb" data-id="${id}" aria-label="انتخاب اقدام ${id}">`;
          tr.insertBefore(td, tr.firstChild);
          cb = td.querySelector('input');
        }
      }
      cb.checked = selected.has(id);
      tr.classList.toggle('bulk-selected', selected.has(id));
      if (!cb.dataset.bulkBound) {
        cb.dataset.bulkBound = '1';
        cb.addEventListener('change', e => {
          withGuard(() => {
            if (e.target.checked) selected.add(id); else selected.delete(id);
            tr.classList.toggle('bulk-selected', e.target.checked);
            syncBar(true);
          });
        });
      }
    });

    syncBar(false);
  }

  function syncBar(force) {
    const sec = document.getElementById('actions');
    if (!sec) return;
    const rows = getActionRowIds();
    const all = document.getElementById('bulkSelectAll') || sec.querySelector('thead input[type="checkbox"]');
    if (all) {
      const checkedCount = rows.filter(r => selected.has(r.id)).length;
      all.checked = rows.length > 0 && checkedCount === rows.length;
      all.indeterminate = checkedCount > 0 && checkedCount < rows.length;
    }

    let bar = document.getElementById('bulkActionBar');
    if (selected.size === 0) {
      if (bar) bar.remove();
      lastCount = 0;
      return;
    }
    if (!force && bar && lastCount === selected.size) return;
    lastCount = selected.size;

    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'bulkActionBar';
      bar.className = 'bulk-bar';
      sec.appendChild(bar);
    }
    bar.innerHTML = `
      <div class="bulk-bar__info">
        <span class="bulk-bar__count">${selected.size}</span>
        <span>اقدام انتخاب شده</span>
      </div>
      <div class="bulk-bar__actions">
        <select id="bulkStatusSel" aria-label="انتخاب وضعیت">
          <option value="انجام شده">انجام شده (۱۰۰٪)</option>
          <option value="در حال انجام">در حال انجام</option>
          <option value="جدید">جدید</option>
        </select>
        <button type="button" class="btn success small" onclick="BulkUI.applyStatus('انجام شده', 100)">اتمام همه</button>
        <button type="button" class="btn small" onclick="BulkUI.applySelected()">اعمال وضعیت</button>
        <button type="button" class="btn secondary small" onclick="BulkUI.clear()">لغو انتخاب</button>
      </div>`;
  }

  async function applySelected() {
    const sel = document.getElementById('bulkStatusSel');
    const status = sel ? sel.value : 'انجام شده';
    await applyStatus(status, status === 'انجام شده' ? 100 : null);
  }

  async function applyStatus(status, progress) {
    if (!selected.size) return;
    try {
      const res = await api('/api/actions/bulk-status', {
        method: 'POST',
        body: JSON.stringify({ ids: [...selected], status, progress })
      });
      toast(`وضعیت ${res.updated} اقدام به «${res.status || status}» تغییر کرد.`);
      selected.clear();
      lastCount = -1;
      withGuard(() => syncBar(true));
      if (typeof renderActions === 'function') await renderActions();
    } catch (e) {
      toast(e.message || 'خطا در تغییر وضعیت گروهی');
    }
  }

  function clear() {
    withGuard(() => {
      selected.clear();
      lastCount = -1;
      document.querySelectorAll('.bulk-row-cb').forEach(cb => { cb.checked = false; });
      document.querySelectorAll('tr.bulk-selected').forEach(tr => tr.classList.remove('bulk-selected'));
      syncBar(true);
    });
  }

  async function downloadFile(url, filename, label) {
    try {
      const r = await fetch(url, { headers: { 'X-Session-Token': token } });
      if (!r.ok) throw new Error(`دریافت فایل ${label} ناموفق بود.`);
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
      toast(`فایل ${label} دانلود شد.`);
    } catch (e) {
      toast(e.message || 'خطا در دانلود فایل');
    }
  }

  /* Ensure NO extra buttons remain in #meetings or #actions headers */
  function removeExtraButtons() {
    document.querySelectorAll('.btn-meetings-xlsx, .btn-azure-filtered, #actions .menu-azure-item, .btn-proj-azure-inline').forEach(el => el.remove());
    document.querySelectorAll('.export-btn-group').forEach(wrap => {
      while (wrap.firstChild) wrap.parentElement.insertBefore(wrap.firstChild, wrap);
      wrap.remove();
    });
  }

  /* Inject "اکسل Azure" INSIDE the native "خروجی" dropdown menu (.menu-pop) */
  function injectAzureIntoExportMenus() {
    document.querySelectorAll('#meetings .menu-pop, #actions .menu-pop').forEach(pop => {
      if (pop.querySelector('.menu-azure-item')) return;
      const inMeetings = !!pop.closest('#meetings');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-azure-item';
      btn.textContent = inMeetings ? 'اکسل Azure (تسک‌های این بازه)' : 'اکسل Azure';
      btn.style.width = '100%';
      btn.style.textAlign = 'right';
      btn.onclick = () => {
        const sec = pop.closest('section');
        const q = (sec?.querySelector('.search')?.value || '').trim();
        const qs = new URLSearchParams();
        if (q) qs.set('q', q);
        const url = `/api/export/tasks.xlsx${qs.toString() ? '?' + qs.toString() : ''}`;
        downloadFile(url, `Azure_Tasks_${(q || 'all').replace(/[\\\/:*?"<>|\s]+/g, '_')}.xlsx`, 'اکسل Azure');
      };
      pop.appendChild(btn);
    });
  }

  /* Inject "اکسل Azure" ONLY inside #meetings native "خروجی" dropdown menu */
  function injectAzureIntoMeetingsMenu() {
    document.querySelectorAll('#meetings .menu-pop').forEach(pop => {
      if (pop.querySelector('.menu-azure-meetings-item')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-azure-meetings-item menu-azure-item';
      btn.textContent = 'اکسل Azure (تسک‌ها)';
      btn.style.width = '100%';
      btn.style.textAlign = 'right';
      btn.onclick = () => {
        const sec = pop.closest('section');
        const q = (sec?.querySelector('.search')?.value || '').trim();
        const qs = new URLSearchParams();
        if (q) qs.set('q', q);
        const url = `/api/export/tasks.xlsx${qs.toString() ? '?' + qs.toString() : ''}`;
        downloadFile(url, `Azure_Tasks_${(q || 'all').replace(/[\\\/:*?"<>|\s]+/g, '_')}.xlsx`, 'اکسل Azure');
      };
      pop.appendChild(btn);
    });
  }

  /* Project detail page: keep single Azure Excel button next to "+ اقدام جدید" */
  function injectProjectExport() {
    const sec = document.getElementById('projects');
    if (!sec || sec.classList.contains('hide')) return;
    if (sec.querySelector('.btn-proj-azure-inline')) return;
    const addBtn = sec.querySelector('button[onclick*="openAction("]');
    if (!addBtn) return;
    const oc = addBtn.getAttribute('onclick') || '';
    const m = oc.match(/project_id[\"']?\s*[:=]\s*(\d+)|openAction\([^)]*?(\d+)/);
    const title = (sec.querySelector('h2, h3')?.textContent || '').replace(/فعال|آرشیو/g, '').trim() || 'project';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn secondary btn-proj-azure-inline';
    b.style.marginInlineStart = '8px';
    b.textContent = 'خروجی اکسل Azure پروژه';
    b.onclick = () => {
      const qs = new URLSearchParams();
      if (m && (m[1] || m[2])) qs.set('project_id', m[1] || m[2]);
      else qs.set('q', title);
      downloadFile(`/api/export/tasks.xlsx?${qs}`, `Azure_Tasks_${title.replace(/[\\\/:*?"<>|\s]+/g, '_')}.xlsx`, `اکسل Azure (${title})`);
    };
    addBtn.parentElement.appendChild(b);
  }

  function start() {
    const main = document.querySelector('main');
    if (!main) return;
    obs = new MutationObserver(() => {
      withGuard(() => {
        removeExtraButtons();
        injectCheckboxes();
        
        injectAzureIntoMeetingsMenu();
        
      });
    });
    withGuard(() => {
      removeExtraButtons();
      injectCheckboxes();
      
      injectAzureIntoMeetingsMenu();
        
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  return { applyStatus, applySelected, clear, injectCheckboxes };
})();
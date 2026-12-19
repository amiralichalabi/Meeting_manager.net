/* Interactive Knowledge Graph (Canvas, Force-Directed, Zero external deps) */
const KG = (() => {
  const TYPE_META = {
    meeting: { label: 'جلسه', color: '#2563eb', r: 16 },
    project: { label: 'پروژه', color: '#7c3aed', r: 18 },
    person:  { label: 'فرد', color: '#16a34a', r: 14 },
    action:  { label: 'اقدام', color: '#ea580c', r: 8.5 },
    sprint:  { label: 'اسپرینت', color: '#0891b2', r: 15 },
    topic:   { label: 'موضوع مشترک', color: '#db2777', r: 14 },
  };

  let raw = null, simNodes = [], simEdges = [], nodeById = new Map();
  let visibleTypes = { meeting: true, project: true, person: true, action: true, sprint: true, topic: true };
  let selectedId = null, hoverId = null, searchQuery = '';
  let cam = { x: 0, y: 0, k: 1 };
  let dragNode = null, panStart = null, raf = null, ticks = 0;
  let canvas = null, ctx = null;

  function isDark() { return document.body.classList.contains('dark'); }

  async function render() {
    $('graph').innerHTML = `<div class="kg-shell">
      <div class="kg-top">
        <div class="kg-top-left">
          <input class="search kg-search" id="kgSearch" placeholder="جست‌وجو در گراف (مثلاً: IRC، Amir، local map، Sprint 14)…" oninput="KG.setSearch(this.value)">
          <div class="kg-filters" id="kgFilters"></div>
        </div>
        <div class="kg-top-actions">
          <button type="button" class="btn secondary" onclick="KG.fit()">نمای کامل</button>
          <button type="button" class="btn secondary" onclick="KG.zoom(1.22)">+</button>
          <button type="button" class="btn secondary" onclick="KG.zoom(0.82)">−</button>
          <button type="button" class="btn secondary" onclick="KG.exportCypher()">خروجی Cypher</button>
          <button type="button" class="btn" onclick="KG.reload()">به‌روزرسانی</button>
        </div>
      </div>
      <div class="kg-stats" id="kgStats"></div>
      <div class="kg-body">
        <div class="kg-stage" id="kgStage">
          <canvas id="kgCanvas"></canvas>
          <div class="kg-hint">اسکرول: زوم · درگ صفحه: جابه‌جایی · کلیک روی گره: جزئیات و روابط</div>
        </div>
        <aside class="kg-side" id="kgSide">
          <div class="kg-side-empty">
            <h3>راهنمای گراف دانش</h3>
            <p class="muted">روی هر گره (جلسه، پروژه، فرد، اقدام یا موضوع مشترک) کلیک کنید تا شبکه روابط مستقیم آن نمایش داده شود.</p>
            <div id="kgHubs"></div>
          </div>
        </aside>
      </div>
    </div>`;

    buildFilters();
    await reload();
  }

  function buildFilters() {
    const host = $('kgFilters');
    if (!host) return;
    host.innerHTML = Object.entries(TYPE_META).map(([k, m]) =>
      `<button type="button" class="kg-pill ${visibleTypes[k] ? 'on' : ''}" data-t="${k}" onclick="KG.toggleType('${k}')">
        <span class="kg-dot" style="background:${m.color}"></span>${m.label}
      </button>`
    ).join('');
  }

  async function reload() {
    try {
      raw = await api('/api/graph');
    } catch (e) {
      toast(e.message || 'خطا در دریافت گراف دانش');
      return;
    }
    renderStats();
    initGraph();
    renderInspector();
  }

  function renderStats() {
    const s = raw?.stats || {};
    const el = $('kgStats');
    if (!el) return;
    el.innerHTML = `
      <span><b>${fa(s.nodeCount || 0)}</b> گره</span>
      <span><b>${fa(s.edgeCount || 0)}</b> رابطه</span>
      <span><b>${fa(s.crossProjectEdges || 0)}</b> وابستگی بین‌پروژه‌ای</span>
      <span><b>${fa(s.carriedOverCount || 0)}</b> منتقل‌شده از اسپرینت قبل</span>
      <span><b>${fa(s.unassignedCount || 0)}</b> اقدام بدون مسئول</span>`;
  }

  function initGraph() {
    cancelAnimationFrame(raf);
    canvas = $('kgCanvas');
    if (!canvas || !raw) return;
    ctx = canvas.getContext('2d');
    resizeCanvas();
    window.removeEventListener('resize', resizeCanvas);
    window.addEventListener('resize', resizeCanvas);

    const w = canvas.clientWidth || 900, h = canvas.clientHeight || 620;
    const hubs = raw.nodes.filter(n => visibleTypes[n.type] && n.type !== 'action');
    const acts = raw.nodes.filter(n => visibleTypes[n.type] && n.type === 'action');
    const hubRadius = Math.max(260, Math.min(w, h) * 0.58);

    // Place major entities on a spacious golden-angle spiral so clusters separate early
    const placed = [];
    hubs.forEach((n, idx) => {
      const angle = idx * 2.3999632;
      const ring = hubRadius * (0.28 + 0.72 * Math.sqrt((idx + 1) / Math.max(1, hubs.length)));
      const deg = (n.meta && n.meta.degree) || 0;
      const baseR = (TYPE_META[n.type]?.r || 12) + Math.min(deg * 0.55, 9);
      placed.push({ ...n, x: Math.cos(angle) * ring, y: Math.sin(angle) * ring, vx: 0, vy: 0, r: baseR });
    });

    const tempMap = new Map(placed.map(n => [n.id, n]));
    const adjHub = new Map();
    for (const e of raw.edges) {
      if (tempMap.has(e.source) && !tempMap.has(e.target)) adjHub.set(e.target, tempMap.get(e.source));
      else if (tempMap.has(e.target) && !tempMap.has(e.source)) adjHub.set(e.source, tempMap.get(e.target));
    }

    // Place action nodes in a halo around their main connected hub
    acts.forEach((n, idx) => {
      const parent = adjHub.get(n.id);
      const a = idx * 2.3999632;
      const dist = 75 + (idx % 5) * 22;
      const x = parent ? parent.x + Math.cos(a) * dist : Math.cos(a) * (hubRadius * 1.15);
      const y = parent ? parent.y + Math.sin(a) * dist : Math.sin(a) * (hubRadius * 1.15);
      placed.push({ ...n, x, y, vx: 0, vy: 0, r: TYPE_META.action.r });
    });

    simNodes = placed;
    nodeById = new Map(simNodes.map(n => [n.id, n]));
    simEdges = raw.edges.filter(e => nodeById.has(e.source) && nodeById.has(e.target))
      .map(e => ({ ...e, s: nodeById.get(e.source), t: nodeById.get(e.target) }));

    if (selectedId && !nodeById.has(selectedId)) selectedId = null;

    bindPointer();
    ticks = 220;
    cam = { x: 0, y: 0, k: 1 };
    for (let i = 0; i < 180; i++) step();
    fit();
    loop();
  }

  function resizeCanvas() {
    if (!canvas) return;
    const stage = $('kgStage');
    if (!stage) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = stage.clientWidth || 800, h = stage.clientHeight || 560;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function step() {
    const N = simNodes.length;
    if (N === 0) return;
    const repulse = N > 120 ? 5800 : 7600;
    const springLen = N > 120 ? 132 : 155;

    // Pairwise repulsion + explicit collision avoidance so nodes never overlap
    for (let i = 0; i < N; i++) {
      const a = simNodes[i];
      for (let j = i + 1; j < N; j++) {
        const b = simNodes[j];
        let dx = a.x - b.x, dy = a.y - b.y;
        let d2 = dx * dx + dy * dy + 0.1;
        const d = Math.sqrt(d2);
        const pad = (a.type !== 'action' && b.type !== 'action') ? 46 : (a.type !== 'action' || b.type !== 'action' ? 24 : 14);
        const minDist = a.r + b.r + pad;
        if (d < minDist) {
          const push = (minDist - d) * 0.32;
          const px = (dx / d) * push, py = (dy / d) * push;
          if (a !== dragNode) { a.x += px; a.y += py; }
          if (b !== dragNode) { b.x -= px; b.y -= py; }
        }
        if (d2 > 640000) continue;
        const weight = (a.type !== 'action' && b.type !== 'action') ? 1.55 : 1;
        const f = (repulse * weight) / d2;
        const fx = (dx / d) * f, fy = (dy / d) * f;
        a.vx += fx; a.vy += fy;
        b.vx -= fx; b.vy -= fy;
      }
    }

    // Springs along edges
    for (const e of simEdges) {
      const dx = e.t.x - e.s.x, dy = e.t.y - e.s.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const targetLen = (e.relation === 'AFFECTS' || e.relation === 'ABOUT_TOPIC') ? springLen * 1.25 : springLen;
      const f = (d - targetLen) * 0.022;
      const fx = (dx / d) * f, fy = (dy / d) * f;
      e.s.vx += fx; e.s.vy += fy;
      e.t.vx -= fx; e.t.vy -= fy;
    }

    // Gentle center gravity + damping
    for (const n of simNodes) {
      if (n === dragNode) { n.vx = 0; n.vy = 0; continue; }
      n.vx = (n.vx - n.x * 0.0018) * 0.80;
      n.vy = (n.vy - n.y * 0.0018) * 0.80;
      n.x += Math.max(-22, Math.min(22, n.vx));
      n.y += Math.max(-22, Math.min(22, n.vy));
    }
  }

  function loop() {
    if (ticks > 0 || dragNode) {
      step();
      if (ticks > 0) ticks--;
      draw();
      raf = requestAnimationFrame(loop);
    } else {
      draw();
      raf = null;
    }
  }

  function wake(t = 80) {
    ticks = Math.max(ticks, t);
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function screenToWorld(sx, sy) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    return [(sx - w / 2) / cam.k + cam.x, (sy - h / 2) / cam.k + cam.y];
  }

  function hitTest(sx, sy) {
    const [wx, wy] = screenToWorld(sx, sy);
    for (let i = simNodes.length - 1; i >= 0; i--) {
      const n = simNodes[i];
      const dx = wx - n.x, dy = wy - n.y;
      if (dx * dx + dy * dy <= (n.r + 6 / cam.k) ** 2) return n;
    }
    return null;
  }

  function bindPointer() {
    canvas.onmousedown = e => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      const hit = hitTest(sx, sy);
      if (hit) {
        dragNode = hit;
        selectedId = hit.id;
        renderInspector();
        wake(40);
      } else {
        panStart = { sx, sy, cx: cam.x, cy: cam.y, moved: false };
      }
    };
    canvas.onmousemove = e => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      if (dragNode) {
        const [wx, wy] = screenToWorld(sx, sy);
        dragNode.x = wx; dragNode.y = wy;
        draw();
      } else if (panStart) {
        const dx = sx - panStart.sx, dy = sy - panStart.sy;
        if (Math.abs(dx) + Math.abs(dy) > 3) panStart.moved = true;
        cam.x = panStart.cx - dx / cam.k;
        cam.y = panStart.cy - dy / cam.k;
        draw();
      } else {
        const hit = hitTest(sx, sy);
        const nextHover = hit ? hit.id : null;
        canvas.style.cursor = hit ? 'pointer' : 'grab';
        if (nextHover !== hoverId) { hoverId = nextHover; draw(); }
      }
    };
    window.onmouseup = () => {
      if (panStart && !panStart.moved) {
        selectedId = null;
        renderInspector();
        draw();
      }
      dragNode = null;
      panStart = null;
    };
    canvas.onwheel = e => {
      e.preventDefault();
      zoom(e.deltaY < 0 ? 1.14 : 0.88);
    };
    let pinchDist = null;
    canvas.ontouchstart = e => {
      if (e.touches.length === 1) {
        const rect = canvas.getBoundingClientRect();
        const sx = e.touches[0].clientX - rect.left, sy = e.touches[0].clientY - rect.top;
        const hit = hitTest(sx, sy);
        if (hit) { dragNode = hit; selectedId = hit.id; renderInspector(); wake(40); }
        else { panStart = { sx, sy, cx: cam.x, cy: cam.y, moved: false }; }
      } else if (e.touches.length === 2) {
        dragNode = null; panStart = null;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchDist = Math.hypot(dx, dy);
      }
    };
    canvas.ontouchmove = e => {
      e.preventDefault();
      if (e.touches.length === 1) {
        const rect = canvas.getBoundingClientRect();
        const sx = e.touches[0].clientX - rect.left, sy = e.touches[0].clientY - rect.top;
        if (dragNode) { const [wx, wy] = screenToWorld(sx, sy); dragNode.x = wx; dragNode.y = wy; draw(); }
        else if (panStart) {
          const dx = sx - panStart.sx, dy = sy - panStart.sy;
          if (Math.abs(dx) + Math.abs(dy) > 3) panStart.moved = true;
          cam.x = panStart.cx - dx / cam.k; cam.y = panStart.cy - dy / cam.k; draw();
        }
      } else if (e.touches.length === 2 && pinchDist) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const nd = Math.hypot(dx, dy);
        zoom(nd / pinchDist);
        pinchDist = nd;
      }
    };
    canvas.ontouchend = () => { dragNode = null; panStart = null; pinchDist = null; };
  }

  function draw() {
    if (!ctx || !canvas) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dark = isDark();
    ctx.clearRect(0, 0, w, h);

    const focusId = selectedId || hoverId;
    const neighbors = new Set();
    if (focusId) {
      neighbors.add(focusId);
      for (const e of simEdges) {
        if (e.source === focusId) neighbors.add(e.target);
        if (e.target === focusId) neighbors.add(e.source);
      }
    }
    const q = searchQuery.trim().toLowerCase();
    const matched = q ? new Set(simNodes.filter(n => n.label.toLowerCase().includes(q)).map(n => n.id)) : null;

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(cam.k, cam.k);
    ctx.translate(-cam.x, -cam.y);

    // Draw softer edges
    for (const e of simEdges) {
      const hi = focusId && (e.source === focusId || e.target === focusId);
      const dim = (focusId && !hi) || (matched && !matched.has(e.source) && !matched.has(e.target));
      ctx.beginPath();
      ctx.moveTo(e.s.x, e.s.y);
      ctx.lineTo(e.t.x, e.t.y);
      if (e.relation === 'AFFECTS' || e.relation === 'CARRIED_OVER_FROM') ctx.setLineDash([6, 4]);
      else ctx.setLineDash([]);
      ctx.lineWidth = hi ? 2.2 / cam.k : 1.0 / cam.k;
      ctx.strokeStyle = hi
        ? (e.relation === 'AFFECTS' ? '#db2777' : '#2f4bbd')
        : (dim ? (dark ? 'rgba(148,163,184,0.08)' : 'rgba(100,116,139,0.09)')
               : (dark ? 'rgba(148,163,184,0.24)' : 'rgba(100,116,139,0.24)'));
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Draw nodes first
    for (const n of simNodes) {
      const m = TYPE_META[n.type] || { color: '#64748b' };
      const isFocus = n.id === focusId;
      const isMatch = matched && matched.has(n.id);
      const dim = (focusId && !neighbors.has(n.id)) || (matched && !isMatch);

      ctx.globalAlpha = dim ? 0.16 : 1;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = m.color;
      ctx.fill();
      ctx.lineWidth = (isFocus || isMatch ? 3.2 : 1.8) / cam.k;
      ctx.strokeStyle = isFocus || isMatch ? (dark ? '#fff' : '#0f172a') : (dark ? '#10141f' : '#ffffff');
      ctx.stroke();
    }

    // Draw crisp non-overlapping label pills on top
    const placedBoxes = [];
    const labelNodes = simNodes.slice().sort((a, b) => {
      const pa = (a.id === focusId ? 1000 : 0) + (a.type !== 'action' ? 100 : 0) + ((a.meta?.degree) || 0);
      const pb = (b.id === focusId ? 1000 : 0) + (b.type !== 'action' ? 100 : 0) + ((b.meta?.degree) || 0);
      return pb - pa;
    });

    for (const n of labelNodes) {
      const isFocus = n.id === focusId;
      const isMatch = matched && matched.has(n.id);
      const dim = (focusId && !neighbors.has(n.id)) || (matched && !isMatch);
      const showLabel = n.type !== 'action' || isFocus || isMatch || cam.k > 1.35;
      if (!showLabel || dim) continue;

      const shortLbl = n.label.length > 24 ? n.label.slice(0, 23) + '…' : n.label;
      const fontSize = Math.max(10.5, Math.min(14, 12.5 / Math.sqrt(cam.k)));
      ctx.font = `${isFocus ? '700 ' : '600 '}${fontSize}px 'Vazirmatn',Tahoma,sans-serif`;
      const tw = ctx.measureText(shortLbl).width;
      const px = 6 / cam.k, py = 2.5 / cam.k;
      const bw = tw + px * 2, bh = fontSize + py * 2;
      const bx = n.x - bw / 2, by = n.y + n.r + 4 / cam.k;

      // Skip colliding secondary labels unless focused/matched
      if (!isFocus && !isMatch) {
        const hit = placedBoxes.some(b => bx < b.x + b.w && bx + bw > b.x && by < b.y + b.h && by + bh > b.y);
        if (hit) continue;
      }
      placedBoxes.push({ x: bx, y: by, w: bw, h: bh });

      ctx.globalAlpha = 0.92;
      ctx.fillStyle = dark ? 'rgba(21,26,40,0.88)' : 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 5 / cam.k);
      else ctx.rect(bx, by, bw, bh);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = dark ? '#eef2ff' : '#172033';
      ctx.fillText(shortLbl, n.x, by + py);
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }
  function fit() {
    if (!simNodes.length || !canvas) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of simNodes) {
      if (n.x < minX) minX = n.x; if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y; if (n.y > maxY) maxY = n.y;
    }
    const w = canvas.clientWidth || 800, h = canvas.clientHeight || 560;
    const dx = Math.max(120, maxX - minX + 120), dy = Math.max(120, maxY - minY + 120);
    cam.x = (minX + maxX) / 2;
    cam.y = (minY + maxY) / 2;
    cam.k = Math.max(0.25, Math.min(1.6, Math.min(w / dx, h / dy) * 0.9));
    draw();
  }

  function zoom(factor) {
    cam.k = Math.max(0.2, Math.min(3.5, cam.k * factor));
    draw();
  }

  function toggleType(t) {
    visibleTypes[t] = !visibleTypes[t];
    buildFilters();
    initGraph();
  }

  function setSearch(val) {
    searchQuery = val || '';
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const hit = simNodes.find(n => n.label.toLowerCase().includes(q));
      if (hit) { cam.x = hit.x; cam.y = hit.y; cam.k = Math.max(cam.k, 1.15); }
    }
    draw();
  }

  function focusNode(id) {
    const n = nodeById.get(id);
    if (!n) return;
    selectedId = id;
    cam.x = n.x; cam.y = n.y; cam.k = Math.max(cam.k, 1.25);
    renderInspector();
    draw();
  }

  function renderInspector() {
    const side = $('kgSide');
    if (!side || !raw) return;
    if (!selectedId || !nodeById.has(selectedId)) {
      const hubs = (raw.stats?.topHubs || []).map(h => {
        const m = TYPE_META[h.type] || { label: h.type, color: '#64748b' };
        return `<button type="button" class="kg-hub-btn" onclick="KG.focusNode('${esc(h.id)}')">
          <span class="kg-dot" style="background:${m.color}"></span>
          <span class="kg-hub-name">${esc(h.label)}</span>
          <span class="muted">${fa(h.degree)} رابطه</span>
        </button>`;
      }).join('');
      side.innerHTML = `<div class="kg-side-empty">
        <h3>مرکزهای کلیدی گراف</h3>
        <p class="muted">گره‌هایی که بیشترین ارتباط را در جلسات و اقدامات دارند (برای تمرکز کلیک کنید):</p>
        <div class="kg-hub-list">${hubs || '<span class="muted">داده‌ای ثبت نشده است.</span>'}</div>
      </div>`;
      return;
    }

    const n = nodeById.get(selectedId);
    const m = TYPE_META[n.type] || { label: n.type, color: '#64748b' };
    const rels = simEdges.filter(e => e.source === n.id || e.target === n.id).map(e => {
      const other = e.source === n.id ? e.t : e.s;
      return { rel: e.label, other };
    });

    const metaRows = [];
    if (n.meta?.status) metaRows.push(`<div><b>وضعیت:</b> ${esc(n.meta.status)}</div>`);
    if (n.meta?.sprint) metaRows.push(`<div><b>اسپرینت:</b> ${esc(n.meta.sprint)}</div>`);
    if (n.meta?.carriedOverFrom) metaRows.push(`<div><b>منتقل از:</b> ${esc(n.meta.carriedOverFrom)}</div>`);
    if (n.meta?.date) metaRows.push(`<div><b>تاریخ:</b> ${esc(n.meta.date)} ${esc(n.meta.time || '')}</div>`);
    if (n.meta?.project) metaRows.push(`<div><b>پروژه:</b> ${esc(n.meta.project)}</div>`);
    if (n.meta?.assignee) metaRows.push(`<div><b>مسئول:</b> ${esc(n.meta.assignee)}</div>`);
    if (n.meta?.adoNotes) metaRows.push(`<div><b>یادداشت:</b> ${esc(n.meta.adoNotes)}</div>`);
    if (n.meta?.summary) metaRows.push(`<div><b>خلاصه:</b> ${esc(n.meta.summary)}</div>`);

    const relHtml = rels.map(r => {
      const om = TYPE_META[r.other.type] || { color: '#64748b' };
      return `<button type="button" class="kg-rel-item" onclick="KG.focusNode('${esc(r.other.id)}')">
        <span class="kg-dot" style="background:${om.color}"></span>
        <span class="kg-rel-name">${esc(r.other.label)}</span>
        <span class="kg-rel-tag">${esc(r.rel)}</span>
      </button>`;
    }).join('');

    side.innerHTML = `<div class="kg-insp">
      <div class="kg-insp-badge" style="background:${m.color}">${m.label}</div>
      <h3 class="kg-insp-title">${esc(n.label)}</h3>
      <div class="kg-insp-meta">${metaRows.join('') || '<span class="muted">بدون جزئیات تکمیلی</span>'}</div>
      <button type="button" class="btn" style="width:100%;margin:10px 0 14px" onclick="KG.askAssistant('${esc(n.id)}')">تحلیل این گره با دستیار هوشمند</button>
      <div class="kg-insp-sub">روابط مستقیم (${fa(rels.length)})</div>
      <div class="kg-rel-list">${relHtml || '<span class="muted">رابطه‌ای در نمای فعلی ندارد.</span>'}</div>
    </div>`;
  }

  async function askAssistant(id) {
    const n = nodeById.get(id);
    if (!n) return;
    const m = TYPE_META[n.type]?.label || '';
    const prompt = `بر اساس داده‌های سامانه، تمام اقدامات، پروژه‌ها، همکاران و جلسات مرتبط با ${m} «${n.label}» را به‌صورت دقیق و در یک جدول خلاصه کن.`;
    await section('assistant');
    quickAsk(prompt);
  }

  async function exportCypher() {
    try {
      const res = await fetch('/api/graph/cypher', { headers: { 'X-Session-Token': token } });
      if (!res.ok) throw new Error('خطا در دریافت خروجی Cypher');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'meeting_knowledge_graph.cypher';
      a.click();
      URL.revokeObjectURL(a.href);
      toast('فایل Cypher ذخیره شد.');
    } catch (e) { toast(e.message || 'خطا'); }
  }

  return { render, reload, fit, zoom, toggleType, setSearch, focusNode, askAssistant, exportCypher };
})();
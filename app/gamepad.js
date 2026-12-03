/* ======================= CONTROLLER LAB (Kontrolcü sekmesi) =======================
   DSX-style live controller test: auto-detects any gamepad (DualSense, DualShock 4, Xbox, generic PC),
   lights up every button on a vector controller, tracks both sticks with a deadzone view, shows L2/R2
   pressure 0–100 %, runs rumble tests and calibrates the stick deadzone. One requestAnimationFrame loop
   runs while the tab is open; DOM writes happen only when a value actually changes.
   While this tab is open the global controller navigation (Pad in app.js) is paused; hold Ⓑ / ○ for
   one second to leave. */
(() => {
  const PS_NAMES = ['Çarpı (✕)', 'Daire (○)', 'Kare (□)', 'Üçgen (△)', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'Yukarı', 'Aşağı', 'Sol', 'Sağ', 'PS', 'Dokunmatik yüzey'];
  const XB_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'Yukarı', 'Aşağı', 'Sol', 'Sağ', 'Xbox', 'Paylaş'];
  const GEN_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Select', 'Start', 'LS', 'RS', 'Yukarı', 'Aşağı', 'Sol', 'Sağ', 'Home', 'Ek tuş'];

  function kind(pad) {
    const id = (pad && pad.id || '').toLowerCase();
    if (/0df2|dualsense edge/.test(id)) return { fam: 'ps', name: 'DualSense Edge' };
    if (/0ce6|dualsense/.test(id)) return { fam: 'ps', name: 'DualSense (PS5)' };
    if (/05c4|09cc|dualshock|ba0/.test(id) && /054c|sony|dualshock|wireless controller/.test(id)) return { fam: 'ps', name: 'DualShock 4 (PS4)' };
    if (/054c|sony|playstation|wireless controller/.test(id)) return { fam: 'ps', name: 'PlayStation kontrolcüsü' };
    if (/xbox|xinput|045e/.test(id)) return { fam: 'xb', name: 'Xbox kontrolcüsü' };
    const clean = (pad && pad.id || 'Kontrolcü').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
    return { fam: 'gen', name: clean || 'PC kontrolcüsü' };
  }
  const namesFor = fam => fam === 'ps' ? PS_NAMES : fam === 'xb' ? XB_NAMES : GEN_NAMES;
  const listPads = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
  const dzOut = (x, y, dz) => {
    const m = Math.hypot(x, y);
    if (m <= dz || m === 0) return [0, 0];
    const k = (Math.min(1, m) - dz) / (1 - dz) / m;
    return [x * k, y * k];
  };
  const fmt = n => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(3);

  /* ---------- the controller drawing (original vector art, 600×380) ---------- */
  function faceGlyph(i, fam, x, y) {
    if (fam !== 'ps') return `<text x="${x}" y="${y + 6}" class="pl-glyph">${['A', 'B', 'X', 'Y'][i]}</text>`;
    if (i === 0) return `<path class="pl-gl ps-x" d="M${x - 7} ${y - 7}L${x + 7} ${y + 7}M${x + 7} ${y - 7}L${x - 7} ${y + 7}"/>`;
    if (i === 1) return `<circle class="pl-gl ps-o" cx="${x}" cy="${y}" r="7.5"/>`;
    if (i === 2) return `<rect class="pl-gl ps-s" x="${x - 7}" y="${y - 7}" width="14" height="14" rx="1.5"/>`;
    return `<path class="pl-gl ps-t" d="M${x} ${y - 8.5}L${x + 8.5} ${y + 6}H${x - 8.5}Z"/>`;
  }
  function controllerSVG(fam) {
    const ps = fam === 'ps', lb = ps ? ['L1', 'R1', 'L2', 'R2'] : ['LB', 'RB', 'LT', 'RT'];
    const face = [[450, 207], [492, 165], [408, 165], [450, 123]];
    const dpad = [[150, 128, 0, -1], [150, 202, 0, 1], [113, 165, -1, 0], [187, 165, 1, 0]];
    const dpadPath = (cx, cy, dx, dy) => dy ? `M${cx - 12} ${cy - 15 * dy}h24v${18 * dy}l-12 ${12 * dy}l-12 ${-12 * dy}z` : `M${cx - 15 * dx} ${cy - 12}v24h${18 * dx}l${12 * dx} -12l${-12 * dx} -12z`;
    return `<svg class="pl-svg" viewBox="-10 -6 620 392" aria-hidden="true">
      <defs>
        <linearGradient id="plBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2f2b"/><stop offset=".55" stop-color="#171a18"/><stop offset="1" stop-color="#0c0e0d"/></linearGradient>
        <linearGradient id="plRim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(255,255,255,.22)"/><stop offset="1" stop-color="rgba(255,255,255,.02)"/></linearGradient>
        <radialGradient id="plCap" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#3a403c"/><stop offset="1" stop-color="#121413"/></radialGradient>
        <filter id="plGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <!-- triggers + bumpers -->
      <g class="pl-btn pl-trig" data-b="6"><path d="M92 46 C96 14 120 4 150 4 C176 4 190 16 192 46 Z"/><path class="pl-fillclip" d="M92 46 C96 14 120 4 150 4 C176 4 190 16 192 46 Z"/><text x="142" y="34" class="pl-lbl">${lb[2]}</text></g>
      <g class="pl-btn pl-trig" data-b="7"><path d="M408 46 C410 16 424 4 450 4 C480 4 504 14 508 46 Z"/><path class="pl-fillclip" d="M408 46 C410 16 424 4 450 4 C480 4 504 14 508 46 Z"/><text x="458" y="34" class="pl-lbl">${lb[3]}</text></g>
      <g class="pl-btn" data-b="4"><rect x="86" y="48" width="112" height="18" rx="9"/><text x="142" y="61.5" class="pl-lbl sm">${lb[0]}</text></g>
      <g class="pl-btn" data-b="5"><rect x="402" y="48" width="112" height="18" rx="9"/><text x="458" y="61.5" class="pl-lbl sm">${lb[1]}</text></g>
      <!-- body -->
      <path class="pl-body" d="M150 66 H450 C520 66 560 104 575 172 L598 290 C606 340 570 374 530 367 C500 362 482 338 462 306 L432 268 H168 L138 306 C118 338 100 362 70 367 C30 374 -6 340 2 290 L25 172 C40 104 80 66 150 66 Z"/>
      <path d="M150 66 H450 C520 66 560 104 575 172 L580 196 C560 120 520 84 450 84 H150 C80 84 40 120 20 196 L25 172 C40 104 80 66 150 66 Z" fill="url(#plRim)"/>
      <!-- touchpad / centre -->
      ${ps ? `<g class="pl-btn" data-b="17"><rect x="222" y="78" width="156" height="92" rx="14"/><text x="300" y="130" class="pl-lbl dim">TOUCHPAD</text></g>`
        : `<g class="pl-btn" data-b="17"><rect x="284" y="112" width="32" height="14" rx="7"/></g>`}
      <g class="pl-btn" data-b="8"><rect x="${ps ? 196 : 238}" y="${ps ? 86 : 150}" width="14" height="26" rx="7"/></g>
      <g class="pl-btn" data-b="9"><rect x="${ps ? 390 : 348}" y="${ps ? 86 : 150}" width="14" height="26" rx="7"/></g>
      <text x="${ps ? 203 : 245}" y="${ps ? 128 : 192}" class="pl-lbl xs">${ps ? 'CREATE' : fam === 'xb' ? 'VIEW' : 'SELECT'}</text>
      <text x="${ps ? 397 : 355}" y="${ps ? 128 : 192}" class="pl-lbl xs">${ps ? 'OPTIONS' : fam === 'xb' ? 'MENU' : 'START'}</text>
      <g class="pl-btn" data-b="16"><circle cx="300" cy="${ps ? 212 : 82}" r="${ps ? 13 : 17}"/><text x="300" y="${ps ? 216.5 : 87}" class="pl-lbl xs">${ps ? 'PS' : fam === 'xb' ? 'X' : '⌂'}</text></g>
      <!-- d-pad -->
      <circle cx="150" cy="165" r="50" class="pl-well"/>
      ${dpad.map(([cx, cy, dx, dy], i) => `<g class="pl-btn" data-b="${12 + i}"><path d="${dpadPath(cx, cy, dx, dy)}"/></g>`).join('')}
      <!-- face buttons -->
      <circle cx="450" cy="165" r="62" class="pl-well"/>
      ${face.map(([x, y], i) => `<g class="pl-btn pl-face f${i} ${fam}" data-b="${i}"><circle cx="${x}" cy="${y}" r="19"/>${faceGlyph(i, fam, x, y)}</g>`).join('')}
      <!-- sticks -->
      ${[['l', 222, 252, 10], ['r', 378, 252, 11]].map(([s, x, y, b]) => `
        <circle cx="${x}" cy="${y}" r="40" class="pl-well"/>
        <circle cx="${x}" cy="${y}" r="34" class="pl-dzring" data-dzr="${s}"/>
        <g class="pl-stick" data-stick="${s}"><g class="pl-btn" data-b="${b}"><circle cx="${x}" cy="${y}" r="27" fill="url(#plCap)" class="pl-cap"/><circle cx="${x}" cy="${y}" r="19" class="pl-capin"/><text x="${x}" y="${y + 4.5}" class="pl-lbl xs">${ps ? (s === 'l' ? 'L3' : 'R3') : (s === 'l' ? 'LS' : 'RS')}</text></g></g>`).join('')}
    </svg>`;
  }

  const stickBox = s => `<div class="pl-stickbox panel">
      <div class="pl-sb-head"><b>${s === 'l' ? 'Sol analog' : 'Sağ analog'}</b><span class="pl-chip" data-sl3="${s}">${s === 'l' ? 'L3' : 'R3'}</span></div>
      <svg viewBox="-70 -70 140 140" class="pl-radar">
        <circle r="62" class="pl-r-out"/><circle r="31" class="pl-r-mid"/>
        <path d="M-62 0H62M0 -62V62" class="pl-r-axis"/>
        <circle r="0" class="pl-r-dz" data-dz="${s}"/>
        <path d="" class="pl-r-trail" data-trail="${s}"/>
        <circle r="3.5" class="pl-r-raw" data-raw="${s}"/>
        <circle r="8" class="pl-r-dot" data-dot="${s}"/>
      </svg>
      <div class="pl-xy"><span>X <b data-x="${s}">+0.000</b></span><span>Y <b data-y="${s}">+0.000</b></span></div>
      <div class="pl-xy dim"><span>Ham açı <b data-ang="${s}">—</b></span><span>Güç <b data-mag="${s}">0%</b></span></div>
    </div>`;
  const trigBox = (t, label) => `<div class="pl-trigbox panel" data-tb="${t}">
      <div class="pl-sb-head"><b>${label}</b><span class="pl-pct" data-tp="${t}">0%</span></div>
      <div class="pl-bar"><i data-tf="${t}"></i><em style="left:25%"></em><em style="left:50%"></em><em style="left:75%"></em></div>
      <div class="pl-bar-scale"><span>0</span><span>50</span><span>100</span></div>
    </div>`;

  /* ---------- DualSense battery (WebHID) ----------
     The Gamepad API has no battery field, so the DualSense's own HID input report is read (read-only):
     USB report 0x01 / Bluetooth report 0x31 carry a status byte — low nibble = level 0–10, high nibble =
     0 discharging, 1 charging, 2 full, ≥0xA error. Over Bluetooth the pad first sends a short report 0x01
     without battery; reading feature report 0x05 switches it to the full 0x31 report. */
  const Bat = (() => {
    const VID = 0x054c, PIDS = [0x0ce6, 0x0df2];
    let dev = null, info = null, onChange = null, opening = null, featTried = false, lowWarned = false;
    const isDS = d => d && d.vendorId === VID && PIDS.includes(d.productId);
    function parse(e) {
      const { reportId: id, data } = e;
      let off = -1, conn = '';
      if (id === 0x01 && data.byteLength >= 53) { off = 52; conn = 'USB'; }
      else if (id === 0x31 && data.byteLength >= 54) { off = 53; conn = 'Bluetooth'; }
      else if (id === 0x01) {   // Bluetooth "simple" report: ask for the full one once
        if (!featTried) { featTried = true; dev.receiveFeatureReport(0x05).catch(() => {}); }
        if (!info) set({ conn: 'Bluetooth', pct: null, state: 'wait' });
        return;
      }
      if (off < 0) return;
      const s = data.getUint8(off), lvl = s & 0x0f, chg = s >> 4;
      const state = chg === 0 ? 'discharging' : chg === 1 ? 'charging' : chg === 2 ? 'full' : 'error';
      const pct = state === 'full' ? 100 : state === 'error' ? null : Math.min(100, lvl * 10 + 5);
      set({ conn, pct, state });
    }
    function set(n) {
      if (info && info.conn === n.conn && info.pct === n.pct && info.state === n.state) return;
      info = n; if (onChange) onChange(info);
      if (n.state === 'discharging' && n.pct != null && n.pct <= 15 && !lowWarned) { lowWarned = true; toast(`🔋 DualSense pili azaldı: %${n.pct} — kolu şarja tak`, 'warn', 6000); }
      if (n.state !== 'discharging') lowWarned = false;
    }
    async function open(d) {
      try { if (!d.opened) await d.open(); } catch (e) { console.warn('DualSense HID', e); return false; }
      dev = d; featTried = false; info = null; d.addEventListener('inputreport', parse);
      return true;
    }
    return {
      supported: () => !!navigator.hid,
      get info() { return info; },
      get linked() { return !!dev; },
      watch(fn) { onChange = fn; },
      /* ask = true only from a click (the HID device picker needs a user gesture) */
      start(ask) {
        if (dev || !navigator.hid) return Promise.resolve(!!dev);
        if (opening) return opening;
        opening = (async () => {
          let d = (await navigator.hid.getDevices()).find(isDS);
          if (!d && ask) { try { d = (await navigator.hid.requestDevice({ filters: PIDS.map(productId => ({ vendorId: VID, productId })) })).find(isDS); } catch {} }
          return d ? open(d) : false;
        })().finally(() => { opening = null; });
        return opening;
      },
      stop() {
        if (!dev) return;
        dev.removeEventListener('inputreport', parse);
        dev.close().catch(() => {}); dev = null; info = null;
      }
    };
  })();
  navigator.hid && navigator.hid.addEventListener('disconnect', e => { if (e.device && e.device.vendorId === 0x054c) { Bat.stop(); if (st) st.sig = ''; } });

  function batHTML(i) {
    if (!Bat.linked) return Bat.supported() ? `<button class="pl-tag pl-batbtn" id="plBatBtn">🔋 Pil bilgisini göster</button>` : '';
    if (!i || i.state === 'wait') return `<span class="pl-tag">${i && i.conn ? esc(i.conn) + ' · ' : ''}Pil okunuyor…</span>`;
    if (i.state === 'error') return `<span class="pl-tag off">${esc(i.conn)} · Pil hatası (sıcaklık / şarj)</span>`;
    const p = i.pct, lvl = p <= 15 ? 'low' : p <= 35 ? 'mid' : 'hi';
    const tail = i.state === 'charging' ? 'Şarj oluyor ⚡' : i.state === 'full' ? 'Dolu' : '';
    const num = /^(tr|az)$/.test(S.lang) ? '%' + p : p + '%';
    return `<span class="pl-tag pl-bat ${lvl} ${i.state}"><i class="pl-batic"><i style="width:${p}%"></i></i><b>${num}</b>${tail ? `<span>${tail}</span>` : ''}</span><span class="pl-tag">${esc(i.conn)}</span>`;
  }
  function renderBat() {
    const el = st && $('#plBat'); if (!el) return;
    el.innerHTML = batHTML(Bat.info); hydrate(el);
    const b = $('#plBatBtn'); if (b) b.onclick = async () => { b.disabled = true; const ok = await Bat.start(true); if (!ok) toast('DualSense pil bilgisine erişilemedi. Kolu çıkarıp tekrar tak ve yeniden dene.', 'warn'); renderBat(); };
  }
  Bat.watch(() => renderBat());

  let st = null;   // live state of the open tab

  VIEWS.pad = v => {
    const dz = S.padDeadzone != null ? S.padDeadzone : 0.1;
    v.innerHTML = head(T('nav.pad'), 'Kolunu bağla ve test et: tuşlar, analog çubuklar, tetikler ve titreşim — her şey anlık.')
      + `<div class="pl-top">
          <div class="pl-badge" id="plBadge"></div>
          <div class="pl-pads" id="plPads"></div>
        </div>
        <div class="pl-stage">
          <div class="pl-side">${trigBox(6, 'Sol tetik')}${stickBox('l')}</div>
          <div class="pl-center panel"><div class="pl-ctrl" id="plCtrl"></div>
            <div class="pl-wait" id="plWait"><div class="pl-wait-ic">${icon('pad', 46)}</div><b>Kontrolcü bekleniyor</b><span>Kolunu USB veya Bluetooth ile bağla ve herhangi bir tuşa bas.</span></div>
            <div class="pl-last" id="plLast"></div>
          </div>
          <div class="pl-side">${trigBox(7, 'Sağ tetik')}${stickBox('r')}</div>
        </div>
        <div class="pl-tools">
          <div class="panel pl-tool">
            <h3>📳 Titreşim testi</h3>
            <p class="muted small" id="plRumbleNote">Kolun iki titreşim motorunu ayrı ayrı dene.</p>
            <div class="pl-rbtns">
              <button class="btn ghost" data-rum="weak">Hafif motor</button>
              <button class="btn ghost" data-rum="strong">Güçlü motor</button>
              <button class="btn ghost" data-rum="both">İkisi birden</button>
              <button class="btn ghost" data-rum="pulse">Nabız</button>
              <button class="btn ghost" data-rum="stop">Durdur</button>
            </div>
            <div class="field row pl-range"><label>Şiddet</label><input type="range" id="plRumPow" min="10" max="100" step="5" value="80"><output id="plRumPowV">80%</output></div>
          </div>
          <div class="panel pl-tool">
            <h3>🎯 Ölü bölge kalibrasyonu</h3>
            <p class="muted small">Çubuk bırakıldığında kendi kendine hareket ediyorsa ölü bölgeyi biraz büyüt. Kizuna menülerinde de bu değer kullanılır.</p>
            <div class="field row pl-range"><label>Ölü bölge</label><input type="range" id="plDz" min="0" max="40" step="1" value="${Math.round(dz * 100)}"><output id="plDzV">${Math.round(dz * 100)}%</output></div>
            <div class="pl-rbtns"><button class="btn primary" id="plCal">Otomatik kalibre et</button><button class="btn ghost" id="plDzReset">Varsayılan (10%)</button></div>
            <p class="muted small" id="plCalNote"></p>
          </div>
          <div class="panel pl-tool">
            <h3>🧾 Ham veriler</h3>
            <p class="muted small" id="plInfo">—</p>
            <div class="pl-raw" id="plRawB"></div>
            <div class="pl-raw ax" id="plRawA"></div>
          </div>
        </div>
        <p class="pl-hint"><span class="pl-hold" id="plHold"><i></i></span><span>Bu sayfada kolun tuşları yalnızca test içindir.</span> <span>Çıkmak için bu tuşu 1 saniye basılı tut:</span> <b id="plHoldKey">Ⓑ</b></p>`;

    if (st) stop();
    st = { v, idx: -1, sig: '', prevB: [], dz, trail: { l: [], r: [] }, holdAt: 0, cal: null, log: [], cache: new Map() };
    st.btnEls = null;
    bindTools();
    st.raf = requestAnimationFrame(loop);
  };

  function stop() { Bat.stop(); if (st) { cancelAnimationFrame(st.raf); try { const p = activePad(); if (p && p.vibrationActuator) p.vibrationActuator.reset && p.vibrationActuator.reset(); } catch {} } st = null; }
  function activePad() {
    const pads = listPads(); if (!pads.length) return null;
    return pads.find(p => p.index === st.idx) || pads[0];
  }
  /* write only on change */
  function put(el, prop, val) {
    if (!el) return; const k = el; let c = st.cache.get(k); if (!c) st.cache.set(k, c = {});
    if (c[prop] === val) return; c[prop] = val;
    if (prop === 'text') el.textContent = val; else if (prop.startsWith('--')) el.style.setProperty(prop, val); else el.setAttribute(prop, val);
  }
  const q = s => st.v.querySelector(s);

  function rebuild(pad) {
    const k = pad ? kind(pad) : null;
    st.kind = k; st.names = k ? namesFor(k.fam) : GEN_NAMES; st.cache.clear(); st.prevB = []; st.trail = { l: [], r: [] };
    $('#plCtrl').innerHTML = controllerSVG(k ? k.fam : 'ps');
    st.btnEls = {}; $$('#plCtrl [data-b]').forEach(el => (st.btnEls[el.dataset.b] ||= []).push(el));
    st.v.classList.toggle('pl-on', !!pad);
    $('#plHoldKey').textContent = k && k.fam === 'ps' ? '○' : 'Ⓑ';
    ['l', 'r'].forEach(s => { const c = q(`[data-sl3="${s}"]`); if (c) c.textContent = k && k.fam !== 'ps' ? (s === 'l' ? 'LS' : 'RS') : (s === 'l' ? 'L3' : 'R3'); });
    const b = $('#plBadge');
    if (!pad) {
      b.className = 'pl-badge wait';
      b.innerHTML = `<i class="pl-dot"></i><div><b>Kontrolcü bekleniyor</b><small>Herhangi bir tuşa basın</small></div>`;
      $('#plInfo').textContent = '—'; $('#plRawB').innerHTML = ''; $('#plRawA').innerHTML = '';
    } else {
      const vib = !!(pad.vibrationActuator);
      b.className = 'pl-badge ok ' + k.fam;
      b.innerHTML = `<i class="pl-dot"></i><div><b>${esc(k.name)}</b><small>Bağlı · Kontrolcü #${pad.index + 1} · ${pad.mapping === 'standard' ? 'Standart eşleşme' : 'Özel eşleşme'}</small></div>
        <span class="pl-tag">${pad.buttons.length} tuş</span><span class="pl-tag">${pad.axes.length} eksen</span><span class="pl-tag ${vib ? '' : 'off'}">${vib ? 'Titreşim ✓' : 'Titreşim yok'}</span>${/^DualSense/.test(k.name) ? '<span class="pl-batwrap" id="plBat"></span>' : ''}`;
      if (/^DualSense/.test(k.name)) { renderBat(); Bat.start(false).then(renderBat); } else Bat.stop();
      $('#plInfo').innerHTML = `<code>${esc(pad.id)}</code>`;
      $('#plRawB').innerHTML = pad.buttons.map((_, i) => `<span data-rb="${i}" title="${esc(st.names[i] || 'Tuş ' + i)}">${i}</span>`).join('');
      $('#plRawA').innerHTML = pad.axes.map((_, i) => `<div><small>Eksen ${i}</small><span class="pl-axbar"><i data-ra="${i}"></i></span><b data-rav="${i}">0.00</b></div>`).join('');
      $('#plRumbleNote').textContent = vib ? 'Kolun iki titreşim motorunu ayrı ayrı dene.' : 'Bu kol titreşimi Kizuna üzerinden desteklemiyor (bazı Bluetooth bağlantıları ve genel PC kolları).';
      $$('[data-rum]', st.v).forEach(x => x.disabled = !vib);
    }
    const pads = listPads();
    $('#plPads').innerHTML = pads.length > 1 ? pads.map(p => `<button class="pl-padsel ${p.index === (pad && pad.index) ? 'on' : ''}" data-pidx="${p.index}">#${p.index + 1} ${esc(kind(p).name)}</button>`).join('') : '';
    $$('[data-pidx]', st.v).forEach(x => x.onclick = () => { st.idx = +x.dataset.pidx; st.sig = ''; });
    applyDz();
    hydrate(st.v);
  }

  function applyDz() {
    const dz = st.dz;
    ['l', 'r'].forEach(s => { const c = q(`[data-dz="${s}"]`); if (c) c.setAttribute('r', (62 * dz).toFixed(1)); const r = q(`[data-dzr="${s}"]`); if (r) r.setAttribute('r', (13 + 27 * dz).toFixed(1)); });
    put($('#plDzV'), 'text', Math.round(dz * 100) + '%');
  }

  function stickUpdate(s, x, y, pressed) {
    const [ox, oy] = dzOut(x, y, st.dz);
    put(q(`[data-raw="${s}"]`), 'cx', (x * 62).toFixed(1)); put(q(`[data-raw="${s}"]`), 'cy', (y * 62).toFixed(1));
    const dot = q(`[data-dot="${s}"]`);
    put(dot, 'cx', (ox * 62).toFixed(1)); put(dot, 'cy', (oy * 62).toFixed(1));
    put(dot, 'class', 'pl-r-dot' + (ox || oy ? ' live' : '') + (pressed ? ' press' : ''));
    put(q(`[data-x="${s}"]`), 'text', fmt(ox)); put(q(`[data-y="${s}"]`), 'text', fmt(-oy));
    const m = Math.min(1, Math.hypot(ox, oy));
    put(q(`[data-mag="${s}"]`), 'text', Math.round(m * 100) + '%');
    put(q(`[data-ang="${s}"]`), 'text', Math.hypot(x, y) > 0.05 ? Math.round((Math.atan2(-y, x) * 180 / Math.PI + 360) % 360) + '°' : '—');
    put(q(`[data-sl3="${s}"]`), 'class', 'pl-chip' + (pressed ? ' on' : ''));
    const t = st.trail[s]; t.push([ox * 62, oy * 62]); if (t.length > 26) t.shift();
    put(q(`[data-trail="${s}"]`), 'd', m > 0 || t.some(p => p[0] || p[1]) ? 'M' + t.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') : '');
    put(q(`[data-stick="${s}"]`), 'transform', `translate(${(ox * 15).toFixed(1)} ${(oy * 15).toFixed(1)})`);
  }

  function loop(now) {
    if (!st) return;
    if (!st.v.isConnected || current !== 'pad') return stop();
    st.raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    const pad = activePad();
    const sig = pad ? `${pad.index}|${pad.id}|${pad.buttons.length}|${pad.axes.length}` : 'none';
    if (sig !== st.sig) { st.sig = sig; if (pad) st.idx = pad.index; rebuild(pad); if (pad) AudioEngine.notify && AudioEngine.notify(); }
    if (!pad) return;

    const B = pad.buttons, A = pad.axes;
    for (let i = 0; i < B.length; i++) {
      const on = B[i].pressed || B[i].value > 0.12;
      if (on !== !!st.prevB[i]) {
        (st.btnEls[i] || []).forEach(el => el.classList.toggle('on', on));
        const rb = q(`[data-rb="${i}"]`); if (rb) rb.classList.toggle('on', on);
        if (on) pushLog(i);
      }
      st.prevB[i] = on;
    }
    /* triggers: analogue pressure 0–100 % */
    [6, 7].forEach(t => {
      const val = B[t] ? B[t].value : 0, pct = Math.round(val * 100);
      put(q(`[data-tf="${t}"]`), '--p', pct + '%'); put(q(`[data-tp="${t}"]`), 'text', pct + '%');
      (st.btnEls[t] || []).forEach(el => put(el, '--p', val.toFixed(3)));
      put(q(`[data-tb="${t}"]`), 'class', 'pl-trigbox panel' + (pct > 0 ? ' live' : '') + (pct >= 99 ? ' full' : ''));
    });
    stickUpdate('l', A[0] || 0, A[1] || 0, B[10] && B[10].pressed);
    stickUpdate('r', A[2] || 0, A[3] || 0, B[11] && B[11].pressed);
    for (let i = 0; i < A.length; i++) {
      put(q(`[data-ra="${i}"]`), '--p', ((A[i] + 1) * 50).toFixed(1) + '%');
      put(q(`[data-rav="${i}"]`), 'text', A[i].toFixed(2));
    }
    calibrate(now, A);

    /* hold Ⓑ / ○ for 1 s to leave the tab */
    const hold = $('#plHold');
    if (B[1] && B[1].pressed) {
      if (!st.holdAt) st.holdAt = now;
      const p = Math.min(1, (now - st.holdAt) / 1000);
      put(hold, '--p', (p * 100).toFixed(0) + '%'); put(hold, 'class', 'pl-hold on');
      if (p >= 1) { st.holdAt = 0; return go('library'); }
    } else if (st.holdAt) { st.holdAt = 0; put(hold, '--p', '0%'); put(hold, 'class', 'pl-hold'); }
  }

  function pushLog(i) {
    const n = st.names[i] || 'Tuş ' + i;
    st.log.unshift(n); st.log = st.log.slice(0, 6);
    const el = $('#plLast'); if (!el) return;
    el.innerHTML = st.log.map((x, k) => `<span class="${k ? '' : 'new'}">${esc(x)}</span>`).join('');
  }

  /* auto calibration: measure how far the released sticks drift for 2.5 s, add a safety margin */
  function calibrate(now, A) {
    const c = st.cal; if (!c) return;
    c.max = Math.max(c.max, Math.hypot(A[0] || 0, A[1] || 0), Math.hypot(A[2] || 0, A[3] || 0));
    const left = Math.max(0, c.end - now);
    put($('#plCalNote'), 'text', `Çubuklara dokunma… ${(left / 1000).toFixed(1)} sn`);
    if (left > 0) return;
    st.cal = null; $('#plCal').disabled = false;
    if (c.max > 0.45) { $('#plCalNote').textContent = 'Çubuklar hareket ettirildi, kalibrasyon iptal. Çubuklara dokunmadan tekrar dene.'; return; }
    setDz(Math.min(0.4, Math.max(0.03, Math.ceil((c.max * 1.3 + 0.02) * 100) / 100)));
    $('#plCalNote').textContent = `✓ Kalibre edildi — kayma: ${(c.max * 100).toFixed(1)}%, ölü bölge: ${Math.round(st.dz * 100)}%`;
    AudioEngine.notify && AudioEngine.notify();
  }
  function setDz(d) { st.dz = d; S.padDeadzone = d; save(); const r = $('#plDz'); if (r) r.value = Math.round(d * 100); applyDz(); }

  function rumble(kindName) {
    const p = activePad(), act = p && p.vibrationActuator; if (!act) return;
    const pow = (+$('#plRumPow').value || 80) / 100;
    const fx = (d, s, w, delay = 0) => act.playEffect('dual-rumble', { startDelay: delay, duration: d, strongMagnitude: s, weakMagnitude: w }).catch(() => {});
    if (kindName === 'stop') return act.reset ? act.reset().catch(() => {}) : fx(1, 0, 0);
    if (kindName === 'weak') return fx(700, 0, pow);
    if (kindName === 'strong') return fx(700, pow, 0);
    if (kindName === 'both') return fx(900, pow, pow);
    if (kindName === 'pulse') { let k = 0; const tick = () => { if (!st || k++ >= 5) return; fx(140, pow, pow * 0.6); setTimeout(tick, 280); }; tick(); }
  }

  function bindTools() {
    $$('[data-rum]', st.v).forEach(b => b.onclick = () => rumble(b.dataset.rum));
    const pw = $('#plRumPow'); pw.oninput = () => { $('#plRumPowV').textContent = pw.value + '%'; };
    const dz = $('#plDz'); dz.oninput = () => setDz(+dz.value / 100);
    $('#plDzReset').onclick = () => { setDz(0.1); $('#plCalNote').textContent = ''; };
    $('#plCal').onclick = () => {
      if (!activePad()) { toast('Önce bir kontrolcü bağla', 'warn'); return; }
      st.cal = { end: performance.now() + 2500, max: 0 }; $('#plCal').disabled = true;
    };
  }

  /* a controller plugged in while the tab is open redraws immediately */
  window.addEventListener('gamepaddisconnected', () => { if (st) st.sig = ''; });
  window.addEventListener('gamepadconnected', () => { if (st) st.sig = ''; });
})();

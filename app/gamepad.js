/* ======================= CONTROLLER LAB (Controller tab) =======================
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
  const PS2_NAMES = ['Çarpı (✕)', 'Daire (○)', 'Kare (□)', 'Üçgen (△)', 'L1', 'R1', 'L2', 'R2', 'Select', 'Start', 'L3', 'R3', 'Yukarı', 'Aşağı', 'Sol', 'Sağ', 'Analog / PS', '—'];
  const isPsFam = f => f === 'ps' || f === 'ps2';

  function kind(pad) {
    const id = (pad && pad.id || '').toLowerCase();
    if (PadMap.isDS3(pad)) return { fam: 'ps2', name: 'DualShock 3 (PS3)' };
    if (PadMap.isPS2(pad)) return { fam: 'ps2', name: 'PlayStation 2 kontrolcüsü (USB adaptör)' };
    if (/0df2|dualsense edge/.test(id)) return { fam: 'ps', name: 'DualSense Edge' };
    if (/0ce6|dualsense/.test(id)) return { fam: 'ps', name: 'DualSense (PS5)' };
    if (/05c4|09cc|dualshock|ba0/.test(id) && /054c|sony|dualshock|wireless controller/.test(id)) return { fam: 'ps', name: 'DualShock 4 (PS4)' };
    if (/054c|sony|playstation|wireless controller/.test(id)) return { fam: 'ps', name: 'PlayStation kontrolcüsü' };
    if (/xbox|xinput|045e/.test(id)) return { fam: 'xb', name: 'Xbox kontrolcüsü' };
    const clean = (pad && pad.id || 'Kontrolcü').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
    return { fam: 'gen', name: clean || 'PC kontrolcüsü' };
  }
  const namesFor = fam => fam === 'ps' ? PS_NAMES : fam === 'ps2' ? PS2_NAMES : fam === 'xb' ? XB_NAMES : GEN_NAMES;
  const gone = new Set(); // pads that reported a disconnect keep their last state in some drivers: ignore them
  const listPads = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(p => p && p.connected !== false && !gone.has(p.index));
  const fmt = n => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(3);

  /* ---------- the controller drawing (original vector art, 600×380) ---------- */
  function faceGlyph(i, fam, x, y) {
    if (!isPsFam(fam)) return `<text x="${x}" y="${y + 6}" class="pl-glyph">${['A', 'B', 'X', 'Y'][i]}</text>`;
    if (i === 0) return `<path class="pl-gl ps-x" d="M${x - 7} ${y - 7}L${x + 7} ${y + 7}M${x + 7} ${y - 7}L${x - 7} ${y + 7}"/>`;
    if (i === 1) return `<circle class="pl-gl ps-o" cx="${x}" cy="${y}" r="7.5"/>`;
    if (i === 2) return `<rect class="pl-gl ps-s" x="${x - 7}" y="${y - 7}" width="14" height="14" rx="1.5"/>`;
    return `<path class="pl-gl ps-t" d="M${x} ${y - 8.5}L${x + 8.5} ${y + 6}H${x - 8.5}Z"/>`;
  }
  function controllerSVG(fam) {
    const ps = isPsFam(fam), ps2 = fam === 'ps2', lb = ps ? ['L1', 'R1', 'L2', 'R2'] : ['LB', 'RB', 'LT', 'RT'];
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
      ${ps2 ? `<text x="300" y="112" class="pl-lbl dim">PlayStation 2</text>`
        : ps ? `<g class="pl-btn" data-b="17"><rect x="222" y="78" width="156" height="92" rx="14"/><text x="300" y="130" class="pl-lbl dim">TOUCHPAD</text></g><circle class="pl-touch" data-touch="0" r="8" cx="300" cy="124"/><circle class="pl-touch" data-touch="1" r="8" cx="300" cy="124"/>`
        : `<g class="pl-btn" data-b="17"><rect x="284" y="112" width="32" height="14" rx="7"/></g>`}
      <g class="pl-btn" data-b="8"><rect x="${ps2 ? 252 : ps ? 196 : 238}" y="${ps2 ? 140 : ps ? 86 : 150}" width="${ps2 ? 26 : 14}" height="${ps2 ? 12 : 26}" rx="6"/></g>
      <g class="pl-btn" data-b="9"><rect x="${ps2 ? 322 : ps ? 390 : 348}" y="${ps2 ? 140 : ps ? 86 : 150}" width="${ps2 ? 26 : 14}" height="${ps2 ? 12 : 26}" rx="6"/></g>
      <text x="${ps2 ? 265 : ps ? 203 : 245}" y="${ps2 ? 168 : ps ? 128 : 192}" class="pl-lbl xs">${ps2 ? 'SELECT' : ps ? 'CREATE' : fam === 'xb' ? 'VIEW' : 'SELECT'}</text>
      <text x="${ps2 ? 335 : ps ? 397 : 355}" y="${ps2 ? 168 : ps ? 128 : 192}" class="pl-lbl xs">${ps2 ? 'START' : ps ? 'OPTIONS' : fam === 'xb' ? 'MENU' : 'START'}</text>
      <g class="pl-btn" data-b="16"><circle cx="300" cy="${ps ? 212 : 82}" r="${ps ? 13 : 17}"/><text x="300" y="${ps ? 216.5 : 87}" class="pl-lbl xs">${ps2 ? 'A' : ps ? 'PS' : fam === 'xb' ? 'X' : '⌂'}</text></g>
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

  /* ---------- Sony extras (battery, light bar, adaptive triggers, motion, touchpad) — see ds-hid.js ---------- */
  const sonyFam = k => k && /^DualSense/.test(k.name) ? 'ds' : k && /^DualShock 4/.test(k.name) ? 'ds4' : '';
  const padName = () => DsHid.fam === 'ds4' ? 'DualShock 4' : 'DualSense';
  function batHTML(i) {
    if (!DsHid.linked) return DsHid.supported() ? `<button class="pl-tag pl-batbtn" data-hidlink>🔋 Pil bilgisini göster</button>` : '';
    const conn = DsHid.conn;
    if (!i || i.state === 'wait') return `<span class="pl-tag">${conn ? esc(conn) + ' · ' : ''}Pil okunuyor…</span>`;
    if (i.state === 'error') return `<span class="pl-tag off">${esc(conn)} · Pil hatası (sıcaklık / şarj)</span>`;
    const p = i.pct, lvl = p <= 15 ? 'low' : p <= 35 ? 'mid' : 'hi';
    const tail = i.state === 'charging' ? 'Şarj oluyor ⚡' : i.state === 'full' ? 'Dolu' : '';
    const num = /^(tr|az)$/.test(S.lang) ? '%' + p : p + '%';
    return `<span class="pl-tag pl-bat ${lvl} ${i.state}"><i class="pl-batic"><i style="width:${p}%"></i></i><b>${num}</b>${tail ? `<span>${tail}</span>` : ''}</span><span class="pl-tag">${esc(conn)}</span>`;
  }
  async function hidLink(btn) {
    if (btn) btn.disabled = true;
    const ok = await DsHid.start(true, st && st.sony);
    if (!ok) toast('Kolun pil ve ışık özelliklerine erişilemedi. Kolu çıkarıp tekrar tak ve yeniden dene.', 'warn');
    renderSony();
  }
  function renderSony() {
    if (!st) return;
    const el = $('#plBat'); if (el) { el.innerHTML = batHTML(DsHid.battery); hydrate(el); }
    const box = $('#plSony'); if (!box) return;
    const fam = st.sony, linked = DsHid.linked;
    box.classList.toggle('hidden', !fam);
    box.classList.toggle('ds4', fam === 'ds4');
    box.classList.toggle('linked', linked);
    const n = $('#plSonyNote');
    if (n) n.textContent = !DsHid.supported() ? 'Bu özellikler yalnızca Windows sürümünde çalışır.' : linked ? '' : 'Işık, adaptif tetik, hareket sensörü ve dokunmatik yüzey için kolun özel özelliklerini etkinleştir.';
    $$('[data-hidlink]', st.v).forEach(b => { b.onclick = () => hidLink(b); });
    syncSonyForm();
  }
  DsHid.watch(() => renderSony());

  const SWATCH = ['#93c572', '#ff2d55', '#ff8a00', '#ffd400', '#00e5ff', '#2f6bff', '#a24bff', '#ff4fd8', '#ffffff'];
  const TMODES = [['off', 'Kapalı'], ['res', 'Direnç'], ['gun', 'Silah'], ['vib', 'Titreşim']];
  const PRESETS = {
    spring: { l: { m: 'res', p: 0, s: 3 }, r: { m: 'res', p: 0, s: 3 } },
    hard: { l: { m: 'res', p: 3, s: 8 }, r: { m: 'res', p: 3, s: 8 } },
    pistol: { l: { m: 'res', p: 0, s: 2 }, r: { m: 'gun', p: 4, s: 8 } },
    smg: { l: { m: 'off' }, r: { m: 'vib', p: 2, s: 6, f: 14 } },
    engine: { l: { m: 'res', p: 1, s: 4 }, r: { m: 'vib', p: 0, s: 3, f: 30 } }
  };
  const sonyHTML = () => `<div class="pl-tools pl-sony hidden" id="plSony">
      <div class="pl-sony-head panel"><b>✨ PlayStation kol özellikleri</b><span class="muted small" id="plSonyNote"></span><button class="btn primary pl-linkbtn" data-hidlink>Etkinleştir</button></div>
      <div class="panel pl-tool pl-needlink">
        <h3>💡 Işık çubuğu</h3>
        <p class="muted small">Kolun ışık rengini seç. Kol kapanıp açılana kadar bu renkte kalır.</p>
        <div class="pl-swatches">${SWATCH.map(c => `<button class="pl-sw" data-sw="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}<label class="pl-sw pick" data-tip="Özel renk"><input type="color" id="plColor"></label></div>
        <div class="pl-rbtns"><button class="btn ghost" id="plThemeColor">Tema rengini kullan</button><button class="btn ghost" id="plLightOff">Işığı kapat</button></div>
        <div class="field row pl-range"><label>Parlaklık</label><input type="range" id="plBri" min="0" max="100" step="5"><output id="plBriV"></output></div>
        <div class="pl-dsonly">
          <div class="field row"><label>Oyuncu ışıkları</label><select id="plPlayer"><option value="0">Kapalı</option>${[1, 2, 3, 4, 5].map(i => `<option value="${i}">Oyuncu ${i}</option>`).join('')}</select></div>
          <div class="field row"><label>Mikrofon ışığı</label><label class="switch"><input type="checkbox" id="plMic"><i></i></label></div>
        </div>
      </div>
      <div class="panel pl-tool pl-needlink pl-dsonly">
        <h3>🎚️ Adaptif tetikler</h3>
        <p class="muted small">L2 ve R2’ye direnç, silah tetiği hissi ya da titreşim ver. Değiştirdikten sonra tetiğe basarak hemen dene.</p>
        <div class="pl-rbtns pl-presets">
          <button class="btn ghost" data-tp-preset="spring">Yay</button><button class="btn ghost" data-tp-preset="hard">Sert fren</button>
          <button class="btn ghost" data-tp-preset="pistol">Tabanca</button><button class="btn ghost" data-tp-preset="smg">Makineli</button>
          <button class="btn ghost" data-tp-preset="engine">Motor</button><button class="btn ghost" data-tp-preset="off">Sıfırla</button>
        </div>
        ${['l', 'r'].map(s => `<div class="pl-trigset" data-ts="${s}">
          <div class="pl-ts-head"><b>${s === 'l' ? 'L2' : 'R2'}</b><div class="pl-seg">${TMODES.map(([m, l]) => `<button data-tm="${m}">${l}</button>`).join('')}</div></div>
          <div class="field row pl-range" data-need="p"><label>Başlangıç</label><input type="range" data-tk="p" min="0" max="9"><output></output></div>
          <div class="field row pl-range" data-need="s"><label>Güç</label><input type="range" data-tk="s" min="1" max="8"><output></output></div>
          <div class="field row pl-range" data-need="f"><label>Frekans</label><input type="range" data-tk="f" min="2" max="40"><output></output></div>
        </div>`).join('')}
      </div>
      <div class="panel pl-tool pl-needlink">
        <h3>🧭 Hareket sensörü</h3>
        <p class="muted small">Kolu eğ ve döndür: ekrandaki kol da aynı şekilde eğilir.</p>
        <div class="pl-tilt"><div class="pl-tilt-pad" id="plTilt">${icon('pad', 70)}</div></div>
        <div class="pl-motion">${[['gx', 'Jiroskop X'], ['gy', 'Jiroskop Y'], ['gz', 'Jiroskop Z'], ['ax', 'İvme X'], ['ay', 'İvme Y'], ['az', 'İvme Z']].map(([k, l]) => `<div><small>${l}</small><span class="pl-axbar"><i data-mo="${k}"></i></span><b data-mov="${k}">0</b></div>`).join('')}</div>
        <p class="muted small" id="plTouchInfo">Dokunmatik yüzey: dokunma yok</p>
      </div>
    </div>`;

  function syncSonyForm() {
    if (!st || !$('#plSony')) return;
    const o = DsHid.cfg();
    $$('.pl-sw[data-sw]', st.v).forEach(b => b.classList.toggle('on', b.dataset.sw.toLowerCase() === String(o.color).toLowerCase() && o.bri > 0));
    const c = $('#plColor'); if (c) c.value = o.color;
    const bri = $('#plBri'); if (bri) { bri.value = o.bri; $('#plBriV').textContent = o.bri + '%'; }
    const pl = $('#plPlayer'); if (pl) pl.value = String(o.player);
    const mic = $('#plMic'); if (mic) mic.checked = !!o.mic;
    ['l', 'r'].forEach(s => {
      const t = o.trig[s], box = $(`[data-ts="${s}"]`); if (!box) return;
      $$('[data-tm]', box).forEach(b => b.classList.toggle('on', b.dataset.tm === t.m));
      $$('[data-tk]', box).forEach(r => { r.value = t[r.dataset.tk]; r.nextElementSibling.textContent = r.dataset.tk === 'f' ? t.f + ' Hz' : r.value; });
      $$('[data-need]', box).forEach(row => row.classList.toggle('hidden', t.m === 'off' || (row.dataset.need === 'f' && t.m !== 'vib')));
    });
  }
  function bindSony() {
    const accent = () => { const v = getComputedStyle(document.body).getPropertyValue('--accent').trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : '#93c572'; };
    $$('.pl-sw[data-sw]', st.v).forEach(b => b.onclick = () => { DsHid.set({ color: b.dataset.sw, bri: DsHid.cfg().bri || 100 }); syncSonyForm(); });
    $('#plColor').oninput = e => { DsHid.set({ color: e.target.value, bri: DsHid.cfg().bri || 100 }); syncSonyForm(); };
    $('#plThemeColor').onclick = () => { DsHid.set({ color: accent(), bri: DsHid.cfg().bri || 100 }); syncSonyForm(); };
    $('#plLightOff').onclick = () => { DsHid.set({ bri: 0 }); syncSonyForm(); };
    $('#plBri').oninput = e => { DsHid.set({ bri: +e.target.value }); syncSonyForm(); };
    $('#plPlayer').onchange = e => DsHid.set({ player: +e.target.value });
    $('#plMic').onchange = e => DsHid.set({ mic: e.target.checked });
    $$('[data-tp-preset]', st.v).forEach(b => b.onclick = () => {
      const p = b.dataset.tpPreset;
      DsHid.set({ trig: p === 'off' ? { l: { m: 'off' }, r: { m: 'off' } } : PRESETS[p] }); syncSonyForm();
    });
    $$('[data-ts]', st.v).forEach(box => {
      const s = box.dataset.ts;
      $$('[data-tm]', box).forEach(b => b.onclick = () => { DsHid.set({ trig: { [s]: { m: b.dataset.tm } } }); syncSonyForm(); });
      $$('[data-tk]', box).forEach(r => r.oninput = () => { DsHid.set({ trig: { [s]: { [r.dataset.tk]: +r.value } } }); syncSonyForm(); });
    });
  }
  /* per-frame: motion + touch (values come in at the pad's own report rate, drawn at 60 FPS) */
  const tilt = { p: 0, r: 0 };
  function sonyFrame() {
    if (!DsHid.linked || !DsHid.motion.t) return;
    const m = DsHid.motion;
    for (const k of ['gx', 'gy', 'gz']) { const dps = m[k] / 16; put(q(`[data-mo="${k}"]`), '--p', (50 + Math.max(-50, Math.min(50, dps / 10))).toFixed(1) + '%'); put(q(`[data-mov="${k}"]`), 'text', Math.round(dps) + '°/s'); }
    for (const k of ['ax', 'ay', 'az']) { const g = m[k] / 8192; put(q(`[data-mo="${k}"]`), '--p', (50 + Math.max(-50, Math.min(50, g * 25))).toFixed(1) + '%'); put(q(`[data-mov="${k}"]`), 'text', g.toFixed(2) + ' g'); }
    const pitch = Math.atan2(m.az, Math.hypot(m.ax, m.ay)) * 180 / Math.PI, roll = Math.atan2(m.ax, m.ay) * 180 / Math.PI;
    tilt.p += (pitch - tilt.p) * 0.25; tilt.r += (roll - tilt.r) * 0.25;
    put($('#plTilt'), '--rx', tilt.p.toFixed(1) + 'deg'); put($('#plTilt'), '--rz', (-tilt.r).toFixed(1) + 'deg');
    const H = DsHid.fam === 'ds4' ? 942 : 1080;
    let fingers = 0;
    DsHid.touch.forEach((t, i) => {
      const dot = q(`[data-touch="${i}"]`); if (!dot) return;
      if (t.on) fingers++;
      put(dot, 'class', 'pl-touch' + (t.on ? ' on' : ''));
      if (t.on) { put(dot, 'cx', (222 + Math.min(1, t.x / 1920) * 156).toFixed(1)); put(dot, 'cy', (78 + Math.min(1, t.y / H) * 92).toFixed(1)); }
    });
    const t0 = DsHid.touch[0];
    put($('#plTouchInfo'), 'text', fingers ? `Dokunmatik yüzey: ${fingers} parmak · X ${t0.on ? t0.x : '—'} · Y ${t0.on ? t0.y : '—'}` : 'Dokunmatik yüzey: dokunma yok');
  }

  let st = null;   // live state of the open tab

  VIEWS.pad = v => {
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
            <div class="pl-learn hidden" id="plLearn"><small id="plLearnN"></small><b id="plLearnQ"></b><span class="muted small">Doğru tuş yoksa “Atla”ya bas.</span>
              <div class="pl-rbtns"><button class="btn ghost" id="plLearnSkip">Atla</button><button class="btn ghost" id="plLearnCancel">İptal</button></div></div>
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
          <div class="panel pl-tool pl-drift">
            <h3>🎯 Drift düzeltme</h3>
            <p class="muted small">Çubuk bırakıldığında kendi kendine kayıyorsa “Otomatik kalibre et”e bas: Kizuna iki çubuğu ayrı ayrı ölçer, merkez kaymasını düzeltir ve gereken ölü bölgeyi bulur. Ayarlar Kizuna menülerinde ve oyunu başlatırken Kizuna’nın kurduğu emülatörlerde kullanılır.</p>
            <div class="pl-health" id="plHealth"></div>
            <div class="pl-rbtns"><button class="btn primary" id="plCal">Otomatik kalibre et</button><button class="btn ghost" id="plDzReset">Sıfırla</button></div>
            <p class="muted small" id="plCalNote"></p>
            <details class="pl-adv"><summary>Gelişmiş ayarlar</summary>
              <div class="field row pl-range"><label>Sol çubuk ölü bölgesi</label><input type="range" data-dzs="l" min="0" max="40" step="1"><output data-dzv="l"></output></div>
              <div class="field row pl-range"><label>Sağ çubuk ölü bölgesi</label><input type="range" data-dzs="r" min="0" max="40" step="1"><output data-dzv="r"></output></div>
              <div class="field row pl-range"><label>Dış sınır</label><input type="range" id="plOuter" min="70" max="100" step="1"><output id="plOuterV"></output></div>
              <div class="field row"><label>Tepki eğrisi</label><select id="plCurve"><option value="lin">Doğrusal</option><option value="soft">Yumuşak (hassas nişan)</option><option value="fast">Hızlı</option></select></div>
              <p class="muted small" id="plCenterInfo"></p>
              <p class="muted small">Dış sınır: çubuk sonuna kadar itildiğinde %100’e ulaşmıyorsa düşür. Merkez düzeltmesi yalnızca otomatik kalibrasyonla ölçülür.</p>
            </details>
          </div>
          <div class="panel pl-tool">
            <h3>🧾 Ham veriler</h3>
            <p class="muted small" id="plMapNote"></p>
            <div class="pl-rbtns"><button class="btn ghost" id="plMapBtn">🎮 Tuşları eşleştir</button><button class="btn ghost hidden" id="plMapReset">Varsayılan düzen</button></div>
            <p class="muted small" id="plInfo">—</p>
            <div class="pl-raw" id="plRawB"></div>
            <div class="pl-raw ax" id="plRawA"></div>
          </div>
        </div>
        ${sonyHTML()}
        <p class="pl-hint"><span class="pl-hold" id="plHold"><i></i></span><span>Bu sayfada kolun tuşları yalnızca test içindir.</span> <span>Çıkmak için bu tuşu 1 saniye basılı tut:</span> <b id="plHoldKey">Ⓑ</b></p>`;

    if (st) stop();
    st = { v, idx: -1, sig: '', prevB: [], prevRaw: [], trail: { l: [], r: [] }, holdAt: 0, cal: null, learn: null, log: [], cache: new Map(), rest: { l: [], r: [] } };
    st.btnEls = null;
    bindTools(); bindSony();
    st.raf = requestAnimationFrame(loop);
  };

  function stop() { DsHid.stop(); if (st) { cancelAnimationFrame(st.raf); try { const p = activePad(); if (p && p.vibrationActuator) p.vibrationActuator.reset && p.vibrationActuator.reset(); } catch {} } st = null; }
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
    $('#plHoldKey').textContent = k && isPsFam(k.fam) ? '○' : 'Ⓑ';
    ['l', 'r'].forEach(s => { const c = q(`[data-sl3="${s}"]`); if (c) c.textContent = k && !isPsFam(k.fam) ? (s === 'l' ? 'LS' : 'RS') : (s === 'l' ? 'L3' : 'R3'); });
    st.learn = null; $('#plLearn').classList.add('hidden');
    const custom = pad && PadMap.saved(pad), map = pad && PadMap.mapFor(pad);
    $('#plMapReset').classList.toggle('hidden', !custom);
    $('#plMapNote').textContent = !pad ? '' : custom ? 'Bu kol için senin eşleştirdiğin tuş düzeni kullanılıyor.'
      : map ? 'PS2 adaptörü algılandı: hazır tuş düzeni kullanılıyor. Tuşlar yanlış yanıyorsa “Tuşları eşleştir”e bas.'
      : pad.mapping !== 'standard' ? 'Bu kol standart olmayan bir tuş düzeni kullanıyor. Tuşlar yanlış yanıyorsa “Tuşları eşleştir”e bas.' : '';
    const b = $('#plBadge');
    if (!pad) {
      b.className = 'pl-badge wait';
      b.innerHTML = `<i class="pl-dot"></i><div><b>Kontrolcü bekleniyor</b><small>Herhangi bir tuşa basın</small></div>`;
      $('#plInfo').textContent = '—'; $('#plRawB').innerHTML = ''; $('#plRawA').innerHTML = '';
      st.sony = '';
    } else {
      const vib = !!(pad.vibrationActuator);
      b.className = 'pl-badge ok ' + k.fam;
      b.innerHTML = `<i class="pl-dot"></i><div><b>${esc(k.name)}</b><small>Bağlı · Kontrolcü #${pad.index + 1} · ${pad.mapping === 'standard' ? 'Standart eşleşme' : 'Özel eşleşme'}</small></div>
        <span class="pl-tag">${pad.buttons.length} tuş</span><span class="pl-tag">${pad.axes.length} eksen</span><span class="pl-tag ${vib ? '' : 'off'}">${vib ? 'Titreşim ✓' : 'Titreşim yok'}</span>${sonyFam(k) ? '<span class="pl-batwrap" id="plBat"></span>' : ''}`;
      st.sony = sonyFam(k);
      if (st.sony) { if (DsHid.linked && DsHid.fam !== st.sony) DsHid.stop(); DsHid.start(false, st.sony).then(renderSony); } else DsHid.stop();
      $('#plInfo').innerHTML = `<code>${esc(pad.id)}</code>`;
      $('#plRawB').innerHTML = pad.buttons.map((_, i) => `<span data-rb="${i}" title="${esc(st.names[i] || 'Tuş ' + i)}">${i}</span>`).join('');
      $('#plRawA').innerHTML = pad.axes.map((_, i) => `<div><small>Eksen ${i}</small><span class="pl-axbar"><i data-ra="${i}"></i></span><b data-rav="${i}">0.00</b></div>`).join('');
      $('#plRumbleNote').textContent = vib ? 'Kolun iki titreşim motorunu ayrı ayrı dene.' : 'Bu kol titreşimi Kizuna üzerinden desteklemiyor (bazı Bluetooth bağlantıları ve genel PC kolları).';
      $$('[data-rum]', st.v).forEach(x => x.disabled = !vib);
    }
    const pads = listPads();
    $('#plPads').innerHTML = pads.length > 1 ? pads.map(p => `<button class="pl-padsel ${p.index === (pad && pad.index) ? 'on' : ''}" data-pidx="${p.index}">#${p.index + 1} ${esc(kind(p).name)}</button>`).join('') : '';
    $$('[data-pidx]', st.v).forEach(x => x.onclick = () => { st.idx = +x.dataset.pidx; st.sig = ''; });
    applyDz(); renderSony();
    hydrate(st.v);
  }

  /* draws each stick's deadzone (centred on its measured offset) and fills the advanced form */
  function applyDz() {
    const c = PadMap.calFor(activePad());
    ['l', 'r'].forEach(s => {
      const k = c[s], dot = q(`[data-dz="${s}"]`);
      if (dot) { dot.setAttribute('r', (62 * k.dz).toFixed(1)); dot.setAttribute('cx', (k.cx * 62).toFixed(1)); dot.setAttribute('cy', (k.cy * 62).toFixed(1)); }
      const r = q(`[data-dzr="${s}"]`); if (r) r.setAttribute('r', (13 + 27 * k.dz).toFixed(1));
      const sl = q(`[data-dzs="${s}"]`); if (sl) sl.value = Math.round(k.dz * 100);
      const o = q(`[data-dzv="${s}"]`); if (o) o.textContent = Math.round(k.dz * 100) + '%';
    });
    const ou = $('#plOuter'); if (ou) { ou.value = Math.round(Math.min(c.l.outer, c.r.outer) * 100); $('#plOuterV').textContent = ou.value + '%'; }
    const cu = $('#plCurve'); if (cu) cu.value = c.curve;
    const f = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(3);
    const ci = $('#plCenterInfo'); if (ci) ci.textContent = `Merkez düzeltmesi — Sol: X ${f(c.l.cx)} Y ${f(-c.l.cy)} · Sağ: X ${f(c.r.cx)} Y ${f(-c.r.cy)}`;
  }

  function stickUpdate(s, x, y, ox, oy, pressed) {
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

    if (st.learn) { learnStep(pad, now); return; }
    const rd = PadMap.read(pad), B = rd.buttons, A = rd.axes, R = rd.raw;
    for (let i = 0; i < B.length; i++) {
      const on = B[i].pressed || B[i].value > 0.12;
      if (on !== !!st.prevB[i]) {
        (st.btnEls[i] || []).forEach(el => el.classList.toggle('on', on));
        if (on) pushLog(i);
      }
      st.prevB[i] = on;
    }
    pad.buttons.forEach((b, i) => { const on = b.pressed || b.value > 0.12; if (on !== !!st.prevRaw[i]) { const rb = q(`[data-rb="${i}"]`); if (rb) rb.classList.toggle('on', on); } st.prevRaw[i] = on; });
    /* triggers: analogue pressure 0–100 % */
    [6, 7].forEach(t => {
      const val = B[t] ? B[t].value : 0, pct = Math.round(val * 100);
      put(q(`[data-tf="${t}"]`), '--p', pct + '%'); put(q(`[data-tp="${t}"]`), 'text', pct + '%');
      (st.btnEls[t] || []).forEach(el => put(el, '--p', val.toFixed(3)));
      put(q(`[data-tb="${t}"]`), 'class', 'pl-trigbox panel' + (pct > 0 ? ' live' : '') + (pct >= 99 ? ' full' : ''));
    });
    stickUpdate('l', R[0], R[1], A[0], A[1], B[10].pressed);
    stickUpdate('r', R[2], R[3], A[2], A[3], B[11].pressed);
    const PA = pad.axes;
    for (let i = 0; i < PA.length; i++) {
      put(q(`[data-ra="${i}"]`), '--p', (Math.max(0, Math.min(2, PA[i] + 1)) * 50).toFixed(1) + '%');
      put(q(`[data-rav="${i}"]`), 'text', PA[i].toFixed(2));
    }
    health(R);
    calibrate(now, R);
    sonyFrame();

    /* hold Ⓑ / ○ for 1 s to leave the tab */
    const hold = $('#plHold');
    if (B[1].pressed) {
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

  /* Live drift monitor: how far each stick sits from the centre while it looks released (last ~1 s) */
  function health(R) {
    const el = $('#plHealth'); if (!el || st.cal) return;
    const row = (s, x, y) => {
      const m = Math.hypot(x, y), buf = st.rest[s];
      if (m < 0.3) { buf.push(m); if (buf.length > 60) buf.shift(); }
      if (!buf.length) return '';
      const d = Math.max(...buf), lvl = d < 0.05 ? 'ok' : d < 0.12 ? 'mid' : 'bad';
      const word = lvl === 'ok' ? 'Sağlıklı' : lvl === 'mid' ? 'Hafif drift' : 'Belirgin drift';
      return `<span class="pl-tag pl-hl ${lvl}"><i></i>${s === 'l' ? 'Sol' : 'Sağ'}: ${word} · ${(d * 100).toFixed(1)}%</span>`;
    };
    const html = row('l', R[0], R[1]) + row('r', R[2], R[3]);
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
  }

  /* Automatic calibration in two steps:
     1) 3 s hands off → centre offset (average) and noise (largest wobble) of each stick → its own deadzone;
     2) 4 s rolling both sticks around the edge → the smallest full-tilt radius → outer range. */
  function calibrate(now, R) {
    const c = st.cal; if (!c) return;
    const left = Math.max(0, c.end - now);
    if (c.phase === 1) {
      c.n++; ['l', 'r'].forEach((s, k) => { const x = R[k * 2], y = R[k * 2 + 1], a = c[s]; a.sx += x; a.sy += y; a.pts.push([x, y]); });
      if (Math.hypot(R[0], R[1]) > 0.45 || Math.hypot(R[2], R[3]) > 0.45) c.moved = true;
      put($('#plCalNote'), 'text', `1/2 · Çubuklara dokunma… ${(left / 1000).toFixed(1)} sn`);
      if (left > 0) return;
      if (c.moved || c.n < 10) { st.cal = null; $('#plCal').disabled = false; $('#plCalNote').textContent = 'Çubuklar hareket ettirildi, kalibrasyon iptal. Çubuklara dokunmadan tekrar dene.'; return; }
      ['l', 'r'].forEach(s => {
        const a = c[s], mx = a.sx / c.n, my = a.sy / c.n;
        const cx = Math.abs(mx) > 0.012 ? mx : 0, cy = Math.abs(my) > 0.012 ? my : 0;
        const noise = Math.max(...a.pts.map(([x, y]) => Math.hypot(x - cx, y - cy)));
        a.res = { cx: +cx.toFixed(4), cy: +cy.toFixed(4), dz: Math.min(0.4, Math.max(0.03, Math.ceil((noise * 1.4 + 0.02) * 100) / 100)), drift: Math.hypot(mx, my) + noise };
        a.sec = new Array(16).fill(0);
      });
      c.phase = 2; c.end = now + 4000; return;
    }
    ['l', 'r'].forEach((s, k) => {
      const a = c[s], x = R[k * 2] - a.res.cx, y = R[k * 2 + 1] - a.res.cy, m = Math.hypot(x, y);
      if (m > 0.5) { const i = Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 16) % 16; a.sec[i] = Math.max(a.sec[i], m); }
    });
    put($('#plCalNote'), 'text', `2/2 · Şimdi iki çubuğu da kenarlarından birkaç kez tam daire çevir… ${(left / 1000).toFixed(1)} sn`);
    if (left > 0) return;
    st.cal = null; $('#plCal').disabled = false;
    const out = {};
    ['l', 'r'].forEach(s => {
      const a = c[s], got = a.sec.filter(v => v > 0).sort((p, q2) => p - q2);
      let outer = 1;
      if (got.length >= 10) { outer = got[Math.floor(got.length * 0.2)]; outer = outer > 0.97 ? 1 : Math.max(0.7, Math.min(1, +outer.toFixed(2))); }
      out[s] = { ...a.res, outer }; delete out[s].drift;
    });
    const prev = PadMap.calFor(activePad());
    setCal({ l: out.l, r: out.r, curve: prev.curve });
    const pct = s => (c[s].res.drift * 100).toFixed(1) + '%';
    $('#plCalNote').textContent = `✓ Kalibre edildi — Sol: kayma ${pct('l')}, ölü bölge ${Math.round(out.l.dz * 100)}% · Sağ: kayma ${pct('r')}, ölü bölge ${Math.round(out.r.dz * 100)}%`
      + (c.l.sec.filter(Boolean).length < 10 || c.r.sec.filter(Boolean).length < 10 ? ' (dış sınır ölçülemedi: çubuklar tam çevrilmedi)' : '');
    st.rest = { l: [], r: [] };
    AudioEngine.notify && AudioEngine.notify();
  }
  /* save calibration; the emulators get max(deadzone + offset) per stick at the next game start */
  function setCal(c) {
    const pad = activePad(); if (!pad) return toast('Önce bir kontrolcü bağla', 'warn');
    PadMap.saveCal(pad, c); S.padDzSet = true; save(); applyDz();
  }
  function patchCal(fn) { const c = PadMap.calFor(activePad()); fn(c); setCal(c); }

  /* ---- button mapping wizard (PS2 adapters and other non-standard pads) ---- */
  const LEARN = [[3, 'b'], [1, 'b'], [0, 'b'], [2, 'b'], [4, 'b'], [5, 'b'], [6, 'b'], [7, 'b'], [8, 'b'], [9, 'b'], [10, 'b'], [11, 'b'], [12, 'b'], [13, 'b'], [14, 'b'], [15, 'b'], [16, 'b'],
    [0, 'a', 'Sol çubuğu SAĞA it'], [1, 'a', 'Sol çubuğu AŞAĞI it'], [2, 'a', 'Sağ çubuğu SAĞA it'], [3, 'a', 'Sağ çubuğu AŞAĞI it']];
  function learnStart() {
    const pad = activePad(); if (!pad) return toast('Önce bir kontrolcü bağla', 'warn');
    st.learn = { step: 0, base: PadMap.snap(pad), map: { b: new Array(18).fill(null), a: [null, null, null, null] }, wait: false, t0: performance.now() };
    $('#plLearn').classList.remove('hidden'); learnShow();
  }
  function learnShow() {
    const L = st.learn; if (!L) return;
    $$('#plCtrl .learn').forEach(e => e.classList.remove('learn'));
    const [i, t, txt] = LEARN[L.step];
    $('#plLearnN').textContent = `${L.step + 1} / ${LEARN.length}`;
    $('#plLearnQ').textContent = t === 'a' ? txt : `${st.names[i] || 'Tuş ' + i} tuşuna bas`;
    if (t === 'b') (st.btnEls[i] || []).forEach(e => e.classList.add('learn'));
    else { const st2 = q(`[data-stick="${i < 2 ? 'l' : 'r'}"]`); if (st2) st2.classList.add('learn'); }
  }
  function learnNext(bind) {
    const L = st.learn, [i, t] = LEARN[L.step];
    if (bind) { if (t === 'a') L.map.a[i] = { i: bind.i, s: bind.s }; else L.map.b[i] = bind; }
    L.step++; L.wait = !!bind;
    if (L.step < LEARN.length) return learnShow();
    const pad = activePad();
    // sticks nobody taught fall back to the usual axis order
    L.map.a = L.map.a.map((a, k) => a || { i: k, s: 1 });
    PadMap.save(pad, L.map); save();
    st.learn = null; $('#plLearn').classList.add('hidden'); st.sig = '';
    toast('✅ Tuş düzeni kaydedildi — bu kol artık Kizuna’da doğru çalışır.', 'ok');
    AudioEngine.notify && AudioEngine.notify();
  }
  function learnStep(pad, now) {
    const L = st.learn;
    if (L.wait) { if (PadMap.idle(pad, L.base)) L.wait = false; return; }  // wait until everything is released
    if (now - L.t0 < 400) return;
    const bind = PadMap.detect(pad, L.base, LEARN[L.step][1] === 'a');
    if (bind) { AudioEngine.click && AudioEngine.click(S.clickSound); learnNext(bind); }
  }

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
    $$('[data-dzs]', st.v).forEach(r => r.oninput = () => patchCal(c => { c[r.dataset.dzs].dz = +r.value / 100; }));
    $('#plOuter').oninput = e => patchCal(c => { c.l.outer = c.r.outer = +e.target.value / 100; });
    $('#plCurve').onchange = e => patchCal(c => { c.curve = e.target.value; });
    $('#plDzReset').onclick = () => {
      const p = activePad(); if (p) PadMap.saveCal(p, null);
      S.padDzSet = !!(S.padCal && Object.keys(S.padCal).length); save(); applyDz(); st.rest = { l: [], r: [] };
      $('#plCalNote').textContent = 'Bu kolun kalibrasyonu sıfırlandı (ölü bölge %10).';
    };
    $('#plCal').onclick = () => {
      if (!activePad()) { toast('Önce bir kontrolcü bağla', 'warn'); return; }
      const z = () => ({ sx: 0, sy: 0, pts: [] });
      st.cal = { phase: 1, end: performance.now() + 3000, n: 0, moved: false, l: z(), r: z() }; $('#plCal').disabled = true;
      $('#plHealth').innerHTML = ''; $('#plHealth')._h = '';
    };
    $('#plMapBtn').onclick = learnStart;
    $('#plMapReset').onclick = () => { const p = activePad(); if (p) { PadMap.save(p, null); save(); st.sig = ''; toast('Tuş düzeni varsayılana döndü'); } };
    $('#plLearnSkip').onclick = () => { if (st.learn) learnNext(null); };
    $('#plLearnCancel').onclick = () => { st.learn = null; $('#plLearn').classList.add('hidden'); $$('#plCtrl .learn').forEach(e => e.classList.remove('learn')); };
  }

  /* a controller plugged in while the tab is open redraws immediately */
  window.addEventListener('gamepaddisconnected', e => { gone.add(e.gamepad.index); if (st) { st.sig = ''; st.learn = null; } });
  window.addEventListener('gamepadconnected', e => { gone.delete(e.gamepad.index); if (st) st.sig = ''; });
})();

'use strict';
/* =====================================================================
   KIZUNA — library extras
   Per-game profiles, regions, play time, quick actions, emulator status, filters,
   favorites, play history, playlists / game soundtracks, AI tools, readability.
   Loaded after app.js: everything here is called at runtime, never at load time.
   ===================================================================== */

/* ---------- Small helpers ---------- */
const libGame = id => S.library.find(x => x.id === id);
function fmtDur(ms) {
  const m = Math.round((ms || 0) / 60000);
  if (!ms) return '0 dk';
  if (m < 1) return '1 dk’dan az';
  const h = Math.floor(m / 60);
  return h ? `${h} sa ${m % 60} dk` : `${m} dk`;
}

/* ---------- Regions (from the disc serial or the file name's tags) ---------- */
const REGION_NAMES = { pal: 'PAL', ntscu: 'NTSC-U', ntscj: 'NTSC-J' };
function detectRegion(s) {
  s = String(s || '');
  if (/\b(SCUS|SLUS|BLUS|BCUS|NPU[A-Z])[-_ .]?\d{2,3}/i.test(s)) return 'ntscu';
  if (/\b(SCES|SLES|SCED|BLES|BCES|NPE[A-Z])[-_ .]?\d{2,3}/i.test(s)) return 'pal';
  if (/\b(SCPS|SLPS|SLPM|SCPM|BLJM|BLJS|BCJS|NPJ[A-Z])[-_ .]?\d{2,3}/i.test(s)) return 'ntscj';
  if (/NTSC[-_ ]?J\b/i.test(s)) return 'ntscj';
  if (/NTSC[-_ ]?U\b/i.test(s)) return 'ntscu';
  if (/\bPAL\b/i.test(s)) return 'pal';
  const tags = (s.match(/[([][^)\]]*[)\]]/g) || []).join(' ');
  if (/\b(USA|US|America|Canada)\b/i.test(tags)) return 'ntscu';
  if (/\b(Europe|EU|EUR|UK|Germany|France|Spain|Italy|Australia|Scandinavia|Netherlands)\b/i.test(tags)) return 'pal';
  if (/\b(Japan|JP|JPN)\b/i.test(tags)) return 'ntscj';
  return '';
}
const regionOf = l => (S.gameProfiles[l.id] || {}).region || detectRegion((l.path || '') + ' ' + (l.title || ''));

/* ---------- Emulator readiness ---------- */
function emuReady(c) {
  if (MOBILE) return c === 'ps1' ? 'ok' : 'none';
  if (!CONSOLES[c] || !CONSOLES[c].emu) return 'none';
  return (emuInfo[c] || S.emulators[c]) ? 'ok' : 'missing';
}
/* One click fix for a missing emulator: install Kizuna's copy or pick an .exe that is already on the PC */
function emuFixModal(c) {
  const con = CONSOLES[c];
  const m = openModal(`<h2>${icon('pad', 22)} ${con.short} için emülatör</h2>
  <p class="muted">${esc(I18n.fmt('{0} oyunlarını oynamak için {1} bağlı olmalı.', con.short, con.emu))}</p>
  <div class="dl-opt best"><div><b>Kizuna’ya kur (önerilen)</b><small>Resmi kaynağından indirilir, Kizuna’nın içine kurulur ve otomatik bağlanır.</small></div><button class="btn primary" id="efInst">${icon('download', 14)} Kur</button></div>
  <div class="dl-opt"><div><b>Zaten kurulu mu?</b><small>Bilgisayarındaki ${con.emu} .exe dosyasını seç.</small></div><button class="btn ghost" id="efPick">${icon('folder', 14)} .exe seç</button></div>`);
  $('#efInst', m).onclick = async () => { closeModal(); await installEmu(c); if (['library', 'catalog'].includes(current)) go(current); };
  $('#efPick', m).onclick = async () => {
    if (!api) return toast('Emülatör bağlama masaüstü uygulamasında çalışır', 'warn');
    const p = await api.pickFile({ filters: [{ name: 'Uygulama', extensions: ['exe'] }] });
    if (!p) return;
    S.emulators[c] = p; save(); closeModal(); toast(`${con.emu} bağlandı ✓`, 'ok');
    if (['library', 'catalog'].includes(current)) go(current);
  };
}
function emuStripHTML() {
  if (MOBILE) return '';
  return `<div class="emu-strip">${['ps1', 'ps2', 'ps3', 'ps4'].map(c => {
    const st = emuReady(c), con = CONSOLES[c], need = S.library.some(l => l.console === c);
    const cls = st === 'ok' ? 'ok' : need ? 'bad' : 'warn';
    const tip = st === 'ok' ? `${con.emu} bağlı — ${con.short} oyunları oynanmaya hazır`
      : need ? `${con.emu} bağlı değil ve kütüphanende ${con.short} oyunu var — tıkla ve tek adımda bağla` : `${con.emu} bağlı değil — tıkla ve kur ya da .exe seç`;
    return `<button class="es-chip es-${cls}" ${st === 'ok' ? '' : `data-emufix="${c}"`} data-tip="${esc(tip)}"><i></i><b>${con.short}</b><span>${st === 'ok' ? con.emu : need ? 'Emülatör yok!' : 'Kurulu değil'}</span></button>`;
  }).join('')}</div>`;
}
/* Empty library: supported files and emulator state at a glance */
function quickStartHTML() {
  const cons = MOBILE ? ['ps1'] : ['ps1', 'ps2', 'ps3', 'ps4'];
  const ext = c => c === 'ps3' ? ['EBOOT.BIN', '.iso'] : c === 'ps4' ? ['eboot.bin'] : CONSOLES[c].ext.filter(e => !(e === 'bin' && CONSOLES[c].ext.includes('cue'))).map(e => e === 'cue' ? '.bin/.cue' : '.' + e);
  return `<div class="qs-strip">${cons.map(c => {
    const st = emuReady(c), con = CONSOLES[c];
    return `<div class="qs-tile"><div class="qs-h"><span class="cbadge c-${c}">${con.short}</span><span class="qs-st st-${st}">${st === 'ok' ? `● ${MOBILE ? 'Dahili emülatör' : con.emu} hazır` : `● ${con.emu} kurulu değil`}</span></div>
      <div class="qs-ext">${ext(c).map(e => `<code>${esc(e)}</code>`).join('')}</div>
      ${st === 'ok' ? '' : `<button class="btn sm primary" data-emufix="${c}">${icon('download', 14)} Kur / bağla</button>`}</div>`;
  }).join('')}</div>
  <p class="qs-steps muted small"><b>1</b> Emülatörü kur <b>2</b> Oyun Ekle ya da Klasörü Tara <b>3</b> Oyna — kapak, bölge ve oynama süresi otomatik gelir.</p>`;
}

/* ---------- Favorites (library games) ---------- */
const isFavGame = id => S.favGames.includes(id);
function toggleFavGame(id) {
  const g = libGame(id); if (!g) return;
  if (isFavGame(id)) { S.favGames = S.favGames.filter(x => x !== id); toast('Favorilerden çıkarıldı'); }
  else { S.favGames.unshift(id); toast('⭐ Favorilere eklendi', 'ok'); log('Favorilere eklendi: ' + g.title); }
  save(); if (['library', 'saved'].includes(current)) go(current);
}

/* ---------- Play time ---------- */
const PlayClock = {
  cur: null,
  start(g, t0) { this.cur = { id: g.id, t: t0 || Date.now() }; },
  stop() {
    const c = this.cur; if (!c) return;
    this.cur = null;
    const dur = Date.now() - c.t; if (dur < 5000) return;
    const g = libGame(c.id);
    if (g) g.playTime = (g.playTime || 0) + dur;
    S.sessions.unshift({ gid: c.id, title: g ? g.title : '?', console: g ? g.console : 'ps1', t: c.t, dur });
    S.sessions = S.sessions.slice(0, 300); save();
    if (['library', 'history'].includes(current)) go(current);
  }
};
addEventListener('beforeunload', () => PlayClock.stop());

/* ---------- Per-game profiles ----------
   { scale, aspect, filter, layout, dz, region, pin } — empty fields mean "use the general setting" */
const PF_OPTS = {
  scale: [['', 'Genel ayar'], ['1x', 'Yerel'], ['2x', '2x · 720p'], ['3x', '3x · 1080p'], ['4x', '4x · 1440p'], ['6x', '6x · 4K']],
  filter: [['', 'Yok'], ['crt', 'CRT / Scanline'], ['sharp', 'Keskinleştirme']],
  aspect: [['', 'Otomatik'], ['4:3', '4:3'], ['16:9', '16:9'], ['stretch', 'Ekranı doldur']],
  layout: [['', 'Standart (✕ onay)'], ['swap', 'Japon düzeni (○ onay)']],
  region: [['', 'Otomatik'], ['pal', 'PAL'], ['ntscu', 'NTSC-U'], ['ntscj', 'NTSC-J']]
};
const gameProfile = id => S.gameProfiles[id] || {};
function setGameProfile(id, p) {
  const clean = {};
  for (const [k, v] of Object.entries(p)) if (v !== '' && v != null && v !== false) clean[k] = v;
  if (Object.keys(clean).length) S.gameProfiles[id] = clean; else delete S.gameProfiles[id];
  save();
}
/* What the main process applies to the emulator (services.js › applyProfile / applyLayout) */
function launchSettings(g) {
  const p = gameProfile(g.id);
  return {
    scale: p.scale || S.graphics.scale,
    deadzone: typeof p.dz === 'number' ? { l: p.dz, r: p.dz } : padDzForEmu(),
    profile: { aspect: p.aspect || '', filter: p.filter || '', layout: p.layout || '' }
  };
}
function profileSummary(p) {
  const lbl = (k, v) => ((PF_OPTS[k].find(o => o[0] === v) || [])[1] || v);
  const parts = [];
  if (p.scale) parts.push(lbl('scale', p.scale));
  if (p.filter) parts.push(lbl('filter', p.filter));
  if (p.aspect) parts.push(lbl('aspect', p.aspect));
  if (p.layout) parts.push('○ onay');
  if (typeof p.dz === 'number') parts.push('Ölü bölge %' + Math.round(p.dz * 100));
  if (p.region) parts.push(REGION_NAMES[p.region]);
  return parts.join(' · ') || 'Genel ayarlar';
}
function profileModal(id) {
  const g = libGame(id); if (!g) return;
  const p = { ...gameProfile(id) };
  const fx = ['ps1', 'ps2'].includes(g.console);
  const own = /[\\/]emulators[\\/]/i.test(S.emulators[g.console] || '');
  const grp = (k, title, on = true) => `<div class="field"><label>${title}</label><div class="opts">${PF_OPTS[k].map(([v, l]) => `<button class="opt ${(p[k] || '') === v ? 'on' : ''}" data-pk="${k}" data-pv="${v}" ${on ? '' : 'disabled'}>${l}</button>`).join('')}</div></div>`;
  const m = openModal(`<h2>${icon('settings', 22)} Oyun ayarları</h2><p><b>${esc(g.title)}</b> <span class="cbadge c-${g.console}">${CONSOLES[g.console].short}</span></p><p class="muted">Bu ayarlar yalnızca bu oyun başlatılırken uygulanır.</p>
    ${grp('scale', 'Çözünürlük ölçeği', fx)}${grp('filter', 'Görüntü filtresi', fx)}${grp('aspect', 'En-boy oranı', fx)}${grp('layout', 'Kontrolcü düzeni', fx)}${grp('region', 'Bölge etiketi')}
    <div class="field row"><label>Kaydedilenler’de sabitle</label><label class="switch"><input type="checkbox" id="pfPin" ${p.pin ? 'checked' : ''}><i></i></label></div>
    ${!fx ? tipBox('Görüntü ve kontrol ayarları şimdilik PS1 (DuckStation) ve PS2 (PCSX2) oyunlarına uygulanır. PS3/PS4’te emülatörün kendi oyun ayarlarını kullan.')
      : !own ? tipBox('Bu ayarlar yalnızca Kizuna’nın kurduğu emülatöre yazılır. Kendi bağladığın emülatörün ayarlarına dokunulmaz — Ayarlar › Emülatörler’den Kizuna’ya kurabilirsin.')
      : tipBox('Kizuna bu oyunu başlatırken ayarları emülatöre yazar; profili olmayan bir oyun açılınca eski ayarlar geri gelir. Emülatörde kendin seçtiğin başka bir filtreye dokunulmaz.')}
    <div class="row-btns"><button class="btn primary" id="pfSave">${icon('check', 16)} Kaydet</button><button class="btn ghost" id="pfReset">Varsayılana dön</button></div>`);
  $$('[data-pk]', m).forEach(b => b.onclick = () => { p[b.dataset.pk] = b.dataset.pv; $$(`[data-pk="${b.dataset.pk}"]`, m).forEach(x => x.classList.toggle('on', x === b)); });
  $('#pfSave', m).onclick = () => { p.pin = $('#pfPin', m).checked; setGameProfile(id, p); closeModal(); toast('✅ Oyun ayarları kaydedildi', 'ok'); log('Oyun ayarları kaydedildi: ' + g.title); if (['library', 'saved'].includes(current)) go(current); };
  $('#pfReset', m).onclick = () => { const dz = p.dz; setGameProfile(id, { dz }); closeModal(); toast('Oyun ayarları sıfırlandı'); if (['library', 'saved'].includes(current)) go(current); };
}

/* ---------- Quick actions (right click / ⋯ on a library card) ---------- */
function closeLibMenu() { const m = $('#ctxMenu'); if (m) m.remove(); }
function libMenu(id, x, y) {
  const g = libGame(id); if (!g) return;
  closeLibMenu();
  const items = [['play', 'play', T('play')], ['profile', 'settings', 'Oyun Ayarları (Profil)'],
    ...(MOBILE ? [] : [['saves', 'folder', 'Kayıt Klasörünü Aç']]),
    ['fav', 'saved', isFavGame(id) ? 'Favorilerden Çıkar' : 'Favorilere Ekle'],
    ...(MOBILE ? [] : [['reveal', 'folder', 'Dosya Konumunu Aç']]), ['del', 'x', 'Kütüphaneden kaldır']];
  const m = document.createElement('div');
  m.id = 'ctxMenu'; m.className = 'ctx-menu panel'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="ctx-h">${esc(g.title)}</div>` + items.map(([k, ic, l]) => `<button role="menuitem" class="ctx-it ${k === 'del' ? 'danger-t' : ''}" data-ctx="${k}">${icon(ic, 16)}<span>${l}</span></button>`).join('');
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  m.onclick = e => { const b = e.target.closest('[data-ctx]'); if (!b) return; closeLibMenu(); libAction(id, b.dataset.ctx); };
  $('.ctx-it', m).focus();
}
async function libAction(id, k) {
  const g = libGame(id); if (!g) return;
  if (k === 'play') return launch(g);
  if (k === 'profile') return profileModal(id);
  if (k === 'fav') return toggleFavGame(id);
  if (k === 'reveal') {
    if (!api || !api.revealPath) return toast('Masaüstü uygulamasında çalışır', 'warn');
    if (!(await api.revealPath(g.path))) toast('Oyun dosyası bulunamadı (taşınmış veya silinmiş olabilir)', 'err', 5000);
    return;
  }
  if (k === 'saves') {
    const exe = S.emulators[g.console];
    if (!exe) return emuFixModal(g.console);
    const r = await api.emu.saves(g.console, exe);
    if (!r.ok) return toast(esc(r.error || 'Klasör açılamadı'), 'err');
    return toast(r.found ? '📁 Kayıt klasörü açıldı' : '📁 Kayıt klasörü henüz oluşmamış — emülatör klasörü açıldı. Oyunda bir kez kayıt yapınca oluşur.', r.found ? 'ok' : 'info', 5000);
  }
  if (k === 'del') {
    S.library = S.library.filter(x => x.id !== id); S.favGames = S.favGames.filter(x => x !== id); delete S.gameProfiles[id];
    save(); toast(`${esc(g.title)} kütüphaneden kaldırıldı (dosyan silinmedi)`);
    if (['library', 'saved'].includes(current)) go(current);
  }
}
addEventListener('pointerdown', e => { if (!e.target.closest('#ctxMenu')) closeLibMenu(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape') closeLibMenu(); });
addEventListener('blur', closeLibMenu);
document.addEventListener('DOMContentLoaded', () => {
  const v = $('#view');
  v.addEventListener('contextmenu', e => { const c = e.target.closest('[data-lib]'); if (!c) return; e.preventDefault(); libMenu(c.dataset.lib, e.clientX, e.clientY); });
  v.addEventListener('scroll', closeLibMenu, { passive: true });
  v.addEventListener('click', e => {
    const t = e.target.closest('[data-libmenu],[data-emufix],[data-favg],[data-pfedit],[data-pfplay],[data-pfunpin]'); if (!t) return;
    const d = t.dataset;
    if (d.libmenu) { e.stopPropagation(); const r = t.getBoundingClientRect(); return libMenu(d.libmenu, r.left, r.bottom + 4); }
    if (d.emufix) return emuFixModal(d.emufix);
    if (d.favg) return toggleFavGame(d.favg);
    if (d.pfedit) return profileModal(d.pfedit);
    if (d.pfplay) { const g = libGame(d.pfplay); if (g) launch(g); return; }
    if (d.pfunpin) { const p = { ...gameProfile(d.pfunpin) }; delete p.pin; setGameProfile(d.pfunpin, p); go(current); }
  });
});

/* ---------- Library card + filters ---------- */
function libCardPlus(g) {
  const c = CONSOLES[g.console], cid = libCoverId(g), reg = regionOf(g), st = emuReady(g.console), fav = isFavGame(g.id), prof = S.gameProfiles[g.id];
  const stTip = st === 'ok' ? `${c.emu || 'Emülatör'} hazır` : `${c.emu} bağlı değil — tıkla ve bağla`;
  return `<article class="gcard lib" data-lib="${g.id}"><div class="cover ${COVERS[cid] ? 'has-img' : ''}" data-cover="${esc(cid)}" style="${coverStyle(g.title)}">${coverImg(cid)}${coverInner(g.title, g.console)}
    ${reg ? `<span class="reg-b r-${reg}" data-tip="Bölge: ${REGION_NAMES[reg]}">${REGION_NAMES[reg]}</span>` : ''}
    <span class="emu-b st-${st}" ${st === 'ok' ? '' : `data-emufix="${g.console}"`} data-tip="${esc(stTip)}"><i></i>${st === 'ok' ? 'Hazır' : 'Emülatör yok'}</span>
    <button class="fav-b ${fav ? 'on' : ''}" data-favg="${g.id}" data-tip="${fav ? 'Favorilerden çıkar' : 'Favorilere ekle'}" aria-label="Favori">★</button>
    <button class="play-fab" data-play="${g.id}" data-tip="${T('play')}">${icon('play', 26)}</button></div>
  <div class="gbody"><h4 title="${esc(g.title)}">${esc(g.title)}</h4>
    <p>${c.short} · <span>${g.playTime ? '⏱ ' + fmtDur(g.playTime) : g.plays ? I18n.fmt('{0} kez oynandı', g.plays) : 'Henüz oynanmadı'}</span>${prof && (prof.scale || prof.filter || prof.aspect || prof.layout) ? ' · <span class="pf-dot" data-tip="Bu oyunun kendi ayarları var">⚙</span>' : ''}</p>
    <p class="path" title="${esc(g.path)}">${esc(g.path)}</p>
  <div class="gact"><button class="btn sm primary" data-play="${g.id}">${icon('play', 14)} ${T('play')}</button><button class="btn sm ghost" data-libmenu="${g.id}" data-tip="Hızlı işlemler (ya da karta sağ tıkla)" aria-label="Hızlı işlemler">⋯</button><button class="btn sm ghost" data-del="${g.id}" data-tip="Kütüphaneden kaldır (dosyan silinmez)">${icon('x', 14)}</button></div></div></article>`;
}
const LF = { q: '', c: 'all', r: 'all', st: 'all', fav: false };
function libFiltered() {
  const q = fold(LF.q).trim();
  return S.library.filter(l => (LF.c === 'all' || l.console === LF.c)
    && (LF.r === 'all' || (LF.r === 'none' ? !regionOf(l) : regionOf(l) === LF.r))
    && (LF.st === 'all' || (LF.st === 'ok') === (emuReady(l.console) === 'ok'))
    && (!LF.fav || isFavGame(l.id))
    && (!q || fold(l.title + ' ' + (l.path || '')).includes(q)));
}
function libFilterHTML() {
  const cons = [...new Set(S.library.map(l => l.console))];
  return `<div class="filter-bar">
    <div class="fb-search">${icon('search', 16)}<input id="lfQ" placeholder="Kütüphanede ara..." value="${esc(LF.q)}" autocomplete="off" spellcheck="false"></div>
    <select id="lfC" data-tip="Konsol"><option value="all">Tüm konsollar</option>${cons.map(c => `<option value="${c}" ${LF.c === c ? 'selected' : ''}>${CONSOLES[c].short}</option>`).join('')}</select>
    <select id="lfR" data-tip="Bölge"><option value="all">Tüm bölgeler</option>${Object.entries(REGION_NAMES).map(([k, n]) => `<option value="${k}" ${LF.r === k ? 'selected' : ''}>${n}</option>`).join('')}<option value="none" ${LF.r === 'none' ? 'selected' : ''}>Bölgesi bilinmeyen</option></select>
    <select id="lfS" data-tip="Emülatör uyumluluğu"><option value="all">Tüm durumlar</option><option value="ok" ${LF.st === 'ok' ? 'selected' : ''}>Emülatör hazır</option><option value="no" ${LF.st === 'no' ? 'selected' : ''}>Emülatör eksik</option></select>
    <button class="chip ${LF.fav ? 'on' : ''}" id="lfF">★ Favoriler</button><small class="muted" id="lfN"></small></div>`;
}
function renderLibGrid() {
  const grid = $('#libGrid'); if (!grid) return;
  const list = libFiltered();
  grid.innerHTML = list.length ? list.map(libCardPlus).join('') : `<div class="empty small"><p class="muted">Bu filtreye uyan oyun yok.</p></div>`;
  const n = $('#lfN'); if (n) n.textContent = list.length === S.library.length ? `${list.length} oyun` : `${list.length} / ${S.library.length} oyun`;
  hydrate(grid);
}
function bindLibFilters(v) {
  const q = $('#lfQ', v); if (!q) return;
  q.oninput = () => { LF.q = q.value; renderLibGrid(); };
  $('#lfC', v).onchange = e => { LF.c = e.target.value; renderLibGrid(); };
  $('#lfR', v).onchange = e => { LF.r = e.target.value; renderLibGrid(); };
  $('#lfS', v).onchange = e => { LF.st = e.target.value; renderLibGrid(); };
  $('#lfF', v).onclick = e => { LF.fav = !LF.fav; e.currentTarget.classList.toggle('on', LF.fav); renderLibGrid(); };
  renderLibGrid();
}

/* ---------- Catalog (Games) filters ---------- */
const CF = { q: '', genre: '', compat: '' };
function catFiltered(list) {
  const q = fold(CF.q).trim();
  return list.filter(g => (!q || fold(g.t + ' ' + g.g + ' ' + g.y).includes(q))
    && (!CF.genre || g.g === CF.genre)
    && (!CF.compat || (CF.compat === 'ready' ? emuReady(g.c) === 'ok' : CF.compat === 'need' ? emuReady(g.c) === 'missing' : CF.compat === 'pc' ? !!g.pc : S.library.some(l => l.catalogId === g.id))));
}
function catFilterHTML() {
  const genres = [...new Set(GAMES.map(g => g.g))].sort((a, b) => a.localeCompare(b, 'tr'));
  return `<div class="filter-bar">
    <div class="fb-search">${icon('search', 16)}<input id="cfQ" placeholder="Oyun, tür ya da yıl ara..." value="${esc(CF.q)}" autocomplete="off" spellcheck="false"></div>
    <select id="cfG" data-tip="Tür"><option value="">Tüm türler</option>${genres.map(x => `<option ${CF.genre === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
    <select id="cfC" data-tip="Emülatör uyumluluğu"><option value="">Tüm uyumluluk</option>${[['ready', 'Emülatör hazır'], ['need', 'Emülatör kurulmalı'], ['pc', 'Resmi PC sürümü var'], ['owned', 'Kütüphanemde']].map(([k, l]) => `<option value="${k}" ${CF.compat === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <small class="muted" id="cfN"></small></div>`;
}
function bindCatFilters(v, base) {
  const draw = () => {
    const list = catFiltered(base), grid = $('#catGrid', v);
    grid.innerHTML = list.length ? list.map(gameCard).join('') : `<div class="empty small"><p class="muted">Bu filtreye uyan oyun yok.</p></div>`;
    $('#cfN', v).textContent = `${list.length} oyun`; hydrate(grid);
  };
  $('#cfQ', v).oninput = e => { CF.q = e.target.value; draw(); };
  $('#cfG', v).onchange = e => { CF.genre = e.target.value; draw(); };
  $('#cfC', v).onchange = e => { CF.compat = e.target.value; draw(); };
  draw();
}

/* ---------- Saved: favorite games, saved catalog games, favorite music, pinned profiles ---------- */
VIEWS.saved = v => {
  const favs = S.favGames.map(libGame).filter(Boolean);
  const saved = S.saved.map(id => GAMES.find(g => g.id === id)).filter(Boolean);
  const tracks = Music.all().filter(t => S.favTracks.includes(t.id));
  const pinned = Object.entries(S.gameProfiles).filter(([id, p]) => p.pin && libGame(id));
  const sec = (t, body) => `<section class="saved-sec"><h3 class="sec-h">${t}</h3>${body}</section>`;
  v.innerHTML = head(T('nav.saved'), 'Favori oyunların, kaydettiğin oyunlar, favori müziklerin ve sabitlediğin oyun profilleri.')
    + (!favs.length && !saved.length && !tracks.length && !pinned.length
      ? empty('⭐', 'Henüz kayıt yok', 'Kütüphanedeki oyunlarda ★, katalogdaki oyunlarda yer imi, müziklerde ☆ ikonuna basarak buraya ekle.', `<button class="btn primary" data-go="catalog">Oyunlara göz at ›</button>`)
      : (favs.length ? sec('⭐ Favori oyunlarım', `<div class="game-grid">${favs.map(libCardPlus).join('')}</div>`) : '')
        + (pinned.length ? sec('📌 Sabitlenmiş profiller', `<div class="pf-list">${pinned.map(([id, p]) => { const g = libGame(id); return `<div class="pf-row panel"><span class="cbadge c-${g.console}">${CONSOLES[g.console].short}</span><div><b>${esc(g.title)}</b><small class="muted">${esc(profileSummary(p))}</small></div><button class="btn sm primary" data-pfplay="${id}">${icon('play', 14)} ${T('play')}</button><button class="btn sm ghost" data-pfedit="${id}">${icon('settings', 14)} Düzenle</button><button class="btn sm ghost" data-pfunpin="${id}" data-tip="Sabitlemeyi kaldır">${icon('x', 14)}</button></div>`; }).join('')}</div>`) : '')
        + (tracks.length ? sec('🎵 Favori müziklerim', `<div class="card">${trackRows(tracks)}</div>`) : '')
        + (saved.length ? sec('🔖 Kaydedilen oyunlar', `<div class="game-grid">${saved.map(gameCard).join('')}</div>`) : ''));
  bindTrackRows(v);
  requestLibCovers();
};

/* ---------- History: played games (with dates and durations) + activity ---------- */
VIEWS.history = v => {
  const day = ts => fmtDate(ts);
  const sessG = {}, actG = {};
  S.sessions.forEach(s => (sessG[day(s.t)] ||= []).push(s));
  S.history.forEach(h => (actG[day(h.t)] ||= []).push(h));
  const totals = {}; S.library.forEach(l => { if (l.playTime) totals[l.id] = l.playTime; });
  const top = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const any = S.sessions.length || S.history.length;
  v.innerHTML = head(T('nav.history'), 'Son oynadığın oyunlar, oynama süreleri ve Kizuna’daki etkinliklerin.', any ? `<button class="btn ghost" id="clrHist">Geçmişi temizle</button>` : '')
    + (!any ? empty('🕒', 'Geçmiş boş', 'Oyun oynadıkça, eklediğinde ve kaydettiğinde burada görünür.')
      : (top.length ? `<h3 class="sec-h">⏱ En çok oynadıkların</h3><div class="pt-top">${top.map(([id, ms]) => { const g = libGame(id); return `<div class="pt-it panel" data-lib="${id}"><span class="cbadge c-${g.console}">${CONSOLES[g.console].short}</span><b title="${esc(g.title)}">${esc(g.title)}</b><span class="pt-dur">${fmtDur(ms)}</span><small class="muted">${g.lastPlayed ? 'Son: ' + fmtDate(g.lastPlayed) : ''}</small></div>`; }).join('')}</div>` : '')
        + (S.sessions.length ? `<h3 class="sec-h">🎮 Son oynananlar</h3>` + Object.entries(sessG).map(([d, ss]) => `<h3 class="hist-day">${d}</h3><div class="hist panel">${ss.map(s => `<div class="hist-it"><time>${fmtTime(s.t)}</time><span class="cbadge c-${s.console}">${CONSOLES[s.console] ? CONSOLES[s.console].short : ''}</span><span class="hs-t">${esc(s.title)}</span><b class="hs-d">${fmtDur(s.dur)}</b></div>`).join('')}</div>`).join('') : '')
        + (S.history.length ? `<h3 class="sec-h">📜 Etkinlikler</h3>` + Object.entries(actG).map(([d, hs]) => `<h3 class="hist-day">${d}</h3><div class="hist panel">${hs.map(h => `<div class="hist-it"><time>${fmtTime(h.t)}</time><span>${esc(h.text)}</span></div>`).join('')}</div>`).join('') : ''));
  const c = $('#clrHist'); if (c) c.onclick = () => { S.history = []; S.sessions = []; save(); go('history'); };
};

/* ---------- Music: favorites, playlists, game soundtracks (OST), mini player ---------- */
function toggleFavTrack(id) {
  if (S.favTracks.includes(id)) S.favTracks = S.favTracks.filter(x => x !== id); else S.favTracks.unshift(id);
  save(); $$(`[data-tfav="${CSS.escape(id)}"]`).forEach(b => b.classList.toggle('on', S.favTracks.includes(id)));
}
function playlistModal(trackId) {
  const t = Music.all().find(x => x.id === trackId); if (!t) return;
  const m = openModal(`<h2>${icon('music', 22)} Çalma listesine ekle</h2><p class="muted"><b>${esc(t.name)}</b></p>
    <div class="pl-pick">${S.playlists.map(p => `<label class="scan-it"><input type="checkbox" data-plp="${p.id}" ${p.ids.includes(trackId) ? 'checked' : ''}><b>${esc(p.name)}</b><small>${p.ids.length} şarkı</small></label>`).join('') || '<p class="muted">Henüz çalma listen yok.</p>'}</div>
    <div class="row-inp"><input id="plNew" placeholder="Yeni liste adı" maxlength="40"><button class="btn primary" id="plMake">${icon('plus', 16)} Oluştur ve ekle</button></div>`);
  $$('[data-plp]', m).forEach(c => c.onchange = () => {
    const p = S.playlists.find(x => x.id === c.dataset.plp); if (!p) return;
    p.ids = c.checked ? [...new Set([...p.ids, trackId])] : p.ids.filter(x => x !== trackId); save(); renderPlaylists();
  });
  $('#plMake', m).onclick = () => {
    const n = $('#plNew', m).value.trim(); if (!n) return toast('Önce bir liste adı yaz', 'warn');
    S.playlists.push({ id: 'pl_' + uid(), name: n, ids: [trackId] }); save(); closeModal(); toast(`🎵 “${esc(n)}” listesi oluşturuldu`, 'ok'); renderPlaylists();
  };
}
function renderPlaylists() {
  const box = $('#plBox'); if (!box) return;
  const all = Music.all(), open = new Set($$('details[open]', box).map(d => d.dataset.pl));
  box.innerHTML = `<h3>📃 Çalma listeleri</h3>
    ${S.playlists.length ? S.playlists.map(p => {
      const ts = p.ids.map(id => all.find(t => t.id === id)).filter(Boolean), on = Music.queueId === p.id;
      return `<details class="pl-item ${on ? 'on' : ''}" data-pl="${p.id}" ${open.has(p.id) ? 'open' : ''}><summary><button class="icon-btn" data-plplay="${p.id}" data-tip="Listeyi çal" ${ts.length ? '' : 'disabled'}>${icon(on && Music.playing ? 'pause' : 'play', 16)}</button><b>${esc(p.name)}</b><small class="muted">${ts.length} şarkı</small><button class="icon-btn" data-pldel="${p.id}" data-tip="Listeyi sil">${icon('trash', 14)}</button></summary>
        <div class="tracks">${ts.map(t => `<div class="trk ${Music.cur === t.id ? 'on' : ''}"><div><b>${esc(t.name)}</b><small>${esc(t.mood)}</small></div><button class="icon-btn" data-plrm="${p.id}|${t.id}" data-tip="Listeden çıkar">${icon('x', 14)}</button></div>`).join('') || '<p class="muted small">Şarkıların yanındaki + ile ekle.</p>'}</div></details>`;
    }).join('') : '<p class="muted">Şarkıların yanındaki <b>+</b> ile kendi çalma listeni oluştur.</p>'}`;
  $$('[data-plplay]', box).forEach(b => b.onclick = e => { e.preventDefault(); const p = S.playlists.find(x => x.id === b.dataset.plplay); if (Music.queueId === p.id && Music.playing) Music.stop(); else Music.playList(p); });
  $$('[data-pldel]', box).forEach(b => b.onclick = e => { e.preventDefault(); if (Music.queueId === b.dataset.pldel) Music.queue = Music.queueId = null; S.playlists = S.playlists.filter(x => x.id !== b.dataset.pldel); save(); renderPlaylists(); });
  $$('[data-plrm]', box).forEach(b => b.onclick = () => { const [pid, tid] = b.dataset.plrm.split('|'); const p = S.playlists.find(x => x.id === pid); if (p) { p.ids = p.ids.filter(x => x !== tid); save(); renderPlaylists(); } });
  hydrate(box);
}
function ostHTML() {
  const ost = S.userTracks.filter(t => t.gameId);
  const by = {}; ost.forEach(t => (by[t.gameId] ||= []).push(t));
  return `<h3>🎮 Oyun müzikleri (OST)</h3><p class="muted small">Kütüphanendeki bir oyunun müziklerini (kendi ses dosyaların) ekle; oyuna göre gruplanır ve çalma listelerinde kullanılabilir.</p>
    ${Object.entries(by).map(([gid, ts]) => { const g = libGame(gid); return `<div class="ost-g"><b>${esc(g ? g.title : 'Silinmiş oyun')}</b>${trackRows(ts.map(t => ({ ...t, mood: 'OST', user: true })))}</div>`; }).join('')}
    <button class="btn ghost" id="ostAdd" ${S.library.length ? '' : 'disabled data-tip="Önce kütüphanene bir oyun ekle"'}>${icon('plus', 16)} OST ekle</button>`;
}
function ostModal() {
  const m = openModal(`<h2>${icon('music', 22)} Oyun müziği ekle</h2><p class="muted">Müziklerini eklemek istediğin oyunu seç, sonra ses dosyalarını (MP3, OGG, FLAC, WAV, M4A) seç.</p>
    <div class="field"><label>Oyun</label><select id="ostGame">${S.library.map(l => `<option value="${l.id}">${esc(l.title)} (${CONSOLES[l.console].short})</option>`).join('')}</select></div>
    <button class="btn primary big" id="ostPick">${icon('folder', 18)} Ses dosyalarını seç</button>`);
  $('#ostPick', m).onclick = async () => {
    const gid = $('#ostGame', m).value;
    const fs = await pickLocal('audio/*', true); if (!fs || !fs.length) return;
    for (const f of fs) { const md = await storeMedia(f); S.userTracks.push({ id: 'ut_' + uid(), name: f.name.replace(/\.[^.]+$/, ''), mid: md.id, gameId: gid }); }
    save(); closeModal(); toast(`🎵 ${fs.length} oyun müziği eklendi`, 'ok'); go('music');
  };
}
function updateMini() {
  const box = $('#miniPlayer'); if (!box) return;
  const t = Music.cur && Music.all().find(x => x.id === Music.cur);
  const show = !!t && current !== 'music';
  box.classList.toggle('hidden', !show);
  if (!show) return;
  $('#mpName').textContent = t.name;
  $('#mpPlay').innerHTML = icon(Music.playing ? 'pause' : 'play', 16);
  box.classList.toggle('on', Music.playing);
}
function initMini() {
  const top = $('#topbar .top-actions'); if (!top || $('#miniPlayer')) return;
  top.insertAdjacentHTML('beforebegin', `<div id="miniPlayer" class="mini-player hidden"><button class="icon-btn" id="mpPrev" data-tip="Önceki şarkı">${icon('prev', 14)}</button><button class="icon-btn" id="mpPlay" data-tip="Çal / duraklat"></button><button class="icon-btn" id="mpNext" data-tip="Sonraki şarkı">${icon('next', 14)}</button><button class="mp-name" id="mpName" data-tip="Müzik sekmesini aç"></button></div>`);
  $('#mpPrev').onclick = () => Music.prev(); $('#mpNext').onclick = () => Music.next(); $('#mpPlay').onclick = () => Music.toggle();
  $('#mpName').onclick = () => go('music');
}

/* ---------- Readability: how dark the panels and cards are over the wallpaper ---------- */
function applyGlass() {
  const g = Math.min(0.97, Math.max(0.4, +S.uiGlass || 0.82));
  document.body.style.setProperty('--glass-pct', Math.round(g * 100) + '%');
  document.body.classList.add('kz-glass');
}

/* ---------- Controller tab: per-game controller profiles ---------- */
VIEW_EXTRAS.pad = v => {
  const tools = $('.pl-tools', v); if (!tools) return;
  tools.insertAdjacentHTML('beforeend', `<div class="panel pl-tool pl-gprof"><h3>🎮 Oyun bazlı kontrol profilleri</h3>
    <p class="muted small">Bir oyun için ayrı tuş düzeni ve ölü bölge kaydet; Kizuna o oyunu başlatırken otomatik uygular (PS1 / PS2, Kizuna’nın kurduğu emülatör).</p>
    <div id="gpBox"></div></div>`);
  renderPadProfiles();
};
function renderPadProfiles() {
  const box = $('#gpBox'); if (!box) return;
  const games = S.library.filter(l => ['ps1', 'ps2'].includes(l.console));
  if (!games.length) { box.innerHTML = '<p class="muted small">Kütüphanende PS1 / PS2 oyunu yok.</p>'; return; }
  const sel = box.dataset.sel && libGame(box.dataset.sel) ? box.dataset.sel : games[0].id;
  const p = gameProfile(sel), dzOn = typeof p.dz === 'number';
  const list = games.filter(l => { const q = gameProfile(l.id); return q.layout || typeof q.dz === 'number'; });
  box.innerHTML = `<div class="field"><label>Oyun</label><select id="gpGame">${games.map(l => `<option value="${l.id}" ${l.id === sel ? 'selected' : ''}>${esc(l.title)} (${CONSOLES[l.console].short})</option>`).join('')}</select></div>
    <div class="field"><label>Tuş düzeni</label><div class="opts">${PF_OPTS.layout.map(([k, l]) => `<button class="opt ${(p.layout || '') === k ? 'on' : ''}" data-gpl="${k}">${l}</button>`).join('')}</div></div>
    <div class="field row"><label>Bu oyuna özel ölü bölge</label><label class="switch"><input type="checkbox" id="gpDzOn" ${dzOn ? 'checked' : ''}><i></i></label></div>
    <div class="field row pl-range"><label>Ölü bölge</label><input type="range" id="gpDz" min="0" max="40" step="1" value="${Math.round((dzOn ? p.dz : 0.1) * 100)}" ${dzOn ? '' : 'disabled'}><output id="gpDzV">%${Math.round((dzOn ? p.dz : 0.1) * 100)}</output></div>
    <div class="pl-rbtns"><button class="btn primary" id="gpSave">${icon('check', 14)} Profili kaydet</button></div>
    ${list.length ? `<h4 class="muted small">Kayıtlı profiller</h4>${list.map(l => `<div class="gp-row"><b>${esc(l.title)}</b><small class="muted">${esc(profileSummary({ layout: gameProfile(l.id).layout, dz: gameProfile(l.id).dz }))}</small><button class="icon-btn" data-gpdel="${l.id}" data-tip="Profili sil">${icon('trash', 14)}</button></div>`).join('')}` : ''}`;
  let layout = p.layout || '';
  $('#gpGame', box).onchange = e => { box.dataset.sel = e.target.value; renderPadProfiles(); };
  $$('[data-gpl]', box).forEach(b => b.onclick = () => { layout = b.dataset.gpl; $$('[data-gpl]', box).forEach(x => x.classList.toggle('on', x === b)); });
  const dz = $('#gpDz', box);
  $('#gpDzOn', box).onchange = e => { dz.disabled = !e.target.checked; };
  dz.oninput = () => { $('#gpDzV', box).textContent = '%' + dz.value; };
  $('#gpSave', box).onclick = () => {
    setGameProfile(sel, { ...gameProfile(sel), layout, dz: $('#gpDzOn', box).checked ? +dz.value / 100 : null });
    toast('✅ Kontrol profili kaydedildi', 'ok'); box.dataset.sel = sel; renderPadProfiles();
  };
  $$('[data-gpdel]', box).forEach(b => b.onclick = () => { const q = { ...gameProfile(b.dataset.gpdel) }; delete q.layout; delete q.dz; setGameProfile(b.dataset.gpdel, q); renderPadProfiles(); });
  hydrate(box);
}

/* ---------- AI tab: cover / metadata matching and the settings assistant ---------- */
VIEW_EXTRAS.ai = v => {
  const clr = $('#aiClear', v); if (!clr) return;
  clr.insertAdjacentHTML('beforebegin', `<div class="ai-tools"><button class="btn sm ghost" id="aiMatch" data-tip="Kütüphanendeki oyunları katalogla eşleştir: kapak, yıl ve tür">🖼️ Kapak eşleştir</button>${MOBILE ? '' : `<button class="btn sm ghost" id="aiTune" data-tip="Bilgisayarına göre önerilen emülatör ve görüntü ayarları">⚙️ Ayar asistanı</button>`}</div>`);
  $('#aiMatch', v).onclick = matchModal;
  const tu = $('#aiTune', v); if (tu) tu.onclick = tuneModal;
};
function matchModal() {
  if (!S.library.length) return toast('Kütüphanen boş — önce bir oyun ekle', 'warn');
  const rows = S.library.map(l => {
    const cur = l.catalogId && GAMES.find(g => g.id === l.catalogId);
    const hit = cur || matchCatalog(l.title, l.console) || matchCatalog(l.path && l.path.split(/[\\/]/).pop(), l.console);
    return { l, hit, isNew: hit && !cur, reg: detectRegion((l.path || '') + ' ' + l.title) };
  });
  const nNew = rows.filter(r => r.isNew).length, nNone = rows.filter(r => !r.hit).length;
  const m = openModal(`<h2>🖼️ Kapak ve bilgi eşleştirme</h2>
    <p class="muted">${esc(I18n.fmt('{0} oyun tarandı · {1} yeni eşleşme · {2} zaten eşleşmiş · {3} katalogda yok (kapakları oyun adıyla aranır).', rows.length, nNew, rows.length - nNew - nNone, nNone))}</p>
    <div class="match-list">${rows.map((r, i) => `<label class="scan-it"><input type="checkbox" data-mi="${i}" ${r.isNew ? 'checked' : 'disabled'}><b>${esc(r.l.title)}</b>
      <span class="${r.hit ? 'ok' : 'muted'}">${r.hit ? `→ ${esc(r.hit.t)} · ${r.hit.y} · ${esc(r.hit.g)}${r.isNew ? '' : ' ✓'}` : 'Eşleşme yok'}</span><small>${CONSOLES[r.l.console].short}${r.reg ? ' · ' + REGION_NAMES[r.reg] : ''}</small></label>`).join('')}</div>
    <div class="field row"><label>Oyun adlarını da katalogdaki adla düzelt</label><label class="switch"><input type="checkbox" id="mRen"><i></i></label></div>
    <div class="row-btns"><button class="btn primary" id="mApply">${icon('check', 16)} Uygula ve kapakları getir</button></div>`, 'wide');
  $('#mApply', m).onclick = () => {
    let n = 0; const ren = $('#mRen', m).checked;
    rows.forEach((r, i) => {
      const c = $(`[data-mi="${i}"]`, m);
      if (r.hit && c && c.checked && !c.disabled) { r.l.catalogId = r.hit.id; n++; }
      if (r.hit && ren && (c.checked || !r.isNew)) r.l.title = r.hit.t;
    });
    save(); closeModal(); requestLibCovers();
    toast(`✅ ${n} oyun eşleştirildi — kapaklar indiriliyor`, 'ok', 4500); log(`Kapak eşleştirme: ${n} oyun`);
    if (current === 'library') go('library');
  };
}
/* Recommendation from the graphics card's name and the CPU / RAM (a rule-of-thumb estimate, stated as such) */
function tuneFor(si) {
  const g = si.gpu || '';
  const tier = /RTX\s*[345]0\d0|RX\s*[679]\d{3}|Arc\s*A7|Arc\s*B\d/i.test(g) ? 3
    : /RTX\s*20\d0|GTX\s*1[06]\d0|RX\s*5\d{2,3}|RX\s*Vega|Arc\s*A[35]/i.test(g) ? 2
      : /Intel|UHD|Iris|Radeon\(TM\) Graphics|Radeon Graphics|Vega \d+ Graphics/i.test(g) ? 1 : 0;
  const scale = ['2x', '2x', '3x', '4x'][tier];
  const cores = si.cores || 0, ram = si.ram || 0;
  return {
    tier, scale,
    tierName: ['bilinmiyor', 'tümleşik ekran kartı', 'orta seviye ekran kartı', 'güçlü ekran kartı'][tier],
    ps3: cores >= 12 && tier >= 2 ? 'Rahat çalışır' : cores >= 6 ? 'Çalışır, ağır oyunlarda zorlanabilir' : 'Zorlanır (en az 6 çekirdek önerilir)',
    ps4: cores >= 8 && ram >= 16e9 && tier >= 2 ? 'Deneysel; birçok oyun açılabilir' : 'Deneysel; bu bilgisayarda çoğu oyun zorlanır',
    ramWarn: ram && ram < 8e9
  };
}
async function tuneModal() {
  if (!api || !api.sysInfo) return toast('Masaüstü uygulamasında çalışır', 'warn');
  const si = await api.sysInfo(), r = tuneFor(si);
  const lbl = v => (PF_OPTS.scale.find(o => o[0] === v) || [])[1] || v;
  const gpuName = (si.gpu || '').replace(/^ANGLE \(([^,]+),\s*/, '').replace(/\s*(Direct3D|D3D|vs_|\().*$/, '').trim() || 'algılanamadı';
  const m = openModal(`<h2>⚙️ Ayar asistanı</h2>
    <div class="sys-box"><div><small class="muted">Ekran kartı</small><b>${esc(gpuName)}</b></div><div><small class="muted">İşlemci</small><b>${esc(si.cpu || '?')} · ${si.cores} iş parçacığı</b></div><div><small class="muted">Bellek</small><b>${Math.round(si.ram / 1e9)} GB</b></div></div>
    <div class="dl-opt best"><div><b>${esc(I18n.fmt('Çözünürlük ölçeği: {0}', I18n.t(lbl(r.scale))))}</b><small>${esc(I18n.fmt('PS1 ve PS2 oyunları için önerilen genel ayar ({0}). Şu anki: {1}.', I18n.t(r.tierName), I18n.t(lbl(S.graphics.scale))))}</small></div><button class="btn primary" id="tnApply">${icon('check', 14)} Uygula</button></div>
    <div class="dl-opt"><div><b>Görüntü filtresi</b><small>PS1 oyunlarında CRT / Scanline filtresi tüplü TV görünümü verir; PS2’de keskin görüntü için Keskinleştirme önerilir. Oyun kartında ⋯ › Oyun Ayarları’ndan oyun bazında seçilir.</small></div></div>
    <div class="dl-opt"><div><b>${esc(I18n.fmt('PS3 (RPCS3): {0}', I18n.t(r.ps3)))}</b><small>RPCS3 işlemci ağırlıklıdır; çekirdek sayısı önemlidir.</small></div></div>
    <div class="dl-opt"><div><b>${esc(I18n.fmt('PS4 (shadPS4): {0}', I18n.t(r.ps4)))}</b><small>shadPS4 henüz deneysel bir emülatördür.</small></div></div>
    ${r.ramWarn ? tipBox('Bu bilgisayarda 8 GB’tan az RAM var: oyun açıkken diğer programları kapatman önerilir.') : ''}
    <p class="muted small">Öneriler ekran kartının adına ve işlemci/bellek bilgisine göre yapılan bir tahmindir; bilgiler bilgisayarından dışarı gönderilmez.</p>`);
  $('#tnApply', m).onclick = () => { S.graphics.scale = r.scale; save(); closeModal(); toast(`✅ Çözünürlük ölçeği ${lbl(r.scale)} yapıldı`, 'ok'); log('Ayar asistanı: ölçek ' + r.scale); };
}

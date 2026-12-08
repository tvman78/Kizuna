'use strict';
/* =====================================================================
   KIZUNA — main application logic
   Made by: Tv Man & FKOAC
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const fold = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');
const pick = a => a[Math.floor(Math.random() * a.length)];
const api = window.kizuna || null;
const loc = () => (typeof S !== 'undefined' && LANGS[S.lang] && LANGS[S.lang].sp) || 'tr-TR';
const fmtDate = ts => new Date(ts).toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' });
const fmtTime = ts => new Date(ts).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
const fmtSize = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };

/* ======================= STATE ======================= */
const DEFAULTS = {
  setupDone: false, tourDone: false, lang: 'tr', theme: 'kizuna', accent: '', year: 2026, font: 'auto', fontSize: 15,
  clickSound: 'soft', keySound: 'soft', sfxVol: 0.6, musicVol: 0.45, musicStyle: 'relax', autoMusic: true,
  profile: { name: '', bio: '', status: 'online', avatar: '', avatarType: '', banner: '', bannerType: '', joined: 0, avatarCrop: null, bannerCrop: null },
  privacy: { hideJoin: false, hideGames: false },
  emulators: { ps1: '', ps2: '', ps3: '', ps4: '' }, gameFolder: '',
  graphics: { scale: '3x', fps: 'high', vsync: true, fullscreen: true },
  account: { email: '' },
  library: [], saved: [], history: [], played: [], visited: [],
  friends: [], requestsIn: [], requestsOut: [], blocked: [], reports: [],
  chats: {}, unread: {}, lastChat: '', aiChat: [], aiWarned: false,
  bg: '', bgType: '', bgDim: 0.55, userTracks: [], rail: true, musicRepeat: 'all',
  micId: '', spkId: '', seenVersion: '', padNav: true, themeSound: true, themeSoundVol: 0.7, padDeadzone: 0.1, padCal: null, padMaps: {},
  gameProfiles: {}, favGames: [], favTracks: [], sessions: [], playlists: [], uiGlass: 0.82
};
function deepMerge(a, b) {
  for (const k in b) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) deepMerge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
let S = (() => { try { return deepMerge(structuredClone(DEFAULTS), JSON.parse(localStorage.getItem('kz_state')) || {}); } catch { return structuredClone(DEFAULTS); } })();
// v1.0.2: the fake demo players are gone — drop anything that pointed at them
(() => {
  const demo = id => /^u\d+$/.test(id);
  ['friends', 'requestsIn', 'requestsOut', 'blocked'].forEach(k => { S[k] = (S[k] || []).filter(id => !demo(id)); });
  for (const k of Object.keys(S.chats || {})) if (demo(k)) delete S.chats[k];
  for (const k of Object.keys(S.unread || {})) if (demo(k)) delete S.unread[k];
  if (demo(S.lastChat || '')) S.lastChat = '';
})();
function save() { try { localStorage.setItem('kz_state', JSON.stringify(S)); } catch { toast('Kaydedilemedi: depolama dolu olabilir', 'err'); } }
function log(text) { S.history.unshift({ t: Date.now(), text }); S.history = S.history.slice(0, 300); save(); }
const T = k => (I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || I18N.tr[k] || k;

/* ======================= MEDIA STORE (IndexedDB) ======================= */
const DB = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('kizuna', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('media');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('media', mode); const q = fn(t.objectStore('media')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { put: (k, v) => tx('readwrite', s => s.put(v, k)), get: k => tx('readonly', s => s.get(k)), del: k => tx('readwrite', s => s.delete(k)) };
})();
const urlCache = {};
async function mediaURL(id) {
  if (!id) return null;
  if (urlCache[id]) return urlCache[id];
  try { const b = await DB.get(id); if (!b) return null; return (urlCache[id] = URL.createObjectURL(b)); } catch { return null; }
}
async function storeMedia(file) { const id = 'm_' + uid(); await DB.put(id, file); return { id, type: file.type || '' }; }
/* Framing (crop) is non-destructive: x/y = focus point in %, z = zoom — works for photos, GIFs and videos alike */
const cropStyle = c => c ? `object-position:${+c.x}% ${+c.y}%;transform:scale(${+c.z || 1});transform-origin:${+c.x}% ${+c.y}%` : '';
const mediaHTML = (url, type, crop) => (type || '').startsWith('video')
  ? `<video src="${url}" autoplay loop muted playsinline style="${cropStyle(crop)}"></video>` : `<img src="${url}" alt="" style="${cropStyle(crop)}">`;
async function hydrate(root = document) {
  for (const el of $$('[data-mid]:not([data-done])', root)) {
    el.dataset.done = '1';
    const url = await mediaURL(el.dataset.mid);
    let crop = null; try { crop = el.dataset.crop ? JSON.parse(el.dataset.crop) : null; } catch {}
    if (url) el.innerHTML = mediaHTML(url, el.dataset.mtype, crop);
  }
}

/* ======================= ICONS ======================= */
const ICONS = {
  wallEye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  wallEyeOff: 'M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7c1.9 0 3.6-.6 5.1-1.5M9.9 9.9a3 3 0 0 0 4.2 4.2',
  speaker: 'M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13', speakerOff: 'M11 5 6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6',
  library: 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l4 1-3 14-4-1z', catalog: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  friends: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7.5M22 21v-1a6 6 0 0 0-4-5.6',
  messages: 'M4 5h16v11H8l-4 4z', ai: 'M12 2l2.4 5.6L20 10l-5.6 2.4L12 18l-2.4-5.6L4 10l5.6-2.4zM19 16l1 2 2 1-2 1-1 2-1-2-2-1 2-1z',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', saved: 'M6 3h12v18l-6-4-6 4z',
  history: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01', search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3',
  pad: 'M6 12h4M8 10v4M15 13h.01M18 11h.01M17.3 5H6.7a4 4 0 0 0-4 3.6l-.6 6A3 3 0 0 0 5 18c1 0 1.9-.5 2.4-1.3L8.5 15h7l1.1 1.7A3 3 0 0 0 22 14.6l-.6-6A4 4 0 0 0 17.3 5z',
  play: 'M7 4l13 8-13 8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', next: 'M5 4l10 8-10 8zM19 5v14', prev: 'M19 20L9 12l10-8zM5 19V5',
  plus: 'M12 5v14M5 12h14', download: 'M12 3v12M7 10l5 5 5-5M4 21h16', x: 'M18 6L6 18M6 6l12 12', send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  block: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM4.9 4.9l14.2 14.2', userplus: 'M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 8v6M23 11h-6',
  clip: 'M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5', poll: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  smile: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01', image: 'M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  sticker: 'M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5zM15 3v6h6', shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  folder: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', check: 'M20 6L9 17l-5-5', user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  micoff: 'M2 2l20 20M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7M17 16.9A7 7 0 0 1 5 12v-2m14 0v2c0 .8-.1 1.5-.4 2.2M12 19v3',
  pencil: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3', trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14', flag: 'M4 22V4h12l-1.5 4L16 12H4', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', speaker: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14'
};
const icon = (n, s = 20) => `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[n] || ''}"/></svg>`;
const CLOUD_PATH = 'M52 92 C22 92 8 72 18 56 C6 40 22 18 46 24 C52 6 84 0 100 16 C112 0 150 0 160 20 C180 8 214 16 214 40 C236 46 238 78 216 86 C210 94 196 94 186 92 Z';
function cloudify(root = document) {
  $$('.cloud:not([data-c])', root).forEach(b => {
    b.dataset.c = 1;
    b.insertAdjacentHTML('afterbegin', `<svg class="cloud-shape" viewBox="0 0 240 100" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke" d="${CLOUD_PATH}"/><path class="cloud-shine" vector-effect="non-scaling-stroke" d="M50 34 C60 20 84 16 96 26"/></svg>`);
  });
}

/* ======================= UI HELPERS ======================= */
function toast(msg, kind = 'info', ms = 3400) {
  const d = document.createElement('div');
  d.className = 'toast ' + kind; d.innerHTML = msg;
  $('#toasts').appendChild(d);
  setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 400); }, ms);
}
function openModal(html, cls = '') {
  const c = $('#modalCard');
  c.className = 'modal-card panel ' + cls;
  c.innerHTML = `<button class="modal-x" data-close aria-label="Kapat">${icon('x')}</button>` + html;
  $('#modal').classList.remove('hidden');
  cloudify(c); hydrate(c);
  return c;
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modalCard').innerHTML = ''; }
function pickLocal(accept, multiple = false) {
  return new Promise(res => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.multiple = multiple;
    inp.onchange = () => res(multiple ? [...inp.files] : (inp.files[0] || null)); inp.click();
  });
}
function openExt(url) { if (api) api.openExternal(url); else window.open(url, '_blank', 'noopener'); }
const tipBox = t => `<div class="tipbox"><span>💡</span><p>${t}</p></div>`;
const hashStr = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
const coverStyle = t => { const h = hashStr(t) % 360; return `background:linear-gradient(150deg,hsl(${h} 70% 34%),hsl(${(h + 50) % 360} 75% 14%) 70%,#000)`; };
function coverInner(t, c) {
  const ini = t.replace(/[^A-Za-z0-9ÇĞİÖŞÜçğıöşü ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return `<span class="cv-ini">${esc(ini)}</span><span class="cv-c c-${c}">${CONSOLES[c].short}</span><span class="cv-slash"></span>`;
}

/* ---------- My avatar ---------- */
function meAvatar(size = 40) {
  if (S.profile.avatar) return `<span class="av" style="--sz:${size}px" data-mid="${S.profile.avatar}" data-mtype="${esc(S.profile.avatarType)}" data-crop="${esc(JSON.stringify(S.profile.avatarCrop || null))}"></span>`;
  const ch = (S.profile.name || '?')[0].toUpperCase();
  return `<span class="av me" style="--sz:${size}px">${esc(ch)}</span>`;
}

/* ======================= APPEARANCE (THEME / YEAR / FONT) ======================= */
function applyAppearance() {
  const b = document.body;
  b.dataset.theme = S.theme;
  b.dataset.era = eraFor(S.year);
  b.style.setProperty('--fs', S.fontSize + 'px');
  if (S.accent) { b.style.setProperty('--accent', S.accent); b.style.setProperty('--accent2', `color-mix(in srgb, ${S.accent} 55%, white)`); }
  else { b.style.removeProperty('--accent'); b.style.removeProperty('--accent2'); }
  if (S.font && S.font !== 'auto') b.style.setProperty('--font', `'${S.font}', 'Segoe UI', sans-serif`);
  else b.style.removeProperty('--font');
  document.documentElement.lang = S.lang;
  document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i18n]').forEach(el => { el.textContent = T(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach(el => { el.placeholder = T(el.dataset.i18nPh); });
  const chip = $('#eraChip'); if (chip) chip.innerHTML = `<b>${S.year}</b> ${ERA_NAMES[eraFor(S.year)]}`;
  ThemeFX.set(S.theme, !!S.bg);
  applyBg(); applyGlass();
  syncThemeSound();
  if (typeof I18n !== 'undefined') I18n.apply();
}

/* ---------- Animated theme scenes ---------- */
const ThemeFX = (() => {
  const SCENES = { japan: paintJapanScene, hawaii: paintHawaiiScene, noir: paintNoirScene, wild: paintWildScene };
  let mode = null, raf = 0, cv = null, g = null, drops = [], splashes = [], boltTimer = 0, embers = [], petals = [], glints = [], gulls = [], last = 0, sceneTimer = 0, gb = null, gm = null, anim = null, frameNo = 0;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches; // the system's "reduce animations" setting
  function size() {
    if (!cv) return;
    const w = innerWidth * Math.min(devicePixelRatio, 1.5), h = innerHeight * Math.min(devicePixelRatio, 1.5);
    for (const el of [cv, gb && gb.canvas, gm && gm.canvas]) if (el) { el.width = w; el.height = h; }
  }
  /* Scenes are painted at the screen's real pixel size (up to 4K) so they stay sharp */
  function paintScene() {
    const base = $('#sceneBase'); if (!base || !SCENES[mode]) return;
    const k = Math.min(Math.max(1, devicePixelRatio), 3840 / innerWidth, 2.5);
    const w = Math.round(innerWidth * k), h = Math.round(innerHeight * k);
    if (base.width === w && base.height === h) { drawAnim(performance.now() / 1000, true); return; }
    const sky = $('#sceneSky'), front = $('#sceneFront');
    for (const el of [base, sky, front]) if (el) { el.width = w; el.height = h; }
    anim = SCENES[mode](base, { sky, front }) || null;
    drawAnim(performance.now() / 1000, true);
  }
  /* Moving parts: clouds behind the buildings, boats behind the beach, palms and cars on top */
  function drawAnim(t, force) {
    if (!anim || !g) return;
    const W = cv.width, H = cv.height; frameNo++;
    if (gb && (force || frameNo % 2 === 0)) { gb.setTransform(1, 0, 0, 1, 0, 0); gb.clearRect(0, 0, W, H); kzDrawDrift(gb, W, H, anim.clouds, t); }
    if (mode === 'hawaii') {
      gm.setTransform(1, 0, 0, 1, 0, 0); gm.clearRect(0, 0, W, H); kzDrawSea(gm, W, H, anim.sea, t); kzDrawFoam(gm, W, H, t); kzDrawShips(gm, W, H, anim.ships, t);
      kzDrawFronds(g, W, H, anim.fronds, t);
    } else if (mode === 'japan') {
      gm.setTransform(1, 0, 0, 1, 0, 0); gm.clearRect(0, 0, W, H); kzDrawBoat(gm, W, H, anim.boat, t);
      kzDrawTufts(g, W, H, anim.tufts, t); kzDrawSakura(g, W, H, anim, t);
    } else if (mode === 'wild') kzDrawHelis(g, W, H, anim.helis, t);
    else if (mode === 'noir') kzDrawCars(g, W, H, anim.cars, t);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  }
  const newGlints = (n, x, w, y, h) => Array.from({ length: n }, () => ({ x: x + Math.random() * w, y: y + Math.random() * h, w: 6 + Math.random() * 22, p: Math.random() * 6.28, s: .5 + Math.random() * 1.2 }));
  const newGull = init => ({ x: init ? Math.random() : -.06, y: .08 + Math.random() * .3, v: .008 + Math.random() * .012, p: Math.random() * 6.28, r: 5 + Math.random() * 6 });
  function start(m) {
    stop(); mode = m;
    const host = $('#fx'); if (!host) return;
    const base = '<canvas id="sceneBase"></canvas>';
    host.innerHTML = m === 'noir' ? `<div class="noir-scene"><canvas id="sceneSky"></canvas><canvas id="fxBack"></canvas>${base}</div><canvas id="fxCanvas"></canvas><div class="bolt" id="bolt"></div>`
      : m === 'wild' ? `<div class="wild-scene">${base}</div><canvas id="fxCanvas"></canvas>`
      : m === 'hawaii' ? `<canvas id="sceneSky"></canvas><canvas id="fxBack"></canvas>${base}<canvas id="fxMid"></canvas><canvas id="sceneFront"></canvas><canvas id="fxCanvas"></canvas>`
      : `${base}<canvas id="fxMid"></canvas><canvas id="sceneFront"></canvas><canvas id="fxCanvas"></canvas>`;
    cv = $('#fxCanvas'); g = cv.getContext('2d');
    const back = $('#fxBack'), mid = $('#fxMid');
    gb = back ? back.getContext('2d') : null; gm = mid ? mid.getContext('2d') : null;
    size();
    paintScene();
    if (reduce()) return; // the painting stays, only the animation is skipped
    if (m === 'japan') {
      petals = Array.from({ length: MOBILE ? 26 : 58 }, () => newPetal(true));
      glints = newGlints(MOBILE ? 18 : 42, 1040, 680, 668, 230);
    } else if (m === 'hawaii') {
      glints = newGlints(MOBILE ? 24 : 60, 540, 360, 604, 220);
      gulls = Array.from({ length: 7 }, () => newGull(true));
    } else if (m === 'noir') { drops = Array.from({ length: 520 }, () => newDrop(true)); scheduleBolt(); }
    else embers = Array.from({ length: 70 }, () => newEmber(true));
    last = performance.now(); raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0; clearTimeout(boltTimer); clearTimeout(sceneTimer); mode = null; drops = []; splashes = []; embers = []; petals = []; glints = []; gulls = [];
    const host = $('#fx'); if (host) host.innerHTML = '';
    cv = g = gb = gm = anim = null;
  }
  const newDrop = init => { const z = Math.random(); return { x: Math.random() * 1.2 - 0.1, y: init ? Math.random() : -0.05 - Math.random() * 0.2, z, len: 0.012 + z * 0.03, v: 0.9 + z * 1.4 }; };
  const newEmber = init => ({ x: Math.random(), y: init ? Math.random() : 1.05, r: 0.6 + Math.random() * 2.2, v: 0.02 + Math.random() * 0.06, w: Math.random() * 6.28, a: 0.3 + Math.random() * 0.6 });
  const newPetal = init => ({ x: Math.random() * 1.15 - .05, y: init ? Math.random() : -.04 - Math.random() * .12, r: 2.6 + Math.random() * 3.6, v: .022 + Math.random() * .04, d: .012 + Math.random() * .026, w: Math.random() * 6.28, sw: .7 + Math.random() * 1.1, a: Math.random() * 6.28, spin: (Math.random() < .5 ? -1 : 1) * (.6 + Math.random() * 1.6), c: ['#ffd9e3', '#fbbfd0', '#fff1f5', '#f4a9c0'][Math.floor(Math.random() * 4)] });
  function drawGlints(t, W, H, col) { // sunlight sparkling on the water
    const px = W / innerWidth, v = jpView(W, H), now = t / 1000;
    g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = px;
    for (const l of glints) {
      const a = Math.pow(Math.max(0, Math.sin(now * l.s + l.p)), 3) * .55; if (a < .03) continue;
      const x = v.ox + l.x * v.s, y = v.oy + l.y * v.s, w = l.w * v.s;
      g.globalAlpha = a; g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y); g.stroke();
    }
    g.globalAlpha = 1;
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || !g) return;
    const dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t;
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    drawAnim(t / 1000);
    if (mode === 'noir') {
      g.lineCap = 'round';
      for (const d of drops) {
        d.y += d.v * dt; d.x -= 0.08 * d.v * dt;
        if (d.y > 0.82 + d.z * 0.18) { if (d.z > 0.55 && splashes.length < 160) splashes.push({ x: d.x, y: d.y, r: 0, a: 0.5 }); Object.assign(d, newDrop(false)); continue; }
        g.strokeStyle = `rgba(190,205,225,${0.08 + d.z * 0.32})`; g.lineWidth = (0.6 + d.z * 1.3) * (W / innerWidth);
        g.beginPath(); g.moveTo(d.x * W, d.y * H); g.lineTo((d.x + d.len * 0.25) * W, (d.y - d.len) * H); g.stroke();
      }
      for (let i = splashes.length - 1; i >= 0; i--) {
        const s = splashes[i]; s.r += dt * 26; s.a -= dt * 1.4;
        if (s.a <= 0) { splashes.splice(i, 1); continue; }
        g.strokeStyle = `rgba(200,215,235,${s.a * 0.5})`; g.lineWidth = 1;
        g.beginPath(); g.ellipse(s.x * W, s.y * H, s.r * (W / innerWidth), s.r * 0.28 * (W / innerWidth), 0, 0, Math.PI * 2); g.stroke();
      }
    } else if (mode === 'wild') {
      for (const e of embers) {
        e.y -= e.v * dt; e.w += dt * 2; const x = e.x + Math.sin(e.w) * 0.004;
        if (e.y < -0.05) Object.assign(e, newEmber(false));
        g.fillStyle = `rgba(255,${120 + Math.floor(e.a * 90)},40,${e.a * (0.4 + 0.6 * Math.abs(Math.sin(e.w)))})`;
        g.beginPath(); g.arc(x * W, e.y * H, e.r * (W / innerWidth), 0, Math.PI * 2); g.fill();
      }
    } else if (mode === 'hawaii') {
      const px = W / innerWidth;
      drawGlints(t, W, H, '#fff0b8');
      g.strokeStyle = '#2b1248'; g.lineCap = 'round'; g.lineWidth = 1.5 * px;
      for (const b of gulls) { // seagulls gliding across the sunset
        b.x += b.v * dt; b.p += dt * 3.2; if (b.x > 1.06) Object.assign(b, newGull(false));
        const x = b.x * W, y = b.y * H, r = b.r * px, f = Math.sin(b.p) * r * .42;
        g.beginPath(); g.moveTo(x - r, y - f); g.quadraticCurveTo(x - r * .42, y - r * .46 - f * .3, x, y); g.quadraticCurveTo(x + r * .42, y - r * .46 - f * .3, x + r, y - f); g.stroke();
      }
    } else if (mode === 'japan') {
      const px = W / innerWidth;
      drawGlints(t, W, H, '#fff4dc');
      for (const p of petals) {
        p.y += p.v * dt; p.w += p.sw * dt; p.a += p.spin * dt; p.x += (p.d + Math.sin(p.w) * .018) * dt;
        if (p.y > 1.04 || p.x > 1.08) Object.assign(p, newPetal(false));
        const r = p.r * px;
        g.save(); g.translate(p.x * W, p.y * H); g.rotate(p.a); g.scale(1, .32 + Math.abs(Math.sin(p.w)) * .68);
        g.fillStyle = p.c; g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(-r * .2, -r * .95, r, -r * .12); g.lineTo(r * .68, 0); g.lineTo(r, r * .12); g.quadraticCurveTo(-r * .2, r * .95, -r, 0); g.fill(); g.restore();
      }
    }
  }
  function scheduleBolt() {
    boltTimer = setTimeout(() => {
      if (mode !== 'noir') return;
      const b = $('#bolt'), scene = $('.noir-scene');
      if (b && !document.hidden) {
        b.innerHTML = boltSVG(); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
        ThemeSound.thunder();
        if (scene) { scene.classList.remove('lit'); void scene.offsetWidth; scene.classList.add('lit'); }
        if (Math.random() < 0.45) setTimeout(() => { if (b.isConnected) { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); } }, 180);
      }
      scheduleBolt();
    }, 5000 + Math.random() * 11000);
  }
  function boltSVG() {
    let x = 20 + Math.random() * 60, y = 0, d = `M${x} 0`;
    while (y < 46) { y += 3 + Math.random() * 6; x += (Math.random() - 0.5) * 9; d += ` L${x.toFixed(1)} ${y.toFixed(1)}`; }
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="#eef4ff" stroke-width=".7"/><path d="${d}" fill="none" stroke="#9fc0ff" stroke-width="2.4" opacity=".35"/></svg>`;
  }
  addEventListener('resize', () => { size(); if (mode) { clearTimeout(sceneTimer); sceneTimer = setTimeout(paintScene, 180); } });
  /* userBg: the user's own photo / GIF / video is the wallpaper → the painted scene (opaque) is not drawn over it */
  return { set(theme, userBg) { const m = SCENES[theme] && !userBg ? theme : null; if (m === mode) return; if (m) start(m); else stop(); } };
})();
/* ---------- Theme ambience: on/off button in the top bar + switch and volume in Settings › Tema ---------- */
const AMB_THEMES = ['japan', 'hawaii', 'noir', 'wild'];
function syncThemeSound() {
  const has = AMB_THEMES.includes(S.theme);
  ThemeSound.set(has ? S.theme : null, S.themeSound, S.themeSoundVol);
  const b = $('#ambBtn');
  if (b) { b.classList.toggle('hidden', !has); b.classList.toggle('on', has && S.themeSound); b.innerHTML = icon(S.themeSound ? 'speaker' : 'speakerOff'); }
  renderAmbBox();
}
function toggleThemeSound() {
  S.themeSound = !S.themeSound; save(); syncThemeSound();
  toast(S.themeSound ? '🔊 Tema sesleri açık' : '🔇 Tema sesleri kapalı', 'ok');
}
function renderAmbBox() {
  const box = $('#ambBox'); if (!box) return;
  if (!AMB_THEMES.includes(S.theme)) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="field row"><label>Tema sesleri</label><label class="switch"><input type="checkbox" id="ambOn" ${S.themeSound ? 'checked' : ''}><i></i></label></div>
  <div class="field row"><label>Tema ses seviyesi</label><input type="range" id="ambVol" min="0" max="100" value="${Math.round(S.themeSoundVol * 100)}" ${S.themeSound ? '' : 'disabled'}></div>`;
  $('#ambOn', box).onchange = () => toggleThemeSound();
  const vol = $('#ambVol', box);
  vol.oninput = () => { S.themeSoundVol = vol.value / 100; ThemeSound.set(S.theme, S.themeSound, S.themeSoundVol); };
  vol.onchange = () => save();
}
async function applyBg() {
  const el = $('#bgMedia');
  const none = () => { el.innerHTML = ''; el.classList.remove('on'); document.body.classList.remove('has-bg'); ThemeFX.set(S.theme, false); };
  if (!S.bg) return none();
  const want = S.bg, url = await mediaURL(want);
  if (want !== S.bg) return; // a newer pick arrived meanwhile
  if (!url) return none();
  el.innerHTML = mediaHTML(url, S.bgType) + `<i style="opacity:${S.bgDim}"></i>`;
  el.classList.add('on'); document.body.classList.add('has-bg');
  ThemeFX.set(S.theme, true);
  const vid = el.querySelector('video'); if (vid && GameMode.on) { vid.dataset.gmPaused = '1'; vid.pause(); }
}
function setYear(y) {
  y = Math.round(+y);
  if (!(y >= 1900 && y <= 3000)) return;
  const before = eraFor(S.year);
  S.year = y; save(); applyAppearance();
  if (eraFor(y) !== before) { document.body.classList.add('era-flash'); setTimeout(() => document.body.classList.remove('era-flash'), 700); }
  $$('.era-name').forEach(e => { e.textContent = ERA_NAMES[eraFor(y)]; });
  $$('.yearIn').forEach(e => { if (+e.value !== y) e.value = y; });
}
function setTheme(id) { S.theme = id; S.accent = ''; save(); applyAppearance(); }

function themeTilesHTML() {
  return `<div class="theme-grid">${THEMES.map(t => `<button class="theme-tile ${S.theme === t.id ? 'on' : ''} tt-${t.id}" data-theme-id="${t.id}">
    <span class="tt-sw">${t.sw.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${t.name}</b><small>${t.sub}</small></button>`).join('')}</div>`;
}
function bindThemeTiles(root, after) {
  $$('[data-theme-id]', root).forEach(b => b.onclick = () => { setTheme(b.dataset.themeId); $$('[data-theme-id]', root).forEach(x => x.classList.toggle('on', x === b)); after && after(); });
}
function yearHTML() {
  return `<div class="year-ctl"><label>Arayüz yılı</label>
  <div class="year-row"><input type="number" class="yearIn" min="1900" max="3000" value="${S.year}"><input type="range" class="yearRange" min="1950" max="2200" value="${Math.min(2200, Math.max(1950, S.year))}"><span class="era-name">${ERA_NAMES[eraFor(S.year)]}</span></div>
  <div class="chips">${ERA_QUICK.map(y => `<button class="chip" data-year="${y}">${y}</button>`).join('')}</div></div>`;
}
function bindYear(root) {
  $$('.yearIn', root).forEach(i => i.addEventListener('input', () => { if (String(i.value).length >= 4) setYear(i.value); }));
  $$('.yearRange', root).forEach(r => r.addEventListener('input', () => setYear(r.value)));
  $$('[data-year]', root).forEach(c => c.onclick = () => { setYear(c.dataset.year); $$('.yearRange', root).forEach(r => r.value = c.dataset.year); });
}

/* ======================= STARTUP ======================= */
document.addEventListener('DOMContentLoaded', boot);
async function boot() {
  $('#introLogo').innerHTML = logoSVG(170, 'in');
  $('#railLogo').innerHTML = logoSVG(44, 'rl');
  $('#obLogo').innerHTML = logoSVG(46, 'ob');
  $('#wzLogo').innerHTML = logoSVG(40, 'wz');
  $('#voiceBtn').innerHTML = icon('mic');
  $('#padBtn').innerHTML = icon('pad');
  $('#musicBtn').innerHTML = icon('music');
  $('.s-ic').innerHTML = icon('search', 18);
  cloudify();
  applyAppearance();
  bindGlobal();
  setAppIcon();
  AudioEngine.setSfxVol(S.sfxVol);

  const pre = localStorage.getItem('kz_preban');
  if (pre) { let lv = 'mild'; try { lv = JSON.parse(pre).level || 'mild'; } catch {} await readBanRecord(); return applyBan('Kizuna AI uyarısına rağmen uygunsuz kelimeler yazmaya devam ettin ve ban sayacından kaçmaya çalıştın.', lv); }
  const b = await getBan();
  if (b) return showBan(b);
  bindUpdateEvents(); bindEmuEvents(); bindCovers(); Pad.init(); bindDevices();
  if (!S.setupDone) showIntro(); else { showApp(false); setTimeout(checkWhatsNew, 1200); }
  // v1.0.5: friends & messages were removed — no server connection at startup
}
/* ---------- What's new: shown once after every update + from the news button on the right edge ---------- */
const APP_VERSION = CHANGELOG[0].v;
function checkWhatsNew() {
  const seen = S.seenVersion;
  if (!seen) { S.seenVersion = APP_VERSION; save(); return; } // fresh install: no "what's new"
  if (seen !== APP_VERSION) showWhatsNew(seen);
}
function showWhatsNew(since) {
  const newer = CHANGELOG.filter(c => !since || cmpVer(c.v, since) > 0);
  const list = newer.length ? newer : CHANGELOG.slice(0, 1);
  openModal(`<div class="wn"><div class="wn-head">${logoSVG(56, 'wn')}<div><small>Güncelleme tamamlandı</small><h2>Kizuna v${esc(list[0].v)} — ${esc(list[0].title)}</h2></div></div>
    ${list.map(c => `${list.length > 1 ? `<h3 class="wn-ver">v${esc(c.v)} · ${esc(c.title)}</h3>` : ''}<div class="wn-list">${c.items.map(([i, t, d]) => `<div class="wn-it"><span>${i}</span><div><b>${esc(t)}</b><p>${esc(d)}</p></div></div>`).join('')}</div>`).join('')}
    <p class="wn-thanks">💚 Bizim için vaktinizi ayırdığınız için teşekkür ederiz.<br><span class="makers">Tv Man &amp; FKOAC</span></p>
    <div class="row-btns center"><button class="btn primary big" data-close>Harika, devam et ›</button></div></div>`, 'wide wn-card');
  S.seenVersion = APP_VERSION; save();
  const nb = $('#newsBtn'); if (nb) nb.classList.remove('has-new');
}
function cmpVer(a, b) { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; }
function setAppIcon() {
  if (!api) return;
  const img = new Image();
  img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d').drawImage(img, 0, 0, 512, 512); api.setIcon(c.toDataURL('image/png')); };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(logoSVG(512, 'ico'));
}
function showScreen(id) {
  ['intro', 'onboard', 'wizard', 'ban'].forEach(s => $('#' + s).classList.toggle('hidden', s !== id));
  $('#app').classList.toggle('hidden', id !== 'app');
  syncWallBtn();
}

/* ---------- Global events: sounds, tooltips, shortcuts ---------- */
let tipEl = null;
function bindGlobal() {
  document.addEventListener('pointerdown', e => {
    if (document.body.classList.contains('banned')) return;
    if (e.target.closest('button, a, .clickable, select, input[type=checkbox], input[type=range], .gcard, .ucard')) AudioEngine.click(S.clickSound);
  }, true);
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea') && (e.key.length <= 2 || ['Backspace', 'Enter', ' ', 'Delete', 'Tab'].includes(e.key))) AudioEngine.key(S.keySound);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !$('#app').classList.contains('hidden')) { e.preventDefault(); $('#search').focus(); }
    if (e.key === 'Escape') { if (document.body.classList.contains('wall-view')) setWallView(false); closeModal(); $('#searchRes').classList.add('hidden'); }
  });
  document.addEventListener('mouseover', e => {
    const el = e.target.closest('[data-tip]');
    if (!el) { if (tipEl) { tipEl = null; $('#tip').classList.remove('on'); } return; }
    if (el === tipEl) return;
    tipEl = el; showTip(el);
  });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
  window.addEventListener('resize', () => { if (!$('#tour').classList.contains('hidden')) placeTour(); });
  window.addEventListener('gamepadconnected', e => { $('#padBtn').classList.add('on'); toast(`🎮 Kontrolcü bağlandı: <b>${esc(e.gamepad.id)}</b> — artık Kizuna’yı kolunla gezebilirsin (A: seç, B: geri, LB/RB: bölümler)`, 'ok', 5000); log('Kontrolcü bağlandı: ' + e.gamepad.id); Pad.start(); });
  window.addEventListener('gamepaddisconnected', () => { $('#padBtn').classList.remove('on'); toast('🎮 Kontrolcü bağlantısı kesildi', 'warn'); });
}
function showTip(el) {
  const tip = $('#tip'); tip.textContent = el.dataset.tip; tip.classList.add('on');
  const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2, y = r.bottom + 10;
  if (el.closest('#rail')) { x = r.right + 12; y = r.top + r.height / 2 - th / 2; }
  if (y + th > innerHeight - 8) y = r.top - th - 10;
  tip.style.left = Math.max(8, Math.min(innerWidth - tw - 8, x)) + 'px';
  tip.style.top = Math.max(8, y) + 'px';
}

/* ======================= INTRO + FEATURE SLIDER ======================= */
let slI = 0, slTimer = null;
function showIntro() {
  showScreen('intro');
  $('#slTrack').innerHTML = FEATURES.map(f => `<article class="sl-card panel"><div class="sl-ic">${f.i}</div><h3>${f.t}</h3><p>${f.d}</p></article>`).join('');
  $('#slDots').innerHTML = FEATURES.map((_, i) => `<i data-i="${i}"></i>`).join('');
  const go_ = i => { slI = (i + FEATURES.length) % FEATURES.length; $('#slTrack').style.transform = `translateX(calc(${-slI} * (var(--slw) + 18px)))`; $$('#slDots i').forEach((d, j) => d.classList.toggle('on', j === slI)); };
  $('#slPrev').onclick = () => { go_(slI - 1); restart(); };
  $('#slNext').onclick = () => { go_(slI + 1); restart(); };
  $$('#slDots i').forEach(d => d.onclick = () => { go_(+d.dataset.i); restart(); });
  const restart = () => { clearInterval(slTimer); slTimer = setInterval(() => go_(slI + 1), 4200); };
  go_(0); restart();
  $('#introStart').onclick = () => { clearInterval(slTimer); AudioEngine.ensure(); if (S.autoMusic && !Music.playing) Music.play('sakura'); showOnboard(); };
  if (S.autoMusic) setTimeout(() => Music.play('sakura'), 900);
}

/* ======================= USER ONBOARDING (TUTORIAL) ======================= */
let obI = 0;
const OB = [
  {
    title: 'Arayüzü tanı', render(b) {
      b.innerHTML = `<h2>Kizuna'ya alışalım ⚔️</h2>
      <p class="muted">Birkaç adımda arayüzü tanıyacak, temel özellikleri öğrenecek ve Kizuna'yı kendi zevkine göre ayarlayacaksın. Okumak istemezsen sağdaki <b>Geç</b> bulutuna bas.</p>
      <div class="ob-map">
        <div class="m-rail"><i></i>${['Kütüphane', 'Oyunlar', 'Yapay Zeka', 'Müzik', 'Kaydedilenler', 'Geçmiş', 'Ayarlar', 'Yardım'].map(x => `<span>${x}</span>`).join('')}</div>
        <div class="m-main"><div class="m-top"><span class="m-search">🔍 Arama çubuğu</span><span>🎙️</span><span>🎮</span><span>🎵</span><span class="m-me">👤 Profil</span></div>
        <div class="m-grid">${Array.from({ length: 8 }, () => '<i></i>').join('')}</div><div class="m-foot">Yapımcılar: Tv Man &amp; FKOAC</div></div>
      </div>
      <ul class="ob-list"><li><b>Sol ray</b> — tüm bölümler. Ray genişletilip daraltılabilir.</li><li><b>Üst çubuk</b> — oyun arama, sesli komut, kontrolcü, müzik ve profilin.</li><li><b>Orta alan</b> — oyunlar, kütüphanen ve ayarların.</li></ul>`;
    }
  },
  {
    title: 'Dil', render(b) {
      b.innerHTML = `<h2>Dilini seç 🌍</h2><p class="muted">Menüler seçtiğin dilde görünür; sesli komutlar da bu dili dinler.</p>
      <div class="lang-grid">${Object.entries(LANGS).map(([k, l]) => `<button class="lang-btn ${S.lang === k ? 'on' : ''}" data-lang="${k}"><span>${l.flag}</span>${l.name}</button>`).join('')}</div>`;
      $$('[data-lang]', b).forEach(x => x.onclick = () => { S.lang = x.dataset.lang; save(); applyAppearance(); renderOb(); });
    }
  },
  {
    title: 'Tarzın', render(b) {
      b.innerHTML = `<h2>Tarzını seç 🎨</h2><p class="muted">Bir tema seç ve istersen bir yıl yaz — arayüz o yılın ruhuna bürünür. <b>1960</b> yaz 60'lara dön, <b>2077</b> yaz geleceğe ışınlan.</p>
      ${themeTilesHTML()}<div class="year-box">${yearHTML()}</div>`;
      bindThemeTiles(b); bindYear(b);
    }
  },
  {
    title: 'Ses & müzik', render(b) {
      const opt = (n, cur, list) => list.map(([v, l]) => `<button class="opt ${cur === v ? 'on' : ''}" data-${n}="${v}">${l}</button>`).join('');
      b.innerHTML = `<h2>Sesler & müzik 🎧</h2><p class="muted">Seçtiğin an duyarsın. Hepsini daha sonra Ayarlar'dan değiştirebilirsin.</p>
      <div class="field"><label>Fare tıklama sesi</label><div class="opts">${opt('click', S.clickSound, CLICK_OPTS)}</div></div>
      <div class="field"><label>Klavye sesi</label><div class="opts">${opt('key', S.keySound, KEY_OPTS)}</div><input class="try" placeholder="Klavye sesini denemek için buraya yaz..."></div>
      <div class="field"><label>Kizuna müziği</label><div class="opts">${opt('mus', S.autoMusic ? S.musicStyle : 'off', [['relax', '🌸 Rahatlatıcı'], ['rock', '🎸 Rock / Aksiyon'], ['drama', '🎻 Dram'], ['mix', '🔀 Karışık'], ['off', '🔇 Kapalı']])}</div></div>`;
      $$('[data-click]', b).forEach(x => x.onclick = () => { S.clickSound = x.dataset.click; save(); AudioEngine.click(S.clickSound); renderOb(); });
      $$('[data-key]', b).forEach(x => x.onclick = () => { S.keySound = x.dataset.key; save(); AudioEngine.key(S.keySound); renderOb(); });
      $$('[data-mus]', b).forEach(x => x.onclick = () => {
        const v = x.dataset.mus;
        if (v === 'off') { S.autoMusic = false; Music.stop(); } else { S.autoMusic = true; S.musicStyle = v; Music.play(Music.defaultId()); }
        save(); renderOb();
      });
    }
  },
  {
    title: 'Profil', render(b) {
      b.innerHTML = `<h2>Profilini oluştur 👤</h2><p class="muted">Profil resmi olarak normal fotoğraf, GIF veya video ekleyebilirsin.</p>
      <div class="pf-setup"><div class="pf-av-wrap"><div id="obAv">${meAvatar(130)}</div><button class="btn sm ghost" id="obAvBtn">📷 Fotoğraf / GIF / Video</button></div>
      <div class="pf-fields"><div class="field"><label>Kullanıcı adı</label><input id="obName" maxlength="20" value="${esc(S.profile.name)}" placeholder="ör. KatanaUstası"></div>
      <div class="field"><label>Hakkımda</label><textarea id="obBio" maxlength="160" rows="3" placeholder="Kendini birkaç kelimeyle anlat...">${esc(S.profile.bio)}</textarea></div>
      <p class="muted small">Profilini oluşturduğun tarih profilinde görünür; istersen Ayarlar › Gizlilik'ten gizleyebilirsin.</p></div></div>`;
      hydrate(b);
      $('#obName').oninput = e => { S.profile.name = e.target.value.trim(); };
      $('#obBio').oninput = e => { S.profile.bio = e.target.value; };
      $('#obAvBtn').onclick = async () => {
        const f = await pickLocal('image/*,video/*'); if (!f) return;
        if (f.size > 80e6) return toast('Dosya çok büyük (en fazla 80 MB)', 'err');
        const m = await storeMedia(f); S.profile.avatar = m.id; S.profile.avatarType = m.type; save();
        $('#obAv').innerHTML = meAvatar(130); hydrate($('#obAv'));
      };
    },
    validate() {
      const n = S.profile.name;
      if (!n || n.length < 3) { toast('Kullanıcı adı en az 3 karakter olmalı', 'warn'); return false; }
      if (hasProfanity(n) || hasProfanity(S.profile.bio)) { toast('Kullanıcı adı ve hakkımda kısmında uygunsuz kelime olamaz', 'err'); return false; }
      return true;
    }
  }
];
function showOnboard() { showScreen('onboard'); obI = 0; renderOb(); }
function renderOb() {
  const st = OB[obI];
  $('#obLabel').innerHTML = `<small>Kullanıcı Alıştırma · Adım ${obI + 1}/${OB.length}</small><b>${st.title}</b>`;
  $('#obBar').style.width = ((obI + 1) / OB.length * 100) + '%';
  const body = $('#obBody'); body.classList.remove('in'); void body.offsetWidth; body.classList.add('in');
  st.render(body); cloudify(body);
  $('#obDots').innerHTML = OB.map((_, i) => `<i class="${i === obI ? 'on' : i < obI ? 'done' : ''}"></i>`).join('');
  $('#obNext span').textContent = obI === OB.length - 1 ? T('finish') + ' ✓' : T('next') + ' ›';
  $('#obSkip span').textContent = T('skip') + ' »';
}
$('#obNext').onclick = () => {
  const st = OB[obI];
  if (st.validate && !st.validate()) return;
  save();
  if (obI < OB.length - 1) { obI++; renderOb(); } else finishOb();
};
$('#obSkip').onclick = () => {
  if (obI < OB.length - 1) { obI = OB.length - 1; renderOb(); toast('Öğretici geçildi — sadece profilini oluştur.'); return; }
  if (!S.profile.name || S.profile.name.length < 3) S.profile.name = 'Oyuncu' + Math.floor(1000 + Math.random() * 9000);
  finishOb();
};
function finishOb() { if (!S.profile.joined) S.profile.joined = Date.now(); save(); showWizard(); }

/* ======================= SETUP WIZARD ======================= */
let wzI = 0;
const WZ = [
  { t: 'Oyun Klasörü', r: renderWzFolder },
  { t: 'Emülatörler', r(b) { b.innerHTML = `<h2>Emülatörler</h2><p class="muted">Kizuna oyunları resmi, açık kaynak ve güvenli emülatörlerle çalıştırır. <b>Kizuna’ya kur</b>’a bas — emülatör resmi kaynağından indirilip uygulamanın içine kurulur, hiçbir siteye gitmene gerek yok.</p><div class="emu-list" id="wzEmu">${emuRowsHTML()}</div>${tipBox('PS1 ve PS2 için BIOS dosyasını kendi konsolundan almalısın; “BIOS klasörü” ile açılan klasöre kopyalaman yeterli. PS3 sistem yazılımı RPCS3’ün içinden yüklenir.')}`; bindEmuRows(b, () => renderWz()); } },
  { t: 'Grafik', r(b) { b.innerHTML = `<h2>Grafik ayarları</h2><p class="muted">Oyunları nasıl başlatmak istediğini seç.</p>${graphicsHTML()}${tipBox('Yüksek FPS Modu ve tam ekran tercihin oyun başlatılırken emülatöre iletilir. Çözünürlük ölçeği her emülatörün kendi grafik menüsünden de ince ayarlanabilir.')}`; bindKeys(b); } },
  {
    t: 'Bitir', r(b) {
      const ok = v => v ? `<b class="ok">✓</b>` : `<b class="muted">—</b>`;
      const emus = Object.values(S.emulators).filter(Boolean).length;
      b.innerHTML = `<h2>Her şey hazır! 🎉</h2><p class="muted">Özet:</p>
      <ul class="sum"><li>${ok(1)} Profil: <b>${esc(S.profile.name)}</b></li><li>${ok(1)} Tema: <b>${THEMES.find(t => t.id === S.theme).name}</b> · Yıl: <b>${S.year}</b></li>
      <li>${ok(S.gameFolder)} Oyun klasörü: ${esc(S.gameFolder || 'daha sonra')}</li><li>${ok(emus)} Kurulu emülatör: ${emus}/4</li>
      <li>${ok(1)} Grafik: <b>${esc(S.graphics.scale)}</b> · ${S.graphics.fullscreen ? 'Tam ekran' : 'Pencere'}</li></ul>
      <p>Bitir'e bastığında sana kısa bir <b>ürün turu</b> göstereceğim. 🗺️</p>`;
    }
  }
];
if (window.KZ_MOBILE) WZ.splice(0, 1); // phones have no game folder to scan
function showWizard() { showScreen('wizard'); wzI = 0; renderWz(); }
function renderWz() {
  $('#wzSteps').innerHTML = WZ.map((s, i) => `<li class="${i === wzI ? 'on' : i < wzI ? 'done' : ''}"><span>${i < wzI ? '✓' : i + 1}</span>${s.t}</li>`).join('');
  const b = $('#wzBody'); b.classList.remove('in'); void b.offsetWidth; b.classList.add('in');
  WZ[wzI].r(b);
  $('#wzBack').style.visibility = wzI ? 'visible' : 'hidden';
  $('#wzNext').textContent = wzI === WZ.length - 1 ? T('finish') + ' ✓' : 'İleri ›';
}
$('#wzBack').onclick = () => { if (wzI) { wzI--; renderWz(); } };
$('#wzNext').onclick = () => { if (wzI < WZ.length - 1) { wzI++; renderWz(); } else finishSetup(); };
$('#wzLater').onclick = () => finishSetup();
function renderWzFolder(b) {
  b.innerHTML = `<h2>Oyun klasörünü seç</h2><p class="muted">Kendi oyun yedeklerini (ISO, CUE/BIN, CHD, PBP, EBOOT.BIN) tuttuğun klasörü seç. Kizuna klasörü tarar ve bulduğu oyunları kütüphanene ekler.</p>
  <div class="path-row"><code>${esc(S.gameFolder || 'Seçilmedi')}</code><button class="btn ghost" id="wzPick">${icon('folder', 16)} Klasör seç</button><button class="btn primary" id="wzScan" ${S.gameFolder ? '' : 'disabled'}>${icon('search', 16)} Tara</button></div>
  <div id="wzScanRes"></div>${tipBox('Bu adımı şimdi atlayabilirsin; daha sonra Kütüphane › Klasörü Tara ile de yapabilirsin.')}`;
  $('#wzPick').onclick = async () => {
    if (!api) return toast('Klasör seçimi masaüstü uygulamasında çalışır', 'warn');
    const p = await api.pickFolder(); if (p) { S.gameFolder = p; save(); renderWzFolder(b); }
  };
  $('#wzScan').onclick = () => scanAndOffer($('#wzScanRes'));
}
async function scanAndOffer(box) {
  if (!api) return toast('Klasör tarama masaüstü uygulamasında çalışır', 'warn');
  if (!S.gameFolder) { const p = await api.pickFolder(); if (!p) return; S.gameFolder = p; save(); }
  box.innerHTML = '<p class="muted">Taranıyor...</p>';
  const items = (await api.scanFolder(S.gameFolder)).filter(it => !S.library.some(l => l.path === it.path));
  if (!items.length) { box.innerHTML = '<p class="muted">Yeni oyun dosyası bulunamadı.</p>'; return; }
  box.innerHTML = `<div class="scan-list">${items.map((it, i) => `<label class="scan-it"><input type="checkbox" checked data-i="${i}"><b>${esc(it.name)}</b>
    <select data-c="${i}">${['ps1', 'ps2', 'ps3', 'ps4'].map(c => `<option value="${c}" ${c === it.console ? 'selected' : ''}>${CONSOLES[c].short}</option>`).join('')}</select><small>${esc(it.path)}</small></label>`).join('')}</div>
    <button class="btn primary" id="scanAdd">${icon('plus', 16)} Seçilenleri kütüphaneye ekle</button>`;
  $('#scanAdd', box).onclick = () => {
    let n = 0;
    items.forEach((it, i) => {
      if (!$(`[data-i="${i}"]`, box).checked) return;
      const c = $(`[data-c="${i}"]`, box).value;
      const cat = GAMES.find(g => g.c === c && fold(it.name).includes(fold(g.t).slice(0, 12)));
      S.library.unshift({ id: uid(), title: cat ? cat.t : it.name, console: c, path: it.path, catalogId: cat ? cat.id : null, added: Date.now(), plays: 0 }); n++;
    });
    save(); log(`${n} oyun klasörden eklendi`); toast(`✅ ${n} oyun kütüphaneye eklendi`, 'ok'); box.innerHTML = `<p class="ok">${n} oyun eklendi.</p>`;
    if (current === 'library') go('library');
  };
}
/* ---------- Emulators: installed inside Kizuna with one click (official GitHub releases) ---------- */
let emuInfo = {}; const emuProg = {};
const EMU_ORDER = ['ps1', 'ps2', 'ps3', 'ps4', 'ps5']; // oldest → newest
function emuRowsHTMLMobile() {
  return EMU_ORDER.map(k => {
    const c = CONSOLES[k];
    const body = k === 'ps1'
      ? `<b>Dahili PS1 emülatörü <small class="muted">· ${c.name} (${c.year})</small></b><small>Kizuna’nın içinde hazır — kurulum gerekmez. Ekrandaki PlayStation tuşlarıyla ya da Bluetooth kolla oynarsın. Çoğu oyun BIOS’suz çalışır; kendi konsolundan aldığın BIOS’u eklersen uyumluluk artar.</small>`
      : `<b>${c.name} <small class="muted">(${c.year})</small></b><small>${k === 'ps5' ? 'PS5 emülatörü hiçbir cihazda yok.' : 'Telefonda çalışmıyor — telefonlar bu konsolu çalıştıracak güçte değil ve mobil emülatörü yok.'} Bu oyunları bilgisayardaki Kizuna’da oynayabilirsin.</small>`;
    const act = k === 'ps1' ? `<span class="emu-ok">✓ Hazır</span><button class="btn sm ghost" id="biosAdd">${icon('folder', 14)} ${S.biosPs1 ? 'BIOS’u değiştir' : 'BIOS ekle (isteğe bağlı)'}</button>${S.biosPs1 ? `<button class="btn sm ghost danger-t" id="biosDel">${icon('trash', 14)} BIOS’u sil</button>` : ''}` : '<span class="muted small">Telefonda yok</span>';
    return `<div class="emu-row"><div class="emu-art c-${k}">${consoleArt(k, 58)}<b>${c.short}</b></div><div class="emu-info">${body}</div><div class="emu-act">${act}</div></div>`;
  }).join('');
}
function emuRowsHTML() {
  if (MOBILE) return emuRowsHTMLMobile();
  return EMU_ORDER.map(k => {
    const c = CONSOLES[k], inst = emuInfo[k], pr = emuProg[k], linked = S.emulators[k];
    const state = !c.emu ? '<span class="muted small">PC için çalışan bir PS5 emülatörü henüz yok</span>'
      : pr && pr.phase !== 'done' && pr.phase !== 'error'
        ? `<div class="emu-prog"><div class="upd-bar"><i style="width:${pr.percent || 0}%"></i></div><small>${pr.phase === 'extract' ? 'Kuruluyor…' : pr.phase === 'info' ? 'Hazırlanıyor…' : pr.phase === 'firmware' ? `PS3 sistem yazılımı indiriliyor (resmi Sony sunucusu)… %${pr.percent || 0}` : pr.phase === 'fwinstall' ? 'RPCS3 sistem yazılımını kuruyor…' : `İndiriliyor… %${pr.percent || 0}`}</small></div>`
        : inst ? `<span class="emu-ok">✓ Kurulu ${esc(inst.version || '')}</span><button class="btn sm ghost" data-emurun="${k}">Aç</button>${c.bios ? `<button class="btn sm ghost" data-emubios="${k}" data-tip="Konsolundan aldığın BIOS dosyasını bu klasöre kopyala">${icon('folder', 14)} BIOS klasörü</button>` : ''}<button class="btn sm ghost" data-emuinst="${k}" data-tip="En yeni sürüme güncelle">↻</button><button class="btn sm ghost danger-t" data-emudel="${k}" data-tip="Emülatörü bilgisayardan sil">${icon('trash', 14)} Sil</button>`
          : linked ? `<span class="emu-ok">✓ Bağlı</span><button class="btn sm ghost danger-t" data-emuunlink="${k}" data-tip="Seçtiğin .exe bağlantısını kaldır (dosyaların silinmez)">${icon('x', 14)} Bağlantıyı kaldır</button><button class="btn sm primary" data-emuinst="${k}">${icon('download', 14)} Kizuna’ya kur</button>`
          : `<button class="btn sm primary" data-emuinst="${k}">${icon('download', 14)} Kizuna’ya kur</button>`;
    return `<div class="emu-row"><div class="emu-art c-${k}">${consoleArt(k, 58)}<b>${c.short}</b></div>
    <div class="emu-info"><b>${c.emu || 'Emülatör yok'} <small class="muted">· ${c.name} (${c.year})</small></b><small>${c.status} · ${c.note}</small>${c.emu ? `<code>${esc(linked || 'Kurulmadı')}</code>` : ''}</div>
    <div class="emu-act">${state}${c.emu && !inst ? `<button class="btn sm link" data-emu="${k}" data-tip="Zaten kurulu bir emülatörün varsa .exe dosyasını seç">.exe seç</button>` : ''}</div></div>`;
  }).join('');
}
function rerenderEmuRows() { $$('.emu-list').forEach(el => { el.innerHTML = emuRowsHTML(); bindEmuRows(el.parentElement, rerenderEmuRows); cloudify(el); }); }
function bindEmuRows(root, rerender) {
  const ba = $('#biosAdd', root);
  if (ba) ba.onclick = async () => {
    const f = await pickLocal('.bin,.rom'); if (!f) return;
    if (f.size < 400e3 || f.size > 1.2e6) return toast('Bu bir PS1 BIOS dosyasına benzemiyor (genelde 512 KB, ör. scph1001.bin).', 'warn', 5000);
    await DB.put('bios_ps1', f); S.biosPs1 = f.name; save();
    toast(`✅ BIOS eklendi: <b>${esc(f.name)}</b>`, 'ok'); rerenderEmuRows();
  };
  const bd = $('#biosDel', root);
  if (bd) bd.onclick = async () => { await DB.del('bios_ps1').catch(() => {}); S.biosPs1 = ''; save(); toast('🗑️ BIOS silindi — oyunlar dahili BIOS ile çalışmaya devam eder'); rerenderEmuRows(); };
  $$('[data-emu]', root).forEach(b => b.onclick = async () => {
    if (!api) return toast('Emülatör bağlama masaüstü uygulamasında çalışır', 'warn');
    const p = await api.pickFile({ filters: [{ name: 'Uygulama', extensions: ['exe'] }] });
    if (p) { S.emulators[b.dataset.emu] = p; save(); toast(`${CONSOLES[b.dataset.emu].emu} bağlandı ✓`, 'ok'); (rerender || rerenderEmuRows)(); }
  });
  $$('[data-emuinst]', root).forEach(b => b.onclick = () => installEmu(b.dataset.emuinst));
  $$('[data-emuunlink]', root).forEach(b => b.onclick = () => { S.emulators[b.dataset.emuunlink] = ''; save(); toast('Bağlantı kaldırıldı'); rerenderEmuRows(); });
  $$('[data-emudel]', root).forEach(b => b.onclick = async () => {
    const id = b.dataset.emudel, c = CONSOLES[id];
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.innerHTML = 'Emin misin? Sil'; b.classList.add('sure'); setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.classList.remove('sure'); b.innerHTML = icon('trash', 14) + ' Sil'; } }, 3500); return; }
    b.disabled = true;
    const r = await api.emu.remove(id);
    if (!r.ok) { toast(`${c.emu} silinemedi: ${esc(r.error || '')}`, 'err', 6000); return rerenderEmuRows(); }
    delete emuInfo[id];
    if (/[\\/]emulators[\\/]/i.test(S.emulators[id] || '')) S.emulators[id] = ''; // only the copy Kizuna installed
    save();
    log(`${c.emu} silindi`); toast(`🗑️ <b>${c.emu}</b> silindi. Kütüphanendeki oyun dosyalarına dokunulmadı.`, 'ok', 5000);
    rerenderEmuRows();
  });
  $$('[data-emurun]', root).forEach(b => b.onclick = () => api.emu.run(b.dataset.emurun));
  $$('[data-emubios]', root).forEach(b => b.onclick = () => { api.emu.open(b.dataset.emubios, 'bios'); toast('📁 BIOS klasörü açıldı — konsolundan aldığın BIOS dosyasını buraya kopyala'); });
}
async function installEmu(id) {
  if (!api || !api.emu) return toast('Emülatör kurulumu masaüstü uygulamasında çalışır', 'warn');
  const c = CONSOLES[id];
  emuProg[id] = { phase: 'info', percent: 0 }; rerenderEmuRows();
  toast(`⬇️ <b>${c.emu}</b> resmi kaynağından indiriliyor ve Kizuna’ya kuruluyor…`);
  const r = await api.emu.install(id);
  delete emuProg[id];
  if (!r.ok) { toast(`${c.emu} kurulamadı: ${esc(r.error)}`, 'err', 6000); return rerenderEmuRows(); }
  emuInfo[id] = r; S.emulators[id] = r.path; save();
  log(`${c.emu} Kizuna’ya kuruldu (${r.version || ''})`);
  toast(`✅ <b>${c.emu}</b> kuruldu ve bağlandı!${c.bios ? ' Şimdi BIOS dosyanı “BIOS klasörü”ne kopyala.' : ''}`, 'ok', 6000);
  AudioEngine.notify(); rerenderEmuRows();
  if (id === 'ps3' && api.emu.firmwareAuto) installFirmware(); // RPCS3 cannot boot anything without it: do it right away
}
/* PS3 system software from Sony's official update server, installed by RPCS3 (services.js › emu-firmware-auto) */
async function installFirmware() {
  emuProg.ps3 = { phase: 'firmware', percent: 0 }; rerenderEmuRows();
  toast('⬇️ PS3 sistem yazılımı Sony’nin resmi sunucusundan indiriliyor (~200 MB). RPCS3 bitince kendisi kuracak.', 'info', 6000);
  const r = await api.emu.firmwareAuto();
  delete emuProg.ps3; rerenderEmuRows();
  if (r.ok) { toast(`✅ PS3 sistem yazılımı kuruldu${r.version ? ' (' + esc(r.version) + ')' : ''}. RPCS3 oyun açmaya hazır.`, 'ok', 6000); log('PS3 sistem yazılımı kuruldu'); AudioEngine.notify(); }
  else toast('PS3 sistem yazılımı kurulamadı: ' + esc(r.error) + ' — Oyunu başlatınca elle kurma seçeneği çıkar.', 'err', 7000);
  return r;
}
function bindEmuEvents() {
  if (!api || !api.emu) return;
  if (api.onGameExit) api.onGameExit(() => { GameMode.exit(); PlayClock.stop(); });
  api.emu.status().then(st => {
    emuInfo = Object.fromEntries(Object.entries(st).filter(([, v]) => v));
    let ch = false;
    for (const [k, v] of Object.entries(emuInfo)) if (!S.emulators[k]) { S.emulators[k] = v.path; ch = true; }
    if (ch) save();
    rerenderEmuRows();
  }).catch(() => {});
  let lastR = 0;
  api.emu.onProgress(p => { if (p.phase === 'done' || p.phase === 'error') return; emuProg[p.id] = p; if (Date.now() - lastR > 250) { lastR = Date.now(); rerenderEmuRows(); } });
}
function graphicsHTML() {
  return `<div class="form-grid">
  <div class="field"><label>Çözünürlük ölçeği</label><select data-k="graphics.scale"><option value="1x">Yerel (orijinal)</option><option value="2x">2x · 720p</option><option value="3x">3x · 1080p</option><option value="4x">4x · 1440p</option><option value="6x">6x · 4K</option></select></div>
  <div class="field row"><label>Dikey senkronizasyon (VSync)</label><label class="switch"><input type="checkbox" data-k="graphics.vsync"><i></i></label></div>
  <div class="field row"><label>Oyunları tam ekran başlat</label><label class="switch"><input type="checkbox" data-k="graphics.fullscreen"><i></i></label></div></div>`;
}
function bindKeys(root) {
  $$('[data-k]', root).forEach(el => {
    const k = el.dataset.k, cur = getPath(S, k);
    if (el.type === 'checkbox') el.checked = !!cur; else if (el.type !== 'color' || cur) el.value = cur ?? '';
    const ev = ['range', 'color'].includes(el.type) ? 'input' : 'change';
    el.addEventListener(ev, () => {
      const v = el.type === 'checkbox' ? el.checked : ['range', 'number'].includes(el.type) ? +el.value : el.value;
      setPath(S, k, v); save(); onKeyChange(k, v);
    });
  });
}
function onKeyChange(k, v) {
  if (['font', 'fontSize', 'accent', 'lang', 'bgDim'].includes(k)) applyAppearance();
  if (k === 'uiGlass') applyGlass();
  if (k === 'privacy.hideJoin' && current === 'profile') go('profile');
  if (k === 'musicVol') AudioEngine.setMusicVol(v);
  if (k === 'sfxVol') { AudioEngine.setSfxVol(v); AudioEngine.click(S.clickSound); }
  if (k === 'clickSound') AudioEngine.click(v);
  if (k === 'keySound') AudioEngine.key(v);
  if (k === 'profile.status') updateMe();
}
function finishSetup() {
  S.setupDone = true;
  if (!S.profile.joined) S.profile.joined = Date.now();
  S.seenVersion = APP_VERSION;
  log('Kizuna kurulumu tamamlandı'); save();
  showApp(true);
}

/* ======================= MAIN APP SHELL ======================= */
const NAV = [
  { id: 'library', tip: 'Eklediğin oyunlar' }, { id: 'catalog', tip: 'PS1 – PS5 oyun kataloğu' },
  { id: 'ai', tip: 'Kizuna AI ile sohbet et' }, { id: 'music', tip: 'Müzik ayarlama' },
  { id: 'saved', tip: 'Kaydettiğin oyunlar' }, { id: 'history', tip: 'Geçmiş etkinliklerin' }, { id: 'pad', tip: 'Kontrolcü testi: tuşlar, analoglar, tetikler, titreşim' }, { id: 'settings', tip: 'Tema, yıl, ses, gizlilik...' }, { id: 'help', tip: 'Yardım ve SSS' }
];
let current = 'library';
function showApp(first) {
  showScreen('app');
  $('#nav').innerHTML = NAV.map(n => `<button class="nav-item" data-nav="${n.id}" data-tip="${esc(n.tip)}">${icon(n.id, 22)}<span data-i18n="nav.${n.id}">${T('nav.' + n.id)}</span><em class="badge" id="badge-${n.id}"></em>${S.visited.includes(n.id) ? '' : '<b class="new-dot" title="Yeni"></b>'}</button>`).join('');
  $$('#nav .nav-item').forEach(b => b.onclick = () => go(b.dataset.nav));
  $('#app').classList.toggle('rail-min', !S.rail);
  // Rail toggle: a single class switch (no animated grid relayout → no stutter); labels fade in on their own layer
  $('#railToggle').onclick = () => {
    S.rail = !S.rail; save();
    requestAnimationFrame(() => { $('#app').classList.toggle('rail-min', !S.rail); if (!$('#tour').classList.contains('hidden')) requestAnimationFrame(placeTour); });
  };
  $('#newsBtn').innerHTML = `<span>📰</span><em>Yenilikler</em>`;
  $('#newsBtn').classList.toggle('has-new', S.seenVersion !== APP_VERSION && !!S.seenVersion);
  $('#newsBtn').onclick = () => showWhatsNew('');
  $('#fsBtn').innerHTML = icon('fullscreen');
  $('#fsBtn').onclick = () => { if (api && api.fullscreen) api.fullscreen(); else if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); };
  $('#meBtn').onclick = () => go('profile');
  $('#eraChip').onclick = () => go('settings', 'year');
  $('#musicBtn').onclick = () => Music.toggle();
  $('#ambBtn').onclick = toggleThemeSound;
  $('#wallBtn').onclick = () => setWallView(!document.body.classList.contains('wall-view'));
  setWallView(false); syncWallBtn();
  $('#padBtn').onclick = padCheck;
  $('#voiceBtn').onclick = startVoice;
  $('#voiceBtn').oncontextmenu = e => { e.preventDefault(); typedCommand(); };
  bindSearch(); initMini();
  updateMe(); applyAppearance();
  go(first ? 'catalog' : 'library');
  if (S.autoMusic && !Music.playing) Music.play(Music.defaultId());
  if (first || !S.tourDone) setTimeout(startTour, 900);
}
function updateMe() {
  $('#meAv').innerHTML = meAvatar(30); hydrate($('#meAv'));
  $('#meName').textContent = S.profile.name || 'Profil';
}
function go(id, arg) {
  current = id;
  if (!S.visited.includes(id)) { S.visited.push(id); save(); const d = $(`[data-nav="${id}"] .new-dot`); if (d) d.remove(); }
  $$('#nav .nav-item').forEach(b => b.classList.toggle('active', b.dataset.nav === id));
  const navIc = $(`#nav [data-nav="${id}"] .ic`);   // each rail icon plays its own little animation
  if (navIc) { navIc.classList.remove('ic-pop'); void navIc.getBoundingClientRect(); navIc.classList.add('ic-pop'); navIc.addEventListener('animationend', () => navIc.classList.remove('ic-pop'), { once: true }); }
  const v = $('#view'); v.className = 'view-' + id; v.innerHTML = '';
  VIEWS[id](v, arg);
  if (VIEW_EXTRAS[id]) VIEW_EXTRAS[id](v, arg);
  closeLibMenu(); updateMini();
  cloudify(v); hydrate(v); v.scrollTop = 0;
  v.classList.remove('in'); void v.offsetWidth; v.classList.add('in');
  syncWallBtn();
}
/* Eye button (Library): hides the whole interface to show only the wallpaper; pressing it again brings it back */
function setWallView(on) {
  const b = $('#wallBtn'), app = $('#app'); if (!b || !app) return;
  document.body.classList.toggle('wall-view', on); app.inert = on;
  b.innerHTML = icon(on ? 'wallEyeOff' : 'wallEye', 24);
  b.dataset.tip = on ? 'Kütüphaneye dön' : 'Duvar kağıdını gör';
  b.setAttribute('aria-label', b.dataset.tip); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  $('#tip').classList.remove('on');
}
function syncWallBtn() {
  const b = $('#wallBtn'); if (!b) return;
  const show = current === 'library' && !$('#app').classList.contains('hidden');
  b.classList.toggle('hidden', !show);
  if (!show && document.body.classList.contains('wall-view')) setWallView(false);
}

/* ---------- Search ---------- */
function bindSearch() {
  const inp = $('#search'), box = $('#searchRes');
  let items = [];
  const render = () => {
    const q = fold(inp.value.trim());
    if (!q) { box.classList.add('hidden'); items = []; return; }
    const games = GAMES.filter(g => fold(g.t).includes(q) || fold(CONSOLES[g.c].short) === q).slice(0, 8);
    const lib = S.library.filter(g => fold(g.title).includes(q)).slice(0, 4);
    const pages = NAV.filter(n => fold(T('nav.' + n.id)).includes(q) || fold(n.tip).includes(q)).slice(0, 4);
    items = [...lib.map(g => ({ k: 'lib', g })), ...games.map(g => ({ k: 'game', g })), ...pages.map(n => ({ k: 'page', n }))];
    if (!items.length) { box.innerHTML = `<div class="sr-empty">“${esc(inp.value)}” için sonuç yok</div>`; box.classList.remove('hidden'); return; }
    box.innerHTML = items.map((it, i) => {
      if (it.k === 'lib') return `<button class="sr" data-i="${i}"><span class="sr-cv" style="${coverStyle(it.g.title)}">${CONSOLES[it.g.console].short}</span><b>${esc(it.g.title)}</b><small>Kütüphanende · Oyna</small></button>`;
      if (it.k === 'game') return `<button class="sr" data-i="${i}"><span class="sr-cv" style="${coverStyle(it.g.t)}">${CONSOLES[it.g.c].short}</span><b>${esc(it.g.t)}</b><small>${it.g.y} · ${it.g.g}</small></button>`;
      return `<button class="sr" data-i="${i}"><span class="sr-cv pg">${icon(it.n.id, 16)}</span><b>${T('nav.' + it.n.id)}</b><small>Bölüm</small></button>`;
    }).join('');
    box.classList.remove('hidden');
  };
  const choose = it => {
    box.classList.add('hidden'); inp.value = ''; inp.blur();
    if (it.k === 'lib') launch(it.g); else if (it.k === 'game') openGame(it.g.id); else go(it.n.id);
  };
  inp.addEventListener('input', render);
  inp.addEventListener('focus', render);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && items[0]) choose(items[0]); });
  box.addEventListener('click', e => { const b = e.target.closest('.sr'); if (b) choose(items[+b.dataset.i]); });
  document.addEventListener('click', e => { if (!e.target.closest('#searchWrap')) box.classList.add('hidden'); });
}

/* ---------- Game mode: while a game runs Kizuna is silent and keeps its hands off the controller ----------
   Music, effects and theme ambience pause (and continue from the same spot afterwards), background videos stop
   decoding. Several emulators can run at once, so it is a counter. */
const GameMode = {
  n: 0,
  get on() { return this.n > 0; },
  enter() {
    if (this.n++ > 0) return;
    ThemeSound.hold('game', true); AudioEngine.pauseAll(true);
    $$('#bgMedia video, .pf-media video').forEach(v => { if (!v.paused) { v.dataset.gmPaused = '1'; v.pause(); } });
    document.body.classList.add('in-game');
  },
  exit() {
    if (this.n === 0) return;
    if (--this.n > 0) return;
    ThemeSound.hold('game', false); AudioEngine.pauseAll(false);
    $$('video[data-gm-paused]').forEach(v => { delete v.dataset.gmPaused; v.play().catch(() => {}); });
    document.body.classList.remove('in-game');
  }
};

/* ---------- Controller navigation (spatial focus) ----------
   D-pad / left stick move a highlight between clickable things, A clicks, B goes back / closes,
   LB/RB switch sections, Y focuses search, X toggles music, right stick scrolls, START toggles the rail. */
const Pad = (() => {
  let raf = 0, prev = [], focusEl = null, repeatAt = 0, lastDir = '';
  const SEL = 'button:not([disabled]), a.lnk, [data-game], [data-user], .gcard, .ucard, input, select, textarea, summary, .clickable, [data-chat], [data-copy]';
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden'; };
  function scope() {
    if (!$('#modal').classList.contains('hidden')) return $('#modalCard');
    if (!$('#tour').classList.contains('hidden')) return $('#tourBubble');
    for (const id of ['intro', 'onboard', 'wizard']) if (!$('#' + id).classList.contains('hidden')) return $('#' + id);
    return $('#app');
  }
  const candidates = () => $$(SEL, scope()).filter(el => visible(el) && !el.closest('.hidden') && !(el.matches('.gcard *, .ucard *') && !el.matches('button')));
  function setFocus(el) {
    if (focusEl) focusEl.classList.remove('pad-focus');
    focusEl = el; if (!el) return;
    el.classList.add('pad-focus');
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (el.matches('input, textarea, select')) el.focus({ preventScroll: true });
  }
  function move(dir) {
    const list = candidates();
    if (!focusEl || !focusEl.isConnected || !list.includes(focusEl)) return setFocus(list[0]);
    const a = focusEl.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bs = Infinity;
    for (const el of list) {
      if (el === focusEl) continue;
      const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2, dx = bx - ax, dy = by - ay;
      const ok = dir === 'left' ? dx < -4 : dir === 'right' ? dx > 4 : dir === 'up' ? dy < -4 : dy > 4;
      if (!ok) continue;
      const main = dir === 'left' || dir === 'right' ? Math.abs(dx) : Math.abs(dy), side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      const s = main + side * 2.2;
      if (s < bs) { bs = s; best = el; }
    }
    if (best) { setFocus(best); AudioEngine.click(S.clickSound); }
  }
  function back() {
    if (!$('#modal').classList.contains('hidden')) return closeModal();
    if (!$('#searchRes').classList.contains('hidden')) return $('#searchRes').classList.add('hidden');
    if (document.activeElement && document.activeElement.matches('input, textarea')) return document.activeElement.blur();
    if (current !== 'library' && !$('#app').classList.contains('hidden')) go('library');
  }
  function section(d) {
    if ($('#app').classList.contains('hidden')) return;
    const ids = NAV.map(n => n.id), i = ids.indexOf(current);
    go(ids[(i + d + ids.length) % ids.length]); setFocus(null);
  }
  /* A pad that disconnects can leave its last state behind (stick still "up"): forget everything about it */
  const gone = new Set();
  let seen = { id: '', ts: 0, at: 0 };
  function reset() { prev = []; lastDir = ''; repeatAt = 0; seen = { id: '', ts: 0, at: 0 }; }
  addEventListener('gamepaddisconnected', e => { gone.add(e.gamepad.index); reset(); setFocus(null); });
  addEventListener('gamepadconnected', e => { gone.delete(e.gamepad.index); reset(); });
  const livePad = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(p => p && p.connected !== false && !gone.has(p.index));
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!S.padNav || document.hidden) return;
    if (GameMode.on) { reset(); return; }   // a game is running: the controller belongs to the emulator
    const pad = livePad();
    if (!pad) { reset(); cancelAnimationFrame(raf); raf = 0; return; }
    const rd = PadMap.read(pad);   // PS2 adapters / taught layouts + per-stick drift calibration (pad-map.js)
    const b = rd.buttons.map(x => x.pressed), ax = rd.axes, now = performance.now();
    // Frozen data (no new report for 2 s while something still looks held) means the pad is gone: ignore it
    const key = pad.index + '|' + pad.id;
    if (seen.id !== key || pad.timestamp !== seen.ts) seen = { id: key, ts: pad.timestamp, at: now };
    const held = b.some(Boolean) || rd.raw.some(v => Math.abs(v) > 0.5);
    if (held && pad.timestamp && now - seen.at > 2000) { prev = b.map(() => true); lastDir = ''; return; }
    if (current === 'pad') { prev = b; return; }   // the controller test tab owns every button (hold Ⓑ there to leave)
    const pressed = i => b[i] && !prev[i];
    let dir = '';
    if (b[12] || ax[1] < -0.55) dir = 'up'; else if (b[13] || ax[1] > 0.55) dir = 'down'; else if (b[14] || ax[0] < -0.55) dir = 'left'; else if (b[15] || ax[0] > 0.55) dir = 'right';
    if (dir && (dir !== lastDir || now > repeatAt)) { move(dir); repeatAt = now + (dir !== lastDir ? 380 : 130); }
    lastDir = dir;
    if (pressed(0) && focusEl && focusEl.isConnected) { if (focusEl.matches('input[type=checkbox]')) focusEl.click(); else if (focusEl.matches('select')) { const s = focusEl; s.selectedIndex = (s.selectedIndex + 1) % s.options.length; s.dispatchEvent(new Event('change', { bubbles: true })); } else focusEl.click(); }
    else if (pressed(0) && !focusEl) move('down');
    if (pressed(1)) back();
    if (pressed(4)) section(-1);
    if (pressed(5)) section(1);
    if (pressed(3) && !$('#app').classList.contains('hidden')) { $('#search').focus(); setFocus($('#search')); }
    if (pressed(2)) Music.toggle();
    if (pressed(9)) { const t = $('#railToggle'); if (t && !$('#app').classList.contains('hidden')) t.click(); }
    if (Math.abs(ax[3] || 0) > 0.12) { const v = $('#modal').classList.contains('hidden') ? $('#view') : $('#modalCard'); if (v) v.scrollTop += (ax[3] || 0) * 18; }
    prev = b;
  }
  return {
    init() { document.addEventListener('pointerdown', () => setFocus(null), true); if ([...(navigator.getGamepads ? navigator.getGamepads() : [])].some(Boolean)) this.start(); },
    start() { if (!raf) raf = requestAnimationFrame(loop); }
  };
})();
/* ---------- Controller ---------- */
function padCheck() {
  const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
  if (pads.length) { $('#padBtn').classList.add('on'); if (!$('#app').classList.contains('hidden')) return go('pad'); toast(`🎮 Bağlı kontrolcü: <b>${esc(pads[0].id)}</b>`, 'ok'); return; }
  const c = openModal(`<div class="pad-modal"><div class="pad-anim">${icon('pad', 90)}</div><h2>Kontrolcünü bağla</h2>
    <p>Kolunu (DualShock / DualSense / Xbox) USB kablo veya Bluetooth ile bağla, sonra <b>herhangi bir tuşa bas</b>.</p>
    <p class="muted small" id="padStatus">Kontrolcü bekleniyor...</p>${tipBox('Bağlandıktan sonra Kizuna’yı kolunla gezebilirsin: yön tuşları ile seç, Ⓐ ile tıkla, Ⓑ ile geri, LB/RB ile bölümler arasında geç. Oyun içi tuş eşleştirmesi emülatörün kendi “Controller” menüsünden yapılır.')}</div>`);
  const iv = setInterval(() => {
    if (!c.isConnected || $('#modal').classList.contains('hidden')) return clearInterval(iv);
    const p = [...navigator.getGamepads()].filter(Boolean)[0];
    if (p) { clearInterval(iv); $('#padStatus').innerHTML = `<b class="ok">✓ Bağlandı: ${esc(p.id)}</b>`; $('#padBtn').classList.add('on'); AudioEngine.notify(); Pad.start(); }
  }, 300);
}

/* ---------- Voice commands ---------- */
/* Offline speech recognition (Vosk, runs on this PC). The browser speech API needs Google's cloud and fails in
   desktop apps, so Kizuna downloads a small model for your language once (~35 MB) and recognizes locally. */
const Voice = {
  model: null, lang: '', loading: null, active: null,
  async ensure() {
    if (this.model && this.lang === S.lang) return this.model;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      if (!api || !api.voice || typeof Vosk === 'undefined') throw new Error('Sesli komut masaüstü uygulamasında çalışır');
      let shown = false;
      api.voice.onProgress(p => { if (!shown) { shown = true; toast('⬇️ Sesli komut modeli indiriliyor (yalnızca ilk sefer, ~35 MB)…', 'info', 4000); } const b = $('#voiceBtn'); if (b) b.dataset.prog = p; });
      const r = await api.voice.model(S.lang);
      if (!r.ok) throw new Error(r.error || 'Model indirilemedi');
      const b = $('#voiceBtn'); if (b) delete b.dataset.prog;
      if (this.model) { try { this.model.terminate(); } catch {} }
      this.model = await Vosk.createModel(r.url);
      this.lang = S.lang;
      if (r.lang !== S.lang) toast('Bu dil için sesli komut modeli yok — İngilizce model kullanılıyor', 'warn');
      return this.model;
    })();
    try { return await this.loading; } finally { this.loading = null; }
  },
  stop() {
    const a = this.active; if (!a) return; this.active = null;
    clearTimeout(a.timer); try { a.proc.disconnect(); a.src.disconnect(); } catch {}
    a.stream.getTracks().forEach(t => t.stop()); try { a.ctx.close(); } catch {} try { a.rec.remove(); } catch {} try { if (a.grec) a.grec.remove(); } catch {}
    $('#voiceBtn').classList.remove('rec');
  },
  async start() {
    if (this.active) return this.stop();
    const btn = $('#voiceBtn');
    btn.classList.add('busy');
    let model;
    try { model = await this.ensure(); }
    catch (e) { btn.classList.remove('busy'); toast('Sesli komut hazırlanamadı: ' + esc(e.message) + ' — komutu yazarak verebilirsin.', 'warn', 5000); return typedCommand(); }
    let stream;
    try { stream = await openMic(); }
    catch (e) { btn.classList.remove('busy'); toast('Mikrofona erişilemedi: ' + esc(e.message) + '. Ayarlar › Ses cihazları’ndan mikrofonunu seç.', 'err', 6000); return; }
    btn.classList.remove('busy');
    const ctx = new AudioContext(), src = ctx.createMediaStreamSource(stream);
    /* Two recognizers hear the same audio: a free one (any words, for searches and game names) and one limited to
       Kizuna's command phrases (much more accurate for commands). The best understood result wins. */
    const rec = new model.KaldiRecognizer(ctx.sampleRate);
    let grec = null;
    try { grec = new model.KaldiRecognizer(ctx.sampleRate, JSON.stringify(VoiceCmd.grammar())); grec.setWords(true); } catch { grec = null; }
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    let heard = '', free = null, gram = null, settle = 0, done = false;
    const decide = () => {
      if (done) return; done = true;
      const ft = (free || heard || '').trim();
      const gt = gram && !/\[unk\]/.test(gram.text) ? gram.text.trim() : '';
      const fc = ft ? VoiceCmd.parse(ft) : null, gc = gt && gram.conf >= 0.55 ? VoiceCmd.parse(gt) : null;
      this.stop();
      // the grammar result is preferred when it is confident; a search / free text only comes from the free one
      if (gc && (!fc || fc.act === gc.act || fc.score < 0.9 || gram.conf >= 0.8) && !(fc && (fc.act === 'search' || fc.act === 'year'))) return handleCommand(gt, gc);
      if (ft) return handleCommand(ft, fc);
      if (gt) return handleCommand(gt, gc);
      toast('🎙️ Bir şey duyamadım — tekrar dene ya da sağ tıklayıp komutu yaz.', 'warn');
    };
    const soon = () => { clearTimeout(settle); settle = setTimeout(decide, free !== null && (gram !== null || !grec) ? 0 : 450); };
    rec.on('result', m => { const t = m.result && m.result.text; if (t) { free = t; soon(); } });
    rec.on('partialresult', m => { const t = m.result && m.result.partial; if (t) { heard = t; showVoiceBubble(t); } });
    if (grec) grec.on('result', m => {
      const r = m.result || {}, ws = r.result || [];
      if (!r.text) return;
      gram = { text: r.text, conf: ws.length ? ws.reduce((s, w) => s + (w.conf || 0), 0) / ws.length : 0 };
      if (free !== null) soon();
    });
    proc.onaudioprocess = e => { try { rec.acceptWaveform(e.inputBuffer); if (grec) grec.acceptWaveform(e.inputBuffer); } catch {} };
    src.connect(proc); proc.connect(ctx.destination);
    this.active = { ctx, src, proc, rec, grec, stream, timer: setTimeout(decide, 7000) };
    btn.classList.add('rec');
    toast('🎙️ Dinliyorum… (ör. “kütüphaneyi aç”, “tema hawaii”, “müziği çal”)', 'info', 2500);
  }
};
function showVoiceBubble(t) { let b = $('#voiceBubble'); if (!b) { b = document.createElement('div'); b.id = 'voiceBubble'; document.body.appendChild(b); } b.textContent = '🎙️ ' + t; b.classList.add('on'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('on'), 1800); }
function startVoice() { Voice.start(); }
/* Microphone / speaker selection */
async function openMic(extra = {}) {
  const base = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...extra };
  try { return await navigator.mediaDevices.getUserMedia({ audio: S.micId ? { ...base, deviceId: { exact: S.micId } } : base }); }
  catch (e) { if (S.micId && /NotFound|Overconstrained/i.test(e.name)) { toast('Seçili mikrofon bulunamadı — varsayılan mikrofon kullanılıyor', 'warn'); return navigator.mediaDevices.getUserMedia({ audio: base }); } throw e; }
}
let knownMics = null;
async function listDevices() {
  try { const d = await navigator.mediaDevices.enumerateDevices(); return { mics: d.filter(x => x.kind === 'audioinput'), spks: d.filter(x => x.kind === 'audiooutput') }; }
  catch { return { mics: [], spks: [] }; }
}
function bindDevices() {
  if (!navigator.mediaDevices) return;
  AudioEngine.setSink(S.spkId);
  listDevices().then(d => { knownMics = new Set(d.mics.map(m => m.deviceId)); });
  navigator.mediaDevices.addEventListener('devicechange', async () => {
    const d = await listDevices();
    const fresh = d.mics.filter(m => m.deviceId && knownMics && !knownMics.has(m.deviceId) && m.deviceId !== 'default' && m.deviceId !== 'communications');
    if (fresh.length) toast(`🎙️ Yeni mikrofon algılandı: <b>${esc(fresh[0].label || 'Mikrofon')}</b> — Ayarlar › Ses cihazları’ndan seçebilirsin`, 'ok', 5000);
    knownMics = new Set(d.mics.map(m => m.deviceId));
    renderDeviceSettings();
  });
}
async function renderDeviceSettings() {
  const box = $('#devSet'); if (!box) return;
  let d = await listDevices();
  if (d.mics.length && !d.mics[0].label) { // labels appear after the first permission grant
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); d = await listDevices(); } catch {}
  }
  const opt = (list, sel, def) => `<option value="">${def}</option>` + list.filter(x => x.deviceId && x.deviceId !== 'default' && x.deviceId !== 'communications').map(x => `<option value="${esc(x.deviceId)}" ${x.deviceId === sel ? 'selected' : ''}>${esc(x.label || 'Cihaz')}</option>`).join('');
  box.innerHTML = `<div class="form-grid">
    <div class="field"><label>🎙️ Mikrofon (giriş) <small class="muted">— ${d.mics.length ? d.mics.filter(x => x.deviceId !== 'default' && x.deviceId !== 'communications').length + ' cihaz algılandı' : 'mikrofon bulunamadı'}</small></label><select id="devMic">${opt(d.mics, S.micId, 'Windows varsayılanı')}</select></div>
    <div class="field"><label>🔊 Hoparlör / kulaklık (çıkış)</label><select id="devSpk">${opt(d.spks, S.spkId, 'Windows varsayılanı')}</select></div></div>
    <div class="row-btns"><button class="btn ghost" id="devTest">🎙️ Mikrofonu test et</button><button class="btn ghost" id="devSpkTest">🔊 Hoparlörü test et</button><div class="mic-meter"><i id="devLvl"></i></div></div>
    <p class="muted small">Sesli komutlar seçtiğin mikrofonu, müzik ve sesler seçtiğin hoparlörü kullanır. Yeni bir cihaz takınca Kizuna otomatik algılar.</p>`;
  $('#devMic', box).onchange = e => { S.micId = e.target.value; save(); toast('Mikrofon seçildi ✓', 'ok'); };
  $('#devSpk', box).onchange = async e => { S.spkId = e.target.value; save(); const ok = await AudioEngine.setSink(S.spkId); const ra = $('#remoteAudio'); if (ra && ra.setSinkId) ra.setSinkId(S.spkId).catch(() => {}); toast(ok ? 'Hoparlör seçildi ✓' : 'Bu cihaz seçilemedi', ok ? 'ok' : 'err'); AudioEngine.notify(); };
  $('#devSpkTest', box).onclick = () => AudioEngine.notify();
  $('#devTest', box).onclick = async () => {
    let st; try { st = await openMic(); } catch (e) { return toast('Mikrofona erişilemedi: ' + esc(e.message), 'err'); }
    const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(st).connect(an);
    const buf = new Uint8Array(an.fftSize), end = Date.now() + 5000;
    const tick = () => {
      an.getByteTimeDomainData(buf); let pk = 0; for (const v of buf) pk = Math.max(pk, Math.abs(v - 128));
      const el = $('#devLvl'); if (el) el.style.width = Math.min(100, pk / 1.1) + '%';
      if (Date.now() < end && el) requestAnimationFrame(tick); else { st.getTracks().forEach(t => t.stop()); ctx.close(); if (el) el.style.width = '0'; }
    };
    tick(); toast('🎙️ 5 saniye konuş — çubuk hareket ediyorsa mikrofon çalışıyor');
  };
}
function typedCommand() {
  openModal(`<h2>${icon('mic', 22)} Komut ver</h2><p class="muted">Sesli komutlarla aynı komutlar: “kütüphane”, “oyunlar”, “ara tekken”, “yıl 1985”, “tema hawaii”, “müziği çal”, “müziği durdur”, “ayarlar”...</p>
  <div class="row-inp"><input id="cmdIn" placeholder="Komut yaz ve Enter'a bas"><button class="btn primary" id="cmdGo">Uygula</button></div>`);
  const run = () => { const v = $('#cmdIn').value; closeModal(); handleCommand(v); };
  $('#cmdGo').onclick = run; $('#cmdIn').onkeydown = e => { if (e.key === 'Enter') run(); }; $('#cmdIn').focus();
}
/* Spoken years in Turkish ("two thousand seventy-seven") or English ("nineteen eighty five") → 2077 / 1985 */
function wordsToYear(t) {
  const TR = { sifir: 0, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90 };
  let total = 0, cur = 0, any = false;
  for (const w of t.split(/\s+/)) {
    if (w in TR) { cur += TR[w]; any = true; } else if (w === 'yuz') { cur = (cur || 1) * 100; any = true; } else if (w === 'bin') { total += (cur || 1) * 1000; cur = 0; any = true; }
  }
  if (any && total + cur >= 1900) return total + cur;
  const EN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const ws = t.split(/\s+/).filter(w => w in EN || w === 'thousand' || w === 'hundred');
  if (!ws.length) return null;
  let n = 0, part = 0;
  for (const w of ws) { if (w === 'thousand') { n += (part || 1) * 1000; part = 0; } else if (w === 'hundred') part *= 100; else part += EN[w]; }
  n += part;
  if (n < 1900 && ws.length >= 2) { const a = EN[ws[0]], rest = ws.slice(1).reduce((s, w) => s + (EN[w] || 0), 0); if (a >= 10 && a <= 30) n = a * 100 + rest; }
  return n >= 1900 && n <= 3000 ? n : null;
}
/* Runs a spoken or typed command (understanding is in voice-cmd.js) */
function handleCommand(raw, pre, quiet) {
  const c = pre || VoiceCmd.parse(raw);
  if (!quiet) toast(`🎙️ “${esc(raw)}”`);
  if (!c) return toast('Komutu anlayamadım. Yardım › Sesli Komutlar bölümüne bakabilirsin.', 'warn');
  const [k, v] = c.act.split(':');
  const scrollBox = () => $('#modal').classList.contains('hidden') ? $('#view') : $('#modalCard');
  const vol = d => { S.musicVol = Math.min(1, Math.max(0, Math.round((S.musicVol + d) * 100) / 100)); AudioEngine.setMusicVol(S.musicVol); save(); toast(`🔊 Müzik sesi: %${Math.round(S.musicVol * 100)}`); };
  switch (k) {
    case 'search': { const s = $('#search'); s.value = c.arg; s.dispatchEvent(new Event('input')); s.focus(); return; }
    case 'year': return setYear(c.arg);
    case 'theme': return setTheme(c.arg);
    case 'go': if (v === 'pad') return padCheck(); return go(v, c.sub);
    case 'play': return launch(c.arg.lib);
    case 'game': return c.arg.cat ? openGame(c.arg.cat) : (go('library'), toast(`🎮 ${esc(c.arg.name)}`));
    case 'game-lib': return c.arg.cat ? openGame(c.arg.cat) : launch(c.arg.lib);
    case 'music':
      if (v === 'play') return Music.play(Music.cur || Music.defaultId());
      if (v === 'stop') return Music.stop();
      if (v === 'next') return Music.step(1);
      if (v === 'prev') return Music.step(-1);
      return Music.play({ drama: 'kara', rock: 'katana', relax: 'sakura' }[v]);
    case 'vol': return vol(v === 'up' ? 0.1 : -0.1);
    case 'fullscreen': return api && api.fullscreen ? api.fullscreen() : null;
    case 'news': return showWhatsNew('');
    case 'tour': return startTour();
    case 'back': if (!$('#modal').classList.contains('hidden')) return closeModal(); return current !== 'library' ? go('library') : null;
    case 'scroll': { const b = scrollBox(); if (b) b.scrollBy({ top: (v === 'down' ? 1 : -1) * innerHeight * 0.6, behavior: 'smooth' }); return; }
  }
}

/* ======================= VIEWS ======================= */
const VIEWS = {};
const VIEW_EXTRAS = {}; // optional additions drawn after a view (library-plus.js)
const head = (title, sub, actions = '') => `<div class="view-head"><div><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div><div class="head-actions">${actions}</div></div>`;
const empty = (ic, t, d, act = '') => `<div class="empty"><div class="empty-ic">${ic}</div><h3>${t}</h3><p class="muted">${d}</p>${act}</div>`;

/* ---------- Library ---------- */
VIEWS.library = v => {
  v.innerHTML = head(T('nav.library'), MOBILE ? 'Telefonuna eklediğin oyunlar. PS1 oyunları Kizuna’nın içinde oynanır.' : 'Bilgisayarındaki kendi oyun kopyaların. Oynamak için ilgili emülatör bağlı olmalı.',
    `<button class="btn primary" id="addGameBtn" data-tip="Kendi oyun dosyanı (ISO, CUE, CHD, PBP, EBOOT.BIN) ekle">${icon('plus', 18)} Oyun Ekle</button>${window.KZ_MOBILE ? '' : `<button class="btn ghost" id="scanBtn" data-tip="Oyun klasörünü tara">${icon('folder', 18)} Klasörü Tara</button>`}`)
    + (S.library.length ? emuStripHTML() : '')
    + `<div id="scanBox"></div>`
    + (S.library.length ? libFilterHTML() + `<div class="game-grid" id="libGrid"></div>`
      : `<div class="empty lib-empty">${empty('🎮', 'Kütüphanen boş', MOBILE ? 'Oyun Ekle ile telefonundaki PS1 oyun dosyanı ekleyebilirsin.' : 'Oyunlar bölümünden bir oyun seçip kendi dosyanı ekleyebilir ya da oyun klasörünü taratabilirsin.', `<button class="btn primary" data-go="catalog">Oyunlara göz at ›</button>`).replace(/^<div class="empty">|<\/div>$/g, '')}${quickStartHTML()}</div>`);
  $('#addGameBtn').onclick = () => addGameModal();
  const sb = $('#scanBtn'); if (sb) sb.onclick = () => scanAndOffer($('#scanBox'));
  bindLibFilters(v);
  requestLibCovers();
};
/* Cover art for library games: the matching catalog game's cover, or a Wikipedia search by the game's name */
const normTitle = s => fold(s).replace(/\.(iso|bin|cue|chd|pbp|cso|elf|m3u|img|gz|self|7z|zip)$/, '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
  .replace(/\b(disc|disk|cd)\s*\d+\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(the|usa|europe|japan|ntsc|pal)\b/g, ' ')
  .replace(/\b(ii|iii|iv|vi)\b/g, r => ({ ii: '2', iii: '3', iv: '4', vi: '6' })[r]).replace(/\s+/g, ' ').trim();
const NORM_GAMES = new Map();
function matchCatalog(name, c) {
  const n = normTitle(name); if (n.length < 3) return null;
  let best = null, score = 0;
  for (const g of GAMES) {
    if (!NORM_GAMES.has(g.id)) NORM_GAMES.set(g.id, normTitle(g.t));
    const t = NORM_GAMES.get(g.id); if (t.length < 3) continue;
    let s = t === n ? 1000 + t.length : (' ' + n + ' ').includes(' ' + t + ' ') ? t.length : 0;
    if (s && s < 1000 && /^\d/.test((' ' + n + ' ').split(' ' + t + ' ')[1] || '')) s = 0; // "Ape Escape 2" is not "Ape Escape"
    if (s && g.c === c) s += 500;
    if (s > score) { score = s; best = g; }
  }
  return best;
}
function libCoverId(l) {
  const g = (l.catalogId && GAMES.find(x => x.id === l.catalogId)) || matchCatalog(l.title, l.console) || matchCatalog(l.path && l.path.split(/[\\/]/).pop(), l.console);
  return g ? g.id : 'lib-' + l.id;
}
function requestLibCovers() {
  if (!api || !api.covers) return;
  const want = S.library.map(l => [libCoverId(l), l]).filter(([id]) => !COVERS[id]).map(([id, l]) => {
    const g = !id.startsWith('lib-') && GAMES.find(x => x.id === id);
    return g ? [id, g.wiki, true] : [id, '?' + (normTitle(l.title) || l.title)]; // library covers are fetched before the rest of the catalog
  });
  if (!want.length) return;
  api.covers.get(want).then(map => {
    Object.assign(COVERS, map);
    $$('[data-cover]').forEach(el => { if (!el.querySelector('.cv-img') && COVERS[el.dataset.cover]) el.insertAdjacentHTML('afterbegin', coverImg(el.dataset.cover)); });
  }).catch(() => {});
}
/* Library card: cover, region, play time, emulator state, favorite and quick actions (library-plus.js) */
const libCard = g => libCardPlus(g);
function addGameModal(catalogId) {
  const g = catalogId && GAMES.find(x => x.id === catalogId);
  openModal(`<h2>${icon('plus', 22)} Oyun ekle</h2><p class="muted">Kendi diskinden ya da dijital kopyandan aldığın oyun yedeğini seç. Kizuna dosyayı taşımaz; sadece yerini hatırlar.</p>
  <div class="field"><label>Oyun adı</label><input id="agTitle" value="${esc(g ? g.t : '')}" placeholder="Boş bırakırsan dosya adı kullanılır"></div>
  <div class="field"><label>Konsol</label><div class="opts">${['ps1', 'ps2', 'ps3', 'ps4', 'ps5'].map(c => `<button class="opt ${(g ? g.c : 'ps1') === c ? 'on' : ''}" data-agc="${c}" ${c === 'ps5' ? 'disabled data-tip="PS5 için PC emülatörü yok"' : ''}>${CONSOLES[c].short}</button>`).join('')}</div></div>
  <button class="btn primary big" id="agPick">${icon('folder', 18)} Oyun dosyasını seç</button>`);
  let sel = g ? g.c : 'ps1';
  $$('[data-agc]').forEach(b => b.onclick = () => { sel = b.dataset.agc; $$('[data-agc]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#agPick').onclick = async () => { const ok = await addOwnGame(sel, $('#agTitle').value.trim(), catalogId); if (ok) { closeModal(); if (current === 'library') go('library'); } };
}
const MOBILE = !!window.KZ_MOBILE;
/* Phone: only PS1 runs (built-in EmulatorJS player). The game file is copied into the app's own storage. */
async function addOwnGameMobile(c, title, catalogId) {
  if (c !== 'ps1') { toast('Telefonda yalnızca PS1 oyunları çalışır. PS2–PS5 için bilgisayardaki Kizuna’yı kullan.', 'warn', 5000); return false; }
  const f = await pickLocal('.chd,.pbp,.iso,.bin,.img,.cue,.zip,.7z,.m3u'); if (!f) return false;
  if (/\.cue$/i.test(f.name)) { toast('CUE dosyası tek başına çalışmaz — CUE ve BIN dosyalarını bir ZIP içine koyup ZIP’i ekle ya da CHD/PBP kullan.', 'warn', 6000); return false; }
  toast('⏳ Oyun dosyası Kizuna’ya kopyalanıyor…', 'info', 2500);
  let m; try { m = await storeMedia(f); } catch (e) { toast('Dosya kaydedilemedi (telefonda yer kalmamış olabilir): ' + esc(e.message || ''), 'err', 6000); return false; }
  const cat = catalogId ? GAMES.find(x => x.id === catalogId) : matchCatalog(title || f.name, c);
  const name = title || (cat ? cat.t : f.name.replace(/\.[^.]+$/, ''));
  S.library.unshift({ id: uid(), title: name, console: c, path: f.name, mid: m.id, size: f.size, catalogId: cat ? cat.id : null, added: Date.now(), plays: 0 });
  log(`Kütüphaneye eklendi: ${name} (${CONSOLES[c].short})`); save();
  toast(`✅ <b>${esc(name)}</b> kütüphaneye eklendi — Oyna’ya bas!`, 'ok');
  return true;
}
/* Full-screen PS1 player (psx.html in an iframe, so every game starts with a clean emulator) */
const PSX = {
  open(g) {
    if (!g.mid) return toast('Bu oyun bu telefonda eklenmemiş — Kütüphane › Oyun Ekle ile dosyanı ekle.', 'warn');
    this.close(); GameMode.enter();
    const fr = document.createElement('iframe');
    fr.id = 'psxFrame'; fr.allow = 'autoplay; fullscreen; gamepad';
    fr.src = `psx.html#id=${encodeURIComponent(g.mid)}&file=${encodeURIComponent(g.path || 'game.chd')}&lang=${S.lang}`;
    document.body.appendChild(fr); document.body.classList.add('psx-on');
    try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); } catch {}
    try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch {}
  },
  close() {
    const fr = $('#psxFrame'); if (!fr) return;
    fr.remove(); document.body.classList.remove('psx-on'); GameMode.exit(); PlayClock.stop();
    try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch {}
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
};
addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.kizunaPsx === 'exit') PSX.close(); });
async function addOwnGame(c, title, catalogId) {
  if (MOBILE) return addOwnGameMobile(c, title, catalogId);
  if (c === 'ps5') { toast('PS5 için çalışan bir PC emülatörü yok. Resmi PC sürümü varsa İndir butonunu kullan.', 'warn'); return false; }
  const con = CONSOLES[c];
  let path = '';
  if (api) {
    path = await api.pickFile({ filters: [{ name: `${con.short} oyun dosyası`, extensions: con.ext }, { name: 'Tüm dosyalar', extensions: ['*'] }] });
    if (!path) return false;
  } else {
    const f = await pickLocal(con.ext.map(e => '.' + e).join(',')); if (!f) return false; path = f.name;
  }
  if (S.library.some(l => l.path === path)) { toast('Bu dosya zaten kütüphanende', 'warn'); return false; }
  const parts = path.split(/[\\/]/); let fileName = parts.pop().replace(/\.[^.]+$/, '');
  if (/^eboot$/i.test(fileName)) { const i = parts.findIndex(p => /^ps3_game$/i.test(p)); fileName = parts[i > 0 ? i - 1 : parts.length - 1] || fileName; } // PS3/PS4: use the game's folder name
  const cat = catalogId ? GAMES.find(x => x.id === catalogId) : matchCatalog(title || fileName, c);
  const name = title || (cat ? cat.t : fileName);
  S.library.unshift({ id: uid(), title: name, console: c, path, catalogId: cat ? cat.id : null, added: Date.now(), plays: 0 });
  log(`Kütüphaneye eklendi: ${name} (${con.short})`); save();
  toast(`✅ <b>${esc(name)}</b> kütüphaneye eklendi`, 'ok');
  return true;
}
/* PS3 games need Sony's free system software, installed once into RPCS3 */
function firmwareModal(c) {
  const m = openModal(`<h2>${icon('download', 22)} PS3 sistem yazılımı gerekli</h2>
  <p class="muted">RPCS3’ün oyun açabilmesi için resmi PS3 sistem yazılımı bir kez kurulmalı.</p>
  ${api.emu.firmwareAuto ? `<div class="dl-opt"><div><b>Otomatik kur (önerilen)</b><small>Kizuna dosyayı Sony’nin resmi güncelleme sunucusundan indirir, RPCS3 kurar.</small></div><button class="btn primary" id="fwAuto">${icon('download', 14)} İndir ve kur</button></div>
  <p class="muted small">Ya da elle:</p>` : ''}
  <div class="dl-opt"><div><b>1 · Resmi dosyayı indir</b><small>PlayStation sitesinden PS3UPDAT.PUP dosyasını indir.</small></div><button class="btn ghost" id="fwGet">${icon('download', 14)} Siteyi aç</button></div>
  <div class="dl-opt"><div><b>2 · Dosyayı seç</b><small>RPCS3 kurulumu yapar. Bitince oyunu yeniden başlat.</small></div><button class="btn primary" id="fwPick">${icon('folder', 14)} PUP dosyasını seç</button></div>`);
  $('#fwGet', m).onclick = () => openExt(c.fw);
  const fa = $('#fwAuto', m); if (fa) fa.onclick = () => { closeModal(); installFirmware(); };
  $('#fwPick', m).onclick = async () => {
    const r = await api.emu.firmware();
    if (r.ok) { closeModal(); toast('⏳ RPCS3 sistem yazılımını kuruyor. Bitince oyunu yeniden başlat.', 'ok', 7000); }
    else if (r.error) toast(esc(r.error), 'err', 5000);
  };
}
/* The Controller tab's deadzones for the emulator: { l, r } per stick, only once the user set them */
function padDzForEmu() {
  if (!S.padDzSet) return undefined;
  if (!S.padCal || !Object.keys(S.padCal).length) return typeof S.padDeadzone === 'number' ? S.padDeadzone : undefined; // set with the older single slider
  const pad = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(p => p && p.connected !== false && S.padCal[p.id]);
  const c = PadMap.calFor(pad || null); // the connected calibrated pad, else the last one calibrated
  return { l: Math.min(0.5, c.l.dz + Math.hypot(c.l.cx, c.l.cy)), r: Math.min(0.5, c.r.dz + Math.hypot(c.r.cx, c.r.cy)) };
}
async function launch(g) {
  const c = CONSOLES[g.console];
  if (MOBILE) {
    if (g.console !== 'ps1') return toast(`${c.short} oyunları telefonda çalışmıyor — bilgisayardaki Kizuna’da oynayabilirsin.`, 'warn', 5000);
    PSX.open(g); PlayClock.start(g);
    g.plays = (g.plays || 0) + 1; g.lastPlayed = Date.now();
    S.played = [g.title, ...S.played.filter(x => x !== g.title)].slice(0, 50);
    log(`Oynandı: ${g.title} (${c.short})`); save();
    return;
  }
  if (!api) return toast('Oyun başlatma yalnızca Kizuna masaüstü uygulamasında çalışır', 'warn');
  const emu = S.emulators[g.console];
  if (!emu) { toast(`${c.emu} bağlı değil — tek tıkla kur ya da .exe seç`, 'warn'); return emuFixModal(g.console); }
  toast(`🚀 <b>${esc(g.title)}</b> başlatılıyor...`);
  GameMode.enter(); // Kizuna's music, sounds and ambience pause while the game runs
  const ls = launchSettings(g), t0 = Date.now(); // this game's own profile, else the general settings
  const r = await api.launch({ consoleId: g.console, emulator: emu, game: g.path, fullscreen: S.graphics.fullscreen, scale: ls.scale, vsync: S.graphics.vsync !== false, deadzone: ls.deadzone, profile: ls.profile });
  if (!r.ok) {
    if (!r.exited) GameMode.exit(); // if the emulator started and closed, its game-exit event already ended game mode
    if (r.code === 'bios') { api.emu.open(g.console, 'bios'); go('settings', 'emu'); return toast('📁 ' + esc(r.error), 'warn', 8000); }
    if (r.code === 'firmware') return firmwareModal(c);
    return toast(esc(r.error), 'err', 7000);
  }
  PlayClock.start(g, t0);
  g.plays = (g.plays || 0) + 1; g.lastPlayed = Date.now();
  S.played = [g.title, ...S.played.filter(x => x !== g.title)].slice(0, 50);
  log(`Oynandı: ${g.title} (${c.short})`); save();
  if (current === 'library') go('library');
}

/* ---------- Catalog ---------- */
let catFilter = 'all';
VIEWS.catalog = v => {
  const list = GAMES.filter(g => catFilter === 'all' || g.c === catFilter);
  const c = CONSOLES[catFilter];
  const inst = c && (emuInfo[catFilter] || S.emulators[catFilter]);
  v.innerHTML = head(T('nav.catalog'), MOBILE ? 'PS1’den PS5’e efsane oyunlar. Telefonda PS1 oyunları Kizuna’nın içinde, ekrandaki PlayStation tuşlarıyla oynanır.' : 'PS1’den PS5’e efsane oyunlar. Emülatörler tek tıkla Kizuna’ya kurulur; İndir butonu her zaman resmi ve güvenli kaynağı kullanır.')
    + `<div class="tabs">${['all', ...EMU_ORDER].map(k => `<button class="tab ${catFilter === k ? 'on' : ''}" data-cf="${k}">${k === 'all' ? 'Tümü' : `<span class="tab-art">${consoleArt(k, 22)}</span>` + CONSOLES[k].short}<small>${k === 'all' ? GAMES.length : GAMES.filter(g => g.c === k).length}</small></button>`).join('')}</div>`
    + (c ? `<div class="con-strip panel c-${catFilter}"><span class="cs-art">${consoleArt(catFilter, 54)}</span><div><b>${c.name} <small class="muted">(${c.year})</small></b><small>${c.emu ? `Emülatör: ${c.emu} · ${c.status}` : c.status} — ${c.note}</small></div>${c.emu ? (inst ? `<span class="emu-ok">✓ ${c.emu} kurulu</span>` : `<button class="btn sm primary" id="csInstall">${icon('download', 14)} ${c.emu}’u Kizuna’ya kur</button>`) : ''}</div>` : '')
    + catFilterHTML() + `<div class="game-grid" id="catGrid"></div>`;
  bindCatFilters(v, list);
  $$('[data-cf]', v).forEach(b => b.onclick = () => { catFilter = b.dataset.cf; go('catalog'); });
  const ci = $('#csInstall', v); if (ci) ci.onclick = async () => { await installEmu(catFilter); if (current === 'catalog') go('catalog'); };
};
/* ---------- Cover art (fetched by the main process from Wikipedia, cached on disk) ---------- */
const COVERS = {};
const coverImg = id => COVERS[id] ? `<img class="cv-img" src="${esc(COVERS[id])}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
function bindCovers() {
  if (!api || !api.covers) return;
  api.covers.onCover(({ id, u }) => {
    COVERS[id] = u;
    $$(`[data-cover="${CSS.escape(id)}"]`).forEach(el => { if (!el.querySelector('.cv-img')) el.insertAdjacentHTML('afterbegin', coverImg(id)); });
  });
  api.covers.get(GAMES.map(g => [g.id, g.wiki])).then(map => {
    Object.assign(COVERS, map);
    $$('[data-cover]').forEach(el => { if (!el.querySelector('.cv-img') && COVERS[el.dataset.cover]) el.insertAdjacentHTML('afterbegin', coverImg(el.dataset.cover)); });
  }).catch(() => {});
}
function gameCard(g) {
  const saved = S.saved.includes(g.id), owned = S.library.some(l => l.catalogId === g.id);
  return `<article class="gcard" data-game="${g.id}"><div class="cover ${COVERS[g.id] ? 'has-img' : ''}" data-cover="${g.id}" style="${coverStyle(g.t)}">${coverImg(g.id)}${coverInner(g.t, g.c)}${owned ? '<span class="owned">✓ Kütüphanede</span>' : ''}${g.pc ? '<span class="pcb" data-tip="Resmi PC sürümü var">PC</span>' : ''}</div>
  <div class="gbody"><h4 title="${esc(g.t)}">${esc(g.t)}</h4><p>${g.y} · ${esc(g.g)}</p>
  <div class="gact"><button class="btn sm primary" data-dl="${g.id}" data-tip="${g.pc ? 'Resmi mağazadan güvenli indir' : 'Yasal ve güvenli kurulum rehberi'}">${icon('download', 14)} ${T('download')}</button>
  <button class="btn sm ghost" data-add="${g.id}" data-tip="Kendi oyun dosyanı ekle">${icon('plus', 14)}</button>
  <button class="btn sm ghost ${saved ? 'on' : ''}" data-save="${g.id}" data-tip="${saved ? 'Kaydedilenlerden çıkar' : 'Kaydet'}">${icon('saved', 14)}</button></div></div></article>`;
}
function downloadGame(id) {
  const g = GAMES.find(x => x.id === id), c = CONSOLES[g.c], inst = emuInfo[g.c] || S.emulators[g.c];
  log(`İndirme penceresi açıldı: ${g.t}`);
  const steamUrl = 'https://store.steampowered.com/search/?term=' + encodeURIComponent(g.t);
  const m = openModal(`<h2>${icon('download', 22)} ${esc(g.t)}</h2>
  <p class="muted">Kizuna korsan veya değiştirilmiş oyun dosyası dağıtmaz — oyunlar telif hakkıyla korunur. Aşağıdaki yolların hepsi resmi, virüssüz ve yasaldır.</p>
  ${g.pc ? `<div class="dl-opt best"><div><b>🖥️ Resmi PC sürümü — doğrudan Steam’e indir</b><small>Bu oyunun resmi PC sürümü var. Steam yüklüyse oyun sayfası Steam uygulamasında açılır; satın alıp “Yükle” ile doğrudan indirirsin.</small></div><div class="row-btns"><button class="btn primary" id="dlSteam">${icon('download', 14)} Steam’de indir</button><button class="btn ghost sm" id="dlWeb">Tarayıcıda aç</button></div></div>` : ''}
  ${c.emu ? `<div class="dl-opt ${inst ? 'done' : ''}"><div><b>1 · ${c.emu} emülatörü ${inst ? '✓ kurulu' : ''}</b><small>${inst ? 'Emülatör Kizuna’nın içinde hazır.' : 'Tek tıkla resmi kaynağından indirilir ve Kizuna’ya kurulur.'}</small></div>${inst ? '' : `<button class="btn primary" id="dlEmu">${icon('download', 14)} Kizuna’ya kur</button>`}</div>
  <div class="dl-opt"><div><b>2 · Kendi kopyanı yedekle</b><small>Sahip olduğun diski / dijital oyunu kendi konsolundan veya disk sürücünden yedekle.${c.bios ? ' BIOS dosyası da kendi konsolundan alınır.' : ''}</small></div></div>
  <div class="dl-opt"><div><b>3 · Dosyanı Kizuna’ya ekle</b><small>Yedeklediğin dosyayı seç — kütüphanene eklenir ve tek tıkla oynarsın.</small></div><button class="btn primary" id="dlAdd">${icon('plus', 14)} Dosyamı ekle</button></div>`
    : `<div class="dl-opt"><div><b>🎮 Yalnızca PS5’te</b><small>Bu oyunun şu an PC sürümü ve çalışan bir PS5 emülatörü yok. PC’ye çıktığında bu buton seni resmi mağazaya götürecek.</small></div></div>`}
  <p class="safe">${icon('shield', 16)} Sadece resmi kaynaklar · virüs ve korsan yok</p>`);
  const st = $('#dlSteam', m); if (st) st.onclick = () => { openExt('steam://openurl/' + steamUrl); toast('Steam uygulaması açılıyor 🔒 — Steam yüklü değilse “Tarayıcıda aç”a bas', 'ok', 5000); };
  const wb = $('#dlWeb', m); if (wb) wb.onclick = () => openExt(steamUrl);
  const em = $('#dlEmu', m); if (em) em.onclick = () => { closeModal(); installEmu(g.c); };
  const ad = $('#dlAdd', m); if (ad) ad.onclick = () => addGameModal(id);
}
function toggleSave(id) {
  const i = S.saved.indexOf(id);
  if (i >= 0) { S.saved.splice(i, 1); toast('Kaydedilenlerden çıkarıldı'); } else { S.saved.unshift(id); toast('⭐ Kaydedilenlere eklendi', 'ok'); log('Kaydedildi: ' + GAMES.find(g => g.id === id).t); }
  save();
}
function openGame(id) {
  const g = GAMES.find(x => x.id === id), c = CONSOLES[g.c];
  const lib = S.library.find(l => l.catalogId === id);
  openModal(`<div class="gm"><div class="gm-cover cover ${COVERS[id] ? 'has-img' : ''}" data-cover="${id}" style="${coverStyle(g.t)}">${coverImg(id)}${coverInner(g.t, g.c)}</div>
  <div class="gm-info"><span class="cbadge c-${g.c}">${c.name}</span><h2>${esc(g.t)}</h2><p class="muted">${g.y} · ${esc(g.g)}</p>
  <p>Emülatör: <b>${c.emu || 'yok'}</b> · ${c.status}${g.pc ? ' · <b class="ok">Resmi PC sürümü var</b>' : ''}</p>
  <div class="gm-actions">${lib ? `<button class="btn primary" id="gmPlay">${icon('play', 16)} ${T('play')}</button>` : ''}
  <button class="btn ${lib ? 'ghost' : 'primary'}" id="gmDl">${icon('download', 16)} ${T('download')}</button>
  ${g.c !== 'ps5' ? `<button class="btn ghost" id="gmAdd">${icon('plus', 16)} Dosyamı ekle</button>` : ''}
  <button class="btn ghost ${S.saved.includes(id) ? 'on' : ''}" id="gmSave">${icon('saved', 16)} ${T('save')}</button></div>
  <p class="safe">${icon('shield', 16)} Kizuna yalnızca resmi ve güvenli kaynaklara yönlendirir.</p></div></div>`, 'wide');
  if (lib) $('#gmPlay').onclick = () => { closeModal(); launch(lib); };
  $('#gmDl').onclick = () => downloadGame(id);
  const a = $('#gmAdd'); if (a) a.onclick = () => addGameModal(id);
  $('#gmSave').onclick = e => { toggleSave(id); e.currentTarget.classList.toggle('on'); if (current === 'catalog' || current === 'saved') go(current); };
}
/* In-view clicks (handled in one place) */
$('#view').addEventListener('click', e => {
  const t = e.target.closest('[data-dl],[data-add],[data-save],[data-play],[data-del],[data-game],[data-go]');
  if (!t || !$('#view').contains(t)) return;
  const d = t.dataset;
  if (d.dl) return downloadGame(d.dl);
  if (d.add) return addGameModal(d.add);
  if (d.save) { toggleSave(d.save); return go(current); }
  if (d.play) { const g = S.library.find(x => x.id === d.play); if (g) launch(g); return; }
  if (d.del) return libAction(d.del, 'del');
  if (d.game) return openGame(d.game);
  if (d.go) return go(d.go);
});

/* ---------- Saved / History: library-plus.js (favorites, pinned profiles, play sessions) ---------- */

/* ---------- Profile (mine) ---------- */
let pfEdit = false;
/* Profile body: only the most recently played games (newest first) */
function recentPlayedHTML() {
  const list = S.played.slice(0, 12).map(t => {
    const lib = S.library.filter(l => l.title === t && l.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed)[0] || S.library.find(l => l.title === t);
    const g = GAMES.find(x => x.t === t || (lib && x.id === lib.catalogId));
    return { t, c: (lib && lib.console) || (g && g.c) || 'ps1', id: g && g.id, when: lib && lib.lastPlayed, plays: lib && lib.plays };
  });
  if (!list.length) return '<p class="muted pf-empty">Henüz oynanan oyun yok</p>';
  return `<div class="recent-grid">${list.map(r => `<article class="recent-it" ${r.id ? `data-game="${r.id}"` : ''}>
    <div class="cover ${r.id && COVERS[r.id] ? 'has-img' : ''}" ${r.id ? `data-cover="${r.id}"` : ''} style="${coverStyle(r.t)}">${r.id ? coverImg(r.id) : ''}${coverInner(r.t, r.c)}</div>
    <div><b title="${esc(r.t)}">${esc(r.t)}</b><small class="muted">${CONSOLES[r.c].short}${r.when ? ' · ' + fmtDate(r.when) : ''}${r.plays ? ' · ' + r.plays + ' kez' : ''}</small></div></article>`).join('')}</div>`;
}
VIEWS.profile = v => {
  const p = S.profile;
  v.innerHTML = `<div class="profile">
  <div class="pf-banner" ${p.banner ? `data-mid="${p.banner}" data-mtype="${esc(p.bannerType)}" data-crop="${esc(JSON.stringify(p.bannerCrop || null))}"` : ''}></div>
  <div class="pf-head"><div class="pf-av">${meAvatar(132)}</div>
   <button class="pf-pen ${pfEdit ? 'on' : ''}" id="pfPen" data-tip="${pfEdit ? 'Düzenleme panelini kapat' : 'Profili özelleştir'}">${icon('pencil', 20)}</button>
   <div class="pf-id"><h1>${esc(p.name)}</h1><p class="muted"><i class="dot" style="background:${STATUS[p.status][1]}"></i>${STATUS[p.status][0]}${S.privacy.hideJoin ? '' : ' · Katıldı: ' + fmtDate(p.joined || Date.now())}</p><p>${esc(p.bio) || '<span class="muted">Hakkımda yazısı yok</span>'}</p></div>
   ${S.library.length ? `<button class="pf-stat" data-go="library" data-tip="Kütüphanendeki oyunlar"><span>Oyunlar</span><b>${S.library.length}</b></button>` : ''}</div>
  <section class="card pf-editor ${pfEdit ? '' : 'hidden'}" id="pfEditor"><h3>${icon('pencil', 18)} Profili özelleştir</h3>
   <div class="pf-ed-grid">
    <div class="pf-ed-media">
     <button class="pf-ed-tile" id="pfAv"><span class="pf-ed-prev">${meAvatar(86)}</span><b>Profil resmi</b><small>Fotoğraf, GIF veya video · kırpabilirsin</small></button>
     <button class="pf-ed-tile wide" id="pfBanner"><span class="pf-ed-prev bn" ${p.banner ? `data-mid="${p.banner}" data-mtype="${esc(p.bannerType)}" data-crop="${esc(JSON.stringify(p.bannerCrop || null))}"` : ''}></span><b>Kapak (profil arka planı)</b><small>Fotoğraf, GIF veya video · kırpabilirsin</small></button>
     ${p.avatar || p.banner ? `<div class="row-btns">${p.avatar ? '<button class="btn sm ghost" id="pfAvCrop">✂️ Profil resmini kırp</button>' : ''}${p.banner ? '<button class="btn sm ghost" id="pfBnCrop">✂️ Kapağı kırp</button>' : ''}</div>` : ''}
    </div>
    <div class="pf-ed-fields">
     <div class="field"><label>Kullanıcı adı</label><input id="pfName" maxlength="20" value="${esc(p.name)}"></div>
     <div class="field"><label>Hakkımda</label><textarea id="pfBio" rows="3" maxlength="160">${esc(p.bio)}</textarea></div>
     <div class="field"><label>Durum</label><select data-k="profile.status">${Object.entries(STATUS).map(([k, s]) => `<option value="${k}">${s[0]}</option>`).join('')}</select></div>
     <div class="field row"><label>Profil oluşturma tarihimi gizle</label><label class="switch"><input type="checkbox" data-k="privacy.hideJoin"><i></i></label></div>
     <div class="row-btns"><button class="btn primary" id="pfSave">${icon('check', 16)} Kaydet</button><button class="btn ghost" id="pfCancel">Vazgeç</button></div>
    </div>
   </div></section>
  <section class="card pf-recent"><h3>🕒 En son oynananlar</h3>${recentPlayedHTML()}</section>
  </div>`;
  bindKeys(v); bindThemeTiles(v);
  $('#pfPen').onclick = () => { pfEdit = !pfEdit; go('profile'); if (pfEdit) setTimeout(() => { const e = $('#pfEditor'); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 60); };
  $('#pfCancel').onclick = () => { pfEdit = false; go('profile'); };
  $('#pfSave').onclick = async () => {
    const n = $('#pfName').value.trim(), bio = $('#pfBio').value;
    if (n.length < 3) return toast('Kullanıcı adı en az 3 karakter olmalı', 'warn');
    if (hasProfanity(n) || hasProfanity(bio)) return toast('Profilinde uygunsuz kelime olamaz', 'err');
    S.profile.name = n; S.profile.bio = bio; save(); updateMe(); toast('Profil kaydedildi ✓', 'ok');
    pfEdit = false; go('profile'); // the editor closes after saving; the pencil opens it again
  };
  const up = async (key) => {
    const f = await pickLocal('image/*,video/*'); if (!f) return;
    if (f.size > 80e6) return toast('Dosya çok büyük (en fazla 80 MB)', 'err');
    const url = URL.createObjectURL(f);
    cropModal(key, url, f.type || '', null, async crop => {
      const m = await storeMedia(f); S.profile[key] = m.id; S.profile[key + 'Type'] = m.type; S.profile[key + 'Crop'] = crop; save(); updateMe(); go('profile');
      toast(key === 'avatar' ? 'Profil resmi güncellendi ✓' : 'Kapak güncellendi ✓', 'ok');
    }, () => URL.revokeObjectURL(url));
  };
  const recrop = async key => {
    const url = await mediaURL(S.profile[key]); if (!url) return;
    cropModal(key, url, S.profile[key + 'Type'], S.profile[key + 'Crop'], async crop => {
      S.profile[key + 'Crop'] = crop; save(); updateMe(); go('profile'); toast('Kırpma kaydedildi ✓', 'ok');
    });
  };
  $('#pfAv').onclick = () => up('avatar');
  $('#pfBanner').onclick = () => up('banner');
  const ac = $('#pfAvCrop'); if (ac) ac.onclick = () => recrop('avatar');
  const bc = $('#pfBnCrop'); if (bc) bc.onclick = () => recrop('banner');
};
/* Crop panel: drag to move, wheel / slider to zoom. Left: reset button, right: save button. */
function cropModal(kind, url, type, start, onSave, onClose) {
  const isAv = kind === 'avatar';
  const init = { x: 50, y: 50, z: 1 }, prev = start ? { ...start } : { ...init };
  let c = { ...prev };
  const m = openModal(`<h2>✂️ ${isAv ? 'Profil resmini kırp' : 'Kapağı kırp'}</h2>
    <p class="muted small">Sürükleyerek konumlandır, kaydırıcı ya da fare tekerleğiyle yakınlaştır. ${(type || '').startsWith('video') || /gif/.test(type) ? 'GIF ve videolar hareketli kalır.' : ''}</p>
    <div class="crop-stage ${isAv ? 'av' : 'bn'}" id="cropStage"><div class="crop-media" id="cropMedia">${mediaHTML(esc(url), type)}</div><div class="crop-mask"></div></div>
    <div class="field crop-zoom"><label>🔍 Yakınlaştırma</label><input type="range" id="cropZ" min="1" max="4" step="0.01" value="${c.z}"></div>
    <div class="crop-actions"><button class="btn ghost" id="cropReset">↺ Eski haline döndür</button><span class="muted small" id="cropInfo"></span><button class="btn primary" id="cropSave">${icon('check', 16)} Kaydet</button></div>`, 'crop-card');
  const stage = $('#cropStage', m), el = () => $('#cropMedia img, #cropMedia video', m);
  const apply = () => { const e = el(); if (e) e.setAttribute('style', cropStyle(c)); $('#cropZ', m).value = c.z; $('#cropInfo', m).textContent = `${Math.round(c.z * 100)}%`; };
  apply();
  let drag = null;
  stage.onpointerdown = e => { drag = { x: e.clientX, y: e.clientY, c: { ...c } }; stage.setPointerCapture(e.pointerId); stage.classList.add('drag'); };
  stage.onpointermove = e => {
    if (!drag) return;
    const r = stage.getBoundingClientRect(), k = 100 / (c.z * 1.0);
    c.x = Math.min(100, Math.max(0, drag.c.x - (e.clientX - drag.x) / r.width * k));
    c.y = Math.min(100, Math.max(0, drag.c.y - (e.clientY - drag.y) / r.height * k));
    apply();
  };
  stage.onpointerup = stage.onpointercancel = () => { drag = null; stage.classList.remove('drag'); };
  stage.onwheel = e => { e.preventDefault(); c.z = Math.min(4, Math.max(1, +(c.z - e.deltaY * 0.0015).toFixed(2))); apply(); };
  $('#cropZ', m).oninput = e => { c.z = +e.target.value; apply(); };
  $('#cropReset', m).onclick = () => { c = { ...init }; apply(); toast('Kırpma sıfırlandı — orijinal görünüm'); };
  $('#cropSave', m).onclick = async () => { const out = { x: +c.x.toFixed(1), y: +c.y.toFixed(1), z: +c.z.toFixed(2) }; closeModal(); await onSave(out.z === 1 && out.x === 50 && out.y === 50 ? null : out); onClose && onClose(); };
  const mo = new MutationObserver(() => { if ($('#modal').classList.contains('hidden')) { mo.disconnect(); onClose && onClose(); } });
  mo.observe($('#modal'), { attributes: true, attributeFilter: ['class'] });
}

/* ---------- Automatic updates (GitHub Releases) ---------- */
let updToastShown = false;
function bindUpdateEvents() {
  if (!api || !api.update) return;
  api.update.onState(st => {
    renderUpdateSettings();
    if (st.state === 'downloaded' && !updToastShown) {
      updToastShown = true;
      log('Güncelleme indirildi: v' + st.version);
      showUpdatePrompt(st);
    }
  });
}
/* In-app update prompt: appears as soon as a new version has been downloaded */
function showUpdatePrompt(st) {
  const busy = !$('#app').classList.contains('hidden') && document.body.classList.contains('banned');
  if (busy || $('#app').classList.contains('hidden')) { // during setup or a ban: don't interrupt
    toast(`⬆️ Kizuna <b>v${esc(st.version)}</b> hazır — Kizuna’yı kapatınca kendiliğinden kurulur.`, 'ok', 9000);
    return;
  }
  const notes = String(st.notes || '').split('\n').filter(l => l.trim() && !/^Kizuna v/i.test(l) && !/teşekkür/i.test(l)).slice(0, 10);
  const m = openModal(`<div class="upd-prompt"><div class="wn-head">${logoSVG(56, 'up')}<div><small>Yeni güncelleme hazır</small><h2>Kizuna v${esc(st.version)}</h2></div></div>
    <p class="muted">Yeni sürüm arka planda indirildi. Şimdi güncellemek istersen Kizuna birkaç saniyeliğine kapanıp yeni sürümle yeniden açılır.</p>
    ${notes.length ? `<div class="upd-notes"><b>Bu sürümde neler var?</b><ul>${notes.map(l => `<li>${esc(l.replace(/^[•\-*]\s*/, ''))}</li>`).join('')}</ul></div>` : ''}
    <div class="row-btns upd-btns"><button class="btn ghost" id="updLater">Daha sonra</button><button class="btn primary big" id="updNow">⬆️ Şimdi güncelle</button></div>
    <p class="muted small">“Daha sonra” dersen güncelleme Kizuna’yı kapattığında kendiliğinden kurulur.</p></div>`, 'upd-card');
  $('#updLater', m).onclick = () => { closeModal(); toast('Tamam — Kizuna’yı kapattığında güncelleme kendiliğinden kurulacak'); };
  $('#updNow', m).onclick = e => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'Kuruluyor…'; api.update.install(); };
}
async function renderUpdateSettings() {
  const box = $('#updSet'); if (!box) return;
  if (!api || !api.update) { box.innerHTML = '<p class="muted">Otomatik güncelleme Kizuna masaüstü uygulamasında çalışır.</p>'; return; }
  const st = await api.update.status();
  const txt = {
    idle: 'Güncellemeler otomatik denetleniyor.', checking: '🔄 GitHub’da yeni sürüm aranıyor…',
    none: '✅ Kizuna güncel.', downloading: `⬇️ v${esc(st.version || '')} indiriliyor… %${st.percent || 0}`,
    downloaded: `⬆️ v${esc(st.version || '')} indirildi — kurulmaya hazır.`, error: '⚠️ ' + esc(st.error || 'Hata')
  }[st.state] || '';
  box.innerHTML = `<div class="ai-state ${st.state === 'error' ? 'off' : 'on'}"><b>Kizuna v${esc(st.current)}</b><small>${st.enabled ? txt : 'Otomatik güncelleme yalnızca kurulum dosyasıyla kurulmuş Kizuna’da çalışır.'}</small></div>
    ${st.state === 'downloading' ? `<div class="upd-bar"><i style="width:${st.percent || 0}%"></i></div>` : ''}
    <div class="row-btns">${st.state === 'downloaded' ? `<button class="btn primary" id="updInstall">Yeniden başlat ve güncelle</button>` : `<button class="btn ghost" id="updCheck" ${!st.enabled || st.state === 'checking' || st.state === 'downloading' ? 'disabled' : ''}>Güncellemeleri denetle</button>`}</div>`;
  const c = $('#updCheck'); if (c) c.onclick = async () => { const r = await api.update.check(); if (!r.ok && r.error) toast(esc(r.error), 'warn'); };
  const i = $('#updInstall'); if (i) i.onclick = () => { i.disabled = true; i.textContent = 'Kuruluyor…'; api.update.install(); };
}
/* ---------- Kizuna AI ---------- */
VIEWS.ai = v => {
  if (!S.aiChat.length) S.aiChat.push({ from: 'ai', text: I18n.fmt('Hoş geldin {0}! 👋 Ben **Kizuna AI**. Nasılsın? Sana oyun önerebilir, temayı veya arayüz yılını değiştirebilir, müzik açabilir ya da Kizuna’yı anlatabilirim.', S.profile.name), time: Date.now() });
  v.innerHTML = `<div class="ai-wrap panel"><header class="ai-head">${logoSVG(52, 'ai')}<div><h1>Kizuna AI</h1><p class="muted">Oyun asistanın — sohbet et, öneri al, ayarları söyle yapayım.</p></div><span class="ai-badge" id="aiBadge">…</span><button class="btn sm ghost" id="aiClear">Sohbeti temizle</button></header>
  <div class="msgs" id="aiMsgs"></div><div class="typing hidden" id="aiTyping">Kizuna AI düşünüyor<span>.</span><span>.</span><span>.</span></div>
  <div class="chips ai-chips">${['Merhaba, nasılsın?', 'Bana PS2 oyunu öner', 'Korku oyunu öner', 'Temayı Vice Hawaii yap', 'Yılı 2077 yap', 'Rock müzik aç', 'Nasıl oyun eklerim?', 'Bir şaka yap'].map(c => `<button class="chip" data-q="${esc(c)}">${c}</button>`).join('')}</div>
  <div class="composer"><textarea id="aiIn" rows="1" placeholder="Kizuna AI’ye bir şey yaz..."></textarea><button class="btn primary send" id="aiSend">${icon('send', 18)}</button></div></div>`;
  renderAi();
  const inp = $('#aiIn');
  const send = () => { const t = inp.value; inp.value = ''; aiSend(t); };
  $('#aiSend').onclick = () => { if (aiBusy && api && api.ai) { if (aiMode === 'local') api.llm.stop(); else api.ai.stop(); } else send(); };
  inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  $$('[data-q]', v).forEach(b => b.onclick = () => aiSend(b.dataset.q));
  $('#aiClear').onclick = () => { if (aiBusy) return; S.aiChat = []; save(); if (api && api.ai) api.ai.reset(); go('ai'); };
  setAiBusy(aiBusy);
  aiStatus().then(st => {
    const b = $('#aiBadge'); if (!b) return;
    const loc = st.local && st.local.installed;
    b.className = 'ai-badge ' + (st.hasKey || loc ? 'on' : 'off');
    b.innerHTML = st.hasKey ? `● Claude bağlı` : loc ? `● Yerel model` : `○ Çevrimdışı mod`;
    b.dataset.tip = st.hasKey ? `Gerçek yapay zekâ: ${st.model}` : loc ? `İnternetsiz çalışan yerel dil modeli: ${st.local.name}` : (st.desktop ? 'Gerçek sohbet için Ayarlar › Kizuna AI’den yerel modeli indir ya da API anahtarı ekle' : 'Gerçek yapay zekâ masaüstü uygulamasında çalışır');
    b.onclick = () => go('settings', 'ai');
  });
  inp.focus();
};
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
function renderAi() {
  const box = $('#aiMsgs'); if (!box) return;
  box.innerHTML = S.aiChat.map((m, i) => m.from === 'me'
    ? `<div class="msg mine"><div class="m-col"><div class="bubble">${esc(m.text)}</div><time>${fmtTime(m.time)}</time></div></div>`
    : `<div class="msg"><span class="ai-av">${logoSVG(30, 'am' + i)}</span><div class="m-col"><div class="bubble ${m.warn ? 'warn' : ''}">${m.live && !m.text ? '<span class="dots"><i></i><i></i><i></i></span>' : md(m.text)}${m.live && m.text ? '<span class="cursor"></span>' : ''}${m.actions ? `<div class="ai-acts">${m.actions.map(a => `<button class="btn sm primary" data-act="${esc(a.act)}">${esc(a.label)}</button>`).join('')}</div>` : ''}${m.chips ? `<div class="ai-done">${m.chips.map(c => `<span>⚡ ${esc(actionLabel(c))}</span>`).join('')}</div>` : ''}</div><time>${fmtTime(m.time)}</time></div></div>`).join('');
  $$('[data-act]', box).forEach(b => b.onclick = () => runAction(b.dataset.act));
  box.scrollTop = box.scrollHeight;
}
function aiSend(text) {
  text = String(text || '').trim(); if (!text) return;
  const lvl = profanityLevel(text);
  if (lvl) {
    S.aiChat.push({ from: 'me', text: '•••••• (uygunsuz içerik gizlendi)', time: Date.now() });
    const next = nextBanDays(lvl);
    if (!S.aiWarned) {
      S.aiWarned = true;
      S.aiChat.push({ from: 'ai', warn: true, time: Date.now(), text: `⚠️ **Lütfen uygunsuz kelimeler yazmayınız.** Eğer uygunsuz kelimeleri yazmaya devam ederseniz **${next} günlük ban** yiyeceksiniz — ve her tekrarında süre iki katına çıkar.` });
      save(); renderAi(); AudioEngine.alarm(); return;
    }
    S.aiChat.push({ from: 'ai', warn: true, time: Date.now(), text: `⛔ Uyarıma rağmen devam ettin. **20 saniye** sonra **${next} günlük** ban otomatik olarak başlayacak.` });
    save(); renderAi(); startPreBan(lvl); return;
  }
  if (aiBusy) return toast('Kizuna AI hâlâ cevap yazıyor…', 'warn');
  S.aiChat.push({ from: 'me', text, time: Date.now() }); S.aiChat = S.aiChat.slice(-120); save(); renderAi();
  aiStatus().then(st => { if (st.hasKey) aiSendReal(text); else if (st.local && st.local.installed) aiSendLocal(text); else aiSendOffline(text); });
}
/* ---- Real AI (Claude) ---- */
let aiBusy = false, aiMode = '';
async function aiStatus() {
  if (!api || !api.ai) return { hasKey: false, desktop: false };
  let local = null; try { local = api.llm ? await api.llm.status() : null; } catch {}
  try { return { ...(await api.ai.status()), desktop: true, local }; } catch { return { hasKey: false, desktop: true, local }; }
}
/* ---- Offline local model (llm.js): a real conversation without internet or an API key ---- */
async function aiSendLocal(text) {
  // short, clear commands ("temayı hawaii yap", "müziği durdur") are done right away, like voice commands
  const c = VoiceCmd.parse(text), short = text.trim().split(/\s+/).length <= 6;
  if (c && short && c.score >= 1 && !/^(search|scroll|back|game-lib|play)/.test(c.act)) {
    handleCommand(text, c, true);
    S.aiChat.push({ from: 'ai', time: Date.now(), text: I18n.t('Tamamdır! ✓'), chips: cmdChip(c) }); save(); if (current === 'ai') renderAi();
    return;
  }
  setAiBusy(true); aiMode = 'local';
  const history = S.aiChat.filter(m => !m.warn && !m.live && m.text).slice(-13, -1).map(m => ({ role: m.from === 'me' ? 'user' : 'assistant', content: String(m.text).slice(0, 2000) }));
  const msg = { from: 'ai', text: '', time: Date.now(), live: true };
  S.aiChat.push(msg); if (current === 'ai') renderAi();
  api.ai.onDelta(t => { msg.text += t; if (current === 'ai') updateLiveBubble(msg); });
  const r = await api.llm.chat({ messages: [...history, { role: 'user', content: text }], context: aiContext() + '\n' + aiFacts([text, ...history.slice(-3).map(m => m.content)].join(' ')), lang: S.lang });
  delete msg.live; setAiBusy(false); aiMode = '';
  msg.text = msg.text.trim();
  if (!r.ok) { msg.warn = !r.aborted; msg.text = (msg.text ? msg.text + '\n\n' : '') + (r.aborted ? '⏹ Durduruldu.' : '⚠️ ' + r.error); }
  if (!msg.text) msg.text = '…';
  if (hasProfanity(msg.text)) msg.text = 'Bu cevabı gösteremiyorum. Başka bir şey sorar mısın?';
  save(); if (current === 'ai') renderAi();
}
/* A small model makes up years and platforms: give it the true catalog rows that fit the question
   (games named in it or in the last answers, and the console / genre asked about) */
const AI_GENRES = { 'RPG': /\b(rpg|rol)/, 'Aksiyon': /\b(aksiyon|action)/, 'Yarış': /\b(yaris|araba|racing|race)/, 'Macera': /\b(macera|adventure)/, 'Platform': /\bplatform/, 'Korku': /\b(korku|horror|scary)/, 'Açık Dünya': /\b(acik dunya|open world|sandbox)/, 'FPS': /\b(fps|nisanci|shooter|savas)/, 'Dövüş': /\b(dovus|fighting|fight)/, 'Gizlilik': /\b(gizlilik|stealth|sizma)/, 'Strateji': /\b(strateji|strategy)/, 'Spor': /\b(spor|futbol|sport|football|basketbol)/ };
function aiFacts(q) {
  const t = fold(q).replace(/playstation\s*/g, 'ps').replace(/\bps\s+(\d)/g, 'ps$1');
  const cons = (t.match(/\bps[1-5]\b/g) || []).map(s => s.slice(2));
  const gen = Object.keys(AI_GENRES).filter(g => AI_GENRES[g].test(t));
  const named = GAMES.filter(g => { const n = fold(g.t).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); return n.length > 3 && t.includes(n); });
  const pick = GAMES.filter(g => !named.includes(g) && (cons.length || gen.length) && (!cons.length || cons.includes(g.c.slice(2))) && (!gen.length || gen.includes(g.g)));
  const rows = [...named, ...pick.slice(0, 14)].slice(0, 18);
  if (!rows.length) return '';
  return 'Kizuna kataloğundan DOĞRU bilgiler (oyun adı | konsol | çıkış yılı | tür). Oyun önerirken önce bunlardan seç ve yıl/konsol bilgisini buradan al:\n'
    + rows.map(g => `${g.t} | ${CONSOLES[g.c].short} | ${g.y} | ${g.g}`).join('\n');
}
const cmdChip = c => { const [k, v] = c.act.split(':'); return k === 'theme' ? ['theme:' + c.arg] : k === 'year' ? ['year:' + c.arg] : k === 'go' ? ['go:' + v] : k === 'music' && v === 'stop' ? ['music:stop'] : k === 'game' && c.arg.cat ? ['game:' + c.arg.cat] : undefined; };
function aiContext() {
  return `kullanıcı adı: ${S.profile.name}; arayüz dili: ${S.lang} (${(LANGS[S.lang] || {}).name || ''}); tema: ${S.theme}; arayüz yılı: ${S.year}; çalan müzik: ${Music.playing ? Music.cur : 'yok'}; `
    + `kütüphanedeki oyunlar: ${S.library.map(g => g.title).slice(0, 30).join(', ') || 'boş'}; son oynananlar: ${S.played.slice(0, 10).join(', ') || 'yok'}; `
    + `bağlı emülatörler: ${Object.entries(S.emulators).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(', ') || 'yok'}; şu an: ${new Date().toLocaleString('tr-TR')}`;
}
const AI_GAMES = () => GAMES.map(g => `${g.id} | ${g.t} | ${CONSOLES[g.c].short} | ${g.y} | ${g.g}${g.pc ? ' | resmi PC sürümü var' : ''}`).join('\n');
function setAiBusy(b) {
  aiBusy = b;
  const s = $('#aiSend'); if (!s) return;
  s.innerHTML = b ? icon('x', 18) : icon('send', 18);
  s.dataset.tip = b ? 'Cevabı durdur' : 'Gönder';
  s.classList.toggle('danger', b); s.classList.toggle('primary', !b);
}
function updateLiveBubble(m) {
  const b = $('#aiMsgs .msg:last-child .bubble'); if (!b) return;
  b.innerHTML = md(m.text) + '<span class="cursor"></span>';
  const box = $('#aiMsgs'); box.scrollTop = box.scrollHeight;
}
async function aiSendReal(text) {
  setAiBusy(true);
  const msg = { from: 'ai', text: '', time: Date.now(), live: true };
  S.aiChat.push(msg); if (current === 'ai') renderAi();
  api.ai.onDelta(t => { msg.text += t; if (current === 'ai') updateLiveBubble(msg); });
  api.ai.onAction(a => runAction(a));
  const r = await api.ai.chat({ text, context: aiContext(), games: AI_GAMES() });
  delete msg.live; setAiBusy(false);
  msg.text = msg.text.trim();
  if (!r.ok) {
    msg.warn = !r.aborted;
    msg.text = (msg.text ? msg.text + '\n\n' : '') + (r.aborted ? '⏹ Durduruldu.' : '⚠️ ' + r.error);
    if (/anahtar/i.test(r.error || '')) msg.actions = [{ label: '🔑 Kizuna AI ayarları', act: 'aiset:1' }];
  } else if (r.refused) {
    msg.text = (msg.text ? msg.text + '\n\n' : '') + 'Bu isteğe yardımcı olamıyorum. Başka bir konuda sohbet edelim mi? 🎮';
  }
  if (r.actions && r.actions.length) msg.chips = r.actions;
  if (!msg.text) msg.text = msg.chips ? '✓ Tamamdır!' : '…';
  if (hasProfanity(msg.text)) msg.text = 'Bu cevabı gösteremiyorum. Başka bir şey sorar mısın?';
  save(); if (current === 'ai') renderAi();
}
/* ---- Offline mode (rule-based replies when there is no API key) ---- */
function aiSendOffline(text) {
  const t = $('#aiTyping'); if (t) t.classList.remove('hidden');
  setTimeout(() => {
    const r = aiReply(text); r.text = I18n.t(r.text);
    const tt = $('#aiTyping'); if (tt) tt.classList.add('hidden');
    S.aiChat.push({ from: 'ai', time: Date.now(), ...r }); save();
    if (current === 'ai') renderAi();
    if (r.auto) runAction(r.auto);
  }, 600 + Math.random() * 900);
}
function recommend(t) {
  const con = ['ps1', 'ps2', 'ps3', 'ps4', 'ps5'].find(c => t.includes(c) || t.includes(c.replace('ps', 'ps ')));
  const genres = { korku: 'Korku', horror: 'Korku', rpg: 'RPG', yaris: 'Yarış', racing: 'Yarış', aksiyon: 'Aksiyon', action: 'Aksiyon', dovus: 'Dövüş', fighting: 'Dövüş', platform: 'Platform', macera: 'Macera', 'acik dunya': 'Açık Dünya', gizlilik: 'Gizlilik', spor: 'Spor' };
  const gk = Object.keys(genres).find(k => t.includes(k));
  let list = GAMES.filter(g => (!con || g.c === con) && (!gk || g.g === genres[gk]));
  if (!list.length) list = GAMES;
  const picks = [...list].sort(() => Math.random() - 0.5).slice(0, 3);
  return {
    text: `İşte sana ${con ? CONSOLES[con].short + ' ' : ''}${gk ? genres[gk].toLowerCase() + ' ' : ''}önerilerim 🎮\n${picks.map(g => `• **${g.t}** (${CONSOLES[g.c].short}, ${g.y}) — ${g.g}`).join('\n')}`,
    actions: picks.map(g => ({ label: g.t, act: 'game:' + g.id }))
  };
}
function aiReply(raw) {
  const t = ' ' + fold(raw) + ' ';
  const has = (...w) => w.some(x => t.includes(x));
  const name = S.profile.name;
  if (has('nasilsin', 'naber', 'ne haber', 'how are you', 'nasil gidiyor')) return { text: pick([`Harikayım, teşekkürler ${name}! Devrelerim serin, katanam keskin ⚔️ Sen nasılsın?`, 'Çok iyiyim! Bugün oyun oynamak için mükemmel bir gün 🎮 Sende durumlar nasıl?']) };
  if (has(' merhaba', ' selam', ' hey ', ' hello', ' hi ', 'gunaydin', 'iyi aksam', 'iyi geceler', 'slm')) return { text: pick([`Selam ${name}! 👋 Bugün ne yapmak istersin? Oyun önerisi, tema, müzik... hepsi bende.`, `Merhaba ${name}! Kizuna’ya tekrar hoş geldin ✨ Nasılsın?`]) };
  if (has('iyiyim', 'super', 'harika', 'fena degil', ' good', ' fine')) return { text: 'Buna çok sevindim! 😊 Hadi sana güzel bir oyun bulalım mı? “Bana RPG öner” yazabilirsin.' };
  if (has('kotuyum', 'uzgun', 'canim sikkin', 'sad')) return { text: 'Üzüldüm 💚 Biraz rahatlatıcı müzik açayım mı? Ya da sakin bir oyun öneririm: **Journey** ya da **Astro Bot** çok iyi gelir.', actions: [{ label: '🌸 Rahatlatıcı müzik aç', act: 'music:sakura' }] };
  if (has('oner', 'tavsiye', 'recommend', 'ne oynasam', 'ne oynayayim')) return recommend(t);
  if (has('hawaii', 'pembe', 'vice', 'gta')) return { text: '🌴 **Vice Hawaii** teması açılıyor — pembe gün batımı, palmiyeler ve neon!', auto: 'theme:hawaii' };
  const y = raw.match(/\b(1[89]\d\d|2\d\d\d)\b/);
  if (y && has('yil', 'year', 'yap', 'arayuz', 'git')) return { text: `🕰️ Arayüz **${y[1]}** yılına göre şekilleniyor: **${ERA_NAMES[eraFor(+y[1])]}**!`, auto: 'year:' + y[1] };
  if (has('tema', 'renk', 'theme')) return { text: 'Hangi temayı istersin? 🎨', actions: THEMES.map(th => ({ label: th.name, act: 'theme:' + th.id })) };
  if (has('rock', 'aksiyon muzik', 'metal')) return { text: '🎸 Rock zamanı! **Katana Fırtınası** çalıyor.', auto: 'music:katana' };
  if (has('muzik', 'sarki', 'music')) return { text: 'Hangi tarz? 🎧', actions: [{ label: '🌸 Rahatlatıcı', act: 'music:sakura' }, { label: '🌧️ Lo-fi', act: 'music:yagmur' }, { label: '🎸 Rock', act: 'music:katana' }, { label: '⚡ Aksiyon', act: 'music:neon' }, { label: '🔇 Durdur', act: 'music:stop' }] };
  if (has('oyun ekle', 'nasil oyna', 'emulator', 'iso', 'bios')) return { text: 'Oyun eklemek çok kolay:\n1. **Ayarlar › Emülatörler**’de konsolun emülatörü için **Kizuna’ya kur**’a bas — tek tıkla kurulur.\n2. Kendi diskinden/kopyandan aldığın oyun yedeğini **Kütüphane › Oyun Ekle** ile seç.\n3. **Oyna**’ya bas! 🎮', actions: [{ label: 'Emülatör ayarları', act: 'go:settings' }, { label: 'Kütüphane', act: 'go:library' }] };
  if (has('ban', 'kufur', 'kural', 'ceza')) return { text: 'Kizuna kuralları basit: saygılı ol 💚 Ceza süresi suçun ağırlığına göre:\n• **Küfür:** ilk seferde **1 gün**\n• **Başkasına ağır hakaret:** ilk seferde **3 gün**\nAynı ihlali her tekrarlayışta süre **iki katına** çıkar (1 → 2 → 4 → 8 gün…). Bana uygunsuz yazarsan önce uyarırım; devam edersen 20 saniye sonra ban başlar.' };
  if (has('emulator kur', 'emulatoru kur', 'duckstation', 'pcsx2', 'rpcs3', 'shadps4')) return { text: 'Emülatörler artık **Kizuna’nın içine** kuruluyor 🎮 **Ayarlar › Emülatörler**’de **Kizuna’ya kur**’a bas — resmi kaynaktan indirilir, kurulur ve otomatik bağlanır. PS1/PS2 için BIOS’u kendi konsolundan alıp **BIOS klasörü**’ne kopyalaman yeterli.', actions: [{ label: 'Emülatörler', act: 'go:settings' }] };
  if (has('dram', 'keman', 'huzunlu')) return { text: '🎻 **Kara Yağmur** çalıyor — keman, yağmur ve gece…', auto: 'music:kara' };
  if (has('japon tema', 'japon manzara', 'sakura vadisi')) return { text: '🌸 **Sakura Vadisi** teması açılıyor: karlı dağ, pagoda, göl ve süzülen sakura yaprakları.', auto: 'theme:japan' };
  if (has('noir', 'max payne', 'kara yagmur')) return { text: '🌧️ **Kara Yağmur** teması açılıyor — yağmurlu, karanlık bir şehir ve arada bir çakan şimşekler.', auto: 'theme:noir' };
  if (has('saat', 'tarih', 'bugun', 'gun ne')) return { text: `📅 Bugün ${new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, saat ${fmtTime(Date.now())}.` };
  if (has('saka', 'fikra', 'joke', 'guldur')) return { text: pick(['Neden samuray emülatör kullanmaz? Çünkü kılıcı zaten **Kızuna**’da (kınında) duruyor 😄', 'Bir oyuncu doktora gitmiş: “Doktor, her gece rüyamda yükleme ekranı görüyorum.” Doktor: “Sabırlı ol, %99’da takılı kalmaz.” 😂', 'Bir boss’a neden kek götürülmez? Çünkü her şeyi iki aşamada yer! 🐉']) };
  if (has('tesekkur', 'sag ol', 'sagol', 'thanks', 'eyvallah')) return { text: 'Rica ederim! Her zaman buradayım 💚' };
  if (has('kimsin', 'adin ne', 'who are you', 'sen ne')) return { text: 'Ben **Kizuna AI** — Kizuna’nın kendi oyun asistanıyım. Sohbet ederim, oyun öneririm, temanı, yılını ve müziğini değiştiririm. 🤖⚔️' };
  if (has('yapimci', 'kim yapti', 'gelistirici', 'yapan')) return { text: 'Kizuna, **Tv Man & FKOAC** tarafından yapıldı. 🎮' };
  if (has('ps5')) return recommend(t);
  if (has('ayar', 'settings')) return { text: 'Ayarlarda tema, yıl arayüzü, yazı tipi, sesler, dil, gizlilik ve emülatörler var ⚙️', actions: [{ label: 'Ayarları aç', act: 'go:settings' }] };
  return { text: pick(['Bunu tam anlayamadım ama öğrenmeye açığım! 🤔 Bana oyun önerisi, tema, yıl, müzik veya ayarlar hakkında sorabilirsin.', 'İlginç! Biraz daha açar mısın? İstersen “bana aksiyon oyunu öner” ya da “yılı 1985 yap” diyebilirsin.']) };
}
function runAction(a) {
  const i = String(a).indexOf(':'), k = a.slice(0, i), v = a.slice(i + 1);
  if (k === 'theme') { if (THEMES.some(t => t.id === v)) { setTheme(v); toast('Tema değişti 🎨', 'ok'); } }
  else if (k === 'year') setYear(+v);
  else if (k === 'music') { if (v === 'stop') Music.stop(); else if (TRACKS.some(t => t.id === v)) Music.play(v); }
  else if (k === 'go') { if (VIEWS[v] && !['ai', 'friends', 'messages'].includes(v)) go(v); }
  else if (k === 'game') { if (GAMES.some(g => g.id === v)) openGame(v); }
  else if (k === 'aiset') go('settings', 'ai');
}
function actionLabel(a) {
  const i = a.indexOf(':'), k = a.slice(0, i), v = a.slice(i + 1);
  if (k === 'theme') return 'Tema: ' + ((THEMES.find(t => t.id === v) || {}).name || v);
  if (k === 'year') return 'Arayüz yılı: ' + v;
  if (k === 'music') return v === 'stop' ? 'Müzik durduruldu' : 'Müzik: ' + ((TRACKS.find(t => t.id === v) || {}).name || v);
  if (k === 'go') return 'Açıldı: ' + T('nav.' + v);
  if (k === 'game') return 'Oyun: ' + ((GAMES.find(g => g.id === v) || {}).t || v);
  return a;
}

/* ---------- Music ---------- */
/* Repeat modes: off = stop when the playlist ends · all = loop the whole playlist · one = loop the current track */
const REPEAT = { off: ['Tekrar kapalı — liste bitince durur', ''], all: ['Tümünü tekrarla — liste bitince başa döner', ''], one: ['Tek parçayı tekrarla — bu şarkı sürekli döner', '1'] };
const Music = {
  cur: null, playing: false, queue: null, queueId: null, // queue: the playlist being played (track ids)
  all() { return [...TRACKS.map(t => ({ id: t.id, name: t.name, mood: t.mood, style: t.style })), ...S.userTracks.map(t => { const g = t.gameId && S.library.find(l => l.id === t.gameId); return { id: t.id, name: t.name, mood: t.gameId ? (g ? g.title : 'Oyun') + ' · OST' : 'Bilgisayarımdan', user: true }; })]; },
  list() { const all = this.all(); if (this.queue) { const q = this.queue.map(id => all.find(t => t.id === id)).filter(Boolean); if (q.length) return q; } return all; },
  playList(p) { this.queue = [...p.ids]; this.queueId = p.id; const first = this.list()[0]; if (first) this.play(first.id, true); },
  defaultId() { const st = { rock: 'katana', drama: 'kara', relax: 'sakura' }[S.musicStyle]; return st || pick(TRACKS).id; },
  async play(id, inQueue) {
    if (!inQueue && this.queue && !this.queue.includes(id)) this.queue = this.queueId = null; // a track outside the playlist ends it
    AudioEngine.setMusicVol(S.musicVol);
    const tr = TRACKS.find(t => t.id === id);
    if (tr) AudioEngine.playSynth(tr, () => this.ended());
    else {
      const ut = S.userTracks.find(t => t.id === id); if (!ut) return;
      const url = await mediaURL(ut.mid); if (!url) return toast('Müzik dosyası bulunamadı', 'err');
      AudioEngine.playUser(url, () => this.ended());
    }
    this.cur = id; this.playing = true; this.ui();
  },
  ended() {
    if (!this.playing) return;
    const mode = S.musicRepeat || 'all', l = this.list(), i = l.findIndex(t => t.id === this.cur);
    if (mode === 'one') return this.play(this.cur, true);
    if (i === l.length - 1 && mode === 'off') { this.playing = false; this.ui(); return; }
    this.play(l[(i + 1) % l.length].id, true);
  },
  cycleRepeat() { const order = ['off', 'all', 'one']; S.musicRepeat = order[(order.indexOf(S.musicRepeat || 'all') + 1) % 3]; save(); toast('🔁 ' + REPEAT[S.musicRepeat][0]); this.ui(); },
  stop() { AudioEngine.stopAll(); this.playing = false; this.ui(); },
  toggle() { this.playing ? this.stop() : this.play(this.cur || this.defaultId()); },
  step(d) { const l = this.list(); const i = l.findIndex(t => t.id === this.cur); this.play(l[(i + d + l.length) % l.length].id, true); },
  next() { this.step(1); }, prev() { this.step(-1); },
  ui() { const b = $('#musicBtn'); if (b) b.classList.toggle('on', this.playing); if (current === 'music' && $('#view').classList.contains('view-music')) { renderMusicNow(); renderPlaylists(); } updateMini(); }
};
let vizRaf = null;
VIEWS.music = v => {
  v.innerHTML = head(T('nav.music'), 'Kizuna’nın kendi müzikleri ve bilgisayarındaki şarkıların.', `<button class="btn primary" id="addMusic">${icon('plus', 18)} Bilgisayarımdan müzik ekle</button>`)
    + `<section class="now panel" id="nowBox"></section>
    <div class="music-cols">${MUSIC_GROUPS.map(([k, title, styles]) => `<section class="card mg-${k}"><h3>${title}</h3>${trackRows(TRACKS.filter(t => styles.includes(t.style)))}</section>`).join('')}
    <section class="card"><h3>💾 Benim müziklerim</h3>${S.userTracks.some(t => !t.gameId) ? trackRows(S.userTracks.filter(t => !t.gameId).map(t => ({ ...t, mood: 'Bilgisayarımdan', user: true }))) : '<p class="muted">MP3, WAV, OGG, M4A, FLAC dosyalarını ekleyebilirsin.</p>'}</section>
    <section class="card" id="plBox"></section>
    <section class="card" id="ostBox">${ostHTML()}</section></div>
    <section class="card"><h3>Müzik ayarları</h3><div class="form-grid">
     <div class="field"><label>Müzik ses seviyesi</label><input type="range" min="0" max="1" step="0.01" data-k="musicVol"></div>
     <div class="field"><label>Efekt (tıklama/klavye) ses seviyesi</label><input type="range" min="0" max="1" step="0.01" data-k="sfxVol"></div>
     <div class="field"><label>Varsayılan tarz</label><select data-k="musicStyle"><option value="relax">Rahatlatıcı</option><option value="rock">Rock / Aksiyon</option><option value="drama">Dram (keman)</option><option value="mix">Karışık</option></select></div>
     <div class="field row"><label>Kizuna açılınca müzik çalsın</label><label class="switch"><input type="checkbox" data-k="autoMusic"><i></i></label></div></div></section>`;
  bindKeys(v); renderMusicNow(); bindTrackRows(v); renderPlaylists();
  const oa = $('#ostAdd', v); if (oa) oa.onclick = ostModal;
  $('#addMusic').onclick = async () => {
    const fs = await pickLocal('audio/*', true); if (!fs || !fs.length) return;
    for (const f of fs) { const m = await storeMedia(f); S.userTracks.push({ id: 'ut_' + uid(), name: f.name.replace(/\.[^.]+$/, ''), mid: m.id }); }
    save(); toast(`🎵 ${fs.length} şarkı eklendi`, 'ok'); go('music');
  };
  if (!vizRaf) viz();
};
const trackRows = list => `<div class="tracks">${list.map(t => `<div class="trk ${Music.cur === t.id ? 'on' : ''}" data-trk="${t.id}"><button class="icon-btn" data-tplay="${t.id}">${icon(Music.cur === t.id && Music.playing ? 'pause' : 'play', 16)}</button><div><b>${esc(t.name)}</b><small>${esc(t.mood)}</small></div><button class="icon-btn t-fav ${S.favTracks.includes(t.id) ? 'on' : ''}" data-tfav="${t.id}" data-tip="Favori müziklerime ekle / çıkar" aria-label="Favori">★</button><button class="icon-btn" data-tpl="${t.id}" data-tip="Çalma listesine ekle">${icon('plus', 14)}</button>${t.user ? `<button class="icon-btn" data-tdel="${t.id}" data-tip="Kaldır">${icon('x', 14)}</button>` : ''}</div>`).join('')}</div>`;
function bindTrackRows(v) {
  $$('[data-tfav]', v).forEach(b => b.onclick = () => toggleFavTrack(b.dataset.tfav));
  $$('[data-tpl]', v).forEach(b => b.onclick = () => playlistModal(b.dataset.tpl));
  $$('[data-tplay]', v).forEach(b => b.onclick = () => { const id = b.dataset.tplay; (Music.cur === id && Music.playing) ? Music.stop() : Music.play(id); });
  $$('[data-tdel]', v).forEach(b => b.onclick = () => {
    const t = S.userTracks.find(x => x.id === b.dataset.tdel); if (!t) return;
    if (Music.cur === t.id) Music.stop();
    S.userTracks = S.userTracks.filter(x => x !== t); S.favTracks = S.favTracks.filter(x => x !== t.id);
    S.playlists.forEach(p => { p.ids = p.ids.filter(x => x !== t.id); });
    DB.del(t.mid).catch(() => {}); save(); go(current);
  });
}
function renderMusicNow() {
  const box = $('#nowBox'); if (!box) return;
  const t = Music.all().find(x => x.id === Music.cur);
  box.innerHTML = `<canvas id="viz" width="900" height="120"></canvas><div class="now-info"><small>${Music.playing ? '▶ Şimdi çalıyor' : '⏸ Duraklatıldı'}</small><h2>${t ? esc(t.name) : 'Bir şarkı seç'}</h2><p class="muted">${t ? esc(t.mood) : 'Kizuna müzikleri bu bilgisayarda gerçek zamanlı üretilir — telifsiz ve özgün.'}</p></div>
  <div class="now-ctl"><button class="icon-btn" id="mPrev" data-tip="Önceki">${icon('prev')}</button><button class="icon-btn big" id="mPlay">${icon(Music.playing ? 'pause' : 'play', 28)}</button><button class="icon-btn" id="mNext" data-tip="Sonraki">${icon('next')}</button>
   <button class="icon-btn rep rep-${S.musicRepeat || 'all'}" id="mRep" data-tip="${esc(REPEAT[S.musicRepeat || 'all'][0])}">${icon('repeat')}<em>${REPEAT[S.musicRepeat || 'all'][1]}</em></button></div>
  <div class="seek" id="mSeek" data-tip="Tıkla ya da sürükle"><span id="mCur">0:00</span><div class="seek-bar" id="mBar"><i id="mProg"></i><b id="mKnob"></b></div><span id="mDur">0:00</span></div>`;
  $('#mPrev').onclick = () => Music.prev(); $('#mNext').onclick = () => Music.next(); $('#mPlay').onclick = () => Music.toggle();
  $('#mRep').onclick = () => Music.cycleRepeat();
  bindSeek();
  $$('.trk').forEach(r => { const on = r.dataset.trk === Music.cur; r.classList.toggle('on', on); const b = $('[data-tplay]', r); if (b) b.innerHTML = icon(on && Music.playing ? 'pause' : 'play', 16); });
  if (!vizRaf) viz();
}
/* Seek bar: click anywhere or drag the knob; time labels follow the song */
const fmtSec = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
let seeking = null;
function updateSeek() {
  const bar = $('#mBar'); if (!bar) return;
  const t = AudioEngine.time(), frac = seeking !== null ? seeking : (Music.playing && t.dur ? t.cur / t.dur : 0);
  $('#mProg').style.width = (frac * 100) + '%'; $('#mKnob').style.left = (frac * 100) + '%';
  $('#mCur').textContent = fmtSec(seeking !== null ? seeking * t.dur : (Music.playing ? t.cur : 0));
  $('#mDur').textContent = fmtSec(t.dur);
}
function bindSeek() {
  const bar = $('#mBar'); if (!bar) return;
  const at = e => { const r = bar.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
  bar.onpointerdown = e => {
    if (!Music.playing) { // start the song, then jump to the clicked spot (the bar is re-rendered by play)
      const f = at(e);
      Promise.resolve(Music.play(Music.cur || Music.defaultId())).then(() => setTimeout(() => { AudioEngine.seek(f); updateSeek(); }, 120));
      return;
    }
    bar.setPointerCapture(e.pointerId); seeking = at(e); bar.classList.add('drag'); updateSeek();
  };
  bar.onpointermove = e => { if (seeking !== null) { seeking = at(e); updateSeek(); } };
  bar.onpointerup = bar.onpointercancel = e => {
    if (seeking === null) return;
    const f = e.type === 'pointerup' ? at(e) : seeking;
    seeking = null; bar.classList.remove('drag');
    AudioEngine.seek(f); updateSeek();
  };
}
function viz() {
  const cv = $('#viz');
  if (!cv || current !== 'music') { vizRaf = null; return; }
  const g = cv.getContext('2d'), an = AudioEngine.analyser;
  const w = cv.width = cv.clientWidth * devicePixelRatio, h = cv.height = cv.clientHeight * devicePixelRatio;
  g.clearRect(0, 0, w, h);
  const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#93C572';
  updateSeek();
  if (an) {
    const d = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(d);
    const n = 64, bw = w / n;
    for (let i = 0; i < n; i++) { const vv = d[Math.floor(i * d.length / n / 1.4)] / 255; const bh = Math.max(2 * devicePixelRatio, vv * h * 0.95); g.fillStyle = accent; g.globalAlpha = 0.35 + vv * 0.65; g.fillRect(i * bw + 2, h - bh, bw - 4, bh); }
  }
  vizRaf = requestAnimationFrame(viz);
}

/* ---------- Settings ---------- */
VIEWS.settings = (v, arg) => {
  const sec = (id, t, body) => `<section class="card" id="set-${id}"><h3>${t}</h3>${body}</section>`;
  v.innerHTML = head(T('nav.settings'), 'Kizuna’yı tamamen kendine göre ayarla.')
    + `<div class="tabs sticky">${[['ai', 'Kizuna AI'], ['theme', 'Tema'], ['year', 'Yıl'], ['bg', 'Arka plan'], ['font', 'Yazı tipi'], ['sound', 'Sesler'], ['devices', 'Ses cihazları'], ['lang', 'Dil'], ['privacy', 'Gizlilik'], ['emu', 'Emülatörler'], ['gfx', 'Grafik'], ['pad', 'Kontrolcü'], ['app', 'Uygulama']].map(([k, l]) => `<button class="tab" data-jump="${k}">${l}</button>`).join('')}</div>`
    + `<div class="settings">`
    + sec('ai', '🤖 Kizuna AI — gerçek yapay zekâ', `<div id="aiSet"><p class="muted">Yükleniyor…</p></div>`)
    + sec('theme', '🎨 Tema', themeTilesHTML() + `<div class="field row"><label>Özel vurgu rengi</label><div class="row-btns"><input type="color" data-k="accent" value="${S.accent || '#93C572'}"><button class="btn sm ghost" id="accReset">Sıfırla</button></div></div><div id="ambBox"></div>`)
    + sec('year', '🕰️ Yıla göre arayüz', `<p class="muted">Bir yıl yaz — arayüz o yılın tasarım ruhuna bürünür (yazı tipi, renkler, köşeler, arka plan). 1960 → 60’lar pop · 1985 → synthwave · 1995 → piksel · 2077 → siberpunk.</p>${yearHTML()}`)
    + sec('bg', '🖼️ Arka plan', `<p class="muted">Arka plan olarak fotoğraf, GIF veya video kullanabilirsin.</p><div class="row-btns"><button class="btn primary" id="bgPick">Fotoğraf / GIF / Video seç</button>${S.bg ? '<button class="btn ghost" id="bgDel">Kaldır</button>' : ''}</div><div class="field"><label>Karartma</label><input type="range" min="0" max="0.9" step="0.05" data-k="bgDim"></div><div class="field"><label>Okunabilirlik — panel ve kart koyuluğu <small class="muted">(her arka planda geçerli)</small></label><input type="range" min="0.4" max="0.97" step="0.01" data-k="uiGlass"></div>`)
    + sec('font', '🔤 Yazı tipi', `<div class="font-grid">${FONTS.map(f => `<button class="font-btn ${S.font === f ? 'on' : ''}" data-font="${f}" style="${f === 'auto' ? '' : `font-family:'${f}'`}">${f === 'auto' ? 'Otomatik (tema/yıla göre)' : f}<small>Kizuna Aa 123</small></button>`).join('')}</div><div class="field"><label>Yazı boyutu</label><input type="range" min="12" max="20" step="1" data-k="fontSize"></div>`)
    + sec('sound', '🔊 Sesler', `<div class="form-grid"><div class="field"><label>Fare tıklama sesi</label><select data-k="clickSound">${CLICK_OPTS.map(([v_, l]) => `<option value="${v_}">${l}</option>`).join('')}</select></div>
      <div class="field"><label>Klavye sesi</label><select data-k="keySound">${KEY_OPTS.map(([v_, l]) => `<option value="${v_}">${l}</option>`).join('')}</select></div>
      <div class="field"><label>Efekt ses seviyesi</label><input type="range" min="0" max="1" step="0.01" data-k="sfxVol"></div><div class="field"><label>Dene</label><input placeholder="Klavye sesini denemek için yaz..."></div></div><button class="btn ghost" data-go="music">${icon('music', 16)} Müzik ayarları ›</button>`)
    + sec('devices', '🎧 Ses cihazları — mikrofon & hoparlör', `<div id="devSet"><p class="muted">Cihazlar algılanıyor…</p></div>`)
    + sec('lang', '🌍 Dil', `<div class="lang-grid">${Object.entries(LANGS).map(([k, l]) => `<button class="lang-btn ${S.lang === k ? 'on' : ''}" data-lang="${k}"><span>${l.flag}</span>${l.name}</button>`).join('')}</div><p class="muted small" id="langNote">${I18n.note()}</p>`)
    + sec('privacy', '🔒 Gizlilik', `<div class="field row"><label>Profil oluşturma tarihimi gizle</label><label class="switch"><input type="checkbox" data-k="privacy.hideJoin"><i></i></label></div>`)
    + sec('emu', '🎮 Emülatörler (eskiden yeniye)', `<p class="muted small">Emülatörler resmi kaynaklarından indirilip Kizuna’nın içine kurulur ve otomatik bağlanır.</p><div class="emu-list">${emuRowsHTML()}</div><div class="path-row"><code>${esc(S.gameFolder || 'Oyun klasörü seçilmedi')}</code><button class="btn ghost" id="setFolder">${icon('folder', 16)} Oyun klasörü seç</button></div>`)
    + sec('gfx', '⚡ Grafik', graphicsHTML() + `<div class="field row"><label>Kizuna’yı tam ekran kullan <small class="muted">(F11)</small></label><button class="btn sm ghost" id="fsToggle">${icon('fullscreen', 14)} Tam ekranı aç / kapat</button></div>`)
    + sec('pad', '🕹️ Kontrolcü ile kullanım', `<div class="field row"><label>Kizuna’yı kontrolcüyle gez</label><label class="switch"><input type="checkbox" data-k="padNav"><i></i></label></div>
      <div class="pad-help">${[['✚ / Sol çubuk', 'Seçimi hareket ettir'], ['Ⓐ', 'Seç / tıkla'], ['Ⓑ', 'Geri / kapat'], ['LB / RB', 'Önceki / sonraki bölüm'], ['Ⓨ', 'Arama'], ['Ⓧ', 'Müzik çal / durdur'], ['Sağ çubuk', 'Sayfayı kaydır'], ['START', 'Menü rayını aç / kapat']].map(([k, d]) => `<div><kbd class="${/[a-zçğıöşü]{3}/i.test(k) && !/^(LB|RB|START)/.test(k) ? 'i18n' : ''}">${k}</kbd><span>${d}</span></div>`).join('')}</div>`)
    + sec('app', '⚙️ Uygulama', `<h4>Güncellemeler</h4><div id="updSet"></div><div class="row-btns" style="margin-top:8px"><button class="btn ghost" id="showNews">📰 Yenilikleri göster</button></div><h4 style="margin-top:14px">Diğer</h4><div class="row-btns"><button class="btn ghost" id="reTour">🗺️ Ürün turunu tekrar başlat</button><button class="btn ghost" id="reOb">📘 Öğreticiyi tekrar aç</button><button class="btn danger" id="resetAll">Tüm verileri sıfırla</button></div><div class="confirm hidden" id="resetConfirm"><p>Profil, kütüphane, sohbetler ve ayarlar silinecek. Emin misin?</p><div class="row-btns"><button class="btn danger" id="resetYes">Evet, sıfırla</button><button class="btn ghost" id="resetNo">Vazgeç</button></div></div><p class="muted small">Kizuna · Yapımcılar: Tv Man & FKOAC</p>`)
    + `</div>`;
  bindKeys(v); bindThemeTiles(v); bindYear(v); renderAmbBox();
  bindEmuRows(v, () => go('settings', 'emu'));
  $$('[data-jump]', v).forEach(b => b.onclick = () => $('#set-' + b.dataset.jump).scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $('#accReset').onclick = () => { S.accent = ''; save(); applyAppearance(); go('settings', 'theme'); };
  $$('[data-font]', v).forEach(b => b.onclick = () => { S.font = b.dataset.font; save(); applyAppearance(); $$('[data-font]', v).forEach(x => x.classList.toggle('on', x === b)); });
  $$('[data-lang]', v).forEach(b => b.onclick = () => { S.lang = b.dataset.lang; save(); applyAppearance(); go('settings', 'lang'); });
  $('#bgPick').onclick = async () => {
    const f = await pickLocal('image/*,video/*'); if (!f) return;
    if (f.size > 200e6) return toast('Dosya çok büyük (en fazla 200 MB)', 'err');
    const m = await storeMedia(f); S.bg = m.id; S.bgType = m.type; save(); applyBg(); go('settings', 'bg');
  };
  const bd = $('#bgDel'); if (bd) bd.onclick = () => { S.bg = ''; save(); applyBg(); go('settings', 'bg'); };
  $('#setFolder').onclick = async () => { if (!api) return toast('Masaüstü uygulamasında çalışır', 'warn'); const p = await api.pickFolder(); if (p) { S.gameFolder = p; save(); go('settings', 'emu'); } };
  $('#reTour').onclick = () => startTour();
  $('#reOb').onclick = () => { Music.stop(); showOnboard(); };
  $('#resetAll').onclick = () => $('#resetConfirm').classList.remove('hidden');
  $('#resetNo').onclick = () => $('#resetConfirm').classList.add('hidden');
  $('#resetYes').onclick = () => { localStorage.removeItem('kz_state'); indexedDB.deleteDatabase('kizuna'); location.reload(); };
  $('#showNews').onclick = () => showWhatsNew('');
  $('#fsToggle').onclick = () => api && api.fullscreen && api.fullscreen();
  renderAiSettings(); renderUpdateSettings(); renderDeviceSettings();
  if (arg) setTimeout(() => { const s = $('#set-' + arg); if (s) { s.scrollIntoView({ block: 'start' }); s.classList.add('flash'); } }, 50);
};
async function renderAiSettings() {
  const box = $('#aiSet'); if (!box) return;
  const st = await aiStatus();
  if (!box.isConnected) return; // the user already left Settings
  if (!st.desktop) { box.innerHTML = '<p class="muted">Gerçek yapay zekâ bağlantısı Kizuna masaüstü uygulamasında çalışır.</p>'; return; }
  const L = st.local || {}, gb = n => (n / 1e9).toLocaleString(S.lang || 'tr', { maximumFractionDigits: 1 }) + ' GB';
  box.innerHTML = `<div class="ai-state ${st.hasKey || L.installed ? 'on' : 'off'}"><b>${st.hasKey ? '● Bağlı — Kizuna AI, Claude ile çalışıyor' : L.installed ? '● Yerel model — Kizuna AI internetsiz sohbet ediyor' : '○ Çevrimdışı mod — basit hazır cevaplar'}</b>
    <small>${st.hasKey ? 'Model: ' + esc(st.model || 'claude-opus-5-5') + (!st.stored ? ' · anahtar ortam değişkeninden okunuyor' : '') : L.installed ? 'Model: ' + esc(L.name || '') : 'Aşağıdan ücretsiz yerel modeli indir ya da bir API anahtarı ekle.'}</small></div>
  <div class="llm-box card">
    <h3>💻 Yerel yapay zekâ (ücretsiz, internetsiz)</h3>
    <p class="muted">Kizuna AI’nin gerçek bir sohbet yapabilmesi için bilgisayarına bir dil modeli indirir. Model tamamen bu bilgisayarda çalışır: internet, hesap ya da ücret gerekmez ve yazdıkların hiçbir yere gönderilmez. API anahtarı eklersen Kizuna AI daha güçlü olan Claude’u kullanır.</p>
    ${(L.models || [{ key: 'std', name: 'Qwen3 1.7B', size: L.size || 1.13e9 }]).map(m => `<div class="dl-opt llm-opt ${L.model === m.key ? 'on' : ''}"><div><b>${m.key === 'big' ? 'Gelişmiş' : 'Standart'} · ${esc(m.name)}</b><small>${m.key === 'big' ? `Daha akıllı ve daha düzgün Türkçe, ama cevaplar daha yavaş gelir. En az 8 GB RAM önerilir. İndirme: ${gb(m.size)}` : `Hızlı cevap verir, her bilgisayarda çalışır. İndirme: ${gb(m.size)}`}</small></div>
      ${L.model === m.key ? `<span class="emu-ok">✓ Kurulu</span><button class="btn sm ghost" id="llmDel">${icon('trash', 14)} Kaldır</button>` : `<button class="btn sm ${L.model || m.key !== 'std' ? 'ghost' : 'primary'}" data-llmget="${m.key}" ${L.installing ? 'disabled' : ''}>${icon('download', 14)} ${L.model ? 'Bu modele geç' : 'İndir'}</button>`}</div>`).join('')}
    <div class="row-btns"><div class="mic-meter llm-prog ${L.installing ? '' : 'hidden'}"><i id="llmBar"></i></div><small class="muted" id="llmPct"></small></div>
  </div>
  <h3 class="ai-claude-h">☁️ Claude (en güçlü, isteğe bağlı)</h3>
  <p class="muted">Kizuna AI’yi ChatGPT / Gemini gibi gerçek bir yapay zekâ yapmak için bir <b>Anthropic API anahtarı</b> gir. Anahtarı <a class="lnk" id="aiKeyLink">console.anthropic.com</a> › API Keys bölümünden alabilirsin. Kullanım ücretlidir ve Anthropic hesabından faturalanır.</p>
  <div class="row-inp"><input type="password" id="aiKey" placeholder="${st.stored ? 'Kayıtlı anahtar var — değiştirmek için yenisini yapıştır' : 'sk-ant-...'}" autocomplete="off" spellcheck="false">
  <button class="btn primary" id="aiKeySave">${icon('check', 16)} Kaydet</button>${st.stored ? `<button class="btn ghost" id="aiKeyDel">Kaldır</button>` : ''}</div>
  ${tipBox(`Anahtar ${st.encrypted ? 'Windows’un şifreli depolamasında' : MOBILE ? 'bu cihazda' : 'bu bilgisayarda'} saklanır ve yalnızca Claude’a istek gönderirken kullanılır; arayüze, sohbetlere veya başka bir yere gönderilmez. Kizuna AI senin için tema, yıl, müzik değiştirebilir ve oyun açabilir.`)}`;
  $('#aiKeyLink').onclick = () => openExt('https://console.anthropic.com/settings/keys');
  $('#aiKeySave').onclick = async () => {
    const k = $('#aiKey').value.trim(); if (!k) return toast('Önce API anahtarını yapıştır', 'warn');
    const r = await api.ai.setKey(k); $('#aiKey').value = '';
    if (!r.ok) return toast(esc(r.error), 'err', 5000);
    toast('🤖 Kizuna AI artık Claude ile bağlı!', 'ok'); log('Kizuna AI gerçek yapay zekâya bağlandı'); renderAiSettings();
  };
  const d = $('#aiKeyDel'); if (d) d.onclick = async () => { await api.ai.clearKey(); toast('API anahtarı kaldırıldı'); renderAiSettings(); };
  const hook = () => api.llm.onProgress(p => { const bar = $('#llmBar'), pc = $('#llmPct'); if (bar) bar.style.width = p.percent + '%'; if (pc) pc.textContent = p.phase === 'done' ? '' : '%' + p.percent; if (p.phase === 'done' && $('[data-llmget]')) renderAiSettings(); });
  if (L.installing) hook(); // came back to Settings while it is still downloading
  $$('[data-llmget]', box).forEach(g => g.onclick = async () => {
    if (g.dataset.llmget === 'big' && L.ram && L.ram < 7.5e9 && !confirm(I18n.t('Bu bilgisayarda 8 GB’tan az RAM var; gelişmiş model çok yavaş çalışabilir. Yine de indirilsin mi?'))) return;
    $$('[data-llmget]', box).forEach(b => { b.disabled = true; }); $('.llm-prog').classList.remove('hidden'); hook();
    toast('⬇️ Yerel model indiriliyor — bu biraz sürebilir, Kizuna’yı kullanmaya devam edebilirsin.', 'info', 5000);
    const r = await api.llm.install(g.dataset.llmget);
    if (!r.ok) { toast('Yerel model indirilemedi: ' + esc(r.error), 'err', 6000); return renderAiSettings(); }
    toast('🤖 Yerel model hazır! Kizuna AI artık internetsiz sohbet edebilir.', 'ok', 5000); log('Kizuna AI yerel modeli kuruldu'); AudioEngine.notify(); renderAiSettings();
  });
  const ld = $('#llmDel'); if (ld) ld.onclick = async () => { const r = await api.llm.remove(); toast(r.ok ? 'Yerel model kaldırıldı' : esc(r.error), r.ok ? 'ok' : 'err'); renderAiSettings(); };
}

/* ---------- Help ---------- */
VIEWS.help = v => {
  const faq = [
    ['Kizuna nedir?', 'Kizuna; PS1’den PS5’e oyunları tek bir yerde toplayan, PS1–PS4 oyunlarını resmi açık kaynak emülatörlerle başlatan bir oyun başlatıcısıdır.'],
    ['Oyunları nereden indiririm?', 'Resmi PC sürümü olan oyunlarda İndir butonu oyunu Steam uygulamasında açar, oradan doğrudan indirirsin. Diğer oyunlarda emülatörü tek tıkla Kizuna’ya kurar, kendi diskinden/kopyandan aldığın yedeği eklersin. Kizuna korsan veya değiştirilmiş oyun dosyası dağıtmaz — oyunlar telif hakkıyla korunur ve bu yüzden virüs riski de yoktur.'],
    ['Emülatörleri nasıl kurarım?', 'Ayarlar › Emülatörler’de “Kizuna’ya kur”a bas. DuckStation, PCSX2, RPCS3 ve shadPS4 resmi GitHub sürümlerinden indirilir, Kizuna’nın içine kurulur ve otomatik bağlanır. PS1/PS2 için BIOS’u kendi konsolundan alıp “BIOS klasörü”ne kopyala.'],
    ['Sesli komut çalışmıyor', 'İlk kullanımda dilin için küçük bir ses modeli (~35 MB) indirilir, sonra komutlar tamamen bilgisayarında çalışır. Mikrofonunu Ayarlar › Ses cihazları’ndan seçip “Mikrofonu test et” ile deneyebilirsin. Sağ tıkla komutu yazarak da verebilirsin.'],
    ['PS5 oyunları neden doğrudan çalışmıyor?', 'Şu an PC için çalışan bir PS5 emülatörü yok. PS5 oyunlarının birçoğunun resmi PC sürümü var; İndir butonu seni oraya götürür.'],
    ['Donma / kasma olur mu?', 'Performans bilgisayarına ve emülatöre bağlıdır. PS1/PS2 çoğu PC’de akıcıdır; PS3 güçlü işlemci ister; PS4 desteği deneyseldir. Ayarlar › Grafik’ten çözünürlük ölçeğini düşürürsen oyunlar daha akıcı çalışır.'],
    ['Kontrolcümü nasıl bağlarım?', 'Kolunu USB/Bluetooth ile bağla ve bir tuşa bas. Artık Kizuna’yı kolunla gezebilirsin: yön tuşları ile seç, A ile tıkla, B ile geri, LB/RB ile bölümler. Oyun içi tuş eşleştirmesi emülatörün kendi menüsünden yapılır.'],
    ['Kontrolcü sekmesinde neler var?', 'Kolunu bağlayınca bastığın her tuş ekrandaki kontrolcüde parlar. Analog çubukları, L2/R2 basma gücünü görür, titreşimi test eder ve ölü bölgeyi kalibre edersin. DualSense ve DualShock 4’te pil durumu, ışık çubuğu rengi, hareket sensörü ve dokunmatik yüzey de vardır; DualSense’te ayrıca adaptif tetikleri, oyuncu ışıklarını ve mikrofon ışığını ayarlarsın.'],
    ['Ölü bölge oyunlarda da geçerli mi?', 'Evet. Kontrolcü sekmesinde ölü bölgeyi değiştirdiysen, oyunu başlatırken bu değer Kizuna’nın kurduğu emülatörlere (DuckStation, PCSX2, RPCS3, shadPS4) de yazılır. Kendin bağladığın emülatörlerin ayarlarına dokunulmaz.'],
    ['Oyunda tuşlar çalışmıyor, ne yapmalıyım?', 'Kizuna’nın kurduğu DuckStation ve PCSX2’de klavye ve kontrolcü tuşları oyunu başlatırken otomatik atanır (ok tuşları, Enter, Backspace ve I/J/K/L; kontrolcüde normal PlayStation düzeni). Esc oyun menüsünü açar. Emülatörde tuşları kendin değiştirdiysen senin ayarların korunur.'],
    ['Kizuna AI internetsiz sohbet edebilir mi?', 'Evet. Ayarlar › Kizuna AI’den ücretsiz yerel modeli (yaklaşık 1,1 GB) bir kez indir. Model tamamen bilgisayarında çalışır; yazdıkların hiçbir yere gönderilmez. API anahtarı eklersen daha güçlü olan Claude kullanılır.'],
    ['Kizuna oyun ya da BIOS indirebilir mi?', 'Hayır. Oyunlar ve PS1/PS2 BIOS dosyaları telif hakkıyla korunur; Kizuna bunları korsan sitelerden indirmez. Kendi disklerinden aldığın yedekleri Kütüphane’ye ekleyebilirsin. BIOS dosyanı kendi konsolundan alıp İndirilenler ya da Masaüstü’ne koyarsan Kizuna onu otomatik bulur. PS3 sistem yazılımını ise Sony’nin resmi sunucusundan kendisi indirir.'],
    ['Işık ve adaptif tetikler neden çalışmıyor?', 'Bu özellikler Windows sürümünde, kol Kizuna’ya özel olarak bağlandığında çalışır: Kontrolcü sekmesinde “Etkinleştir” düğmesine bir kez bas. Telefonda bu özellikler yoktur. Oyun açıldığında emülatör kendi ışık ve tetik ayarlarını gönderebilir.'],
    ['Ban kuralları', 'Ceza süresi suçun ağırlığına göre değişir: küfür ilk seferde 1 gün, başkasına ağır hakaret ilk seferde 3 gün. Aynı ihlali her tekrarlayışta süre iki katına çıkar (1 → 2 → 4 → 8 gün…). Kizuna AI’ye uygunsuz yazarsan önce uyarılırsın; devam edersen 20 saniye sonra ban başlar ve uygulama yeniden açılsa bile ban ekranı görünür.']
  ];
  v.innerHTML = head(T('nav.help'), 'Sık sorulan sorular, sesli komutlar ve rehberler.',
    `<button class="btn primary" id="hTour">🗺️ Ürün turunu başlat</button><button class="btn ghost" id="hOb">📘 Öğretici</button>`)
    + `<div class="help-grid"><section class="card"><h3>Sık sorulan sorular</h3>${faq.map(([q, a]) => `<details class="faq"><summary>${q}</summary><p>${a}</p></details>`).join('')}</section>
    <section class="card"><h3>🎙️ Sesli komutlar</h3><p class="muted small">Üst çubuktaki mikrofona tıkla (sağ tık: yazarak komut ver).</p>
    <ul class="cmds">${['“kütüphaneyi aç” / “oyunlar” / “ayarlar”', '“ara tekken” — oyun arar', '“yıl 1985” — arayüzü o yıla çevirir', '“tema hawaii” — Vice Hawaii teması', '“kara yağmur” — noir yağmur teması', '“müziği çal” / “müziği durdur” / “sonraki şarkı” / “dram”', '“tam ekran” — tam ekranı aç / kapat', '“yenilikler” — güncelleme notları', '“kontrolcü” — kontrolcü bağlama', '“tur” — ürün turunu başlatır'].map(c => `<li>${c}</li>`).join('')}</ul>
    <h3>⌨️ Kısayollar</h3><ul class="cmds"><li><kbd>Ctrl</kbd> + <kbd>K</kbd> — arama</li><li><kbd>Esc</kbd> — pencereyi kapat</li><li><kbd>Enter</kbd> — mesaj gönder</li><li><kbd>F11</kbd> — tam ekran</li></ul>
    <h3>⚖️ Yasal not</h3><p class="muted small">PlayStation, Sony Interactive Entertainment’ın tescilli markasıdır. Kizuna bağımsız bir projedir; Sony ile bağlantısı yoktur. Oyun ve BIOS dosyalarını yalnızca sahip olduğun kopyalardan kullan.</p></section></div>`;
  $('#hTour').onclick = startTour;
  $('#hOb').onclick = () => { Music.stop(); showOnboard(); };
};

/* ======================= PRODUCT TOUR (spotlight + arrows) ======================= */
const TOUR = [
  { sel: '#searchWrap', text: '🔍 <b>Arama çubuğu</b> — bir oyunun ya da ayarın adını yaz, anında çıkar. Kısayol: <kbd>Ctrl</kbd>+<kbd>K</kbd>' },
  { sel: '[data-nav="catalog"]', text: '🎮 <b>Şimdi buraya tıkla</b> ve PS1 – PS5 oyun kataloğunu aç.', click: true },
  { sel: '.view-catalog .tabs', text: 'Konsola göre filtrele (eskiden yeniye). Bir konsol seçince emülatörünü tek tıkla <b>Kizuna’ya kurabilirsin</b>.' },
  { sel: '#addGameBtn', before: () => go('library'), text: '➕ <b>Buradan oyun ekleyebilirsin</b> — kendi oyun dosyanı seç, kütüphanene eklensin, tek tıkla oyna.' },
  { sel: '#padBtn', text: '🕹️ <b>Şimdi buraya tıkla ve kontrolcünü bağla.</b> Kolunu USB ya da Bluetooth ile bağlayıp bir tuşa bas.', click: true, after: closeModal },
  { sel: '[data-nav="pad"]', text: '🎮 <b>Kontrolcü</b> — kolunu test et: tuşlar, analoglar, tetikler, titreşim, pil, ışık rengi ve adaptif tetikler.' },
  { sel: '#newsBtn', text: '📰 <b>Yenilikler</b> — her güncellemede neler eklendiğini buradan görebilirsin.' },
  { sel: '[data-nav="ai"]', text: '🤖 <b>Kizuna AI</b> — kendi yapay zekan. Sohbet et, oyun önerisi al, ayarları ona söyle.' },
  { sel: '#voiceBtn', text: '🎙️ <b>Sesli komut</b> — “yıl 2077”, “tema hawaii”, “müziği çal” de, gerisini Kizuna yapar.' },
  { sel: '#eraChip', text: '🕰️ <b>Arayüz yılı</b> — 1960 yaz 60’lara dön, 2077 yaz geleceğe git. Tıkla ve dene!' },
  { sel: '#railToggle', text: '↔️ <b>Şimdi buraya tıkla</b> — kenar rayı daralır ya da genişler.', click: true },
  { sel: '#meBtn', text: '👤 <b>Profilin</b> — fotoğraf, GIF veya video ile kişiselleştir; gizlilik ayarlarını yönet.' },
  { sel: '[data-nav="settings"]', text: '⚙️ <b>Ayarlar</b> — tema, yazı tipi, sesler, dil, emülatörler... Tur bitti, iyi oyunlar! ⚔️' }
];
let tourI = 0;
function startTour() {
  if ($('#app').classList.contains('hidden')) return;
  closeModal(); tourI = 0; $('#tour').classList.remove('hidden'); showTourStep();
}
function showTourStep() {
  const st = TOUR[tourI];
  if (!st) return endTour(true);
  if (st.before) st.before();
  setTimeout(() => {
    const el = $(st.sel);
    if (!el) { tourI++; return showTourStep(); }
    el.scrollIntoView({ block: 'nearest' });
    $('#tourText').innerHTML = st.text;
    $('#tourStep').innerHTML = `Ürün Turu · ${tourI + 1}/${TOUR.length}${st.click ? ' · <b>Etkileşimli</b>' : ''}`;
    const nb = $('#tourNext');
    nb.classList.toggle('wait', !!st.click);
    $('#tourNext span').textContent = st.click ? 'Tıklamanı bekliyorum…' : tourI === TOUR.length - 1 ? T('finish') + ' ✓' : T('next') + ' ›';
    placeTour();
  }, st.before ? 260 : 40);
}
function placeTour() {
  const st = TOUR[tourI]; if (!st) return;
  const el = $(st.sel); if (!el) return;
  const r = el.getBoundingClientRect(), pad = 8;
  Object.assign($('#tourHole').style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
  const bub = $('#tourBubble'), bw = bub.offsetWidth, bh = bub.offsetHeight, ar = $('#tourArrow');
  let x, y, dir;
  if (r.right + 90 + bw < innerWidth) { dir = 'left'; x = r.right + 84; y = r.top + r.height / 2 - bh / 2; }
  else if (r.left - 90 - bw > 0) { dir = 'right'; x = r.left - 84 - bw; y = r.top + r.height / 2 - bh / 2; }
  else { dir = 'up'; x = r.left + r.width / 2 - bw / 2; y = r.bottom + 70; }
  x = Math.max(12, Math.min(innerWidth - bw - 12, x)); y = Math.max(12, Math.min(innerHeight - bh - 12, y));
  Object.assign(bub.style, { left: x + 'px', top: y + 'px' });
  ar.className = 'dir-' + dir;
  if (dir === 'left') Object.assign(ar.style, { left: r.right + 14 + 'px', top: r.top + r.height / 2 - 20 + 'px' });
  else if (dir === 'right') Object.assign(ar.style, { left: r.left - 74 + 'px', top: r.top + r.height / 2 - 20 + 'px' });
  else Object.assign(ar.style, { left: r.left + r.width / 2 - 30 + 'px', top: r.bottom + 14 + 'px' });
}
function endTour(done) {
  $('#tour').classList.add('hidden');
  if (!S.tourDone) { S.tourDone = true; save(); }
  if (done) toast('🎉 Tur tamamlandı! Kizuna artık senin. İyi oyunlar ⚔️', 'ok');
}
$('#tourNext').onclick = () => { const st = TOUR[tourI]; if (st && st.click) { toast('👆 Parlayan alana tıkla', 'warn', 1800); return; } tourI++; showTourStep(); };
$('#tourSkip').onclick = () => endTour(false);
document.addEventListener('click', e => {
  if ($('#tour').classList.contains('hidden')) return;
  const st = TOUR[tourI];
  if (st && st.click && e.target.closest(st.sel)) setTimeout(() => { if (st.after) st.after(); tourI++; showTourStep(); }, 450);
}, true);

/* ======================= BAN SYSTEM ======================= */
/* Ban record = { until, reason, days, offenses: { mild, severe } }. It outlives the ban itself (until in the past)
   so the next violation of the same kind gets double the time. Stored in localStorage AND the app data folder. */
let banRecord = null;
async function readBanRecord() {
  let b = null;
  try { b = JSON.parse(localStorage.getItem('kz_ban')); } catch {}
  if (api) { try { const f = await api.getBan(); if (f && (!b || (f.until || 0) >= (b.until || 0))) b = { ...b, ...f, offenses: mergeOff(b && b.offenses, f.offenses) }; } catch {} }
  banRecord = b || { until: 0, offenses: {} };
  banRecord.offenses = banRecord.offenses || {};
  return banRecord;
}
const mergeOff = (a = {}, b = {}) => ({ mild: Math.max(a.mild || 0, b.mild || 0), severe: Math.max(a.severe || 0, b.severe || 0) });
async function getBan() {
  const b = await readBanRecord();
  if (b.until > Date.now()) { localStorage.setItem('kz_ban', JSON.stringify(b)); return b; }
  return null;
}
const nextBanDays = level => banDays(level, ((banRecord && banRecord.offenses[level]) || 0) + 1);
let prebanLevel = 'mild';
function startPreBan(level = 'mild') {
  prebanLevel = level;
  localStorage.setItem('kz_preban', JSON.stringify({ at: Date.now() + 20000, level }));
  const el = $('#preban'); el.classList.remove('hidden');
  $('#prebanDays').textContent = nextBanDays(level);
  let n = 20; $('#prebanCount').textContent = n; AudioEngine.alarm();
  const iv = setInterval(() => {
    n--; $('#prebanCount').textContent = Math.max(n, 0); AudioEngine.alarm();
    if (n <= 0) { clearInterval(iv); el.classList.add('hidden'); applyBan('Kizuna AI’nin uyarısına rağmen uygunsuz kelimeler yazmaya devam ettin.', level); }
  }, 1000);
}
async function applyBan(reason, level = 'mild') {
  if (!banRecord) await readBanRecord();
  const off = { ...banRecord.offenses }; off[level] = (off[level] || 0) + 1;
  const days = banDays(level, off[level]), until = Date.now() + days * 864e5;
  const b = { until, reason, at: Date.now(), days, level, offenses: off };
  banRecord = b;
  localStorage.setItem('kz_ban', JSON.stringify(b));
  localStorage.removeItem('kz_preban');
  if (api) { try { await api.setBan(b); } catch {} }
  showBan(b);
}
function showBan(b) {
  Music.stop(); closeModal();
  $('#tour').classList.add('hidden'); $('#preban').classList.add('hidden');
  document.body.classList.add('banned');
  showScreen('ban');
  const days = b.days || Math.max(1, Math.round((b.until - (b.at || Date.now())) / 864e5));
  $('#banTitle').textContent = `HESABIN ${days} GÜN BOYUNCA BANLANDI`;
  const cnt = b.offenses && b.level ? b.offenses[b.level] : 0;
  $('#banReason').textContent = (b.reason || 'Kizuna kurallarını ihlal ettin.') + (cnt > 1 ? ` (Bu ${cnt}. ihlalin — süre her seferinde iki katına çıkıyor.)` : '');
  $('#banNext').textContent = b.level ? `Bir sonraki aynı ihlalde ban süresi: ${banDays(b.level, (cnt || 1) + 1)} gün.` : '';
  $('#banUntil').textContent = 'Ban bitiş tarihi: ' + new Date(b.until).toLocaleString('tr-TR');
  const tick = () => {
    const ms = b.until - Date.now();
    if (ms <= 0) { const rec = { ...b, until: 0 }; localStorage.setItem('kz_ban', JSON.stringify(rec)); if (api) api.setBan(rec); location.reload(); return; }
    const s = Math.floor(ms / 1000), parts = [[Math.floor(s / 86400), 'GÜN'], [Math.floor(s / 3600) % 24, 'SAAT'], [Math.floor(s / 60) % 60, 'DAKİKA'], [s % 60, 'SANİYE']];
    $('#banTimer').innerHTML = parts.map(([v, l]) => `<div><b>${String(v).padStart(2, '0')}</b><span>${l}</span></div>`).join('<i>:</i>');
  };
  tick(); setInterval(tick, 1000);
}

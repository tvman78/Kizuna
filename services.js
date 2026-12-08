'use strict';
/* Kizuna — main-process services | Made by: Tv Man & FKOAC
   - Window state (size / maximized / fullscreen) persisted across restarts
   - One-click emulator install from the emulators' official GitHub releases
   - Launch preparation for Kizuna-installed emulators: BIOS lookup, first-run wizards skipped,
     resolution / VSync and the Controller tab's stick deadzone written to the emulator settings
   - Game cover art lookup (Wikipedia REST API), cached on disk
   - Offline voice-recognition models (Vosk) downloaded once and served via kzres:// */
const { app, ipcMain, net, protocol, shell, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const UA = 'Kizuna/1.0 (PlayStation game launcher; Electron)';
const userData = (...p) => path.join(app.getPath('userData'), ...p);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); } catch {} };

/* ---------- Window state ---------- */
const stateFile = () => userData('window-state.json');
/* Kizuna opens as a normal window at its last size, never in fullscreen. A window that was maximized
   is created at the screen's work area, so it doesn't jump. `normal` is its restored size. */
function windowOptions() {
  const s = readJson(stateFile(), null), area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(1440, area.width), height = Math.min(900, area.height);
  let normal = { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
  if (s && s.bounds && [s.bounds.x, s.bounds.y, s.bounds.width, s.bounds.height].every(Number.isFinite)) {
    const visible = screen.getAllDisplays().some(d => {
      const a = d.workArea, b = s.bounds;
      return b.x < a.x + a.width - 60 && b.x + b.width > a.x + 60 && b.y < a.y + a.height - 60 && b.y + 40 > a.y;
    });
    if (visible) normal = { x: s.bounds.x, y: s.bounds.y, width: s.bounds.width, height: s.bounds.height };
  }
  const maximized = !!(s && s.maximized), d = screen.getDisplayMatching(normal).workArea;
  const opts = maximized ? { x: d.x, y: d.y, width: d.width, height: d.height } : { ...normal };
  return { opts, normal, maximized };
}
function trackWindow(win, ws) {
  let t = null, normal = ws.normal, keepMax = ws.maximized, restoring = false;
  const saveNow = () => {
    if (win.isDestroyed() || restoring) return;
    const full = win.isFullScreen(), max = win.isMaximized();
    if (!full) keepMax = max;
    if (!full && !max && !win.isMinimized()) normal = win.getBounds();
    writeJson(stateFile(), { bounds: normal, maximized: keepMax, fullscreen: full });
  };
  // Windows finishes its own restore just after this event, so the real size is applied a moment later
  win.on('leave-full-screen', () => {
    restoring = true;
    setTimeout(() => {
      if (win.isDestroyed()) return;
      if (!win.isFullScreen()) { win.setBounds(normal); if (keepMax) win.maximize(); }
      setTimeout(() => { restoring = false; later(); }, 150);
    }, 60);
  });
  if (ws.maximized) win.once('unmaximize', () => { // it was created at full work-area size: go back to the real window size
    restoring = true;
    setTimeout(() => {
      if (win.isDestroyed()) return;
      if (!win.isMaximized() && !win.isFullScreen()) win.setBounds(normal);
      setTimeout(() => { restoring = false; later(); }, 150);
    }, 60);
  });
  const later = () => { clearTimeout(t); t = setTimeout(saveNow, 400); };
  ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'].forEach(ev => win.on(ev, later));
  win.on('close', saveNow);
  // F11 toggles fullscreen (the menu bar is hidden, so we add the shortcut ourselves)
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); }
  });
}

/* ---------- Downloads ---------- */
async function download(url, dest, onProgress) {
  const res = await net.fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('İndirme başarısız (' + res.status + ')');
  const total = +res.headers.get('content-length') || 0;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  const out = fs.createWriteStream(tmp);
  let got = 0, last = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r));
      if (onProgress && Date.now() - last > 150) { last = Date.now(); onProgress(total ? got / total : 0, got, total); }
    }
  } finally { await new Promise(r => out.end(r)); }
  if (total && got < total) { try { fs.unlinkSync(tmp); } catch {} throw new Error('İndirme yarıda kesildi'); }
  fs.renameSync(tmp, dest);
  if (onProgress) onProgress(1, got, total);
}
const sevenZip = () => app.isPackaged ? path.join(process.resourcesPath, '7za.exe') : path.join(__dirname, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe');
function extract(archive, dir) {
  return new Promise((resolve, reject) => {
    const p = spawn(sevenZip(), ['x', archive, '-o' + dir, '-y', '-bso0', '-bsp0'], { windowsHide: true });
    let err = ''; p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('exit', code => code === 0 ? resolve() : reject(new Error('Arşiv açılamadı: ' + (err.trim() || code))));
  });
}
function findFile(dir, re, depth = 3) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of ents) if (e.isFile() && re.test(e.name)) return path.join(dir, e.name);
  if (depth > 0) for (const e of ents) if (e.isDirectory()) { const f = findFile(path.join(dir, e.name), re, depth - 1); if (f) return f; }
  return null;
}

/* ---------- Emulators (official releases on GitHub) ---------- */
const EMUS = {
  ps1: { name: 'DuckStation', repo: 'stenzek/duckstation', asset: /duckstation-windows-x64-release\.zip$/i, exe: /^duckstation-qt.*\.exe$/i, portable: 'portable.txt' },
  ps2: { name: 'PCSX2', repo: 'PCSX2/pcsx2', asset: /windows-x64-Qt\.7z$/i, exe: /^pcsx2-qt\.exe$/i, portable: 'portable.ini' },
  ps3: { name: 'RPCS3', repo: 'RPCS3/rpcs3-binaries-win', asset: /win64.*\.7z$/i, exe: /^rpcs3\.exe$/i },
  ps4: { name: 'shadPS4', repo: 'shadps4-emu/shadPS4', asset: /shadps4-win64-.*\.zip$/i, exe: /^shadps4\.exe$/i }
};
const emuDir = id => userData('emulators', id);
const emuBusy = new Set();
async function installEmu(id, send) {
  const e = EMUS[id];
  if (!e) throw new Error('Bu konsol için emülatör yok');
  if (emuBusy.has(id)) throw new Error('Kurulum zaten devam ediyor');
  emuBusy.add(id);
  try {
    send({ id, phase: 'info', percent: 0 });
    const rel = await (await net.fetch(`https://api.github.com/repos/${e.repo}/releases/latest`, { headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' } })).json();
    const asset = (rel.assets || []).find(a => e.asset.test(a.name));
    if (!asset) throw new Error(e.name + ' için Windows sürümü bulunamadı');
    const dlDir = userData('downloads');
    const file = path.join(dlDir, asset.name);
    await download(asset.browser_download_url, file, p => send({ id, phase: 'download', percent: Math.round(p * 100), size: asset.size }));
    send({ id, phase: 'extract', percent: 100 });
    const dir = emuDir(id);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    await extract(file, dir);
    try { fs.unlinkSync(file); } catch {}
    const exe = findFile(dir, e.exe);
    if (!exe) throw new Error(e.name + ' çalıştırılabilir dosyası bulunamadı');
    const base = path.dirname(exe);
    if (e.portable) fs.writeFileSync(path.join(base, e.portable), ''); // keep settings + BIOS inside Kizuna's folder
    fs.mkdirSync(path.join(base, 'bios'), { recursive: true });
    const info = { path: exe, version: rel.tag_name || '', installed: Date.now() };
    writeJson(path.join(dir, 'kizuna.json'), info);
    send({ id, phase: 'done', percent: 100 });
    return info;
  } finally { emuBusy.delete(id); }
}

/* ---------- Launch preparation: skip first-run wizards, find the BIOS, apply quality settings ---------- */
function patchIni(file, patches) {
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch {}
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  for (const [sec, kv] of Object.entries(patches)) {
    let start = lines.findIndex(l => l.trim() === `[${sec}]`);
    if (start < 0) { if (lines.length) lines.push(''); lines.push(`[${sec}]`); start = lines.length - 1; }
    for (const [k, v] of Object.entries(kv)) {
      let end = start + 1;
      while (end < lines.length && !/^\s*\[.*\]\s*$/.test(lines[end])) end++;
      const re = new RegExp('^\\s*' + k + '\\s*=');
      const i = lines.slice(start + 1, end).findIndex(l => re.test(l));
      if (i >= 0) lines[start + 1 + i] = `${k} = ${v}`; else lines.splice(start + 1, 0, `${k} = ${v}`);
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join('\r\n') + '\r\n');
}
function iniValue(file, sec, key) {
  let inSec = false;
  try {
    for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const h = l.match(/^\s*\[(.+)\]\s*$/);
      if (h) { inSec = h[1] === sec; continue; }
      const m = inSec && l.match(/^\s*([^=]+?)\s*=\s*(.*?)\s*$/);
      if (m && m[1] === key) return m[2];
    }
  } catch {}
  return '';
}
const BIOS_SIZE = { ps1: 524288, ps2: 4194304 };
function biosFiles(dir, size, depth = 2) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth > 0) out.push(...biosFiles(p, size, depth - 1)); }
    else { try { if (fs.statSync(p).size === size) out.push(p); } catch {} }
  }
  return out;
}
/* The user's own BIOS dump somewhere common (Downloads, Desktop, Documents, the game folder, other emulators):
   exact size and a BIOS-like name, so random files are never picked */
let gameFolderHint = '';
function findUserBios(id, size) {
  const name = id === 'ps1' ? /scph|psx|ps1|bios|playstation/i : /scph|ps2|bios|playstation/i;
  const home = app.getPath('home');
  const roots = [gameFolderHint, app.getPath('downloads'), app.getPath('desktop'), app.getPath('documents'),
    path.join(home, 'Documents', 'PCSX2', 'bios'), path.join(app.getPath('appData'), 'PCSX2', 'bios'),
    path.join(home, 'Documents', 'DuckStation', 'bios'), process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'DuckStation', 'bios') : ''].filter(Boolean);
  for (const r of roots) {
    const hit = biosFiles(r, size, 2).find(f => name.test(path.basename(f)) && !/\.(iso|cue|chd|pbp|zip|7z|exe)$/i.test(f));
    if (hit) return hit;
  }
  return null;
}
/* Finds a BIOS of the right size; unpacks zip/7z archives and moves it to the top of the bios folder */
async function ensureBios(id, base) {
  const dir = path.join(base, 'bios'), size = BIOS_SIZE[id];
  fs.mkdirSync(dir, { recursive: true });
  let found = biosFiles(dir, size);
  if (!found.length) {
    for (const f of fs.readdirSync(dir)) {
      if (/\.(zip|7z)$/i.test(f)) { try { await extract(path.join(dir, f), dir); } catch {} }
    }
    found = biosFiles(dir, size);
  }
  if (!found.length) {  // not in the emulator yet: look for the user's own BIOS dump in the usual places and copy it in
    const own = findUserBios(id, size);
    if (own) { try { fs.copyFileSync(own, path.join(dir, path.basename(own))); found = [path.join(dir, path.basename(own))]; } catch {} }
  }
  if (!found.length) return null;
  const top = found.find(f => path.dirname(f) === dir);
  if (top) return path.basename(top);
  const name = path.basename(found[0]);
  fs.copyFileSync(found[0], path.join(dir, name));
  return name;
}
/* shadPS4 shows a blocking "Save Migration" box on a brand-new data folder: create that folder once, out of sight */
async function initShadPs4(emulator) {
  const base = path.dirname(emulator), user = path.join(base, 'user');
  if (fs.existsSync(path.join(user, 'config.json'))) return;
  if (fs.existsSync(path.join(app.getPath('appData'), 'shadPS4'))) return; // keep an existing setup and its saves
  fs.mkdirSync(user, { recursive: true });
  const p = spawn(emulator, ['-g', path.join(base, 'kizuna-init.none')], { cwd: base, windowsHide: true, stdio: 'ignore' });
  p.on('error', () => {});
  for (let i = 0; i < 60 && !fs.existsSync(path.join(user, 'config.json')); i++) await new Promise(r => setTimeout(r, 250));
  await new Promise(r => setTimeout(r, 400));
  try { p.kill(); } catch {}
}
function pairedCue(game) {
  const dir = path.dirname(game), same = path.join(dir, path.basename(game, path.extname(game)) + '.cue');
  if (fs.existsSync(same)) return same;
  try { const cues = fs.readdirSync(dir).filter(f => /\.cue$/i.test(f)); if (cues.length === 1) return path.join(dir, cues[0]); } catch {}
  return game;
}
/* Stick deadzone from the Controller tab → the emulator's own controller settings.
   Only existing controller sections / lines are changed, so bindings the emulator created stay untouched. */
function patchIniIf(file, secs, kv) {
  let txt; try { txt = fs.readFileSync(file, 'utf8'); } catch { return; }
  const p = {}; for (const s of secs) if (txt.includes(`[${s}]`)) p[s] = kv;
  if (Object.keys(p).length) patchIni(file, p);
}
function filesIn(dir, re, depth = 2) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return ents.flatMap(e => e.isDirectory() ? (depth > 0 ? filesIn(path.join(dir, e.name), re, depth - 1) : []) : re.test(e.name) ? [path.join(dir, e.name)] : []);
}
function rewriteLines(file, fn) {
  let txt; try { txt = fs.readFileSync(file, 'utf8'); } catch { return; }
  const eol = txt.includes('\r\n') ? '\r\n' : '\n', ctx = {};
  const out = txt.split(/\r?\n/).map(l => fn(l, ctx)).filter(l => l !== null).join(eol); // null drops the line
  if (out !== txt) fs.writeFileSync(file, out);
}
/* dz: one value for both sticks, or { l, r } per stick (the Controller tab measures each stick separately).
   DuckStation and PCSX2 have one deadzone per pad → the larger one is used there. */
function applyDeadzone(id, base, dz) {
  const ok = v => typeof v === 'number' && v >= 0 && v <= 0.5;
  const L = typeof dz === 'number' ? dz : dz && dz.l, R = typeof dz === 'number' ? dz : dz && dz.r;
  if (!ok(L) || !ok(R)) return;
  const both = Math.max(L, R);
  try {
    if (id === 'ps1') patchIniIf(path.join(base, 'settings.ini'), ['Pad1', 'Pad2'], { AnalogDeadzone: both.toFixed(2) });       // DuckStation 0–1
    else if (id === 'ps2') patchIniIf(path.join(base, 'inis', 'PCSX2.ini'), ['Pad1', 'Pad2'], { Deadzone: both.toFixed(2) });    // PCSX2 0–1
    else if (id === 'ps3') {   // RPCS3: per handler — XInput / SDL use 0–32767, DualSense / DualShock use 0–255
      for (const f of filesIn(path.join(base, 'config', 'input_configs'), /\.yml$/i)) rewriteLines(f, (l, c) => {
        const h = l.match(/^\s*Handler:\s*"?([^"]+?)"?\s*$/); if (h) c.h = h[1];
        const m = l.match(/^(\s*)(Left|Right) Stick Deadzone:\s*\d+\s*$/);
        if (!m || !c.h) return l;
        const max = /^(XInput|SDL)$/i.test(c.h) ? 32767 : /^(DualSense|DualShock 4|DualShock 3)$/i.test(c.h) ? 255 : 0;
        return max ? `${m[1]}${m[2]} Stick Deadzone: ${Math.round((m[2] === 'Left' ? L : R) * max)}` : l;
      });
    } else if (id === 'ps4') { // shadPS4: "analog_deadzone = leftjoystick, inner, outer" (0–127)
      for (const f of filesIn(path.join(base, 'user', 'input_config'), /\.ini$/i, 0)) rewriteLines(f, l => {
        const m = l.match(/^(\s*analog_deadzone\s*=\s*(left|right)joystick\s*,\s*)\d+(\s*,\s*\d+\s*)$/);
        return m ? `${m[1]}${Math.round((m[2] === 'left' ? L : R) * 127)}${m[3]}` : l;
      });
    }
  } catch {}
}
/* Default controls for DuckStation (PS1) and PCSX2 (PS2).
   Both emulators only write their default bindings when their settings file does not exist yet (DuckStation) or has
   no SettingsVersion (PCSX2). Kizuna writes that file before the first start, so without this the pad had no buttons
   at all. Every button gets the keyboard key the emulator itself uses by default AND the first game controller
   (SDL-0: DualSense, DualShock, Xbox and most USB pads). Names below come from the emulators' sources
   (AnalogController / PadDualshock2 bindings, SDLInputSource names, keyboard generic mappings).
   [bind, ps1 keyboard, ps2 keyboard, ps1 SDL, ps2 SDL] */
const PAD_BINDS = [
  ['Up', 'UpArrow', 'Up', 'DPadUp', 'DPadUp'], ['Right', 'RightArrow', 'Right', 'DPadRight', 'DPadRight'],
  ['Down', 'DownArrow', 'Down', 'DPadDown', 'DPadDown'], ['Left', 'LeftArrow', 'Left', 'DPadLeft', 'DPadLeft'],
  ['Triangle', 'I', 'I', 'Y', 'FaceNorth'], ['Circle', 'L', 'L', 'B', 'FaceEast'],
  ['Cross', 'K', 'K', 'A', 'FaceSouth'], ['Square', 'J', 'J', 'X', 'FaceWest'],
  ['Select', 'Backspace', 'Backspace', 'Back', 'Back'], ['Start', 'Enter', 'Return', 'Start', 'Start'],
  ['L1', 'Q', 'Q', 'LeftShoulder', 'LeftShoulder'], ['R1', 'E', 'E', 'RightShoulder', 'RightShoulder'],
  ['L2', '1', '1', '+LeftTrigger', '+LeftTrigger'], ['R2', '3', '3', '+RightTrigger', '+RightTrigger'],
  ['L3', '2', '2', 'LeftStick', 'LeftStick'], ['R3', '4', '4', 'RightStick', 'RightStick'],
  ['LUp', 'W', 'W', '-LeftY', '-LeftY'], ['LRight', 'D', 'D', '+LeftX', '+LeftX'],
  ['LDown', 'S', 'S', '+LeftY', '+LeftY'], ['LLeft', 'A', 'A', '-LeftX', '-LeftX'],
  ['RUp', 'T', 'T', '-RightY', '-RightY'], ['RRight', 'H', 'H', '+RightX', '+RightX'],
  ['RDown', 'G', 'G', '+RightY', '+RightY'], ['RLeft', 'F', 'F', '-RightX', '-RightX'],
  ['LargeMotor', '', '', 'LargeMotor', 'LargeMotor'], ['SmallMotor', '', '', 'SmallMotor', 'SmallMotor']
];
/* Replaces the given keys of one section with the entries (a key may repeat: that is how both emulators store several
   bindings for one button), unless the section already holds one of them with a value — the user's own mapping wins. */
function ensureSection(file, sec, entries, keepIfAny) {
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch {}
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const keys = new Set(entries.map(e => e[0]));
  let start = lines.findIndex(l => l.trim() === `[${sec}]`), end = start + 1;
  if (start >= 0) {
    while (end < lines.length && !/^\s*\[.*\]\s*$/.test(lines[end])) end++;
    const body = lines.slice(start + 1, end);
    const set = body.some(l => { const m = l.match(/^\s*([^=]+?)\s*=\s*(.*?)\s*$/); return m && keepIfAny.has(m[1]) && m[2]; });
    if (set) return false;
    const kept = body.filter(l => { const m = l.match(/^\s*([^=]+?)\s*=/); return !(m && keys.has(m[1])); });
    while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
    lines.splice(start + 1, end - start - 1, ...kept, ...entries.map(([k, v]) => `${k} = ${v}`), ...(end < lines.length ? [''] : []));
  } else {
    if (lines.length) lines.push('');
    lines.push(`[${sec}]`, ...entries.map(([k, v]) => `${k} = ${v}`));
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join('\r\n') + '\r\n');
  return true;
}
function ensureControls(id, file) {
  const ps1 = id === 'ps1', pad = [];
  for (const [b, k1, k2, s1, s2] of PAD_BINDS) {
    const kb = ps1 ? k1 : k2, sdl = ps1 ? s1 : s2;
    if (kb) pad.push([b, 'Keyboard/' + kb]);
    pad.push([b, 'SDL-0/' + sdl]);
  }
  const bindKeys = new Set(PAD_BINDS.map(b => b[0]));
  try {
    const typeNow = iniValue(file, 'Pad1', 'Type');
    ensureSection(file, 'Pad1', [...(typeNow ? [] : [['Type', ps1 ? 'AnalogController' : 'DualShock2']]), ...pad], bindKeys);
    ensureSection(file, 'InputSources', [['SDL', 'true']], new Set(['SDL']));
    // Esc or the controller's PS / Home button opens the emulator's pause menu (save, load, quit)
    ensureSection(file, 'Hotkeys', [['OpenPauseMenu', 'Keyboard/Escape'], ['OpenPauseMenu', 'SDL-0/Guide'],
      ['ToggleFullscreen', ps1 ? 'Keyboard/F11' : 'Keyboard/Alt & Keyboard/Return']], new Set(['OpenPauseMenu', 'ToggleFullscreen']));
  } catch {}
}
/* ---------- Per-game profiles (aspect ratio, screen filter, button layout) ----------
   Keys come from the emulators' sources: DuckStation [Display] AspectRatio / [PostProcessing] (shaders
   resources/shaders/crt-lottes.glsl, simple-sharpen.glsl); PCSX2 [EmuCore/GS] AspectRatio, TVShader
   (PresentShader: 0 none … 5 Lottes CRT), CASMode (1 = sharpen only).
   The values a profile overrides are remembered in kizuna-profile.json and put back for the next game that
   has no profile, so one game's profile never leaks into another. A filter the user picked in the emulator
   itself (another shader / TV filter) is never replaced. */
const PROFILE_MAP = {
  ps1: { ini: b => path.join(b, 'settings.ini'), aspect: { auto: 'Auto (Game Native)', '4:3': '4:3', '16:9': '16:9', stretch: 'Stretch To Fill' } },
  ps2: { ini: b => path.join(b, 'inis', 'PCSX2.ini'), aspect: { auto: 'Auto 4:3/3:2', '4:3': '4:3', '16:9': '16:9', stretch: 'Stretch' } }
};
function removeIniKey(file, sec, key) {
  let inSec = false;
  rewriteLines(file, l => {
    const h = l.match(/^\s*\[(.+)\]\s*$/); if (h) { inSec = h[1] === sec; return l; }
    return inSec && new RegExp('^\\s*' + key.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '\\s*=').test(l) ? null : l;
  });
}
function profilePatches(id, ini, p) {
  const out = {}, put = (sec, k, v) => { (out[sec] ||= {})[k] = v; };
  const map = PROFILE_MAP[id];
  if (p.aspect && map.aspect[p.aspect]) put(id === 'ps1' ? 'Display' : 'EmuCore/GS', 'AspectRatio', map.aspect[p.aspect]);
  if (id === 'ps1') {
    const ours = ['', 'crt-lottes', 'simple-sharpen'], cur = iniValue(ini, 'PostProcessing/Stage1', 'ShaderName');
    const count = +iniValue(ini, 'PostProcessing', 'StageCount') || 0;
    if (count <= 1 && ours.includes(cur)) {
      const sh = { crt: 'crt-lottes', sharp: 'simple-sharpen' }[p.filter];
      if (sh) { put('PostProcessing', 'Enabled', 'true'); put('PostProcessing', 'StageCount', 1); put('PostProcessing/Stage1', 'ShaderName', sh); put('PostProcessing/Stage1', 'StageEnabled', 'true'); }
      else if (cur) put('PostProcessing', 'Enabled', 'false');
    }
  } else {
    const tv = iniValue(ini, 'EmuCore/GS', 'TVShader'), cas = iniValue(ini, 'EmuCore/GS', 'CASMode');
    if (['', '0', '5'].includes(tv)) put('EmuCore/GS', 'TVShader', p.filter === 'crt' ? 5 : 0);
    if (['', '0', '1'].includes(cas)) put('EmuCore/GS', 'CASMode', p.filter === 'sharp' ? 1 : 0);
  }
  return out;
}
function applyProfile(id, base, prof) {
  if (!PROFILE_MAP[id]) return;
  const ini = PROFILE_MAP[id].ini(base), markFile = path.join(base, 'kizuna-profile.json');
  try {
    // 1) put back what the previous game's profile changed
    const old = readJson(markFile, {}); // { "sec\tkey": original value, or null when the key did not exist }
    if (Object.keys(old).length) {
      const back = {};
      for (const [mk, v] of Object.entries(old)) { const [sec, k] = mk.split('\t'); if (v == null) removeIniKey(ini, sec, k); else (back[sec] ||= {})[k] = v; }
      if (Object.keys(back).length) patchIni(ini, back);
      fs.unlinkSync(markFile);
    }
    if (!prof) return;
    // 2) apply this game's profile, remembering the values it replaces
    const patches = profilePatches(id, ini, prof), mark = {};
    for (const [sec, kv] of Object.entries(patches)) for (const k of Object.keys(kv)) mark[sec + '\t' + k] = iniValue(ini, sec, k) || null;
    if (!Object.keys(mark).length) return;
    patchIni(ini, patches);
    fs.writeFileSync(markFile, JSON.stringify(mark));
  } catch {}
}
/* Button layout: "swap" exchanges ✕ and ○ on the controller (Japanese-style confirm). Only the controller
   bindings Kizuna wrote itself are switched; a mapping the user changed in the emulator stays as it is. */
function applyLayout(id, base, layout) {
  if (!PROFILE_MAP[id]) return;
  const [south, east] = id === 'ps1' ? ['A', 'B'] : ['FaceSouth', 'FaceEast'];
  const want = { Cross: layout === 'swap' ? east : south, Circle: layout === 'swap' ? south : east };
  let inPad = false;
  try {
    rewriteLines(PROFILE_MAP[id].ini(base), l => {
      const h = l.match(/^\s*\[(.+)\]\s*$/); if (h) { inPad = h[1] === 'Pad1'; return l; }
      const m = inPad && l.match(/^\s*(Cross|Circle)\s*=\s*SDL-0\/(\w+)\s*$/);
      return m && (m[2] === south || m[2] === east) ? `${m[1]} = SDL-0/${want[m[1]]}` : l;
    });
  } catch {}
}
async function prepareLaunch(id, emulator, game, scale, vsync = true, deadzone, profile) {
  let target = game;
  if ((id === 'ps1' || id === 'ps2') && /\.bin$/i.test(game)) target = pairedCue(game);
  if (id === 'ps3' && !/(^|[\\/])eboot\.bin$|\.(iso|self|elf)$/i.test(game))
    return { ok: false, error: 'PS3 oyunu için oyun klasöründeki EBOOT.BIN (PS3_GAME\\USRDIR içinde) ya da ISO dosyasını seç.' };
  if (id === 'ps4' && !/(^|[\\/])eboot\.bin$|\.elf$/i.test(game))
    return { ok: false, error: 'PS4 oyunu için oyun klasöründeki eboot.bin dosyasını seç.' };

  // Settings are only touched in the copy Kizuna installed, never in an emulator the user linked
  const root = path.resolve(emuDir(id)) + path.sep;
  if (!path.resolve(emulator).toLowerCase().startsWith(root.toLowerCase())) return { ok: true, game: target };
  const base = path.dirname(emulator), mult = Math.min(8, Math.max(1, parseInt(scale, 10) || 1));
  if (id === 'ps1' || id === 'ps2') {
    gameFolderHint = path.parse(path.dirname(game)).root === path.dirname(game) ? '' : path.dirname(game); // the game's own folder (never a whole drive)
    const bios = await ensureBios(id, base);
    if (!bios) return { ok: false, code: 'bios', error: `${EMUS[id].name} için geçerli BIOS bulunamadı. Açılan “bios” klasörüne konsolundan aldığın BIOS dosyasını koy (${id === 'ps1' ? '512 KB' : '4 MB'}).` };
    if (id === 'ps1') patchIni(path.join(base, 'settings.ini'), { Main: { SetupWizardIncomplete: 'false' }, GPU: { ResolutionScale: mult }, Display: { VSync: vsync ? 'true' : 'false' } });
    else {
      const ini = path.join(base, 'inis', 'PCSX2.ini');
      const cur = iniValue(ini, 'Filenames', 'BIOS');
      const keep = cur && fs.existsSync(path.join(base, 'bios', cur));
      patchIni(ini, {
        UI: { SettingsVersion: iniValue(ini, 'UI', 'SettingsVersion') || 1, SetupWizardIncomplete: 'false' },
        Folders: { Bios: 'bios' }, Filenames: { BIOS: keep ? cur : bios }, 'EmuCore/GS': { upscale_multiplier: mult, VsyncEnable: vsync ? 'true' : 'false' }
      });
    }
    ensureControls(id, id === 'ps1' ? path.join(base, 'settings.ini') : path.join(base, 'inis', 'PCSX2.ini'));
  } else if (id === 'ps3') {
    if (!fs.existsSync(path.join(base, 'dev_flash', 'vsh', 'module', 'vsh.self')))
      return { ok: false, code: 'firmware', error: 'RPCS3 için PS3 sistem yazılımı kurulu değil.' };
  } else if (id === 'ps4') await initShadPs4(emulator);
  if (deadzone != null) applyDeadzone(id, base, deadzone);
  const prof = profile && typeof profile === 'object' ? profile : null;
  applyProfile(id, base, prof && (prof.aspect || prof.filter) ? prof : null);
  applyLayout(id, base, prof && prof.layout);
  return { ok: true, game: target };
}

/* ---------- Game covers (Wikipedia REST summary thumbnails) ---------- */
const coverFile = () => userData('covers.json');
async function wikiJson(url) {
  for (let tries = 0; ; tries++) {
    const r = await net.fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (r.status === 429 && tries < 4) { await new Promise(x => setTimeout(x, 2000 * (tries + 1))); continue; }
    return r.ok ? r.json() : null;
  }
}
/* Same idea as the app's title matching: "Ape Escape 2" must never get the cover of "Ape Escape" */
const normName = s => String(s || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ')
  .replace(/\b(ii|iii|iv|vi)\b/g, r => ({ ii: '2', iii: '3', iv: '4', vi: '6' })[r]).replace(/\b(the|video|game)\b/g, ' ').replace(/\s+/g, ' ').trim();
function rankPages(name, titles) {
  const q = normName(name), words = q.split(' ').filter(Boolean), nums = words.filter(w => /^\d+$/.test(w));
  return titles.map(t => {
    const n = normName(t), tw = n.split(' ');
    if (nums.some(x => !tw.includes(x)) || tw.some(x => /^\d+$/.test(x) && !nums.includes(x) && !/^(19|20)\d\d$/.test(x))) return null; // different sequel
    return { t, score: n === q ? 0 : words.every(w => tw.includes(w)) ? 1 : 2 };
  }).filter(Boolean).sort((a, b) => a.score - b.score).map(x => x.t);
}
async function wikiSearch(name) {
  const j = await wikiJson('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=8&srsearch=' + encodeURIComponent(name + ' video game'));
  if (!j) throw new Error('search failed');
  return rankPages(name, ((j.query && j.query.search) || []).map(x => x.title).filter(t => !/^List of|\(franchise\)|\bseries\b/i.test(t)));
}
let covers = null, coverQueue = [], coverRunning = false;
async function coverLoop(send) {
  if (coverRunning) return; coverRunning = true;
  try {
    while (coverQueue.length) {
      const [id, slug] = coverQueue.shift();
      if (covers[id] && covers[id].u !== undefined) continue;
      try {
        // "?name" = a game that is not in the catalog: search Wikipedia for its article first
        const pages = slug.startsWith('?') ? await wikiSearch(slug.slice(1)) : [slug];
        let src = null;
        for (const page of pages.slice(0, 3)) {
          const j = await wikiJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(page));
          if (!j || (slug.startsWith('?') && !/video game|game\b/i.test(j.description || ''))) continue;
          src = (j.originalimage && j.originalimage.width <= 1200 && j.originalimage.source) || (j.thumbnail && j.thumbnail.source) || null;
          if (src) break;
        }
        covers[id] = { u: src, t: Date.now() };
        writeJson(coverFile(), covers);
        if (src) send(id, src);
      } catch { /* offline — try again next launch */ }
      await new Promise(x => setTimeout(x, 300));
    }
  } finally { coverRunning = false; }
}

/* ---------- Offline voice models (Vosk) ---------- */
const MODEL_BASE = 'https://ccoreilly.github.io/vosk-browser/models/';
const VOICE_MODELS = {
  tr: 'vosk-model-small-tr-0.3', en: 'vosk-model-small-en-us-0.15', de: 'vosk-model-small-de-0.15', fr: 'vosk-model-small-fr-pguyot-0.3',
  es: 'vosk-model-small-es-0.3', it: 'vosk-model-small-it-0.4', pt: 'vosk-model-small-pt-0.3', ru: 'vosk-model-small-ru-0.4', zh: 'vosk-model-small-cn-0.3',
  az: 'vosk-model-small-tr-0.3'
};
const voiceBusy = new Map();

function registerSchemes() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'kzres', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
}

function registerServices(getWin) {
  const send = (ch, data) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send(ch, data); };

  protocol.handle('kzres', req => {
    const u = new URL(req.url);
    if (u.host !== 'voice') return new Response('not found', { status: 404 });
    const name = path.basename(decodeURIComponent(u.pathname));
    const f = userData('voice', name);
    if (!/\.tar\.gz$/.test(name) || !fs.existsSync(f)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(f).toString());
  });

  ipcMain.handle('emu-status', () => Object.fromEntries(Object.keys(EMUS).map(id => {
    const info = readJson(path.join(emuDir(id), 'kizuna.json'), null);
    return [id, info && fs.existsSync(info.path) ? info : null];
  })));
  ipcMain.handle('emu-install', async (e, id) => {
    try { return { ok: true, ...(await installEmu(id, p => send('emu-progress', p))) }; }
    catch (err) { send('emu-progress', { id, phase: 'error', error: err.message }); return { ok: false, error: err.message }; }
  });
  ipcMain.handle('emu-remove', (e, id) => {
    if (!EMUS[id]) return { ok: false, error: 'Bilinmeyen emülatör' };
    if (emuBusy.has(id)) return { ok: false, error: 'Kurulum sürerken silinemez' };
    try { fs.rmSync(emuDir(id), { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); }
    catch (err) { return { ok: false, error: /EBUSY|EPERM/.test(err.code) ? 'Emülatör şu an açık — önce kapatıp tekrar dene.' : err.message }; }
    return { ok: !fs.existsSync(emuDir(id)) };
  });
  ipcMain.handle('emu-open', (e, id, sub) => {
    const info = readJson(path.join(emuDir(id), 'kizuna.json'), null);
    if (!info) return false;
    const dir = sub === 'bios' ? path.join(path.dirname(info.path), 'bios') : path.dirname(info.path);
    fs.mkdirSync(dir, { recursive: true });
    shell.openPath(dir); return true;
  });
  ipcMain.handle('emu-run', (e, id) => {
    const info = readJson(path.join(emuDir(id), 'kizuna.json'), null);
    if (!info || !fs.existsSync(info.path)) return false;
    spawn(info.path, [], { cwd: path.dirname(info.path), detached: true, stdio: 'ignore' }).unref(); return true;
  });

  /* Save-data folder of an emulator (Kizuna's copy or the .exe the user linked); falls back to the emulator's folder */
  ipcMain.handle('emu-saves', (e, id, exe) => {
    if (!EMUS[id] || typeof exe !== 'string' || !/\.exe$/i.test(exe) || !fs.existsSync(exe)) return { ok: false, error: 'Emülatör bulunamadı.' };
    const base = path.dirname(exe), docs = app.getPath('documents'), roam = app.getPath('appData');
    const cand = {
      ps1: [path.join(base, 'memcards'), path.join(docs, 'DuckStation', 'memcards')],
      ps2: [path.join(base, 'memcards'), path.join(docs, 'PCSX2', 'memcards')],
      ps3: [path.join(base, 'dev_hdd0', 'home', '00000001', 'savedata')],
      ps4: [path.join(base, 'user', 'savedata'), path.join(roam, 'shadPS4', 'savedata')]
    }[id];
    const dir = cand.find(d => fs.existsSync(d));
    shell.openPath(dir || base);
    return { ok: true, found: !!dir, path: dir || base };
  });

  ipcMain.handle('emu-firmware', async () => {
    const info = readJson(path.join(emuDir('ps3'), 'kizuna.json'), null);
    if (!info || !fs.existsSync(info.path)) return { ok: false, error: 'Önce RPCS3’ü Kizuna’ya kur.' };
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile'], filters: [{ name: 'PS3 sistem yazılımı', extensions: ['pup', 'PUP'] }] });
    if (r.canceled) return { ok: false };
    spawn(info.path, ['--installfw', r.filePaths[0]], { cwd: path.dirname(info.path), detached: true, stdio: 'ignore' }).unref();
    return { ok: true };
  });

  /* One click: the official PS3 system software straight from Sony's own update server (the same file the
     PlayStation site offers), then RPCS3 installs it. Only *.ps3.update.playstation.net URLs are accepted. */
  let fwBusy = false;
  ipcMain.handle('emu-firmware-auto', async () => {
    const info = readJson(path.join(emuDir('ps3'), 'kizuna.json'), null);
    if (!info || !fs.existsSync(info.path)) return { ok: false, error: 'Önce RPCS3’ü Kizuna’ya kur.' };
    if (fwBusy) return { ok: false, error: 'Sistem yazılımı zaten indiriliyor.' };
    fwBusy = true;
    const base = path.dirname(info.path), done = () => fs.existsSync(path.join(base, 'dev_flash', 'vsh', 'module', 'vsh.self'));
    try {
      const list = await (await net.fetch('https://fus01.ps3.update.playstation.net/update/ps3/list/us/ps3-updatelist.txt', { headers: { 'User-Agent': UA } })).text();
      const m = list.match(/CDN=(https?:\/\/[a-z0-9.-]+\.ps3\.update\.playstation\.net\/[^\s;]+\/PS3UPDAT\.PUP)/i);
      if (!m) throw new Error('Sony güncelleme listesi okunamadı');
      const ver = (list.match(/SystemSoftwareVersion=([\d.]+);CDN=[^;]*PS3UPDAT/i) || [])[1] || '';
      const file = userData('downloads', 'PS3UPDAT.PUP');
      send('emu-progress', { id: 'ps3', phase: 'firmware', percent: 0 });
      await download(m[1], file, p => send('emu-progress', { id: 'ps3', phase: 'firmware', percent: Math.round(p * 100) }));
      send('emu-progress', { id: 'ps3', phase: 'fwinstall', percent: 100 });
      spawn(info.path, ['--installfw', file], { cwd: base, detached: true, stdio: 'ignore' }).unref();
      for (let i = 0; i < 600 && !done(); i++) await new Promise(r => setTimeout(r, 1000)); // RPCS3 shows its own progress window
      if (!done()) throw new Error('RPCS3 kurulumu tamamlanmadı. RPCS3 penceresindeki adımları kontrol et.');
      try { fs.unlinkSync(file); } catch {}
      send('emu-progress', { id: 'ps3', phase: 'done', percent: 100 });
      return { ok: true, version: ver };
    } catch (err) { return { ok: false, error: err.message }; }
    finally { fwBusy = false; }
  });

  ipcMain.handle('covers-get', (e, list) => {
    if (!covers) covers = readJson(coverFile(), {});
    const out = {};
    const week = 7 * 864e5;
    for (const [id, slug, first] of Array.isArray(list) ? list.slice(0, 500) : []) {
      if (typeof id !== 'string' || typeof slug !== 'string') continue;
      const c = covers[id];
      if (c && c.u) out[id] = c.u;
      else if (!c || (c.u === null && Date.now() - c.t > week)) { if (c) delete covers[id]; if (first || slug.startsWith('?')) coverQueue.unshift([id, slug]); else coverQueue.push([id, slug]); } // the user's own games first
    }
    coverLoop((id, u) => send('cover', { id, u }));
    return out;
  });

  ipcMain.handle('voice-model', async (e, lang) => {
    const name = VOICE_MODELS[lang] || VOICE_MODELS.en;
    const file = userData('voice', name + '.tar.gz');
    const url = 'kzres://voice/' + name + '.tar.gz';
    if (fs.existsSync(file)) return { ok: true, url, lang: VOICE_MODELS[lang] ? lang : 'en' };
    if (!voiceBusy.has(name)) voiceBusy.set(name, download(MODEL_BASE + name + '.tar.gz', file, p => send('voice-progress', Math.round(p * 100))).finally(() => voiceBusy.delete(name)));
    try { await voiceBusy.get(name); return { ok: true, url, lang: VOICE_MODELS[lang] ? lang : 'en', fresh: true }; }
    catch (err) { return { ok: false, error: err.message }; }
  });
}

module.exports = { registerSchemes, registerServices, windowOptions, trackWindow, prepareLaunch, download, extract, userData };

'use strict';
/* ======================= Sony controller extras over WebHID =======================
   DualSense / DualSense Edge / DualShock 4. The Gamepad API only gives buttons and axes, so the controller's
   own HID reports are used (same byte layouts as the Linux hid-playstation driver):
   - input:  battery + charging state, motion sensor (gyro / accelerometer), two touchpad fingers
   - output: light bar colour, player LEDs, mic LED, adaptive trigger effects (DualSense only)
   USB:  DualSense input 0x01 / output 0x02 · DualShock 4 input 0x01 / output 0x05
   BT:   DualSense input 0x31 / output 0x31 · DualShock 4 input 0x11 / output 0x11 (both with CRC32, seed 0xA2).
   Over Bluetooth the pad sends a short report 0x01 until feature report 0x05 is read once. */
const DsHid = (() => {
  const VID = 0x054c, DS = [0x0ce6, 0x0df2], DS4 = [0x05c4, 0x09cc, 0x0ba0];
  const PLAYER = [0x00, 0x04, 0x0a, 0x15, 0x1b, 0x1f];
  const famOf = d => (d && d.vendorId === VID) ? (DS.includes(d.productId) ? 'ds' : DS4.includes(d.productId) ? 'ds4' : '') : '';
  const DEF = () => ({ on: false, color: '#93c572', bri: 100, player: 1, mic: false, trig: { l: { m: 'off', p: 2, s: 5, f: 12 }, r: { m: 'off', p: 2, s: 5, f: 12 } } });
  let dev = null, fam = '', conn = '', opening = null, featTried = false, seq = 0, released = false;
  let bat = null, lowWarned = false, onChange = null, sending = false, pending = false, applied = false;
  const motion = { gx: 0, gy: 0, gz: 0, ax: 0, ay: 0, az: 0, t: 0 };
  const touch = [{ on: false, x: 0, y: 0 }, { on: false, x: 0, y: 0 }];

  function cfg() {
    const d = DEF(), s = (typeof S !== 'undefined' && S.dsOut) || {};
    return { ...d, ...s, trig: { l: { ...d.trig.l, ...((s.trig || {}).l || {}) }, r: { ...d.trig.r, ...((s.trig || {}).r || {}) } } };
  }
  const notify = () => { if (onChange) onChange(); };
  function setConn(c) { if (conn !== c) { conn = c; notify(); } if (!applied && cfg().on) { applied = true; push(); } }

  /* ---------- input ---------- */
  function readTouch(d, o, i) {
    const c = d.getUint8(o), t = touch[i];
    t.on = !(c & 0x80);
    t.x = d.getUint8(o + 1) | ((d.getUint8(o + 2) & 0x0f) << 8);
    t.y = (d.getUint8(o + 2) >> 4) | (d.getUint8(o + 3) << 4);
  }
  function setBat(n) {
    if (bat && bat.pct === n.pct && bat.state === n.state) return;
    bat = n; notify();
    if (n.state === 'discharging' && n.pct != null && n.pct <= 15 && !lowWarned) {
      lowWarned = true;
      toast(`🔋 ${fam === 'ds' ? 'DualSense' : 'DualShock 4'} pili azaldı: %${n.pct} — kolu şarja tak`, 'warn', 6000);
    }
    if (n.state !== 'discharging') lowWarned = false;
  }
  function dsBattery(s) {   // low nibble 0–10, high nibble 0 discharging / 1 charging / 2 full / ≥0xA error
    const lvl = s & 0x0f, chg = s >> 4;
    const state = chg === 0 ? 'discharging' : chg === 1 ? 'charging' : chg === 2 ? 'full' : 'error';
    setBat({ state, pct: state === 'full' ? 100 : state === 'error' ? null : Math.min(100, lvl * 10 + 5) });
  }
  function ds4Battery(s) {  // low nibble level, bit 4 = cable; with cable 0–9 charging, 10 charging 100 %, 11 full
    const lvl = s & 0x0f;
    if (s & 0x10) {
      if (lvl < 10) setBat({ state: 'charging', pct: lvl * 10 + 5 });
      else if (lvl === 10) setBat({ state: 'charging', pct: 100 });
      else if (lvl === 11) setBat({ state: 'full', pct: 100 });
      else setBat({ state: 'error', pct: null });
    } else setBat({ state: 'discharging', pct: lvl < 10 ? lvl * 10 + 5 : 100 });
  }
  function parse(e) {
    const id = e.reportId, d = e.data, n = d.byteLength;
    let b = -1;
    if (fam === 'ds') { if (id === 0x01 && n >= 53) { b = 0; setConn('USB'); } else if (id === 0x31 && n >= 54) { b = 1; setConn('Bluetooth'); } }
    else { if (id === 0x01 && n >= 42) { b = 0; setConn('USB'); } else if (id === 0x11 && n >= 44) { b = 2; setConn('Bluetooth'); } }
    if (b < 0) {
      if (id === 0x01) {     // Bluetooth "simple" report: switch the pad to full reports once
        setConn('Bluetooth');
        if (!featTried) { featTried = true; dev.receiveFeatureReport(0x05).catch(() => {}); }
        if (!bat) setBat({ state: 'wait', pct: null });
      }
      return;
    }
    const g = b + (fam === 'ds' ? 15 : 12), a = g + 6;
    motion.gx = d.getInt16(g, true); motion.gy = d.getInt16(g + 2, true); motion.gz = d.getInt16(g + 4, true);
    motion.ax = d.getInt16(a, true); motion.ay = d.getInt16(a + 2, true); motion.az = d.getInt16(a + 4, true);
    motion.t = performance.now();
    if (fam === 'ds') { readTouch(d, b + 32, 0); readTouch(d, b + 36, 1); dsBattery(d.getUint8(b + 52)); }
    else { readTouch(d, b + 34, 0); readTouch(d, b + 38, 1); ds4Battery(d.getUint8(b + 29)); }
  }

  /* ---------- output ---------- */
  const CRC_T = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
  function crcFill(data, reportId) {     // CRC32 over [0xA2, report id, payload…] into the last 4 bytes
    let c = 0xffffffff;
    const step = x => { c = CRC_T[(c ^ x) & 0xff] ^ (c >>> 8); };
    step(0xa2); step(reportId);
    for (let i = 0; i < data.length - 4; i++) step(data[i]);
    c = (c ^ 0xffffffff) >>> 0;
    data[data.length - 4] = c & 255; data[data.length - 3] = (c >>> 8) & 255; data[data.length - 2] = (c >>> 16) & 255; data[data.length - 1] = (c >>> 24) & 255;
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
  /* Adaptive trigger effect (11 bytes): 0x05 off, 0x21 feedback (resistance from a zone on), 0x25 weapon (click between
     two zones), 0x26 vibration (pulses from a zone on). Zones 0–9 run from released to fully pressed. */
  function trigBytes(t) {
    const out = new Uint8Array(11);
    if (!t || t.m === 'off') { out[0] = 0x05; return out; }
    const s = clamp(t.s, 1, 8);
    if (t.m === 'gun') {
      const start = clamp(t.p, 2, 7), end = Math.min(8, start + 3), zones = (1 << start) | (1 << end);
      out[0] = 0x25; out[1] = zones & 255; out[2] = (zones >> 8) & 255; out[3] = s - 1;
      return out;
    }
    const p = clamp(t.p, 0, 9);
    let act = 0, force = 0;
    for (let i = p; i < 10; i++) { act |= 1 << i; force |= (s - 1) << (3 * i); }
    out[0] = t.m === 'vib' ? 0x26 : 0x21;
    out[1] = act & 255; out[2] = (act >> 8) & 255;
    out[3] = force & 255; out[4] = (force >>> 8) & 255; out[5] = (force >>> 16) & 255; out[6] = (force >>> 24) & 255;
    if (t.m === 'vib') out[9] = clamp(t.f, 1, 255);
    return out;
  }
  function rgb(o) {
    const h = /^#?([0-9a-f]{6})$/i.exec(o.color || '') ? o.color.replace('#', '') : '93c572', k = clamp(o.bri, 0, 100) / 100;
    return [0, 2, 4].map(i => Math.round(parseInt(h.substr(i, 2), 16) * k));
  }
  function dsCommon(o, releaseOnly) {
    const c = new Uint8Array(47);
    if (releaseOnly) { c[38] = 0x02; c[41] = 0x02; return c; }   // let go of the boot-time blue light so our colour shows
    c[0] = 0x04 | 0x08;                // right + left trigger effect
    c[1] = 0x01 | 0x04 | 0x10;         // mic LED, light bar, player LEDs
    c[8] = o.mic ? 1 : 0;
    c.set(trigBytes(o.trig.r), 10); c.set(trigBytes(o.trig.l), 21);
    c[43] = PLAYER[clamp(o.player, 0, 5)];
    const [r, g, b] = rgb(o); c[44] = r; c[45] = g; c[46] = b;
    return c;
  }
  async function sendDs(c) {
    if (conn === 'USB') return dev.sendReport(0x02, c);
    const d = new Uint8Array(77);
    d[0] = (seq << 4) & 0xf0; seq = (seq + 1) & 15; d[1] = 0x10; d.set(c, 2);
    crcFill(d, 0x31); return dev.sendReport(0x31, d);
  }
  async function sendNow() {
    if (!dev || !conn) return;
    const o = cfg();
    if (fam === 'ds') {
      if (!released) { released = true; await sendDs(dsCommon(o, true)); await new Promise(r => setTimeout(r, 30)); }
      return sendDs(dsCommon(o));
    }
    const [r, g, b] = rgb(o);
    if (conn === 'USB') { const d = new Uint8Array(31); d[0] = 0x02; d[5] = r; d[6] = g; d[7] = b; return dev.sendReport(0x05, d); }
    const d = new Uint8Array(77); d[0] = 0xc0; d[2] = 0x02; d[7] = r; d[8] = g; d[9] = b;
    crcFill(d, 0x11); return dev.sendReport(0x11, d);
  }
  async function push() {
    pending = true; if (sending) return;
    sending = true;
    try { while (pending) { pending = false; try { await sendNow(); } catch (e) { console.warn('DsHid send', e); } await new Promise(r => setTimeout(r, 20)); } }
    finally { sending = false; }
  }

  /* ---------- device ---------- */
  async function open(d) {
    try { if (!d.opened) await d.open(); } catch (e) { console.warn('DsHid open', e); return false; }
    dev = d; fam = famOf(d); conn = ''; bat = null; featTried = false; released = false; applied = false; seq = 0;
    touch.forEach(t => { t.on = false; }); motion.t = 0;
    d.addEventListener('inputreport', parse);
    notify();
    return true;
  }
  function stop() {
    if (!dev) return;
    dev.removeEventListener('inputreport', parse);
    dev.close().catch(() => {}); dev = null; fam = ''; conn = ''; bat = null;
    notify();
  }
  if (navigator.hid) navigator.hid.addEventListener('disconnect', e => { if (dev && e.device === dev) stop(); });

  return {
    supported: () => !!navigator.hid,
    get linked() { return !!dev; }, get fam() { return fam; }, get conn() { return conn; }, get battery() { return bat; },
    motion, touch, cfg, watch(fn) { onChange = fn; },
    /* ask = true only from a click: the HID device picker needs a user gesture */
    start(ask, want) {
      if (dev || !navigator.hid) return Promise.resolve(!!dev);
      if (opening) return opening;
      opening = (async () => {
        const ok = d => famOf(d) && (!want || famOf(d) === want);
        let d = (await navigator.hid.getDevices()).find(ok);
        if (!d && ask) {
          const filters = [...DS, ...DS4].map(productId => ({ vendorId: VID, productId }));
          try { d = (await navigator.hid.requestDevice({ filters })).find(ok); } catch {}
        }
        return d ? open(d) : false;
      })().finally(() => { opening = null; });
      return opening;
    },
    stop,
    /* save a change to the output settings and send it to the pad */
    set(patch) {
      const o = cfg(), n = { ...o, ...patch, on: true };
      if (patch.trig) n.trig = { l: { ...o.trig.l, ...(patch.trig.l || {}) }, r: { ...o.trig.r, ...(patch.trig.r || {}) } };
      S.dsOut = n; save(); push();
    },
    reset() { S.dsOut = { ...DEF(), on: true }; save(); push(); },
    _trigBytes: trigBytes, _crcFill: crcFill
  };
})();

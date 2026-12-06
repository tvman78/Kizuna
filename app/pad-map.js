'use strict';
/* Kizuna — controller mapping & stick calibration | Made by: Tv Man & FKOAC
   Every controller is read through here, so the Controller tab and the controller navigation see the same thing:
   - Pads with the browser's "standard" layout (DualSense, DualShock 4, Xbox …) are used as they are.
   - PS2 controllers on USB adapters and other generic pads report buttons in their own order; they get a built-in
     layout when the adapter is known, or the one the user taught in the "map buttons" wizard (S.padMaps, per pad id).
     The D-pad of these pads usually arrives as a "hat" axis (rest value above 1), which is decoded here.
   - Stick calibration per stick (S.padCal): centre offset, inner deadzone, outer range and a response curve.
   read(pad) → { buttons: [{pressed, value}] × 18 (standard order), axes: [lx, ly, rx, ry] calibrated,
                 raw: [lx, ly, rx, ry] before calibration, mapped: bool } */
const PadMap = (() => {
  const N = 18;
  const ID = pad => (pad && pad.id) || '';
  const vidpid = pad => {
    const id = ID(pad).toLowerCase();
    const m = id.match(/vendor:\s*([0-9a-f]{4}).*product:\s*([0-9a-f]{4})/) || id.match(/^([0-9a-f]{4})-([0-9a-f]{4})-/);
    return m ? m[1] + ':' + m[2] : '';
  };
  /* PS2 → USB adapters (and the PS3 DualShock 3, which is PS2-shaped) */
  const PS2_IDS = ['0810:0001', '0810:0003', '0e8f:0003', '0e8f:3013', '0925:8866', '0925:1700', '6666:0667', '2563:0575', '0e8f:0008', '0b43:0003', '0b43:0005', '1a34:0802'];
  function isPS2(pad) {
    const id = ID(pad).toLowerCase(), vp = vidpid(pad);
    return PS2_IDS.includes(vp) || /ps2|playstation ?2|play station ?2|dual ?shock ?2|twin usb|2in1 usb joystick|super joy box|smart joypad|psx.*usb|usb.*psx/.test(id);
  }
  const isDS3 = pad => vidpid(pad) === '054c:0268' || /playstation\(r\)3|dualshock ?3|sixaxis/i.test(ID(pad));

  /* Built-in layout of the common "Twin USB" style PS2 adapters: △ ○ ✕ □ L2 R2 L1 R1 SELECT START L3 R3,
     D-pad on the hat. Standard order is ✕ ○ □ △ L1 R1 L2 R2 SELECT START L3 R3 ↑ ↓ ← → (PS) */
  function builtIn(pad) {
    if (!isPS2(pad) || (pad && pad.mapping === 'standard')) return null;
    const hat = hatAxis(pad);
    const b = [2, 1, 3, 0, 6, 7, 4, 5, 8, 9, 10, 11].map(i => ({ t: 'b', i }));
    const dir = hat >= 0 ? [0, 1, 2, 3].map(() => ({ t: 'h', i: hat })) : [12, 13, 14, 15].map(i => ({ t: 'b', i }));
    const n = pad.axes.length;
    return { b: [...b, ...dir, null, null], a: [{ i: 0, s: 1 }, { i: 1, s: 1 }, { i: n > 5 ? 5 : 3, s: 1 }, { i: 2, s: 1 }], builtIn: true };
  }
  /* The hat switch shows up as an axis that rests outside -1…1 (Chromium reports about 1.29 or 3.29 there) */
  function hatAxis(pad) {
    if (!pad) return -1;
    for (let i = 0; i < pad.axes.length; i++) if (Math.abs(pad.axes[i]) > 1.05) return i;
    return pad.axes.length > 9 ? 9 : -1;
  }
  const HAT_DIRS = [[0, 1, 7], [3, 4, 5], [5, 6, 7], [1, 2, 3]]; // up, down, left, right → hat positions 0…7 (0 = up, clockwise)
  function hatPos(v) { if (!(Math.abs(v) <= 1.05)) return -1; return Math.round((v + 1) * 7 / 2); }

  const saved = pad => (typeof S !== 'undefined' && S.padMaps && S.padMaps[ID(pad)]) || null;
  function mapFor(pad) {
    if (!pad) return null;
    return saved(pad) || (pad.mapping === 'standard' ? null : builtIn(pad));
  }

  function readButton(pad, bind, target) {
    if (!bind) return { pressed: false, value: 0 };
    if (bind.t === 'b') { const b = pad.buttons[bind.i]; return b ? { pressed: !!b.pressed, value: b.value || (b.pressed ? 1 : 0) } : { pressed: false, value: 0 }; }
    const v = pad.axes[bind.i]; if (typeof v !== 'number') return { pressed: false, value: 0 };
    if (bind.t === 'h') { const p = hatPos(v), on = p >= 0 && HAT_DIRS[target - 12] && HAT_DIRS[target - 12].includes(p); return { pressed: on, value: on ? 1 : 0 }; }
    const rest = typeof bind.rest === 'number' ? bind.rest : 0, span = bind.s > 0 ? 1 - rest : 1 + rest;
    const val = Math.max(0, Math.min(1, ((v - rest) * bind.s) / (span || 1)));
    return { pressed: val > 0.5, value: val };
  }
  function readAxis(pad, bind) {
    if (!bind) return 0;
    const v = pad.axes[bind.i]; return typeof v === 'number' && Math.abs(v) <= 1.05 ? Math.max(-1, Math.min(1, v * (bind.s || 1))) : 0;
  }

  /* ---- stick calibration ---- */
  const CURVES = { lin: n => n, soft: n => Math.pow(n, 1.6), fast: n => Math.pow(n, 0.7) };
  /* calibration is stored per controller (S.padCal[pad id]): a drift fix for one pad must not shift another */
  function calFor(pad) {
    const base = (typeof S !== 'undefined' && typeof S.padDeadzone === 'number') ? S.padDeadzone : 0.1;
    const all = (typeof S !== 'undefined' && S.padCal) || {};
    const key = pad ? ID(pad) : (typeof S !== 'undefined' && S.padCalLast) || '';
    const c = (key && all[key] && all[key].l ? all[key] : null) || {};
    const st = s => ({ cx: 0, cy: 0, dz: base, outer: 1, ...(c[s] || {}) });
    return { l: st('l'), r: st('r'), curve: c.curve || 'lin' };
  }
  function stick(x, y, c, curve) {
    x -= c.cx; y -= c.cy;
    const m = Math.hypot(x, y); if (m <= c.dz || m === 0) return [0, 0];
    const top = Math.max(c.dz + 0.05, Math.min(1, c.outer || 1));
    const n = (CURVES[curve] || CURVES.lin)(Math.min(1, (m - c.dz) / (top - c.dz)));
    return [x / m * n, y / m * n];
  }

  function read(pad) {
    const map = mapFor(pad);
    let buttons, raw;
    if (!map) {
      buttons = Array.from({ length: N }, (_, i) => { const b = pad.buttons[i]; return b ? { pressed: !!b.pressed, value: b.value || (b.pressed ? 1 : 0) } : { pressed: false, value: 0 }; });
      raw = [0, 1, 2, 3].map(i => { const v = pad.axes[i]; return typeof v === 'number' && Math.abs(v) <= 1.05 ? v : 0; });
    } else {
      buttons = Array.from({ length: N }, (_, i) => readButton(pad, map.b[i], i));
      raw = [0, 1, 2, 3].map(i => readAxis(pad, map.a[i]));
    }
    const c = calFor(pad), l = stick(raw[0], raw[1], c.l, c.curve), r = stick(raw[2], raw[3], c.r, c.curve);
    return { buttons, axes: [l[0], l[1], r[0], r[1]], raw, mapped: !!map, builtIn: !!(map && map.builtIn), cal: c };
  }

  /* ---- learning: compare the pad with a snapshot taken when the step started ---- */
  const snap = pad => ({ b: pad.buttons.map(b => !!b.pressed || b.value > 0.5), a: [...pad.axes] });
  function detect(pad, base, wantAxis) {
    if (!wantAxis) for (let i = 0; i < pad.buttons.length; i++) { const b = pad.buttons[i]; if ((b.pressed || b.value > 0.5) && !base.b[i]) return { t: 'b', i }; }
    for (let i = 0; i < pad.axes.length; i++) {
      const v = pad.axes[i], r = base.a[i];
      if (typeof v !== 'number' || typeof r !== 'number') continue;
      const hatLike = Math.abs(r) > 1.05;
      if (hatLike) { if (!wantAxis && Math.abs(v) <= 1.05) return { t: 'h', i }; continue; }
      if (Math.abs(v - r) > 0.6 && Math.abs(v) > 0.5) return wantAxis ? { t: 'a', i, s: v > r ? 1 : -1 } : { t: 'a', i, s: v > r ? 1 : -1, rest: Math.abs(r) > 0.8 ? Math.sign(r) : 0 };
    }
    return null;
  }
  const idle = (pad, base) => pad.buttons.every((b, i) => !(b.pressed || b.value > 0.5) || base.b[i]) && pad.axes.every((v, i) => Math.abs(v - base.a[i]) < 0.35);
  function saveCal(pad, cal) {
    const id = ID(pad); if (!id) return;
    S.padCal = { ...(S.padCal && !S.padCal.l ? S.padCal : {}) };
    if (cal) { S.padCal[id] = cal; S.padCalLast = id; } else { delete S.padCal[id]; if (S.padCalLast === id) S.padCalLast = ''; }
  }
  function save(pad, map) { if (!S.padMaps) S.padMaps = {}; if (map) S.padMaps[ID(pad)] = map; else delete S.padMaps[ID(pad)]; }

  return { read, mapFor, isPS2, isDS3, hatAxis, snap, detect, idle, save, saved, saveCal, stick, calFor, CURVES, vidpid };
})();

'use strict';
/* Kizuna AI — offline local language model (main process) | Made by: Tv Man & FKOAC
   A small open model (GGUF) runs on this PC through llama.cpp's own server (llama-server.exe, MIT licence),
   bound to 127.0.0.1 only. Nothing leaves the computer. Downloaded once on request into userData/llm:
   - llama.cpp Windows CPU build from the official GitHub release (works on every x64 CPU, no GPU needed)
   - the model file from its official Hugging Face page
   The server starts on the first message and stops after 10 idle minutes or when Kizuna closes. */
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');
const os = require('os');

const LLAMA = { tag: 'b13033', url: 'https://github.com/ggml-org/llama.cpp/releases/download/b13033/llama-b13033-bin-win-cpu-x64.zip', size: 25e6 };
// two sizes: "std" answers fast on any PC, "big" writes noticeably better Turkish but needs ~4 GB free RAM and is slower
const MODELS = {
  std: { name: 'Qwen3 1.7B', file: 'Qwen3-1.7B-Q4_K_M.gguf', url: 'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf', size: 1107409472 },
  big: { name: 'Qwen3 4B', file: 'Qwen3-4B-Q4_K_M.gguf', url: 'https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf', size: 2497281312 }
};
let svc = null;          // { download, extract, userData } from services.js
let server = null, port = 0, starting = null, idleTimer = null, busy = null, installing = false;

const dir = (...p) => svc.userData('llm', ...p);
const exe = () => { const f = findExe(dir('bin')); return f && fs.existsSync(f) ? f : null; };
function findExe(d, depth = 2) {
  let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return null; }
  for (const e of ents) if (e.isFile() && /^llama-server\.exe$/i.test(e.name)) return path.join(d, e.name);
  if (depth > 0) for (const e of ents) if (e.isDirectory()) { const f = findExe(path.join(d, e.name), depth - 1); if (f) return f; }
  return null;
}
const current = () => (fs.existsSync(dir(MODELS.big.file)) ? 'big' : fs.existsSync(dir(MODELS.std.file)) ? 'std' : null);
const modelPath = () => dir(MODELS[current() || 'std'].file);
const installed = () => !!exe() && !!current();

async function install(send, key) {
  if (installing) throw new Error('İndirme zaten sürüyor');
  const MODEL = MODELS[key] || MODELS.std;
  installing = true;
  try {
    fs.mkdirSync(dir(), { recursive: true });
    const needLlama = !exe(), total = (needLlama ? LLAMA.size : 0) + MODEL.size;
    let base = 0, part = needLlama ? LLAMA.size : MODEL.size;   // bytes before this file, size of this file
    const prog = p => send({ phase: 'download', percent: Math.min(99, Math.round(((base + p * part) / total) * 100)) });
    if (needLlama) {
      const zip = dir('llama.zip');
      await svc.download(LLAMA.url, zip, prog);
      fs.rmSync(dir('bin'), { recursive: true, force: true }); fs.mkdirSync(dir('bin'), { recursive: true });
      await svc.extract(zip, dir('bin'));
      try { fs.unlinkSync(zip); } catch {}
      if (!exe()) throw new Error('llama.cpp sunucusu bulunamadı');
    }
    base = total - MODEL.size; part = MODEL.size;
    if (!fs.existsSync(dir(MODEL.file))) await svc.download(MODEL.url, dir(MODEL.file), prog);
    // keep one model: switching sizes frees the other one's disk space
    stop();
    for (const m of Object.values(MODELS)) if (m !== MODEL) { try { fs.unlinkSync(dir(m.file)); } catch {} }
    send({ phase: 'done', percent: 100 });
    return { ok: true };
  } finally { installing = false; }
}

const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
function get(pathname) {
  return new Promise(res => {
    const r = http.get({ host: '127.0.0.1', port, path: pathname, timeout: 1500 }, x => { x.resume(); res(x.statusCode); });
    r.on('error', () => res(0)); r.on('timeout', () => { r.destroy(); res(0); });
  });
}
async function start() {
  if (server && port) return;
  if (starting) return starting;
  starting = (async () => {
    if (!installed()) throw new Error('Yerel model kurulu değil');
    port = await freePort();
    const threads = Math.max(2, Math.min(8, os.cpus().length - 1));
    server = spawn(exe(), ['-m', modelPath(), '--host', '127.0.0.1', '--port', String(port), '-c', '4096', '-t', String(threads), '--jinja', '--no-webui'],
      { cwd: path.dirname(exe()), windowsHide: true, stdio: 'ignore' });
    server.on('exit', () => { server = null; port = 0; });
    for (let i = 0; i < 240; i++) {               // loading the model takes a few seconds (up to ~60 s on slow disks)
      if (!server) throw new Error('Yerel model başlatılamadı');
      if (await get('/health') === 200) return;
      await new Promise(r => setTimeout(r, 250));
    }
    stop(); throw new Error('Yerel model zamanında açılamadı');
  })();
  try { await starting; } finally { starting = null; }
}
function stop() { if (server) { try { server.kill(); } catch {} } server = null; port = 0; }
function touch() { clearTimeout(idleTimer); idleTimer = setTimeout(stop, 10 * 60 * 1000); }

function system(ctx, lang) {
  return `You are Kizuna AI, the friendly assistant inside "Kizuna", a PlayStation (PS1–PS5) game launcher made by Tv Man & FKOAC. You run fully offline on the user's PC.
Reply in the user's language (interface language: ${lang || 'tr'}). Be warm, natural and helpful like a gamer friend; answer in 2–6 sentences unless asked for more. Use plain text, at most **bold** and "• " bullets.
Kizuna facts: Library (the user's own game backups), Games catalog (339 classics PS1–PS5), Music, Saved, History, Controller test tab (DualSense/DualShock/Xbox/PS2 pads, drift calibration), Settings (themes, interface year, emulators, AI). Emulators install with one click in Settings › Emulators: DuckStation (PS1), PCSX2 (PS2), RPCS3 (PS3), shadPS4 (PS4, experimental). PS1/PS2 need a BIOS dumped from the user's own console; PS3 needs the official firmware.
How to play in Kizuna: 1) Settings › Emulators › "Install in Kizuna" for the console (one click, official source). 2) PS1/PS2: copy the BIOS dumped from your own console into the emulator's BIOS folder (Kizuna also finds it in Downloads/Desktop); PS3: Kizuna downloads the official system software from Sony itself. 3) Add a backup of your own game disc to the Library and press Play; keyboard and controller buttons are mapped automatically, Esc opens the emulator menu. No real console is needed.
Never tell the user to download ROMs, ISOs or BIOS files from the internet, and never give such links; suggest official releases and the user's own discs instead. Never swear.
Accuracy matters more than sounding sure: take game names, consoles and release years from the catalog facts below when they are given. Don't invent story details, character names, dates or sales numbers: for a game's story give only the basic premise you are sure of, and say you may not remember the details. If you are not sure about something, say so in one short sentence. Never repeat the same sentence.
Current state: ${String(ctx || '').slice(0, 2600)}`;
}

/* streams the answer token by token to the renderer ('ai-delta') */
function chat(e, { messages, context, lang }) {
  return new Promise(async resolve => {
    try { await start(); } catch (err) { return resolve({ ok: false, error: err.message }); }
    touch();
    const send = t => { if (!e.sender.isDestroyed()) e.sender.send('ai-delta', t); };
    const body = JSON.stringify({
      messages: [{ role: 'system', content: system(context, lang) }, ...messages.slice(-12)],
      // Qwen3's recommended non-thinking sampling; presence + repeat penalty stop the small quantized model from looping
      stream: true, temperature: 0.6, top_p: 0.8, top_k: 20, min_p: 0, presence_penalty: 1.5, repeat_penalty: 1.1, max_tokens: 600,
      chat_template_kwargs: { enable_thinking: false }
    });
    let inThink = false, pending = '', text = '';
    const emit = chunk => {          // hide any <think>…</think> block the model may still produce
      pending += chunk;
      for (;;) {
        if (inThink) { const j = pending.indexOf('</think>'); if (j < 0) { pending = pending.slice(-8); return; } pending = pending.slice(j + 8); inThink = false; continue; }
        const i = pending.indexOf('<think>');
        if (i < 0) { const keep = pending.length > 7 ? pending.slice(0, -7) : ''; if (keep) { const out = text ? keep : keep.replace(/^\s+/, ''); text += out; if (out) send(out); } pending = pending.slice(keep.length); return; }
        const before = pending.slice(0, i); if (before.trim() || text) { text += before; send(before); }
        pending = pending.slice(i + 7); inThink = true;
      }
    };
    const req = http.request({ host: '127.0.0.1', port, path: '/v1/chat/completions', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
      if (res.statusCode !== 200) { res.resume(); busy = null; return resolve({ ok: false, error: 'Yerel model hata verdi (' + res.statusCode + ')' }); }
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', d => {
        buf += d; let k;
        while ((k = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim(); if (data === '[DONE]') continue;
          try { const j = JSON.parse(data), t = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content; if (t) emit(t); } catch {}
        }
      });
      res.on('end', () => { if (!inThink && pending) { const out = text ? pending : pending.replace(/^\s+/, ''); text += out; if (out) send(out); } busy = null; touch(); resolve({ ok: true, text }); });
    });
    busy = req;
    req.on('error', err => { busy = null; resolve({ ok: false, aborted: err && err.message === 'aborted', error: err && err.message === 'aborted' ? 'Durduruldu.' : 'Yerel modele bağlanılamadı: ' + err.message }); });
    req.end(body);
  });
}

function registerLlm(services) {
  svc = services;
  ipcMain.handle('llm-status', () => {
    const cur = installed() ? current() : null;
    return { installed: !!cur, model: cur, running: !!server, installing, name: cur ? MODELS[cur].name : MODELS.std.name, size: MODELS.std.size + LLAMA.size,
      models: Object.entries(MODELS).map(([key, m]) => ({ key, name: m.name, size: m.size + (exe() ? 0 : LLAMA.size) })), ram: os.totalmem() };
  });
  ipcMain.handle('llm-install', async (e, key) => {
    const send = p => { if (!e.sender.isDestroyed()) e.sender.send('llm-progress', p); };
    try { return await install(send, MODELS[key] ? key : 'std'); } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('llm-remove', () => { stop(); try { fs.rmSync(dir(), { recursive: true, force: true }); } catch (err) { return { ok: false, error: err.message }; } return { ok: true }; });
  ipcMain.handle('llm-chat', (e, payload) => {
    const p = payload || {};
    if (!Array.isArray(p.messages) || !p.messages.length || p.messages.some(m => !m || !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 8000))
      return { ok: false, error: 'Geçersiz mesaj.' };
    if (busy) return { ok: false, error: 'Kizuna AI hâlâ önceki mesaja cevap veriyor.' };
    return chat(e, { messages: p.messages.map(m => ({ role: m.role, content: m.content })), context: p.context, lang: p.lang });
  });
  ipcMain.handle('llm-stop', () => { if (busy) { try { busy.destroy(new Error('aborted')); } catch {} busy = null; } return { ok: true }; });
  app.on('will-quit', stop);
}

module.exports = { registerLlm };

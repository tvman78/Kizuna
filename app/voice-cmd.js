'use strict';
/* Kizuna — voice command understanding | Made by: Tv Man & FKOAC
   Turns what the speech recognizer heard into one action. It is forgiving on purpose:
   - every command has many natural ways to say it (Turkish and English),
   - misheard words are snapped to the closest known word (edit distance),
   - number words become digits ("tekken üç" → "tekken 3") and game titles are matched loosely,
   - the phrase list is also handed to Vosk as a grammar, so a second recognizer only "hears" Kizuna commands.
   parse(text) → { act, arg, score } or null. Uses fold, THEMES, GAMES, S from app.js / data.js at call time. */
const VoiceCmd = (() => {
  const INTENTS = [
    ['go:library', ['kütüphane', 'kütüphaneyi aç', 'kütüphaneye git', 'kütüphaneye dön', 'oyunlarım', 'benim oyunlarım', 'library', 'open library', 'my games']],
    ['go:catalog', ['oyunlar', 'oyunları aç', 'oyun kataloğu', 'katalog', 'mağaza', 'oyun listesi', 'games', 'catalog', 'store', 'game list']],
    ['go:ai', ['yapay zeka', 'yapay zekayı aç', 'asistan', 'asistanı aç', 'kizuna ai', 'assistant', 'artificial intelligence']],
    ['go:music', ['müzik sayfası', 'müzikler', 'müzik bölümü', 'music page', 'music section']],
    ['go:saved', ['kaydedilenler', 'kaydedilen oyunlar', 'kayıtlı oyunlar', 'saved', 'saved games']],
    ['go:history', ['geçmiş', 'oyun geçmişi', 'son oynananlar', 'history', 'recently played']],
    ['go:settings', ['ayarlar', 'ayarları aç', 'ayarlara git', 'seçenekler', 'settings', 'open settings', 'options']],
    ['go:help', ['yardım', 'yardım et', 'yardım sayfası', 'help', 'open help']],
    ['go:profile', ['profil', 'profilim', 'profili aç', 'profile', 'my profile']],
    ['go:pad', ['kontrolcü', 'kontrolcü testi', 'kol testi', 'kolu test et', 'gamepad', 'controller', 'controller test']],
    ['music:play', ['müziği çal', 'müzik çal', 'müziği aç', 'müzik aç', 'müziği başlat', 'şarkı çal', 'bir şarkı çal', 'play music', 'music on', 'start music']],
    ['music:stop', ['müziği durdur', 'müziği kapat', 'müzik kapat', 'müziği sustur', 'sessiz', 'sus', 'stop music', 'music off', 'mute']],
    ['music:next', ['sonraki şarkı', 'sıradaki şarkı', 'şarkıyı değiştir', 'sonraki parça', 'next song', 'next track', 'skip']],
    ['music:prev', ['önceki şarkı', 'önceki parça', 'previous song', 'previous track']],
    ['music:drama', ['dram müziği', 'keman müziği', 'keman', 'drama music', 'violin']],
    ['music:rock', ['rock müzik', 'rock çal', 'aksiyon müziği', 'rock music', 'action music']],
    ['music:relax', ['rahatlatıcı müzik', 'sakin müzik', 'relaxing music', 'calm music']],
    ['vol:up', ['sesi aç', 'sesi artır', 'sesi yükselt', 'daha yüksek', 'volume up', 'louder']],
    ['vol:down', ['sesi kıs', 'sesi azalt', 'sesi düşür', 'daha kısık', 'volume down', 'quieter']],
    ['fullscreen', ['tam ekran', 'tam ekran yap', 'full screen', 'fullscreen']],
    ['news', ['yenilikler', 'güncellemeler', 'neler yeni', 'what is new', 'news', 'updates']],
    ['tour', ['tur', 'rehber', 'tanıtım turu', 'turu başlat', 'tour', 'guide']],
    ['back', ['geri', 'geri dön', 'geri git', 'kapat', 'go back', 'back', 'close']],
    ['scroll:down', ['aşağı', 'aşağı in', 'aşağı kaydır', 'scroll down', 'down']],
    ['scroll:up', ['yukarı', 'yukarı çık', 'yukarı kaydır', 'scroll up', 'up']]
  ];
  const THEME_WORDS = {
    kizuna: ['kizuna', 'yeşil', 'fıstık yeşili', 'green'], hawaii: ['hawaii', 'vice', 'pembe', 'pink'],
    crimson: ['kızıl', 'kızıl ronin', 'kırmızı', 'ronin', 'red'], ocean: ['okyanus', 'derin okyanus', 'mavi', 'blue', 'ocean'],
    violet: ['mor', 'mor şimşek', 'purple', 'violet'], gold: ['altın', 'altın şampiyon', 'sarı', 'gold'],
    snow: ['kar', 'kar beyazı', 'beyaz', 'açık', 'white', 'light', 'snow'], noir: ['kara yağmur', 'yağmur', 'noir', 'siyah', 'rain', 'dark'],
    wild: ['vahşi', 'vahşi saldırı', 'turuncu', 'wild', 'orange'], japan: ['sakura', 'sakura vadisi', 'japon', 'japonya', 'japan']
  };
  const NUM = { sifir: 0, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10,
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, zero: 0 };
  const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
  const PLAY = /\b(oyna|oynat|baslat|calistir|ac|play|start|launch|run|open)\b/;
  const SEARCH = /^(?:(?:ara|bul|arat|search|find)\s+(.+)|(.+?)\s+(?:ara|bul|arat)(?:\s+bakalim)?)$/;
  const THEME_KEY = /\b(tema|temasi|temayi|theme)\b/;

  const clean = s => fold(s).replace(/['’`".,!?;:()\-]/g, ' ').replace(/\s+/g, ' ').trim();
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  const tolerance = w => w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0;
  /* Turkish suffixes the recognizer often adds or drops: "kütüphaneyi", "ayarlara", "hawaiiye" … */
  const stem = w => w.length > 5 ? w.replace(/(yi|yu|yı|ya|ye|ni|nu|na|ne|i|u|a|e|ı|ü|da|de|ta|te|dan|den|tan|ten|lar|ler|leri|lari)$/, '') : w;

  let cache = null;
  function build() {
    const games = [];
    const lib = (typeof S !== 'undefined' && S.library) || [];
    const seen = new Set();
    for (const g of lib) { const k = clean(g.title); if (k && !seen.has(k)) { seen.add(k); games.push({ lib: g, cat: g.catalogId || null, name: g.title, toks: titleToks(g.title) }); } }
    for (const g of (typeof GAMES !== 'undefined' ? GAMES : [])) { const k = clean(g.t); if (seen.has(k)) continue; seen.add(k); games.push({ lib: null, cat: g.id, name: g.t, toks: titleToks(g.t) }); }
    const vocab = new Set(Object.keys(NUM));
    const add = s => clean(s).split(' ').forEach(w => w && vocab.add(w));
    INTENTS.forEach(([, ps]) => ps.forEach(add));
    Object.values(THEME_WORDS).forEach(ps => ps.forEach(add));
    ['tema', 'teması', 'temayı', 'theme', 'ara', 'bul', 'search', 'oyna', 'başlat', 'aç', 'play', 'start', 'yıl', 'year'].forEach(add);
    for (const g of games) g.toks.forEach(w => w.length > 2 && !/^\d+$/.test(w) && vocab.add(w));
    cache = { games, vocab: [...vocab], key: lib.length + ':' + (typeof GAMES !== 'undefined' ? GAMES.length : 0) };
    return cache;
  }
  const data = () => { const k = ((typeof S !== 'undefined' && S.library) || []).length + ':' + (typeof GAMES !== 'undefined' ? GAMES.length : 0); return cache && cache.key === k ? cache : build(); };
  function titleToks(t) { return clean(t).split(' ').filter(Boolean).map(w => ROMAN[w] !== undefined && w !== 'v' && w !== 'x' ? String(ROMAN[w]) : w); }

  /* Snap each unknown word to the nearest known one and turn number words into digits */
  function normalize(text) {
    const { vocab } = data();
    const set = new Set(vocab);
    return clean(text).split(' ').filter(Boolean).map(w => {
      if (NUM[w] !== undefined) return String(NUM[w]);
      if (set.has(w) || /^\d+$/.test(w)) return w;
      const tol = tolerance(w); if (!tol) return w;
      let best = w, bd = tol + 1;
      for (const v of vocab) { if (v[0] !== w[0] && tol < 2) continue; const d = lev(w, v, tol); if (d < bd) { bd = d; best = v; if (d === 1) break; } }
      if (bd > tol) { const s = stem(w); if (s !== w && set.has(s)) return s; }
      return bd <= tol ? best : w;
    }).join(' ');
  }
  const same = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (lev(a, b, tolerance(b)) <= tolerance(b) || stem(a) === stem(b)));
  /* How well the spoken words cover a phrase (1 = every word of the phrase was heard) */
  function cover(words, phrase) {
    const ps = clean(phrase).split(' ');
    let hit = 0, exact = 0;
    for (const p of ps) { if (words.includes(p)) { hit++; exact++; } else if (words.some(w => same(w, p))) hit++; }
    // longer full matches win ties, and a word heard exactly beats a close one ("oyunlar" vs "oyunlarım")
    return hit / ps.length + (hit === ps.length ? ps.length * 0.01 + exact * 0.004 : 0);
  }
  function bestGame(words) {
    const { games } = data();
    const sig = words.filter(w => !PLAY.test(w) && !/^(oyunu|oyununu|game|the|bana|lutfen|please|ac|oyna)$/.test(w));
    if (!sig.length) return null;
    let best = null, bs = 0;
    for (const g of games) {
      const tk = g.toks.filter(w => !/^(the|of|and|a)$/.test(w)); if (!tk.length) continue;
      let hit = 0; for (const t of tk) if (sig.some(w => same(w, t))) hit++;
      const extra = sig.filter(w => !tk.some(t => same(w, t))).length;
      const sc = hit / tk.length - extra * 0.08 + (g.lib ? 0.05 : 0);
      if (hit && sc > bs) { bs = sc; best = g; }
    }
    return best && bs >= 0.6 ? { g: best, score: bs } : null;
  }
  function yearOf(t) {
    const m = t.match(/\b(1[89]\d\d|2\d\d\d|3000)\b/); if (m) return +m[1];
    return typeof wordsToYear === 'function' ? wordsToYear(fold(t)) : null;
  }

  const FILLER = /^(lutfen|hadi|haydi|simdi|bana|bi|bir|biraz|kizuna|sunu|su|please|now|the|a|to|my|me|can|you|could|kanka|abi)$/;
  function parse(raw) {
    const orig = clean(raw); if (!orig) return null;
    const t = normalize(raw), words = t.split(' ');
    // 1) search: "ara tekken", "tekken ara"
    const sm = orig.match(SEARCH); if (sm) return { act: 'search', arg: (sm[1] || sm[2]).trim(), score: 1 };
    // 2) year: "yıl 1985", "1985 yap", "iki bin yetmiş yedi"
    const y = yearOf(orig); if (y && y >= 1900 && y <= 3000 && (/\b(yil|year|yap|arayuz|donem|era)\b/.test(t) || /^\d{4}$/.test(orig) || words.length <= 5)) return { act: 'year', arg: y, score: 1 };
    // 3) theme: "tema hawaii", "sakura teması", or just a theme name
    let th = null, ts = 0;
    for (const [id, ws] of Object.entries(THEME_WORDS)) for (const p of ws) { const c = cover(words, p); if (c >= 1 && c > ts) { ts = c; th = id; } }
    const themeAsked = THEME_KEY.test(t);
    let best = null, bs = 0;
    // words the phrase does not explain lower the score: "sence god of war nasıl bir oyun" is a question, not "open games"
    const extra = p => { const ps = clean(p).split(' '); return words.filter(w => !FILLER.test(w) && !ps.some(x => x === w || same(w, x))).length; };
    for (const [id, ps] of INTENTS) for (const p of ps) { const c = cover(words, p) - extra(p) * 0.12; if (c > bs) { bs = c; best = id; } }
    // a full command match ("kizuna ai") beats a bare theme word ("kizuna") unless "tema" was said
    if (th && (themeAsked || (words.length <= 2 && bs < ts))) return { act: 'theme', arg: th, score: ts };
    if (themeAsked) return { act: 'go:settings', sub: 'theme', score: 0.6 };
    // 4) play / open a game: "tekken 3 oyna", "gran turismo'yu başlat"
    if (PLAY.test(t)) { const g = bestGame(words); if (g && g.score >= 0.66 && !(bs >= 1 && g.score < 1)) return { act: g.g.lib && /\b(oyna|oynat|baslat|calistir|play|start|launch|run)\b/.test(t) ? 'play' : 'game', arg: g.g, score: g.score }; }
    // 5) fixed commands
    const need = words.length <= 2 ? 0.99 : 0.66;
    if (best && bs >= need) return { act: best, score: bs };
    // 6) only a game name was said
    const g = bestGame(words); if (g && g.score >= 0.75) return { act: g.g.lib ? 'game-lib' : 'game', arg: g.g, score: g.score };
    if (best && bs >= 0.5 && words.length <= 4) return { act: best, score: bs }; // a weak guess only for short commands
    return null;
  }

  /* Phrases for the grammar recognizer (Vosk drops the words its model does not know) */
  function grammar() {
    const out = new Set();
    INTENTS.forEach(([, ps]) => ps.forEach(p => out.add(p)));
    for (const ws of Object.values(THEME_WORDS)) for (const w of ws) { out.add(w); out.add('tema ' + w); out.add(w + ' teması'); out.add(w + ' temasını aç'); out.add('theme ' + w); }
    for (const g of data().games.slice(0, 400)) {
      const n = g.name.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim(); if (!n) continue;
      out.add(n); out.add(n + ' oyna'); out.add('play ' + n);
    }
    return [...out, '[unk]'];
  }
  return { parse, normalize, grammar, _lev: lev };
})();

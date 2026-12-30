/* 首頁用的共用工具：緩動、WebGL、進場、導覽列的深淺。翻頁、播放、控制列和亮框在 02-pages.js；每個場景各一個檔案。 */
const Tides = (() => {
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
  const ramp = (p, a, b) => { const t = clamp((p - a) / (b - a)); return t * t * (3 - 2 * t) };      /* p 從 a 走到 b 時，平滑地由 0 變 1 */
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  /* ---------- WebGL：一張畫布、一段片段著色器 ---------- */
  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
vec3 film(vec3 c,vec2 px){c=1.-exp(-c);return pow(c,vec3(.4545))+(hash(px)-.5)/160.;}`;
  /* 直接從電腦打開檔案（file://）時，瀏覽器不讓 WebGL 讀圖片，就用沒有 WebGL 的定格畫面 */
  const sealed = location.protocol === 'file:' || self.origin === 'null';
  function gl(canvas, frag, o = {}) {
    const g = !sealed && canvas.getContext('webgl', { alpha: !!o.alpha, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!g) return null;
    let U = {}, dead = false, scale = 1, slow = 0, seen = 0; const tex = {}, held = {};
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw Error(g.getShaderInfoLog(x)); return x };
    function boot() {
      const P = g.createProgram(); g.attachShader(P, sh(g.VERTEX_SHADER, VERT)); g.attachShader(P, sh(g.FRAGMENT_SHADER, 'precision highp float;uniform vec2 R;uniform float T;' + NOISE + frag)); g.linkProgram(P); g.useProgram(P);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(P, 0, 'a'); const at = g.getAttribLocation(P, 'a'); g.enableVertexAttribArray(at); g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
      U = {}; const n = g.getProgramParameter(P, g.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = g.getActiveUniform(P, i), k = a.name.replace('[0]', ''); U[k] = { at: g.getUniformLocation(P, a.name), type: a.type, size: a.size } }
      Object.entries(held).forEach(([k, v]) => put(k, v)); Object.entries(tex).forEach(([k, v]) => v.img && load(k, v));
    }
    function put(k, v) { held[k] = v; const u = U[k]; if (!u) return; const a = Array.isArray(v) ? v : [v]; if (u.size > 1) { const w = a.length / u.size; g[`uniform${w}fv`](u.at, a) } else g[`uniform${a.length}f`](u.at, ...a) }
    function load(k, v) {
      const i = v.unit ??= Object.values(tex).filter(x => x !== v && x.unit !== undefined).length; g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, v.t = g.createTexture()); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, v.img);
      const w = v.img.naturalWidth || v.img.width, h = v.img.naturalHeight || v.img.height, two = x => (x & (x - 1)) === 0, mip = v.mip && two(w) && two(h);
      if (mip) g.generateMipmap(g.TEXTURE_2D); const s = (p, x) => g.texParameteri(g.TEXTURE_2D, p, x); s(g.TEXTURE_MIN_FILTER, mip ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR); s(g.TEXTURE_MAG_FILTER, g.LINEAR); s(g.TEXTURE_WRAP_S, v.wrap && two(w) ? g.REPEAT : g.CLAMP_TO_EDGE); s(g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      const u = U[k]; if (u) g.uniform1i(u.at, i);
    }
    const api = {
      set(o) { for (const k in o) put(k, o[k]); return api },
      /* 圖片網址、<img> 或 <canvas> 都可以；o：{mip, wrap} */
      texture(k, src, opt = {}) { const v = tex[k] ??= {}; Object.assign(v, opt); const go = img => { v.img = img; if (!dead) load(k, v); api.onload?.() }; if (typeof src !== 'string') { go(src); return Promise.resolve() } return new Promise(ok => { const i = new Image(); i.decoding = 'async'; i.onload = () => { go(i); ok() }; i.onerror = () => ok(); i.src = src }) },
      fit() {
        const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return false; let k = Math.min(devicePixelRatio || 1, 2) * scale; const max = (o.pixels || 1.1e6) * scale; if (w * h * k * k > max) k = Math.sqrt(max / (w * h));
        const W = Math.round(w * k), H = Math.round(h * k); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; g.viewport(0, 0, W, H) } api.w = w; api.h = h; return true
      },
      draw(t, dt) { if (dead || !api.fit()) return; if (dt && dt < .05) { slow = slow * .95 + dt * .05; if (++seen > 45 && slow > .026 && scale > .5) { scale *= .82; seen = 0; slow = .016 } } put('R', [canvas.width, canvas.height]); put('T', t % 4000); g.drawArrays(g.TRIANGLES, 0, 3) }
    };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true }); canvas.addEventListener('webglcontextrestored', () => { dead = false; boot(); api.onload?.() });
    try { boot() } catch (e) { console.warn(e); return null }
    return api;
  }
  /* 沒有 WebGL：留著 <img class="still"> 的定格畫面 */
  const stage = (el, frag, o) => { const c = el.querySelector('canvas'), x = c && gl(c, frag, o); el.classList.toggle('no-gl', !x); return x };

  /* ---------- 進場：.rise 捲進畫面時浮上來，只做一次 ---------- */
  function reveal(root = document) { const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { rootMargin: '0px 0px -8% 0px', threshold: .12 }); root.querySelectorAll('.rise:not(.in)').forEach(e => io.observe(e)) }
  /* 導覽列的深淺：看畫面最上面那條線落在哪一段。.dark 的段落永遠是深色，其餘跟著日間／夜間 */
  function bar(tone) { if (document.body.dataset.bar === tone) return; document.body.dataset.bar = tone; dispatchEvent(new Event('bartone')) }      /* 手機狀態列的顏色由 app.js 跟著改 */
  function barTone() { const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) bar(getComputedStyle(e.target).colorScheme.includes('dark') ? 'dark' : 'light') }), { rootMargin: '-24px 0px -96% 0px' }), all = document.querySelectorAll('.home>.scene,.home>.band'); all.forEach(e => io.observe(e)); new MutationObserver(() => all.forEach(e => { io.unobserve(e); io.observe(e) })).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }) }
  const asset = n => 'assets/' + n;
  /* 日間／夜間切換時要重畫的東西：theme(f)，f 會在換配色之後執行 */
  const theme = f => { new MutationObserver(f).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', f) };

  const starts = []; let begun = false;
  return { clamp, mix, ramp, css, still, bar, gl, stage, reveal, asset, theme, add: f => starts.push(f), begin() { if (begun) return; begun = true; starts.forEach(f => { try { f() } catch (e) { console.error(e) } }); reveal(); barTone() } };
})();
/* 一頁一頁：滑一下只到下一頁；到了那一頁，動畫照自己的速度播完；播完控制列會亮，換你動手。
   手指碰著的時候由瀏覽器捲，放手以後、還有滾輪和鍵盤，由這裡一次翻一頁（下面「翻頁」那一段）。沒有 JavaScript 時是普通的長頁面。

   .scene 裡的每一個 .beat 是一頁。畫面的樣子全部由進度 p 決定，p 由時間推著走，不跟手指：
     data-at="起 迄"   這一頁的動畫從哪裡播到哪裡。上一頁的迄到這一頁的起，是鏡頭飛過來的路。
                       後面可以再寫一個數字：中間有一段畫面不動時，直接從那裡開始飛，才不會滑了卻沒有反應
     data-s="飛 播"    飛過來幾秒、播幾秒
     data-ask="…"      播完以後控制列上的字，例如「左右拖，改變緯度」。沒寫的那一頁就不能拖。寫成「早上｜傍晚」會分在把手的兩邊
     data-late=".4"    鏡頭飛了四成，字幕才出現（舊的標籤要先退場）。不寫數字就是飛到了才出現
     data-rest="p"     播完再慢慢走回 p 停著。最後一格不是最好看的那一格時用，例如太陽下山了要回到正午
     data-flip         畫面是往左走的：手指往左拖才是往前。沒寫就是往右拖往前
     data-quiet        控制列縮成右下角的一顆圓鈕
   還沒播完就滑走、往回滑、一次跳好幾頁：都不快轉，畫面暗一下，直接換過去。 */
(() => {
  const { clamp, mix, ramp, still } = Tides, root = document.documentElement, nums = s => (s || '').split(' ').filter(Boolean).map(Number);
  const list = [], acts = new Set(), reels = [], query = new URLSearchParams(location.search), only = query.get('only'), fix = only && query.has('at') ? +query.get('at') : null;      /* 開發用：網址加 ?only=tide，只跑 .tide 那一個場景；再加 &at=.25，畫面就停在進度 .25 */
  let raf = 0, last = 0;

  /* 播放、暫停、重播是同一顆鈕。外層的 data-play 是 play（正在播）、stop（停著）、drag（正在拖）、done（播完），決定露出哪一個圖案 */
  const GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="go-1" d="M8.6 5.4v13.2L19 12z"/><path class="go-2" d="M7.4 5.6h3.3v12.8H7.4zM13.3 5.6h3.3v12.8h-3.3z"/><path class="go-3" d="M18.4 8.2A7.4 7.4 0 1 0 19.4 12M18.9 4.2v4.4h-4.4"/></svg>', SAY = { play: '暫停動畫', stop: '繼續播放', drag: '繼續播放', done: '重播動畫' };

  /* ---------- 時間 ---------- */
  /* 前 a 秒慢慢加速、中間等速、最後 b 秒慢慢停。t 從 0 走到 T，傳回 0 到 1 */
  function glide(t, T, a, b) {
    if (t >= T) return 1; const k = Math.min(1, T / (a + b)), f = u => u * u * u * (1 - u / 2); a *= k; b *= k;
    const v = 1 / (T - (a + b) / 2); return t <= 0 ? 0 : t < a ? v * a * f(t / a) : t > T - b ? 1 - v * b * f((T - t) / b) : v * (t - a / 2);
  }
  /* 接下來要走的路，一段一段。to 走到哪、T 幾秒 */
  const start = (s, ...todo) => { s.todo = todo; s.at = 0; s.from = s.p; s.goal = null; wake() };
  const film = q => ({ to: q.z, T: q.run, a: Math.min(.9, q.run * .3), b: Math.min(1.4, q.run * .4) }), part = s => { const q = s.pages[s.i]; return q && q.z > q.a ? clamp((s.p - q.a) / (q.z - q.a)) : 1 };

  function advance(s, dt) {
    if (s.cut) {      /* 暗一下，換過去 */
      const c = s.cut; c.t += dt; if (c.t >= .17 && !c.done) { c.done = true; s.p = c.to } s.veil.style.opacity = clamp(c.t < .2 ? c.t / .17 : 1 - (c.t - .2) / .34).toFixed(3);
      if (c.t > .54) { s.cut = null; start(s, ...c.todo) } return;
    }
    /* 用手拖：畫面追著手指走，但是再快也只到平常的四倍半，不會一下衝過去 */
    if (s.goal !== null) { const q = s.pages[s.i], d = s.goal - s.p, v = (q.z - q.a) / Math.max(.8, q.run * .22) * dt; s.p = Math.abs(d) < 2e-4 ? s.goal : s.p + clamp(d * (1 - Math.exp(-dt * 16)), -v, v); if (s.p === s.goal && s.mode !== 'drag') s.goal = null; return }
    const g = s.todo[0]; if (!g || s.mode === 'stop') return;
    s.at += dt; s.p = mix(s.from, g.to, glide(s.at, g.T, g.a ?? g.T * .45, g.b ?? g.T * .55));
    if (s.at >= g.T) { s.todo.shift(); s.at = 0; s.from = s.p = g.to; if (!s.todo.length && s.mode === 'play') finish(s); if (!s.todo.length) ahead(s) }
  }
  /* 播完了。第一次播完時自己往回動一下再回來，讓人看到畫面跟著控制列走 */
  function finish(s) { s.mode = 'done'; const q = s.pages[s.i]; if (still.matches) return; if (q.rest !== q.z) return start(s, { to: s.p, T: .8 }, { to: q.rest, T: 2.6 }); if (!q.ask || s.taught) return; s.taught = true; start(s, { to: s.p, T: .9 }, { to: mix(q.z, q.a, .2), T: 1.1 }, { to: q.z, T: 1.1 }) }
  function dip(s, to, ...todo) { s.cut = { t: 0, to, todo, done: false }; s.todo = []; s.goal = null; wake() }

  function turn(s, i) {
    const old = s.i, q = s.pages[i], b = s.pages[old], end = s.pages[s.n].z; s.i = i; s.mode = 'play'; s.frozen = false; s.off = s.p;
    if (still.matches) { s.p = q.rest; s.todo = []; s.goal = null; s.mode = 'done' }
    else if (old < 0) { if (i === s.n && s.p >= end) { s.todo = []; s.mode = 'done' } else { s.p = q.a; start(s, { to: q.a, T: .55 }, film(q)) } }
    else if (i === old + 1 && s.p > mix(b.a, b.z, .94)) { if (s.p < q.off) s.p = q.off; s.off = s.p; start(s, { to: q.a, T: q.fly }, film(q)) }
    else if (i > old) dip(s, q.a, film(q)); else { dip(s, q.rest); s.mode = 'done' }
    s.dots.forEach((e, k) => e.classList.toggle('on', k === i));
  }

  /* ---------- 場景 ---------- */
  /* 準備 3D 的程式和圖片要零點幾秒，這段時間整頁會卡住。所以前一個場景播完、停著看的時候，就先準備下一個，滑過去才會順。滑得比這還快的，快看到時再準備 */
  const prepare = s => { if (!s || s.ready) return; s.ready = true; if (s.o.start?.() === false) s.pages.forEach(q => q.ask = '') }, idle = window.requestIdleCallback || (f => setTimeout(f, 300)), ahead = s => idle(() => prepare(list[list.indexOf(s) + 1]));
  const watch = new IntersectionObserver(es => { es.forEach(e => { const s = list.find(x => x.el === e.target); s.near = e.isIntersecting; if (s.near) prepare(s); else s.o.rest?.() }); wake() }, { rootMargin: '60% 0px' });
  /* o：start 第一次快看到時叫一次（傳回 false 表示沒有會動的畫面，控制列就不叫人拖）、frame(p, t, dt) 畫一格、live 不播的時候也要一直畫、rest 離開畫面時 */
  function scene(el, o) {
    if (!el || (only && !el.matches('.' + only))) return;
    const pages = [...el.querySelectorAll('.beat')].map(e => { const [a, z, off = 0] = nums(e.dataset.at), [fly = 1.2, run = 4] = nums(e.dataset.s); return { e, a, z, off, fly, run, rest: +(e.dataset.rest || z), way: 'flip' in e.dataset ? -1 : 1, ask: e.dataset.ask || '', late: 'late' in e.dataset ? +e.dataset.late || 1 : 0, quiet: 'quiet' in e.dataset } });
    const s = { el, o, pages, n: pages.length - 1, pin: el.querySelector('.pin'), i: -1, p: pages[0].a, off: 0, t: 8, todo: [], at: 0, from: 0, goal: null, cut: null, mode: '', near: false, ready: false, dirty: true, taught: false, frozen: false, calm: 0 };
    pages.forEach((q, j) => q.e.addEventListener('focusin', () => { if (j !== s.i) me.page(j) }));      /* 用 Tab 走到別頁的連結：翻過去 */
    control(s); list.push(s); watch.observe(el);
    /* 場景裡自己的按鈕用。to：停下自動播放，走到這一頁的進度 p（now：直接換過去，不走）。page：換到第 i 頁 */
    const me = {
      redraw() { s.dirty = true; wake() }, get p() { return s.p },
      to(p, now) { Object.assign(s, { mode: 'stop', frozen: false, taught: true, todo: [], cut: null, goal: p }); if (now) s.p = p; s.veil.style.opacity = 0; wake() },
      page(i) { scrollTo({ top: scrollY + el.getBoundingClientRect().top + i * s.pin.offsetHeight, behavior: Math.abs(i - s.i) === 1 && !still.matches ? 'smooth' : 'instant' }) }
    }; return me;
  }
  /* 一格。傳回 true：還在動，要再畫下一格 */
  function show(s, dt) {
    const H = innerHeight, r = s.el.getBoundingClientRect(), h = s.pin.offsetHeight;
    if (r.bottom <= 0 || r.top >= H) { if (s.i >= 0) Object.assign(s, { i: -1, todo: [], goal: null, cut: null, mode: '', dirty: true }); s.p = r.top >= H ? s.pages[0].a : s.pages[s.n].z; s.veil.style.opacity = 0; return false }
    const pos = clamp(-r.top / h, 0, s.n); if (r.top < H * .45 && r.bottom > H * .55) { const i = s.i < 0 || Math.abs(pos - s.i) > .55 ? Math.round(pos) : s.i; if (i !== s.i) turn(s, i) }
    words(s, pos, h); if (s.i >= 0) advance(s, dt); if (fix !== null) s.p = fix;
    /* 海浪、日冕這種一直會動的：播完、停下來以後兩秒開始慢下來，五秒就靜止。不搶注意力，也不耗電；再動手或翻頁就又活過來 */
    s.calm = s.mode === 'play' || s.mode === 'drag' || s.cut || s.goal !== null || s.todo.length ? 0 : s.calm + dt; const pace = 1 - ramp(s.calm, 2, 5), live = s.o.live && !still.matches && !s.frozen && pace > 0; if (live) s.t += dt * pace;
    if (s.p !== s.was || live || s.dirty) { s.was = s.p; s.dirty = false; s.o.frame(s.p, s.t, live ? dt * pace : dt) } panel(s);
    return live || !!s.cut || s.goal !== null && s.goal !== s.p || s.todo.length > 0 && s.mode !== 'stop';
  }
  /* 字幕跟著手指走一小段，畫面本身不動：手指一碰就有反應，才知道正在翻頁 */
  function words(s, pos, h) {
    s.pages.forEach((q, j) => {
      const d = pos - j, k = clamp((Math.abs(d) - .06) / .34), v = +((1 - k * k * (3 - 2 * k)) * (q.late && j === s.i && s.p < q.a ? clamp(((s.p - s.off) / (q.a - s.off) - q.late) / .15 + 1) : 1)).toFixed(3), y = still.matches || !v ? 0 : +(-d * h * .42).toFixed(1); if (v === q.v && y === q.y) return; q.v = v; q.y = y;
      q.e.style.opacity = v; q.e.style.transform = y ? `translate3d(0,${y}px,0)` : 'none'; q.e.classList.toggle('away', v < .01);      /* 看不到的只是變透明，螢幕閱讀器還是可以一路唸下去 */
    });
  }

  /* ---------- 控制列：播放中是一顆小膠囊；播完展開、發亮，換你拖。右邊的箭頭是下一頁 ---------- */
  function control(s) {
    const safe = s.pin.querySelector('.safe');
    safe.insertAdjacentHTML('beforeend', `<i class="veil" aria-hidden="true"></i><p class="leaves" aria-hidden="true">${'<i></i>'.repeat(s.n + 1)}</p><div class="remote" role="group" aria-label="這一頁的動畫"><button type="button" class="remote-go">${GO}</button><label class="remote-bar"><span class="remote-ask" aria-hidden="true"></span><i class="remote-knob" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/></svg></i><input type="range" min="0" max="1" step=".001" value="0" aria-label="拖曳來控制這一頁的動畫"></label><button type="button" class="remote-next" aria-label="下一頁"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.4l6 6 6-6"/></svg></button><i class="ring" aria-hidden="true"></i></div>`);
    s.veil = safe.querySelector('.veil'); s.dots = [...safe.querySelectorAll('.leaves i')]; s.box = safe.querySelector('.remote'); s.go = s.box.querySelector('.remote-go'); s.ask = s.box.querySelector('.remote-ask'); s.bar = s.box.querySelector('input');
    s.go.addEventListener('click', () => {
      const q = s.pages[s.i]; if (!q || s.cut) return; s.frozen = s.mode === 'play'; if (s.frozen) s.mode = 'stop'; else if (s.mode === 'stop') { s.mode = 'play'; if (!s.todo.length) start(s, { ...film(q), T: Math.max(.8, q.run * (1 - part(s))) }) } else { s.mode = 'play'; dip(s, q.a, film(q)) } wake();
    });
    s.box.querySelector('.remote-next').addEventListener('click', onward);
    const seek = k => { const q = s.pages[s.i]; s.goal = mix(q.a, q.z, clamp(k)); wake() }, hold = () => { if (s.mode !== 'drag') s.after = s.mode === 'play' && part(s) < 1 ? 'play' : ''; s.mode = 'drag'; s.frozen = false; s.todo = []; s.cut = null; s.veil.style.opacity = 0; s.taught = true };
    /* 放手：剛才還在播的就接著播，不然停在放手的地方 */
    const drop = () => { if (s.mode !== 'drag') return; const q = s.pages[s.i], k = (s.goal - q.a) / (q.z - q.a); s.mode = k > .995 ? 'done' : 'stop'; if (s.after && k <= .995) { s.mode = 'play'; start(s, { ...film(q), T: Math.max(.8, q.run * (1 - part(s))) }) } wake() };
    s.bar.addEventListener('input', () => { hold(); seek(+s.bar.value) }); s.bar.addEventListener('change', drop);
    s.bar.addEventListener('keydown', e => { if (s.mode === 'play' && /^(Arrow|Page|Home|End)/.test(e.key)) s.mode = 'stop'; const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); const k = clamp(+s.bar.value + d * .05); hold(); s.bar.value = k; seek(k); drop() });      /* 鍵盤一次走百分之五；正在播的話先停下來，不然馬上又往前播，看不出按了 */
    /* 直接在畫面上左右拖也可以。上下滑還是翻頁：樣式裡寫了 touch-action:pan-y。已經播到底又往前拖：暗一下，從頭跟著手指再走一次 */
    let id = null, on = false, x0 = 0, y0 = 0, k0 = 0, way = 1, slid = 0;
    s.pin.addEventListener('pointerdown', e => { const q = s.pages[s.i]; if (!e.isPrimary || e.button || !q?.ask || s.cut || s.p < q.a - 1e-6 || e.target.closest('a,button,label')) return; id = e.pointerId; on = false; x0 = e.clientX; y0 = e.clientY });
    s.pin.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return; const dx = e.clientX - x0;
      if (!on) { if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(e.clientY - y0)) return; on = true; x0 += Math.sign(dx) * 7; way = s.pages[s.i].way; k0 = part(s); try { s.pin.setPointerCapture(id) } catch (x) { } hold(); s.el.classList.add('held'); if (k0 > .97 && dx * way > 0) { k0 = 0; s.p = s.pages[s.i].a; s.veil.animate({ opacity: [.9, 0] }, { duration: 420, easing: 'ease-out' }) } }
      const k = clamp(k0 + way * (e.clientX - x0) / (s.pin.clientWidth * .8)); s.bar.value = k; seek(k);
    });
    for (const t of ['pointerup', 'pointercancel']) s.pin.addEventListener(t, e => { if (e.pointerId !== id) return; id = null; if (on) { slid = e.timeStamp; s.el.classList.remove('held'); drop() } });
    /* 點一下畫面：播放中就停、停著就接著播；播完了就讓控制列再亮一次，告訴人手要放在哪裡 */
    s.pin.addEventListener('click', e => { if (e.timeStamp - slid < 60 || e.target.closest('a,button,label') || getSelection()?.toString()) return; if (s.mode === 'done') s.box.lastElementChild.getAnimations().forEach(a => { a.cancel(); a.play() }); else s.go.click() });
  }
  function panel(s) {
    const q = s.pages[s.i], m = q ? s.mode : 'play', k = !q ? 0 : +(s.goal === null ? part(s) : (s.goal - q.a) / (q.z - q.a)).toFixed(4), id = m + (q ? s.i : '');
    if (id !== s.shown) { s.shown = id; s.box.dataset.play = m; s.el.dataset.page = q ? s.i : ''; s.el.dataset.done = m === 'done' ? s.i : ''; s.box.classList.toggle('free', !!q?.ask); s.box.classList.toggle('mini', !!q?.quiet); s.box.classList.toggle('off', !q); const [w, x] = (q?.ask || '').split('｜'); s.ask.textContent = w; if (x) s.ask.innerHTML = `<b>${w}</b><b>${x}</b>`; s.box.classList.toggle('two', !!x); s.go.setAttribute('aria-label', SAY[m] || SAY.play); s.bar.disabled = !q?.ask }
    if (k !== s.k) { s.k = k; s.pin.style.setProperty('--k', k); if (m !== 'drag') s.bar.value = k; const n = Math.round(k * 20) * 5; if (n !== s.said && m !== 'play') s.bar.setAttribute('aria-valuetext', (s.said = n) + '%') }
  }

  /* ---------- 沒有黏住的段落：el 露出 at 這麼多時，花 T 秒把 f 從 0 播到 1，只播一次。減少動態時直接給 1 ---------- */
  function play(el, T, f, at = .5) {
    if (!el) return; if (still.matches) return f(1); f(0); const a = { T, f, t: 0 }, io = new IntersectionObserver(es => { if (!es.some(e => e.isIntersecting)) return; io.disconnect(); acts.add(a); wake() }, { threshold: at }); io.observe(el);
  }

  /* 一張一張、一天一天往下播：el 露出 at 這麼多時才計時，每 T 秒叫一次 next()，next 傳回 false 就是播到底了。
     box 是放播放鈕的那一塊，按鈕由這裡加進去；tick(k) 拿到這一格播了幾成；again() 是重播之前要做的事。使用者自己動手時叫 stop() */
  function reel(el, box, T, { next, tick, again, at = .6, where = 'afterbegin', name = '自動播放' }) {
    const a = { T, t: 0, see: false, m: '', tick, next }, b = document.createElement('button'); b.type = 'button'; b.className = 'go'; b.innerHTML = GO; box.insertAdjacentElement(where, b);
    const set = m => { if (m === a.m) return; a.m = box.dataset.play = m; b.setAttribute('aria-label', { play: '暫停', stop: '開始', done: '重新' }[m] + name); if (m !== 'play') tick?.(1); else { a.t = 0; wake() } }; a.end = () => set('done');
    b.addEventListener('click', () => { if (a.m === 'done') again?.(); set(a.m === 'play' ? 'stop' : 'play') });
    new IntersectionObserver(es => { a.see = es[es.length - 1].isIntersecting; if (a.see) wake() }, { threshold: at }).observe(el); reels.push(a); set(still.matches ? 'stop' : 'play'); return { stop() { if (a.m === 'play') set('stop') } };
  }

  function tick(now) {
    raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now; if (document.hidden) return; let busy = false;
    for (const s of list) if (s.near && show(s, dt)) busy = true;
    for (const a of acts) { a.t += dt; a.f(clamp(a.t / a.T)); if (a.t >= a.T) acts.delete(a); busy = true }
    for (const a of reels) if (a.m === 'play' && a.see) { a.t += dt; a.tick?.(clamp(a.t / a.T)); if (a.t >= a.T) { a.t = 0; if (a.next() === false) a.end() } busy = true }
    if (busy && !raf) raf = requestAnimationFrame(tick);      /* 上面的場景自己叫過 wake 的話，下一格已經排好了；再排一次會愈疊愈多 */
  }
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick) } };
  addEventListener('scroll', wake, { passive: true }); addEventListener('resize', () => { list.forEach(s => s.dirty = true); wake() }); document.addEventListener('visibilitychange', wake);

  /* ---------- 翻頁 ---------- */
  const parts = () => [...document.querySelectorAll('.home>:is(.scene,.band)')];
  /* 一個停靠點：哪一段 e 的第幾頁 i（共 n 頁），end 是比畫面高的段落的尾。place 算它現在的捲動位置：手機轉了方向、網址列收起來以後再算一次，還是同一頁 */
  const place = q => { if (!q.e) return q.y; const r = q.e.getBoundingClientRect(); return Math.round(Math.min(scrollY + (q.end ? r.bottom - innerHeight : r.top + q.i * r.height / q.n), root.scrollHeight - innerHeight)) };
  /* 所有的停靠點，由上到下；y 是捲動位置 */
  function stops() {
    const all = parts().flatMap(e => { const n = e.matches('.scene') ? e.querySelectorAll('.snap').length : 1, a = Array.from({ length: n }, (_, i) => ({ e, i, n })); return e.matches('.tall') ? [...a, { e, end: true }] : a });
    all.forEach(q => q.y = place(q)); return all.filter((q, i) => !i || q.y > all[i - 1].y);
  }
  const after = (d, y) => { const all = stops(); return d > 0 ? all.find(q => q.y > y + 3) : all.reverse().find(q => q.y < y - 3) };      /* 從 y 往下（d 是負的就往上）的下一個停靠點 */
  /* aim：正要去的停靠點。run：這一次滑行的編號，換號碼就是停掉。free 停掉並還原；keep：瀏覽器自己的停靠先不要開，不然滑到一半會馬上跳到最近的一頁 */
  let aim = null, run = 0, timer = 0; const free = keep => { run++; aim = null; clearTimeout(timer); Object.assign(root.style, { scrollSnapType: keep ? 'none' : '', overflow: '', scrollbarGutter: '' }) };
  /* 按箭頭、滾輪、鍵盤：平順地捲過去 */
  const glideTo = q => { free(); aim = q; timer = setTimeout(() => aim = null, 700); scrollTo({ top: q.y, behavior: still.matches ? 'auto' : 'smooth' }) };
  function go(d) { const q = after(d, aim ? place(aim) : scrollY); if (q) glideTo(q) }
  /* 手指放開以後：不讓瀏覽器自己滑，從手指的速度 v（每毫秒幾像素）接下去，慢慢停在 q 這一頁，不會頓一下。瀏覽器的慣性停不掉，只能讓整頁暫時不能捲，等它過去（不到一秒；手指再碰到就馬上放開）。
     to：q 的捲動位置。e、u：離 to 還有多遠、現在多快。手機正忙、瀏覽器已經多滑了一段的話，就從真正的位置接下去。減少動態時直接到 */
  function coast(q, v) {
    free(); const me = run, t0 = performance.now(); aim = q; Object.assign(root.style, { scrollSnapType: 'none', overflow: 'hidden', scrollbarGutter: 'stable' }); let to = place(q), W = innerWidth, H = innerHeight, e, u = v * 1000, w, last;
    const step = now => {
      if (me !== run) return; if (innerWidth !== W || innerHeight !== H) { W = innerWidth; H = innerHeight; to = place(q) }
      const y = scrollY - to, dt = last ? clamp((now - last) / 1000, 0, .05) : .016, held = now - t0; last = now; if (!paged() || held > 1e3 && Math.abs(y) < 1 || held > 1800) return free();
      if (!w || Math.abs(y - e) > 2) { e = y; if (e * u > 0) u = 0 } if (still.matches) e = u = 0; w ||= clamp(Math.abs(u / (e || 1)), 11, 40);
      const c = (u + w * e) * dt, k = Math.exp(-w * dt); e = (e + c) * k; u = (u - w * c) * k; if (Math.abs(e) < .6) { e = u = 0; aim = null } if (Math.abs(y - e) >= .5) scrollTo({ top: to + e, behavior: 'instant' }); requestAnimationFrame(step);
    }; requestAnimationFrame(() => requestAnimationFrame(step));
  }
  const middle = () => parts().find(x => { const r = x.getBoundingClientRect(); return r.top <= innerHeight / 2 && r.bottom > innerHeight / 2 }), inside = (e, d) => { const r = e?.getBoundingClientRect(); return !!e?.matches('.tall') && (d > 0 ? r.bottom > innerHeight + 6 : r.top < -6) };      /* inside：在比畫面高的段落裡，往那個方向還有東西沒看到 */
  /* 兩指放大來看的時候不翻頁，讓人隨便移動 */
  window.visualViewport?.addEventListener('resize', () => root.classList.toggle('zoomed', visualViewport.scale > 1.01));
  const paged = () => root.classList.contains('paged') && !root.classList.contains('zoomed') && !document.body.style.overflow;
  /* 手指：碰著的時候由瀏覽器捲，不攔截；放手以後由 coast 接手，再用力也只翻一頁，輕輕滑也翻得過去。瀏覽器自己的停靠留著當備用：手機正忙、程式慢了一步的時候，由它先擋住（只靠它不夠：很用力滑會衝過兩頁，滑得慢又會彈回去）。
     比畫面高的段落（.tall）裡照平常捲，快到頭或尾的時候才接手，讓它停在那裡。iPhone 自己停得很準，不用接手 */
  let base = null, y0 = 0, trail = [], at = null; const ios = CSS.supports('-webkit-touch-callout', 'none');
  addEventListener('touchstart', e => {
    const to = aim; if (e.touches.length > 1 || ios || !paged()) { if (base) free(); base = null; return }
    free(!!to); y0 = scrollY; at = middle(); trail = [[e.timeStamp, e.touches[0].clientX, e.touches[0].clientY]];
    base = to || (at?.matches('.tall') ? { y: y0 } : stops().reduce((a, b) => Math.abs(b.y - y0) < Math.abs(a.y - y0) ? b : a));      /* 還在滑的時候又滑一下：從正要去的那一頁算起 */
  }, { passive: true });
  addEventListener('touchmove', e => { if (!base) return; if (at?.matches('.held')) { free(); base = null; return } if (trail.push([e.timeStamp, e.touches[0].clientX, e.touches[0].clientY]) > 8) trail.splice(1, 1) }, { passive: true });
  const lift = e => {
    if (!base || e.touches.length) return; const from = base, y1 = place(from); base = null;
    const [first, last] = [trail[0], trail[trail.length - 1]], y = scrollY, d = y - y0, dx = last[1] - first[1], dy = first[2] - last[2], tap = Math.abs(d) < 8 && (Math.abs(dy) < 12 || Math.abs(dx) > Math.abs(dy)), s = Math.sign(Math.abs(d) < 8 ? dy : d);      /* tap：整頁沒有動，只是點一下或左右滑 */
    const near = trail.filter(q => last[0] - q[0] < 130), a = near.length > 1 ? near[0] : trail[trail.length - 2] || first, v = (a[2] - last[2]) / Math.max(8, e.timeStamp - a[0]) * s, rest = e.timeStamp - last[0] > 60, turn = !tap && (Math.abs(dy) > 20 && v > .1 || Math.abs(dy) > innerHeight * .18 && v > -.05);
    const edge = at?.matches('.tall') && !tap && { e: at, i: 0, n: 1, end: s > 0 }, y2 = edge && place(edge);
    if (edge && (y2 - y0) * s > 80) { if ((y2 - y) * s < Math.max(0, v * 450)) coast(edge, rest ? 0 : v * s); else if (root.style.scrollSnapType) free(); return }
    const to = turn ? after(s, edge ? y2 : y1) : edge || from; if (Math.abs(y - y1) < 1 && (tap || !to)) return free(); coast(to || edge || from, rest || !turn ? 0 : v * s);      /* 點一下，或已經到頭到尾：什麼都不用做 */
  };
  addEventListener('touchend', lift, { passive: true }); addEventListener('touchcancel', lift, { passive: true });
  /* 滾輪和觸控板：撥一下翻一頁。撥完以後的慣性愈來愈小，不算；又變大，或者滾輪一直穩定地轉，才算下一次。比畫面高的段落裡照平常捲，到頭先停住，再撥一次才翻頁 */
  let past = 0, was = 0, speed = 0, busy = 0, sum = 0, used = false, goal = null;
  const roll = () => { if (goal === null || !paged()) { goal = null; return } const d = goal - scrollY; if (Math.abs(d) < 1) { goal = null; return } scrollTo({ top: scrollY + Math.sign(d) * Math.max(1, Math.abs(d) * .24), behavior: 'instant' }); requestAnimationFrame(roll) };
  addEventListener('wheel', e => {
    if (!paged() || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; e.preventDefault();
    const by = e.deltaY * (e.deltaMode ? 30 : 1), d = Math.sign(by), now = e.timeStamp, gap = now - past, rate = Math.abs(by) / clamp(gap, 8, 160), here = middle();      /* rate：每毫秒幾像素。畫面忙的時候好幾個事件會併成一個，看單次的大小會看錯 */
    if (gap > 160 || d !== Math.sign(was) || now > busy + 400 && rate > speed * 1.6 + .5 || now > busy + 650 && by === was && Math.abs(by) > 49) { used = false; sum = 0 } past = now; was = by; speed = rate;
    if (goal === null ? inside(here, d) : here.matches('.tall')) { const r = here.getBoundingClientRect(), to = clamp((goal ?? scrollY) + by, scrollY + r.top, scrollY + r.bottom - innerHeight), idle = goal === null; goal = to; busy = now; used = true; if (idle) roll(); return }
    sum += by; if (used || Math.abs(sum) < 24) return; used = true; busy = now; go(d);
  }, { passive: false });
  /* 鍵盤：上下鍵、PageUp／PageDown、空白鍵也是按一下翻一頁，按著不放就一頁一頁慢慢翻。在輸入框、滑桿、選項上的時候不管，比畫面高的段落裡照平常捲 */
  addEventListener('keydown', e => {
    const d = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, ' ': e.shiftKey ? -1 : 1 }[e.key];
    if (!d || !paged() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,textarea,dialog,[role=radio],[role=slider]' + (e.key === ' ' ? ',button,summary' : '')) || inside(middle(), d)) return; e.preventDefault(); if (!e.repeat || aim === null) go(d);
  });
  /* 下一頁。用鍵盤按的（detail 是 0），焦點要跟著到新的那一段，不然會掉回整頁的開頭 */
  const onward = e => { go(1); if (e.detail) return; setTimeout(() => { const p = middle(), t = p?.querySelector('.remote-go') || p; if (!p || p.contains(document.activeElement)) return; if (t === p) p.tabIndex = -1; t.focus({ preventScroll: true }) }, 900) };
  document.addEventListener('click', e => { if (e.target.closest('[data-next]')) onward(e); if (e.target.closest('.hl-card,.bento-t')) root.classList.add('knows') });
  /* <button data-to="idx">：到 id 是 idx 的那一段。隔很遠時不一路捲過去：暗一下，直接換位置 */
  document.addEventListener('click', e => {
    const to = document.getElementById(e.target.closest('[data-to]')?.dataset.to), home = to?.closest('.home'); if (!to) return; e.preventDefault(); const y = scrollY + to.getBoundingClientRect().top;
    if (still.matches) scrollTo(0, y); else if (Math.abs(y - scrollY) < innerHeight * 2) scrollTo({ top: y, behavior: 'smooth' });
    else home.animate({ opacity: [1, 0] }, { duration: 180, fill: 'forwards' }).onfinish = a => { scrollTo({ top: y, behavior: 'instant' }); a.target.cancel(); home.animate({ opacity: [0, 1] }, 420) };
  });

  /* ---------- 亮框：看到的時候慢慢亮三下，意思是「這裡可以動手」。動過手就不再亮 ----------
     el 要有 position。o：on 動哪裡才算（預設 el）、by 哪些事件、at 露出多少才亮、wait 晚幾秒、page 場景裡的按鈕用，那一頁播完才亮 */
  function hint(el, o = {}) {
    if (!el) return; const ring = document.createElement('i'); ring.className = 'ring'; ring.setAttribute('aria-hidden', 'true'); if (o.wait) ring.style.setProperty('--wait', o.wait + 's'); el.append(ring);
    const s = el.closest('.scene'), io = o.page === undefined ? new IntersectionObserver(es => ring.classList.toggle('on', es[es.length - 1].isIntersecting), { threshold: o.at ?? .7 }) : new MutationObserver(() => ring.classList.toggle('on', s.dataset.done === '' + o.page));
    o.page === undefined ? io.observe(el) : io.observe(s, { attributes: true, attributeFilter: ['data-done'] });
    const off = () => { io.disconnect(); ring.remove() }; for (const t of o.by || ['click', 'input']) (o.on || el).addEventListener(t, off, { once: true }); return off;
  }

  Object.assign(Tides, { scene, play, reel, hint, go, wake });
  Tides.add(() => {
    document.querySelectorAll('.home>.scene').forEach(e => { const n = e.querySelectorAll('.beat').length; e.style.setProperty('--n', n); e.insertAdjacentHTML('beforeend', Array.from({ length: n }, (_, i) => `<i class="snap" style="--i:${i}"></i>`).join('')) });
    const bands = [...document.querySelectorAll('.home>.band')], fit = () => bands.forEach(e => e.classList.toggle('tall', e.offsetHeight > innerHeight + 24)), ro = new ResizeObserver(fit); bands.forEach(e => { e.insertAdjacentHTML('beforeend', '<i class="snap end"></i>'); ro.observe(e) }); addEventListener('resize', fit); fit();
  });
})();
/* 科學計算機：按導覽列的圖示打開。手機從下面滑上來，上面還看得到題目；寬螢幕是右下角一張可以拖走的卡片。
   和 02-pages.js 一樣，這個檔和 03-calc.css 在 Tides、solunar 兩個網站要一模一樣，只差 Tides／Solunar 這個名字。

   算式是一串代號（T），游標（c）在第幾個代號前面。數字一個字一個代號；算過的結果是 {v: 數值}，畫面上只顯示 12 位，裡面留著全部位數。
     sin cos tan asin acos atan log ln   連同後面的左括號是一個代號
     sqrt cbrt   根號，只管緊跟在後面的那個數：√9+16 是 19，要算一整串就自己加括號
     sq cu inv !   平方、三次方、−1 次方、階乘，寫在數字後面
     E   ×10ⁿ，和前面的數字黏成一個數，所以 6×10³÷2×10³ 是 3      r   y√x      ^ 由右往左算
   紀錄、度或弧度存在 localStorage 的「鑰匙-calc」，和作答紀錄分開。 */
(() => {
  const btn = document.getElementById('btnCalc'); if (!btn) return;
  const KEY = document.documentElement.dataset.key + '-calc', mem = { rad: 0, sci: 0, used: 0, h: [] };
  try { Object.assign(mem, JSON.parse(localStorage.getItem(KEY))) } catch (e) { } if (!Array.isArray(mem.h)) mem.h = [];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)) } catch (e) { } };

  /* 常數：數字以各章內容為準 */
  const CONST = [
    ['地球半徑', '6371', '公里'], ['地球到月球', '3.84E5', '公里'], ['1 天文單位（AU）', '1.5E8', '公里'], ['1 光年', '9.46E12', '公里'], ['1 秒差距', '3.26', '光年'], ['1 秒差距', '206265', 'AU'],
    ['光速', '3E5', '公里／秒'], ['重力加速度', '9.8', '公尺／秒²'], ['海水密度', '1.025', '公克／立方公分'], ['1 天', '86400', '秒']];

  /* ==================== 算 ==================== */
  const FN = { sin: 'sin(', cos: 'cos(', tan: 'tan(', asin: 'sin<sup>−1</sup>(', acos: 'cos<sup>−1</sup>(', atan: 'tan<sup>−1</sup>(', log: 'log(', ln: 'ln(' };
  const has = (s, x) => typeof x === 'string' && s.split(' ').includes(x), digit = x => typeof x === 'string' && /^\d$/.test(x), num = x => digit(x) || x === '.';
  const opens = x => x === '(' || typeof x === 'string' && x in FN, lead = x => has('sqrt cbrt', x), tail = x => has('sq cu inv !', x), whole = x => has('pi e', x) || typeof x === 'object';
  const starts = x => num(x) || opens(x) || lead(x) || whole(x), ends = x => num(x) || whole(x) || tail(x) || x === ')';      /* 可以當一個數的開頭、結尾 */
  const SAY = { more: '算式還沒打完', paren: '括號對不起來', zero: '不能除以 0', root: '負數不能開平方根', even: '負數不能開偶數次方根', log: '裡面的數要大於 0', tan: '這個角度的 tan 沒有定義', arc: '裡面的數要在 −1 到 1 之間', fact: '階乘只能算 0 到 170 的整數', pow: '負數不能算這種次方', none: '0 的 0 次方沒有定義', big: '數字太大，算不出來' };
  const no = why => { throw why }, ok = v => Number.isNaN(v) ? no('pow') : Number.isFinite(v) ? v : no('big');
  /* 二進位小數的誤差：1.1−1−0.1 要是 0。兩個整數相減不會有誤差，不用管 */
  const add = (a, b) => { const r = a + b; return Number.isInteger(a) && Number.isInteger(b) || Math.abs(r) > 1e-14 * Math.max(Math.abs(a), Math.abs(b)) ? ok(r) : 0 };
  /* 度：30° 的倍數直接給準確的值。弧度：sin π 這種差一點點的算成 0 */
  const sine = (x, rad) => { if (rad) { const s = Math.sin(x); return Math.abs(s) < 1e-15 * Math.max(1, Math.abs(x)) ? 0 : s } x %= 360; return x % 30 ? Math.sin(x * Math.PI / 180) : [0, .5, Math.sqrt(3) / 2, 1, Math.sqrt(3) / 2, .5, 0, -.5, -Math.sqrt(3) / 2, -1, -Math.sqrt(3) / 2, -.5][(x / 30 + 12) % 12] };
  const cosine = (x, rad) => { if (!rad) return sine(x % 360 + 90); const s = Math.cos(x); return Math.abs(s) < 1e-15 * Math.max(1, Math.abs(x)) ? 0 : s };
  function power(a, b) { if (a === 0) { if (b === 0) no('none'); if (b < 0) no('zero') } return ok(a ** b) }
  function root(n, x) { if (n === 0) no('zero'); if (x >= 0) return power(x, 1 / n); return Number.isInteger(n) && n % 2 ? -power(-x, 1 / n) : no('even') }
  const near = v => { const r = Math.round(v); return Math.abs(v - r) < 1e-12 * Math.max(1, Math.abs(r)) ? r : v };
  function fact(n) { n = near(n); if (!Number.isInteger(n) || n < 0 || n > 170) no('fact'); let r = 1; for (; n > 1; n--) r *= n; return r }
  function apply(f, x, rad) {
    const arc = v => rad ? v : v * 180 / Math.PI;
    if (f === '(') return x; if (f === 'sin') return sine(x, rad); if (f === 'cos') return cosine(x, rad); if (f === 'tan') { const c = cosine(x, rad); return c ? !rad && x % 45 === 0 ? sine(x) ? Math.sign(sine(x) * c) : 0 : sine(x, rad) / c : no('tan') }
    if (f === 'atan') return arc(Math.atan(x)); if (f === 'asin' || f === 'acos') return Math.abs(x) > 1 + 1e-12 ? no('arc') : arc(Math[f](Math.max(-1, Math.min(1, x))));
    if (f === 'sqrt') return x < 0 ? no('root') : Math.sqrt(x); if (f === 'cbrt') return Math.cbrt(x); return x > 0 ? f === 'log' ? Math.log10(x) : Math.log(x) : no('log');
  }
  /* 由鬆到緊：加減、乘除（省略的乘號也算）、正負號、次方與開方、寫在後面的 ²！、一個數。少打的右括號在最後補上 */
  function run(T, rad) {
    let i = 0; const eat = x => T[i] === x && ++i;
    const sum = () => { let a = prod(); for (; ;) if (eat('+')) a = add(a, prod()); else if (eat('-')) a = add(a, -prod()); else return a };
    const prod = () => { let a = sign(); for (; ;) if (eat('*')) a = ok(a * sign()); else if (eat('/')) { const b = sign(); if (!b) no('zero'); a = ok(a / b) } else if (starts(T[i])) a = ok(a * high()); else return a };
    const sign = () => eat('-') ? -sign() : eat('+') ? sign() : high();
    const high = () => { const a = post(); return eat('^') ? power(a, near(sign())) : eat('r') ? root(near(a), sign()) : a };
    const post = () => { let a = atom(); for (; ;) if (eat('sq')) a = ok(a * a); else if (eat('cu')) a = ok(a * a * a); else if (eat('inv')) a = a ? ok(1 / a) : no('zero'); else if (eat('!')) a = fact(a); else return a };
    const atom = () => {
      const x = T[i]; if (x === undefined) no('more'); if (x === ')') no(ends(T[i - 1]) ? 'paren' : 'more');
      if (typeof x === 'object') { i++; return x.v } if (eat('pi')) return Math.PI; if (eat('e')) return Math.E;
      if (lead(x)) { i++; const minus = eat('-'), v = post(); return apply(x, minus ? -v : v) }
      if (opens(x)) { i++; const v = apply(x, sum(), rad); if (i < T.length && !eat(')')) no('paren'); return v }
      let s = ''; while (num(T[i])) s += T[i++]; if (!/\d/.test(s) || s.split('.').length > 2) no('more');
      if (eat('E')) { s += 'e'; if (eat('-')) s += '-'; if (!digit(T[i])) no('more'); while (digit(T[i])) s += T[i++] } return ok(+s);
    };
    const v = sum(); return i < T.length ? no('paren') : v;
  }

  /* ==================== 顯示 ==================== */
  /* 12 位有效數字；很大或很小的數、或開著「科學記號」時寫成 a×10ⁿ。傳回 [a, n]，n 是 null 就是一般寫法 */
  function parts(v, sci) {
    const r = +v.toPrecision(12), a = Math.abs(r); let m = String(r), n = null; if (r && (sci || a >= 1e12 || a < 1e-4)) { [m, n] = r.toExponential(11).split('e'); m = String(+m); n = +n }
    const [w, d] = m.replace('-', '').split('.'); return [(r < 0 ? '−' : '') + w.replace(/\B(?=(\d{3})+$)/g, ',') + (d ? '.' + d : ''), n];
  }
  const neat = n => String(n).replace('-', '−'), html = (v, sci) => { const [m, n] = parts(v, sci); return m + (n === null ? '' : `<span class="calc-e">×10<sup>${neat(n)}</sup></span>`) }, speak = (v, sci) => { const [m, n] = parts(v, sci); return m.replace('−', '負') + (n === null ? '' : `乘以 10 的 ${neat(n).replace('−', '負')} 次方`) };

  /* 從 i 開始的一個數（次方的上面那一塊）到哪裡為止 */
  function after(T, i) {
    while (has('+ -', T[i]) || lead(T[i])) i++;
    if (num(T[i])) { while (num(T[i])) i++; if (T[i] === 'E') { i++; if (T[i] === '-') i++; while (digit(T[i])) i++ } } else if (whole(T[i])) i++; else if (opens(T[i])) i = close(T, i); else return i;
    while (tail(T[i])) i++; return has('^ r', T[i]) ? after(T, i + 1) : i;
  }
  const close = (T, i) => { for (let d = 0; i < T.length; i++) { if (opens(T[i])) d++; if (T[i] === ')' && !--d) return i + 1 } return i };
  /* 在 i 前面結束的一個數，從哪裡開始 */
  function before(T, i) { i = core(T, i); while (lead(T[i - 1])) i--; return i }
  function core(T, i) {
    while (tail(T[i - 1])) i--; if (T[i - 1] === ')') { for (let d = 0; i > 0;) { i--; if (T[i] === ')') d++; if (opens(T[i]) && !--d) break } return i }
    if (whole(T[i - 1])) return i - 1; let j = i; while (digit(T[j - 1])) j--; const k = T[j - 1] === '-' ? j - 1 : j; if (T[k - 1] === 'E') j = k - 1; while (num(T[j - 1])) j--; return j;
  }
  /* 算式 → HTML。次方寫成上標；數字加千分位（用樣式加，不是真的字）；c 是游標，不給就不畫。少打的右括號用淡色先補上 */
  const SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷', pi: 'π', e: 'e', '!': '!', '(': '(', ')': ')', r: '√', sqrt: '√', cbrt: '<sup>3</sup>√' }, UP = { sq: '2', cu: '3', inv: '−1' }, BOX = '<span class="calc-o l1"></span>';
  /* 每個代號高幾層：0 是一般，1 是上標，2 是上標的上標 */
  function levels(T) {
    const up = T.map(() => 0), raise = (a, b) => { for (; a < b; a++) up[a]++ };
    T.forEach((x, i) => { if (x === '^') raise(i + 1, after(T, i + 1)); if (x === 'r') raise(before(T, i), i); if (x === 'E') { let j = i + 1; if (T[j] === '-') j++; while (digit(T[j])) j++; raise(i + 1, j) } }); return up;
  }
  function draw(T, c = -1) {
    const up = levels(T), lv = n => n ? ` l${Math.min(2, n)}` : '', p = T[c - 1]; let out = '', open = 0;
    const high = p === undefined ? 0 : num(p) ? up[c - 1] : levels([...T.slice(0, c), ends(p) ? '+' : '1'])[c];      /* 游標的高度：接著打的字會在哪一層 */
    const caret = i => { if (i === c) out += `<i class="calc-c${lv(high)}"></i>` };
    T.forEach((x, i) => {
      caret(i); const prev = T[i - 1], next = T[i + 1], bare = !(up[i + 1] > up[i]) && c !== i + 1; let t, k = '';
      if (opens(x)) open++; if (x === ')') open--;
      if (typeof x === 'object') { const n = parts(x.v)[1] !== null; t = html(x.v); k = 'calc-v'; if (tail(next) || next === '^' ? n || x.v < 0 : x.v < 0 && i && !opens(prev)) t = `(${t})` }
      else if (digit(x)) { t = x; let j = i, a = i; while (digit(T[j])) j++; while (digit(T[a - 1])) a--; if (i > a && (j - i) % 3 === 0 && T[a - 1] !== '.' && T[a - 1] !== 'E' && !(T[a - 1] === '-' && T[a - 2] === 'E')) k = 'calc-g' }
      else if (x === 'E') { t = '×10' + (bare ? BOX : ''); k = 'calc-e' } else if (x === '^') t = bare ? BOX : ''; else if (x in UP) t = `<sup>${UP[x]}</sup>`; else t = FN[x] || SIGN[x] || x;
      if (has('+ - * /', x) && (ends(prev) || !has('+ -', x))) k = 'calc-b';
      out += `<span data-i="${i}" class="${(k + lv(up[i])).trim()}">${t}</span>`;
    });
    caret(T.length); return out + (open > 0 ? `<span class="calc-q">${')'.repeat(open)}</span>` : '');
  }
  const WORD = { sq: '²', cu: '³', inv: '⁻¹', E: '×10^', cbrt: '3√' }, plain = T => T.map(x => typeof x === 'object' ? parts(x.v).filter(n => n !== null).join('×10^') : WORD[x] || SIGN[x] || (FN[x] || x).replace(/<\/?sup>/g, '')).join('');

  /* ==================== 面板 ==================== */
  /* 代號、鍵上的字、報讀的字；後三個是按了 2nd 以後的 */
  const sup = (a, b) => `${a}<sup>${b}</sup>`, F = [
    ['2nd', '2nd', '第二功能'], ['sin', 'sin', '正弦 sin', 'asin', sup('sin', '−1'), '反正弦'], ['cos', 'cos', '餘弦 cos', 'acos', sup('cos', '−1'), '反餘弦'], ['tan', 'tan', '正切 tan', 'atan', sup('tan', '−1'), '反正切'], ['(', '(', '左括號', '!', 'n!', '階乘'], [')', ')', '右括號', 'inv', sup('x', '−1'), '倒數'],
    ['sq', sup('x', 2), '平方', 'cu', sup('x', 3), '三次方'], ['^', sup('x', 'y'), '次方', 'r', '<sup>y</sup>√x', 'y 次方根，先輸入 y'], ['sqrt', '√', '平方根', 'cbrt', '<sup>3</sup>√', '立方根'], ['log', 'log', '以 10 為底的對數', 'p10', sup('10', 'x'), '10 的次方'], ['ln', 'ln', '自然對數', 'pe', sup('e', 'x'), 'e 的次方'], ['pi', 'π', '圓周率', 'e', 'e', '自然底數 e']];
  const DEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 5.5h10.2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8.6L3 12zM11.4 9.4l5.2 5.2M16.6 9.4l-5.2 5.2"/></svg>', N = [
    ['7'], ['8'], ['9'], ['del', DEL, '刪除'], ['ac', 'AC', '全部清除'], ['4'], ['5'], ['6'], ['*', '×', '乘'], ['/', '÷', '除以'], ['1'], ['2'], ['3'], ['+', '+', '加'], ['-', '−', '減'], ['0'], ['.', '.', '小數點'], ['E', sup('×10', 'n'), '乘以 10 的幾次方'], ['ans', 'Ans', '上一個答案'], ['=', '=', '等於']];
  const key = ([k, t, say]) => `<button type="button" data-k="${k}"${say ? ` aria-label="${say}"` : ''}>${t || k}</button>`;
  const box = document.createElement('section'); box.id = 'calc'; box.className = 'calc'; box.hidden = true; box.setAttribute('aria-label', '科學計算機');
  box.innerHTML = `<div class="calc-t"><button type="button" data-do="rad"></button><button type="button" data-do="sci">科學記號</button><button type="button" data-do="const" aria-expanded="false">常數</button><button type="button" data-do="past" aria-expanded="false">紀錄</button><button type="button" class="calc-m" data-do="fold"></button><button type="button" class="calc-z" data-do="shut" aria-label="關閉計算機"></button></div>
<div class="calc-d"><div class="calc-x" role="textbox" aria-readonly="true" tabindex="0"><div></div></div><div class="calc-r"></div><p class="vh" role="status"></p></div>
<div class="calc-k"><div class="calc-f" role="group" aria-label="函數">${F.map(key).join('')}</div><div class="calc-n" role="group" aria-label="數字與運算">${N.map(key).join('')}</div><div class="calc-l" hidden></div></div>`;
  document.body.append(box);
  const $ = s => box.querySelector(s), X = $('.calc-x'), line = X.firstChild, R = $('.calc-r'), tell = $('[role=status]'), pad = $('.calc-k'), list = $('.calc-l'), does = Object.fromEntries([...box.querySelectorAll('[data-do]')].map(b => [b.dataset.do, b]));
  const sheet = matchMedia('(max-width:43.99rem),(max-height:30rem)');      /* 和 03-calc.css 的條件一樣 */
  let T = [], c = 0, done = false, last = mem.h[0]?.v, second = false, view = '', fold = false, note = '';

  function paint() {
    line.innerHTML = draw(T, done ? -1 : c); X.setAttribute('aria-label', '算式 ' + (plain(T) || '空白')); box.classList.toggle('done', done);
    let v = null; if (done) v = last; else if (!note && T.some(x => !num(x) && typeof x !== 'object')) try { v = run(T, mem.rad) } catch (e) { }
    R.innerHTML = note || (v === null ? '' : (done ? '' : '= ') + html(v, mem.sci)); R.classList.toggle('calc-no', !!note); R.classList.toggle('long', R.textContent.length > 15);
    const k = line.querySelector('.calc-c'); if (k) { const a = k.getBoundingClientRect(), b = X.getBoundingClientRect(); if (a.left < b.left + 12) X.scrollLeft -= b.left + 12 - a.left; else if (a.right > b.right - 12) X.scrollLeft += a.right - b.right + 12 } else X.scrollLeft = X.scrollWidth;
  }
  function modes() {
    does.rad.textContent = mem.rad ? '弧度' : '度'; does.rad.setAttribute('aria-label', `角度單位：${mem.rad ? '弧度，按一下改用度' : '度，按一下改用弧度'}`); does.rad.classList.toggle('on', !!mem.rad); does.sci.setAttribute('aria-pressed', !!mem.sci);
    F.forEach(([k, t, say, k2, t2, say2], i) => { const b = pad.firstChild.children[i], on = second && k2; b.dataset.k = on ? k2 : k; b.innerHTML = on ? t2 : t; b.setAttribute('aria-label', on ? say2 : say); if (k === '2nd') b.setAttribute('aria-pressed', second) });
  }

  /* ---------- 按鍵 ---------- */
  const put = (...x) => { T.splice(c, 0, ...x); c += x.length }, cut = n => { T.splice(c - n, n); c -= n };
  /* 游標所在的這個數：從哪裡開始、有沒有小數點、有沒有 ×10ⁿ；power 是游標在那個 n 裡，只能打整數 */
  function number() { let a = c, b = c; while (num(T[a - 1])) a--; if (T[a - 1] === 'E' || T[a - 1] === '-' && T[a - 2] === 'E') return { a, power: true }; while (num(T[b])) b++; return { a, dot: T.slice(a, b).includes('.'), e: T[b] === 'E' } }
  /* 3² 再平方、6×10³ 再平方：上標會連在一起看錯，先把前面的括起來 */
  function wrap() { const a = before(T, c); if (has('sq cu inv', T[c - 1]) || num(T[c - 1]) && T.slice(a, c).includes('E')) { T.splice(c, 0, ')'); T.splice(a, 0, '('); c += 2 } }
  function press(k) {
    note = '';
    if (k === '2nd') { second = !second; return modes() } if (second) { second = false; modes() }
    if (k === '=') return equal(); if (k === 'ac') { T = []; c = 0; done = false; return paint() }
    if (k === 'del') { if (done) { done = false; c = T.length } else if (c) cut(1); return paint() }
    if (k === 'ans') { if (last === undefined) { note = '還沒有上一個答案'; return paint() } k = { v: last } }
    if (done) { done = false; T = has('+ - * / ^ r E', k) || tail(k) ? [{ v: last }] : []; c = T.length }
    const p = T[c - 1], n = number(), wait = p === 'E' || p === '-' && T[c - 2] === 'E';      /* wait：×10 的次方還沒打，只能接數字 */
    if (k === 'p10' || k === 'pe') { if (ends(p)) put('*'); if (!wait) put(...(k === 'pe' ? ['e'] : ['1', '0']), '^') }
    else if (digit(k)) { if (ends(p) && !num(p)) put('*'); if (p === '0' && c - n.a === 1 && !n.power) cut(1); put(k) }
    else if (k === '.') { if (!n.dot && !n.power) { if (ends(p) && !num(p)) put('*'); if (!digit(p)) put('0'); put('.') } }
    else if (k === 'E') { if (num(p)) { if (!n.e && !n.power) put('E') } else { if (ends(p)) put('*'); if (!wait) put('1', '0', '^') } }
    else if (k === '-') { if (has('+ -', p)) cut(1); if (!has('+ -', T[c - 1])) put('-') }
    else if (has('+ * /', k)) { while (has('+ - * /', T[c - 1])) cut(1); if (ends(T[c - 1])) put(k) }
    else if (k === ')') { let d = 0; for (const x of T.slice(0, c)) d += opens(x) - (x === ')'); if (d > 0 && ends(p)) put(')') }
    else if (tail(k) || k === '^') { if (ends(p)) { wrap(); put(k) } }
    else if (k === 'r') { if (ends(p)) put('r'); else note = '先輸入 y，再按這個鍵' }
    else if (!wait) { if (ends(p)) put('*'); put(k) }      /* 括號、函數、π、答案 */
    paint();
  }
  function equal() {
    if (done || !T.length) return;
    try { last = run(T, mem.rad); done = true; mem.h = [{ t: T.slice(), v: last }, ...mem.h].slice(0, 30); save(); tell.textContent = '等於 ' + speak(last, mem.sci) } catch (e) { if (!SAY[e]) throw e; note = SAY[e]; tell.textContent = note }
    paint();
  }

  /* ---------- 常數和紀錄：蓋在按鍵上面的清單，選一筆就填進算式 ---------- */
  function look(v) {
    view = v; if (v) setFold(false); list.hidden = !v; for (const k of ['const', 'past']) does[k].setAttribute('aria-expanded', v === k); for (const e of [...pad.children].slice(0, 2)) e.inert = !!v; if (!v) return;
    const item = (i, a, b) => `<li><button type="button" data-n="${i}">${a}${b}</button></li>`;
    if (v === 'const') list.innerHTML = '<ul>' + CONST.map(([t, n, u], i) => item(i, `<span>${t}</span>`, `<span><b>${html(+n, n.includes('E'))}</b> ${u}</span>`)).join('') + '</ul>';
    else list.innerHTML = mem.h.length ? '<ul>' + mem.h.map((x, i) => item(i, `<span class="calc-s">${draw(x.t)}</span>`, `<b>= ${html(x.v)}</b>`)).join('') + '</ul><button type="button" class="calc-w">清除紀錄</button>' : '<p>還沒有紀錄。按 = 算過的，都會留在這裡。</p>';
    list.scrollTop = 0;
  }
  function fill(x) {
    if (done) { T = []; c = 0; done = false } note = ''; const p = T[c - 1]; look('');
    if (has('E', p) || p === '-' && T[c - 2] === 'E') { note = '先把 ×10 的次方打完'; return paint() } if (ends(p)) put('*'); put(...x); paint();
  }
  list.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; if (b.matches('.calc-w')) { mem.h = []; save(); look('past') } else if (view === 'past') fill([{ v: mem.h[b.dataset.n].v }]); else fill([...CONST[b.dataset.n][1]]); X.focus({ preventScroll: true });
  });

  /* ---------- 打開、收起、關閉 ---------- */
  let back = null;
  const room = () => document.body.style.setProperty('--calc-h', box.hidden || !sheet.matches ? '0px' : box.offsetHeight - (fold ? pad.offsetHeight : 0) + 'px');      /* 內頁最下面多留這麼高，最後一題才捲得上來 */
  function setFold(v) { fold = v && sheet.matches; box.classList.toggle('fold', fold); box.style.setProperty('--fold', pad.offsetHeight + 'px'); pad.inert = fold; does.fold.setAttribute('aria-label', fold ? '展開按鍵' : '收起按鍵，只留答案'); room() }
  function open() {
    if (!box.hidden) return; box.hidden = false; btn.setAttribute('aria-expanded', 'true'); look(''); setFold(false); paint(); X.focus({ preventScroll: true });
    if (!mem.used) { mem.used = 1; save() }
    if (sheet.matches && 'CloseWatcher' in window) try { back = new CloseWatcher(); back.onclose = () => { back = null; shut() } } catch (e) { }      /* Android 的返回鍵：先關計算機，不離開這一頁 */
  }
  function shut() { if (box.hidden) return; const mine = box.contains(document.activeElement); box.hidden = true; box.style.removeProperty('--y'); btn.setAttribute('aria-expanded', 'false'); room(); const w = back; back = null; w?.destroy(); if (mine) btn.focus({ preventScroll: true }) }
  btn.addEventListener('click', () => box.hidden ? open() : shut());
  const DO = { shut, fold: () => { if (!fold && view) look(''); setFold(!fold) }, const: () => look(view === 'const' ? '' : 'const'), past: () => look(view === 'past' ? '' : 'past'), rad: () => { mem.rad = +!mem.rad; save(); modes(); if (done) { done = false; c = T.length } note = ''; paint() }, sci: () => { mem.sci = +!mem.sci; save(); modes(); paint() } };

  /* 手指一碰到就算按下去，兩隻拇指輪流按才跟得上；鍵盤和報讀軟體用 click。held：剛才已經算過的那個鍵。刪除鍵按住不放會一直刪 */
  let held = null, rep = 0; const stop = () => clearTimeout(rep);
  pad.addEventListener('pointerdown', e => { const b = e.target.closest('[data-k]'); if (!b || e.button) return; held = b; const k = b.dataset.k; press(k); stop(); if (k === 'del') { const again = () => { press(k); rep = setTimeout(again, 70) }; rep = setTimeout(again, 450) } });
  for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, stop);
  pad.addEventListener('click', e => { const b = e.target.closest('[data-k]'), was = held; if (!b) return; held = null; if (!e.detail || was !== b) press(b.dataset.k) });
  box.addEventListener('mousedown', e => { if (e.target.closest('button') && !e.target.closest('.calc-l')) e.preventDefault() });      /* 用滑鼠按鍵時，焦點留在算式上，才能接著打字 */
  /* 首頁一滑一頁：在計算機上的手指、滾輪不算 */
  for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) box.addEventListener(t, e => e.stopPropagation(), { passive: true });
  box.addEventListener('wheel', e => { e.stopPropagation(); if (!e.ctrlKey && !list.contains(e.target)) e.preventDefault() }, { passive: false });

  /* 點算式的哪裡，游標就到哪裡 */
  function aim(x) { if (done) done = false; note = ''; c = 0; for (const s of line.querySelectorAll('[data-i]')) { const r = s.getBoundingClientRect(); if (x > r.left + r.width / 2) c = +s.dataset.i + 1 } paint() }

  /* 拖上面那一塊：手機往下拖是收起、再往下是關閉；寬螢幕是把卡片移開 */
  let drag = null, slid = 0, at = { x: 0, y: 0 };
  const place = () => { if (sheet.matches || box.hidden) { box.style.removeProperty('translate'); return } const r = box.getBoundingClientRect(), dx = r.left - at.x, dy = r.top - at.y; at.x = Math.min(innerWidth - r.width - 8 - dx, Math.max(8 - dx, at.x)); at.y = Math.min(innerHeight - r.height - 8 - dy, Math.max(56 - dy, at.y)); box.style.translate = `${at.x}px ${at.y}px` };
  box.addEventListener('pointerdown', e => { if (e.button || !e.isPrimary || !e.target.closest('.calc-t,.calc-d')) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: at.x, y0: at.y, t: e.timeStamp, on: false, text: !!e.target.closest('.calc-x') } });
  addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) { if (Math.hypot(dx, dy) < 8) return; if (drag.text && Math.abs(dx) > Math.abs(dy)) { drag = null; return } drag.on = true; box.classList.add('drag') }
    if (sheet.matches) { const f = fold ? pad.offsetHeight : 0; drag.y1 = Math.max(-f, dy); box.style.setProperty('--y', drag.y1 + 'px') } else { at = { x: drag.x0 + dx, y: drag.y0 + dy }; box.style.translate = `${at.x}px ${at.y}px`; place() }
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
    if (e.pointerId !== drag?.id) return; const d = drag; drag = null; if (!d.on) { if (t === 'pointerup' && d.text) aim(e.clientX); return }
    slid = e.timeStamp; box.classList.remove('drag'); if (!sheet.matches) return; const y = d.y1, h = pad.offsetHeight, v = (e.clientY - d.y) / Math.max(1, e.timeStamp - d.t);      /* v：每毫秒幾像素，輕輕一甩也算 */
    if (t === 'pointercancel') { } else if (fold) { if (y < -h * .3 || v < -.4) setFold(false); else if (y > 36 || v > .4) shut() } else if (y > h + 24) shut(); else if (y > h * .3 || v > .4) { look(''); setFold(true) } box.style.removeProperty('--y');
  });
  box.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && e.timeStamp - slid > 80) DO[b.dataset.do]() });

  /* ---------- 鍵盤：數字、運算符號照打；sin、sqrt、pi、ans 這些直接打名字，E 是 ×10ⁿ ---------- */
  const TYPE = { ',': '.', 'x': '*', 'X': '*', '×': '*', '÷': '/', 'e': 'e', 'E': 'E', '=': '=', 'Backspace': 'del', 'Delete': 'ac' }, NAME = { sin: 'sin', cos: 'cos', tan: 'tan', log: 'log', ln: 'ln', sqrt: 'sqrt', pi: 'pi', ans: 'ans' }; let word = '';
  box.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return; const k = e.key, onKey = e.target.closest('button'), eat = f => { e.preventDefault(); e.stopPropagation(); f?.() };
    if (/^(Arrow|Page|Home|End| )/.test(k)) { e.stopPropagation(); if (!list.contains(e.target) && !(k === ' ' && onKey)) e.preventDefault() }      /* 首頁的上下鍵是翻頁，在這裡不是 */
    if (k === 'Escape') return eat(view ? () => { look(''); X.focus({ preventScroll: true }) } : shut); if (view && list.contains(e.target)) return;
    const move = { ArrowLeft: c - 1, ArrowRight: c + 1, Home: 0, End: T.length }[k]; if (move !== undefined) return eat(() => { done = false; note = ''; c = Math.max(0, Math.min(T.length, move)); paint() });
    if (k === 'Enter') { if (!onKey) eat(() => press('=')); return }
    if (/^[0-9.+\-*/()^!]$/.test(k) || k in TYPE) { word = ''; if (view) look(''); return eat(() => press(TYPE[k] || k)) }
    if (/^[a-z]$/i.test(k)) { const fit = w => Object.keys(NAME).some(n => n.startsWith(w)), w = word + k.toLowerCase(); word = fit(w) ? w : fit(k.toLowerCase()) ? k.toLowerCase() : ''; if (word in NAME) { const n = NAME[word]; word = ''; if (view) look(''); press(n) } eat() }
  });

  addEventListener('resize', () => { if (box.hidden) return; if (!sheet.matches && fold) setFold(false); else setFold(fold); place() });
  sheet.addEventListener('change', () => { at = { x: 0, y: 0 }; box.style.removeProperty('translate') });
  /* 還沒用過的人：第一次捲到練習題時，圖示亮三下 */
  if (!mem.used && 'IntersectionObserver' in window) { const io = new IntersectionObserver(es => { if (!es.some(e => e.isIntersecting)) return; io.disconnect(); if (!mem.used) Tides.hint(btn) }); document.querySelectorAll('.ex').forEach(e => io.observe(e)) }
  modes(); Tides.calc = { open, shut };
})();
/* 開場：月光下的海，Tides 五個字母立在海平面上。往下滑，潮水漲過字母，鏡頭跟著沉進海裡。 */
Tides.add(() => {
  const el = document.querySelector('.hero'), { ramp, mix } = Tides; if (!el) return;
  const FRAG = `
uniform float rise,dive,hz,FILL;uniform vec3 M;uniform vec4 B;uniform sampler2D moon,title;
vec4 word(vec2 q,float soft){vec2 u=(q-vec2(B.x-B.z*.5,B.y))/B.zw;if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return vec4(0.);float a=texture2D(title,vec2(u.x,u.y*FILL),soft*5.).a;
  vec3 c=mix(vec3(.10,.14,.20),vec3(.93,.97,1.04),pow(smoothstep(-.1,.95,u.y),1.1));return vec4(c,a*(1.-soft*.35));}
vec3 sky(vec2 q,float soft){
  float h=max(0.,q.y-hz),d=distance(q,M.xy);vec3 tint=vec3(.60,.76,.98);
  vec3 c=mix(vec3(.0058,.0145,.0275),vec3(.0003,.0008,.0028),smoothstep(0.,.36,h));
  c+=tint*(.0055*exp(-d*3.2)+.060*exp(-max(0.,d-M.z)*19.));
  float w=fbm(vec2(q.x*2.1+T*.006,q.y*9.+3.));c+=tint*smoothstep(.44,.95,w)*(.004+.07*exp(-d*4.6))*smoothstep(0.,.07,h);
  if(soft<.01){vec2 s=q*R.y/2.6,id=floor(s/9.);float k=hash(id);if(k>.968){vec2 o=(vec2(hash(id+3.1),hash(id+7.7))*.7+.15)*9.;float z=length(s-id*9.-o);c+=vec3(.8,.9,1.)*exp(-z*z*1.6)*(k-.968)*9.*(.65+.35*sin(T*1.3+k*900.))*smoothstep(.02,.2,h)*(1.-exp(-max(0.,d-M.z)*9.));}}
  if(d<M.z*(1.+soft)){vec2 u=(q-M.xy)/M.z*.5+.5;vec4 m=texture2D(moon,u,soft*4.);float e=smoothstep(M.z*(1.+soft*.5),M.z*(.985-soft*.6),d);c=mix(c,pow(m.rgb,vec3(2.3))*vec3(1.62,1.66,1.72)+.004,e*max(m.a,soft));}
  vec4 t=word(q,soft);return mix(c,t.rgb*t.rgb*1.15,t.a);}
vec3 sea(vec2 p){
  float dy=max(hz-p.y,.0012),z=.62/dy;vec2 w=vec2(p.x*z,z+T*.16);float fp=z*z/(.62*R.y);
  vec2 s=vec2(0.);float f=2.6,a=.030,lost=0.;vec2 dir=vec2(.30,.95);
  for(int i=0;i<8;i++){float k=1./(1.+pow(f*fp*1.6,2.));float n=noise(w*f*.31+float(i)*7.3)*5.5;float ph=dot(dir,w)*f+T*sqrt(f)*.95+n;s+=dir*cos(ph)*a*k;lost+=a*(1.-k);f*=1.66;a*=.93;dir=mat2(.52,.855,-.855,.52)*dir;if(dir.y<0.)dir=-dir;}
  s.x*=.7;s.y*=1.12;
  vec3 v=vec3(p.x,-dy,1.),n=normalize(vec3(-s.x,1.,-s.y)),r=reflect(v,n);r.y=abs(r.y);vec2 q=vec2(r.x,r.y)/max(r.z,.2)+vec2(0.,hz);
  float ct=clamp(dot(normalize(-v),n),0.,1.),F=.03+.97*pow(1.-ct,4.);
  vec3 c=vec3(.0003,.0022,.0052)+vec3(.0,.0042,.0072)*max(0.,s.y+.05)*4.;
  c+=sky(q,.16+.3*smoothstep(0.,.5,dy))*F*1.25;
  /* 遠方看不清一個個的波，用平均的波面傾斜算出整條月光 */
  vec2 need=vec2((M.x-p.x)*.5,(M.y-hz-dy)*.5);float g=exp(-dot(need*need,vec2(1./.0022,1./.034)));float sp=pow(noise(vec2(w.x*10.,w.y*3.6)+T*.7),4.);
  c+=vec3(.78,.92,1.10)*g*(.018+.62*sp)*smoothstep(0.,.3,lost*2.4)*(1.-.8*word(vec2(p.x,2.*hz-p.y),.1).a);
  return c;}
vec3 under(vec2 p,float top){
  float d=max(0.,top-p.y);vec3 c=mix(vec3(.0006,.017,.050),vec3(.0001,.0012,.0050),smoothstep(0.,.9,d));
  vec2 o=p-vec2(M.x*.5,top+.5);float a=atan(o.x,-o.y);float ray=noise(vec2(a*5.+T*.05,T*.06))*noise(vec2(a*11.-T*.07,3.7));c+=vec3(.012,.085,.14)*smoothstep(.12,.6,ray)*exp(-d*2.6);
  vec2 g=(p+vec2(T*.004,T*.011))*R.y/9.;vec2 id=floor(g);float k=hash(id);if(k>.986)c+=vec3(.10,.22,.28)*exp(-dot(fract(g)-.5,fract(g)-.5)*30.)*.06*exp(-d*1.5);
  return c;}
void main(){
  vec2 p=vec2(gl_FragCoord.x-.5*R.x,gl_FragCoord.y)/R.y;
  float l=mix(-.14,1.34,dive)+.010*sin(p.x*7.+T*1.5)+.005*sin(p.x*17.-T*2.1)+.018*(noise(vec2(p.x*4.,T*.7))-.5);
  vec3 c;
  if(p.y>l){c=p.y>hz?sky(p,0.):sea(p);float e=p.y-l;c=mix(c,vec3(.02,.07,.11),exp(-e*120.)*step(.001,dive));}
  else{c=under(p,l);float e=l-p.y;c+=vec3(.10,.30,.42)*exp(-e*260.)+vec3(.0,.02,.04)*exp(-e*30.);}
  c*=1.-smoothstep(.70,1.,dive);
  gl_FragColor=vec4(film(c*1.9,gl_FragCoord.xy),1.);}`;
  /* 字母先畫在一張透明的畫布上，再當成立在海上的看板 */
  function title() {
    const c = document.createElement('canvas'), x = c.getContext('2d'), set = s => { x.font = `600 ${s}px "Tides Sans"`; if ('letterSpacing' in x) x.letterSpacing = -.036 * s + 'px'; x.fillStyle = '#fff' };
    c.width = 1024; c.height = 512; set(300); let m = x.measureText('Tides'); const s = 300 * 1012 / (m.actualBoundingBoxRight + m.actualBoundingBoxLeft); set(s); m = x.measureText('Tides'); const h = m.actualBoundingBoxAscent + 3;
    x.fillText('Tides', m.actualBoundingBoxLeft + 6, 512 - 1); return { c, h: h / 1024, fill: h / 512 };
  }
  let g, asp = .4, me; const pin = el.querySelector('.pin');
  me = Tides.scene(el, {
    live: true,
    async start() {
      g = Tides.stage(el, FRAG, { pixels: innerWidth > 900 ? 1.5e6 : 8.5e5 }); if (!g) return; g.onload = () => me.redraw();
      await document.fonts.load('600 260px "Tides Sans"', 'Tides').catch(() => { }); const t = title(); asp = t.h; g.set({ FILL: t.fill }).texture('title', t.c, { mip: true }); g.texture('moon', Tides.asset('moon.webp')).then(() => el.classList.add('lit'));
    },
    frame(p, t, dt) {
      if (!g) return;
      const a = pin.clientWidth / pin.clientHeight, tall = a < .9, wide = tall ? a * .86 : Math.min(a * .56, .95), high = wide * asp, hz = tall ? .47 : .40;
      const rise = ramp(p, .05, .55), dive = ramp(p, .5, 1), up = ramp(p, 0, .6);
      const r = tall ? a * .27 : .115, y = tall ? .775 : .845;
      g.set({ hz: hz + dive * .06, rise, dive, M: [tall ? a * .10 : a * .355, y + up * .02, r * (1 + up * .10)], B: [0, hz + dive * .06 - rise * high * 1.12, wide, high] }).draw(t, dt);
    }
  });
});
/* 一段話照唸的速度一句一句亮起來；數字從 0 數上來 */
Tides.add(() => {
  const p = document.querySelector('[data-say]'); if (!p) return;
  /* 以 <wbr> 為界切成一小句一小句，各包一個 span */
  const wrap = n => { [...n.childNodes].forEach(c => { if (c.nodeType === 3 && c.data.trim()) { const s = document.createElement('span'); s.textContent = c.data; c.replaceWith(s) } else if (c.nodeType === 1 && c.tagName !== 'WBR') wrap(c) }) }; wrap(p);
  const bits = [...p.querySelectorAll('span')]; let lit = -1;
  Tides.play(p, bits.length * .42, k => { const n = Math.ceil(k * bits.length); if (n === lit) return; lit = n; bits.forEach((b, i) => b.classList.toggle('on', i < n)); if (k === 1) p.closest('.band').querySelector('.down')?.classList.add('on') }, .35);
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; io.unobserve(e.target); const el = e.target, to = +el.dataset.count; if (Tides.still.matches || !to) return;
    const t0 = performance.now(), run = t => { const k = Tides.clamp((t - t0) / 1400), v = 1 - Math.pow(1 - k, 4); el.textContent = Math.round(to * v); if (k < 1) requestAnimationFrame(run) }; el.textContent = 0; requestAnimationFrame(run)
  }), { threshold: .6 });
  document.querySelectorAll('.home [data-count]').forEach(e => io.observe(e));
});
/* 七個重點：左右滑是瀏覽器原生的捲動。這裡只做四件事：圓點、上一張／下一張、看到的卡片動一次、沒有人動手時自己一張一張往下播 */
Tides.add(() => {
  const el = document.querySelector('.highlights'), row = el?.querySelector('.hl-row'); if (!row) return;
  const cards = [...row.children], dots = el.querySelector('.hl-dots'), [prev, next] = el.querySelectorAll('.hl-ctl button'), full = cards.map(() => false); let a = 0, b = 0;
  const paint = () => { dots.style.setProperty('--hl-a', a); dots.style.setProperty('--hl-n', b - a + 1); prev.setAttribute('aria-disabled', a === 0); next.setAttribute('aria-disabled', b === cards.length - 1) };
  /* 整張都看得到的卡片算「現在這一張」。寬螢幕一次看得到好幾張，白色的膠囊就蓋住好幾個圓點 */
  const io = new IntersectionObserver(es => { es.forEach(e => full[cards.indexOf(e.target)] = e.intersectionRatio > .95); const i = full.indexOf(true); if (i < 0) return; a = i; b = full.lastIndexOf(true); paint() }, { root: row, threshold: [.94, .97, 1] });
  /* 卡片在畫面上露出一半，圖才動，而且只動一次 */
  const once = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('hl-on'); once.unobserve(e.target) } }), { threshold: .5 });
  cards.forEach(c => { io.observe(c); once.observe(c) });
  let mine = 0; const go = i => { mine = performance.now() + 900; const c = cards[Tides.clamp(i, 0, cards.length - 1)]; row.scrollTo({ left: c.offsetLeft - cards[0].offsetLeft, behavior: Tides.still.matches ? 'auto' : 'smooth' }) };
  const auto = Tides.reel(row, el.querySelector('.hl-ctl'), 5.5, { name: '播放重點', tick: k => dots.style.setProperty('--hl-p', k.toFixed(3)), next() { if (b >= cards.length - 1) return false; go(a + 1) }, again: () => go(0) });
  prev.addEventListener('click', () => { auto.stop(); if (a > 0) go(a - 1) }); next.addEventListener('click', () => { auto.stop(); if (b < cards.length - 1) go(a + 1) }); paint();
  /* 手指、滾輪、鍵盤一動這一排，就停下來讓人自己看；只是往下滑經過的不算 */
  let hand = false; row.addEventListener('pointerdown', () => hand = true); row.addEventListener('wheel', e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) auto.stop() }, { passive: true }); row.addEventListener('scroll', () => { if (hand && performance.now() > mine) auto.stop() }, { passive: true }); row.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) auto.stop() });
});
/* 潮汐：從太空看月球怎麼把海水拉長。月球走到哪、地球轉了多少、鏡頭在哪裡，全部由進度 p 算出來。
   座標：地心是原點、長度以地球半徑為 1、z 軸指向北極，月球在 xy 平面上公轉。鏡頭從 −y 那一側往上抬到北極上空，
   所以畫面的上方就是 +y，自轉和公轉在畫面上都是逆時針。 */
Tides.add(() => {
  const el = document.querySelector('.tide'); if (!el) return;
  const { ramp, mix, clamp } = Tides, { cos, sin, hypot, sqrt, abs, min, max } = Math, rad = Math.PI / 180;
  const RO = 2.5, RM = .27;                                         /* 月球的軌道與半徑（示意，沒有照比例） */
  const DAY = 360 / 29.5, LUNAR = 24 * 360 / (360 - DAY);           /* 月球一天往前走幾度；臺灣再一次面對月球要幾小時（24 小時 50 分） */
  const START = 66, SUN = 90, ST = .46, K = .18, R0 = 1.137, BEND = .95;        /* 月球一開始的方位、太陽的方位、太陽和月球引潮力的比、水面起伏誇大多少、水面的平均高度、光進到水裡偏折多少 */

  const FRAG = `
uniform vec4 V,U;uniform vec3 A,L,M;uniform vec2 E,W,Q;uniform float spin,sun,ring,tail,seen;uniform sampler2D earth,moon;
const float TAU=6.28318531,RO=${RO.toFixed(3)},RM=${RM.toFixed(3)};
vec3 stars(vec3 d,float s){
  vec3 a=abs(d);vec2 u;float f;if(a.z>a.x&&a.z>a.y){u=d.xy/a.z;f=sign(d.z);}else if(a.x>a.y){u=d.yz/a.x;f=3.+sign(d.x)*.5;}else{u=d.xz/a.y;f=5.+sign(d.y)*.5;}
  u=u*30.+f*41.;vec2 i=floor(u);float k=hash(i);if(k<.86)return vec3(0.);
  vec2 o=vec2(hash(i+3.1),hash(i+7.7))*.8+.1;float z=length(u-i-o)/(30.*s);
  return mix(vec3(.72,.84,1.),vec3(1.,.96,.9),hash(i+1.7))*exp(-z*z)*pow((k-.86)/.14,4.)*(.8+.2*sin(T*1.1+k*900.));}
/* 地表。atan 有一條接縫，所以左、右兩半各取一次貼圖，接縫永遠落在用不到的那一半；越靠近極區，貼圖橫向擠得越密，要取細一點的一層。a 是「這裡是不是海」 */
vec4 ground(vec3 n){
  float z=clamp(n.z,-1.,1.),b=max(log2(sqrt(max(1e-4,1.-z*z))),-4.)-.5,v=asin(z)/3.14159265+.5;
  vec3 r=texture2D(earth,vec2((atan(n.y,n.x)-spin)/TAU+.5,v),b).rgb,l=texture2D(earth,vec2((atan(-n.y,-n.x)-spin)/TAU+1.,v),b).rgb,c=n.x>0.?r:l;
  float sea=smoothstep(.02,.09,c.b-c.r);c=pow(c,vec3(2.2));c*=1.-.5*c;return vec4(mix(vec3(dot(c,vec3(.3,.6,.1))),c,.82)*vec3(.94,.98,1.08),sea);}
void main(){
  vec2 q=gl_FragCoord.xy/R.y,p=(q-V.xy)/V.z;float px=1./(V.z*R.y);
  vec3 C=V.w*vec3(0.,-E.x,E.y),e=vec3(p.x,p.y*E.y+E.x,p.y*E.x-E.y),d=normalize(e);
  vec3 c=stars(d,px)*mix(.12,1.,max(smoothstep(Q.x,Q.x+.09,q.x),smoothstep(Q.y,Q.y+.05,q.y)));       /* 字幕後面的星星調暗，字才乾淨 */
  /* 月球的軌道：亮的一段拖在月球後面，看得出往哪個方向走 */
  if(e.z<0.){float t=-C.z/e.z;vec2 P=(C+e*t).xy;float r=length(P);vec2 n=P/r,g=vec2(n.x,-n.x*e.x*E.x/e.z+n.y*(E.y-e.y*E.x/e.z))*t*px;
    float w=abs(r-RO)/length(g);if(w<1.5){float a=mod(atan(M.y,M.x)-atan(P.y,P.x),TAU);c+=vec3(.50,.74,1.)*(1.-smoothstep(.45,1.5,w))*(ring*.10+.55*max(0.,exp(-a/tail)-.03));}}
  /* 太陽：只露出一點邊緣。導覽列是半透明的，底下太亮會變成一塊灰，所以光只留在導覽列（U.w 是它的下緣）下面 */
  if(sun>0.){float s=(distance(q,U.xy)-U.z)*900.;c+=sun*(1.-smoothstep(-4.,9.,(q.y-U.w)*900.))*(vec3(1.,.95,.88)*2.6*smoothstep(3.,-10.,s)+vec3(1.,.86,.70)*.50*exp(-max(s,0.)/10.)+vec3(.56,.72,1.)*.030*exp(-max(s,0.)/40.));}
  /* 月球 */
  vec3 m=M-C;float t=dot(m,d),h=length(m-d*t),aa=t*px;
  c+=vec3(.55,.74,1.)*.035*exp(-max(0.,h-RM)*6.5);
  if(h<RM+aa){vec3 n=(d*(t-sqrt(max(0.,RM*RM-h*h)))-m)/RM;vec2 u=vec2(n.x,n.y*E.y+n.z*E.x);float l=smoothstep(-.10,.66,dot(n,L));
    vec3 k=pow(texture2D(moon,u*.492+.5,-.6).rgb,vec3(2.2))*vec3(1.02,1.06,1.13)*(.018+1.45*l);c=mix(c,k,smoothstep(aa,-aa,h-RM));}
  /* 水面：一個橢球。先把座標縮放成單位球再求交點，h 小於 0 就是打到水面 */
  vec3 o=vec3(C.x*W.x+C.y*W.y,C.y*W.x-C.x*W.y,C.z)/A,k=vec3(d.x*W.x+d.y*W.y,d.y*W.x-d.x*W.y,d.z)/A;
  float a=dot(k,k),b=dot(o,k);h=dot(o,o)-1.-b*b/a;
  if(h>0.){float x=sqrt(1.+h)-1.,l=smoothstep(-.35,.8,dot(normalize(C-d*b/a),L));c+=vec3(.12,.40,.95)*(.34*exp(-x*62.)+.045*exp(-x*11.))*(.05+l);}
  t=(-b-sqrt(max(0.,-h*a)))/a;aa=2.4*t*px;
  if(h<aa){
    vec3 P=C+d*t,s=o+k*t,n=s/A;n=normalize(vec3(n.x*W.x-n.y*W.y,n.x*W.y+n.y*W.x,n.z));
    float day=smoothstep(-.32,.80,dot(n,L)),near=max(0.,dot(n,normalize(M)));
    /* 波紋。從南極把水面攤平成一張圖（球極投影），花紋到哪裡都不會被拉成長條 */
    vec2 w=P.xy/(length(P)+P.z)*9.;float n1=noise(w+T*.20)-.5,n2=noise(w*1.9-T*.26+9.)-.5,n3=noise(w*5.3+T*.5+31.)-.5;
    vec3 N=normalize(n+.075*vec3(n1+.6*n3,n2-.6*n3,.4*(n2-n1)));
    float F=pow(1.-clamp(dot(N,-d),0.,1.),3.3);
    /* 光在水面折一下，再看打到地球，還是直接穿過鼓起來的海水 */
    vec3 r=refract(d,N,${BEND});float bb=dot(P,r),hh=bb*bb-dot(P,P)+1.,on=bb<0.?smoothstep(0.,6.*px*t,hh):0.;
    vec3 kk=vec3(r.x*W.x+r.y*W.y,r.y*W.x-r.x*W.y,r.z)/A;float dep=-bb-sqrt(max(0.,hh)),len=mix(max(0.,-2.*dot(s,kk)/dot(kk,kk)),dep,on);
    vec3 G=normalize(P+r*dep);vec4 land=ground(G);
    /* 地球的邊緣壓暗，只穿過海水的地方亮一點：看得出裡面是一顆圓球，被拉長的是外面的海水 */
    vec3 col=mix(stars(r,px)*.5,land.rgb*(.014+1.45*smoothstep(-.10,.98,dot(G,L)))*mix(.3,1.,smoothstep(0.,.62,-dot(G,r)))*seen,on)*exp(-len*vec3(2.7,1.5,.5));
    col+=vec3(.010,.066,.190)*(1.-exp(-len*2.5))*(.035+day)*(1.9-.9*on);
    float sp=max(dot(N,normalize(L-d)),0.),sea=mix(1.,land.a,on);
    col+=vec3(.70,.86,1.)*day*(sea*.13*pow(sp,80.)+.012*pow(sp,9.));
    /* 水裡晃動的光網，越厚的地方越明顯：看得出那是水，不是玻璃 */
    float web=(1.-2.*abs(n2))*(1.-2.*abs(noise(w*2.3+vec2(n2,n1)*2.6+T*.17)-.5));web*=web;col+=vec3(.16,.46,.92)*web*web*(.08+.5*day)*(1.-exp(-len*2.2))*.42;
    col+=vec3(.20,.54,1.)*F*(.035+.60*day+.10*pow(near,4.));
    c=mix(c,col,smoothstep(aa,-aa*.2,h));
  }
  gl_FragColor=vec4(film(c*1.7,gl_FragCoord.xy),1.);}`;

  /* 一個（或一組）數值在捲動途中怎麼變：[進度, 值] 一組一組排，中間平滑地接起來 */
  const key = (p, ...k) => { let i = 0; while (i < k.length - 1 && p > k[i + 1][0]) i++; const [a, v] = k[i], n = k[i + 1]; if (!n) return v; const t = ramp(p, a, n[0]); return Array.isArray(v) ? v.map((x, j) => mix(x, n[1][j], t)) : mix(v, n[1], t) };

  let g;
  /* 進度 p 時的天體位置與水面形狀。run：最後一幕月球自己繼續往前走了幾度 */
  function sky(p, run) {
    /* 從第一次滿潮起，過了幾小時。每到滿潮、乾潮就慢下來，手指滑得快也看得到 */
    const N = 8 * Math.PI * 24 / LUNAR, slow = x => x - .75 * sin(N * x) / N, h = 24 * slow(clamp((p - .175) / .19)) / slow(1) + (LUNAR - 24) * ramp(p, .43, .50);
    run *= ramp(p, .94, .98);
    const moon = key(p, [.575, START + DAY * h / 24], [.655, 90], [.75, 90], [.825, 180], [.91, 180], [.985, 270]) + run;
    const az = key(p, [.02, START - 168], [.165, START]) + 15 * h + key(p, [.575, 0], [.67, 330], [.75, 330], [.84, 660], [.91, 660], [1, 960]) + run * 4;
    const a = ramp(p, .008, .07), b = ST * ramp(p, .59, .67); let e = key(p, [0, 50], [.075, 60], [.115, 61], [.19, 80], [.57, 82], [.66, 90], [.91, 90], [.985, 54]) * rad;
    if (!g) e = 90 * rad;                                                                           /* 簡圖只能從北極正上方看 */
    /* 月球與太陽兩組突起相加，仍是一個橢球：先求長軸方向 x 與強度 r，再換成三個半軸 */
    const X = a * cos(2 * moon * rad) + b * cos(2 * SUN * rad), Y = a * sin(2 * moon * rad) + b * sin(2 * SUN * rad), r = .75 * hypot(X, Y), x = Math.atan2(Y, X) / 2, m = (a + b) / 4;
    const l = key(p, [0, [-.66, -.13, .74]], [.19, [-.64, .34, .69]], [.57, [-.64, .34, .69]], [.66, [0, .84, .54]], [.91, [0, .84, .54]], [.985, [0, .72, .69]]), n = hypot(...l);
    return { p, h, moon, az, ce: cos(e), se: sin(e), x, A: [R0 + K * (m + r), R0 + K * (m - r), R0 - 2 * K * m], L: l.map(v => v / n), sun: ramp(p, .59, .67), ring: ramp(p, .91, .965) };
  }

  const pin = el.querySelector('.pin'), safe = el.querySelector('.safe'), hud = el.querySelector('.tide-hud'), beats = [...el.querySelectorAll('.beat')], at = beats.map(b => b.dataset.at.split(' ').map(Number));
  const G = Object.fromEntries([...hud.querySelectorAll('[data-g]')].map(e => [e.dataset.g, { e, t: [...e.querySelectorAll('text')], l: [...e.querySelectorAll('path')], c: [...e.querySelectorAll('circle')], on: null }]));
  const tag = el.querySelector('.tide-tag'), clock = el.querySelector('.tide-clock');

  /* 字幕以外空出來的那一塊，就是天體可以用的地方。字幕多高由瀏覽器排出來，所以量過才知道 */
  let W = 0, H = 0, BAR = 48, wide = false, big = 1, tops = [], left = 0, right = 0;
  function measure() { W = pin.clientWidth; H = pin.clientHeight; BAR = document.querySelector('.bar')?.offsetHeight || 48; wide = W >= 960 || W > H * 1.25; big = W >= 960 ? 1.15 : 1; tops = beats.map(b => b.offsetTop); left = beats[0].offsetLeft; right = max(...beats.map(b => b.offsetLeft + b.offsetWidth)) }
  function room({ p, sun }) {
    const top = BAR + 16 + 32 * sun, cap = key(p, ...beats.flatMap((b, i) => [[at[i][0], tops[i]], [at[i][1], tops[i]]])), low = wide ? safe.clientHeight - (H > 480 ? 66 : 30) : cap - 14;      /* 寬螢幕下面正中間有控制列 */
    return { x0: wide ? right + 24 : 8, x1: W - (wide ? 36 : 8), y0: wide ? top + 12 : top, y1: low, cap };
  }

  /* 取景：水面、月球（最後一幕是整條軌道）剛好放進那一塊。鏡頭的焦距固定，用前進、後退來改大小，星星才不會跟著脹縮 */
  function frameUp(s) {
    const { ce, se, A } = s, cx = cos(s.x), sx = sin(s.x), f = H * (wide ? 1.55 : 1.15), r = room(s), q = 1.012;
    /* 橢球投影在畫面上仍是橢圓，S 是它的 2×2 矩陣 */
    const S = [0, 0, 0]; [[cx * A[0], sx * se * A[0]], [-sx * A[1], cx * se * A[1]], [0, ce * A[2]]].forEach(([x, y]) => { S[0] += x * x; S[1] += x * y; S[2] += y * y });
    const det = S[0] * S[2] - S[1] * S[1], rim = (x, y) => q / sqrt((S[2] * x * x - 2 * S[1] * x * y + S[0] * y * y) / det), hi = q * A[0] * s.sun * (1 - s.ring);
    /* 標籤排在水面外圍，左、右、上、下各要留幾像素 */
    const edge = key(s.p, [.12, [15, 17, 8, 24]], [.165, [62, 62, 54, 54]], [.57, [62, 62, 54, 54]], [.62, [46, 12, 10, 30]], [.75, [46, 12, 10, 30]], [.80, [12, 12, 16, 36]], [.91, [12, 12, 16, 36]], [.95, [6, 6, 28, 32]]).map(x => x * big);
    let D = 8, u = 100, b; const skirt = ([a, b, c, d]) => [a - edge[0] / u, b + edge[1] / u, c - edge[3] / u, d + edge[2] / u], to = (x, y, z = 0) => { const k = D / (D + y * ce - z * se); return [x * k, (y * se + z * ce) * k, k] }, orb = a => to(RO * cos(a * rad), RO * sin(a * rad));
    for (let n = 0; n < 4; n++) {
      const add = (b, x, y, r = 0) => [min(b[0], x - r), max(b[1], x + r), min(b[2], y - r), max(b[3], y + r)], w = max(hi, q * sqrt(S[0])), h = max(hi, q * sqrt(S[2])), [mx, my, mk] = orb(s.moon); b = add(skirt([-w, w, -h, h]), mx, my, RM * mk + 6 / u);
      if (s.ring) { let all = [-w, w, -h, h]; for (let i = 0; i < 360; i += 15) { const [x, y, k] = orb(i); all = add(all, x, y, RM * k) } all = skirt(all); b = b.map((v, i) => mix(v, all[i], s.ring)) }
      const sw = (r.x1 - r.x0) / (b[1] - b[0]), sh = (r.y1 - r.y0) / (b[3] - b[2]); u = Math.pow(Math.pow(sw, -12) + Math.pow(sh, -12), -1 / 12); D = f / u;
    }
    const ox = (r.x0 + r.x1 - u * (b[0] + b[1])) / 2, oy = (r.y0 + r.y1 + u * (b[2] + b[3])) / 2;
    return { u, ox, oy, f, D, cap: r.cap, k: (x, y) => orb(Math.atan2(y, x) / rad)[2], at(x, y, z) { const [a, b] = to(x, y, z); return [ox + a * u, oy - b * u] }, rim: (x, y) => u * rim(x, y) };
  }

  /* 光在水面會轉彎，隔著水看到的臺灣，不在直線投影的位置上。照著色器的算法把視線走一遍，試幾次就找得到它在畫面上的哪裡 */
  function through(s, v, goal) {
    const { ce, se, A } = s, c = cos(s.x), n = sin(s.x), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], go = (a, b, t) => a.map((x, i) => x + b[i] * t), unit = a => { const l = hypot(...a); return a.map(x => x / l) };
    const local = ([x, y, z]) => [(x * c + y * n) / A[0], (y * c - x * n) / A[1], z / A[2]], C = [0, -v.D * ce, v.D * se], to = v.at(...goal); let [X, Y] = to;
    for (let i = 0; i < 5; i++) {
      const p = (X - v.ox) / v.f, q = (v.oy - Y) / v.f, d = unit([p, q * se + ce, q * ce - se]), o = local(C), k = local(d), a = dot(k, k), b = dot(o, k), h = b * b - a * (dot(o, o) - 1); if (h < 0) break;
      const P = go(C, d, (-b - sqrt(h)) / a), l = local(P), g = [l[0] / A[0], l[1] / A[1], l[2] / A[2]], N = unit([g[0] * c - g[1] * n, g[0] * n + g[1] * c, g[2]]), m = dot(N, d), r = go(d.map(x => x * BEND), N, -(BEND * m + sqrt(1 - BEND * BEND * (1 - m * m))));
      const e = dot(P, r), f = e * e - dot(P, P) + 1; if (f < 0) break; const at = v.at(...go(P, r, -e - sqrt(f))); X += to[0] - at[0]; Y += to[1] - at[1];
    }
    return [X, Y];
  }

  /* 沒有 WebGL：同一套數字改推動 SVG 簡圖 */
  const still = el.querySelector('.still'), F = Object.fromEntries([...still.querySelectorAll('[data-f]')].map(e => [e.dataset.f, e]));
  function flat(s, v) {
    const n = x => x.toFixed(3), turn = a => `rotate(${n(-a)})`, a = Math.atan2(s.L[1], s.L[0]), x = RO * cos(s.moon * rad), y = RO * sin(s.moon * rad), big = [1.012 * s.A[0], 1.012 * s.A[1]];
    still.setAttribute('viewBox', `0 0 ${W} ${H}`); F.all.setAttribute('transform', `translate(${n(v.ox)} ${n(v.oy)}) scale(${n(v.u)})`); F.moon.setAttribute('transform', `translate(${n(x)} ${n(-y)})`); F.land.setAttribute('transform', turn(s.az - 121) + ' scale(.005)');
    [F.sea, F.top].forEach(g => { g.setAttribute('transform', turn(s.x / rad)); const e = [...g.children]; e.forEach((c, i) => { const k = e.length > 1 && !i ? 1.16 : 1; c.setAttribute('rx', n(big[0] * k)); c.setAttribute('ry', n(big[1] * k)) }) });
    F.dark.setAttribute('transform', turn(a / rad)); F.dim.setAttribute('cx', n(x * cos(a) + y * sin(a))); F.dim.setAttribute('cy', n(x * sin(a) - y * cos(a)));
    F.sun.setAttribute('cx', n(v.ox)); F.sun.setAttribute('cy', BAR); F.sun.setAttribute('rx', n(max(W * .45, 260))); F.sun.setAttribute('opacity', n(s.sun)); F.orbit.setAttribute('opacity', n(.5 * s.ring));
  }

  /* ---------- 疊在畫面上的標籤與細線 ---------- */
  const fade = (p, a, b, c, d) => ramp(p, a, b) * (1 - ramp(p, c, d));
  const show = (k, v) => { const x = G[k]; v = +v.toFixed(3); if (x.on !== v) { x.on = v; x.e.style.opacity = v; x.e.style.display = v ? '' : 'none' } return v > 0 };
  const set = (e, o) => { for (const k in o) e.setAttribute(k, typeof o[k] === 'number' ? o[k].toFixed(1) : o[k]) }, say = (e, t) => { if (e.textContent !== t) e.textContent = t };
  const pol = (v, r, a) => v.at(r * cos(a * rad), r * sin(a * rad)), line = pts => 'M' + pts.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L'), arc = (v, r, a, b) => Array.from({ length: 13 }, (_, i) => pol(v, r, a + (b - a) * i / 12));
  const level = (s, a) => { const t = a * rad - s.x; return 1 / hypot(cos(t) / s.A[0], sin(t) / s.A[1]) };          /* 赤道上，方位 a 的水面有多高 */
  function paint(s, v) {
    const p = s.p, m = s.moon; let nx = cos(m * rad), ny = sin(m * rad) * s.se; const n = hypot(nx, ny); nx /= n; ny /= n;       /* (nx, ny)：畫面上，從地球指向月球的方向 */
    if (show('side', fade(p, .045, .075, .115, .145))) [[nx, ny], [-nx, -ny], [-ny, nx], [ny, -nx]].forEach(([x, y], i) => {
      if (!i) { const c = pol(v, RO, m), gap = hypot(c[0] - v.ox, c[1] - v.oy) - RM * v.u - v.rim(x, y), t = Math.atan2(y, x) + .55 * clamp((58 - gap) / 30); x = cos(t); y = sin(t) }       /* 小螢幕上月球離水面很近，靠月球的標籤就往旁邊讓 */
      const r = v.rim(x, y) + (13 + 15 * abs(x) + 7 * abs(y)) * big; set(G.side.t[i], { x: v.ox + x * r, y: v.oy - y * r }) });
    /* 臺灣：點浮在水面上，一條細線連到地面，線有多長就是水有多深 */
    const on = fade(p, .145, .175, .565, .59); tag.style.opacity = clock.style.opacity = on.toFixed(3);
    if (show('tw', on)) {
      const f = 23.5 * rad, a = s.az * rad, d = [cos(f) * cos(a), cos(f) * sin(a), sin(f)], w = 1 / hypot(cos(f) * cos(a - s.x) / s.A[0], cos(f) * sin(a - s.x) / s.A[1], sin(f) / s.A[2]);
      const g0 = g ? through(s, v, d) : v.at(...d), g1 = v.at(...d.map(q => q * w)), out = (x, y, t) => { const a = cos(t), b = sin(t), r = 15 + (22 * abs(a) + 19 * abs(b)) * big * big; return [x + a * r, y - b * r] };
      /* 名牌跟著臺灣轉；第三幕停在月球那條線旁邊，等臺灣轉過來，才不會蓋住 12° */
      const k = ramp(p, .335, .375), r = v.rim(nx, ny), t = out(g1[0], g1[1], Math.atan2(v.oy - g1[1], g1[0] - v.ox)), t2 = out(v.ox + nx * r, v.oy - ny * r, Math.atan2(ny, nx) + .8);
      set(G.tw.l[0], { d: line([g0, g1]) }); G.tw.c.forEach(c => set(c, { cx: g1[0], cy: g1[1] })); tag.style.transform = `translate3d(${mix(t[0], t2[0], k).toFixed(1)}px,${mix(t[1], t2[1], k).toFixed(1)}px,0) translate(-50%,-50%)`;
      const q = ((s.az - m) % 180 + 180) % 180, mm = Math.floor(s.h * 60 + 1e-6); say(tag.lastElementChild, q < 8 || q > 172 ? '滿潮' : abs(q - 90) < 8 ? '乾潮' : q < 90 ? '退潮' : '漲潮');
      say(clock.lastElementChild, `${Math.floor(mm / 60)} 小時 ${String(mm % 60).padStart(2, '0')} 分`); clock.style.transform = `translate3d(${left}px,${BAR + (W >= 960 ? 60 : 16)}px,0)`;
    }
    /* 月球一天走過的 12°：虛線是昨天的位置 */
    if (show('lag', fade(p, .375, .42, .565, .59))) {
      const r0 = level(s, m) + .09, r1 = RO - RM - .05, k = G.lag, o = pol(v, RO, START), q = pol(v, mix(r0, r1, .58), (START + m) / 2); set(k.l[0], { d: line([...arc(v, r1, START, m), ...arc(v, r0, m, START)]) + 'Z' });
      set(k.l[1], { d: line([pol(v, r0, m), pol(v, r1, m)]) }); set(k.l[2], { d: line([pol(v, r0, START), pol(v, r1, START)]) }); set(k.c[0], { cx: o[0], cy: o[1], r: RM * v.u * v.k(cos(START * rad), sin(START * rad)) }); set(k.t[0], { x: q[0], y: q[1] });
    }
    /* 大潮、小潮：虛線圈是滿潮時水面到的高度，和乾潮那一側水面的距離，就是潮差 */
    const duo = fade(p, .645, .68, .895, .92);
    if (show('range', duo)) {
      const k = G.range, hi = v.rim(cos(s.x), sin(s.x)), t = s.x + (cos(s.x - (m + 180) * rad) > 0 ? -1 : 1) * Math.PI / 2, x = cos(t), y = sin(t), lo = v.rim(x, y); set(k.c[0], { cx: v.ox, cy: v.oy, r: hi });
      const o = (1 - ramp(p, .75, .775)).toFixed(3), w = hi + (10 + 15 * abs(y) + 8 * abs(x)) * big; [[-y, x, w], [-x, -y, (lo + hi) / 2]].forEach(([x, y, r], i) => { const e = k.t[i + 1]; set(e, { x: v.ox + x * r, y: v.oy - y * r }); e.style.opacity = o });
      /* 乾潮寫在水面和虛線圈之間；小手機上那條縫放不下橫排的兩個字，就改成直排 */
      [...k.t[2].children].forEach((e, i) => hi - lo < 40 * big ? set(e, { x: v.ox - x * (lo + hi) / 2, dy: i ? '1.12em' : '-.56em' }) : ['x', 'dy'].forEach(n => e.removeAttribute(n)));
      set(k.l[0], { d: line([[v.ox + x * lo, v.oy - y * lo], [v.ox + x * hi, v.oy - y * hi]]) }); const r = hi + (9 + 14 * abs(x) + 8 * abs(y)) * big; set(k.t[0], { x: v.ox + x * r, y: v.oy - y * r });
    }
    if (show('axis', duo)) {
      /* 從地球指向太陽的線，遇到月球就斷開 */
      const k = G.axis, r0 = v.rim(0, 1) / v.u + .1, dx = RO * cos(m * rad), y = RO * sin(m * rad), c = sqrt(max(0, (RM + .09) ** 2 - dx * dx)), top = [v.ox, BAR + 26];
      set(k.l[0], { d: c ? line([pol(v, r0, 90), pol(v, y - c, 90)]) + line([pol(v, y + c, 90), top]) : line([pol(v, r0, 90), top]) }); set(k.l[1], { d: line([pol(v, level(s, m) + .1, m), pol(v, RO - RM - .09, m)]) }); set(k.t[0], { x: v.ox + 28 * big, y: BAR + 34 });
    }
    if (show('phase', duo * clamp((abs(m - 135) - 22) / 14))) { const q = pol(v, RO, m), x = -sin(m * rad), y = cos(m * rad), r = RM * v.u + (11 + 15 * abs(x) + 8 * abs(y)) * big; say(G.phase.t[0], m < 135 ? '朔' : '上弦'); set(G.phase.t[0], { x: q[0] + x * r, y: q[1] - y * r }) }
    /* 最後一幕：四個月相各在哪裡、是大潮還是小潮。月球走到附近時亮起來 */
    if (show('month', ramp(p, .955, .985))) [90, 180, 270, 360].forEach((a, i) => {
      /* 朔、望寫在軌道外面，一行；上弦、下弦寫在軌道裡面，兩行（軌道太小就移到外面） */
      const q = pol(v, RO, a), r = RM * v.u, h = i % 2, out = v.u * .93 < 42 ? -1 : 1, x = q[0] - h * (i - 2) * out * (r + 29 * big), y = q[1] + (1 - h) * (i - 1) * (r + 16 * big), near = abs(((m - a) % 360 + 540) % 360 - 180), o = (.68 + .32 * ramp(near, 48, 18)).toFixed(2);
      [0, 4].forEach((j, n) => { const e = G.month.t[i + j], d = n ? 1 : -1; set(e, { x: x + (1 - h) * d * (n ? 14 : 18) * big, y: y + h * d * 9 * big }); e.style.opacity = o });
    });
  }

  let seen = 0, lit = false, run = 0; const me = Tides.scene(el, {
    live: true,
    start() {
      document.fonts.ready.then(() => { W = 0; me.redraw() });
      g = Tides.stage(el, FRAG, { pixels: innerWidth > 900 ? 1.6e6 : 1.1e6 }); if (!g) return; g.onload = () => me.redraw();
      g.texture('earth', Tides.asset('earth.webp'), { mip: true, wrap: true }).then(() => { lit = true; me.redraw() });
      /* 月面照片先縮成 256 見方：這裡的月亮很小，直接取樣大圖會閃 */
      const i = new Image(); i.onload = () => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 256; x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, 256, 256); g.texture('moon', c, { mip: true }) }; i.src = Tides.asset('moon.webp');
    },
    frame(p, t, dt) {
      if (pin.clientWidth !== W || pin.clientHeight !== H) measure();
      /* 播到最後，月球自己慢慢繞下去；往回拖就倒回來 */
      if (p < .94) run = 0; else if (!Tides.still.matches) run += dt * 16 * ramp(p, .97, 1);
      if (lit) seen = Tides.still.matches ? 1 : min(1, seen + dt * 1.4);
      const s = sky(p, run % 360), v = frameUp(s), r = max(W * 1.15, 520), M = [RO * cos(s.moon * rad), RO * sin(s.moon * rad), 0]; paint(s, v); if (!g) return flat(s, v);
      g.set({ V: [v.ox / H, 1 - v.oy / H, v.f / H, v.D], E: [s.ce, s.se], Q: [wide ? right / H : 9, 1 - v.cap / H], W: [cos(s.x), sin(s.x)], A: s.A, L: s.L, M, U: [v.ox / H, 1 + (r - BAR - mix(-30, 13, s.sun)) / H, r / H, 1 - BAR / H], spin: ((s.az - 121) % 360) * rad, sun: s.sun, ring: s.ring, tail: key(p, [.37, .5], [.41, .16], [.57, .16], [.65, .5]), seen }).draw(t, dt);
    }
  });
});
/* 下潛：鏡頭從月光照著的海面，一路沉到 2,000 公尺。進度就是深度，水色、光柱、粒子、深度計、水溫和剖面圖全部由深度算出來。
   水是一段著色器；數字和曲線是一般的元素與 SVG，疊在上面，字才清楚。 */
Tides.add(() => {
  const el = document.querySelector('.dive'); if (!el) return;
  const { ramp, mix, clamp, still } = Tides, $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)];

  /* ---------- 海溫剖面：和 src/figs/temp.py 的 profile() 同一個模型、同一組數字，曲線才會和第 4 節的圖一樣 ---------- */
  const LAT = [0, 10, 20, 30, 40, 50, 60, 70], AUG = [27, 28.5, 27.8, 26.4, 22.6, 13.5, 10.9, 5.2], WIND = [[5, 6.8, 7.6, 8.2, 10.2, 11.2, 10.8, 9], [5, 6.2, 6.8, 6.2, 6.6, 7.4, 7.2, 6.4]],
    DEP = [0, 50, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000],
    BASE = [[27.8, 27, 24.5, 19, 14.5, 11.3, 9.4, 8, 6.9, 5.4, 4.5, 3, 2.3, 1.7], [27.1, 26.6, 24.3, 19.5, 15.2, 11.2, 9.2, 7.8, 6.8, 5.3, 4.5, 3, 2.3, 1.7], [24.5, 24.4, 23.2, 21.4, 19.2, 15.2, 12, 9.4, 7.6, 5.5, 4.4, 3, 2.3, 1.7], [19.1, 19.1, 19, 18.4, 17.4, 15.4, 13.2, 11, 9, 6.2, 4.6, 3, 2.3, 1.7],
      [11.6, 11.6, 11.6, 11.4, 11, 10, 8.9, 7.8, 6.8, 5.2, 4.2, 2.9, 2.2, 1.7], [5.1, 5.1, 5.1, 5.1, 5, 4.9, 4.7, 4.4, 4.1, 3.6, 3.2, 2.6, 2.1, 1.6], [2.4, 2.4, 2.4, 2.5, 2.6, 2.8, 2.9, 2.9, 2.8, 2.6, 2.4, 2.1, 1.8, 1.4], [-.2, -.2, -.1, 0, .2, .5, .6, .6, .5, .3, .1, -.2, -.4, -.6]];
  const rho = (t, s = 35) => 999.842594 + 6.793952e-2 * t - 9.095290e-3 * t ** 2 + 1.001685e-4 * t ** 3 - 1.120083e-6 * t ** 4 + 6.536332e-9 * t ** 5
    + s * (.824493 - 4.0899e-3 * t + 7.6438e-5 * t ** 2 - 8.2467e-7 * t ** 3 + 5.3875e-9 * t ** 4) + s ** 1.5 * (-5.72466e-3 + 1.0227e-4 * t - 1.6546e-6 * t ** 2) + 4.8314e-4 * s * s;
  const line = (x, X, Y) => { let i = 1; while (i < X.length - 1 && x > X[i]) i++; return mix(Y[i - 1], Y[i], clamp((x - X[i - 1]) / (X[i] - X[i - 1]))) };
  /* 單調三次內插：平滑，又不會多出假的起伏。剖面和「捲到哪裡沉多深」都用它 */
  const pchip = (X, Y) => {
    const h = X.slice(1).map((v, i) => v - X[i]), d = h.map((w, i) => (Y[i + 1] - Y[i]) / w), m = [d[0], ...d.slice(1).map((b, i) => d[i] * b <= 0 ? 0 : 2 * d[i] * b / (d[i] + b)), d[d.length - 1]];
    return x => { let i = 0; while (i < h.length - 1 && x > X[i + 1]) i++; const t = clamp((x - X[i]) / h[i]); return Y[i] * (1 + 2 * t) * (1 - t) ** 2 + Y[i + 1] * t * t * (3 - 2 * t) + h[i] * (m[i] * t * (1 - t) ** 2 - m[i + 1] * t * t * (1 - t)) };
  };
  const DZ = 5, Z = Array.from({ length: 401 }, (_, i) => i * DZ);
  /* 風的動能把輕的暖水往下攪，攪到能量用完，那裡就是混合層底 */
  function stir(t, e) {
    let a = 0, b = 0, pe = 0, sum = 0;
    if (e) for (let k = 0; k < Z.length; k++) { const r = rho(t[k]), was = pe; a += r * DZ; b += r * DZ * (Z[k] + DZ / 2); pe = 9.81 * (b - a * (Z[k] + DZ) / 2); if (pe >= e && k) { const m = sum / k; return [Z[k] + clamp((e - was) / (pe - was || 1)) * DZ, t.map((v, i) => i < k ? m : v)] } sum += t[k] }
    return [0, t];
  }
  /* 前後取平均：線的轉折才不會像一級階梯。混合層底附近只取前後 15 公尺，深處取 45 公尺 */
  const blur = (t, n) => t.map((_, i) => { let s = 0; for (let j = -n; j <= n; j++) s += (n + 1 - Math.abs(j)) * t[clamp(i + j, 0, t.length - 1)]; return s / (n + 1) ** 2 });
  function water(lat, summer, wind = 1) {
    const i = Math.min(6, Math.floor(lat / 10)), f = lat / 10 - i, deep = Z.map(pchip(DEP, BASE[i].map((v, j) => mix(v, BASE[i + 1][j], f)))), u = line(lat, LAT, WIND[+summer]), sun = a => deep.map((v, k) => v + a * Math.exp(-Z[k] / 28)); let a = 0;
    if (summer) { const want = line(lat, LAT, AUG); a = want - deep[0]; for (let n = 0; n < 12; n++) a += want - stir(sun(a), 9 * u ** 3)[1][0] }      /* 夏季表面多一層曬熱的水 */
    const [h, t] = stir(sun(a), 9 * (u * wind) ** 3), near = blur(t, 3), far = blur(t, 9); return { h, on: h ? 1 : 0, t: near.map((v, i) => mix(v, far[i], ramp(Z[i], h + 15, h + 130))) };
  }

  /* ---------- 捲到哪裡、沉到多深：讀字幕的時候慢，字幕之間快 ---------- */
  const DEEP = 2000, LID = 1000, sink = pchip([0, .10, .165, .305, .36, .51, .565, .67, .70, 1], [1.5, 5, 22, 112, 290, 740, 1150, 1760, DEEP, DEEP]);
  const key = (x, ...k) => { let i = 0; while (i < k.length - 2 && x > k[i + 1][0]) i++; const [a, v] = k[i], [b, w] = k[i + 1], t = clamp((x - a) / (b - a)); return Array.isArray(v) ? v.map((q, j) => mix(q, w[j], t)) : mix(v, w, t) };

  /* ---------- 水 ---------- */
  const FRAG = `
uniform vec4 A,B,M,Q;uniform vec3 C0,C1;
/* A：仰角、離海面多遠、沉過的路、拖影　B：海面、光柱、粒子、深海微光的亮度　M：月光在水裡的方向、焦距　Q：上緣（正）或下緣（負）有多黑、溫度交界離鏡頭多高、多明顯、微光到哪裡為止 */
/* 波面的傾斜：十二道不同方向的波疊起來，一道尖的朝上、一道尖的朝下，閃光才會碎。越遠的地方，細的波越看不見 */
vec2 swell(vec2 P,float fp){
  vec2 s=vec2(0.);float f=2.3,a=1.,an=.7;
  for(int i=0;i<12;i++){vec2 d=vec2(cos(an),sin(an));float ph=dot(d,P)*f+T*.9*sqrt(f)+float(i)*2.3,q=mix(.42,exp((mod(float(i),2.)*2.-1.)*sin(ph)-1.),.8)*cos(ph);
    s+=d*q*a*f/(1.+pow(f*fp*1.2,2.));P-=d*q*a*.16;f*=1.42;a*=.69;an+=2.399;}
  return s*.085;}
vec3 night(vec3 r,vec3 L){float m=max(0.,dot(r,L));return vec3(.0010,.017,.032)*(.25+.75*r.y)+vec3(.016,.22,.37)*.36*pow(m,6.)+vec3(.15,.62,.84)*.74*pow(m,30.)+vec3(1.,1.04,1.06)*18.*pow(m,900.);}
/* 懸浮的細屑：每一格最多一粒，大小、亮度、形狀都不一樣 */
float snow(vec2 p,float n,float par,float r,float few){
  vec2 g=vec2(p.x+.010*sin(T*.13+par*9.),p.y-A.z*par)*n,i=floor(g);float h=hash(i+par*31.7);if(h<few)return 0.;
  vec2 o=vec2(hash(i+7.1),hash(i+3.7))*.56+.22+.07*vec2(sin(T*.21+h*40.),cos(T*.17+h*70.)),z=(g-i-o)/n;
  float k=hash(i+11.3),w=r*(.5+k*k),an=k*37.,st=1.+min(A.w*par/w,.2/(n*w));vec2 e=vec2(cos(an),sin(an));z.y/=st;z=vec2(dot(z,e),dot(z,vec2(-e.y,e.x))*1.5);return exp(-dot(z,z)/(w*w))*(.2+.8*h*k)/sqrt(st);}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float c0=cos(A.x),s0=sin(A.x),f=M.w;
  vec3 v=normalize(vec3(p.x,p.y*c0+f*s0,f*c0-p.y*s0));
  float g=max(0.,dot(v,M.xyz)),k=smoothstep(-.60,.95,v.y+.12*g);
  float mist=noise(vec2(p.x*1.6+A.z*.05+3.,p.y*2.2-A.z*.5+T*.02))*.6+noise(vec2(p.x*4.1-T*.02,p.y*5.3-A.z*.9))*.4;
  vec3 w=mix(C1,C0,k*k)*(.72+.56*mist);w+=C0*(1.5*pow(g,9.)+1.6*pow(g,40.))*min(1.,B.x+.6*B.y);vec3 c=w;
  /* 海面的背面：光線穿出水面時會偏折，太斜就穿不出去，只映出底下的黑 */
  if(B.x>.002&&v.y>.03){
    float t=A.y/v.y;vec2 P=v.xz*t,s=swell(P,t*t/(A.y*f*R.y)*2.);vec3 N=normalize(vec3(-s.x,1.,-s.y)),L=normalize(vec3(M.x*1.333,sqrt(max(.05,1.-1.777*(M.x*M.x+M.z*M.z))),M.z*1.333)),a=C1*.6+C0*.16*clamp(.5+s.y*2.4,0.,1.);
    float ci=dot(v,N),q=1.-1.777*(1.-ci*ci);
    if(q>0.){float r=sqrt(q),F=.02+.98*pow(1.-r,5.);a=mix(night(1.333*v+(r-1.333*ci)*N,L),a,F);}
    c=mix(w,a,exp(-t*.23)*1.15*B.x);
  }
  /* 光柱：都指向月光來的方向 */
  if(B.y>.002){
    float z=M.z*c0+M.y*s0;vec2 m=f*vec2(M.x,M.y*c0-M.z*s0)/max(z,.08),o=p-m;float an=atan(o.x,-o.y),r=length(o);
    float ray=noise(vec2(an*9.+T*.03,A.z*.35+T*.05))*(.25+.75*noise(vec2(an*43.-T*.08,r*1.1+A.z*.6)))*(.4+.6*noise(vec2(an*17.+T*.05,7.-r*.9)));ray=smoothstep(.08,.70,ray);
    c+=(C0*1.7+vec3(.0,.010,.016))*ray*B.y*exp(-r*1.35)*smoothstep(.0,.34,r)*1.7;
  }
  /* 斜溫層的頂：細屑積在輕、重兩種水的交界上，像一層薄霧。沉過去時由下往上掃過畫面，之後像蓋子一樣留在頭上 */
  if(Q.z>.002){float y=v.y,a=abs(y)+.025,s=Q.y/(y<0.?-a:a),n=noise(v.xz*s*1.3+vec2(T*.02,3.))*.6+noise(v.xz*s*3.7-T*.03)*.4;
    c+=(C0*2.6+vec3(.0,.006,.012))*min(1.,.20/a)*exp(-max(s,0.)*.75)*smoothstep(-.22,.22,Q.y*sign(y))*(.35+1.1*n)*Q.z;}
  /* 細屑：三層，遠近不同，往上走的快慢也不同；偶爾一粒離鏡頭很近，糊成一團 */
  if(B.z>.002)c+=(vec3(.52,.80,.95)*(snow(p,8.,1.,.0026,.62)*.30+snow(p+3.3,15.,.6,.0015,.50)*.30+snow(p+7.7,29.,.34,.0010,.45)*.22)+vec3(.30,.62,.80)*snow(p+1.9,2.6,1.6,.017,.72)*.035)*B.z*(.3+.7*k);
  /* 深海裡偶爾一點藍綠色的微光。只在圖旁邊的水裡，才不會被看成圖上的點 */
  if(B.w>.002&&p.x<Q.w){vec2 q=(p-vec2(0.,A.z*.5))*4.,i=floor(q);float h=hash(i+91.7);if(h>.80){vec2 o=q-i-.25-.5*vec2(hash(i+2.2),hash(i+5.5));float d=dot(o,o),b=pow(max(0.,sin(T*.35+h*200.)),6.);c+=vec3(.10,.80,.72)*(exp(-d*5200.)*.55+exp(-d*320.)*.035)*b*B.w;}}
  c*=1.-max(Q.x,0.)*smoothstep(.20,.5,p.y)-max(-Q.x,0.)*smoothstep(-.08,-.49,p.y);      /* 上接黑色的太空，下接黑色的下一段，邊緣都收到全黑 */
  gl_FragColor=vec4(film(c,gl_FragCoord.xy),1.);}`;

  /* ---------- 版面。字幕多高由瀏覽器排出來，所以量過才知道圖可以用哪一塊 ---------- */
  const pin = $('.pin'), safe = $('.safe'), art = $('.dive-chart'), gauge = $('.dive-gauge'), tabs = $('.dive-tabs'), beats = $$('.beat'), F = {}; $$('[data-f]').forEach(e => (F[e.dataset.f] ??= []).push(e));
  const heat = [...art.querySelectorAll('#dive-heat stop')].map(s => [s.getAttribute('offset') * 30, s.getAttribute('stop-color').match(/\w\w/g).map(x => parseInt(x, 16))]), grad = $('#dive-heat'), clip = $$('clipPath rect'), read = F.dot[0].firstElementChild, orb = $('#dive-orb'), ticks = $$('[data-t],[data-z]').map(e => ({ e, t: e.dataset.t && +e.dataset.t, z: e.dataset.z && +e.dataset.z }));
  const tint = t => { const c = key(t, ...heat); return `rgb(${c.map(Math.round)})` }, set = (e, o) => { for (const k in o) { const v = typeof o[k] === 'number' ? o[k].toFixed(2) : o[k]; if (e.getAttribute(k) !== v) e.setAttribute(k, v) } }, say = (e, t) => { if (e.textContent !== t) e.textContent = t };
  let W = 0, H = 0, big = 1, wide = false, G;
  function measure() {
    W = pin.clientWidth; H = safe.clientHeight; wide = matchMedia('(min-aspect-ratio:11/10) and (min-width:40rem)').matches; big = W >= 960 ? 1.3 : 1;
    const l = gauge.offsetLeft, r = l + gauge.offsetWidth, bar = document.querySelector('.bar')?.offsetHeight || 48, gap = clamp(H * .038, 26, 38), top = b => b.offsetTop - gap, low = H - clamp(H * .08, 20, 72), y0 = gauge.offsetTop + gauge.offsetHeight + 32 * big, y1 = bar + clamp(H * .05, 34, 60) * (wide ? 1.1 : 1);
    G = { x0: l + 44 * big, x1: r - 65 * big, r, A: [y0, wide ? low : Math.min(...beats.slice(1, 4).map(top))], B: [y1, wide ? low : top(beats[4])], C: [y1, wide ? low : top(beats[5])] }; set(art, { viewBox: `0 0 ${W} ${H}` }); set(grad, { x1: G.x0, x2: G.x1 });
  }

  /* ---------- 剖面圖 ---------- */
  const note = $('.dive-note'), NOTE = [note.textContent, note.dataset.other];      /* 出處跟著字幕出現：字幕滑進來的時候先讓開，才不會疊在一起 */
  let base, kinds, cur, from, go = 1, pick = 0; const LIST = Z.map((_, i) => i).filter(i => i <= 80 ? i % 2 === 0 : i % 8 === 0), path = (t, X, Y) => 'M' + LIST.map(i => X(t[i]).toFixed(1) + ' ' + Y(Z[i]).toFixed(1)).join('L');
  /* d：鏡頭的深度。u：0 是北緯 25°、縱軸到 2,000 公尺；1 是選到的緯度、縱軸到 1,000 公尺 */
  function chart(p, d, u) {
    const up = ramp(p, .73, .775), end = ramp(p, .92, .955), [y0, y1] = [0, 1].map(i => mix(mix(G.A[i], G.B[i], up), G.C[i], end)), zm = mix(DEEP, LID, u), X = t => G.x0 + t / 30 * (G.x1 - G.x0), Y = z => y0 + z / zm * (y1 - y0);
    const t = u ? base.t.map((v, i) => mix(v, cur.t[i], u)) : base.t, h = mix(base.h, cur.h, u), kept = mix(1, cur.on, u), on = ramp(kept, .5, 1), now = line(d, Z, t), yd = Math.min(Y(d), y1), x = X(now);
    const seen = ramp(p, .095, .145); art.style.opacity = seen.toFixed(3); note.style.opacity = (seen * clamp(Math.max(...beats.slice(1).map(b => +b.style.opacity)) * 2.5 - 1.5)).toFixed(3); say(note, u > .5 ? NOTE[1] : NOTE[0]); if (p < .09) return now;
    set(F.unit[0], { x: G.x0 - 13 * big, y: y0 - 15 * big }); set(F.axis[0], { d: `M${G.x0} ${y0}H${G.x1}M${G.x0} ${y0}V${y1}` }); set(F.sunk[0], { d: `M${G.x0} ${y0}V${yd}` });
    ticks.forEach(({ e, t, z }) => {
      const [m, s] = e.children; if (t !== undefined) { set(m, { d: `M${X(t)} ${y0}v-5` }); set(s, { x: X(t), y: y0 - 15 * big }); return }
      const y = Y(z); set(m, { d: `M${G.x0} ${y}h-5` }); set(s, { x: G.x0 - 10, y }); set(e, { opacity: (z % 500 ? u : 1) * clamp((y1 + 9 - y) / 9) });
    });
    const l = path(t, X, Y); F.line.forEach(e => set(e, { d: l })); set(clip[0], { width: W, height: yd }); set(clip[1], { width: W, height: y1 });
    set(F.others[0], { opacity: u }); if (u) [...F.others[0].children].forEach((e, i) => set(e, { d: path(kinds[i].t, X, Y) }));
    /* 走到交界，虛線才從曲線往兩邊畫出去 */
    [h, LID].forEach((z, i) => { const k = ramp(d, z, z * 1.12 + 30), c = X(line(z, Z, t)), y = Y(z); set(F.cut[i], { d: `M${mix(c, G.x0, k)} ${y}H${mix(c, G.x1, k)}`, opacity: k ? on : 0 }) });
    const a = ramp(d, h * .96, h * 1.16), b = ramp(d, 990, 1050);
    [[0, h, 1 - a], [h, LID, a * (1 - b)], [LID, DEEP, b]].forEach(([from, to, k], i) => {
      const seen = i ? ramp(d, from, from * 1.12 + 30) : ramp(p, .13, .165), n = F.name[i], y = Math.max(Y((from + to) / 2) - 9 * big, y0 + 7 * big), lit = Math.max(k, up);       /* 走過的層退後，最後全部一起亮 */
      set(F.span[i], { d: `M${G.x1 + 9 * big} ${Y(from) + 2}V${Math.max(Y(from) + 2, Math.min(Y(to), yd) - 2)}`, opacity: seen * on * mix(.34, 1, lit) * clamp((y1 - Y(from)) / 20) });
      set(n, { opacity: seen * on * mix(.62, 1, lit) * clamp((y1 - y - 12) / 24) }); [0, 18.5].forEach((dy, j) => set(n.children[j], { x: G.x1 + 17 * big, y: y + dy * big })); set(n.children[1], { opacity: lit });
    });
    set(F.none[0], { x: G.r, y: mix(y0, y1, .42), opacity: ramp(kept, .5, 0) });
    set(F.dot[0], { opacity: 1 - u }); F.dot[0].querySelectorAll('circle').forEach(e => set(e, { cx: x, cy: yd })); set(read, { d: `M${G.x0} ${yd}H${x}` }); orb.style.color = tint(now);
    return now;
  }
  const comma = n => n < 1000 ? '' + n : Math.floor(n / 1000) + ',' + String(n % 1000).padStart(3, '0');

  /* ---------- 換緯度：四個按鈕是一組單選 ---------- */
  const btn = [...tabs.querySelectorAll('button')], says = $$('.dive-says p');
  function choose(i) {
    btn.forEach((b, j) => { b.setAttribute('aria-checked', j === i); b.tabIndex = j === i ? 0 : -1 }); says.forEach((s, j) => s.classList.toggle('on', j === i)); tabs.querySelector('i').style.transform = `translateX(${i * 100}%)`;
    pick = i; if (cur) { from = { h: cur.h, on: cur.on, t: cur.t.slice() }; go = 0; me.redraw() }
  }
  /* 這一頁自己播的時候，照順序把四個緯度各停一下；按了哪一個就停在那一個。TOUR 是這一頁的起、迄 */
  const TOUR = beats[4].dataset.at.split(' ').map(Number), stop = i => { choose(i); me.to(mix(...TOUR, (i + .5) / 4), true) };
  tabs.addEventListener('click', e => { const i = btn.indexOf(e.target.closest('button')); if (i >= 0) stop(i) });
  tabs.addEventListener('keydown', e => { const n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: 3, ArrowUp: 3 }[e.key]; if (n) { e.preventDefault(); stop((pick + n) % 4); btn[pick].focus() } });

  let g, was = 0, v = 0; const soft = $('.dive-still i'), me = Tides.scene(el, {
    live: true,
    start() {
      base = water(25, false); kinds = [water(8, false), water(38, true), water(38, false), water(65, false, 0)]; cur = { ...kinds[0], t: kinds[0].t.slice() };
      document.fonts.ready.then(() => { W = 0; me.redraw() });
      g = Tides.stage(el, FRAG, { pixels: innerWidth > 900 ? 1.5e6 : 9e5 }); if (g) g.onload = () => me.redraw();
    },
    frame(p, t, dt) {
      if (pin.clientWidth !== W || safe.clientHeight !== H) measure(); if (p >= TOUR[0] - .02 && p <= TOUR[1]) { const i = Math.min(3, Math.floor(clamp((p - TOUR[0]) / (TOUR[1] - TOUR[0])) * 4)); if (i !== pick) choose(i) }
      if (go < 1) { go = still.matches ? 1 : Math.min(1, go + dt / .8); const k = 1 - (1 - go) ** 3, to = kinds[pick]; cur.h = mix(from.h, to.h, k); cur.on = mix(from.on, to.on, k); cur.t = to.t.map((v, i) => mix(from.t[i], v, k)) }
      const d = sink(p), u = ramp(p, .735, .78) * (1 - ramp(p, .92, .955)), now = chart(p, d, u), on = ramp(p, .085, .135) * (1 - ramp(p, .712, .732));
      gauge.style.opacity = on.toFixed(3); gauge.style.visibility = on < .01 ? 'hidden' : 'visible'; say(F.depth[0], comma(Math.round(d))); say(F.temp[0], now.toFixed(1)); F.temp[0].parentNode.style.color = tint(now);
      const S = .28 * d ** .4, to = still.matches || !dt ? 0 : clamp(Math.abs(S - was) / dt / 120, 0, .05); v = mix(v, to, .3); was = S;
      if (!g) { soft.style.transform = `translate3d(0,${(-76 * (1 - Math.exp((1.22 - Math.sqrt(d)) / 14))).toFixed(2)}%,0)`; return }
      const q = Math.sqrt(d), k = W > H ? 1 : 0, m = [mix(.12, -.42, k), .86, mix(.44, .42, k)], n = Math.hypot(...m);
      g.set({
        A: [key(p, [0, .80], [.05, .74], [.20, .12], [.27, 0], [1, 0]), 1.9 + (d - 1.5) * .2, S, v], M: [...m.map(x => x / n), .85],
        B: [1 - ramp(d, 20, 70), key(q, [0, .55], [3, 1], [7, 1], [10.5, .5], [14.5, 0], [50, 0]), key(q, [0, .7], [6, 1], [12, .62], [20, .34], [45, .22]), ramp(d, 900, 1500)],
        C0: key(q, [0, [.0009, .024, .046]], [4.7, [.0010, .028, .058]], [10.6, [.0008, .019, .050]], [17, [.0006, .0140, .046]], [27, [.0003, .0062, .0245]], [34, [.0002, .0030, .0125]], [45, [.0001, .0012, .0054]]),
        C1: key(q, [0, [.0001, .0028, .0074]], [4.7, [.0001, .0030, .0090]], [10.6, [.0001, .0025, .0092]], [17, [.0001, .0019, .0076]], [27, [.0001, .0008, .0037]], [34, [.0001, .0005, .0023]], [45, [.0001, .0003, .0014]]),
        Q: [1 - ramp(p, 0, .05) - ramp(p, .9, .98), (d - base.h) / 60, ramp(d, 60, 110) * (1 - ramp(d, 220, 420)), wide ? (G.x0 - 70 - W / 2) / H : -9]
      }).draw(t, dt);
    }
  });
  choose(0); Tides.hint(tabs, { page: 4 });
});
/* 聖嬰：一塊切下來的赤道太平洋，正面是剖面，上面是海面。只有一個狀態 v（−1 反聖嬰、0 正常、1 聖嬰），捲動推著 v 走，
   海溫、斜溫層、雨雲、風、湧升流全部由 v 算出來，數字和第 17 節的模擬器（src/sims/enso.js）同一組。
   方塊由著色器畫；雲、雨、風和箭頭畫在第二張畫布；字是一般的元素。三者用同一套投影：
   正面不變形（才看得出斜溫層的斜率），往後面縮向右上方的消失點。座標一律是 CSS 像素，y 向下。 */
Tides.add(() => {
  const el = document.querySelector('.enso'); if (!el) return;
  const { ramp, mix, clamp, still } = Tides, $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)];
  const pin = $('.pin'), safe = $('.safe'), box = $('canvas'), air = $('.enso-air'), tabs = $('.enso-tabs'), read = $('.enso-read'), wide = matchMedia('(min-aspect-ratio:11/10) and (min-width:40rem)');

  /* ---------- 狀態 → 數字。三個錨點之間直線內插，和 SIM.enso 相同 ---------- */
  const year = v => { const at = (a, b, c) => v >= 0 ? b + (c - b) * v : b + (b - a) * v; return { v, wind: at(1.3, 1, .2), low: (at(137, 145, 190) - 120) / 160, edge: at(175, 190, 225), west: at(29.6, 29, 28.2), east: at(19.3, 21, 25.5) } };
  const deep = (s, u) => 90 + 120 * s.wind * (.5 - u);                /* 斜溫層的深度（公尺）。u：由西到東 0–1，也就是東經 120° 到西經 80° */
  const warmth = (s, u) => { const f = l => 1 / (1 + Math.exp((l - s.edge) / 16)), e = f(280); return s.east + (s.west - s.east) * (f(120 + 160 * u) - e) / (f(120) - e) };
  /* 海溫（攝氏）的顏色，著色器和底下的色帶共用 */
  const HEAT = [[11, [.020, .105, .300]], [16, [.040, .260, .640]], [20.5, [.090, .490, .890]], [23.8, [.460, .790, .940]], [25.8, [.970, .890, .700]], [27.4, [1, .690, .330]], [29, [.985, .440, .120]], [30.2, [.900, .290, .050]]];
  const heat = t => 'rgb(' + HEAT.slice(1).reduce((c, [b, k], i) => { const q = ramp(t, HEAT[i][0], b); return c.map((v, n) => mix(v, k[n], q)) }, HEAT[0][1]).map(v => Math.round(v * 255)) + ')';

  /* ---------- 方塊 ---------- */
  const FRAG = `
uniform vec4 B,S,Q;uniform vec3 V;uniform vec2 O[6];uniform float K,dk,hm;uniform sampler2D land;
/* B：正面的左、右、平均海面、底。V：消失點、深度÷焦距。O：外框六個角。K：一個 CSS 像素有幾個畫布像素
   S：東風、暖池東緣的經度、西邊與東邊的海溫。Q：海面傾斜、每公尺幾像素、雨雲的位置、離地多高。hm：最高的山 */
float surf(float x){return B.z+Q.x*((x-B.x)/(B.y-B.x)-.5);}
float pool(float l){return 1./(1.+exp((l-S.y)/16.));}
float sst(float u,float z){float l=120.+160.*u-z*(24.+36.*(noise(vec2(u*6.+3.,z*2.5+T*.015))-.5)),e=pool(280.);return mix(S.w,S.z,(pool(l)-e)/(pool(120.)-e));}   /* 暖池的邊緣往北（畫面後方）偏東 */
float temp(float u,float d){float y=d-90.-120.*S.x*(.5-u);return mix(mix(15.5,11.,clamp(d/205.,0.,1.)),sst(u,0.),1./(1.+exp(y/(y<0.?13.:7.))));}
vec3 heat(float t){vec3 c=vec3(${HEAT[0][1]});${HEAT.slice(1).map(([b, k], i) => `c=mix(c,vec3(${k}),smoothstep(${HEAT[i][0].toFixed(1)},${b.toFixed(1)},t));`).join('')}return c;}
float outline(vec2 q){float d=1e9,s=1.;vec2 p=O[5];for(int i=0;i<6;i++){vec2 c=O[i],e=p-c,w=q-c,b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,dot(b,b));bvec3 k=bvec3(q.y>=c.y,q.y<p.y,e.x*w.y>e.y*w.x);if(all(k)||all(not(k)))s=-s;p=c;}return s*sqrt(d);}
float wave(vec2 v){vec2 d=vec2(T*(2.+5.*S.x),T*1.3);return noise((v+d)*.17)+.55*noise((v+d.yx*1.4+40.)*.41);}
void main(){
  vec2 q=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/K,r=q-V.xy;float X0=B.x,X1=B.y,W=X1-X0,Y=B.w,D=V.z,a=0.;vec3 c=vec3(0.);
  if(q.x<X0-W*.3||q.x>O[3].x+W*.2||q.y<O[2].y-hm-4.||q.y>Y+W*.3){gl_FragColor=vec4(0.);return;}
  /* 視線上的點是 V.xy+r*s：s=1 在正面，s=1+D 在背面。s0 是進入方塊的地方，s1 是離開的地方，sT 是碰到海面的地方 */
  float s0=max(1.,q.x>X1?(X1-V.x)/r.x:1.),s1=min(1.+D,(X0-V.x)/r.x),sT=(B.z+Q.x*((V.x-X0)/W-.5)-V.y)/(r.y-Q.x*r.x/W);
  vec2 p=V.xy+r*s0;float cov=1.-smoothstep(-.75/K,.75/K,outline(q)),in0=(p.x-X0)/W,top=surf(p.x),f=(p.y-top)/(Y-top);
  vec3 stone=mix(vec3(.93,.945,.96),vec3(.215,.24,.27),dk);bool hill=false;
  if(s0<s1&&p.y<=Y){
    /* 兩端的陸地：沿視線一步一步找，第一個低於地形的點就是看到的山 */
    float end=clamp(sT,s0,s1),in1=(V.x+r.x*end-X0)/W;
    if(min(in0,in1)<.26||max(in0,in1)>.8){float was=9.,ps=s0;
      for(int i=0;i<18;i++){float s=mix(s0,end,float(i)/17.);vec2 o=V.xy+r*s,g=vec2((o.x-X0)/W,(s-1.)/D);float h=(texture2D(land,g).r-.2)*1.25*hm,up=surf(o.x)-o.y-h;if(h<0.)up=max(up,.6);
        if(up<0.){hill=true;if(i==0)c=stone*(q.x>X1?.80:.95);else{s=mix(s,ps,clamp(up/(up-was),0.,1.));o=V.xy+r*s;c=stone*mix(mix(.55,.50,dk),mix(1.06,1.75,dk),texture2D(land,vec2((o.x-X0)/W,(s-1.)/D)).g);}break;}
        was=up;ps=s;}}
    if(hill)a=1.;
    else if(p.y>top){a=cov;                            /* 切面 */
      if(q.x>X1)c=stone*(.80*mix(1.,.86,f)+.25*exp(-(q.x-X1)/3.));
      else{float y=p.y-top,x=(q.x+y*.42)/W;c=heat(temp(in0,y/Q.y));c*=mix(1.06,.84,f)+.10*(1.-in0)*(1.-f);
        float ray=noise(vec2(x*17.+T*.05,2.+T*.03))*noise(vec2(x*7.-T*.04,7.));c+=(c*.13+.025)*smoothstep(.12,.65,ray)*exp(-f*2.4);       /* 照進水裡的光 */
        c+=(c*.9+.05)*exp(-(Y-q.y)/7.)*.55+vec3(1.,.97,.92)*.16*exp(-y/3.5);float w=in0*1.7+f*.35;c+=.045*(smoothstep(.40,.42,w)-smoothstep(.66,.68,w))*(1.-f*.7);
        float e=min(in0-.052-.030*pow(f,.8)-.014*(noise(vec2(f*5.,3.))-.5),1.-in0-.060-.036*pow(f,.7)-.016*(noise(vec2(f*6.,9.))-.5))*W;c=mix(stone*mix(.97,.84,f),c,smoothstep(-.6,.6,e));if(e>0.)c*=1.-.28*exp(-e/(W*.018));}
    }else if(sT<=s1){                                  /* 海面 */
      vec2 o=V.xy+r*sT;float u=(o.x-X0)/W,z=(sT-1.)/D;c=heat(sst(u,z));vec2 w=vec2(u,z*.42)*pow(W,.45)*24.4;float n0=wave(w);
      vec2 n=vec2(wave(w+vec2(1.6,0.))-n0,wave(w+vec2(0.,1.6))-n0)*(.30+.55*min(S.x,1.3))/(1.+2.2*z);c*=1.+n.x*.9-n.y*.55;
      c=mix(c,mix(vec3(.97,.985,1.),vec3(.34,.42,.52),dk),pow(1.-clamp(.30+n.y*.9,0.,1.),4.)*mix(.62,.34,dk));c+=vec3(1.,.98,.95)*pow(clamp(1.-length(n+vec2(.10,.13))*2.6,0.,1.),14.)*.8;
      vec2 l=vec2((u-Q.z)/.12,(z-.5)/.42);c*=1.-.34*exp(-dot(l,l));float m=texture2D(land,vec2(u,z)).r;c=mix(c,vec3(.96,.99,1.),.55*smoothstep(.13,.19,m));c=mix(c,stone*mix(.9,1.3,dk),smoothstep(.193,.205,m));a=max(cov,step(outline(q),0.));}
  }
  if(a>0.){if(!hill){float e=q.y-surf(q.x);c+=.75*exp(-e*e*1.6)*step(X0,q.x)*step(q.x,X1);e=q.x-X1;if(q.y>surf(X1))c+=.55*exp(-e*e*1.4);}c*=a;}      /* 磨亮的稜線 */
  if(a<1.&&r.y>0.){                                    /* 底下：日間是影子，夜間是透過方塊的光 */
    float s=(Y+Q.w-V.y)/r.y,z=(s-1.)/D,u=(V.x+r.x*s-X0)/W,k=smoothstep(-.09,.10,u)*smoothstep(-.09,.10,1.-u)*smoothstep(-.62,.50,z)*(1.-smoothstep(.6,1.5,z));k*=k;vec3 g=heat(sst(clamp(u,0.,1.),0.));
    float b=k*.46*(1.-dk);c+=(mix(vec3(.10,.15,.24),g*.7,.35)*b+g*k*.30*dk)*(1.-a);a+=b*(1.-a);}
  gl_FragColor=vec4(clamp(c,0.,1.)+(hash(gl_FragCoord.xy)-.5)/255.*step(.002,a),a);}`;

  /* ---------- 只算一次的圖：地形、雨雲。一小段一小段算，才不會卡住捲動 ---------- */
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s) }, soft = t => t * t * (3 - 2 * t), sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const noise = (a, b) => { const i = Math.floor(a), j = Math.floor(b), u = soft(a - i), v = soft(b - j); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) };
  const fbm = (a, b) => noise(a, b) * .5 + noise(a * 2.1 + 7, b * 2.1) * .27 + noise(a * 4.3, b * 4.3 + 5) * .15 + noise(a * 8.9 + 3, b * 8.9) * .08;
  const each = async (n, f) => { let t = performance.now(); for (let i = 0; i < n; i++) { f(i); if (performance.now() - t > 7) { await new Promise(r => setTimeout(r)); t = performance.now() } } };
  /* 兩端的陸地：左邊是低丘和小島，右邊是一道高山。R 是高度（0.2 是海平面），G 是打好光的明暗 */
  async function terrain() {
    const w = 560, h = 176, c = sheet(w, h), k = c.getContext('2d'), im = k.createImageData(w, h), E = new Float32Array(w * h).fill(-1), at = (i, j) => Math.max(0, E[clamp(j, 0, h - 1) * w + clamp(i, 0, w - 1)]);
    const isles = [[.118, .80, .030, .13], [.155, .62, .022, .09], [.088, .34, .020, .08], [.182, .84, .016, .07], [.128, .47, .012, .05]];
    await each(h, j => {
      const z = 1 - j / (h - 1), a = .050 + .030 * z + .068 * (fbm(z * 4 + 2, .5) - .5), b = .062 + .040 * z + .052 * (fbm(z * 5 + 9, 3.3) - .5);
      for (let i = 0; i < w; i++) {
        const u = i / (w - 1); let e; if (u > .27 && u < .82) continue;
        if (u < .5) { e = (a - u) / .045 + (fbm(u * 34, z * 11) - .5) * .9; if (e > 0) e = Math.min(1, e) * (.10 + .38 * fbm(u * 30 + 4, z * 9)); for (const [m, n, r, s] of isles) { const q = ((u - m) / r) ** 2 + ((z - n) / s) ** 2; if (q > 4) continue; const d = 1 - Math.sqrt(q) + (fbm(u * 60, z * 18 + m * 99) - .5) * 1.1; e = Math.max(e, d * (d > 0 ? .5 : .7)) } }
        else { e = (u - 1 + b) / .055 + (fbm(u * 40, z * 12) - .5) * .7; if (e > 0) e = soft(clamp(e * .75)) * (.35 + .95 * (1 - Math.abs(2 * fbm(u * 26, z * 7 + 3) - 1)) ** 1.6) }
        E[j * w + i] = clamp(e, -1, 1);
      }
    });
    await each(h, j => { for (let i = 0; i < w; i++) { const n = j * w + i, e = E[n], x = (at(i + 1, j) - at(i - 1, j)) * 20, z = (at(i, j - 1) - at(i, j + 1)) * 14, near = (at(i - 4, j) + at(i + 4, j) + at(i, j - 4) + at(i, j + 4)) / 4; im.data[n * 4] = 255 * (.2 + e * (e > 0 ? .8 : .2)); im.data[n * 4 + 1] = 255 * clamp(.18 + .82 * Math.max(0, (x * .55 + z * .38 + .74) / Math.sqrt(x * x + 1 + z * z)) + (e - near) * 1.4); im.data[n * 4 + 3] = 255 } });
    k.putImageData(im, 0, 0); return c;
  }
  /* 積雨雲：一團橢球加雜訊當密度，讓光從左上方穿過去，再從正面看。存成每個像素的 [亮度, 不透明度]，換日間夜間時只要重新上色 */
  async function cloud() {
    const X = 76, Y = 66, Z = 30, N = X * Y * Z, D = new Float32Array(N), L = new Float32Array(N).fill(1), A = new Float32Array(N).fill(1), n = 340, m = 292, out = new Float32Array(n * m * 2);
    const body = [[-.31, .08, .11, .08], [-.17, .11, .15, .12], [.02, .12, .17, .13], [.20, .10, .14, .11], [.32, .07, .08, .065], [-.17, .25, .15, .14], [.02, .29, .18, .17], [.17, .24, .13, .13], [-.09, .43, .15, .13], [.07, .46, .16, .14], [-.02, .59, .14, .10], [.11, .62, .13, .09], [-.13, .69, .14, .065], [.05, .715, .19, .078], [.23, .715, .16, .055], [.37, .71, .10, .032]];
    const P = Float32Array.from({ length: 4096 }, (_, i) => hash(i * .37, i * .11 + 3)), q = (i, j, k) => P[(i & 15) | ((j & 15) << 4) | ((k & 15) << 8)];
    const puff = (a, b, c) => { const i = Math.floor(a), j = Math.floor(b), k = Math.floor(c), u = soft(a - i), v = soft(b - j), w = soft(c - k), f = k => mix(mix(q(i, j, k), q(i + 1, j, k), u), mix(q(i, j + 1, k), q(i + 1, j + 1, k), u), v); return 1 - Math.abs(2 * mix(f(k), f(k + 1), w) - 1) };
    await each(Z * Y, r => {                          /* 密度：三層大小不同的雲塊 */
      const y = (1 - (r % Y + .5) / Y) * .86, z = ((Math.floor(r / Y) + .5) / Z - .5) * .42;
      const near = body.map(([u, v, w, h]) => [u, w, ((y - v) / h) ** 2 + (.95 * z / Math.max(w, h)) ** 2]).filter(q => q[2] < 2.25); if (!near.length) return;
      for (let i = 0; i < X; i++) { const a = (i + .5) / X - .5; let e = 9; for (const [u, w, q] of near) e = Math.min(e, ((a - u) / w) ** 2 + q); if (e > 2.25) continue; e = 1 - Math.sqrt(e); e = (e + (puff(a * 11 + 5, y * 11 + 5, z * 11 + 5) - .66) * .62 + (puff(a * 23 + 5, y * 23, z * 23 + 9) - .62) * .4 + (puff(a * 47, y * 47 + 4, z * 47) - .6) * .2) * 6; if (e > 0) D[r * X + i] = Math.min(1, e) * soft(clamp((y - .004) / .03)) }
    });
    const lit = (i, j, k) => { if (i < 0 || i >= X || k < 0 || k >= Z) return 1; const c = (k * Y + j) * X + i; return L[c] * Math.exp(-.4 * D[c]) };
    await each(Y - 1, r => { for (let k = 0; k < Z; k++) for (let i = 0; i < X; i++) { const c = (k * Y + r + 1) * X + i, a = Math.floor(i - .6), b = Math.floor(k - .5), u = i - .6 - a, v = k - .5 - b; L[c] = mix(mix(lit(a, r, b), lit(a + 1, r, b), u), mix(lit(a, r, b + 1), lit(a + 1, r, b + 1), u), v); A[c] = A[c - X] * Math.exp(-.1 * D[c - X]) } });      /* L：斜射的陽光，A：頭頂的天光 */
    await each(m, j => {
      for (let i = 0; i < n; i++) {
        const w = (a, b) => (noise(i / 9 + a, j / 9) - .5) * 1.5 + (noise(i / 3.4 + b, j / 3.4 + 9 - b) - .5) * 1.1, u = clamp(i / n * X - .5 + w(0, 0), 0, X - 1.01), v = clamp(j / m * Y - .5 + w(9, 5) * (j / m < .93 ? 1 : .3), 0, Y - 1.01), a = u | 0, b = v | 0, f = u - a, h = v - b, see = (V, c) => mix(mix(V[c], V[c + 1], f), mix(V[c + X], V[c + X + 1], f), h); let T = 1, s = 0;
        for (let k = 0; k < Z && T > .02; k++) { const c = (k * Y + b) * X + a, d = see(D, c); if (d < .01) continue; const o = 1 - Math.exp(-d * .85); s += T * o * (see(L, c) * .78 + see(A, c) * .22); T *= 1 - o }
        if (T < .996) { out[(j * n + i) * 2] = clamp(s / (1 - T)); out[(j * n + i) * 2 + 1] = 1 - T }
      }
    });
    return { out, n, m };
  }
  function tint({ out, n, m }, dark) {
    const c = sheet(n, m), k = c.getContext('2d'), im = k.createImageData(n, m), [lo, mid, hi] = dark ? [[30, 39, 51], [146, 159, 176], [250, 252, 255]] : [[108, 125, 146], [194, 204, 216], [249, 251, 253]];
    for (let a = 0; a < n * m; a++) { const q = 2 * out[a * 2] ** .75; for (let z = 0; z < 3; z++) im.data[a * 4 + z] = q < 1 ? mix(lo[z], mid[z], q) : mix(mid[z], hi[z], q - 1); im.data[a * 4 + 3] = 255 * out[a * 2 + 1] } k.putImageData(im, 0, 0); return c;
  }

  /* ---------- 版面：上面讓給年份標籤，下面讓給最高的字幕，方塊放在中間剩下的地方。最後一段字幕比較高，那時數字已經收起來，方塊往上讓一點就好 ---------- */
  let g, G, dark, mist, puff = {}, stale = true;
  const title = $('.beat.top'), caps = $$('.beat:not(.top)'), last = caps.pop();
  function fit() {
    const W = pin.clientWidth, H = safe.clientHeight, big = wide.matches, left = big ? W * .36 + 20 : 16, right = big ? W - Math.max(28, W / 2 - 660) : W - 14, top = tabs.offsetTop + tabs.offsetHeight + (big ? 24 : 8), rh = read.offsetHeight;
    const low = big ? H - (H > 480 ? 76 : 20) : Math.min(...caps.map(b => b.offsetTop)) - clamp(H * .036, 12, 32), bw = (right - left) / 1.1, gap = clamp((low - rh - top) * .1, 22, 44), yb = low - rh - gap, A = yb - top;
    const fh = Math.min(A * .35, bw * .42), face = Math.min(A * .20, bw * .26), sky = A - fh - face, k1 = .78, cw = Math.min(bw * .46, sky * .98), lift = sky * .09, y0 = yb - fh, d = Math.min(2, devicePixelRatio || 1);
    Object.assign(read.style, { top: low - rh + 'px', left: left + 'px', right: W - left - bw + 'px' });
    const cv = Math.round(W * d), ch = Math.round(pin.clientHeight * d); if (air.width !== cv || air.height !== ch) { air.width = cv; air.height = ch }
    G = { W, H, d, big, bw, x0: left, x1: left + bw, y0, yb, face, m: fh / 205, tilt: Math.min(bw * .057, fh * .2), dz: 1 / k1 - 1, vy: y0 - face / (1 - k1), hm: bw * .085, gap: gap * .36, cloud: cw, lift, fh, size: (bw / 327) ** .35, bar: low - rh - (big ? 14 : 9), Y: 0, iw: innerWidth, ih: innerHeight };
    const head = title.offsetTop + title.offsetHeight, peak = y0 - face - lift - cw * .85; G.drop = big ? 0 : Math.max(head + 14, head + (H - head - yb + peak) * .42) - peak; G.rise = big ? 0 : Math.max(0, yb + 26 - last.offsetTop); stale = true;
  }
  /* 深淺。前面幾段是深色的，這一段在日間模式是白的：捲進來時先跟著暗，黏住的那一刻才開燈，就看不到黑白之間的硬邊 */
  let lamp = -1, entry = false; const night = e => getComputedStyle(e).colorScheme.includes('dark'), root = document.documentElement, prev = el.previousElementSibling;
  function light() { const on = el.classList.contains('dark'), r = el.getBoundingClientRect(), off = entry && r.top > (on ? 2 : 40); if (off !== on) { el.classList.toggle('dark', off); tone(); if (r.bottom > 24) Tides.bar(dark ? 'dark' : 'light') } }
  function tone() { dark = night(el); entry = !still.matches && !night(root) && !!prev && night(prev); el.classList.toggle('enso-dk', dark); if (mist) for (const k of [dark, night(root)]) puff[k] ??= tint(mist, k) }
  /* 方塊座標 → 畫面。u：由西到東，y：離海面幾像素，z：由近到遠 0–1 */
  const sea = (s, u) => G.y0 + G.Y + G.tilt * s.wind * (u - .5), far = (X, Y, z = 1) => { const k = 1 / (1 + z * G.dz), v = G.vy + G.Y; return [G.vx + (X - G.vx) * k, v + (Y - v) * k, k] }, at = (s, u, y = 0, z = .5) => far(G.x0 + u * G.bw, sea(s, u) - y, z);

  /* ---------- 第二張畫布：環流、雨雲、風、斜溫層、湧升流 ---------- */
  const c = air.getContext('2d'), white = a => `rgba(255,255,255,${a})`;
  const line = pts => { c.beginPath(); pts.forEach(p => c.lineTo(p[0], p[1])); c.stroke() }, tip = (X, Y, an, q) => line([[X - Math.cos(an + .66) * q, Y - Math.sin(an + .66) * q], [X, Y], [X - Math.cos(an - .66) * q, Y - Math.sin(an - .66) * q]]);
  const fade = (a, x0, y0, x1, y1) => { const q = c.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, white(a)); q.addColorStop(1, white(0)); return q };
  /* 一條流線：底下一條淡的，上面有幾段亮的順著走 */
  function stream(path, rgb, a, w, off, gap = 150) { c.lineWidth = w; c.strokeStyle = `rgba(${rgb},${a * .26})`; c.stroke(path); for (const [l, q] of [[52, .22], [34, .30], [16, .55]]) { c.setLineDash([l, gap - l]); c.lineDashOffset = l - off; c.strokeStyle = `rgba(${rgb},${a * q})`; c.stroke(path) } c.setLineDash([]) }
  function scenery(s, t, on) {
    const { d, size } = G, w = s.wind, ink = dark ? '226,235,245' : '40,52,66'; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, G.W, air.height / d); c.lineCap = c.lineJoin = 'round';
    const [cx, foot] = at(s, s.low), [sx, sy] = at(s, .935), cw = G.cloud * (1 + Math.max(0, -s.v) * .1), cb = far(0, sea(s, s.low))[1] - G.lift, yT = cb - cw * .70;
    if (on.loop > .01) {                              /* 沃克環流：從雲頂往東，在東邊下沉 */
      const r = Math.min(G.bw * .125, (sx - cx) * .3), a = on.loop * (.30 + .60 * w), lw = .9 + .9 * w;
      for (const i of [-1, 0, 1]) { const o = i * 6.2 * size, P = new Path2D(); P.moveTo(cx + cw * .30, yT + o); P.lineTo(sx - r, yT + o); P.quadraticCurveTo(sx - o, yT + o, sx - o, yT + r); P.lineTo(sx - o, sy - 22 - Math.abs(o)); stream(P, ink, a * (i ? .55 : 1), i ? lw * .8 : lw, t * (16 + 44 * w) + i * 53) }
      c.lineWidth = lw + .5; c.strokeStyle = `rgba(${ink},${a})`; tip(mix(cx + cw * .42, sx - r, .72), yT, 0, 8); tip(sx, sy - 16, Math.PI / 2, 9);
    }
    if (on.cloud > .01) {                             /* 雨和雲 */
      c.strokeStyle = dark ? '#a9cdf0' : '#4a7ab0'; c.lineWidth = 1.15 * size;
      for (let i = 0; i < 34; i++) { const f = (hash(i, 2) + t * (.8 + .4 * hash(i, 3))) % 1, X = cx - cw * .03 + (hash(i, 1) - .5) * cw * .50 - f * 6, Y = mix(cb - 5, foot + (hash(i, 5) - .5) * G.face * .4, f), l = cw * .054 * (.7 + .6 * hash(i, 4)); c.globalAlpha = on.cloud * .8 * Math.sin(Math.PI * f); line([[X, Y], [X - l * .22, Y + l]]) }
      for (const [k, a] of [[false, 1], [true, lamp]]) if (puff[k] && a > .01) { c.globalAlpha = on.cloud * a; c.imageSmoothingQuality = 'high'; c.drawImage(puff[k], cx - cw / 2, cb - cw * .845, cw, cw * .859) } c.globalAlpha = 1;
    }
    if (on.loop > .01) { const P = new Path2D(), X = cx + cw * .30; P.moveTo(X + cw * .16, foot - 4); P.quadraticCurveTo(X + 2, foot - 6, X - cw * .03, cb + 4); const a = on.loop * (.40 + .52 * Math.min(1, w)); stream(P, ink, a, 1.6, t * 40, 60); c.strokeStyle = `rgba(${ink},${a})`; c.lineWidth = 1.9; tip(X - cw * .03, cb + 3, -Math.PI / 2 - .12, 7) }      /* 雲底旁邊的上升氣流 */
    /* 近海面的東風：一根根往西走的箭，愈強就愈長、愈粗、愈快 */
    const rows = G.face < 40 ? 2 : 3; if (on.wind > .01) for (let j = 0; j < rows; j++) for (let i = 0; i < 4; i++) {
      const f = (i / 4 + j * .37 + t * .05 * (.2 + .8 * w)) % 1, a = Math.sin(Math.PI * f) ** .7 * on.wind; if (a < .02) continue;
      const u = mix(.90, s.low + .15, f), z = mix(.20, .78, j / (rows - 1)), [X, Y, k] = at(s, u, 5, z), [X2, Y2] = at(s, Math.min(.95, u + .17 * w), 5, z), an = Math.atan2(Y - Y2, X - X2), lw = (1.4 + 1.7 * w) * k * size, q = (4.6 + 4.4 * w) * k * size;
      c.strokeStyle = `rgba(6,30,66,${a * .22})`; c.lineWidth = lw + 2.2; tip(X, Y + .8, an, q); c.lineWidth = lw; c.strokeStyle = fade(a, X, Y, X2, Y2); line([[X, Y], [X2, Y2]]); c.strokeStyle = white(a); tip(X, Y, an, q);
    }
    /* 斜溫層：實線是現在，虛線是正常年的位置 */
    const layer = q => line(Array.from({ length: 25 }, (_, i) => { const u = .078 + .834 * i / 24; return [G.x0 + u * G.bw, sea(q, u) + deep(q, u) * G.m] })); c.lineWidth = 2;
    if (on.line > .01) { c.strokeStyle = white(.96 * on.line); layer(s) } if (on.ghost > .01) { c.setLineDash([1, 6]); c.strokeStyle = white(.9 * on.ghost); layer(year(0)); c.setLineDash([]) }
    /* 湧升流：強的時候穿過斜溫層直到海面，弱的時候上不來 */
    if (on.up > .01) for (let i = 0; i < 3; i++) {
      const u = .73 + i * .067, X = G.x0 + u * G.bw, y1 = sea(s, u) + G.m * 192, y0 = sea(s, u) + G.m * mix(deep(s, u) + 48, deep(s, u) * .4 + 6, clamp((w - .2) / .8)), a = on.up * (.45 + .5 * Math.min(1, w)), P = new Path2D(); P.moveTo(X + 7, y1); P.quadraticCurveTo(X + 6, mix(y0, y1, .4), X, y0 + 1);
      c.strokeStyle = fade(a, 0, y0, 0, y1); c.lineWidth = (1.1 + 1.5 * w) * size; c.stroke(P); c.setLineDash([9, 27]); c.lineDashOffset = -t * (8 + 24 * w) - i * 11; c.stroke(P); c.setLineDash([]); c.strokeStyle = white(a); tip(X, y0, -Math.PI / 2 - .1, (4.5 + 3 * w) * size);
    }
    /* 底下的色帶：赤道海溫由西到東。東西差愈大，兩端的顏色差愈多 */
    if (on.bar > .01) { const q = c.createLinearGradient(G.x0, 0, G.x1, 0); for (let i = 0; i <= 10; i++) q.addColorStop(i / 10, heat(warmth(s, i / 10))); c.globalAlpha = on.bar; c.strokeStyle = q; c.lineWidth = 3; line([[G.x0 + 1.5, G.bar], [G.x1 - 1.5, G.bar]]); c.globalAlpha = 1 }
    return { cx, cw, foot, sx, sy };
  }

  /* ---------- 字 ---------- */
  const by = k => Object.fromEntries($$(`[data-${k}]`).map(e => [e.dataset[k], e])), tag = by('tag'), num = by('n'), say = by('t'), thumb = tabs.querySelector('i'), btn = [...tabs.querySelectorAll('button')]; let now, half = 0;
  const SAY = { 0: ['低壓，潮溼多雨', '約略值', '高壓，乾燥少雨', '東風', '低壓', '高壓', '斜溫層', '湧升流'], 1: ['氣壓變高，變乾少雨', '差異縮小', '氣壓變低，變溼多雨', '東風減弱', '低壓東移', '高壓減弱', '斜溫層變平', '湧升流減弱'], '-1': ['氣壓更低，更溼多雨', '差異放大', '氣壓更高，更乾少雨', '東風更強', '低壓更低', '高壓更高', '斜溫層更陡', '湧升流更強'] };
  const put = (k, X, Y, a, ax = .5) => { const e = tag[k].style; e.opacity = a.toFixed(3); e.transform = `translate3d(${X.toFixed(1)}px,${Y.toFixed(1)}px,0) translate(${-ax * 100}%,-50%)` };
  function words(s, o, on) {
    const y = s.v > .5 ? 1 : s.v < -.5 ? -1 : 0, e = Math.max(0, s.v), r = v => Math.round(v * 10) / 10, X = u => G.x0 + u * G.bw, n = year(0);
    if (y !== now) { now = y;[say.w, say.d, say.e, tag.wind, tag.low, tag.high, tag.line, tag.up].forEach((e, i) => e.textContent = SAY[y][i]); btn.forEach(b => +b.dataset.v === y ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')); stale = true }
    if (stale) half = tag.high.offsetWidth / 2;
    num.w.textContent = s.west.toFixed(1); num.e.textContent = s.east.toFixed(1); num.d.textContent = (r(s.west) - r(s.east)).toFixed(1); thumb.style.transform = `translateX(${((s.v + 1) * 100).toFixed(2)}%)`;
    tabs.style.opacity = on.tabs.toFixed(3); tabs.style.visibility = on.tabs < .01 ? 'hidden' : 'visible'; read.style.opacity = on.bar.toFixed(3); read.style.setProperty('--enso-n', on.read.toFixed(3)); read.style.setProperty('--enso-m', on.gap.toFixed(3));
    put('wind', (o.cx + o.cw * .36 + o.sx - 14) / 2, at(s, .7, 0, 1)[1] - (G.big ? 20 : 13), on.wind); put('low', o.cx, o.foot + 2, on.low); put('high', Math.min(o.sx, G.W - 9 - half), o.sy + 4, on.high);
    const m = mix(.20, .30, e), l = .34 + .2 * e, h = s.v > 0 ? .095 : .58; put('warm', X(m), sea(s, m) + deep(s, m) * G.m * .42, on.line); put('line', X(mix(.34, .70, e)), sea(s, l) + deep(s, l) * G.m + 14, on.line, e); put('up', X(.70), G.yb + G.Y - (G.big ? 18 : 12), on.up * (G.fh < 98 ? 1 - ramp(Math.abs(s.v), .1, .4) : 1), 1); put('ghost', X(h), sea(n, h) + deep(n, h) * G.m + 14, on.ghost, 0);
  }

  /* ---------- 沒有 WebGL：同一組數字改畫在定格的圖上，字幕講到哪一種年份，圖就是哪一種 ---------- */
  const phase = p => ramp(p, .41, .52) - 2 * ramp(p, .705, .83) + ramp(p, .90, .97);
  const TELL = { 1: '聖嬰年的赤道太平洋。東風減弱，暖水往東散開，低壓和雨雲移到中太平洋，西邊變乾，東邊變溼。湧升流減弱，斜溫層變平。', '-1': '反聖嬰年的赤道太平洋。東風更強，暖水更集中在西邊，西邊更溼，東邊更冷更乾。湧升流更強，斜溫層更陡。' };
  const flat = (() => {
    const fig = $('.enso-still svg'), one = n => fig.querySelector(`[data-e="${n}"]`), all = n => [...fig.querySelectorAll(`[data-e="${n}"]`)], n0 = year(0), f = x => x.toFixed(1); TELL[0] = fig.getAttribute('aria-label'); let was, y;
    const X = u => 12 + 328 * u, top = u => 223 + 18 * u, base = (s, u) => top(u) + deep(s, u) * .585, span = (s, a, b, o = 0) => `${f(X(a))} ${f(base(s, a) + o)}L${f(X(b))} ${f(base(s, b) + o)}`, set = (e, o) => { for (const k in o) e.setAttribute(k, o[k]) };
    const word = (k, t, x, y, ax = 'middle') => { const e = one(k), b = e.previousElementSibling; e.textContent = t; set(e, { x: f(x), y: f(y), 'text-anchor': ax }); if (b.matches('.enso-p')) { const w = t.length * 13 + 16; set(b, { x: f(x - w / 2), y: f(y - 15.7), width: w }) } };
    return v => {
      if (v === was) return; was = v; const s = year(v), w = s.wind, e = Math.max(0, v), go = 328 * (s.low - n0.low), k = v > .5 ? 1 : v < -.5 ? -1 : 0, S = SAY[k], left = X(s.low) + 50, m = mix(.20, .30, e);
      fig.querySelectorAll('#enso-a stop,#enso-b stop').forEach(q => q.setAttribute('stop-color', heat(warmth(s, +q.getAttribute('offset')))));
      set(one('warm-sea'), { d: `M-8 203L360 221L${span(s, 1.06, -.06, -6)}Z` }); set(one('layer'), { d: 'M' + span(s, .078, .912) }); set(one('ghost'), { opacity: f(clamp(Math.abs(v) * 3 - .4)) });
      all('sky').forEach(q => set(q, { transform: `translate(${f(go)} ${f(go * .055)})` })); set(one('loop'), { opacity: f((.3 + .6 * w) / .9), d: `M${f(158.2 + go)} 34H298.3Q338.3 34 338.3 74V181M${f(244.4 + go * .4)} 28l7 6l-7 6M332.3 174l6 7l6-7` });
      set(one('trade'), { d: [[185.9, 208, 37.3], [248, 211.4, 37.3], [310.1, 214.8, 37.3], [224.8, 184.4, 34.5], [282.3, 187.6, 34.5], [334, 190.4, 34.5], [235.8, 164.3, 32.3], [289.6, 167.2, 32.3], [338, 169.9, 32.3]].map(([x, y, l]) => { const q = 338 - (338 - x) * (338 - left) / 224.8; return `M${f(q)} ${f(y + (q - x) * .055)}l${f(-l * w)} ${f(-l * w * .055)}m5-4.4l-5 4.4l5.6 3.4` }).join('') });
      set(one('rise'), { 'stroke-width': f(1 + 1.2 * w), d: [.73, .797, .864].map(u => { const x = X(u), a = 347, b = top(u) + .585 * mix(deep(s, u) + 48, deep(s, u) * .4 + 6, clamp((w - .2) / .8)); return `M${f(x + 7)} ${a}Q${f(x + 6)} ${f(mix(b, a, .37))} ${f(x)} ${f(b)}m-5 6l5-6l6 5` }).join('') });
      word('low', S[4], 114.4 + go, 189.5 + go * .055); word('high', S[5], 338.3, 203.7); word('wind', S[3], 245.7 + go * .55, 147.8 + go * .03); word('warm', '暖水', X(m), top(m) + .585 * deep(s, m) * .42 + 4); word('line', S[6], 123.5, base(s, .34) + 19, 'start'); word('up', S[7], 241.6, 344, 'end');
      if (k !== y) { y = k; one('year').textContent = ['反聖嬰年', '正常年', '聖嬰年'][k + 1]; fig.setAttribute('aria-label', TELL[k]) }
    };
  })();

  let was, drawn = 0, grown = 0, born = 0, soil = false;
  const me = Tides.scene(el, {
    live: true,
    start() {
      g = Tides.stage(el, FRAG, { alpha: true, pixels: innerWidth > 900 ? 2.2e6 : 1.3e6 }); if (!g) return; g.onload = () => { drawn = 0; me.redraw() }; tone(); light(); fit(); document.fonts.ready.then(() => { G.iw = 0; me.redraw() });
      el.classList.add('enso-wait'); terrain().then(q => { soil = true; g.texture('land', q); el.classList.remove('enso-wait'); return cloud() }).then(q => { mist = q; tone(); drawn = 0; me.redraw() });
    },
    rest() { if (g) light() },                        /* 一口氣跳過去的時候，燈也要記得開 */
    frame(p, t, dt) {
      if (g) { light(); if (G.iw !== innerWidth || G.ih !== innerHeight) fit() } const v = phase(p); if (!g) return flat(v);
      const want = dark ? 1 : 0; lamp = lamp < 0 || still.matches || Math.abs(want - lamp) < .004 ? want : mix(lamp, want, 1 - Math.exp(-dt * 6));
      const s = year(v), out = 1 - ramp(p, .895, .93), show = (a, b) => ramp(p, a, b) * out, moved = p !== was || stale, since = b => still.matches ? 1 : ramp(t - b, 0, .9);
      if (soil && !grown) grown = t; if (mist && !born) born = t;
      G.Y = G.drop * (1 - ramp(p, .06, .15)) - G.rise * ramp(p, .89, .94); G.vx = G.x0 + G.bw * (1.36 + .18 * p);
      const on = { cloud: born ? since(born) : 0, tabs: ramp(p, .105, .15), bar: show(.105, .15), wind: show(.11, .16), line: show(.15, .19), loop: show(.27, .31), low: show(.27, .31), high: show(.29, .33), up: show(.30, .34), read: show(.27, .32), gap: ramp(p, .595, .64) * (1 - ramp(p, .69, .72)), ghost: clamp(Math.abs(v) * 3 - .4) * out };
      if (moved || lamp !== want || t - drawn > .03 || still.matches) {                      /* 沒在播的時候水面慢慢動就好，著色器不用每一格都重畫 */
        drawn = t; g.fit(); const y0 = G.y0 + G.Y, yb = G.yb + G.Y, tl = G.tilt * s.wind, L = y0 - tl / 2, E = y0 + tl / 2, corner = (X, Y) => far(X, Y).slice(0, 2);
        g.set({ B: [G.x0, G.x1, y0, yb], S: [s.wind, s.edge, s.west, s.east], Q: [tl, G.m, s.low, G.gap], V: [G.vx, G.vy + G.Y, G.dz], K: box.width / pin.clientWidth, dk: lamp, hm: G.hm * (grown ? since(grown) : 0), O: [G.x0, yb, G.x0, L, ...corner(G.x0, L), ...corner(G.x1, E), ...corner(G.x1, yb), G.x1, yb] }).draw(t, dt);
      }
      const o = scenery(s, t, on); if (moved) { words(s, o, on); stale = false } was = p;
    }
  });
  const retone = () => { if (G) { tone(); drawn = 0; me.redraw() } }; new MutationObserver(retone).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', retone);
  tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) me.page(+b.dataset.i) }); Tides.hint(tabs, { page: 5, wait: 5.5 });      /* 等下面的控制列亮完，再換上面這一排亮 */
});
/* 靠近看、比一比：四個地方、三種年份。
   文字和數字只有一份，寫在 55-ensolab.html 的四張表（沒有 JavaScript 時直接看表）；這裡讀表，做成可以切換的畫面。 */
Tides.add(() => {
  const lab = document.querySelector('.ensolab-lab'), cmp = document.querySelector('.ensolab-cmp'); if (!lab || !cmp) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], YEAR = ['正常年', '聖嬰年', '反聖嬰年'];

  /* ---------- 讀表：T.w.rows['氣壓'][1] 是西太平洋聖嬰年的氣壓那一格 ---------- */
  const tables = $$('.ensolab-t', cmp), T = {};
  tables.forEach(t => {
    const rows = {}; $$('tbody tr', t).forEach(r => { rows[$('th', r).textContent] = $$('td', r) });
    T[t.dataset.p] = { name: $('caption b', t).textContent, sub: $('caption span', t).textContent, say: rows['一句話'].map(c => c.textContent), rows }; delete rows['一句話'];
    /* 手機版把表格排成格線，有些瀏覽器會因此不再把它當表格念出來，角色要自己補 */
    [['table', [t]], ['rowgroup', $$('thead,tbody,tfoot', t)], ['row', $$('tr', t)], ['columnheader', $$('thead th', t)], ['rowheader', $$('th[scope=row]', t)], ['cell', $$('td', t)]].forEach(([k, l]) => l.forEach(e => e.setAttribute('role', k)));
  });
  const P = Object.keys(T), at = { p: 'w', y: 0 };
  /* 表頭的縮圖也畫上雲和風，從大地圖複製過來 */
  const over = $$('.ensolab-over', lab); $$('.ensolab-mini', cmp).forEach((m, i) => m.firstChild.append(over[i % 3].cloneNode(true)));

  /* ---------- 小圖示：晴雨、氣壓計、風、溫度計。氣壓計和溫度計多畫一筆「平常在哪裡」 ---------- */
  const num = c => parseFloat($('small', c).textContent.replace(/[^\d.]/g, '')), path = (c, d, o = '') => `<path class="ensolab-${c}" d="${d}" ${o}/>`, use = (n, o = '') => `<use href="#ensolab-${n}" ${o}/>`;
  const RAIN = { w: [3, 1, 4], c: [1, 3, 0], e: [0, 3, 0], t: [2, 4, 2] };
  const sky = k => `<g transform="translate(0 -4)">${k ? (k === 1 ? use('sun', 'x="13" y="-9"') : '') + use('cloud') + path('d', Array.from({ length: k }, (_, i) => `M${29.5 + (i - (k - 1) / 2) * 8} 41l-3 9`).join('')) : use('sun')}</g>`;
  const dial = (v, v0) => { const pt = (v, r) => { const a = (v - 1012) * 14 * Math.PI / 180; return `${(28 + r * Math.sin(a)).toFixed(1)} ${(34 - r * Math.cos(a)).toFixed(1)}` }; return path('g', 'M9 41A20 20 0 1 1 47 41') + (v === v0 ? '' : path('a', `M${pt(v0, 20)}A20 20 0 0 ${+(v > v0)} ${pt(v, 20)}`)) + path('n', `M28 34L${pt(v, 13)}`) + '<circle class="ensolab-hub" cx="28" cy="34" r="3.4"/>' };
  const arrow = (a, b, y, w, dash) => { const k = Math.sign(a - b), h = 4 + 3.4 * w, o = `stroke-width="${1.7 + 1.7 * w}"`; return path('n', `M${a} ${y}H${b + k}`, o + (dash ? ' stroke-dasharray="3.5 5.5"' : '')) + path('n', `M${b + k * h} ${y - h}L${b} ${y}L${b + k * h} ${y + h}`, o) };
  const blow = (p, y) => y === 1 && p === 'w' ? arrow(48, 18, 18, .4) + arrow(8, 44, 38, .7, 1) : y === 1 && p === 'c' ? arrow(54, 34, 28, .8) + arrow(2, 22, 28, .8, 1) : [arrow(50, 6, 28, 1), arrow(46, 14, 28, .4), arrow(52, 4, 28, 2)][y];
  const tube = (f, f0, c) => { const Y = f => (37 - 27 * f).toFixed(1); return `<rect class="ensolab-tube" x="22.5" y="4" width="11" height="44" rx="5.5"/><circle class="ensolab-f ${c}" cx="28" cy="44" r="8.5"/>` + path(`f ${c}`, `M25 44V${Y(f)}a3 3 0 0 1 6 0V44Z`) + (f === f0 ? '' : path('t0', `M38 ${Y(f0)}h8`)) };
  const heat = v => v >= 28 ? 'ensolab-warm' : v <= 24 ? 'ensolab-cold' : '';      /* 和地圖同一套顏色：28°C 以上橘、24°C 以下藍 */
  const ICON = {
    '天氣': (p, y) => sky(RAIN[p][y]), '春雨': (p, y) => sky(RAIN.t[y]), '低空風向': blow, '氣壓': (p, y, c) => dial(num(c[y]), num(c[0])),
    '海溫': (p, y, c) => tube((num(c[y]) - 16) / 15, (num(c[0]) - 16) / 15, heat(num(c[y]))), '冬天氣溫': (p, y) => tube([.5, .78, .26][y], .5, ''),
    '東北季風': (p, y) => `<g transform="rotate(-40 28 28)">${[arrow(50, 6, 28, 1), arrow(46, 14, 28, .4), arrow(52, 4, 28, 2)][y]}</g>`,
    '颱風生成處': (p, y) => use('ty', 'x="9" y="0" width="44" height="44"')
  };

  /* ---------- 十二張讀數，每個地方、每種年份各一張 ---------- */
  const BIG = p => p === 't' ? ['冬天氣溫', '東北季風', '春雨', '颱風生成處'] : ['天氣', '氣壓', '低空風向', '海溫'], read = $('.ensolab-read', lab), panel = {};
  for (const p of P) YEAR.forEach((year, y) => {
    const { name, say, rows } = T[p], big = BIG(p), d = document.createElement('div');
    /* 東風的強弱併進風向那一格：方向沒變、風力變了，是最容易漏看的地方 */
    const east = c => y ? `<em class="${c.className}">東風${$('b', c).textContent}</em>` : `<small>東風${$('b', c).textContent}</small>`;
    const body = k => k === '低空風向' ? rows[k][y].innerHTML.replace('<small>吹東風</small>', '').replace(/(<small>|$)/, east(rows['東風'][y]) + '$1') : rows[k][y].innerHTML;
    const item = k => `<div class="${rows[k][y].className}"><dt>${k}</dt><dd>${body(k)}</dd>${big.includes(k) ? `<svg viewBox="0 0 56 56" aria-hidden="true" class="ensolab-i">${ICON[k](p, y, rows[k])}</svg>` : ''}</div>`;
    d.className = 'ensolab-panel'; d.dataset.y = y; d.innerHTML = `<div class="ensolab-head"><h3><span>${year}</span>的<wbr>${name}</h3><p class="ensolab-say">${say[y]}</p></div><dl class="ensolab-big">${big.map(item).join('')}</dl><dl class="ensolab-small">${Object.keys(rows).filter(k => !big.includes(k) && k !== '東風').map(item).join('')}</dl>`;
    read.append(d); panel[p + y] = d;
  });

  /* ---------- 單選鈕：方向鍵移動並選取，Tab 只停在選到的那一顆 ---------- */
  function radio(box, pick) {
    const b = $$('[role=radio]', box);
    box.addEventListener('click', e => { const i = b.indexOf(e.target.closest('[role=radio]')); if (i >= 0) pick(i) });
    box.addEventListener('keydown', e => { const i = b.indexOf(e.target), to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: b.length - 1 }[e.key]; if (i < 0 || to === undefined) return; e.preventDefault(); const k = (to + b.length) % b.length; pick(k); b[k].focus() });
    return i => b.forEach((x, k) => { x.setAttribute('aria-checked', k === i); x.tabIndex = k === i ? 0 : -1 });
  }
  const setYear = radio($('.ensolab-year', lab), y => { auto.stop(); show({ y }, lab) }), setPlace = [lab, cmp].map(r => radio($('.ensolab-place', r), i => { auto.stop(); show({ p: P[i] }, r) }));

  /* 兩段共用同一個地方；只念出使用者正在操作的那一段 */
  function show(o, from) {
    Object.assign(at, o); const { p, y } = at, t = T[p], i = P.indexOf(p), on = (l, f) => l.forEach((e, k) => e.classList.toggle('on', f(e, k)));
    lab.dataset.p = p; lab.dataset.y = y; setYear(y); setPlace.forEach(f => f(i));
    on($$('.ensolab-yr', lab), (e, k) => k === y); on($$('.ensolab-spot', lab), e => e.dataset.p === p); on(Object.values(panel), e => e === panel[p + y]); on(tables, e => e.dataset.p === p);
    if (from) $('[role=status]', from).textContent = from === lab ? `${YEAR[y]}的${t.name}：${BIG(p).map(k => k + $('b', t.rows[k][y]).textContent).join('，')}。` : `換成${t.name}，${t.sub}，三種年份的對照。`;
  }
  /* 沒有人動手時，三種年份照順序各停一下；按了哪一個就停在那一個。按鈕發亮：先是四個地方，再來是三種年份 */
  const auto = Tides.reel($('.ensolab-map', lab), $('.ensolab-auto', lab), 5, { name: '播放三種年份', next() { if (at.y > 1) return false; show({ y: at.y + 1 }) }, again: () => show({ y: 0 }) });
  show({}); [lab, cmp].forEach(r => { const box = $('.ensolab-place', r); $$('button', box).forEach((b, i) => Tides.hint(b, { on: box, wait: .8 + i * .14 })) }); Tides.hint($('.ensolab-year', lab), { wait: 6 });

  /* 地圖也可以直接點；畫面外就停下動畫 */
  const map = $('.ensolab-map', lab), box = $$('.ensolab-spot i', lab);
  map.addEventListener('click', e => { const near = box.map(b => { const r = b.getBoundingClientRect(); return Math.hypot(e.clientX - (r.left + r.right) / 2, e.clientY - (r.top + r.bottom) / 2) }); auto.stop(); show({ p: P[near.indexOf(Math.min(...near))] }, lab) });
  new IntersectionObserver(es => es.forEach(e => { lab.classList.toggle('ensolab-live', e.isIntersecting) })).observe(map);
  const near = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { near.disconnect(); [lab, cmp].forEach(e => e.classList.add('ensolab-near')) } }, { rootMargin: '100% 0px' }); near.observe(lab); near.observe(cmp);
});
/* 海流：夜裡的北太平洋，從太空往下看。捲動推著鏡頭走，也決定水流畫到哪裡；水流自己一直在動。
   座標：地心是原點、地球半徑是 1，x 軸指向東經 0 度、y 軸指向東經 90 度、z 軸指向北極。
   三層畫面用同一個鏡頭：著色器畫地球和水面上的光；第二張畫布畫不會動的細線，鏡頭動了才重畫；第三張畫布只畫順著細線跑的光點和箭頭。 */
Tides.add(() => {
  const el = document.querySelector('.current'); if (!el) return;
  const { ramp, mix, clamp, still } = Tides, { sin, cos, sqrt, hypot, asin, acos, tan, min, max, abs, floor, ceil, round, exp, pow, PI } = Math, rad = PI / 180;
  const $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)], frac = x => x - floor(x);
  const on = (lo, la) => [cos(la * rad) * cos(lo * rad), cos(la * rad) * sin(lo * rad), sin(la * rad)], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = hypot(...a) || 1; return a.map(v => v / l) }, add = (a, b, k) => a.map((v, i) => v + b[i] * k);
  const pin = $('.pin'), safe = $('.safe'), base = $('.current-base'), live = $('.current-live'), beats = $$('.beat'), at = beats.map(b => b.dataset.at.split(' ').map(Number));
  /* 一個數值（或一組）在捲動途中怎麼變：[進度, 值] 一組一組排，中間平滑地接起來 */
  const key = (p, ...k) => { let i = 0; while (i < k.length - 1 && p > k[i + 1][0]) i++; const [a, v] = k[i], n = k[i + 1]; return n ? mix(v, n[1], ramp(p, a, n[0])) : v };

  /* ---------- 海流的路徑：真實的經緯度。每 4 個數字是中線上的一點：東經、北緯、半寬（度）、冷暖（−1 冷、0 不冷不暖、1 暖）。
     順序就是水流的方向。窄的地方流得快、寬的地方流得慢，所以西側又窄又快，東側又寬又慢 ---------- */
  const NORTH = [237, 16.8, 4, -.4, 226, 14.4, 4.5, -.15, 210, 13.4, 4.6, .05, 192, 13.2, 4.6, .2, 174, 13.2, 4.4, .36, 157, 13, 4, .52, 143, 12.9, 3.3, .68, 133.4, 13.2, 2.5, .84,      /* 北赤道海流，往西 */
    127.6, 14.9, 1.7, .95, 124.6, 17.4, 1.2, 1, 122.9, 19.8, 1, 1, 122.15, 21.8, .86, 1, 122.5, 23.4, .82, 1, 123.05, 24.8, .82, 1, 124.5, 26.3, .85, 1, 126.9, 27.8, .88, 1, 129.2, 29.1, .88, 1, 131.6, 30.15, .92, 1, 134.3, 31.7, 1, 1, 137.2, 32.6, 1.05, 1, 139.9, 33.4, 1.1, 1,      /* 黑潮，往北 */
    142.5, 34.9, 1.3, 1, 146.2, 36.1, 1.8, .98, 152, 37.1, 2.6, .86, 162, 38.7, 3.8, .62, 176, 40.5, 4.7, .36, 192, 42, 5.1, .1, 207, 43.1, 5, -.2, 219, 43.3, 4.6, -.5,      /* 北太平洋海流，往東 */
    227, 42.2, 4.1, -.8, 231, 39.4, 3.7, -.97, 233.4, 36.4, 3.3, -1, 235.9, 33.4, 3.2, -1, 238.7, 30.2, 3.2, -1, 240.8, 26.8, 3.2, -1, 241.8, 23.2, 3.4, -.92, 240.9, 19.7, 3.7, -.7];      /* 加利福尼亞海流，往南 */
  const SOUTH = [270, -7.2, 3, -.45, 256, -5, 3.4, -.18, 238, -5, 3.6, .03, 220, -6, 3.6, .2, 202, -7.5, 3.5, .36, 186, -9.5, 3.2, .55, 172, -12.5, 2.6, .75,      /* 南赤道海流，往西 */
    162, -16.5, 1.9, .92, 156.8, -21, 1.3, 1, 155.1, -25.5, 1.05, 1, 154.7, -30, 1, 1, 153.7, -34.5, 1.05, 1, 153.7, -39, 1.3, .9,      /* 東澳大利亞海流，往南 */
    157.5, -43.8, 1.7, .7, 165, -48.4, 2, .42, 175, -51.2, 2.6, .15, 190, -51.7, 3.2, -.1, 210, -51.6, 3.6, -.3, 230, -51, 3.6, -.48, 250, -50, 3.6, -.66,      /* 西風漂流，往東 */
    266, -47.3, 3.4, -.86, 275.8, -42.8, 3.1, -1, 280.8, -37, 2.9, -1, 283.2, -31, 2.7, -1, 283.9, -25, 2.7, -1, 282.3, -19.2, 2.7, -.95, 278, -13.2, 2.8, -.78];      /* 祕魯海流，往北 */
  const SUMMER = [116.9, 20.2, .8, 1, 117.9, 21.5, .78, 1, 118.7, 22.6, .72, 1, 119.25, 23.6, .62, 1, 119.85, 24.5, .5, 1, 120.65, 25.6, .52, 1, 121.7, 26.9, .62, 1, 122.9, 28.3, .75, 1];      /* 夏天的海峽：南海海流，往北 */
  const WINTER = [122.5, 28.5, .62, -1, 121.45, 27.1, .55, -1, 120.55, 25.95, .5, -1, 119.8, 24.95, .46, -1, 119.05, 24.05, .48, -1, 118.2, 23.15, .52, -1, 117, 22.4, .58, -1, 115.6, 21.8, .65, -1];      /* 冬天的海峽：中國沿岸流，往南 */
  const DEEP = [-31, 61.5, 1.6, -1, -40, 56, 1.9, -1, -48, 49, 1.9, -1, -60, 39, 1.8, -1, -67, 28, 1.8, -1, -56, 15, 1.8, -1, -40, 4, 1.8, -1, -30, -8, 1.8, -1, -34, -22, 1.9, -1, -30, -37, 2, -1, -14, -48, 2.2, -1, 18, -52, 2.3, -1, 60, -53.5, 2.3, -1, 110, -57, 2.3, -1, 150, -60, 2.3, -1, 176, -56, 2.3, -1, 190, -42, 2.2, -1, 191, -24, 2.1, -1, 186, -5, 2.1, -1, 178, 15, 2.1, -1, 179, 34, 2.2, -1];      /* 溫鹽環流的深層：在北大西洋沉下去，繞過非洲南方，到北太平洋 */
  const SHALLOW = [186, 41, 1.6, .3, 204, 36, 1.6, .3, 212, 24, 1.6, .3, 204, 11, 1.5, .3, 180, 4, 1.4, .3, 152, 3, 1.2, .3, 134, 2, .9, .3, 127, -1, .7, .3, 125.5, -6, .7, .3, 121, -10.5, .9, .3, 100, -13, 1.4, .3, 70, -14, 1.5, .3, 48, -28, 1.4, .3, 34, -37.5, 1.4, .3, 14, -36, 1.5, .3, -6, -23, 1.6, .3, -28, -5, 1.5, .3, -45, 8, 1.5, .3, -59, 19, 1.4, .3, -73, 27.5, 1.3, .3, -73, 34.5, 1.3, .3, -58, 40.5, 1.5, .3, -36, 48, 1.6, .3, -18, 56, 1.6, .3, -14, 63, 1.4, .3];      /* 較淺的水回到北大西洋 */
  const TRADE = [236, 28.5, 8, 0, 214, 22.5, 8, 0, 190, 17, 7.5, 0, 166, 13.5, 7, 0, 148, 12, 6.5, 0], WEST = [142, 41, 4, 0, 160, 46.5, 4.4, 0, 180, 50, 4.6, 0, 202, 52, 4.6, 0, 224, 52.5, 4.4, 0];
  const MONSOON = [116.2, 22.1, 1.15, 0, 117.5, 24, 1.15, 0, 119, 26, 1.15, 0, 120.8, 28.2, 1.15, 0];

  const ang = (a, b) => 2 * asin(min(1, hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2)) / rad;
  /* 把中線變成一束 n 條細線。P：每一點的位置；T：水走到這一點要多久（0–1）；time：走完全程的時間，以「黑潮走一度」為單位；S：把每一點往右推多少（黑潮夏天離岸較遠） */
  function bundle(c, n, { loop = false, step = 1.2, fine = 0, speed = 1, lift = 1, sway = .10, skew = .3 } = {}) {
    const m = c.length / 4, pick = i => loop ? (i + m) % m : min(m - 1, max(0, i)), Q = [], tw = on(122.6, 24);
    for (let i = 0; i < (loop ? m : m - 1); i++) for (let j = 0; j < 24; j++) { const t = j / 24; Q.push([0, 1, 2, 3].map(f => { const [a, b, d, e] = [-1, 0, 1, 2].map(k => c[pick(i + k) * 4 + f]); return .5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3) })) }
    Q.push(loop ? Q[0] : c.slice(-4)); const M = Q.length - 1, U = Q.map(q => on(q[0], q[1])), g = [0], s = [0];
    for (let i = 0; i < M; i++) { const d = ang(U[i], U[i + 1]), w = Q[i][2], v = speed * pow(.9 / w, .72) * (Q[i][3] < 0 ? 1 + .3 * Q[i][3] : 1), gap = fine ? mix(fine, step, ramp(ang(U[i], tw), 6, 15)) : step; g.push(g[i] + d / gap); s.push(s[i] + d / v) }
    const K = ceil(g[M]) + 1, N = n + 1, P = new Float32Array(N * K * 3), T = new Float32Array(K), H = new Float32Array(K), G = new Float32Array(K), B = new Float32Array(K), S = new Float32Array(K * 3), E = Array.from({ length: N }, (_, i) => i === n ? 0 : 2 * (i + .5) / n - 1);
    for (let k = 0, i = 0; k < K; k++) {
      const x = g[M] * k / (K - 1); while (i < M - 1 && g[i + 1] < x) i++; const t = clamp((x - g[i]) / (g[i + 1] - g[i])), z = f => mix(Q[i][f], Q[i + 1][f], t), p = on(mix(Q[i][0], Q[i + 1][0], t), z(1)), w = i => U[loop ? (i + M) % M : clamp(i, 0, M)], r = unit(cross(add(w(i + 7), w(i - 6), -1), p)), wide = z(2) * rad, j = k / (K - 1);
      T[k] = mix(s[i], s[i + 1], t) / s[M]; H[k] = z(3); G[k] = i / 24 + t / 24; B[k] = z(2); const push = fine ? .3 * rad * ramp(-abs(z(1) - 23.4), -3.4, -1.6) * (ang(p, tw) < 9 ? 1 : 0) : 0; S.set(r.map(v => v * push), k * 3);
      for (let l = 0; l < N; l++) { let u = E[l]; if (l < n) { u += sway * (sin(2 * PI * ((2 + l % 3) * j + l * .618)) + .6 * sin(2 * PI * ((5 + l % 4) * j + l * .381))); u += skew * (u * u - 1) * .5 } P.set(unit(add(p, r, wide * u)).map(v => v * lift), (l * K + k) * 3) }
    }
    return { n, K, P, T, H, G, B, S, N, time: s[M], loop, X: new Float32Array(N * K), Y: new Float32Array(N * K), V: new Float32Array(N * K) };
  }
  const leg = (b, c) => { let k = 0; while (k < b.K - 1 && b.G[k] < c) k++; return k / (b.K - 1) };      /* 第 c 個控制點在全程的哪裡 */
  const tau = (b, x) => { const k = clamp(x) * (b.K - 1), i = min(b.K - 2, floor(k)); return mix(b.T[i], b.T[i + 1], k - i) };

  /* ---------- 鏡頭 ---------- */
  let W = 0, H = 0, BAR = 48, wide = false, box, tops, right, head;
  function measure() {
    W = pin.clientWidth; H = pin.clientHeight; BAR = document.querySelector('.bar')?.offsetHeight || 48; wide = W >= 960 || W > H * 1.25; tops = beats.map(b => b.offsetTop); right = max(...beats.map(b => b.offsetLeft + b.offsetWidth)); head = tops[0] + beats[0].offsetHeight;
    const low = min(...tops.slice(1, -1)); box = wide ? { x0: right + 16, x1: W, y0: BAR, y1: safe.clientHeight } : { x0: 0, x1: W, y0: BAR, y1: low - 10 }; box.w = box.x1 - box.x0; box.h = box.y1 - box.y0;
    const d = min(2, devicePixelRatio || 1); for (const c of [base, live]) { const w = round(W * d), h = round(H * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h } c.getContext('2d').setTransform(d, 0, 0, d, 0, 0) }
    size = {}; tagEls.forEach((e, k) => size[k] = [e.offsetWidth, e.offsetHeight]);
  }
  /* 遠景：從很高的地方正對著 (lo, la) 看，地球在畫面上的半徑是 R 像素，圓心在 (x, y) */
  const FAR = 5, far = (lo, la, R, x, y) => ({ lo, la, tilt: 0, r: FAR - 1, S: R * sqrt(FAR * FAR - 1) / (FAR - 1), x, y });
  /* 近景：離地面不遠，往北斜斜看過去，地平線在畫面上方。S 是一弧度等於幾像素 */
  const near = (lo, la, S, x, y, hz) => ({ lo, la, tilt: 38 * rad, r: (y - hz) / tan(31.6 * rad) / S, S, x, y });
  function shots() {
    const { x0, y0, w, h } = box, cx = wide ? x0 + w * .5 : W * .5, u = wide ? min(h, w * 1.05) : W, top = y0 + (wide ? h * .06 : 40);
    /* 第 i 段字幕讓出來的地方：中心的高度、放得下多大的地球、近景的比例 */
    const zone = i => { const b = wide ? box.y1 : tops[i] - 10, h = b - y0; return { y: (y0 + b) / 2, R: min(h * .46, w * .54), s: wide ? min(w / (9.5 * rad), h / (8.4 * rad)) : min(w / (5.5 * rad), h / (7.4 * rad)), ty: y0 + h * .59, hz: y0 + h * .085 } }, z4 = zone(4), z5 = zone(5), z6 = zone(6), z7 = zone(7), z8 = zone(8);
    /* 寬螢幕的字幕在左邊，地球的左緣要讓開；圓心往右移多少，看的經度就跟著往東轉一點 */
    const cap = (lo, la, R, t) => { const d = wide ? max(0, x0 + 6 - cx + R) : 0; return far(lo + asin(min(.9, d / R)) / rad * .85, la, R, cx + d, t + R) }, a = at, last = tops[beats.length - 1];
    const t0 = wide ? y0 + h * .12 : max(head + 30, H * .47), r0 = wide ? z4.R * 1.02 : min(W * .545, (H - t0) * .5), gx = wide ? min(cx + r0 * .035, W - r0 * .99) : cx + r0 * .035;      /* 片頭：標題在上面，整顆地球在下面 */
    /* 第三個數字是 1：飛得很遠的那兩段，走過去的速度已經有快慢了，這裡就等速，中間才不會甩得太快 */
    return [
      [0, far(178, 5, r0, gx, t0 + r0)],
      [a[0][1], far(192, 4, r0 * 1.02, gx, t0 + r0 - 4)],
      [a[1][0] - .005, cap(214, -7, u * (wide ? .66 : 1.05), top)],
      [a[1][1], cap(162, -7, u * (wide ? .66 : 1.05), top)],
      [a[2][0] + .02, cap(134, -15, u * (wide ? .86 : 1.7), top)],
      [a[2][1], cap(130, -14, u * (wide ? .86 : 1.7), top)],
      [a[3][0] + .025, cap(158, -3, u * (wide ? .66 : 1.02), top)],
      [a[3][1] - .02, cap(219, 0, u * (wide ? .66 : 1.02), top)],
      [a[4][0] + .02, far(194, -3, z4.R, cx, z4.y)],
      [a[4][1], far(190, -3, z4.R, cx, z4.y)],
      [a[5][1], far(185, -1, z5.R, cx, z5.y)],
      [mix(a[5][1], a[6][0], .55), far(134, 16, z6.R * 1.9, cx, z6.y + z6.R * .2)],
      [a[6][0] + .02, near(122.15, 23.75, z6.s, cx, z6.ty, z6.hz)],
      [a[6][1], near(122.15, 23.75, z6.s, cx, z6.ty, z6.hz)],
      [a[7][0] + .02, near(121, 23.9, z7.s * .96, cx, z7.ty, z7.hz)],
      [a[7][1], near(121, 23.9, z7.s * .96, cx, z7.ty, z7.hz)],
      [a[8][0] - .002, far(-24, 12, z8.R * .92, cx, z8.y), 1],
      [a[8][0] + .02, far(-20, 8, z8.R * .92, cx, z8.y)],
      [a[8][1], far(30, -16, z8.R * .92, cx, z8.y)],
      [a[9][0] + .004, far(182, 2, wide ? z8.R : min(W * .46, (last - y0) * .47), cx, wide ? z8.y : (y0 + last) / 2), 1]
    ];
  }
  let film, dark;      /* dark：直式畫面裡，字幕後面那塊黑從哪個高度開始 */
  function view(p) {
    let i = 0; while (i < film.length - 2 && p > film[i + 1][0]) i++; const [a, A] = film[i], [b, B, even] = film[i + 1], t = even ? clamp((p - a) / (b - a)) : ramp(p, a, b), lin = k => mix(A[k], B[k], t), lg = k => A[k] * pow(B[k] / A[k], t), lo = lin('lo') * rad, la = lin('la') * rad, tilt = lin('tilt'), r = lg('r'), S = lg('S');
    const T = [cos(la) * cos(lo), cos(la) * sin(lo), sin(la)], N = [-sin(la) * cos(lo), -sin(la) * sin(lo), cos(la)], F = add(T.map(v => -cos(tilt) * v), N, sin(tilt)), Y = add(T.map(v => sin(tilt) * v), N, cos(tilt)), C = add(T, F, -r);
    return { x: lin('x'), y: lin('y'), f: S * r, S, C, F, Y, X: cross(F, Y), D: hypot(...C), near: ramp(tilt, 0, 30 * rad) };
  }
  function shot(v, P) { const q = add(P, v.C, -1), z = dot(q, v.F); return [v.x + v.f * dot(q, v.X) / z, v.y - v.f * dot(q, v.Y) / z, z > .01 ? dot(P, v.C) - 1 : -1] }
  function project(b, v, push = 0) {
    const { P, X, Y, V, K, N, S } = b, [a, c, d] = v.C, [e, f, g] = v.X, [h, i, j] = v.Y, [l, m, n] = v.F;
    for (let q = 0, o = 0; q < N * K; q++, o += 3) { const k = (q % K) * 3, x = P[o] + push * S[k], y = P[o + 1] + push * S[k + 1], z = P[o + 2] + push * S[k + 2], A = x - a, B = y - c, D = z - d, w = A * l + B * m + D * n; X[q] = v.x + v.f * (A * e + B * f + D * g) / w; Y[q] = v.y - v.f * (A * h + B * i + D * j) / w; V[q] = w > .02 ? x * a + y * c + z * d - 1 : -1 }
  }

  /* ---------- 地球 ---------- */
  const FRAG = `
uniform vec3 C,X,Y,Z,A,L,Q;uniform vec4 G,E;uniform float seen,fade,sort,shine;uniform sampler2D earth,tw,glow,deep;
const float PI=3.14159265,TAU=6.28318531;
vec3 stars(vec3 d,float s){
  vec3 a=abs(d);vec2 u;float f;if(a.z>a.x&&a.z>a.y){u=d.xy/a.z;f=sign(d.z);}else if(a.x>a.y){u=d.yz/a.x;f=3.+sign(d.x)*.5;}else{u=d.xz/a.y;f=5.+sign(d.y)*.5;}
  u=u*26.+f*41.;vec2 i=floor(u);float k=hash(i);if(k<.88)return vec3(0.);
  vec2 o=vec2(hash(i+3.1),hash(i+7.7))*.8+.1;float z=length(u-i-o)/(26.*s);return mix(vec3(.72,.84,1.),vec3(1.,.96,.9),hash(i+1.7))*exp(-z*z)*pow((k-.88)/.12,4.)*.8;}
void main(){
  vec2 q=gl_FragCoord.xy/R.y,p=(q-A.xy)/A.z;float px=1./(A.z*R.y);vec3 d=normalize(Z+X*p.x+Y*p.y);
  float b=dot(C,d),k=dot(C,C),h=b*b-k+1.,far=-b,alt=sqrt(max(0.,k-b*b))-1.;       /* alt：視線離地面最近的地方有多高 */
  vec3 c=stars(d,px)*.55;
  if(b<0.){
    vec3 n=normalize(C+d*far);float l=smoothstep(-.55,.95,dot(n,L)),e=max(alt,0.);
    c+=(vec3(.34,.66,1.)*.55*exp(-e*150.)+vec3(.07,.24,.72)*.22*exp(-e*34.)+vec3(.03,.09,.30)*.10*exp(-e*7.))*(.10+l);       /* 大氣：貼著地面一條亮線，往外很快變暗 */
    if(h>0.){
      n=C+d*(far-sqrt(h));float v=asin(clamp(n.z,-1.,1.))/PI+.5,a=atan(-n.y,-n.x);
      /* atan 有一條接縫，所以左、右兩半各取一次貼圖，接縫永遠落在用不到的那一半 */
      vec3 e0=texture2D(earth,vec2(atan(n.y,n.x)/TAU+.5,v)).rgb,e1=texture2D(earth,vec2(a/TAU+1.,v)).rgb,e=n.x>0.?e0:e1;
      float land=1.-smoothstep(.12,.34,(e.b-e.r)/(e.b+e.r+.02)),lum=dot(e,vec3(.3,.59,.11)),shelf=smoothstep(.10,.62,e.b)*(1.-land);
      /* 臺灣附近改用向量海岸線畫成的貼圖，拉近看才清楚 */
      vec2 u=vec2(((a+PI)*57.29578-115.)/11.,((v-.5)*180.-19.)/10.);vec4 m=texture2D(tw,u);vec2 g=smoothstep(vec2(0.),vec2(.07),u)*smoothstep(vec2(1.),vec2(.93),u);float w=n.x<0.?g.x*g.y*seen:0.;
      land=mix(land,smoothstep(.5-Q.y,.5+Q.y,m.r),w);
      float day=smoothstep(-.45,.95,dot(n,L)),f=1.-clamp(-dot(n,d),0.,1.),s=max(dot(n,normalize(L-d)),0.),edge=land*(1.-land)*4.;
      vec3 sea=vec3(.0006,.0022,.0070)+vec3(.0010,.0062,.0180)*shelf;sea=sea*(.35+1.2*day)+vec3(.30,.60,1.)*shine*(.05*pow(s,40.)+.02*pow(s,10.));
      float tai=m.b*w;vec3 rock=vec3(.92,.98,1.08)*(.022+.034*smoothstep(0.,.8,lum))*(.30+1.05*day)*mix(1.,.45+1.5*m.g,w)*mix(1.-.25*shine,1.7,tai);
      vec3 to=n-E.xyz;float by=E.w*exp(-dot(to,to)*70.);      /* 正在往前長的那一端，照亮附近的海面和海岸 */
      vec3 o=mix(sea,rock,land)+vec3(.50,.66,.82)*edge*(.020*(.4+day)+.16*by+shine*mix(.02,.16,tai))+vec3(.10,.13,.17)*by*.30*mix(1.,.5,land);
      /* 水流的光映在海面上。a 通道是「這裡在整圈的哪裡」，和目前畫到哪裡相比，還沒到的地方不亮 */
      vec4 r=texture2D(glow,vec2(atan(n.y,n.x)/TAU,v));vec2 F=n.z>.07?G.xy:G.zw;float lit=F.x*(1.-smoothstep(F.y-.045,F.y,r.a));r.rgb*=r.rgb;o+=r.rgb*lit*mix(1.,.22,land)*mix(1.,.12+2.2*(max(r.r,r.b)-min(r.r,r.b))/(max(r.r,r.b)+.02),sort);
      vec4 t=texture2D(deep,vec2(atan(n.y,n.x)/TAU,v));o+=t.rgb*t.rgb*Q.x*(1.-smoothstep(Q.z-.03,Q.z+.01,t.a))*mix(1.,.10,land);
      o+=vec3(.09,.30,.84)*pow(f,4.)*(.04+.46*day);
      c=mix(c,o*seen,clamp(.5-alt/(px*far),0.,1.));      /* 貼圖還沒好的時候，先看到一顆邊緣發亮的黑色圓球 */
    }
  }
  gl_FragColor=vec4(film(c*fade,gl_FragCoord.xy),1.);}`;

  const COAST = '0 1000 666 0 6 -5 -4 -4 -9 5 -10 -3 18 -10 -6 -11 -26 -1 -21 14 16 -13 -4 -4 15 2 10 -4 7 -16 -7 -1 10 -1 -3 -4 8 -10 -5 -7 -11 6 -9 -3 -8 -15 -13 18 6 4 -9 1 -4 -7 -11 -1 10 -2 0 -4 -15 -25 -36 5 -5 7 3 -8 25 -7 3 -8 -15 -16 -8 4 4 -10 -8 -9 8 -9 -4 -10 -9 2 -5 -6 5 -2 -3 -12 -10 2 1 -5 -13 7 1 8 -9 -1 1 -4 -3 3 -2 -8 17 2 0 -6 7 -3 -5 0 4 -1 -3 -4 -14 3 4 -7 -6 -2 4 -4 -11 -2 9 -1 -2 -5 -19 -2 -1 -6 11 -4 -3 -4 5 -4 -5 -3 3 -4 -17 -4 -11 -9 0 8 13 5 10 15 -15 -1 -3 -13 -4 -1 -3 6 -4 -2 5 10 -4 3 5 3 -7 -2 -2 -9 -7 7 3 -11 -14 9 -3 -8 6 -3 -7 -2 1 -4 5 -5 14 4 8 -16 -6 -4 -11 9 -8 -6 8 0 3 -12 7 1 8 10 1 -5 11 -2 -16 -8 -14 -1 2 -5 -21 -24 -37 17 11 -6 5 -12 8 -3 11 2 8 8 18 -4 -10 -16 -3 3 5 -11 -3 -7 -14 0 4 -13 9 2 -1 -9 6 -3 2 -10 -7 -2 0 13 -4 -1 0 -8 -6 -1 3 10 -6 -3 0 7 -9 2 2 6 -7 1 -7 -12 -14 -6 7 -9 3 3 0 -10 8 7 7 -7 -8 -3 1 -5 -16 3 3 -7 -5 -3 -4 5 -3 -2 4 8 -10 1 6 5 -15 -4 9 -6 -3 -7 -9 -4 10 -7 5 5 2 -9 -11 -1 4 -8 -16 2 -7 -5 1 6 -6 5 0 -8 -10 2 7 -12 6 4 6 -6 -7 -8 -5 1 2 -9 -7 -6 -16 10 0 7 -3 -9 -12 -1 -6 -6 -6 15 -5 -11 -7 4 0 -6 -7 -1 9 -3 -4 -7 -23 2 12 -9 13 3 -2 -8 7 1 4 -8 -15 -10 -4 5 -3 -2 3 -3 -5 -13 -14 -12 5 11 -4 -1 0 6 -4 -4 -5 3 4 -2 -1 -9 -11 -21 -2 16 -15 5 7 -12 -6 -5 -15 0 -2 -16 -3 7 -1 -6 -14 -8 -1 10 -12 -4 -3 5 -5 -5 0 -16 -10 -10 -25 7 5 -10 18 1 5 -9 -13 4 5 -4 -7 -8 -4 8 -10 -1 9 -2 -7 -10 3 -9 -7 -8 -28 4 7 -2 -14 -11 -4 -2 2 6 -8 4 4 -6 -27 -12 -1 7 -12 6 5 5 -17 -8 -1 5 -14 3 7 -3 -1 -5 14 1 -8 -9 3 -6 3 3 -1 -7 -21 2 -3 4 7 6 -18 0 9 6 0 5 -15 -8 1 -4 -11 2 -7 -10,691 595 -10 -17 0 -14 7 -4 -4 -1 0 -11 -6 -5 -1 -12 -16 -23 2 -7 -23 -86 -22 -37 -23 -25 -7 -18 -4 -45 -7 6 -7 -1 0 16 -13 26 -28 21 4 -3 -8 9 -11 34 3 5 -6 -2 -2 4 -3 -1 4 6 -4 5 9 17 -2 4 3 0 -4 16 7 25 51 84 13 6 20 36 35 13 6 -2 -4 5 14 10 16 -13 21 -5 1 -9 9 -2,485 654 -5 -2 5 -6 -8 -1 -1 -5 -7 4 1 7 8 1 -5 1 -4 6 7 7 11 -10,881 539 12 -2 -6 -11 -19 3 1 3 5 0 3 10,247 475 6 -1 -11 -9 1 -7 -11 -1 5 5 2 6 -5 1 3 8,653 32 2 -4 -5 -2 -9 4 -6 7 5 3 12 -1,626 914 2 -5 -9 -5 -7 10 9 7 5 0,933 558 -12 -24 -7 0 -4 10 11 1,339 552 6 -1 1 -8 -18 -3 0 8 10 -1,1039 578 5 -4 -18 -1 1 13,207 447 6 1 0 -8 -16 2 0 3,309 556 10 -6 -8 -7 -4 3,431 704 9 -6 -13 2 -6 10,465 460 2 -5 -10 -1 -2 5,688 177 -8 -8 2 10 5 5,435 657 -2 -13 -3 -2 -2 6,621 18 5 -13 -2 -3 -4 5,455 621 -1 -4 -8 3 1 5,698 58 0 -8 -7 3,701 149 -4 -11 -5 0,656 304 1 -3 -7 5 7 2';
  const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  /* 臺灣附近的貼圖：東經 115–126 度、北緯 19–29 度。R 是陸地，G 是山的明暗（中央山脈的走向是真的，起伏是示意），B 是臺灣島 */
  function island() {
    const n = 1024, c = sheet(n, n), x = c.getContext('2d', { willReadFrequently: true }), X = lo => (lo - 115) / 11 * n, Y = la => (29 - la) / 10 * n;
    const shapes = COAST.split(',').map(s => { const v = s.split(' ').map(Number), p = new Path2D(); let a = 0, b = 0; for (let i = 0; i < v.length; i += 2) { a += v[i]; b += v[i + 1]; p.lineTo(X(115 + a / 100), Y(19 + b / 100)) } p.closePath(); return p });
    x.fillStyle = '#000'; x.fillRect(0, 0, n, n); x.globalCompositeOperation = 'lighter'; x.fillStyle = '#f00'; shapes.forEach(p => x.fill(p)); x.fillStyle = '#00f'; x.lineWidth = 10; x.strokeStyle = '#00f'; x.fill(shapes[1]); x.stroke(shapes[1]); x.globalCompositeOperation = 'source-over';
    const im = x.getImageData(0, 0, n, n), D = im.data, x0 = round(X(119.9)), x1 = round(X(122.2)), y0 = round(Y(25.4)), y1 = round(Y(21.8)), w = x1 - x0, h = y1 - y0, E = new Float32Array(w * h), ridge = [[121.68, 24.72], [121.42, 24.38], [121.24, 23.98], [121.05, 23.5], [120.92, 23.1], [120.78, 22.62], [120.8, 22.2]].map(([a, b]) => [X(a) - x0, Y(b) - y0]);
    const hash = (i, j) => { const s = sin(i * 127.1 + j * 311.7) * 43758.5453; return s - floor(s) }, soft = t => t * t * (3 - 2 * t), noise = (a, b) => { const i = floor(a), j = floor(b), u = soft(a - i), v = soft(b - j); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) }, crest = (a, b) => 1 - abs(2 * noise(a, b) - 1);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let d = 1e9; for (let k = 0; k < ridge.length - 1; k++) { const [a, b] = ridge[k], [e, f] = ridge[k + 1], t = clamp(((i - a) * (e - a) + (j - b) * (f - b)) / ((e - a) ** 2 + (f - b) ** 2)); d = min(d, hypot(i - a - (e - a) * t, j - b - (f - b) * t)) } const q = exp(-((d / 27) ** 2)); E[j * w + i] = q * (.35 + .5 * crest(i / 17, j / 21) + .3 * crest(i / 7 + 9, j / 8)) + .1 * noise(i / 12, j / 12) }
    for (let i = 1; i < n * n * 4; i += 4) D[i] = 128;
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const a = j * w + i, dx = (E[a + 1] - E[a - 1]) * 5, dy = (E[a - w] - E[a + w]) * 5; D[((j + y0) * n + i + x0) * 4 + 1] = 255 * clamp(.12 + .62 * max(0, (-.55 * dx + .45 * dy + .7) / sqrt(1 + dx * dx + dy * dy)) + E[a] * .22) }
    x.putImageData(im, 0, 0); return c;
  }
  const HOT = [255, 138, 60], COOL = [86, 178, 255], WHITE = [214, 228, 244], tint = (h, a = WHITE) => a.map((v, i) => round(mix(v, (h > 0 ? HOT : COOL)[i], min(1, abs(h)) ** .85)));
  /* 把一束水流抹成一條柔和的光，存成全球的經緯度貼圖。a 通道記「在全程的哪裡」 */
  function halo(w, h, list) {
    const im = new ImageData(w, h), D = im.data, I = new Float32Array(w * h);
    for (const { b, rgb, gain, spread } of list) for (let k = 0; k < b.K; k++) {
      const o = (b.n * b.K + k) * 3, x = b.P[o], y = b.P[o + 1], z = b.P[o + 2], la = asin(z) / rad, lo = Math.atan2(y, x) / rad, s = max(b.B[k] * spread, 500 / w), R = s * 2.6, col = rgb || tint(b.H[k]), g = gain * pow(1.3 / max(1.3, b.B[k]), .8);
      for (let j = max(0, floor((90 - la - R) / 180 * h)); j <= min(h - 1, (90 - la + R) / 180 * h); j++) { const q = 90 - (j + .5) / h * 180, m = cos(min(89, abs(q)) * rad); for (let i = floor((lo - R / m) / 360 * w); i <= (lo + R / m) / 360 * w; i++) { const u = ((i + .5) / w * 360 - lo) * m, e = g * exp(-(u * u + (q - la) ** 2) / (s * s)), a = j * w + ((i % w) + w) % w; if (e > I[a]) { I[a] = e; for (let c = 0; c < 3; c++) D[a * 4 + c] = min(255, col[c] * e); D[a * 4 + 3] = 255 * k / (b.K - 1) } } }
    }
    return im;
  }

  /* ---------- 兩張畫布：細線、光點 ---------- */
  const bx = base.getContext('2d'), lx = live.getContext('2d'), LEVEL = 9, COL = Array.from({ length: LEVEL }, (_, i) => `rgb(${tint(i / 4 - 1)})`), level = h => clamp(round((h + 1) * 4), 0, LEVEL - 1); let unitPx = 1;
  /* 光點的頭：先畫好的小光暈，一種顏色一個 */
  const dots = sheet(LEVEL * 48, 48); { const x = dots.getContext('2d'); for (let i = 0; i < LEVEL; i++) { const g = x.createRadialGradient(i * 48 + 24, 24, 0, i * 48 + 24, 24, 23), c = tint(i / 4 - 1); g.addColorStop(0, '#fff'); g.addColorStop(.13, '#fff'); g.addColorStop(.24, `rgba(${c},.75)`); g.addColorStop(.5, `rgba(${c},.18)`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(i * 48, 0, 48, 48) } }
  const seenAt = (b, q) => b.V[q] > 0 && b.X[q] > -60 && b.X[q] < W + 60 && b.Y[q] > -60 && b.Y[q] < H + 60;
  const lag = (b, i) => dice[i + 40] * b.K * .03;      /* 往前長的時候，每一條線的頭參差不齊 */
  /* 一束細線。to：畫到全程的哪裡（0–1）。同一小段的線顏色相同，合成一筆畫，省得多 */
  function threads(c, b, a, { to = 1, lw = 1, col, ends = 0, sort = 0 } = {}) {
    const { K, n, X, Y, H } = b, STEP = 6, last = to * (K - 1); c.lineWidth = lw * unitPx;
    for (let g = 0; g < 3; g++) for (let k0 = 0; k0 < min(last, K - 1); k0 += STEP) {
      let any = false; c.beginPath();
      for (let i = g; i < n; i += 3) { const stop = to >= 1 ? K - 1 : last - lag(b, i), o = i * K; let pen = false; for (let k = k0; k < min(k0 + STEP, stop); k++) { const q = o + k; if (!seenAt(b, q) || b.V[q + 1] <= 0) { pen = false; continue } if (!pen) { c.moveTo(X[q], Y[q]); pen = true } const t = min(1, stop - k); c.lineTo(mix(X[q], X[q + 1], t), mix(Y[q], Y[q + 1], t)); any = true } }
      if (!any) continue; const m = min(K - 1, k0 + STEP / 2), e = ends ? ramp(m / K, 0, ends) * ramp(1 - m / K, 0, ends) : 1; c.strokeStyle = col || COL[level(H[m])]; c.globalAlpha = min(1, a * e * [1.35, .95, .7][g] * mix(1, .22 + 1.5 * H[m] * H[m], sort)); c.stroke();
    }
    c.globalAlpha = 1;
  }
  /* 水走了多久 → 在第 i 條線的哪裡 */
  let hx = 0, hy = 0, hk = 0; function spot(b, i, t) { const { T, K, X, Y, V } = b; if (b.loop) t = frac(t); else if (t < 0 || t > 1) return false; let a = 0, z = K - 1; while (z - a > 1) { const m = (a + z) >> 1; T[m] <= t ? a = m : z = m } const q = i * K + a; hk = a + clamp((t - T[a]) / (T[z] - T[a] || 1)); if (V[q] <= 0 || V[q + 1] <= 0) return false; const f = hk - a; hx = mix(X[q], X[q + 1], f); hy = mix(Y[q], Y[q + 1], f); return true }
  const TAIL = 8, dice = Float32Array.from({ length: 200 }, (_, j) => frac(sin(j * 91.7 + 3.1) * 43758.5453)), pts = new Float32Array(200 * TAIL * 2), lv = new Uint8Array(200), al = new Float32Array(200), ok = new Uint8Array(200);
  /* 光點：m 顆，在全程的 [a, z] 這一段來回補上。尾巴的長度和流速成正比，看長短就知道快慢。front：海流正在往前畫，每條線的頭各一顆 */
  function comets(c, b, clock, alpha, m, tail, { a = 0, z = 1, to = 1, size = 1, sort = 0, front } = {}) {
    if (alpha < .01) return; if (front !== undefined) { if (front <= 0 || front >= 1) return; m = b.n } const whole = b.loop && z - a >= 1, span = z - a, len = tail / b.time, lim = to >= 1 ? 2 : tau(b, to);
    for (let j = 0; j < m; j++) {
      const f = frac(j * .6180340 + clock / (b.time * span)), t = front ? tau(b, front - lag(b, j) / (b.K - 1)) : a + f * span, i = front ? j : floor(dice[j] * b.n); al[j] = (whole ? 1 : ramp(f, 0, .12) * (1 - ramp(f, .86, 1))) * (t > lim || (front && t <= 0) ? 0 : 1) * alpha; ok[j] = 0; if (al[j] < .02) continue;
      for (let s = 0; s < TAIL; s++) { const g = t - len * (1 - s / (TAIL - 1)); if (!spot(b, i, whole && !front && to >= 1 ? g : max(a, g))) { ok[j] = s === TAIL - 1 ? 0 : ok[j]; pts[(j * TAIL + s) * 2] = NaN; continue } pts[(j * TAIL + s) * 2] = hx; pts[(j * TAIL + s) * 2 + 1] = hy; ok[j] = 1 } if (Number.isNaN(pts[(j * TAIL + TAIL - 1) * 2])) ok[j] = 0; { const e = b.H[round(hk)]; lv[j] = level(e); al[j] *= mix(1, .15 + .85 * e * e, sort) }
    }
    c.lineCap = 'round';
    for (let s = 0; s < TAIL - 1; s++) { const q = (s + 1) / (TAIL - 1); c.lineWidth = (.5 + 1.35 * q) * size * unitPx; for (let l = 0; l < LEVEL; l++) { let top = 0; for (let j = 0; j < m; j++) { if (!ok[j] || lv[j] !== l) continue; const o = (j * TAIL + s) * 2; if (Number.isNaN(pts[o])) continue; if (!top) c.beginPath(); top = max(top, al[j]); c.moveTo(pts[o], pts[o + 1]); c.lineTo(pts[o + 2], pts[o + 3]) } if (top) { c.strokeStyle = COL[l]; c.globalAlpha = top * q * q * .85; c.stroke() } } }
    for (let j = 0; j < m; j++) if (ok[j]) { const o = (j * TAIL + TAIL - 1) * 2, r = 6.2 * size * unitPx; c.globalAlpha = al[j]; c.drawImage(dots, lv[j] * 48, 0, 48, 48, pts[o] - r, pts[o + 1] - r, r * 2, r * 2) }
    c.globalAlpha = 1;
  }
  const vee = (c, x, y, an, q) => { c.moveTo(x - cos(an + .62) * q, y - sin(an + .62) * q); c.lineTo(x, y); c.lineTo(x - cos(an - .62) * q, y - sin(an - .62) * q) };
  /* 箭頭：停在幾個固定的位置附近，順著水流慢慢往前，淡出後再從後面補上。定格時也看得出方向 */
  function arrows(c, b, clock, alpha, slots, { to = 1, q = wide ? 7.4 : 6, drift = 5, i = b.n, line = wide ? 1.9 : 1.7, col = '#fff' } = {}) {
    if (alpha < .01) return; slots.forEach((x, j) => { if (x > to - .01) return; const f = still.matches ? .5 : frac(clock / drift + j * .37), t = tau(b, x) + (f - .5) * drift / b.time, a = alpha * pow(sin(PI * f), .55); if (a < .03 || !spot(b, i, t - .3 / b.time)) return; const x0 = hx, y0 = hy; if (!spot(b, i, t)) return; const an = Math.atan2(hy - y0, hx - x0);
      c.globalCompositeOperation = 'source-over'; c.beginPath(); vee(c, hx, hy, an, q * unitPx); c.lineWidth = (line + 2.6) * unitPx; c.strokeStyle = '#020a14'; c.globalAlpha = a * .75; c.stroke(); c.lineWidth = line * unitPx; c.strokeStyle = col; c.globalAlpha = a; c.stroke(); c.globalCompositeOperation = 'lighter' }); c.globalAlpha = 1;
  }
  /* 風：細細的白色短線，頭上有箭頭，飄在水面上方 */
  function wind(c, b, clock, alpha, m, tail) {
    if (alpha < .01) return; const len = tail / b.time; c.globalCompositeOperation = 'source-over'; c.strokeStyle = '#dfe9f4'; c.lineCap = c.lineJoin = 'round';
    for (let j = 0; j < m; j++) { const f = still.matches ? frac(j * .618034 + .2) : frac(j * .618034 + clock / b.time), i = floor(dice[j + 90] * b.n), a = alpha * pow(sin(PI * f), .7); if (a < .03 || !spot(b, i, f)) continue; const x = hx, y = hy; if (x < -40 || x > W + 40) continue; const g = max(.001, f - len); if (!spot(b, i, mix(f, g, .35))) continue; const an = Math.atan2(y - hy, x - hx), mx = hx, my = hy; if (!spot(b, i, g)) continue; c.lineWidth = 1.4 * unitPx; c.globalAlpha = a * .36; c.beginPath(); c.moveTo(hx, hy); c.lineTo(mx, my); c.stroke(); c.globalAlpha = a * .95; c.beginPath(); c.moveTo(mx, my); c.lineTo(x, y); vee(c, x, y, an, 4.6 * unitPx); c.stroke() }
    c.globalAlpha = 1; c.globalCompositeOperation = 'lighter';
  }
  const curve = (c, v, pts, dash) => { c.beginPath(); let pen = false; for (const P of pts) { const [x, y, s] = shot(v, P); if (s <= 0) { pen = false; continue } pen ? c.lineTo(x, y) : c.moveTo(x, y); pen = true } c.setLineDash(dash || []); c.stroke(); c.setLineDash([]) };

  /* ---------- 名字 ---------- */
  const tagEls = new Map($$('[data-k]').map(e => [e.dataset.k, e])), now = {}; let size = {}, placed = [], goal = {}, cut = [];
  /* 把名字放在 (lo, la) 旁邊。ax、ay 是對齊點（0 左上、1 右下），dx、dy 是再移幾像素。出界、被地球擋住、撞到別的字就不顯示 */
  function name(v, k, lo, la, a, ax = .5, ay = .5, dx = 0, dy = 0) {
    if (a < .01) return; const [x, y, s] = shot(v, on(lo, la)), [w, h] = size[k], l = x + dx - w * ax, t = y + dy - h * ay; if (s < .04 * (v.D - 1)) return; if (l < 6 || l + w > W - 6 || t < BAR + 4) return;
    if ([...cut, ...placed].some(r => l < r[2] + 5 && l + w > r[0] - 5 && t < r[3] + 3 && t + h > r[1] - 3)) return; placed.push([l, t, l + w, t + h]); goal[k] = a; tagEls.get(k).style.transform = `translate3d(${l.toFixed(1)}px,${t.toFixed(1)}px,0)`;
  }
  function settle(dt) { for (const [k, e] of tagEls) { const g = goal[k] || 0, a = still.matches ? g : (now[k] ?? 0) + (g - (now[k] ?? 0)) * (1 - exp(-dt * 9)), b = abs(a - g) < .004 ? g : a; if (b !== now[k]) { now[k] = b; e.style.opacity = b.toFixed(3) } } }

  /* ---------- 整段的狀態 ---------- */
  const globe = $('canvas'); let g, B, edge = 1, seen = 0, ready = false, clock = 0, was = -1, size0 = '', lit = false; const tabs = $('.current-tabs'), veil = $('.current-veil'), thumb = tabs.querySelector('i'), btn = [...tabs.querySelectorAll('button')];
  const span = (p, a, b, w = .02) => ramp(p, a, a + w) * (1 - ramp(p, b - w, b));
  function build() {
    B = { n: bundle(NORTH, 24, { loop: true, fine: .16 }), s: bundle(SOUTH, 18, { loop: true, step: 1.5 }), su: bundle(SUMMER, 10, { step: .25, speed: .5, sway: .05, skew: 0 }), wi: bundle(WINTER, 10, { step: .25, speed: .5, sway: .05, skew: 0 }), d: bundle(DEEP, 9, { step: 2, speed: .55, sway: .16 }), u: bundle(SHALLOW, 5, { step: 2, speed: .55, sway: .16 }), tr: bundle(TRADE, 7, { step: 3, lift: 1.03, speed: 3.2, skew: 0, sway: 0 }), we: bundle(WEST, 6, { step: 3, lift: 1.03, speed: 2.6, skew: 0, sway: 0 }), mo: bundle(MONSOON, 5, { step: .5, lift: 1.004, speed: 1.4, skew: 0, sway: 0 }) };
    const n = B.n; B.leg = [8.4, 21, 28.6].map(c => leg(n, c)); B.kuro = [tau(n, leg(n, 7)), tau(n, leg(n, 23))]; B.home = [tau(n, leg(n, 9.4)), tau(n, leg(n, 15.6))];
    B.nor = Object.assign(bundle([...MONSOON].reduce((o, v, i, a) => { if (i % 4 === 0) o.unshift(...a.slice(i, i + 4)); return o }, []), 5, { step: .5, lift: 1.004, speed: 1.4, skew: 0, sway: 0 }));
    /* 黑潮每走一天是 86 公里，也就是地面上的 0.773 度。從鵝鑾鼻外海算起 */
    const K = n.K, C = k => [0, 1, 2].map(i => n.P[(n.n * K + k) * 3 + i]); let k = 0; while (n.T[k] < B.home[0] || C(k)[2] < sin(21.75 * rad)) k++; B.day = [k]; for (let d = 0; B.day.length < 6; k++) { d += ang(C(k), C(k + 1)); if (d >= .773 * B.day.length) B.day.push(k + 1) }
  }
  function state(p) {
    const a = at, [l1, l2, l3] = B.leg, first = 1 - ramp(p, a[0][1], a[0][1] + .025);      /* 片頭先看到完整的一圈，接著從頭一段一段畫 */
    return {
      p, first, grow: first > 0 ? 1 : key(p, [a[1][0], 0], [a[1][1] - .012, l1], [a[2][0], l1], [a[2][1] - .02, l2], [a[3][0], l2], [mix(a[3][0], a[3][1], .5), l3], [mix(a[3][0], a[3][1], .56), l3], [a[3][1] - .012, 1]), south: key(p, [a[4][0] + .008, 0], [a[4][1] - .012, 1]),
      n: first > 0 ? first : 1 - .72 * ramp(p, a[7][1], a[8][0]), sort: span(p, a[5][0], a[5][1] + .025, .025), trip: key(p, [a[6][0] + .014, 0], [a[6][1] - .018, 4.75]), s: ramp(p, a[4][0], a[4][0] + .01) * (1 - ramp(p, a[5][1], a[6][0])) + .28 * ramp(p, a[8][0], a[8][1]),  deep: ramp(p, a[7][1] + .01, a[8][0] + .01), sink: key(p, [a[8][0] - .016, 0], [a[8][1] - .004, 1]),
      trade: span(p, a[1][0] - .02, a[1][1] + .02), west: span(p, a[3][0], mix(a[3][0], a[3][1], .62)), day: span(p, a[6][0] + .006, a[6][1] + .014, .014), season: span(p, a[7][0] - .004, a[7][1] + .016, .016), winter: ramp(p, mix(...a[7], .46), mix(...a[7], .54))
    };
  }

  /* 往前長的那一端在哪裡、多亮 */
  function tipOf(s) { const [b, x, a] = s.south > 0 && s.south < 1 && s.s > .5 ? [B.s, s.south, .6] : [B.n, s.grow, 1], k = (b.n * b.K + round(clamp(x) * (b.K - 1))) * 3; return [b.P[k], b.P[k + 1], b.P[k + 2], a * ramp(x, 0, .03) * (1 - ramp(x, .96, 1))] }
  function paintBase(s, v) {
    const c = bx; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H); c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round'; c.lineCap = 'butt';
    const z = v.near; project(B.n, v, s.season * (1 - s.winter)); if (s.grow > 0) { threads(c, B.n, mix(.17, .22, z) * s.n, { to: s.grow, lw: mix(.8, 1, z), sort: s.sort }) }
    if (s.s > .01) { project(B.s, v); threads(c, B.s, .17 * s.s, { to: s.south, lw: .8, sort: s.sort }) }
    if (s.season > .01) { for (const [b, a] of [[B.su, 1 - s.winter], [B.wi, s.winter]]) if (a > .01) { project(b, v); threads(c, b, .22 * a * s.season, { ends: .22, lw: 1 }) } project(s.winter > .5 ? B.nor : B.mo, v) }
    if (s.deep > .01) { project(B.d, v); project(B.u, v); const p = s.p, a = at; threads(c, B.d, .26 * s.deep, { to: s.sink, lw: 1.1, col: '#4c86ff' }); threads(c, B.u, .16 * s.deep * ramp(s.sink, .45, .62) * (1 - ramp(p, a[8][1], a[9][0] + .01)), { lw: .8, col: '#e8d2c0', ends: .05 }) }
    if (s.trade > .01) project(B.tr, v); if (s.west > .01) project(B.we, v);
    c.globalCompositeOperation = 'source-over'; const a = at;
    /* 赤道 */
    const eq = span(s.p, a[4][0], a[5][1] + .01); if (eq > .01) { c.strokeStyle = '#b9c8d8'; c.lineWidth = unitPx; c.globalAlpha = .55 * eq; curve(c, v, Array.from({ length: 91 }, (_, i) => on(110 + i * 2, 0)), [1.5 * unitPx, 5 * unitPx]) }
    /* 轉的方向：北邊順鐘向，南邊反鐘向 */
    const turn = span(s.p, a[4][0] + .012, a[4][1] + .012); if (turn > .01) for (const [lo, la, d, r, on1] of [[184, 27.5, -1, 7.5, 1], [216, -28, 1, 10, ramp(s.south, .5, .9)]]) { c.strokeStyle = '#fff'; c.lineWidth = 1.7 * unitPx; c.globalAlpha = .9 * turn * on1; const o = on(lo, la), E = unit([-o[1], o[0], 0]), N = cross(o, E), P = Array.from({ length: 41 }, (_, i) => { const t = (d < 0 ? 210 : -30) * rad + d * i / 40 * 290 * rad; return unit(add(add(o, E, r * rad * cos(t) * 1.9), N, r * rad * sin(t))) }); curve(c, v, P); const [x, y, k] = shot(v, P[40]), [x0, y0] = shot(v, P[38]); if (k > 0) { c.beginPath(); vee(c, x, y, Math.atan2(y - y0, x - x0), 7 * unitPx); c.stroke() } }
    /* 黑潮一天走多遠：一天一條線，白點跟著捲動往北漂 */
    if (s.day > .01) {
      const b = B.n, K = b.K, on2 = (l, k) => { const q = l * K + min(K - 2, floor(k)), t = k - floor(k); return [mix(b.X[q], b.X[q + 1], t), mix(b.Y[q], b.Y[q + 1], t)] }; c.strokeStyle = '#fff'; c.lineWidth = 1.1 * unitPx;
      B.day.slice(0, 5).forEach((k, i) => { const [x, y] = on2(0, k), [X, Y] = on2(b.n - 1, k); c.globalAlpha = s.day * (s.trip >= i ? .8 : .3); c.beginPath(); c.moveTo(x, y); c.lineTo(X + (X - x) * .1, Y + (Y - y) * .1); c.stroke() });
      const d = floor(s.trip), [x, y] = on2(b.n, mix(B.day[d], B.day[d + 1], s.trip - d)); c.fillStyle = '#fff'; c.globalAlpha = .22 * s.day; c.beginPath(); c.arc(x, y, 11 * unitPx, 0, 7); c.fill(); c.globalAlpha = s.day; c.beginPath(); c.arc(x, y, 4.5 * unitPx, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
  }
  function paintLive(s, v, t) {
    const c = lx, z = v.near, u = 1 / (v.S * rad), tail = 105 * unitPx * u; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H); c.globalCompositeOperation = 'lighter'; c.lineCap = c.lineJoin = 'round';
    if (s.grow > 0) {
      const m = wide ? 96 : 72, zoom = ramp(v.S / box.w, 1.2, 4);
      comets(c, B.n, clock, .95 * s.n * (1 - z), m, tail * 2.2, { to: s.grow, sort: s.sort }); comets(c, B.n, clock, .8 * s.n, 0, tail * 1.6, { front: s.grow, size: .85 }); comets(c, B.n, clock, .95 * s.n * (1 - ramp(z, .5, 1)), 14, tail * 1.5, { a: B.kuro[0], z: B.kuro[1], to: s.grow }); if (z > .3) comets(c, B.n, clock, .95 * ramp(z, .3, .9), 30, tail * 1.7, { a: B.home[0], z: B.home[1] });
      const [l1, l2, l3] = B.leg; arrows(c, B.n, clock, s.n * (1 - z), [.05, l1 * .3, l1 * .55, l1 * .8, mix(l1, l2, .22), mix(l1, l2, .5), mix(l1, l2, .8), mix(l2, l3, .3), mix(l2, l3, .55), mix(l2, l3, .82), mix(l3, 1, .3), mix(l3, 1, .62)], { to: s.grow, drift: 60 * u * unitPx });
      if (z > .4) arrows(c, B.n, clock, ramp(z, .4, 1), [B.day[0], B.day[2], B.day[4]].map(k => (k + (B.day[1] - B.day[0]) / 2) / (B.n.K - 1)), { q: 9, drift: 40 * u * unitPx, line: 2.2, i: 5 });
    }
    if (s.s > .01) { comets(c, B.s, clock, .95 * s.s, wide ? 60 : 44, tail * 2.2, { to: s.south, sort: s.sort }); comets(c, B.s, clock, .8 * s.s, 0, tail * 1.6, { front: s.south, size: .85 }); arrows(c, B.s, clock, s.s, [.06, .17, .28, .4, .49, .6, .7, .8, .9].map(x => x), { to: s.south, drift: 60 * u * unitPx }) }
    if (s.season > .01) for (const [b, w, a] of [[B.su, B.mo, 1 - s.winter], [B.wi, B.nor, s.winter]]) if (a > .01) { comets(c, b, clock, .9 * a * s.season, 16, tail * .8, { size: .9 }); arrows(c, b, clock, a * s.season, [.36, .6], { q: 7, drift: 30 * u * unitPx }); wind(c, w, clock, .9 * a * s.season, 9, 70 * unitPx * u) }
    if (s.deep > .01) { comets(c, B.d, clock * .12, .8 * s.deep, 46, tail * 1.1, { to: s.sink, size: 1.1 }); comets(c, B.d, clock, .8 * s.deep, 0, tail * .6, { front: s.sink, size: .85 }); arrows(c, B.d, clock * .12, .9 * s.deep, [.1, .22, .34, .46, .6, .74, .86, .95], { to: s.sink, drift: 60 * u * unitPx, col: '#cfdcff' }) }
    if (s.trade > .01) wind(c, B.tr, clock, .9 * s.trade, wide ? 28 : 22, 140 * unitPx * u); if (s.west > .01) wind(c, B.we, clock, .9 * s.west, wide ? 24 : 18, 120 * unitPx * u);
  }
  function words(s, v) {
    const p = s.p, a = at, f = (i, d = 0) => span(p, a[i][0] + d, a[i][1] + .016, .016), lo = Math.atan2(v.C[1], v.C[0]) / rad, L = (lo + 360) % 360; placed = []; goal = {};
    cut = beats.flatMap((b, i) => p > a[i][0] - .012 && p < a[i][1] + .012 ? [[b.offsetLeft, tops[i], b.offsetLeft + b.offsetWidth, tops[i] + b.offsetHeight]] : []);
    const [l1, l2, l3] = B.leg, N = (k, ...r) => name(v, k, ...r);
    N('cw', 184, 27.5, f(4, .01)); N('ccw', 216, -28, f(4, .01) * ramp(s.south, .5, .9));
    N('nec', clamp(L, 150, 224), 5.5, max(f(1) * ramp(s.grow, l1 * .3, l1 * .6), 0)); N('tra', clamp(L + 8, 160, 224), 27, f(1));
    N('kur', 128.6, 22.4, f(2) * ramp(s.grow, mix(l1, l2, .3), mix(l1, l2, .6)), 0); N('tw', v.near > .5 ? 120.9 : 119.7, v.near > .5 ? 23.75 : 23.9, max(f(2), f(6), f(7)), v.near > .5 ? .5 : 1); N('jp', 138, 38.6, f(2), .5, 1); N('as', wide ? 111 : 116.5, wide ? 33 : 38.5, f(2));
    N('npc', clamp(L, 165, 214), 33.5, f(3) * ramp(s.grow, mix(l2, l3, .3), mix(l2, l3, .6))); N('wes', clamp(L, 165, 214), 57, f(3) * s.west, .5, 1); N('cal', 227, 27, f(3) * ramp(s.grow, mix(l3, 1, .3), mix(l3, 1, .6)), 1); N('na', 244, 49, f(3));
    const w = f(5); N('kur', 131, 24, w, 0); N('cal', 229, 27, w, 1); N('eac', 158.5, -29, w, 0); N('eq', clamp(L, 150, 230), 0, max(f(4), w), .5, 1.2);
    for (let i = 1, roof = 1e4; i < 5; i++) { const b = B.n, q = (b.n - 1) * b.K + B.day[i], c = b.n * b.K + B.day[i]; if (s.day > .01 && b.V[q] > 0) { const k = 'd' + i, [w, h] = size[k], x = b.X[c] + (b.X[q] - b.X[c]) * 1.2 + 7 * unitPx, y = min(roof, b.Y[c] + (b.Y[q] - b.Y[c]) * 1.2 - h / 2); roof = y - h; if (x + w < W - 4) { placed.push([x, y, x + w, y + h]); goal[k] = s.day * (s.trip >= i ? 1 : .45); tagEls.get(k).style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)` } } }
    N('cape', 120.84, 21.9, s.day, .5, 0, 0, 6); N('kur2', 122.6, 22.3, f(7)); N('scs', 119.7, 22.1, s.season * (1 - s.winter)); N('ccc', 119.15, 22.5, s.season * s.winter); N('swm', wide ? 116.6 : 118, 27.7, s.season * (1 - s.winter)); N('nem', wide ? 116.6 : 118, 27.7, s.season * s.winter);
    const d = s.deep * (1 - ramp(p, .965, .985)); N('nad', -30, 63, d, .5, 1, 0, -8); N('aad', -40, -66, d, .5, 0, 0, 8); N('dw', -26, -8, d * ramp(s.sink, .26, .34), 0);
  }
  const me = Tides.scene(el, {
    live: true,
    start() {
      document.fonts.ready.then(() => { W = 0; me.redraw() }); build();
      g = Tides.stage(el, FRAG, { pixels: innerWidth > 900 ? 1.8e6 : 1.1e6 }); if (!g) return false; g.onload = () => { was = -1; me.redraw() };
      g.texture('glow', halo(1024, 512, [{ b: B.n, gain: .52, spread: 1.15 }, { b: B.s, gain: .52, spread: 1.15 }]), { wrap: true }); g.texture('deep', halo(512, 256, [{ b: B.d, rgb: [46, 104, 255], gain: .8, spread: 1.5 }]), { wrap: true }); g.texture('tw', island(), { mip: true });
      g.texture('earth', Tides.asset('earth.webp'), { mip: true, wrap: true }).then(() => { lit = true; was = -1; me.redraw() });
    },
    frame(p, t, dt) {
      if (pin.clientWidth !== W || pin.clientHeight !== H) { measure(); film = shots(); dark = at.slice(1).flatMap(([a, z], i) => [a, z].map(q => [q, tops[i + 1] - H * (i === 5 ? .08 : .16)])); veil.classList.toggle('current-side', wide); unitPx = wide && W >= 960 ? 1.25 : 1; was = -1 } if (!g) return;
      /* 從上一段捲進來，地球從黑暗裡亮起來；往下一段離開，再暗下去。只改透明度，不用重畫 */
      if (!still.matches) { const r = el.getBoundingClientRect(), e = +(ramp(1 - r.top / H, .3, .95) * (1 - ramp(1 - r.bottom / H, 0, .55))).toFixed(3); if (e !== edge) { edge = e; for (const c of [globe, base, live]) c.style.opacity = e } }
      if (lit && seen < 1) { seen = still.matches ? 1 : min(1, seen + dt * 1.2); was = -1 }
      const s = state(p), v = view(p), moved = p !== was; clock = still.matches ? 7 : clock + dt * 92 * unitPx / (v.S * rad);
      if (moved) {
        was = p; paintBase(s, v); const lx = mix(-.55, .52, v.near), ly = mix(.62, .52, v.near), lz = mix(-.62, .62, v.near), M = unit(add(add(v.X.map(q => q * lx), v.Y, ly), v.F, lz));
        g.fit(); const texel = v.S * rad / 93 * (g.w ? globe.width / g.w : 1);
        g.set({ C: v.C, X: v.X, Y: v.Y, Z: v.F, A: [v.x / H, 1 - v.y / H, v.f / H], L: M, G: [s.grow > 0 ? s.n * mix(1, .42, v.near) : 0, s.grow >= 1 ? 1.1 : s.grow, s.s, s.south >= 1 ? 1.1 : s.south], Q: [s.deep, clamp(.5 / max(texel, 1), .06, .5), s.sink >= 1 ? 1.1 : s.sink], seen, sort: s.sort, shine: v.near, E: [...tipOf(s)], fade: 1 - .6 * ramp(p, .975, 1) }).draw(t, dt);
        veil.style.opacity = wide ? 1 : ramp(p, .04, .1).toFixed(3); veil.style.transform = wide ? '' : `translate3d(0,${key(p, ...dark).toFixed(1)}px,0)`; const m = s.season; tabs.style.opacity = m.toFixed(3); tabs.style.visibility = m < .01 ? 'hidden' : 'visible'; tabs.style.left = (wide ? box.x0 + box.w / 2 : W / 2) + 'px'; thumb.style.transform = `translateX(${(s.winter * 100).toFixed(1)}%)`; btn.forEach((b, i) => (s.winter > .5) === !!i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')); words(s, v);
      }
      settle(dt); paintLive(s, v, t);
    }
  });
  tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) me.to(mix(...at[7], +b.dataset.f)) }); Tides.hint(tabs, { page: 7 });
});
/* 先試一題：選了就批改，五個選項的說明一起展開。只在這一頁看，不寫進作答紀錄 */
Tides.add(() => {
  const el = document.querySelector('.try'), key = el?.querySelector('.try-key'); if (!key) return;
  const $ = s => el.querySelector(s), right = key.dataset.a, say = $('.try-say'), ask = say.textContent, tip = $('.try-tip'), next = $('.try-do'), why = key.querySelectorAll('ol>li');
  const items = [...el.querySelectorAll('.try-g>ol>li')].map((li, i) => {
    const b = document.createElement('button'), tag = document.createElement('span'), box = document.createElement('div'), into = document.createElement('div'); why[i].firstElementChild.remove();
    b.type = 'button'; b.className = 'try-o'; tag.className = 'try-tag'; box.className = 'try-why'; b.append(...li.childNodes, tag); into.append(...why[i].childNodes); box.append(into); li.append(b, box);
    return { li, b, tag, k: li.querySelector('.try-k').textContent };
  });
  key.remove();
  function pick(x) {
    if (el.classList.contains('done')) return; el.classList.add('done');
    for (const o of items) { const a = o.k === right, p = o === x; o.li.classList.toggle('a', a); o.li.classList.toggle('p', p); o.tag.textContent = a ? '正確答案' : p ? '你選的' : ''; o.b.setAttribute('aria-disabled', 'true'); if (p) o.b.setAttribute('aria-pressed', 'true') }
    say.textContent = x.k === right ? '答對了。' : `答錯了，正確答案是 ${right}。`; tip.hidden = true; next.hidden = false;
  }
  items.forEach((o, i) => { o.b.addEventListener('click', () => pick(o)); Tides.hint(o.li, { on: el.querySelector('.try-g>ol'), wait: .5 + i * .14 }) });
  next.querySelector('button').addEventListener('click', () => {
    el.classList.remove('done'); for (const o of items) { o.li.classList.remove('a', 'p'); o.tag.textContent = ''; o.b.removeAttribute('aria-disabled'); o.b.removeAttribute('aria-pressed') }
    say.textContent = ask; tip.hidden = false; next.hidden = true; items[0].b.focus({ preventScroll: true }); const y = items[0].li.getBoundingClientRect().top; if (y < 80) scrollTo({ top: scrollY + y - 120, behavior: Tides.still.matches ? 'auto' : 'smooth' });
  });
});
/* 首頁下方「今天的海」的潮位曲線，和各節開頭的進度。app.js 換頁時呼叫 COVER.home()、COVER.opener()。
   日、月的位置由 sims.js 的 skyAt 計算；時刻用臺灣時間。
   潮位是只考慮日、月引潮力的「理想潮汐」（平衡潮），沒有算地形和海水流動的延遲，不能拿來看實際潮時。 */
const COVER = (() => {
  const EXAM = Date.UTC(2027, 0, 22) / 864e5;            /* 116 學測第一天。換年度只要改這裡 */
  const TW = 288e5, DAY = 864e5, $ = (s, r = document) => r.querySelector(s);
  const now = () => (Date.now() + TW) / DAY, dayNow = () => Math.floor(now());
  const julian = d => d - TW / DAY + 2440587.5 - 2451545;      /* d：1970 年起算的臺灣日數（可以有小數） */
  const md = d => { const x = new Date(d * DAY); return `${x.getUTCMonth() + 1}/${x.getUTCDate()}` };
  /* 引潮力和「質量÷距離³」成正比：以月球平均距離時為 1，太陽約 0.46。月球近地點時較大 */
  function level(d) { const J = julian(d), q = skyAt(J), r = 1 - .0545 * Co(134.963 + 13.064993 * J), p = v => (3 * v[2] * v[2] - 1) / 2; return p(q.moon.v) / r ** 3 + .46 * p(q.sun.v) }
  /* 大潮小潮只看日、月方向的夾角。0：朔或望，90：弦月 */
  const apart = e => { const a = mod(e, 180); return Math.min(a, 180 - a) };
  const kind = e => { const a = apart(e); return a < 25 ? '大潮' : a > 65 ? '小潮' : mod(e, 180) < 90 ? '大潮剛過，潮差一天比一天小' : '小潮剛過，潮差一天比一天大' };

  let drawn = -1;
  function curve() {
    const d0 = dayNow(), box = $('.tides'); if (drawn === d0 || !box) return; drawn = d0;
    const left = EXAM - d0, soon = left >= 0 && left <= 60, end = soon ? EXAM + 3 : d0 + 31, days = end - d0, ex = kind(skyAt(julian(EXAM + .5)).e);
    $('.until .big').innerHTML = !soon ? '接下來一個月的<wbr>潮汐。' : left === 0 ? '今天就是學測。' + (ex === '大潮' ? '<wbr>海上正逢大潮。' : '') : ex === '大潮' ? `再 ${left} 天學測。<wbr>那天剛好大潮。` : `再 ${left} 天<wbr>就是學測。`;
    const wd = 720, ht = 250, X = d => (d - d0) / days * wd, y0 = 172, Y = v => y0 - 44 * v, pts = [], hot = [];
    for (let i = 0; i <= days * 24; i++) { const d = d0 + i / 24, q = `${X(d).toFixed(1)} ${Y(level(d)).toFixed(1)}`; pts.push(q); if (soon && d >= EXAM) hot.push(q) }
    let s = `<defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f6fb8" stop-opacity=".95"/><stop offset="1" stop-color="#06203a" stop-opacity="0"/></linearGradient></defs><path class="sea" d="M0 ${ht}L${pts.join('L')}L${wd} ${ht}Z"/><path class="ln" d="M${pts.join('L')}"/>` + (hot.length ? `<path class="hot" d="M${hot.join('L')}"/>` : ''), li = '';
    /* 朔、上弦、望、下弦：從新月起每 90° 一個 */
    for (let i = 0, a = skyAt(julian(d0)).e; i < days * 24; i++) {
      const d = d0 + (i + 1) / 24, b = skyAt(julian(d)).e, n = Math.floor(b / 90) % 4;
      if (Math.floor(a / 90) !== Math.floor(b / 90)) { const x = X(d) / wd * 100; if (x > 4 && x < 96) li += `<li style="--at:${x.toFixed(1)}%"><i class="ph k${n}"></i>${['大潮', '小潮'][n % 2]}<b>${md(Math.floor(d))}</b></li>` }
      a = b;
    }
    box.innerHTML = `<ol>${li}</ol><svg viewBox="0 78 ${wd} ${ht - 78}" preserveAspectRatio="none" role="img" aria-label="從今天到${soon ? '學測' : '一個月後'}的理想潮位曲線，朔、望附近起伏最大，弦月附近最小">${s}</svg><p><span>今天 ${md(d0)}</span><span${soon ? ' class="xm">學測 ' + md(EXAM) + '～' + md(EXAM + 2).split('/')[1] : '>' + md(end)}</span></p>`;
    const marks = [...box.querySelectorAll('li')].map(e => [e, parseFloat(e.style.getPropertyValue('--at')) / 100]); Tides.play(box, 5, k => { box.style.setProperty('--x', k.toFixed(4)); for (const [e, x] of marks) e.classList.toggle('off', k < x && k < 1) }, .6);
  }
  function home() {
    Tides.begin(); Tides.wake(); curve();
    const q = skyAt(julian(now())), k = skyNow(), el = $('.until .now'); if (el) el.textContent = `今天農曆${LUN[k.lunar]}，${kind(q.e)}。月亮每天晚約 50 分鐘中天，滿潮也跟著晚。這條曲線只算日、月的引潮力，實際潮時要看中央氣象署的潮汐預報。`;
  }
  /* 各節開頭的進度：做了幾題 */
  function opener(id, count) {
    const art = $(`#s${id} .art`); if (!art) return; let f = 0, t = '';
    if (id === 'W') { const n = count.wrong; f = n ? Math.max(.06, 1 - n / 12) : 1; t = n ? `還有 <b>${n}</b> 題要重做` : '目前沒有錯題' }
    else if (count[id]) { const [a, b] = count[id]; f = a / b; t = !a ? `<b>${b}</b> 題練習` : a < b ? `做了 <b>${a}</b> / ${b} 題` : `<b>${b}</b> 題全部做完` }
    else return;
    if (!$('.meter', art)) art.innerHTML = '<span class="meter"><i></i></span><small></small>';
    $('.meter', art).style.setProperty('--f', f.toFixed(3)); $('small', art).innerHTML = t;
  }
  const atHome = () => document.body.classList.contains('at-home') && !document.hidden;
  setInterval(() => { if (atHome()) home() }, 6e4); document.addEventListener('visibilitychange', () => { if (atHome()) home() });
  return { home, opener };
})();

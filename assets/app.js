/* 閱讀器：一次顯示一節、批改題目、錯題本、搜尋。紀錄存在這台裝置的 localStorage，關掉也能照常閱讀。
   首頁的動畫與各節開頭的進度在 tides.js（COVER），模擬器在 sims.js（mountSims）。 */
(() => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement, KEY = root.dataset.key;      /* 紀錄存在這個名字底下，上線後不能改 */
const mem = { q: {}, c: {}, last: '', theme: '' };
try { Object.assign(mem, JSON.parse(localStorage.getItem(KEY))) } catch (e) { }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)) } catch (e) { } };
const secs = $$('main>section'), ids = secs.map(s => s.id.slice(1)), title = Object.fromEntries(secs.map(s => [s.id.slice(1), s.dataset.t])), site = document.title;
const key = q => q.dataset.u;                                        /* 題目的固定代號，增刪題目也不會對錯題 */
const isNo = id => /^\d+$/.test(id) && id !== '0';
let cur = '0'; const left = {};                                      /* left：每一節離開時捲到哪裡，按上一頁會回到那裡 */
/* 捲到某個元素：自己算位置，不影響外層容器 */
const goTo = (el, mid) => { const r = el.getBoundingClientRect(), top = scrollY + r.top; scrollTo(0, Math.max(0, mid ? top - (innerHeight - r.height) / 2 : top - 84)) };

/* ---------- 目錄：抽屜 ----------
   打開時在瀏覽紀錄裡多放一筆，手機按「返回」就會關上抽屜，而不是離開這一頁 */
const toc = $('#toc'), behind = [$('main'), $('.bar')]; let skip = false;
function setToc(v, focus = true) {
  if (toc.hidden === !v) return;
  toc.hidden = !v; document.body.style.overflow = v ? 'hidden' : ''; behind.forEach(e => e.inert = v);
  if (!v) { if (focus) $('#btnToc').focus({ preventScroll: true }); return }
  if (find.value) { find.value = ''; search() }
  const c = $('#tocList a[aria-current]'); toc.scrollTop = c ? Math.max(0, c.offsetTop - innerHeight / 2) : 0; $('#tocX').focus({ preventScroll: true });
}
function openToc() { try { history.pushState({ ...history.state, toc: 1 }, '') } catch (e) { } setToc(true) }
function closeToc() { if (toc.hidden) return; setToc(false); if (history.state?.toc) { skip = true; history.back() } }
$('#btnToc').addEventListener('click', openToc); $('#tocX').addEventListener('click', closeToc); $('.shade').addEventListener('click', closeToc);
addEventListener('keydown', e => { if (e.key === 'Escape') closeToc() });

/* ---------- 換頁 ---------- */
function show(id, o = {}) {
  if (!ids.includes(id)) id = '0';
  left[cur] = scrollY; cur = id; if (id === 'W') wrongBook();
  secs.forEach(s => s.classList.toggle('on', s.id === 's' + id)); document.body.classList.toggle('at-home', id === '0');
  mountSims($('#s' + id));
  $$('.toc a').forEach(a => a.dataset.go === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('.bar .now-at').textContent = id === '0' ? '' : (isNo(id) ? id + '　' : '') + title[id]; document.title = id === '0' ? site : title[id] + '｜Tides'; tint();
  if (o.push !== false) try { history[history.state?.toc ? 'replaceState' : 'pushState']({ id }, '', id === '0' ? location.pathname + location.search : '#s' + id) } catch (e) { }
  if (isNo(id)) { mem.last = id; save() }
  setToc(false, false);
  const unfold = el => { const d = el.closest('details'); if (d) d.open = true };
  if (o.el) { unfold(o.el); goTo(o.el, true); o.el.classList.remove('found'); void o.el.offsetWidth; o.el.classList.add('found') }
  else if (o.q) { const q = document.getElementById('q' + o.q); if (q) { unfold(q); goTo(q); q.querySelector('.op,button')?.focus({ preventScroll: true }) } }
  else scrollTo(0, o.back ? left[id] || 0 : 0);
  resume(); line(); if (id === '0') COVER.home(); else COVER.opener(id, count);
}
document.addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (!a) return; e.preventDefault(); show(a.dataset.go, { q: a.dataset.q }) });
/* 網址可以指到某一節（#s15）或某一題（#q15-3） */
const fromHash = () => { const m = location.hash.match(/^#([sq])(\w+)(-\d+)?$/); return m ? [m[2], { push: false, q: m[1] === 'q' && m[3] ? m[2] + m[3] : undefined }] : ['0', { push: false }] };
addEventListener('popstate', e => {
  if (skip) { skip = false; return }
  if (!toc.hidden) { setToc(false); return }
  if (e.state?.id) show(e.state.id, { push: false, back: true }); else { const [id, o] = fromHash(); show(id, { ...o, back: !o.q }) }
});
if (history.state?.toc) history.replaceState({ ...history.state, toc: undefined }, '');      /* 抽屜開著時重新整理：抽屜沒了，那筆紀錄也要還原 */

/* ---------- 導覽列下緣的線：這一節讀到哪裡 ---------- */
const strip = $('.read'); let tick = 0;
function line() { const h = root.scrollHeight - innerHeight; strip.style.setProperty('--p', (h > 0 ? Math.min(1, Math.max(0, scrollY / h)) : 0).toFixed(4)); tick = 0 }
addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(line) }, { passive: true }); addEventListener('resize', line);

/* ---------- 日間與夜間 ---------- */
const bt = $('#btnTheme'), night = matchMedia('(prefers-color-scheme:dark)'), dark = () => mem.theme ? mem.theme === 'dark' : night.matches;
/* 手機狀態列的顏色跟著導覽列：首頁看底下那一段（tides.js 設定 data-bar），內頁看配色 */
function tint() { const d = cur === '0' ? document.body.dataset.bar !== 'light' : dark(); $('meta[name=theme-color]').content = d ? '#000000' : '#ffffff' }
function theme() { if (mem.theme) root.dataset.theme = mem.theme; const t = dark() ? '日間' : '夜間'; bt.textContent = t; bt.title = `切換成${t}配色`; bt.setAttribute('aria-label', bt.title); tint() }
bt.addEventListener('click', () => { mem.theme = dark() ? 'light' : 'dark'; save(); theme() }); night.addEventListener('change', theme); addEventListener('bartone', tint); theme();

/* ---------- 題目 ---------- */
const L = s => [...s].map(c => `(${c})`).join('');
function paint(q) {
  const r = mem.q[key(q)], ans = q.dataset.a, type = q.dataset.y, act = $('.act', q), done = !!r, here = act.contains(document.activeElement);
  q.classList.toggle('done', done); q.classList.toggle('right', done && r.r === 1); q.classList.toggle('wrong', done && r.r === 0);
  const br = $('.br i', q); if (br) br.textContent = done ? ans : '　';
  $$('.ops>li', q).forEach(li => {
    const k = li.dataset.k, A = ans.includes(k), P = done && (r.s || '').includes(k), b = $('.op', li); li.classList.toggle('a', done && A); li.classList.toggle('p', P);
    $('.tag', li).textContent = done ? (A ? '應選' + (P ? '，你選對了' : '') : P ? '你選了這個' : '') : ''; b.setAttribute('aria-pressed', String(P));
  });
  act.innerHTML = '';
  const btn = (t, c, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.className = c; b.addEventListener('click', f); act.append(b); return b };
  const say = t => { const s = document.createElement('span'); s.className = 'res'; s.setAttribute('role', 'status'); s.textContent = t; act.append(s) };
  if (!done) {
    if (type === 'multi') btn('對答案', 'chk', () => grade(q, pick(q))).disabled = true;
    btn(type === 'open' ? '看答案' : '直接看詳解', 'see', () => grade(q, null));
  } else {
    if (r.r === 1) say('答對了');
    else if (r.r === 0) {
      if (type === 'open') say('已收進錯題本');
      else { const s = r.s || '', mi = [...ans].filter(k => !s.includes(k)).join(''), ex = [...s].filter(k => !ans.includes(k)).join(''); say(type === 'multi' ? [mi && '漏選 ' + L(mi), ex && '多選 ' + L(ex)].filter(Boolean).join('，') : '答案是 ' + L(ans)) }
    }
    else if (type === 'open') { btn('我答對了', '', () => mark(q, 1)); btn('我答錯了', '', () => mark(q, 0)) }
    else say('答案是 ' + L(ans));
    btn('重做', 'redo', () => { delete mem.q[key(q)]; save(); paint(q); tally() });
  }
  if (here) $('button:not(:disabled)', act)?.focus({ preventScroll: true });      /* 按鈕換了一批，鍵盤的焦點要留在這一題 */
}
const pick = q => $$('.op[aria-pressed=true]', q).map(b => b.parentNode.dataset.k).sort().join('');
function mark(q, r) { mem.q[key(q)] = { s: '', r }; save(); paint(q); tally() }                                             /* r：1 對、0 錯、2 只看詳解 */
function grade(q, sel) { mem.q[key(q)] = sel === null ? { s: '', r: 2 } : { s: sel, r: sel === q.dataset.a ? 1 : 0 }; save(); paint(q); tally() }
$$('.q').forEach(q => {
  $$('.op', q).forEach(b => b.addEventListener('click', () => {
    if (q.classList.contains('done')) return;
    if (q.dataset.y === 'multi') { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); $('.chk', q).disabled = !pick(q) } else grade(q, b.parentNode.dataset.k);
  })); paint(q);
});

/* ---------- 進度 ---------- */
const byS = {}, count = {}; $$('.q').forEach(q => { const n = q.id.slice(1).split('-')[0]; (byS[n] ??= []).push(q) });
function tally() {
  let done = 0, all = 0, bad = 0;
  for (const n in byS) {
    const a = byS[n], of = v => a.filter(q => mem.q[key(q)]?.r === v), d = a.filter(q => mem.q[key(q)]), right = of(1), wrong = of(0);
    count[n] = [d.length, a.length]; done += d.length; all += a.length; bad += wrong.length;
    $$(`.pg[data-n="${n}"]`).forEach(x => { if (x.classList.contains('lv')) x.style.setProperty('--f', (d.length / a.length).toFixed(3)); else x.textContent = `${d.length}/${a.length}`; x.setAttribute('aria-label', `已練 ${d.length} 題，共 ${a.length} 題`) });
    const sc = $(`#s${n} .score`); if (!sc) continue;
    sc.textContent = d.length ? `這一節做了 ${d.length} 題，答對 ${right.length} 題。` : '';
    if (wrong.length) { const b = document.createElement('button'); b.type = 'button'; b.textContent = `重做答錯的 ${wrong.length} 題`; b.addEventListener('click', () => { wrong.forEach(q => { delete mem.q[key(q)]; paint(q) }); save(); tally(); show(n, { q: wrong[0].id.slice(1), push: false }) }); sc.append(b) }
  }
  $$('.tq').forEach(x => { const r = mem.q[x.dataset.u]; x.classList.toggle('ok', r?.r === 1); x.classList.toggle('no', r?.r === 0) });
  count.wrong = bad; $$('.pg[data-n="W"]').forEach(x => x.textContent = bad ? bad + ' 題' : '');
  const t = $('#total'); if (t) t.textContent = done ? `做了 ${done} 題，共 ${all} 題。` : ''; if (cur !== '0') COVER.opener(cur, count);
}
/* 讀過之後，首頁的按鈕改成接著上次那一節 */
function resume() {
  if (!mem.last || !title[mem.last]) return; const to = b => { b.dataset.go = mem.last; b.href = '#s' + mem.last };
  const b = $('#resume'), g = $('#barGo'); if (b) { b.hidden = false; to(b); b.textContent = `回到第 ${mem.last} 節` } if (g) { to(g); g.textContent = '繼續讀' }
}

/* ---------- 錯題本 ---------- */
function wrongBook() {
  const w = $$('.q').filter(q => mem.q[key(q)]?.r === 0), box = $('#wl'); box.innerHTML = '';
  if (!w.length) box.innerHTML = '<p>還沒有錯題。做題時答錯的會自動收進來，可以在這裡直接跳回去重做。</p>';
  else {
    const ul = document.createElement('ul'); ul.className = 'wl';
    w.forEach(q => {
      const id = q.id.slice(1), n = id.split('-')[0], li = document.createElement('li'), tx = $('.stem .tx', q).textContent.trim(); li.innerHTML = `<small>第 ${n} 節 ${title[n]}，第 ${id.split('-')[1]} 題</small>`;
      const p = document.createElement('span'); p.textContent = tx.length > 68 ? tx.slice(0, 68) + '…' : tx;
      const b = document.createElement('button'); b.type = 'button'; b.textContent = '再做一次'; b.addEventListener('click', () => { delete mem.q[key(q)]; save(); paint(q); tally(); show(n, { q: id }) }); li.append(p, b); ul.append(li);
    }); box.append(ul);
  }
  const c = $('#clr'); c.innerHTML = ''; if (!Object.keys(mem.q).length) return;
  const btn = (t, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', f); c.append(b); return b };
  btn('清除所有作答紀錄', () => { c.innerHTML = '<p>清除後，每一節的作答和錯題都會歸零。</p>'; btn('確定清除', () => { mem.q = {}; save(); $$('.q').forEach(paint); tally(); wrongBook() }); btn('先不要', wrongBook) });
}

/* ---------- 搜尋 ---------- */
const find = $('#find'), hits = $('#hits'), list = $('#tocList'); let index;
const norm = s => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
function build() {
  index = [];
  secs.forEach(s => {
    const n = s.id.slice(1); if (n === '0' || n === 'W') return; const add = (el, t, k) => { t = t.replace(/\s+/g, ' ').trim(); if (t) index.push({ n, el, t, k, z: norm(t) }) }; add($('h1', s), title[n], '標題');
    $$('.hook,h2,p:not(.run):not(.hook):not(.tcap):not(.exs):not(.score):not(.stem):not(.why):not(.gt),li,tbody tr,figcaption,.chain div,.box h3,.steps h3', s).forEach(el => {
      if (el.closest('.ex,.readout,.ctl,.chk-list,.ti') || (el.matches('p') && el.closest('li,.chain'))) return;
      add(el, el.matches('tr') ? [...el.cells].map(c => c.textContent).join('｜') : el.matches('.chain div') ? $('dt', el).textContent + '：' + $('dd', el).textContent : el.matches('h2') ? $('span', el).textContent : el.textContent, el.matches('h2') ? '標題' : '');
    });
    $$('.q', s).forEach(q => add(q, $$('.stem .tx', q).map(x => x.textContent).join(' '), `練習第 ${q.id.split('-')[1]} 題`));
  });
}
function search() {
  const v = norm(find.value); hits.hidden = !v; list.hidden = !!v; toc.scrollTop = 0; if (!v) return; if (!index) build();
  const r = index.filter(i => i.z.includes(v)).sort((a, b) => (b.k === '標題') - (a.k === '標題')); hits.innerHTML = `<p>${r.length ? `找到 ${r.length} 筆${r.length > 40 ? '，先列 40 筆' : ''}` : '找不到，換個短一點的詞試試'}</p>`;
  r.slice(0, 40).forEach(i => {
    const b = document.createElement('button'); b.type = 'button'; const h = document.createElement('small'); h.textContent = (isNo(i.n) ? i.n + '　' : '') + title[i.n] + (i.k && i.k !== '標題' ? '　' + i.k : '');
    const w = find.value.trim(), p = i.t.toLowerCase().indexOf(w.toLowerCase()), from = p > 24 ? p - 16 : 0, s = document.createElement('span');
    if (p < 0) s.textContent = i.t.slice(from, from + 64); else { const m = document.createElement('mark'); m.textContent = i.t.slice(p, p + w.length); s.append((from ? '…' : '') + i.t.slice(from, p), m, i.t.slice(p + w.length, Math.max(p + w.length, from + 64))) }
    if (i.t.length > from + 64) s.append('…'); b.append(h, s); b.addEventListener('click', () => show(i.n, { el: i.el })); hits.append(b);
  });
}
find.addEventListener('input', search); find.addEventListener('keydown', e => { if (e.key === 'Escape' && find.value) { e.stopPropagation(); find.value = ''; search() } });

/* ---------- 檢核表 ---------- */
$$('.chk-list input').forEach(i => { i.checked = !!mem.c[i.id]; i.addEventListener('change', () => { if (i.checked) mem.c[i.id] = 1; else delete mem.c[i.id]; save() }) });

/* 授權全文放在另一個檔案，點開才讀 */
$('.lic')?.addEventListener('toggle', e => { const p = $('pre', e.target); if (e.target.open && !p.textContent) fetch('assets/licenses.txt').then(r => r.ok ? r.text() : Promise.reject()).then(t => { p.textContent = t }).catch(() => { p.textContent = '讀不到授權檔，請重新整理再試一次。' }) });

addEventListener('beforeprint', () => $$('.on details:not(.lic)').forEach(d => d.open = true));
tally(); show(...fromHash());
if (/^#s/.test(location.hash)) addEventListener('load', () => { if (scrollY < 200) scrollTo(0, 0) });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) addEventListener('load', () => { try { navigator.serviceWorker.register('sw.js').catch(() => { }) } catch (e) { } });
})();

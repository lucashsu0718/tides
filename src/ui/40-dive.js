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

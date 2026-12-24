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
    return [
      [0, far(186, 5, r0, gx, t0 + r0)],
      [a[0][1] * .5, far(187, 4, r0 * 1.02, gx, t0 + r0 - 6)],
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
      [a[8][0] - .004, far(-24, 12, z8.R * .92, cx, z8.y)],
      [a[8][0] + .02, far(-20, 8, z8.R * .92, cx, z8.y)],
      [a[8][1], far(30, -16, z8.R * .92, cx, z8.y)],
      [1, far(182, 2, wide ? z8.R : min(W * .46, (last - y0) * .47), cx, wide ? z8.y : (y0 + last) / 2)]
    ];
  }
  let film, dark;      /* dark：直式畫面裡，字幕後面那塊黑從哪個高度開始 */
  function view(p) {
    let i = 0; while (i < film.length - 2 && p > film[i + 1][0]) i++; const [a, A] = film[i], [b, B] = film[i + 1], t = ramp(p, a, b), lin = k => mix(A[k], B[k], t), lg = k => A[k] * pow(B[k] / A[k], t), lo = lin('lo') * rad, la = lin('la') * rad, tilt = lin('tilt'), r = lg('r'), S = lg('S');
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
  const globe = $('canvas'); let g, B, edge = 1, seen = 0, ready = false, clock = 0, was = -1, size0 = '', lit = false; const cap = Tides.captions(el), tabs = $('.current-tabs'), veil = $('.current-veil'), thumb = tabs.querySelector('i'), btn = [...tabs.querySelectorAll('button')];
  const span = (p, a, b, w = .02) => ramp(p, a, a + w) * (1 - ramp(p, b - w, b));
  function build() {
    B = { n: bundle(NORTH, 24, { loop: true, fine: .16 }), s: bundle(SOUTH, 18, { loop: true, step: 1.5 }), su: bundle(SUMMER, 10, { step: .25, speed: .5, sway: .05, skew: 0 }), wi: bundle(WINTER, 10, { step: .25, speed: .5, sway: .05, skew: 0 }), d: bundle(DEEP, 9, { step: 2, speed: .55, sway: .16 }), u: bundle(SHALLOW, 5, { step: 2, speed: .55, sway: .16 }), tr: bundle(TRADE, 7, { step: 3, lift: 1.03, speed: 3.2, skew: 0, sway: 0 }), we: bundle(WEST, 6, { step: 3, lift: 1.03, speed: 2.6, skew: 0, sway: 0 }), mo: bundle(MONSOON, 5, { step: .5, lift: 1.004, speed: 1.4, skew: 0, sway: 0 }) };
    const n = B.n; B.leg = [8.4, 21, 28.6].map(c => leg(n, c)); B.kuro = [tau(n, leg(n, 7)), tau(n, leg(n, 23))]; B.home = [tau(n, leg(n, 9.4)), tau(n, leg(n, 15.6))];
    B.nor = Object.assign(bundle([...MONSOON].reduce((o, v, i, a) => { if (i % 4 === 0) o.unshift(...a.slice(i, i + 4)); return o }, []), 5, { step: .5, lift: 1.004, speed: 1.4, skew: 0, sway: 0 }));
    /* 黑潮每走一天是 86 公里，也就是地面上的 0.773 度。從鵝鑾鼻外海算起 */
    const K = n.K, C = k => [0, 1, 2].map(i => n.P[(n.n * K + k) * 3 + i]); let k = 0; while (n.T[k] < B.home[0] || C(k)[2] < sin(21.75 * rad)) k++; B.day = [k]; for (let d = 0; B.day.length < 6; k++) { d += ang(C(k), C(k + 1)); if (d >= .773 * B.day.length) B.day.push(k + 1) }
  }
  function state(p) {
    const a = at, [l1, l2, l3] = B.leg, first = 1 - ramp(p, a[0][1] * .62, a[0][1] + .006);      /* 片頭先看到完整的一圈，接著從頭一段一段畫 */
    return {
      p, first, grow: first > 0 ? 1 : key(p, [a[1][0], 0], [a[1][1] - .012, l1], [a[2][0], l1], [a[2][1] - .02, l2], [a[3][0], l2], [mix(a[3][0], a[3][1], .5), l3], [mix(a[3][0], a[3][1], .56), l3], [a[3][1] - .012, 1]), south: key(p, [a[4][0] + .008, 0], [a[4][1] - .012, 1]),
      n: first > 0 ? first : 1 - .72 * ramp(p, a[7][1], a[8][0]), sort: span(p, a[5][0], a[5][1] + .02, .025), trip: key(p, [a[6][0] + .014, 0], [a[6][1] - .018, 4.75]), s: ramp(p, a[4][0], a[4][0] + .01) * (1 - ramp(p, a[5][1], a[6][0])) + .28 * ramp(p, a[8][0], a[8][1]),  deep: ramp(p, a[7][1] + .01, a[8][0] + .01), sink: key(p, [a[8][0] - .005, 0], [a[8][1] + .03, 1]),
      trade: span(p, a[1][0] - .02, a[1][1] + .012), west: span(p, a[3][0], mix(a[3][0], a[3][1], .62)), day: span(p, a[6][0] + .006, a[6][1] + .008, .014), season: span(p, a[7][0] - .004, a[7][1] + .01, .016), winter: ramp(p, mix(...a[7], .46), mix(...a[7], .54))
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
    const p = s.p, a = at, f = (i, d = 0) => span(p, a[i][0] + d, a[i][1] + .004, .016), lo = Math.atan2(v.C[1], v.C[0]) / rad, L = (lo + 360) % 360; placed = []; goal = {};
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
      g = Tides.stage(el, FRAG, { pixels: innerWidth > 900 ? 1.8e6 : 1.1e6 }); if (!g) return; g.onload = () => { was = -1; me.redraw() };
      g.texture('glow', halo(1024, 512, [{ b: B.n, gain: .52, spread: 1.15 }, { b: B.s, gain: .52, spread: 1.15 }]), { wrap: true }); g.texture('deep', halo(512, 256, [{ b: B.d, rgb: [46, 104, 255], gain: .8, spread: 1.5 }]), { wrap: true }); g.texture('tw', island(), { mip: true });
      g.texture('earth', Tides.asset('earth.webp'), { mip: true, wrap: true }).then(() => { lit = true; was = -1; me.redraw() });
    },
    frame(p, t, dt) {
      cap(p); if (pin.clientWidth !== W || pin.clientHeight !== H) { measure(); film = shots(); dark = at.slice(1).flatMap(([a, z], i) => [a, z].map(q => [q, tops[i + 1] - H * (i === 5 ? .08 : .16)])); veil.classList.toggle('current-side', wide); unitPx = wide && W >= 960 ? 1.25 : 1; was = -1 } if (!g) return;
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
  tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) scrollTo({ top: scrollY + el.getBoundingClientRect().top + (el.offsetHeight - pin.offsetHeight) * mix(...at[7], +b.dataset.f), behavior: still.matches ? 'auto' : 'smooth' }) });
});

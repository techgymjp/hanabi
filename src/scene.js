// 3Dの描画。軽くするためライブラリを使わず、光の粒の動きはGPUで計算する。
import { CONFIG, clamp, heightAt, depthAt } from './config.js';

const mobile = matchMedia('(pointer: coarse)').matches;
const Q = mobile ? CONFIG.mobile : CONFIG.desktop;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const RULER = { x: -0.36, z: -2.2, top: 1.72, len: 1.42 };
const TUBE = { x: 0.3, z: -2.3, r: 0.19, h: 1.15 };
const AIM_PITCH = -0.27;
// 1発の中の色。[中心, 中間, 外周]。途中で隣の色へ移り変わる
const PALETTES = [
  [[1, .78, .2], [1, .22, .42], [.25, .62, 1]],
  [[1, .35, .75], [.3, .95, .85], [1, .72, .18]],
  [[.4, 1, .4], [1, .85, .25], [1, .25, .25]],
  [[.35, .7, 1], [.75, .4, 1], [1, .45, .65]],
  [[1, .5, .15], [.35, 1, .55], [.65, .4, 1]],
];

// 小花と、締めの7発が開く場所
const AROUND = [[-15, -17], [15, -15], [-16, 15], [16, 17], [0, -24], [0, 25]];
const FINALE = [[-13, 38, -85], [13, 44, -85], [-12, 58, -85], [13, 65, -85], [-1, 72, -85], [1, 34, -85], [0, 53, -85]];

const VP = 'uniform mat4 vp;';
const MESH_V = `#version 300 es
${VP}uniform vec3 off,scl,glow;in vec3 p,c;out vec3 v;
void main(){vec3 q=p*scl+off;gl_Position=vp*vec4(q,1.);v=c+glow*(c*2.+.012);}`;
const MESH_F = `#version 300 es
precision highp float;in vec3 v;out vec4 o;
void main(){float n=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));o=vec4(v+(n-.5)/200.,1.);}`;
const DOT_F = `#version 300 es
precision mediump float;in vec4 v;out vec4 o;
void main(){vec2 d=gl_PointCoord*2.-1.;float a=max(0.,1.-dot(d,d));o=vec4(v.rgb*v.a*a*a,1.);}`;
const DOT_V = `#version 300 es
${VP}uniform float px;in vec3 p;in vec4 c;in float s;out vec4 v;
void main(){gl_Position=vp*vec4(p,1.);gl_PointSize=clamp(s*px/max(gl_Position.w,.1),1.5,64.);v=c;}`;
// d:ゆがみ e:ずれの向き(-1早い 1遅い) t:開いてからの秒数
const BURST_V = `#version 300 es
${VP}uniform float px,t,d,e,R,life,gain;uniform mediump float mir;uniform vec3 o,c1,c2,c3;in vec3 dir;in vec3 r;out vec4 v;
void main(){
 float u=max(0.,t-r.z*.55*min(1.,t*1.4));
 vec3 q=dir+d*.09*vec3(sin(dir.y*5.+1.),sin(dir.x*4.+dir.z*3.),cos(dir.x*6.));
 q*=1.+d*.14*(r.x-.5);q.y*=1.-.2*d;q.x+=d*.1*dir.y;
 float el=atan(o.y-1.7,-o.z),cs=cos(el),sn=sin(el);q=vec3(q.x,q.y*cs-q.z*sn,q.y*sn+q.z*cs); // 円を見る人の正面に向ける
 float k=2.6,x=(1.-exp(-k*u))/(1.-exp(-k*2.));
 vec3 w=o+q*R*x;
 w.y-=(1.1+max(0.,e)*d*2.4)*u*u;
 w.y+=(e<0.?d*5.:-d*6.)*x;
 float far=length(w.xz),dim=smoothstep(0.,3.,w.y);
 if(mir>0.){ // 川面：波で縦に縮み、横に揺れる
  float dep=.016+max(0.,atan(w.y-1.7,far))*.15,D=1.7/tan(dep);
  w=vec3(w.x/far*D+sin(D*.9+t*7.+r.x*6.)*D*.011,0.,w.z/far*D);dim*=mir*(.65+.35*sin(D*1.7-t*9.+r.y*6.));
 }
 gl_Position=vp*vec4(w,1.);
 float L=life*(1.-min(.55,.4*d)*r.y);
 float a=(1.-smoothstep(L-.12-.5*min(1.,d),L,t))*(1.-r.z)*(1.-r.z);
 a*=smoothstep(0.,gain<1.?.45:.05,t)*dim*gain;
 float g=length(dir.xy),m1=step(.5,g),m2=step(.8,g),k2=smoothstep(1.05,1.55,t);
 vec3 ca=mix(mix(c1,c2,m1),c3,m2),cb=mix(mix(c3,c1,m1),c2,m2);
 vec3 c=mix(vec3(1.,.93,.8),mix(ca,cb,k2),smoothstep(.03,.25,t));
 v=vec4(c,a*(r.z==0.?1.:.6));
 gl_PointSize=a<.004?0.:clamp((r.z==0.?1.7:1.25)*px/(mir>0.?far:gl_Position.w),1.5,64.);
}`;
const BURST_F = `#version 300 es
precision mediump float;uniform mediump float mir;in vec4 v;out vec4 o;
void main(){vec2 d=gl_PointCoord*2.-1.;d.y*=mir>0.?2.6:1.;float a=max(0.,1.-dot(d,d));o=vec4(v.rgb*v.a*a*a,1.);}`;
const GLOW_V = `#version 300 es
${VP}uniform vec3 o;uniform float R;in vec2 p;out vec2 v;void main(){v=p;gl_Position=vp*vec4(o+vec3(p*R,0.),1.);}`;
const GLOW_F = `#version 300 es
precision mediump float;in vec2 v;uniform vec3 c;out vec4 o;void main(){float a=max(0.,1.-dot(v,v));o=vec4(c*a*a,1.);}`;

function rng(s) { return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32; }

// 陰影は頂点の色に焼き込む
function builder() {
  const a = [];
  const tri = (p, q, r, c, cq = c, cr = c) => a.push(...p, ...c, ...q, ...cq, ...r, ...cr);
  const quad = (p, q, r, s, c, d = c) => { tri(p, q, r, c, c, d); tri(p, r, s, c, d, d); };
  const lit = (c, n) => {
    const w = Math.max(0, n[0] * .75 + n[1] * .35 + n[2] * .55), m = Math.max(0, -n[0] * .7 + n[1] * .5 + n[2] * .3);
    return [c[0] * (.16 + w * 1.05 + m * .12), c[1] * (.16 + w * .74 + m * .2), c[2] * (.2 + w * .46 + m * .42)];
  };
  return {
    a, quad, tri,
    box([x, y, z], [w, h, l], c) {
      const X = [x - w / 2, x + w / 2], Y = [y - h / 2, y + h / 2], Z = [z - l / 2, z + l / 2];
      quad([X[0], Y[0], Z[1]], [X[1], Y[0], Z[1]], [X[1], Y[1], Z[1]], [X[0], Y[1], Z[1]], lit(c, [0, 0, 1]));
      quad([X[0], Y[1], Z[0]], [X[1], Y[1], Z[0]], [X[1], Y[1], Z[1]], [X[0], Y[1], Z[1]], lit(c, [0, 1, 0]));
      quad([X[1], Y[0], Z[0]], [X[1], Y[0], Z[1]], [X[1], Y[1], Z[1]], [X[1], Y[1], Z[0]], lit(c, [1, 0, 0]));
      quad([X[0], Y[0], Z[0]], [X[0], Y[0], Z[1]], [X[0], Y[1], Z[1]], [X[0], Y[1], Z[0]], lit(c, [-1, 0, 0]));
    },
    // prof: [高さ, 半径, 色(省略可)] の並び。axis=0なら横向き
    lathe([x, y, z], prof, c, n = 24, axis = 1, self = 0) {
      for (let i = 1; i < prof.length; i++) for (let j = 0; j < n; j++) {
        const [h0, r0] = prof[i - 1], [h1, r1, cc = c] = prof[i];
        const at = (h, r, k) => { const t = k / n * Math.PI * 2, u = Math.cos(t) * r, v = Math.sin(t) * r; return axis ? [x + u, y + h, z + v] : [x + h, y + u, z + v]; };
        const col = k => { const t = k / n * Math.PI * 2, s = r0 === r1 ? 0 : h0 === h1 ? 1 : (r0 - r1) / Math.hypot(r0 - r1, h1 - h0), g = Math.sqrt(1 - s * s); const m = axis ? [Math.cos(t) * g, s, Math.sin(t) * g] : [s, Math.cos(t) * g, Math.sin(t) * g]; return self ? cc.map(q => q * (.55 + .45 * Math.max(0, m[2]))) : lit(cc, m); };
        const A = col(j), B = col(j + 1), p = at(h0, r0, j), q = at(h0, r0, j + 1), r = at(h1, r1, j + 1), s = at(h1, r1, j);
        tri(p, q, r, A, B, B); tri(p, r, s, A, B, A);
      }
    },
  };
}

export function createScene(canvas, startLevel = 0) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: !mobile, powerPreference: 'high-performance' });
  if (!gl) return null;
  const prog = (v, f, attrs) => {
    const p = gl.createProgram();
    for (const [ty, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const geo = (data, sizes, dyn) => {
    const vao = gl.createVertexArray(), b = gl.createBuffer(), st = sizes.reduce((x, y) => x + y);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, dyn ? data : new Float32Array(data), dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    let o = 0; sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, st * 4, o * 4); o += s; });
    return { vao, b, n: data.length / st };
  };
  const draw = (g, mode, n = g.n) => { gl.bindVertexArray(g.vao); gl.drawArrays(mode, 0, n); };

  const mesh = prog(MESH_V, MESH_F, ['p', 'c']), dot = prog(DOT_V, DOT_F, ['p', 'c', 's']);
  const burstP = prog(BURST_V, BURST_F, ['dir', 'r']), glowP = prog(GLOW_V, GLOW_F, ['p']);
  const rand = rng(77), G = {};

  { // 空（濃紺から地平線のうす紫へ）と遠景
    const s = builder(), rows = [[-60, [.05, .06, .11]], [0, [.17, .13, .24]], [70, [.085, .085, .215]], [190, [.04, .05, .15]], [600, [.018, .024, .085]]];
    for (let i = 1; i < rows.length; i++) s.quad([-900, rows[i - 1][0], -300], [900, rows[i - 1][0], -300], [900, rows[i][0], -300], [-900, rows[i][0], -300], rows[i - 1][1], rows[i][1]);
    G.sky = geo(s.a, [3, 3]);
    const w = builder();
    const hill = (z, base, amp, f, ph, c, d) => { const h = x => base + amp * (Math.sin(x * f + ph) + .5 * Math.sin(x * f * 2.3 + ph * 2) + .15 * Math.sin(x * f * 9)); for (let x = -560; x < 560; x += 5) { const p = h(x), q = h(x + 5); w.tri([x, 0, z], [x + 5, 0, z], [x + 5, q, z], d, d, c); w.tri([x, 0, z], [x + 5, q, z], [x, p, z], d, c, c); } };
    hill(-250, 13, 5, .018, 1, [.055, .052, .11], [.075, .066, .125]);
    hill(-200, 7, 2.6, .034, 4, [.03, .033, .068], [.045, .045, .08]);
    // 川、対岸、手前の土手
    w.quad([-560, 0, -4.6], [560, 0, -4.6], [560, 0, -60], [-560, 0, -60], [.012, .02, .045], [.03, .036, .078]);
    w.quad([-560, 0, -60], [560, 0, -60], [560, 0, -150], [-560, 0, -150], [.03, .036, .078], [.085, .072, .13]);
    w.quad([-560, 0, -149], [560, 0, -149], [560, 2.2, -152], [-560, 2.2, -152], [.012, .014, .025], [.02, .02, .035]);
    for (let i = 0; i < 26; i++) { const x = -78 + i * 6.2 + rand() * 2; w.quad([x - .45, .02, -148], [x + .45, .02, -148], [x + .16, .02, -92], [x - .16, .02, -92], [.42, .2, .08], [.04, .04, .08]); }
    w.quad([-40, -.02, 3], [40, -.02, 3], [40, .02, -4.7], [-40, .02, -4.7], [.05, .05, .045], [.028, .036, .034]);
    for (let i = 0; i < 260; i++) { const x = (rand() - .5) * 9, z = -3.4 - rand() * 1.3, h = .1 + rand() * .26, l = (rand() - .5) * .12; w.tri([x - .014, 0, z], [x + .014, 0, z], [x + l, h, z], [.018, .03, .026], [.018, .03, .026], [.07, .085, .055]); }
    G.world = geo(w.a, [3, 3]);
  }
  { // 手元：筒、導火線の台、物差し
    const s = builder(), T = TUBE, wood = [.5, .33, .2], dark = [.2, .15, .13], rope = [.72, .58, .38], R = RULER;
    const u = builder();
    u.quad([-.55, .021, .32], [.3, .021, .32], [.2, .021, -.3], [-.3, .021, -.3], [.012, .012, .012]);
    u.lathe([0, 0, 0], [[0, T.r], [T.h, T.r], [T.h, T.r * .86], [T.h - .12, T.r * .8, [.03, .025, .03]]], [.34, .13, .1], 28);
    for (const y of [.16, .2, .58, .62, .98, 1.02]) u.lathe([0, y, 0], [[0, T.r], [.004, T.r + .014], [.03, T.r + .014], [.034, T.r]], rope, 28);
    for (const x of [-.27, .27]) u.box([x, .3, .06], [.07, .6, .07], wood);
    u.box([0, .36, .23], [.62, .08, .05], wood);
    G.tube = geo(u.a, [3, 3]);
    s.box([R.x - .16, .98, R.z - .06], [.06, 1.96, .06], wood);
    s.box([R.x + .02, 1.93, R.z - .06], [.46, .06, .06], wood);
    s.box([R.x - .16, .04, R.z - .02], [.3, .08, .34], wood);
    s.lathe([R.x - .07, 1.83, R.z - .02], [[0, .001], [0, .1], [.02, .1], [.02, .068, rope], [.05, .074, rope], [.09, .068, rope], [.12, .068, rope], [.12, .1], [.14, .1], [.14, .001]], dark, 20, 0);
    s.box([R.x + .115, R.top - R.len / 2, R.z - .03], [.13, R.len + .06, .02], [.86, .7, .46]);
    s.box([R.x - .02, R.top - R.len - .01, R.z - .05], [.3, .035, .03], wood);
    for (let i = 0; i <= CONFIG.rulerMax * 4; i++) { const y = R.top - i / 4 / CONFIG.rulerMax * R.len, big = i % 4 === 0, w = big ? .085 : i % 2 === 0 ? .055 : .028; s.box([R.x + .052 + w / 2, y, R.z - .017], [w, big ? .009 : .005, .004], [.09, .05, .04]); }
    const lx = .78, lz = -4;  // 提灯
    s.box([lx, .85, lz - .1], [.05, 1.7, .05], dark); s.box([lx + .08, 1.68, lz], [.24, .035, .035], dark);
    const lp = [[-.27, .09]]; for (let i = 0; i <= 14; i++) { const a = i / 14 * 2 - 1; lp.push([a * .25, .09 + .115 * Math.sqrt(1 - a * a * .96) - (i % 2 ? .009 : 0), [1, .5 - .1 * Math.abs(a), .2]]); }
    s.lathe([lx + .17, 1.36, lz], lp, [.1, .07, .06], 20, 1, 1);
    s.lathe([lx + .17, 1.62, lz], [[-.01, .1], [.03, .1], [.03, 0]], dark, 16);
    G.near = geo(s.a, [3, 3]);
    const f = builder(); f.lathe([0, 0, 0], [[-1, 1], [0, 1]], [.93, .86, .72], 10); G.cord = geo(f.a, [3, 3]);
    const m = builder(); m.tri([0, 0, 0], [.09, .035, 0], [.09, -.035, 0], [.95, .2, .16]); G.mark = geo(m.a, [3, 3]);
    const m2 = builder(); m2.tri([0, 0, 0], [.07, .027, 0], [.07, -.027, 0], [.85, .85, .8]); G.base = geo(m2.a, [3, 3]);
  }
  { // 星と対岸の提灯
    const p = [];
    for (let i = 0; i < (mobile ? 130 : 260); i++) { const b = .3 + rand() ** 3 * .7; p.push((rand() - .5) * 560, 24 + rand() * 330, -290, .8, .86, 1, b, 1.2 + b * 1.4); }
    for (let i = 0; i < 26; i++) { const x = -78 + i * 6.2 + rand() * 2; p.push(x, 4.2 + Math.sin(i * 1.9) * .3, -149, 1, .52, .2, .95, 2.6); }
    const far = rng(5); // 横に広い画面でだけ見える、両端の星
    for (let i = 0; i < (mobile ? 90 : 180); i++) { const b = .3 + far() ** 3 * .7; p.push((i % 2 ? 1 : -1) * (280 + far() * 270), 24 + far() * 330, -290, .8, .86, 1, b, 1.2 + b * 1.4); }
    G.stars = geo(p, [3, 4, 1]);
    const b = [], n = Q.stars, rim = Math.round(n * .24);
    const rs = Array.from({ length: n }, () => [rand(), rand()]);
    // 尾の順に並べ、先頭から描く数を減らせば尾が短くなるようにする
    for (let j = 0; j < Q.trail; j++) for (let i = 0; i < n; i++) { const [q, w] = rs[i];
      // 一部の星は輪郭の上に等間隔に並べ、円をはっきり見せる
      if (i < rim) { const a = i / rim * Math.PI * 2; b.push(Math.cos(a), Math.sin(a), 0, q, w, j / Q.trail); continue; }
      const y = 1 - (i - rim + .5) / (n - rim) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963; b.push(Math.cos(a) * r, y, Math.sin(a) * r, q, w, j / Q.trail); }
    G.burst = geo(b, [3, 3]);
    G.quad = geo([-1, -1, 1, -1, -1, 1, 1, 1], [2]);
  }
  const TN = 26, tailData = new Float32Array(TN * 8); G.tail = geo(tailData, [3, 4, 1], true);

  let W = 0, H = 0, res = 1, pitch = AIM_PITCH, side = 0, vp = new Float32Array(16), px = 1;
  const lost = { v: false };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost.v = true; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  function resize() {
    const d = Math.min(devicePixelRatio || 1, Q.dpr) * res, w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d);
    if (w !== W || h !== H) { canvas.width = W = w; canvas.height = H = h; }
  }
  addEventListener('resize', resize);

  // 動きが重いときは、映り込み、尾の長さ、解像度の順に減らす
  const LEVELS = [1, 1, 1, .8, .64, CONFIG.minScale];
  let slow = 0, seen = 0, sum = 0, level = 0, from = null, settled = false;
  function setLevel(n) { level = clamp(n, 0, LEVELS.length - 1); res = LEVELS[level]; resize(); }
  function measure(dt) {
    if (dt > .2) return;
    if (settled) return;
    seen++; sum += dt; if (dt > .021) slow++;
    if (seen < 60) return;
    const avg = sum / seen, heavy = slow > 24;
    seen = slow = sum = 0;
    if (!heavy) { from = null; return; }
    // 省電力などで元から30コマに抑えられている端末では、下げても速くならない。そのときは画質を戻す
    if (from && level >= from.level + 3) {
      if (avg > from.avg * .92) { settled = true; setLevel(from.level); return; }
      from = null;
    }
    from ||= { avg, level };
    setLevel(level + 1);
  }

  setLevel(startLevel);

  function camera(pitch, half, dx = 0) {
    const asp = W / H, f = 1 / Math.tan((half || (asp < .8 ? 35 : 31)) * Math.PI / 180), c = Math.cos(pitch), s = Math.sin(pitch), n = .1, F = 1200, a = (F + n) / (n - F), b = 2 * F * n / (n - F), y = 1.7;
    // 射影 × 上下の回転 × カメラの高さ
    vp.set([f / asp, 0, 0, 0, -dx * s, f * c, -a * s, s, dx * c, f * s, a * c, -c, dx * s * y, -f * c * y, a * s * y + b, -s * y]);
    px = H * .5 * f;
  }

  // view: { mode:'aim'|'air', shell, fuse, last, base, t, round, err, grade, color }
  function render(view, dt) {
    if (lost.v || !W) return;
    const { t = 0, round } = view, air = view.mode === 'air', bt = air ? t - view.fuse : -1;
    const at = air ? Math.min(t, view.fuse) : 0;
    let goal = AIM_PITCH, pos;
    if (air) { pos = [0, heightAt(at, round), depthAt(at)]; pos[0] = TUBE.x * Math.exp(-4 * at); goal = clamp(Math.atan2(pos[1] - 1.7, -pos[2]) - .05, bt > 0 ? .36 : AIM_PITCH, .47); }
    if (view.still) goal = .36;
    pitch += (goal - pitch) * (view.still === 'snap' ? 1 : 1 - Math.exp(-dt * (air ? 7 : 9)));
    side += ((view.still || W / H < CONFIG.wide ? 0 : CONFIG.shift) - side) * (view.still === 'snap' ? 1 : 1 - Math.exp(-dt * 9));
    const st = air && !view.still && !view.sample ? bt - view.shell.soundDelay : -1;
    const shake = st > 0 && st < .6 && !calm ? Math.sin(st * 70) * Math.exp(-st * 9) * CONFIG.shake * (view.shell.tube - .6) / .68 : 0;
    if (view.photo) camera((view.photo - 9) * Math.PI / 180, view.photo); else camera(pitch + shake, 0, side);
    const pal = PALETTES[(view.color || 0) % PALETTES.length];
    const flash = bt >= 0 && !view.sample ? Math.min(1, bt * 9) * Math.exp(-bt * 1.7) * CONFIG.flash * (calm ? .4 : 1) * (view.grade === 3 ? .5 : 1) : 0;

    gl.viewport(0, 0, W, H); gl.clearColor(.01, .013, .045, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(mesh.p); gl.uniformMatrix4fv(mesh.u.vp, false, vp);
    const put = (o, s, g = [0, 0, 0]) => { gl.uniform3fv(mesh.u.off, o); gl.uniform3fv(mesh.u.scl, s); gl.uniform3fv(mesh.u.glow, g); };
    const one = [1, 1, 1], zero = [0, 0, 0];
    put(zero, one, pal[0].map(v => v * flash * .5)); draw(G.sky, gl.TRIANGLES);
    put(zero, one, pal[0].map(v => v * flash * 4)); draw(G.world, gl.TRIANGLES);
    if (pitch < .32 && !view.still && !view.photo) {
      gl.enable(gl.DEPTH_TEST);
      put(zero, one); draw(G.near, gl.TRIANGLES);
      const L = v => v / CONFIG.rulerMax * RULER.len, top = RULER.top;
      const k = view.shell.tube; put([TUBE.x, 0, TUBE.z], [k, .8 + .2 * k, k]); draw(G.tube, gl.TRIANGLES);
      if (view.base) { put([RULER.x + .115, top - L(view.base), RULER.z + .015], one); draw(G.base, gl.TRIANGLES); }
      if (view.last) { put([RULER.x + .115, top - L(view.last), RULER.z + .02], one); draw(G.mark, gl.TRIANGLES); }
      if (!air) { put([RULER.x, top + .06, RULER.z], [.017, .06 + L(view.fuse), .017]); draw(G.cord, gl.TRIANGLES); }
      else if (t < .5) { put([RULER.x + t * .5, top - 3 * t * t, RULER.z + .05], [.017, L(view.fuse), .017]); draw(G.cord, gl.TRIANGLES); }
      gl.disable(gl.DEPTH_TEST);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(dot.p); gl.uniformMatrix4fv(dot.u.vp, false, vp); gl.uniform1f(dot.u.px, px);
    draw(G.stars, gl.POINTS);

    if (air && bt < .25) { // 昇る玉と、その尾。頂点に近づくほど尾が短くなる
      const v = clamp(1 - at / round.T, 0, 1);
      for (let i = 0; i < TN; i++) {
        const u = Math.max(0, at - i * .016), k = 1 - i / TN, o = i * 8, dead = view.sample ? clamp((view.fuse - t) / .7, 0, 1) : bt > 0 ? 1 - bt * 4 : 1;
        const wob = i * .012 * Math.sin(i * 7 + t * 40);
        tailData.set([TUBE.x * Math.exp(-4 * u) + wob, heightAt(u, round) - i * .05, depthAt(u), 1, .78 - i * .012, .5 - i * .012, (i ? k * k * (.3 + .5 * v) : .9) * dead, (i ? .8 : 1.7) * (.6 + .4 * view.shell.tube)], o);
      }
      if (t < .25) tailData.set([TUBE.x, TUBE.h + .1, TUBE.z, 1, .6, .25, (1 - t * 4) * .7, .9], (TN - 1) * 8);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.tail.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, tailData);
      draw(G.tail, gl.POINTS);
    }
    // 1つの花火。ずれが大きいほどゆがみ、小さくなる
    const bloom = (o, t, R, life, err, pal, trail, mirror, gain = 1) => {
      const a = Math.abs(err), d = clamp((a - CONFIG.perfect) / (CONFIG.fair - CONFIG.perfect), 0, 1) * .5 + clamp((a - CONFIG.fair) / .6, 0, 1) * .8;
      const r = R * (err < 0 ? 1 - .5 * clamp((a - CONFIG.good) / .8, 0, 1) : 1 - .3 * clamp((a - CONFIG.good) / 1, 0, 1)), u = burstP.u;
      gl.uniform1f(u.t, t); gl.uniform1f(u.d, d); gl.uniform1f(u.e, Math.sign(err)); gl.uniform1f(u.R, r); gl.uniform1f(u.life, life); gl.uniform1f(u.gain, gain); // 小さい花は粒が重なって白くなるので、暗めにゆっくり明るくする
      gl.uniform3fv(u.o, o); gl.uniform3fv(u.c1, pal[0]); gl.uniform3fv(u.c2, pal[1]); gl.uniform3fv(u.c3, pal[2]);
      gl.uniform1f(u.mir, 0); draw(G.burst, gl.POINTS, Q.stars * trail);
      if (mirror) { gl.uniform1f(u.mir, CONFIG.reflection); draw(G.burst, gl.POINTS, Q.stars * mirror); }
    };
    const color = i => PALETTES[i % PALETTES.length];
    if (bt >= 0 && !view.sample && bt < view.shell.life + .2) {
      gl.useProgram(glowP.p); gl.uniformMatrix4fv(glowP.u.vp, false, vp);
      gl.uniform3fv(glowP.u.o, pos); gl.uniform1f(glowP.u.R, view.shell.radius * 1.3); gl.uniform3fv(glowP.u.c, pal[0].map(v => v * flash)); draw(G.quad, gl.TRIANGLE_STRIP);
    }
    gl.useProgram(burstP.p); gl.uniformMatrix4fv(burstP.u.vp, false, vp); gl.uniform1f(burstP.u.px, px);
    const half = Math.ceil(Q.trail / 2), low = level > 1 && !view.photo;
    if (bt >= 0 && !view.sample) {
      if (bt < view.shell.life + .2) bloom(pos, bt, view.shell.radius, view.shell.life, view.err, pal, low ? half : Q.trail, level < 1 || view.photo ? half : 0);
      const c = CONFIG.combo; // 連続成功の小花。大輪のまわりに順に開く
      if (!view.photo) for (let i = 0, n = Math.min(c.max, (view.streak || 0) - 1); i < n; i++) {
        const t = bt - c.start - i * c.step, [x, y] = AROUND[i];
        if (t > 0 && t < c.life + .1) bloom([pos[0] + x, pos[1] + y, pos[2]], t, c.radius, c.life, 0, color((view.color || 0) + i + 1), low ? 2 : 4, 0, .5);
      }
    }
    if (view.encore) view.encore.forEach((s, i) => {
      const e = CONFIG.encore, t = view.t - i * e.step - .3;
      if (t > 0 && t < s.shell.life + .2) bloom(FINALE[i], t, s.shell.radius * (i === FINALE.length - 1 ? e.last : e.scale), s.shell.life, s.err, color(s.color), low ? 3 : 6, level < 1 ? 2 : 0, .8);
    });
  }
  // 物差しの印の右端が、画面のどこに見えるか（名札を添えるため）。手元を見ていないときはnull
  function markAt(fuse) {
    if (Math.abs(pitch - AIM_PITCH) > .2) return null;
    const x = RULER.x + .215, y = RULER.top - fuse / CONFIG.rulerMax * RULER.len, z = RULER.z + .02;
    const at = i => vp[i] * x + vp[i + 4] * y + vp[i + 8] * z + vp[i + 12], w = at(3);
    return [(at(0) / w + 1) / 2 * canvas.clientWidth, (1 - at(1) / w) / 2 * canvas.clientHeight];
  }
  // いちばんよかった1発を、同じ計算でもう一度描いて写真にする
  function photo(shot, out, x, y) {
    const { at, width, height, halfAngle } = CONFIG.photo, keep = pitch;
    canvas.width = W = width; canvas.height = H = height;
    render({ mode: 'air', ...shot, t: shot.fuse + at, photo: halfAngle * (shot.shell.n / 5) ** 0.21 }, 0);
    out.drawImage(canvas, x, y);
    pitch = keep; resize();
  }
  return { photo, markAt, render, measure, mobile, get level() { return level; } };
}

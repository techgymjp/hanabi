// 音はすべて計算で作る。prepare() が終わるまでゲームは始められない。
import { CONFIG } from './config.js';
const SR = 22050, TAU = Math.PI * 2;
const buf = {};
let ctx, master, ambient, live = [];
export let muted = false;

function make(sec, fn, peak = 0.9) {
  const b = new AudioBuffer({ length: Math.ceil(sec * SR), sampleRate: SR, numberOfChannels: 1 });
  const d = b.getChannelData(0);
  let m = 1e-6;
  for (let i = 0; i < d.length; i++) { d[i] = fn(i / SR, i); m = Math.max(m, Math.abs(d[i])); }
  const fade = Math.min(400, d.length >> 2);
  for (let i = 0; i < d.length; i++) d[i] *= peak / m * Math.min(1, (d.length - i) / fade);
  return b;
}
const noise = () => Math.random() * 2 - 1;
const lowpass = k => { let y = 0; return x => (y += k * (x - y)); };
function boom(sec, f0, decay) {
  const a = lowpass(0.05), b = lowpass(0.012); let ph = 0;
  return make(sec, t => {
    ph += TAU * (28 + f0 * Math.exp(-t * 9)) / SR;
    const at = Math.min(1, t * 300);
    // 小さなスピーカーでも低音を感じられるよう、軽くつぶして倍音を足す
    return at * Math.tanh(1.9 * (Math.sin(ph) * Math.exp(-t * decay) + a(noise()) * 1.6 * Math.exp(-t * 11) + b(noise()) * 3 * Math.exp(-t * 1.7)));
  });
}
function echo(sec) {
  const a = lowpass(0.03), b = lowpass(0.03);
  return make(sec, t => b(a(noise())) * Math.min(1, t * 9) * Math.exp(-t * 2.6));
}
function crackle(sec) {
  const ev = Array.from({ length: 70 }, () => [Math.random() * (sec - 0.2), 0.2 + Math.random() ** 3]).sort((x, y) => x[0] - y[0]);
  let i = 0, e = 0;
  return make(sec, t => { while (i < ev.length && ev[i][0] <= t) e += ev[i++][1]; e *= 0.978; return noise() * e * Math.sin(Math.PI * t / sec); }, 0.6);
}
function clapping(sec) {
  const ev = Array.from({ length: 240 }, () => [Math.random() ** 1.3 * (sec - 0.3), 0.3 + Math.random() * 0.7]).sort((a, b) => a[0] - b[0]);
  let i = 0, e = 0, y = 0;
  return make(sec, t => {
    while (i < ev.length && ev[i][0] <= t) e += ev[i++][1];
    e *= 0.9925;
    const n = noise(), h = n - y; y += 0.35 * h;
    return h * e * Math.min(1, t * 4) * (1 - t / sec);
  }, 0.7);
}
function murmur(sec) {
  const v = Array.from({ length: 12 }, () => ({ f: 105 + Math.random() * 130, d: Math.random() * 0.25, p: Math.random() * 6 }));
  const lp = lowpass(0.13);
  return make(sec, t => {
    let s = 0;
    for (const o of v) {
      const u = t - o.d; if (u < 0) continue;
      o.p += TAU * o.f * (1.08 - 0.13 * u / sec) / SR;
      s += (Math.sin(o.p) + 0.7 * Math.sin(2 * o.p) + 0.55 * Math.sin(3 * o.p) + 0.2 * Math.sin(4 * o.p)) * Math.min(1, u * 5);
    }
    return lp(s + noise() * 0.8) * Math.sin(Math.PI * Math.min(1, t / sec)) ** 0.8;
  }, 0.6);
}
// 大歓声：大勢の「わーっ」。声の高さは上がってから下がり、口の形（あ）の響きと、ざわめき、指笛を重ねる
function cheer(sec) {
  const v = Array.from({ length: 34 }, (_, i) => ({ f: (i % 2 ? 190 : 340) * (0.8 + Math.random() * 0.5), d: Math.random() ** 1.5 * 0.5, p: Math.random(), w: 4 + Math.random() * 3, a: 0.6 + Math.random() * 0.4, e: sec * (0.6 + Math.random() * 0.4) }));
  const ring = (f, bw) => { let a = 0, b = 0; const q = Math.exp(-Math.PI * bw / SR), c = 2 * q * Math.cos(TAU * f / SR); return x => { const y = (1 - q) * x + c * a - q * q * b; b = a; a = y; return y; }; };
  const f1 = ring(820, 170), f2 = ring(1280, 220), f3 = ring(2700, 400), n1 = ring(1000, 700);
  const calls = [[0.5, 0.5, 1700], [1.25, 0.45, 2100], [1.9, 0.6, 1850]]; let wp = 0;
  return make(sec, t => {
    let x = 0;
    for (const o of v) {
      const u = t - o.d; if (u < 0 || t > o.e) continue;
      o.p += o.f * (0.85 + 0.35 * Math.min(1, u * 4) - 0.2 * u / sec + 0.02 * Math.sin(TAU * o.w * t)) / SR;
      x += o.a * (1 - 2 * (o.p % 1)) * Math.min(1, u * 9) * Math.min(1, (o.e - t) * 3);
    }
    const n = noise(), s = x + n * 5;
    let w = 0;
    for (const [at, len, f] of calls) { const u = (t - at) / len; if (u > 0 && u < 1) { wp += TAU * f * (1 + 0.35 * Math.sin(Math.PI * u)) / SR; w += Math.sin(wp) * Math.sin(Math.PI * u); } }
    return (f1(s) + 0.8 * f2(s) + 0.35 * f3(s) + 0.5 * n1(n * 6) + 0.12 * w) * Math.min(1, t * 5) * (1 - t / sec) ** 0.7;
  }, 0.85);
}

export async function prepare() {
  const crick = lowpass(0.02);
  const jobs = {
    launch: () => boom(1.4, 90, 5),
    burst: () => boom(3, 70, 2.6),
    echo: () => echo(1.8),
    crackle: () => crackle(1.4),
    whistle: () => { let p = 0; const l = lowpass(0.3); return make(2, t => { p += TAU * (1000 + 18 * Math.sin(TAU * 6 * t)) / SR; return Math.sin(p) + 0.25 * l(noise()); }, 0.5); },
    tick: () => make(0.03, t => noise() * Math.exp(-t * 220), 0.35),
    snip: () => make(0.12, t => noise() * (Math.exp(-t * 90) + (t > 0.05 ? Math.exp(-(t - 0.05) * 120) : 0)), 0.6),
    clap: () => clapping(2.4),
    murmur: () => murmur(1.6),
    cheer: () => cheer(3.8),
    night: () => make(4, t => crick(noise()) * 2 + 0.16 * Math.sin(TAU * 3900 * t) * (t % 1 < 0.4 ? Math.max(0, Math.sin(TAU * 20 * t)) * Math.sin(Math.PI * (t % 1) / 0.4) : 0), 0.25),
  };
  for (const k in jobs) { buf[k] = jobs[k](); await new Promise(r => setTimeout(r)); }
}

// ブラウザの決まりで、音の出口は最初に触れたときに開く
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : CONFIG.volume;
    master.connect(ctx.destination);
    ambient = ctx.createGain(); ambient.gain.value = 0.5; ambient.connect(master);
    const s = ctx.createBufferSource(); s.buffer = buf.night; s.loop = true; s.connect(ambient); s.start();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : CONFIG.volume; }
export function pause(p) { if (ctx) (p ? ctx.suspend() : ctx.resume()).catch(() => {}); }

function play(name, when = 0, vol = 1, rate = 1) {
  if (!ctx) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = buf[name]; s.playbackRate.value = rate; g.gain.value = vol;
  s.connect(g).connect(master); s.start(ctx.currentTime + when);
  live.push(s); s.onended = () => { live = live.filter(x => x !== s); g.disconnect(); };
  return { s, g };
}
export const tick = () => play('tick', 0, 0.6);
export function stopAll() {
  live.forEach(s => { try { s.stop(); } catch {} });
  if (ctx) { ambient.gain.cancelScheduledValues(0); ambient.gain.value = 0.5; }
}

// 開く時刻は打ち上げた時点で決まるので、1発分の音をまとめて予約する
export function flight(fuse, apex, grade, shell, sample, streak = 0) {
  if (!ctx) return;
  const now = ctx.currentTime, quiet = Math.max(0.12, fuse - CONFIG.hush);
  play('snip', 0, 0.7); play('launch', 0.02, 0.9, shell.pitch);
  const w = play('whistle', 0.1, 0), k = Math.sqrt(shell.pitch);
  w.s.loop = true;
  w.g.gain.setValueAtTime(0, now + 0.1);
  w.g.gain.linearRampToValueAtTime(0.13, now + Math.min(0.3, quiet));
  w.g.gain.linearRampToValueAtTime(0.03, now + quiet);
  w.g.gain.linearRampToValueAtTime(0, now + quiet + 0.05);
  w.s.playbackRate.setValueAtTime(2 * k, now + 0.1);
  w.s.playbackRate.linearRampToValueAtTime(k * (2 - 1.2 * Math.min(1, quiet / apex)), now + quiet);
  w.s.stop(now + quiet + 0.1);
  const a = ambient.gain;
  a.cancelScheduledValues(now); a.setValueAtTime(0.5, now);
  a.linearRampToValueAtTime(0.12, now + 0.2 * quiet); a.setValueAtTime(0.12, now + quiet); a.linearRampToValueAtTime(0, now + quiet + 0.06);
  if (sample) { a.linearRampToValueAtTime(0.5, now + fuse + 0.6); return; } // 見本は開かない
  const b = fuse + shell.soundDelay;
  a.setValueAtTime(0, now + b + 0.6); a.linearRampToValueAtTime(0.5, now + b + 2);
  play('burst', b, (grade === 3 ? 0.6 : 1) / Math.max(1, shell.pitch), shell.pitch * (grade === 3 ? 1.25 : 1));
  for (const [d, v] of CONFIG.echo) play('echo', b + d, v / Math.max(1, shell.pitch), shell.pitch);
  play('crackle', b + 0.35, 0.16, shell.pitch);
  if (grade < 2) play('clap', b + 0.45, grade ? 0.4 : 0.6);
  else play('murmur', b + 0.4, 0.45);
  if (!grade) play('cheer', b + 0.5, 1.2); // 頂点ぴったりのときだけ
  if (streak < 2) return;
  // 続くほど、歓声が重なり、小花が増える
  const n = Math.min(CONFIG.combo.max, streak - 1);
  play('cheer', b + 0.8, 0.3 + 0.08 * n, 1.14); play('clap', b + 1.1, 0.3 + 0.05 * n, 0.93);
  for (let i = 0; i < n; i++) pop(fuse + CONFIG.combo.start + i * CONFIG.combo.step + 0.3, 0.22, 1.7 + 0.1 * (i % 3));
}
function pop(at, vol, rate) { play('burst', at, vol, rate); play('crackle', at + 0.15, 0.08, rate); }
// 締めの一斉打ち上げ。大きい玉ほど低く響き、出来がよいほど歓声が大きい
export function encore(shots, rank) {
  if (!ctx) return;
  const last = 0.3 + (shots.length - 1) * CONFIG.encore.step + 0.3;
  shots.forEach((s, i) => pop(0.3 + i * CONFIG.encore.step + 0.3, i === shots.length - 1 ? 0.7 : 0.38, s.shell.pitch * 1.15));
  play('clap', last + 0.3, 0.45); play('clap', last + 1.4, 0.35, 0.92);
  if (rank > 1) play('cheer', last + 0.35, 0.35 + 0.2 * rank);
}

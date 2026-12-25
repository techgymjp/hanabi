import { CONFIG, clamp, newRound, climb, judge } from './config.js';
import { LANGS, lang, detect, setLang, t, errText } from './i18n.js';
import * as audio from './audio.js';
import { createScene } from './scene.js';

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem('hanabi.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('hanabi.' + k, v); } catch { /* 保存できない環境 */ } },
};
const scene = createScene($('view'));
const verdict = $('verdict'), hint = $('hint'), burn = $('burn');

let screen = 'title', phase = 'aim'; // aim → hold → air → aim …
const TRIALS = CONFIG.trial.length, ORDER = [...CONFIG.trial, ...CONFIG.main];
let round, results, size, shell, last, base, downAt, launchAt, shot, hiddenAt = 0, pointer = null, tickAt = 0, resultNote;
let ready = false;

/* ---- 言語 ---- */
const select = $('lang');
for (const k in LANGS) select.add(new Option(LANGS[k][0], k));
function applyLang(l) {
  setLang(l); select.value = l;
  $('start').textContent = t(ready ? 'start' : 'loading');
}
applyLang(detect(store.get('lang')));
select.onchange = () => { store.set('lang', select.value); applyLang(select.value); };

/* ---- 進行 ---- */
function show(s) { screen = document.body.dataset.screen = s; }
function startRound() {
  round = newRound(round); results = [];
  show('play'); toAim();
}
function toAim() {
  phase = 'aim'; shot = null; pointer = null;
  verdict.className = ''; burn.style.display = 'none';
  const n = results.length, trial = n < TRIALS;
  size = ORDER[n]; shell = CONFIG.shells[size];
  $('count').textContent = trial ? `${t('trial')} ${n + 1} / ${TRIALS}` : `${t('main')} ${n - TRIALS + 1} / ${CONFIG.main.length}`;
  $('size').textContent = t(size);
  // 同じ玉の前回を手がかりにする。まだ無ければ5号玉の前回だけを見せる
  const same = results.findLast(r => r.size === size), five = results.findLast(r => r.size === 's5'), r = same || five;
  last = same?.fuse; base = size === 's5' ? 0 : five?.fuse;
  $('last').textContent = r ? `${t('last')}: ${same ? '' : t(r.size) + ' '}${errText(r.err)}` : '';
  hint.textContent = n < 2 ? t('hold') : n === TRIALS ? t('est') : n === ORDER.length - 1 ? t('final') : '';
}
const fuseAt = now => clamp((now - downAt) / 1000 * CONFIG.fuseRate, CONFIG.fuseMin, shell.fuseMax);
// 長さは描画の速さに左右されないよう、指が触れた時刻と離れた時刻で決める
const stamp = e => { const n = performance.now(); return e.timeStamp > 0 && Math.abs(n - e.timeStamp) < 1000 ? e.timeStamp : n; };

function press(e, id) {
  if (screen !== 'play' || phase !== 'aim' || pointer !== null || $('help').open) return;
  audio.unlock();
  pointer = id; phase = 'hold'; downAt = stamp(e); tickAt = CONFIG.fuseMin;
  if (results.length < 2) hint.textContent = t('release');
}
function release(e, id) {
  if (phase !== 'hold' || pointer !== id) return;
  const fuse = fuseAt(stamp(e));
  const path = climb(round, size);
  shot = { fuse, shell, round: path, color: results.length, ...judge(fuse, path) };
  launchAt = performance.now(); phase = 'air'; pointer = null;
  hint.textContent = $('last').textContent = $('size').textContent = '';
  burn.style.display = 'block'; burn.style.height = 44 * fuse / CONFIG.rulerMax + '%';
  audio.flight(fuse, path.T, shot.grade, shell);
}
function cancel(id) { if (phase === 'hold' && (id === undefined || pointer === id)) toAim(); }

function finish() {
  results.push({ size, ...shot });
  if (results.length < ORDER.length) return toAim();
  const real = results.slice(TRIALS); // 記録は本番だけ
  const avg = Math.round(real.reduce((s, r) => s + Math.abs(r.err), 0) / real.length * 100) / 100;
  const best = real.reduce((a, b) => Math.abs(b.err) <= Math.abs(a.err) ? b : a);
  const old = parseFloat(store.get('best.show'));
  const record = !Number.isNaN(old) && avg < old;
  if (Number.isNaN(old) || record) store.set('best.show', avg);
  resultNote = avg;
  takePhoto(best, avg);
  $('record').classList.toggle('show', record);
  $('avg').textContent = t('sec', avg);
  $('best').textContent = t('best');
  $('chart').replaceChildren(...results.map((r, i) => {
    const li = document.createElement('li');
    li.dataset.g = r.grade; li.dataset.size = r.size; li.classList.toggle('trial', i < TRIALS); li.style.setProperty('--e', clamp(r.err, -1, 1)); li.setAttribute('aria-label', `${t(i < TRIALS ? 'trial' : 'main')} ${t(r.size)} ${errText(r.err)}`);
    return li;
  }));
  phase = 'aim'; shot = null; show('result');
}

/* ---- 写真 ---- */
let photoFile = null;
function takePhoto(best, avg) {
  const { width: w, height: h } = CONFIG.photo, m = 40, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = w + m * 2; c.height = h + m + 210;
  g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, c.width, c.height);
  scene.photo(best, best.size, g, m, m);
  const rtl = document.documentElement.dir === 'rtl', a = rtl ? c.width - m - 8 : m + 8, b = c.width - a, font = getComputedStyle(document.body).fontFamily;
  const put = (text, x, y, size, weight, color, end, max) => {
    g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = end ? 'end' : 'start'; g.fillText(text, x, y, max);
  };
  const y = h + m;
  put(t('title'), a, y + 82, 54, 800, '#2a1a12', false, 600);
  put(`${t(best.size)}  ${errText(best.err)}`, a, y + 136, 34, 600, '#b52a16', false, 600);
  put(location.host + location.pathname.replace(/\/(index\.html)?$/, ''), a, y + 180, 24, 400, '#7a6656', false, 600);
  put(t('avg'), b, y + 52, 28, 600, '#7a6656', true, 340);
  put(t('sec', avg), b, y + 132, 78, 800, '#2a1a12', true, 340);
  photoFile = null;
  const img = $('photo'); img.alt = `${t('best')}: ${t(best.size)} ${errText(best.err)}`;
  c.toBlob(blob => {
    if (!blob) return;
    URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(blob);
    photoFile = new File([blob], 'hanabi.jpg', { type: 'image/jpeg' });
  }, 'image/jpeg', 0.9);
}
$('save').onclick = () => {
  if (!photoFile) return;
  const a = document.createElement('a'); a.href = $('photo').src; a.download = photoFile.name; a.click();
};

/* ---- 入力 ---- */
const view = $('view');
view.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); try { view.setPointerCapture(e.pointerId); } catch { /* 無くても動く */ } press(e, e.pointerId); });
view.addEventListener('pointerup', e => release(e, e.pointerId));
view.addEventListener('pointercancel', e => cancel(e.pointerId));
addEventListener('contextmenu', e => { if (e.target.id !== 'photo') e.preventDefault(); }); // 写真は長押しで保存できる
addEventListener('keydown', e => {
  if (e.code !== 'Space' || screen !== 'play') return;
  e.preventDefault(); if (!e.repeat) press(e, 'key');
});
addEventListener('keyup', e => { if (e.code === 'Space' && screen === 'play') { e.preventDefault(); release(e, 'key'); } });
addEventListener('blur', () => cancel());
document.addEventListener('visibilitychange', () => {
  audio.pause(document.hidden);
  if (document.hidden) { hiddenAt = performance.now(); cancel(); }
  else if (hiddenAt) { launchAt += performance.now() - hiddenAt; hiddenAt = 0; }
});

$('start').onclick = () => { audio.unlock(); $('start').blur(); startRound(); };
$('again').onclick = () => { audio.unlock(); $('again').blur(); startRound(); };
$('home').onclick = () => { titleAt = performance.now(); show('title'); };
$('howto').onclick = () => { $('help').showModal(); $('help').scrollTop = 0; };
$('close').onclick = () => $('help').close();
$('mute').onclick = () => { setMute(!audio.muted); store.set('muted', audio.muted ? 1 : ''); $('mute').blur(); };
function setMute(m) { audio.setMuted(m); $('mute').setAttribute('aria-pressed', !m); }
setMute(!!store.get('muted'));

let toastTimer;
function toast(s) { $('toast').textContent = s; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 1800); }
$('share').onclick = async () => {
  const text = t('shareText', resultNote), url = `${location.origin}${location.pathname}?lang=${lang}`;
  if (navigator.share) {
    const data = { text, url };
    if (photoFile && navigator.canShare?.({ files: [photoFile] })) data.files = [photoFile];
    try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const full = `${text}\n${url}`;
  try { await navigator.clipboard.writeText(full); }
  catch {
    const a = document.createElement('textarea'); a.value = full; document.body.append(a); a.select(); document.execCommand('copy'); a.remove();
  }
  toast(t('copied'));
};

/* ---- 毎フレーム ---- */
let prev = performance.now(), titleAt = prev, titleDrawn = 0;
const demo = { T: 1.6, H: 54 };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - prev) / 1000); prev = now;
  if (screen === 'result' || $('help').open || document.hidden) return; // 見えない間は描かない
  if (screen === 'title') {
    if (scene.mobile && now - titleDrawn < 30) return;
    titleDrawn = now;
    const s = Math.max(0, now - titleAt) / 1000, n = Math.floor(s / 4.2);
    scene.render({ mode: 'air', shell: CONFIG.shells.s5, still: 'snap', t: s % 4.2, fuse: demo.T, round: demo, err: 0, grade: 0, color: n }, dt);
    return;
  }
  scene.measure(dt);
  if (phase === 'air') {
    const at = Math.max(0, performance.now() - launchAt) / 1000, bt = at - shot.fuse;
    if (bt < 0) {
      const k = 1 - at / shot.fuse;
      burn.firstElementChild.style.transform = `scaleY(${k})`;
      burn.style.setProperty('--y', (1 - k) * burn.clientHeight + 'px');
    } else {
      if (burn.style.display !== 'none') burn.style.display = 'none';
      if (bt > shell.soundDelay + CONFIG.labelAfterSound && !verdict.className) {
        if (!audio.muted && CONFIG.vibrate[size]) navigator.vibrate?.(CONFIG.vibrate[size]);
        verdict.dataset.g = shot.grade; verdict.className = 'show';
        verdict.firstElementChild.textContent = errText(shot.err);
        verdict.lastElementChild.textContent = t('g' + shot.grade);
      }
      if (bt > shell.next) { finish(); if (screen === 'result') return; }
    }
    if (phase === 'air') return scene.render({ mode: 'air', t: at, last, base, ...shot }, dt);
  }
  const fuse = phase === 'hold' ? fuseAt(performance.now()) : CONFIG.fuseMin * 0.4;
  if (phase === 'hold' && fuse >= tickAt + 0.25) { tickAt += 0.25; audio.tick(); }
  scene.render({ mode: 'aim', shell, fuse, last, base }, dt);
}

if (scene) {
  requestAnimationFrame(frame);
  audio.prepare().catch(() => {}).then(() => { ready = true; $('start').disabled = false; $('start').textContent = t('start'); });
} else {
  $('start').textContent = 'WebGL2 ✕';
}

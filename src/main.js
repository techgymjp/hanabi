import { CONFIG, clamp, newRound, judge } from './config.js';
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
let round, results, last, downAt, launchAt, shot, hiddenAt = 0, pointer = null, tickAt = 0, resultNote;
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
  round = newRound(round); results = []; last = 0;
  show('play'); toAim();
}
function toAim() {
  phase = 'aim'; shot = null; pointer = null;
  verdict.className = ''; burn.style.display = 'none';
  $('count').textContent = `${results.length + 1} / ${CONFIG.shots}`;
  const r = results.at(-1);
  $('last').textContent = r ? `${t('last')}  ${errText(r.err)}` : '';
  hint.textContent = results.length < 2 ? t('hold') : '';
}
const fuseAt = now => clamp((now - downAt) / 1000 * CONFIG.fuseRate, CONFIG.fuseMin, CONFIG.fuseMax);
// 長さは描画の速さに左右されないよう、指が触れた時刻と離れた時刻で決める
const stamp = e => { const n = performance.now(); return e.timeStamp > 0 && Math.abs(n - e.timeStamp) < 1000 ? e.timeStamp : n; };

function press(e, id) {
  if (screen !== 'play' || phase !== 'aim' || pointer !== null || $('help').open) return;
  audio.unlock();
  pointer = id; phase = 'hold'; downAt = stamp(e); tickAt = CONFIG.fuseMin;
  hint.textContent = results.length < 2 ? t('release') : '';
}
function release(e, id) {
  if (phase !== 'hold' || pointer !== id) return;
  const fuse = fuseAt(stamp(e));
  shot = { fuse, color: results.length, ...judge(fuse, round) };
  last = fuse; launchAt = performance.now(); phase = 'air'; pointer = null;
  hint.textContent = $('last').textContent = '';
  burn.style.display = 'block'; burn.style.height = 44 * fuse / CONFIG.fuseMax + '%';
  audio.flight(fuse, round.T, shot.grade);
}
function cancel(id) { if (phase === 'hold' && (id === undefined || pointer === id)) toAim(); }

function finish() {
  results.push({ err: shot.err, grade: shot.grade });
  if (results.length < CONFIG.shots) return toAim();
  const avg = Math.round(results.reduce((s, r) => s + Math.abs(r.err), 0) / results.length * 100) / 100;
  const best = results.reduce((a, b) => Math.abs(b.err) < Math.abs(a.err) ? b : a);
  const old = parseFloat(store.get('best'));
  const record = !Number.isNaN(old) && avg < old;
  if (Number.isNaN(old) || record) store.set('best', avg);
  resultNote = avg;
  $('record').classList.toggle('show', record);
  $('avg').textContent = t('sec', avg);
  $('best').textContent = `${t('best')}  ${errText(best.err)}`;
  $('chart').replaceChildren(...results.map(r => {
    const li = document.createElement('li');
    li.dataset.g = r.grade; li.style.setProperty('--e', clamp(r.err, -1, 1)); li.setAttribute('aria-label', errText(r.err));
    return li;
  }));
  phase = 'aim'; shot = null; show('result');
}

/* ---- 入力 ---- */
const view = $('view');
view.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); try { view.setPointerCapture(e.pointerId); } catch { /* 無くても動く */ } press(e, e.pointerId); });
view.addEventListener('pointerup', e => release(e, e.pointerId));
view.addEventListener('pointercancel', e => cancel(e.pointerId));
addEventListener('contextmenu', e => e.preventDefault());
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
$('howto').onclick = () => $('help').showModal();
$('close').onclick = () => $('help').close();
$('mute').onclick = () => { setMute(!audio.muted); store.set('muted', audio.muted ? 1 : ''); $('mute').blur(); };
function setMute(m) { audio.setMuted(m); $('mute').setAttribute('aria-pressed', !m); }
setMute(!!store.get('muted'));

let toastTimer;
function toast(s) { $('toast').textContent = s; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 1800); }
$('share').onclick = async () => {
  const text = t('shareText', resultNote), url = `${location.origin}${location.pathname}?lang=${lang}`;
  if (navigator.share) {
    try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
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
    scene.render({ mode: 'air', still: 'snap', t: s % 4.2, fuse: demo.T, round: demo, err: 0, grade: 0, color: n }, dt);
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
      if (bt > CONFIG.labelDelay && !verdict.className) {
        verdict.dataset.g = shot.grade; verdict.className = 'show';
        verdict.firstElementChild.textContent = errText(shot.err);
        verdict.lastElementChild.textContent = t('g' + shot.grade);
      }
      if (bt > CONFIG.nextDelay) { finish(); if (screen === 'result') return; }
    }
    if (phase === 'air') return scene.render({ mode: 'air', t: at, round, last, ...shot }, dt);
  }
  const fuse = phase === 'hold' ? fuseAt(performance.now()) : CONFIG.fuseMin * 0.4;
  if (phase === 'hold' && fuse >= tickAt + 0.25) { tickAt += 0.25; audio.tick(); }
  scene.render({ mode: 'aim', fuse, last }, dt);
}

if (scene) {
  requestAnimationFrame(frame);
  audio.prepare().catch(() => {}).then(() => { ready = true; $('start').disabled = false; $('start').textContent = t('start'); });
} else {
  $('start').textContent = 'WebGL2 ✕';
}

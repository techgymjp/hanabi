import { CONFIG, PUBLIC_URL, clamp, newRound, climb, judge, dailyShell, shellOf, newOrder, rankOf, pointsOf } from './config.js';
import { LANGS, lang, detect, setLang, t, errText, dateText, pointText } from './i18n.js';
import * as audio from './audio.js';
import { createScene } from './scene.js';
import * as Ads from './ads.js';
import { APP_VERSION } from './build-info.js';

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem('hanabi.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('hanabi.' + k, v); } catch { /* 保存できない環境 */ } },
};
// 前回重かった端末は軽い設定から始める。よくなっているかもしれないので、一段だけ戻して試す
const weak = navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 2 ? 2 : 0;
const scene = createScene($('view'), Math.max(weak, (parseInt(store.get('level')) || 0) - 1));
const saveLevel = () => { if (scene) store.set('level', scene.level); };
const verdict = $('verdict'), hint = $('hint'), burn = $('burn'), tag = $('tag');

let screen = 'title', phase = 'aim'; // aim → hold → air → aim …
const TRIALS = CONFIG.trial.length;
let order; // 10発ぶんの号数
const shellName = n => t('shell', String(n));
let round, results, size, shell, last, base, downAt, launchAt, shot, frozenAt = 0, paused = false, busy = false, pointer = null, tickAt = 0, resultNote, resultRank = '';
let ready = false;
let redo = null, redos = 0; // アプリ版の打ち直し：やり直す1発と、使った回数
let daily = null; // 今日の一発を遊んでいる間だけ入る

/* ---- 言語 ---- */
const select = $('lang');
for (const k in LANGS) select.add(new Option(LANGS[k][0], k));
function applyLang(l) {
  setLang(l); select.value = l;
  $('privacy').href = l === 'ja' ? 'https://techgym.jp/privacy-policy/' : 'https://techgym.jp/privacy-policy-en/';
  $('start').textContent = t(scene ? ready ? 'start' : 'loading' : 'nogl');
  dailyButton();
}
/* ---- 今日の一発 ---- */
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayBefore = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };
let dailyMemo = null; // 保存できない環境でも、開いている間は1回に限る
function dailyRecord() {
  try { return JSON.parse(store.get('daily')) || dailyMemo; } catch { return dailyMemo; }
}
function dailyButton() {
  const done = dailyRecord()?.day === dayKey();
  $('daily').textContent = t('daily') + (done ? ' ✓' : '');
  $('daily').disabled = !ready;
}
function startDaily() {
  const day = dayKey(), rec = dailyRecord();
  daily = { day, date: new Date(), ...dailyShell(day) };
  size = daily.size; shell = shellOf(size); round = daily.round; results = []; last = base = 0;
  if (rec?.day === day) return showDaily(rec);
  // まず、開かない見本を1回見せる
  const path = climb(round, shell), end = path.T + CONFIG.sampleFall;
  toAim(); phase = 'sample'; hint.textContent = t('sample');
  shot = { fuse: end, shell, round: path, color: 0, err: 0, grade: 0, sample: true, silent: true };
  launchAt = performance.now() + 1500;
  show('play');
}
// 打ち上げた時点で記録するので、読み込み直しても打ち直せない
function saveDaily() {
  const old = dailyRecord();
  dailyMemo = { day: daily.day, fuse: shot.fuse, err: shot.err, grade: shot.grade, streak: old?.day === dayBefore() ? (old.streak || 0) + 1 : 1 };
  store.set('daily', JSON.stringify(dailyMemo));
}
function showDaily(rec) {
  const s = { size, fuse: rec.fuse, err: rec.err, grade: rec.grade, shell, round: climb(round, shell), color: daily.color };
  resultNote = Math.abs(rec.err);
  $('record').classList.remove('show');
  $('head').textContent = `${t('daily')}  ${dateText(daily.date)}`;
  $('score').textContent = pointText(pointsOf(resultNote));
  $('best').textContent = `${errText(rec.err)}  ${t('g' + rec.grade)}`;
  $('streak').textContent = rec.streak > 1 ? t('streak', String(rec.streak)) : '';
  countdown();
  takePhoto(s, resultNote, dateText(daily.date));
  phase = 'aim'; shot = null; document.body.dataset.mode = 'daily'; show('result'); $('result').scrollTop = 0;
}
function countdown() {
  const n = new Date(), m = Math.max(0, Math.ceil((new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n) / 60000));
  $('next').textContent = daily.day === dayKey() ? t('next', `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`) : '';
}
setInterval(() => { if (screen === 'result' && daily) countdown(); else if (screen === 'title') dailyButton(); }, 15000);

applyLang(detect(store.get('lang')));
select.onchange = () => { store.set('lang', select.value); applyLang(select.value); };

/* ---- 進行 ---- */
function show(s) { screen = document.body.dataset.screen = s; Ads.setBanner(s === 'result'); }
function startRound() {
  daily = null; round = newRound(round); order = newOrder(); results = []; redo = null; redos = 0;
  show('play'); toAim();
}
function toAim() {
  phase = 'aim'; shot = null; pointer = null; closeOffer();
  if (frozenAt) frozenAt = performance.now(); // 止まっていた時間を、これから始める1発に足さない
  tagFuse = 0; verdict.className = ''; burn.style.display = 'none';
  if (daily) {
    $('count').textContent = `${t('daily')}  ${dateText(daily.date)}`;
    $('size').textContent = shellName(size); $('last').textContent = ''; hint.textContent = t('ruler');
    return;
  }
  const n = results.length, trial = n < TRIALS;
  size = order[n]; shell = shellOf(size);
  $('count').textContent = trial ? `${t('trial')} ${n + 1} / ${TRIALS}` : `${t('main')} ${n - TRIALS + 1} / ${order.length - TRIALS}`;
  $('size').textContent = shellName(size);
  const prev = redo || results.at(-1), miss = prev && prev.grade > 0;
  $('last').textContent = prev ? `${t('last')}: ${trial || redo ? '' : shellName(prev.size) + ' '}${errText(prev.err)}` : '';
  if (trial || redo) { // 赤い印：前回切った長さ。矢印は次に動かす向き
    last = prev?.fuse || 0; base = 0;
    hint.textContent = !prev ? t('hold') : t(!miss ? 'same' : prev.err < 0 ? 'longer' : 'shorter');
    if (prev) setTag(last, t('last'), !miss ? '' : prev.err < 0 ? '↓' : '↑');
  } else { // 白い印：5号玉の正解の長さ。大きい玉ほど、これより長くする
    last = 0; base = round.T;
    hint.textContent = (n === order.length - 1 ? t('final') + '\n' : '') + t(size > 5 ? 'bigger' : 'smaller');
    setTag(base, shellName(5), size > 5 ? '↓' : '↑', true);
  }
}
let tagFuse = 0;
function setTag(fuse, text, arrow, white) {
  tagFuse = fuse; tag.textContent = `${text} ${arrow}`.trim(); tag.classList.toggle('white', !!white);
}
function placeTag() {
  const p = tagFuse && screen === 'play' && (phase === 'aim' || phase === 'hold') ? scene.markAt(tagFuse) : null;
  tag.style.visibility = p ? 'visible' : 'hidden';
  if (p) tag.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px) translateY(-50%)`;
}
const fuseAt = now => clamp((now - downAt) / 1000 * CONFIG.fuseRate, CONFIG.fuseMin, shell.fuseMax);
// 長さは描画の速さに左右されないよう、指が触れた時刻と離れた時刻で決める
const stamp = e => { const n = performance.now(); return e.timeStamp > 0 && Math.abs(n - e.timeStamp) < 1000 ? e.timeStamp : n; };

function press(e, id) {
  if (phase === 'encore' && performance.now() - launchAt > CONFIG.encore.skip * 1000) return endEncore(); // 触れば結果へ進める
  if (screen !== 'play' || phase !== 'aim' || pointer !== null || paused || $('help').open) return;
  audio.unlock();
  pointer = id; phase = 'hold'; downAt = stamp(e); tickAt = CONFIG.fuseMin;
  if (results.length < 2 && !daily) hint.textContent = t('release');
}
function release(e, id) {
  if (phase !== 'hold' || pointer !== id) return;
  const fuse = fuseAt(stamp(e));
  const path = climb(round, shell);
  shot = { fuse, shell, round: path, color: daily ? daily.color : results.length, ...judge(fuse, path) };
  // 本番で「お見事！」が何発続いたか。演出だけに使い、記録には関わらない
  shot.streak = daily || shot.grade || results.length < TRIALS ? 0 : 1 + (results.length > TRIALS ? results.at(-1).streak : 0);
  launchAt = performance.now(); phase = 'air'; pointer = null;
  hint.textContent = $('last').textContent = $('size').textContent = '';
  burn.style.display = 'block'; burn.style.height = 44 * fuse / CONFIG.rulerMax + '%';
  redo = null;
  if (daily) saveDaily();
  placeTag();
  audio.flight(fuse, path.T, shot.grade, shell, false, shot.streak);
}
function cancel(id) { if (phase === 'hold' && (id === undefined || pointer === id)) toAim(); }

function finish() {
  if (daily) return showDaily(dailyMemo);
  results.push({ size, ...shot });
  if (results.length < order.length) return toAim();
  startEncore();
}
const average = () => { const real = results.slice(TRIALS); return Math.round(real.reduce((s, r) => s + Math.abs(r.err), 0) / real.length * 100) / 100; };
// 締め：本番7発が、それぞれの形のまま夜空に並んで咲く
function startEncore() {
  phase = 'encore'; shot = null; verdict.className = ''; launchAt = performance.now();
  $('count').textContent = t('encore');
  audio.encore(results.slice(TRIALS), rankOf(average()));
}
function endEncore() { audio.stopAll(); showResult(); }
function showResult() {
  const real = results.slice(TRIALS); // 記録は本番だけ
  const avg = average(), rank = rankOf(avg);
  const best = real.reduce((a, b) => Math.abs(b.err) <= Math.abs(a.err) ? b : a);
  const old = parseFloat(store.get('best.show'));
  const record = !Number.isNaN(old) && avg < old;
  if (Number.isNaN(old) || record) store.set('best.show', avg);
  resultNote = avg;
  $('rank').textContent = resultRank = t('r' + rank);
  $('toNext').textContent = rank < 4 ? t('toNext', Math.round((avg - CONFIG.ranks[3 - rank]) * 100) / 100) : '';
  takePhoto(best, avg, '', resultRank + (redos ? ` · ${t('redone', String(redos))}` : ''));
  $('record').classList.toggle('show', record);
  $('head').textContent = '';
  $('score').textContent = pointText(pointsOf(avg));
  $('avg').textContent = `${t('avg')} ${t('sec', avg)}` + (redos ? ` · ${t('redone', String(redos))}` : '');
  $('best').textContent = t('best');
  $('chart').replaceChildren(...results.map((r, i) => {
    const li = document.createElement('li');
    li.dataset.g = r.grade; li.style.setProperty('--s', 0.6 + r.size * 0.08); li.classList.toggle('trial', i < TRIALS); li.style.setProperty('--e', clamp(r.err, -1, 1)); li.setAttribute('aria-label', `${t(i < TRIALS ? 'trial' : 'main')} ${shellName(r.size)} ${errText(r.err)}`);
    return li;
  }));
  phase = 'aim'; shot = null; document.body.dataset.mode = 'show'; show('result'); $('result').scrollTop = 0; saveLevel();
}

/* ---- ポーズと、アプリ版の広告、打ち直し（広告と打ち直しはウェブ版では働かない） ---- */
// 全画面広告は、1回分を遊び終えて結果を見たあとだけ。広告が中身より多くならないよう、間隔を空け、打ち直しの広告を見た回は出さない
let adAt = 0;
async function withAd(next) {
  if (busy) return;
  if (!Ads.available || daily || redos || performance.now() - adAt < CONFIG.adGap * 1000) return next();
  busy = true;
  try { if (await Ads.showInterstitial()) adAt = performance.now(); } finally { busy = false; }
  next();
}
// 打ち直せるのは、本番で大きく外した1発だけ。同じ玉、同じ上がり方なので、直せば必ず当たる
const canRedo = () => Ads.canReward && !daily && results.length >= TRIALS && shot.grade >= 2 && redos < CONFIG.redoMax;
function openOffer() {
  phase = 'offer'; $('play').classList.add('offer'); $('offer').hidden = false; $('redo').disabled = $('skip').disabled = false;
  $('redo').textContent = t('redo', String(CONFIG.redoMax - redos));
}
function closeOffer() { $('offer').hidden = true; $('play').classList.remove('offer'); }
$('skip').onclick = () => { if (phase === 'offer' && !busy) { closeOffer(); finish(); } };
$('redo').onclick = async () => {
  if (phase !== 'offer' || busy) return;
  busy = $('redo').disabled = $('skip').disabled = true;
  const got = await Ads.showRewarded();
  if (got !== 'unavailable') adAt = performance.now();
  busy = false;
  if (got === 'unavailable') toast(t('noad'));
  if (phase !== 'offer') return;
  if (got !== 'rewarded') { closeOffer(); return finish(); }
  redos++; redo = { size, ...shot }; toAim();
};
// 画面が隠れている間、ポーズ中、広告の間は、時間と音を止める
function hold() {
  const stop = document.hidden || paused || Ads.showing, now = performance.now();
  if (stop) frozenAt ||= now;
  else if (frozenAt) { launchAt += now - frozenAt; frozenAt = 0; }
  audio.pause(stop);
}
Ads.onShowing(hold);
function pauseGame() {
  if (screen !== 'play' || paused || busy) return;
  cancel(); paused = true; $('paused').showModal(); hold();
}
function unpause() { paused = false; $('paused').close(); hold(); }
$('stop').onclick = () => { $('stop').blur(); pauseGame(); };
$('resume').onclick = unpause;
$('quit').onclick = () => { audio.stopAll(); phase = 'aim'; shot = null; closeOffer(); goTitle(); unpause(); };
$('paused').addEventListener('cancel', e => { e.preventDefault(); if (!Ads.native) $('resume').click(); });
if (Ads.native) {
  document.body.classList.add('app');
  $('about').hidden = false; $('version').textContent = APP_VERSION;
  $('adset').onclick = Ads.showPrivacyOptions;
  Ads.initDone.then(() => { $('adset').hidden = !Ads.privacyRequired; });
  // 戻る：説明を閉じる、ポーズ、再開。タイトルと結果では終了
  Ads.plugin('App')?.addListener('backButton', () => {
    if (busy || Ads.showing) return;
    if ($('help').open) $('close').click();
    else if (paused) $('resume').click();
    else if (screen === 'play') pauseGame();
    else Ads.plugin('App').exitApp();
  });
}

/* ---- 写真 ---- */
let photoFile = null;
function takePhoto(best, avg, date, note) {
  const { width: w, height: h } = CONFIG.photo, m = 40, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = w + m * 2; c.height = h + m + 210;
  g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, c.width, c.height);
  scene.photo(best, g, m, m);
  const rtl = document.documentElement.dir === 'rtl', a = rtl ? c.width - m - 8 : m + 8, b = c.width - a, font = getComputedStyle(document.body).fontFamily;
  const put = (text, x, y, size, weight, color, end, max) => {
    g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = end ? 'end' : 'start'; g.fillText(text, x, y, max);
  };
  const y = h + m;
  put(t('title'), a, y + 82, 54, 800, '#2a1a12', false, 600);
  put(`${shellName(best.size)}  ${errText(best.err)}`, a, y + 136, 34, 600, '#b52a16', false, 600);
  put(PUBLIC_URL.replace(/^https:\/\/|\/$/g, ''), a, y + 180, 24, 400, '#7a6656', false, 600);
  put(date ? `${t('daily')} ${date}` : `${t('avg')} ${t('sec', avg)}`, b, y + 52, 28, 600, '#7a6656', true, 340);
  put(pointText(pointsOf(avg)), b, y + 132, 78, 800, '#2a1a12', true, 340);
  if (note) put(note, b, y + 180, 28, 700, '#b52a16', true, 420);
  photoFile = null;
  const img = $('photo'); img.alt = `${t(date ? 'daily' : 'best')}: ${shellName(best.size)} ${errText(best.err)}`;
  c.toBlob(blob => {
    if (!blob) return;
    URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(blob);
    photoFile = new File([blob], 'hanabi.jpg', { type: 'image/jpeg' });
  }, 'image/jpeg', 0.9);
}
// アプリでは、共有と保存を端末の機能に渡す
const Photo = Ads.plugin('Photo');
const photoData = () => new Promise(done => {
  if (!photoFile) return done('');
  const r = new FileReader(); r.onload = () => done(r.result.split(',')[1]); r.onerror = () => done(''); r.readAsDataURL(photoFile);
});
$('save').onclick = async () => {
  if (!photoFile) return;
  if (Photo) { // 写真フォルダに直接入れられない古い端末では、保存先を選べる共有画面を出す
    try { await Photo.save({ data: await photoData() }); toast(t('saved')); } catch { shareApp(); }
    return;
  }
  const a = document.createElement('a'); a.href = $('photo').src; a.download = photoFile.name; a.click();
};

/* ---- 入力 ---- */
const view = $('view');
view.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); try { view.setPointerCapture(e.pointerId); } catch { /* 無くても動く */ } press(e, e.pointerId); });
view.addEventListener('pointerup', e => release(e, e.pointerId));
view.addEventListener('pointercancel', e => cancel(e.pointerId));
addEventListener('contextmenu', e => { if (e.target.id !== 'photo') e.preventDefault(); }); // 写真は長押しで保存できる
addEventListener('keydown', e => {
  if (screen !== 'play' || paused) return; // ポーズ中のキーは、ポーズ画面のボタンに任せる
  if (e.code === 'Escape') { e.preventDefault(); return pauseGame(); }
  if (e.code !== 'Space') return;
  e.preventDefault(); if (!e.repeat) press(e, 'key');
});
addEventListener('keyup', e => { if (e.code === 'Space' && screen === 'play' && !paused) { e.preventDefault(); release(e, 'key'); } });
addEventListener('blur', () => cancel());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { saveLevel(); cancel(); if (Ads.native && !Ads.showing) pauseGame(); }
  hold();
});

$('start').onclick = () => { audio.unlock(); $('start').blur(); startRound(); };
$('again').onclick = () => { audio.unlock(); $('again').blur(); withAd(startRound); };
$('daily').onclick = () => { audio.unlock(); $('daily').blur(); startDaily(); };
function goTitle() { titleAt = performance.now(); daily = redo = null; dailyButton(); show('title'); }
$('home').onclick = () => withAd(goTitle);
$('howto').onclick = () => { $('help').showModal(); $('help').scrollTop = 0; };
$('close').onclick = () => $('help').close();
$('mute').onclick = () => { setMute(!audio.muted); store.set('muted', audio.muted ? 1 : ''); $('mute').blur(); };
function setMute(m) { audio.setMuted(m); $('mute').setAttribute('aria-pressed', !m); }
setMute(!!store.get('muted'));

let toastTimer;
function toast(s) { $('toast').textContent = s; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 1800); }
async function shareApp(text) {
  try {
    const data = await photoData(), files = data ? [(await Photo.cache({ data })).uri] : [];
    await Ads.plugin('Share').share({ text, files, dialogTitle: t('share') });
  } catch { /* 共有せずに閉じた */ }
}
$('share').onclick = async () => {
  const text = t(daily ? 'dshare' : 'shareText', resultNote) + ` 【${pointText(pointsOf(resultNote))}${daily ? '' : ` ${resultRank}`}】` + (!daily && redos ? ` (${t('redone', String(redos))})` : '') + ' #techgym', url = `${PUBLIC_URL}?lang=${lang}`;
  if (Photo) return shareApp(`${text}\n${url}`);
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
  if (now - prev < 10) return; // 120コマの画面では半分に抑え、電池と発熱を減らす
  const dt = Math.min(0.25, (now - prev) / 1000); prev = now;
  if (screen === 'result' || $('help').open || frozenAt) return; // 見えない間は描かない
  if (screen === 'title') {
    if (scene.mobile && now - titleDrawn < 30) return;
    titleDrawn = now;
    const s = Math.max(0, now - titleAt) / 1000, n = Math.floor(s / 4.2);
    scene.render({ mode: 'air', shell: shellOf(5), still: 'snap', t: s % 4.2, fuse: demo.T, round: demo, err: 0, grade: 0, color: n }, dt);
    return;
  }
  scene.measure(dt);
  if (phase === 'sample') {
    const at = (now - launchAt) / 1000;
    if (at < 0) return scene.render({ mode: 'aim', shell, fuse: 0 }, dt);
    if (shot.silent) { shot.silent = false; $('size').textContent = ''; audio.flight(shot.fuse, shot.round.T, 0, shell, true); }
    if (at < shot.fuse + 0.2) return scene.render({ mode: 'air', t: at, ...shot }, dt);
    toAim();
  }
  if (phase === 'encore') {
    const at = (now - launchAt) / 1000;
    if (at > CONFIG.encore.time) return showResult();
    return scene.render({ mode: 'encore', still: true, t: at, encore: results.slice(TRIALS) }, dt);
  }
  if (phase === 'air' || phase === 'offer') {
    const at = Math.max(0, performance.now() - launchAt) / 1000, bt = at - shot.fuse;
    if (bt < 0) {
      const k = 1 - at / shot.fuse;
      burn.firstElementChild.style.transform = `scaleY(${k})`;
      burn.style.setProperty('--y', (1 - k) * burn.clientHeight + 'px');
    } else {
      if (burn.style.display !== 'none') burn.style.display = 'none';
      if (bt > shell.soundDelay + CONFIG.labelAfterSound && !verdict.className) {
        if (!audio.muted && size >= 5) navigator.vibrate?.(25 + CONFIG.vibrate * (size - 5));
        verdict.dataset.g = shot.grade; verdict.className = 'show';
        verdict.firstElementChild.textContent = errText(shot.err);
        verdict.lastElementChild.textContent = t('g' + shot.grade) + (shot.grade ? '\n' + t(shot.err < 0 ? 'short' : 'long') : shot.streak > 1 ? '\n' + t('combo', String(shot.streak)) : '');
      }
      if (phase === 'air' && bt > shell.next + (shot.streak > 1 ? 0.6 + 0.1 * shot.streak : 0)) {
        if (canRedo()) openOffer(); else finish();
      } else if (phase === 'offer' && !busy && bt > shell.next + CONFIG.redoWait) { closeOffer(); finish(); }
      if (screen === 'result' || phase === 'encore') return;
    }
    if (phase !== 'aim') return scene.render({ mode: 'air', t: at, last, base, ...shot }, dt);
  }
  const fuse = phase === 'hold' ? fuseAt(performance.now()) : CONFIG.fuseMin * 0.4;
  if (phase === 'hold' && fuse >= tickAt + 0.25) { tickAt += 0.25; audio.tick(); }
  scene.render({ mode: 'aim', shell, fuse, last, base }, dt);
  placeTag();
}

if (scene) {
  requestAnimationFrame(frame);
  audio.prepare().catch(() => {}).then(() => { ready = true; $('start').disabled = false; $('start').textContent = t('start'); dailyButton(); });
} else {
  $('start').textContent = t('nogl');
}

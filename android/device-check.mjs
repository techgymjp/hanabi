// 仮想端末にアプリを入れ、前半は通信なしで起動・1発・ポーズ・保存・共有・終了を、後半は通信ありで広告を確かめる（GitHub Actions用）
setTimeout(() => { console.log('NG  時間切れ'); process.exit(1); }, 11 * 60000);
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';

const P = 'jp.techgym.hanabi';
const run = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28, timeout: 40000 });
const sh = (...a) => run('shell', ...a).toString().trim();
const wait = ms => new Promise(r => setTimeout(r, ms));
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK ' : 'NG '} ${name} ${info}`); if (!ok) process.exitCode = 1; };
mkdirSync('shots', { recursive: true });
// 画面の記録は確認の合否に関わらないので、接続が切れても続ける
const shot = n => { for (let i = 0; i < 3; i++) try { return writeFileSync(`shots/${n}.png`, run('exec-out', 'screencap', '-p')); } catch { try { run('wait-for-device'); } catch { /* 次の操作で判断する */ } } };
process.on('uncaughtException', e => { console.log('--  接続が切れた', e.message.slice(0, 200)); process.exit(2); });
const until = async (f, ms, step = 400) => { for (const end = Date.now() + ms; Date.now() < end; await wait(step)) { const v = await f().catch(() => null); if (v) return v; } return null; };

const apk = readdirSync('out', { recursive: true }).find(f => f.endsWith('debug.apk'));
sh('am', 'force-stop', P);
run('install', '-r', `out/${apk}`);
// 仮想端末のほかのアプリが固まったときの窓が、操作をふさがないようにする。このアプリが固まった場合は、最後に記録を見て不合格にする
sh('settings', 'put', 'global', 'hide_error_dialogs', '1');
sh('am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS');
// 起動直後は裏の処理で重いので、落ち着くまで待つ
const load = () => +sh('cat', '/proc/loadavg').split(' ')[0];
await until(async () => load() < 3, 120000, 5000);
console.log('--  仮想端末の負荷', load());
sh('wm', 'size', '720x1600'); sh('wm', 'density', '280'); // 描画をすべてCPUで行うので、画面を小さめにして軽くする
run('logcat', '-c');
process.on('exit', () => {
  try {
    const anr = run('logcat', '-d').toString().split('\n').filter(l => /ANR in /.test(l));
    for (const l of anr) console.log('--  応答なし', l.slice(0, 200));
    if (anr.some(l => l.includes(P))) { console.log('NG  このアプリが応答しなくなった'); process.exitCode = 1; }
  } catch { /* 接続が切れているとき */ }
});
sh('settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); // 全画面の案内が操作をふさがないようにする
const net = v => sh('cmd', 'connectivity', 'airplane-mode', v); // enable で通信が切れる
net('enable'); await wait(5000);
sh('am', 'start', '-W', '-n', `${P}/.MainActivity`);

let ws, id = 0;
const waiting = new Map();
async function connect() {
  const pid = sh('pidof', P);
  run('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
  const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(p => p.type === 'page');
  const s = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, ng) => { s.onopen = ok; s.onerror = ng; });
  s.onmessage = m => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d.result); waiting.delete(d.id); };
  return s;
}
const js = expression => new Promise((ok, ng) => {
  const n = ++id; waiting.set(n, r => ok(r?.result?.value));
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  setTimeout(() => ng(Error('timeout')), 15000);
});
// カメラ穴のぶん表示が下がる端末があるので、空いている所を一度触り、画面側が受けた位置とのずれを測る
async function measure() {
  await js("window.__y=null;addEventListener('pointerdown',e=>{__y=e.clientY*devicePixelRatio},{once:true,capture:true})");
  sh('input', 'tap', '360', '500');
  const y = await until(() => js('__y'), 5000, 200);
  if (y !== null) return Math.round(500 - y);
  console.log('--  触れない。前にある画面：', sh('dumpsys', 'window').split('\n').filter(l => /mCurrentFocus|mFocusedApp/.test(l)).join(' ').trim());
  sh('uiautomator', 'dump', '/sdcard/u.xml');
  console.log('--  文字：', [...sh('cat', '/sdcard/u.xml').matchAll(/text="([^"]+)"/g)].map(m => m[1]).join(' / ').slice(0, 400));
  return null;
}
const at = async sel => (await js(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect(),d=devicePixelRatio;return [(r.left+r.width/2)*d,(r.top+r.height/2)*d].map(Math.round)})()`)).map((v, i) => String(v + (i ? offset : 0)));
let offset = 0;
const tap = async sel => sh('input', 'tap', ...await at(sel));
const screen = () => js('document.body.dataset.screen');
const front = () => sh('dumpsys', 'activity', 'activities').split('\n').filter(l => /ResumedActivity/.test(l)).join(' ');

ws = await until(connect, 60000, 1000);
check('アプリ内の表示につながる', !!ws);
const ready = await until(() => js("!document.querySelector('#start').disabled"), 60000);
check('通信が切れている', await js('navigator.onLine') === false);
check('準備が終わる', ready, await js("[document.title,innerWidth,innerHeight,devicePixelRatio,navigator.userAgent.match(/Chrome.[0-9]+/)[0]].join(' ')"));
check('アプリとして動いている', await js('document.body.classList.contains("app")'), await js("document.querySelector('#version').textContent"));
await wait(9000); shot('1-title');
for (let i = 0; i < 4 && (offset = await measure()) === null; i++) { sh('input', 'keyevent', 'BACK'); await wait(4000); }
check('画面に触れる', offset !== null, `ずれ${offset} 高さ${await js('innerHeight')}`);
const raw = run('exec-out', 'screencap'), px = (raw.readUInt32LE(0) * 20 + 200) * 4 + 16;
check('上の余白が夜空の色', raw[px] < 40 && raw[px + 1] < 40 && raw[px + 2] < 80, `${[...raw.subarray(px, px + 3)]}`);
await tap('#start');
check('ゲームが始まる', await until(async () => await screen() === 'play', 10000), await js("document.querySelector('#count').textContent"));
shot('2-aim');
const mid = await at('#view');
sh('input', 'swipe', ...mid, ...mid, '1900');
await wait(700); shot('3-rise');
const v = await until(() => js("document.querySelector('#verdict.show')?.innerText.replace(/\\n/g,' ')"), 20000, 150);
shot('4-burst');
if (await screen() !== 'play') { console.log('--  ', await js('JSON.stringify([innerHeight,document.querySelector("#start").getBoundingClientRect().top,__y])'), front()); process.exit(1); }
check('花火が開き、ずれが出る', !!v, v);
sh('input', 'keyevent', 'BACK'); await wait(1500);
check('戻るでポーズ', await js("document.querySelector('#paused').open")); shot('5-pause');
await tap('#resume');
check('再開できる', await until(async () => !await js("document.querySelector('#paused').open"), 10000));
await wait(2000);
sh('input', 'keyevent', 'HOME');
check('別のアプリに移ると画面が隠れる', await until(() => js('document.hidden'), 20000), front()); await wait(2000);
sh('am', 'start', '-n', `${P}/.MainActivity`); check('別のアプリから戻るとポーズ', await until(() => js("document.querySelector('#paused').open"), 40000, 1000), await js("[document.hidden,document.body.dataset.screen].join(' ')").catch(() => '返事なし')); await wait(1000);
await tap('#quit');
check('タイトルへ戻る', await until(async () => await screen() === 'title', 10000));

// 今日の一発の結果画面を出し、写真・保存・共有を試す
await js(`(()=>{const n=new Date(),p=x=>String(x).padStart(2,'0');localStorage['hanabi.daily']=JSON.stringify({day:n.getFullYear()+'-'+p(n.getMonth()+1)+'-'+p(n.getDate()),fuse:3,err:0.02,grade:0,streak:2})})()`);
await tap('#daily');
check('写真ができる', await until(() => js("document.querySelector('#photo').naturalWidth>0"), 20000), await screen());
await wait(1000); shot('6-photo');
await js("document.querySelector('#save').scrollIntoView()"); await wait(500);
await tap('#save');
check('写真が端末に保存される', await until(async () => /hanabi-\d+\.jpg/.test(sh('ls', '/sdcard/Pictures/Hanabi/')), 10000));
await wait(500); await tap('#share');
check('共有の画面が出る', await until(async () => /Chooser|Resolver|intentresolver/i.test(front()), 15000));
await wait(1500); shot('7-share');
sh('input', 'keyevent', 'BACK'); await wait(2000);
check('共有から戻れる', front().includes(P));
sh('input', 'keyevent', 'BACK'); await wait(2500);
check('結果画面で戻ると終わる', !front().includes(P));
ws.close();

// 通信を戻し、テスト広告が出て、閉じたらゲームに進むかを見る
const inAd = () => /AdActivity/.test(front());
net('disable'); await wait(12000);
sh('am', 'force-stop', P);
sh('am', 'start', '-W', '-n', `${P}/.MainActivity`);
ws = await until(connect, 60000, 1000);
await until(() => js("!document.querySelector('#start').disabled"), 60000);
await wait(15000);
await tap('#start'); await wait(4000);
check('はじめるでは広告が出ず、すぐ遊べる', !inAd() && await screen() === 'play', front()); shot('8-start');
// 本来は1回分を遊び終えたあとに出る。ここでは同じ広告を直接呼んで、端末で表示できるかだけを見る
await js("import('./src/ads.js').then(m=>{m.showInterstitial()}),0");
check('テスト広告が出る', await until(async () => inAd(), 10000, 300));
await wait(6000); shot('9-ad');
// 閉じるボタンの位置は広告によって違うので、名前で探し、なければ「戻る」と画面の角を試す
for (let i = 0; i < 8 && inAd(); i++) {
  let xml = '';
  try { sh('uiautomator', 'dump', '/sdcard/ad.xml'); xml = sh('cat', '/sdcard/ad.xml'); } catch { /* 動画の間は読めない */ }
  const node = xml.match(/<node[^>]*(?:text|content-desc|resource-id)="[^"]*(?:close|skip|dismiss)[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i);
  if (node) sh('input', 'tap', String((+node[1] + +node[3]) >> 1), String((+node[2] + +node[4]) >> 1));
  else { sh('input', 'keyevent', 'BACK'); await wait(800); if (inAd()) sh('input', 'tap', ...(i % 2 ? ['50', '130'] : ['670', '130'])); }
  await wait(3000);
}
check('広告を閉じるとゲームに戻る', !inAd() && await until(async () => await screen() === 'play', 10000), front());
shot('10-after-ad');
await js("document.querySelector('#paused').open||document.querySelector('#stop').click()"); await tap('#quit'); await tap('#daily');
await until(async () => await screen() === 'result', 10000); await wait(8000); shot('11-banner');

const log = run('logcat', '-d').toString().split('\n').filter(l => /chromium|AndroidRuntime|jp\.techgym/.test(l));
writeFileSync('shots/log.txt', log.join('\n'));
const bad = log.filter(l => /FATAL EXCEPTION|Uncaught|has died/.test(l));
check('異常終了なし', !bad.length, bad.slice(0, 5).join('\n'));
ws.close(); process.exit();

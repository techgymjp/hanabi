// 仮想端末にアプリを入れ、起動・1発・共有・保存・戻るを確かめる（GitHub Actions用）
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';

const P = 'jp.techgym.hanabi';
const run = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28 });
const sh = (...a) => run('shell', ...a).toString().trim();
const wait = ms => new Promise(r => setTimeout(r, ms));
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK ' : 'NG '} ${name} ${info}`); if (!ok) process.exitCode = 1; };
mkdirSync('shots', { recursive: true });
const shot = n => writeFileSync(`shots/${n}.png`, run('exec-out', 'screencap', '-p'));
const until = async (f, ms, step = 400) => { for (const end = Date.now() + ms; Date.now() < end; await wait(step)) { const v = await f().catch(() => null); if (v) return v; } return null; };

const apk = readdirSync('out', { recursive: true }).find(f => f.endsWith('debug.apk'));
run('install', '-r', `out/${apk}`);
run('logcat', '-c');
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
const at = async sel => (await js(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect(),d=devicePixelRatio;return [(r.left+r.width/2)*d,(r.top+r.height/2)*d].map(Math.round)})()`)).map(String);
const tap = async sel => sh('input', 'tap', ...await at(sel));
const screen = () => js('document.body.dataset.screen');
const front = () => sh('dumpsys', 'activity', 'activities').split('\n').filter(l => /ResumedActivity/.test(l)).join(' ');

ws = await until(connect, 60000, 1000);
check('アプリ内の表示につながる', !!ws);
const ready = await until(() => js("!document.querySelector('#start').disabled"), 60000);
check('準備が終わる', ready, await js("[document.title,innerWidth,innerHeight,devicePixelRatio,navigator.userAgent.match(/Chrome.[0-9]+/)[0]].join(' ')"));
await wait(2500); shot('1-title');
await tap('#start'); await wait(1500);
check('ゲームが始まる', await screen() === 'play', await js("document.querySelector('#count').textContent"));
shot('2-aim');
const mid = await at('#view');
sh('input', 'swipe', ...mid, ...mid, '1900');
await wait(700); shot('3-rise');
const v = await until(() => js("document.querySelector('#verdict.show')?.innerText.replace(/\\n/g,' ')"), 20000, 150);
shot('4-burst');
check('花火が開き、ずれが出る', !!v, v);
sh('input', 'keyevent', 'BACK'); await wait(1500);
check('戻るでタイトルへ', await screen() === 'title');

// 今日の一発の結果画面を出し、写真・保存・共有を試す
await js(`(()=>{const n=new Date(),p=x=>String(x).padStart(2,'0');localStorage['hanabi.daily']=JSON.stringify({day:n.getFullYear()+'-'+p(n.getMonth()+1)+'-'+p(n.getDate()),fuse:3,err:0.02,grade:0,streak:2})})()`);
await tap('#daily');
check('写真ができる', await until(() => js("document.querySelector('#photo').naturalWidth>0"), 20000), await screen());
await wait(1000); shot('5-photo');
await js("document.querySelector('#save').scrollIntoView()"); await wait(500);
await tap('#save');
check('写真が端末に保存される', await until(async () => /hanabi-\d+\.jpg/.test(sh('ls', '/sdcard/Pictures/Hanabi/')), 10000));
await wait(500); await tap('#share');
check('共有の画面が出る', await until(async () => /Chooser|Resolver|intentresolver/i.test(front()), 15000));
await wait(1500); shot('6-share');
sh('input', 'keyevent', 'BACK'); await wait(2000);
check('共有から戻れる', front().includes(P));
sh('input', 'keyevent', 'BACK'); await wait(1500);
sh('input', 'keyevent', 'BACK'); await wait(2500);
check('タイトルで戻ると終わる', !front().includes(P));

const log = run('logcat', '-d').toString().split('\n').filter(l => /chromium|AndroidRuntime|jp\.techgym/.test(l));
writeFileSync('shots/log.txt', log.join('\n'));
const bad = log.filter(l => /FATAL EXCEPTION|Uncaught|has died/.test(l));
check('異常終了なし', !bad.length, bad.slice(0, 5).join('\n'));
ws.close(); process.exit();

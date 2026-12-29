// 遊び心地に関わる数値はすべてここで調整する。時間は秒、長さは画面内の単位。
// シェアの文と写真に入れるURL。アプリ版でもこれを使う
export const PUBLIC_URL = 'https://techgymjp.github.io/hanabi/';

export const CONFIG = {
  // 1回の並び（号数）。試し打ちは記録に入らない。
  // 本番は毎回ちがう大きさにして、前回の印に合わせるだけにならないようにする。並びは回ごとに変わり、最後は大玉
  trial: [5, 5, 5],
  main: [3, 4, 6, 7, 8, 9],
  finale: 10,
  redoMax: 5,                  // アプリ版：広告を見て打ち直せる回数（1回の遊びで）
  adGap: 120,                  // アプリ版：全画面広告どうしの間を最低これだけ空ける（秒）
  redoWait: 6,                 // 打ち直しの案内を出しておく秒数。過ぎたら次へ進む

  // 5号玉の上がり方。10発ごとにこの範囲から選び、10発の途中では変えない
  apexTime: [2.6, 3.5],        // 頂点に着くまでの時間
  apexTimeMinChange: 0.25,     // 前の回とは最低これだけ変える
  apexHeight: [52, 60],
  distance: 85,                // 開く場所までの奥行き

  // 今日の一発。見本は頂点を過ぎてから、この秒数だけ落ちて消える
  sampleFall: 1.4,

  // 導火線。「長さ」は燃える時間（秒）で表す
  fuseRate: 1.5,               // 1秒押すと何秒分伸びるか
  fuseMin: 0.5,
  rulerMax: 6.5,               // 物差しの端

  // 判定の幅（頂点からのずれ）
  perfect: 0.05,
  good: 0.2,
  fair: 0.5,

  // 称号。平均のずれがこの秒数以下なら、上から順に最高位〜（どれにも届かなければ見習い）
  ranks: [0.05, 0.12, 0.25, 0.5],
  // 100点満点の点数。[ずれの秒数, 点] の間を直線でつなぐ。称号の境目がちょうど95、85、70、50点になる
  points: [[0, 100], [0.05, 95], [0.12, 85], [0.25, 70], [0.5, 50], [1.5, 0]],

  // 「お見事！」が続いたとき、大輪のまわりに開く小花の数の上限と、開き始め、間隔
  combo: { max: 6, start: 0.7, step: 0.2, radius: 8, life: 1.3 },
  // 締めの一斉打ち上げ。本番7発が、自分の開いた形のまま咲き直す
  encore: { step: 0.4, scale: 0.46, last: 0.74, time: 5.6, skip: 0.8 },

  // 横画面：場面を左へ寄せて、右に文字の列を空ける。wideはstyle.cssの6/5と、shiftは列の幅と合わせる
  wide: 6 / 5,
  shift: 0.3,

  // 花火
  desktop: { stars: 320, trail: 18, dpr: 2 },
  mobile: { stars: 200, trail: 11, dpr: 1.25 },
  reflection: 0.6,             // 川の映り込みの明るさ
  photo: { at: 0.95, width: 1000, height: 1250, halfAngle: 29 },
  minScale: 0.55,              // 重い端末で解像度を下げる下限
  flash: 0.22,                 // 開いた瞬間の明るさ（強くしすぎない）

  // 間と音
  hush: 0.4,                   // 開く直前に静かにする長さ
  labelAfterSound: 0.08,       // 音が届いてからずれの表示まで
  echo: [[0.55, 0.4], [1.15, 0.2]], // 山びこ。[ドンからの遅れ, 大きさ]
  shake: 0.006,                // 音が届いたときの揺れ（大玉で最大）
  vibrate: 9,                  // 対応する端末だけ。5号で25ミリ秒、1号大きいごとにこれだけ長く
  volume: 0.8,
};

// 号数から玉の性質を決める。5号玉を基準に、大きさの比の何乗かで変わる
export function shellOf(n) {
  const k = p => (n / 5) ** p;
  return {
    n, time: k(0.5), height: k(0.24), radius: 24 * k(0.55), life: 2.2 * k(0.3), tube: k(0.38), pitch: k(-0.5),
    soundDelay: 0.55 * k(0.75), next: 2.3 * k(0.35), fuseMax: Math.min(CONFIG.rulerMax, CONFIG.apexTime[1] * k(0.5) + 1.6),
  };
}
export function newOrder() {
  const m = [...CONFIG.main];
  for (let i = m.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [m[i], m[j]] = [m[j], m[i]]; }
  return [...CONFIG.trial, ...m, CONFIG.finale];
}

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// 打ち上げからt秒後の高さ。運は入らない
export function heightAt(t, round) {
  const s = t / round.T - 1;
  // 落ちるときは空気に押されて遅くなり、川までは落ちない
  return round.H * (1 - (s > 0 ? 0.75 * (1 - Math.exp(-s * s / 0.75)) : s * s)) + 1.2;
}
export function depthAt(t) {
  return -2.4 - (CONFIG.distance - 2.4) * (1 - Math.exp(-5 * t));
}
export function newRound(prev) {
  const pick = ([a, b]) => a + Math.random() * (b - a);
  let T;
  do T = pick(CONFIG.apexTime); while (prev && Math.abs(T - prev.T) < CONFIG.apexTimeMinChange);
  return { T, H: pick(CONFIG.apexHeight) };
}
// その回の上がり方を、玉の大きさに当てはめる
export function climb(round, shell) {
  return { T: round.T * shell.time, H: round.H * shell.height };
}
// 今日の一発：日付だけで決まるので、全員が同じ玉になる
export function dailyShell(key) {
  let h = 2166136261;
  for (const c of 'hanabi' + key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); h ^= h >>> 16; return (h >>> 0) / 2 ** 32; };
  const pick = ([a, b]) => a + rnd() * (b - a), sizes = [...CONFIG.main, 5, CONFIG.finale];
  return { size: sizes[Math.floor(rnd() * sizes.length)], round: { T: pick(CONFIG.apexTime), H: pick(CONFIG.apexHeight) }, color: Math.floor(rnd() * 5) };
}
// 表示と判定が食い違わないよう、0.01秒に丸めてから判定する
export function pointsOf(off) {
  const p = CONFIG.points, i = p.findIndex(([x]) => off <= x);
  if (i < 1) return i ? 0 : p[0][1];
  const [[a, m], [b, n]] = [p[i - 1], p[i]];
  return Math.floor(m + (n - m) * (off - a) / (b - a) + 1e-6); // 切り捨て。境目に届かない回が、上の称号の点にならないように
}
export const rankOf = avg => { const i = CONFIG.ranks.findIndex(r => avg <= r); return i < 0 ? 0 : CONFIG.ranks.length - i; };
export function judge(fuse, round) {
  const err = Math.round((fuse - round.T) * 100) / 100 || 0;
  const a = Math.abs(err);
  const grade = a <= CONFIG.perfect ? 0 : a <= CONFIG.good ? 1 : a <= CONFIG.fair ? 2 : err < 0 ? 3 : 4;
  return { err, grade };
}

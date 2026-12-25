// 遊び心地に関わる数値はすべてここで調整する。時間は秒、長さは画面内の単位。
// シェアの文と写真に入れるURL。アプリ版でもこれを使う
export const PUBLIC_URL = 'https://techgymjp.github.io/hanabi/';

export const CONFIG = {
  // 玉の種類。time と height は、その回の5号玉を1としたときの倍率
  shells: {
    s3: { time: 0.75, height: 0.74, radius: 16, life: 1.9, tube: 0.74, pitch: 1.35, soundDelay: 0.4, next: 2.1, fuseMax: 4.5 },
    s5: { time: 1, height: 1, radius: 24, life: 2.2, tube: 1, pitch: 1, soundDelay: 0.55, next: 2.3, fuseMax: 5.5 },
    s10: { time: 1.35, height: 1.17, radius: 35, life: 2.7, tube: 1.28, pitch: 0.72, soundDelay: 0.95, next: 3, fuseMax: 6.5 },
  },
  // 1回の並び。試し打ちは記録に入らない。最後の1発は大玉
  trial: ['s5', 's5', 's5'],
  main: ['s3', 's5', 's10', 's3', 's10', 's5', 's10'],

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

  // 花火
  desktop: { stars: 320, trail: 18, dpr: 2 },
  mobile: { stars: 200, trail: 11, dpr: 1.25 },
  reflection: 0.6,             // 川の映り込みの明るさ
  photo: { at: 0.95, width: 1000, height: 1250, halfAngle: { s3: 24, s5: 29, s10: 33 } },
  minScale: 0.55,              // 重い端末で解像度を下げる下限
  flash: 0.22,                 // 開いた瞬間の明るさ（強くしすぎない）

  // 間と音
  hush: 0.4,                   // 開く直前に静かにする長さ
  labelAfterSound: 0.08,       // 音が届いてからずれの表示まで
  echo: [[0.55, 0.4], [1.15, 0.2]], // 山びこ。[ドンからの遅れ, 大きさ]
  shake: 0.006,                // 音が届いたときの揺れ（大玉で最大）
  vibrate: { s3: 0, s5: 25, s10: 70 }, // 対応する端末だけ。ミリ秒
  volume: 0.8,
};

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
  const s = CONFIG.shells[shell];
  return { T: round.T * s.time, H: round.H * s.height };
}
// 今日の一発：日付だけで決まるので、全員が同じ玉になる
export function dailyShell(key) {
  let h = 2166136261;
  for (const c of 'hanabi' + key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); h ^= h >>> 16; return (h >>> 0) / 2 ** 32; };
  const pick = ([a, b]) => a + rnd() * (b - a), sizes = Object.keys(CONFIG.shells);
  return { size: sizes[Math.floor(rnd() * sizes.length)], round: { T: pick(CONFIG.apexTime), H: pick(CONFIG.apexHeight) }, color: Math.floor(rnd() * 5) };
}
// 表示と判定が食い違わないよう、0.01秒に丸めてから判定する
export function judge(fuse, round) {
  const err = Math.round((fuse - round.T) * 100) / 100 || 0;
  const a = Math.abs(err);
  const grade = a <= CONFIG.perfect ? 0 : a <= CONFIG.good ? 1 : a <= CONFIG.fair ? 2 : err < 0 ? 3 : 4;
  return { err, grade };
}

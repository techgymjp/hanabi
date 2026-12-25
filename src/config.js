// 遊び心地に関わる数値はすべてここで調整する。時間は秒、長さは画面内の単位。
export const CONFIG = {
  shots: 10,

  // 玉の上がり方。10発ごとにこの範囲から選び、10発の途中では変えない
  apexTime: [2.6, 3.5],        // 頂点に着くまでの時間
  apexTimeMinChange: 0.25,     // 前の回とは最低これだけ変える
  apexHeight: [52, 60],
  distance: 85,                // 開く場所までの奥行き

  // 導火線。「長さ」は燃える時間（秒）で表す
  fuseRate: 1.5,               // 1秒押すと何秒分伸びるか
  fuseMin: 0.5,
  fuseMax: 5.0,

  // 判定の幅（頂点からのずれ）
  perfect: 0.05,
  good: 0.2,
  fair: 0.5,

  // 花火
  burstRadius: 27,
  burstLife: 2.2,
  desktop: { stars: 260, trail: 20, dpr: 2 },
  mobile: { stars: 150, trail: 12, dpr: 1.25 },
  minScale: 0.55,              // 重い端末で解像度を下げる下限
  flash: 0.22,                 // 開いた瞬間の明るさ（強くしすぎない）

  // 間と音
  hush: 0.4,                   // 開く直前に静かにする長さ
  soundDelay: 0.55,            // 光から音までの遅れ
  labelDelay: 0.45,            // 光からずれの表示まで
  nextDelay: 2.3,              // 光から次の1発を打てるまで
  volume: 0.8,
};

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// 打ち上げからt秒後の高さ。運は入らない
export function heightAt(t, round) {
  const s = t / round.T - 1;
  return round.H * (1 - s * s / (s > 0 ? 1 + 0.35 * s : 1)) + 1.2;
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
// 表示と判定が食い違わないよう、0.01秒に丸めてから判定する
export function judge(fuse, round) {
  const err = Math.round((fuse - round.T) * 100) / 100 || 0;
  const a = Math.abs(err);
  const grade = a <= CONFIG.perfect ? 0 : a <= CONFIG.good ? 1 : a <= CONFIG.fair ? 2 : err < 0 ? 3 : 4;
  return { err, grade };
}

// Google AdMob の広告（アプリのときだけ動く。ウェブ版では何もしない）
// 作りは techgymjp/jet-fighter の docs/ANDROID_PORTING.md に合わせ、出す場面は AdMob の方針に合わせて減らしている（README）
import { AD_MODE } from './ads-config.js';

const UNITS = {
  // Google 公式のテスト用広告ユニット
  test: {
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
    banner: 'ca-app-pub-3940256099942544/6300978111',
  },
  // 本番の広告ユニット（AdMob の「花火師」Android）。空の種類は本番ビルドでは出さない
  production: {
    interstitial: 'ca-app-pub-6411535997477460/3078222228',
    rewarded: 'ca-app-pub-6411535997477460/6825895549',
    banner: 'ca-app-pub-6411535997477460/5221169834',
  },
};
const RETRY_MS = 20000; // 読み込みに失敗したら少し待って再挑戦する
const cap = window.Capacitor;
export const native = !!cap?.isNativePlatform?.();
export const plugin = name => (native ? cap.Plugins?.[name] : null);
const testing = AD_MODE !== 'production';
const ids = UNITS[testing ? 'test' : 'production'];
const AdMob = Object.values(ids).some(Boolean) ? plugin('AdMob') : null;

export const available = !!AdMob;
export const canReward = available && !!ids.rewarded;
export let showing = false;         // 全画面の広告を出している間
export let privacyRequired = false; // 「広告の設定」を開けるようにする必要があるか（EU など）
let ready = false, onToggle = () => {};
export const onShowing = f => { onToggle = f; };

const slots = {
  inter: { id: ids.interstitial, load: o => AdMob.prepareInterstitial(o), open: () => AdMob.showInterstitial() },
  reward: { id: ids.rewarded, load: o => AdMob.prepareRewardVideoAd(o), open: () => AdMob.showRewardVideoAd() },
};
function prepare(kind) {
  const s = slots[kind];
  if (!ready || !s.id) return Promise.resolve(false);
  if (s.loaded) return Promise.resolve(true);
  s.pending ||= s.load({ adId: s.id, isTesting: testing })
    .then(() => s.loaded = true)
    .catch(() => { clearTimeout(s.timer); s.timer = setTimeout(prepare, RETRY_MS, kind); return false; })
    .finally(() => { s.pending = null; });
  return s.pending;
}
function toggle(v) { showing = v; onToggle(); setTimeout(syncBanner, v ? 0 : 60); } // 閉じた後は、次の画面に移ってからバナーを決める
function finish(kind, result) {
  const done = slots[kind].done;
  if (!done) return;
  slots[kind].done = null; toggle(false); prepare(kind); done(result);
}
// 読み込めていなければ wait ミリ秒まで待つ。出せなければ null、閉じたら結果を返す
async function open(kind, wait) {
  if (!AdMob || showing || !slots[kind].id) return null;
  const s = slots[kind], loaded = initDone.then(() => prepare(kind));
  if (!await Promise.race([loaded, new Promise(r => setTimeout(r, wait, false))]) || showing) return null;
  s.loaded = false; toggle(true);
  return new Promise(done => { s.done = done; s.open().catch(() => finish(kind, null)); });
}
export const showInterstitial = () => open('inter', 3000);
// 'rewarded'（最後まで見た）/ 'skipped'（途中で閉じた）/ 'unavailable'（出せなかった）
export const showRewarded = async () => await open('reward', 8000) ?? 'unavailable';

/* ---- バナー：プレイ中は出さない ---- */
let want = false, state = 'none', busy = false; // state: none / shown / hidden
export function setBanner(v) { want = v; syncBanner(); }
async function syncBanner() {
  if (!ready || busy || !ids.banner) return;
  const target = want && !showing ? 'shown' : 'hidden';
  if (target === state || (target === 'hidden' && state === 'none')) return;
  busy = true;
  let ok = true;
  try {
    if (target === 'hidden') await AdMob.hideBanner();
    else if (state === 'hidden') await AdMob.resumeBanner();
    else await AdMob.showBanner({ adId: ids.banner, adSize: 'BANNER', position: 'BOTTOM_CENTER', margin: 0, isTesting: testing });
    state = target;
  } catch { ok = false; if (target === 'shown') state = 'none'; }
  busy = false;
  if (ok) syncBanner(); // 待っている間に画面が変わっていたら追いかける
}

export const showPrivacyOptions = () => AdMob?.showPrivacyOptionsForm().catch(() => {});

async function init() {
  try { await AdMob.initialize({ initializeForTesting: testing }); } catch { return; }
  // EU などで必要な同意確認。確認自体に失敗したら、同意が要らない地域とみなして続ける
  try {
    let c = await AdMob.requestConsentInfo();
    if (c.status === 'REQUIRED' && c.isConsentFormAvailable) c = await AdMob.showConsentForm();
    ready = c.canRequestAds !== false;
    privacyRequired = c.privacyOptionsRequirementStatus === 'REQUIRED';
  } catch { ready = true; }
  let rewarded = false;
  const on = (name, f) => AdMob.addListener(name, f);
  on('interstitialAdDismissed', () => finish('inter', 'closed'));
  on('interstitialAdFailedToShow', () => finish('inter', null));
  on('onRewardedVideoAdShowed', () => { rewarded = false; });
  on('onRewardedVideoAdReward', () => { rewarded = true; });
  on('onRewardedVideoAdDismissed', () => finish('reward', rewarded ? 'rewarded' : 'skipped'));
  on('onRewardedVideoAdFailedToShow', () => finish('reward', null));
  prepare('inter'); prepare('reward'); syncBanner();
}
export const initDone = AdMob ? init() : Promise.resolve();

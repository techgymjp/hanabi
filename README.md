# 花火師（仮） / Fireworks Master

導火線の長さを決めて花火を打ち上げるゲーム。段階5（今日の一発、弱い端末への自動対応、玉3種類、試し打ち3発と本番7発、遅れて届く音、川の映り込み、花火の写真）の試作。

公開先：https://techgymjp.github.io/hanabi/

- 「お見事！」が続くと歓声と小花が増え、10発の最後に本番7発が咲き直す締めがあり、平均のずれで100点満点の点数（`points`）と称号が決まる（どれも `src/config.js` の `combo`、`encore`、`ranks`）
- ウェブ版はビルド不要。`main` に置いたファイルがそのまま GitHub Pages で動く
- 手元で動かす：`python3 -m http.server` のあと http://localhost:8000/
- 調整する数値：`src/config.js` に集約（玉の種類と並び、昇る速さ、導火線の伸び、判定の幅、光の粒の数、音の遅れ）
- 文言（20言語）：`src/i18n.js`
- 描画：`src/scene.js`、音：`src/audio.js`、進行：`src/main.js`

## Android アプリ

[Capacitor](https://capacitorjs.com/) でゲームのファイルを同梱した Android アプリです（オフラインで遊べます）。構成は techgymjp/jet-fighter の `docs/ANDROID_PORTING.md` と同じです。

- パッケージ名：`jp.techgym.hanabi`。縦画面固定、全画面、プレイ中は画面を消さない
- リリース画面（動作確認用 APK、テスト広告）：https://github.com/techgymjp/hanabi/releases/tag/android-latest
- APK 直接：https://github.com/techgymjp/hanabi/releases/latest/download/hanabi.apk

![リリース画面の QR コード](docs/apk-qr.png)

- 戻るボタン：プレイ中はポーズ（ポーズ中なら再開）、遊び方では閉じる、タイトルと結果では終了
- 別のアプリに切り替えると、自動でポーズして音を止める
- シェアは Android の共有メニュー、写真は「写真 > Hanabi」に保存（`PhotoPlugin.java`）
- 広告（AdMob、`src/ads.js`）
  - バナー：結果画面の下中央だけ。中身の少ないタイトル、遊び方、ポーズと、プレイ中は出さない
  - 全画面：1回分（10発）を遊び終え、結果画面から「もう一度」「タイトルへ」を押したときだけ。前の広告から2分以上空け、打ち直しの広告を見た回と今日の一発では出さない
  - 増やさないこと。2026年12月に AdMob から「コンテンツより広告が多い」と警告を受けて減らした
  - リワード：本番で大きく外した1発を打ち直せる（1回の遊びで5回まで。6秒で自動的に次へ）。使った回数は結果、写真、シェア文に出る。今日の一発と試し打ちでは出さない
- ウェブ版だけの部分は `index.html` の `web-only` の目印で囲み、`npm run build:app` で取り除く

ビルドは GitHub Actions（`.github/workflows/android.yml`）で行います。

1. `npm ci` → `npm run build:app` → `npx cap sync android` → `./gradlew assembleDebug`
2. `main` なら Release `android-latest` の `hanabi.apk` を差し替え
3. Secrets に `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD` があれば、本番広告で署名付き AAB を作り Artifact に上げる
4. 仮想端末に APK を入れ、起動、広告、ポーズ、写真、共有、終了を確かめる（`android/device-check.mjs`）

AdMob のアプリ ID は `android/app/src/main/res/values/ids.xml` の `admob_app_id`、本番の広告ユニット ID は `src/ads.js` の `UNITS.production`。空の種類は本番ビルドで出しません。
`android/app/debug.keystore` は動作確認用 APK だけの鍵です。**Google Play 用の鍵とパスワードはリポジトリに入れない**でください。
ストアの掲載文と画像（20言語）は `docs/store/`（置き場所は `docs/store/listing.md`）。アイコンと起動画面の元画像は `assets/`。

## ライセンス

著作権はテックジム株式会社に帰属します（All rights reserved）。許可なく複製・改変・再配布すること、Web サイトやアプリとして公開・販売すること、名前・ロゴ・アイコン・画像を使うことを禁止します。
テックジムの受講生が学習目的で複製・改変することは許可しますが、アプリストアでの公開・広告の掲載・販売などの商用利用は禁止し、著作権表示を残してください。詳しくは [LICENSE](LICENSE) を見てください。

# 花火師（仮） / Fireworks Master

導火線の長さを決めて花火を打ち上げるゲーム。段階5（今日の一発、弱い端末への自動対応、玉3種類、試し打ち3発と本番7発、遅れて届く音、川の映り込み、花火の写真）の試作。

公開先：https://techgymjp.github.io/hanabi/

- ビルド不要。`main` に置いたファイルがそのまま GitHub Pages で動く
- 手元で動かす：`python3 -m http.server` のあと http://localhost:8000/
- 調整する数値：`src/config.js` に集約（玉の種類と並び、昇る速さ、導火線の伸び、判定の幅、光の粒の数、音の遅れ）
- 文言（20言語）：`src/i18n.js`
- 描画：`src/scene.js`、音：`src/audio.js`、進行：`src/main.js`

## Androidアプリ

- `android/`：ウェブ版と同じファイルを取り込んで全画面で表示するアプリ（`jp.techgym.hanabi`）。通信の権限は持たない
- `main` に変更が入ると GitHub Actions（`.github/workflows/android.yml`）が組み立て、仮想端末で起動を確かめる。できたファイルは実行結果の Artifacts に入る
- ストアの文言と画像：`store/`（文言は20言語）。プライバシーポリシー：`privacy.html`
- 署名：GitHub の Secrets に `KEYSTORE_BASE64`、`KEYSTORE_PASSWORD`、`KEY_ALIAS`、`KEY_PASSWORD` を入れると、署名済みの AAB ができる。**鍵のファイルはリポジトリに入れない**

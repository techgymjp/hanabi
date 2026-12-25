# 花火師（仮） / Fireworks Master

導火線の長さを決めて花火を打ち上げるゲーム。段階1（玉1種類・10発）の試作。

公開先：https://techgymjp.github.io/hanabi/

- ビルド不要。`main` に置いたファイルがそのまま GitHub Pages で動く
- 手元で動かす：`python3 -m http.server` のあと http://localhost:8000/
- 調整する数値：`src/config.js` に集約（昇る速さ、導火線の伸び、判定の幅、光の粒の数、音の遅れ）
- 文言（20言語）：`src/i18n.js`
- 描画：`src/scene.js`、音：`src/audio.js`、進行：`src/main.js`

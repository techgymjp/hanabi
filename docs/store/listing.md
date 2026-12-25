# Google Play ストア掲載情報

`techgymjp/play-publisher` の「Upload store listing」で20言語をまとめて登録します。既定の言語は英語（en-US）です。

- パッケージ名：`jp.techgym.hanabi`
- カテゴリ：ゲーム ＞ カジュアル
- プライバシーポリシー：日本語 https://techgym.jp/privacy-policy/ ・英語 https://techgym.jp/privacy-policy-en/
- 広告：含む。広告 ID：使用する（広告またはマーケティング、アナリティクス）。ターゲットユーザー：13歳以上

## 素材の置き場所

| 用途 | ファイル |
| --- | --- |
| 掲載文（アプリ名30字、簡単な説明80字、詳しい説明3000〜4000字） | `docs/store/listings/listings.json` |
| スクリーンショット（1080×1920、言語ごとに6枚） | `docs/store/play/<言語>/screenshots/` |
| フィーチャーグラフィック（1024×500） | `docs/store/play/<言語>/feature-graphic.png` |
| アイコン（512×512） | `docs/store/play/icon-512.png` |
| リリースノート | `docs/store/release-notes.json` |

掲載文の遊び方、称号、画面に出る言葉は、ゲーム内の文（`src/i18n.js`）と同じものを使っています。ゲーム内の文を変えたら、掲載文も直してください。

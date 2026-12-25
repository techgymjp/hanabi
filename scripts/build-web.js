// ゲームのファイルを www/ にまとめる。アプリ用は --app を付ける（ウェブ版だけの部分を取り除く）
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'www');
const app = process.argv.includes('--app');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
const items = ['index.html', 'style.css', 'icon.svg', 'src'];
if (!app) items.push('manifest.webmanifest', 'ogp.jpg', 'privacy.html', 'store/icon-512.png');
for (const item of items) fs.cpSync(path.join(root, item), path.join(out, item), { recursive: true });

if (app) {
  const file = path.join(out, 'index.html');
  const before = fs.readFileSync(file, 'utf8');
  const after = before.replace(/[ \t]*<!-- web-only -->[\s\S]*?<!-- \/web-only -->\n?/g, '');
  if (after === before || after.includes('web-only')) throw new Error('index.html の web-only の目印を確かめてください');
  fs.writeFileSync(file, after);
}
// Google Play 用のビルドでだけ本番の広告を使う
const mode = process.env.ADMOB_MODE === 'production' ? 'production' : 'test';
fs.writeFileSync(path.join(out, 'src/ads-config.js'), `// ビルド時に生成\nexport const AD_MODE = '${mode}';\n`);
const version = process.env.VERSION_CODE
  ? `v${process.env.VERSION_NAME || require('../package.json').version} (build ${process.env.VERSION_CODE})`
  : 'dev';
fs.writeFileSync(path.join(out, 'src/build-info.js'), `// ビルド時に生成\nexport const APP_VERSION = '${version}';\n`);
console.log(`www/ を作成（${app ? 'アプリ' : 'ウェブ'}、広告: ${mode}、${version}）`);

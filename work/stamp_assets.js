// index.html が読み込む js / data に、中身から作った版番号（?v=…）を付け直す。
// 使い方: node work/stamp_assets.js（js/ か data/ を直したら実行する。付け忘れは test_engine.js が知らせる）
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.join(__dirname, '..');

// 改行の違い（CRLF / LF）で番号が変わらないようにそろえてから計算する
function ver(rel) {
  const text = fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 8);
}
function stamp(html) {
  return html.replace(/<script src="((?:js|data)\/[\w.-]+\.js)(?:\?v=\w+)?">/g, (m, rel) => `<script src="${rel}?v=${ver(rel)}">`);
}
module.exports = { stamp };

if (require.main === module) {
  const f = path.join(root, 'index.html');
  const before = fs.readFileSync(f, 'utf8');
  const after = stamp(before);
  if (after !== before) fs.writeFileSync(f, after);
  console.log(after === before ? '変更なし' : '版番号を付け直しました');
}

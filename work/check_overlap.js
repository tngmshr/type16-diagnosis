// 16タイプの文章の重複・決まり文句の点検
// 使い方: node work/check_overlap.js [文字数=10]
// 3タイプ以上で同じ N 文字の並びが出る箇所と、よく出る言い回しを数える。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'data/types.js'), 'utf8'), ctx);
const T = ctx.window.T16_TYPES;
const L = Number(process.argv[2]) || 10;

function flat(o, out, key) {
  if (typeof o === 'string') out.push([key, o]);
  else if (Array.isArray(o)) o.forEach((v, i) => flat(v, out, key));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) flat(o[k], out, key ? key + '.' + k : k);
  return out;
}

const gram = new Map(); // 文字列 → Set(タイプ)
const where = new Map();
for (const [code, t] of Object.entries(T)) {
  for (const [key, s] of flat(t, [], '')) {
    if (key === 'name' || key.startsWith('funcs.order') || key === 'keys') continue;
    const clean = s.replace(/[\s「」『』（）()、。・！？]/g, '');
    for (let i = 0; i + L <= clean.length; i++) {
      const g = clean.slice(i, i + L);
      if (!gram.has(g)) { gram.set(g, new Set()); where.set(g, new Set()); }
      gram.get(g).add(code);
      where.get(g).add(key);
    }
  }
}
const hits = [...gram.entries()].filter(([, s]) => s.size >= 3).sort((a, b) => b[1].size - a[1].size);
// 重なった並びを1つにまとめる（先頭が前の語に含まれるものは飛ばす）
const shown = [];
for (const [g, s] of hits) {
  if (shown.some(([h]) => h.includes(g.slice(0, L - 2)) || h.includes(g.slice(2)))) continue;
  shown.push([g, s]);
  if (shown.length >= 40) break;
}
console.log(`${L}文字の並びで3タイプ以上に出るもの（上位）:`);
for (const [g, s] of shown) console.log(`  ${s.size}タイプ ${g}  [${[...where.get(g)].slice(0, 3).join(',')}]`);
console.log(`件数: ${hits.length}`);

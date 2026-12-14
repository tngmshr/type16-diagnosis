// 16タイプ性格診断 第2版 模擬回答シミュレーション
// 使い方: node work/sim.js [人数=600] [打ち切り=3.5]
// 各人に指標ごとの「本当の傾き θ（標準正規）」を与え、
// 回答 z = θ + 揺らぎ（標準偏差 SIGMA）で選ぶ。|z|<NEU は「どちらとも」、|z|>STRONG は「とても」。
// 測るもの: 問題数の分布、指標ごとの誤判定率（θ の大きさ別）、見極め画面に回る割合。
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'data/questions.js'), 'utf8'), ctx);
const Q = ctx.window.T16_Q.main;
const E = require('../js/engine.js');

const N = Number(process.argv[2]) || 600;
const STOP = Number(process.argv[3]) || 3.5;
const SIGMA = 1.0, NEU = 0.25, STRONG = 1.2;
const NAMES = ['E/I', 'S/N', 'T/F', 'J/P', 'A/T'];

let seed = 12345;
function rand() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
function gauss() { let u = 0, v = 0; while (!u) u = rand(); v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

function answer(q, theta) {
  // θ>0 は第1極（E・S・T・J・A）寄り
  const z = theta + gauss() * SIGMA;
  if (Math.abs(z) < NEU) return 0;
  const pole1 = z > 0;
  const choice = (pole1 === (q.ap === 1)) ? 'a' : 'b';
  return E.answerValue(q, choice, Math.abs(z) > STRONG);
}

const counts = [];
const err = NAMES.map(() => ({ small: [0, 0], mid: [0, 0], big: [0, 0] }));
let borderPeople = 0, borderDims = 0;
const used = {};

for (let i = 0; i < N; i++) {
  const theta = NAMES.map(() => gauss());
  const hist = [];
  const s = 1000 + i * 7919;
  for (let k = 0; k < 80; k++) {
    const q = E.nextQ(hist, Q, s, { stopScore: STOP });
    if (!q) break;
    used[q.id] = (used[q.id] || 0) + 1;
    hist.push({ id: q.id, v: answer(q, theta[q.d]) });
  }
  counts.push(hist.length);
  const p = E.pcts(hist, Q);
  const bd = E.borderlineDims(p);
  if (bd.length) borderPeople++;
  borderDims += bd.length;
  for (let d = 0; d < 5; d++) {
    const a = Math.abs(theta[d]);
    const bin = a < 0.5 ? 'small' : a < 1.0 ? 'mid' : 'big';
    const wrong = (p[d] >= 50) !== (theta[d] > 0);
    // 見極めに回る指標（4指標で半々）は、そこで本人が選び直せるので別に数える
    err[d][bin][0] += wrong ? 1 : 0;
    err[d][bin][1] += 1;
  }
}

counts.sort((a, b) => a - b);
const avg = counts.reduce((a, b) => a + b, 0) / N;
const pctl = q => counts[Math.floor((N - 1) * q)];
console.log(`人数 ${N}、打ち切り |s|≥${STOP}`);
console.log(`問題数: 最小${counts[0]} 25%=${pctl(.25)} 中央${pctl(.5)} 75%=${pctl(.75)} 最大${counts[N - 1]} 平均${avg.toFixed(1)}`);
console.log(`見極めに回る人 ${(100 * borderPeople / N).toFixed(1)}%（1人あたり ${(borderDims / N).toFixed(2)} 指標）`);
console.log('誤判定率（本当の傾きの大きさ別: |θ|<0.5 / 0.5〜1 / 1以上）');
for (let d = 0; d < 5; d++) {
  const f = b => `${(100 * err[d][b][0] / Math.max(1, err[d][b][1])).toFixed(1)}%`;
  console.log(`  ${NAMES[d]}: ${f('small')} / ${f('mid')} / ${f('big')}`);
}
const unused = Q.filter(q => !used[q.id]).map(q => q.id);
const top = Object.entries(used).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}:${(100 * v / N).toFixed(0)}%`);
console.log(`よく出る問題: ${top.join(' ')}`);
console.log(`一度も出ない問題: ${unused.length ? unused.join(' ') : 'なし'}`);

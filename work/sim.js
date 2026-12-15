// 16タイプ性格診断 第2版 模擬回答シミュレーション
// 使い方: node work/sim.js [人数=600] [打ち切り=3.5] [乱数の種=12345]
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

// 乱数は本体と同じ E.rng を使う（前の式は約1万回で一巡し、同じ人を何度も数えていた）
const SEED = Number(process.argv[4]) || 12345;
const rand = E.rng(SEED);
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
let match4 = 0, missNear = 0, missAll = 0; // 4文字とも一致した人／外れた指標のうち半々だったもの
let borderPeople = 0, borderDims = 0, halfPeople = 0, halfDims = 0;
// 見極めで選び直した後の4文字一致。本人の選び方の正確さは分からないので、揺らぎを3通り仮定して比べる
const PICK_SIGMA = [0.577, 1, 2];
const after = { now: [0, 0, 0], half: [0, 0, 0] };
const rand2 = E.rng(SEED + 777); // 回答の乱数の並びを変えないよう、別の列を使う
function gauss2() { let u = 0; while (!u) u = rand2(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand2()); }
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
  const bd = E.confirmDims(p);
  if (bd.length) borderPeople++;
  borderDims += bd.length;
  const hd = E.borderlineDims(p); // 半々（±10）を全部回していた前の条件
  if (hd.length) halfPeople++;
  halfDims += hd.length;
  const pickNoise = [0, 1, 2, 3].map(gauss2);
  for (const [key, dims] of [['now', bd], ['half', hd]]) {
    PICK_SIGMA.forEach((sg, i) => {
      if ([0, 1, 2, 3].every(d => (dims.includes(d) ? theta[d] + pickNoise[d] * sg > 0 : p[d] >= 50) === (theta[d] > 0))) after[key][i]++;
    });
  }
  const miss = [0, 1, 2, 3].filter(d => (p[d] >= 50) !== (theta[d] > 0));
  if (!miss.length) match4++;
  missAll += miss.length;
  missNear += miss.filter(d => Math.abs(p[d] - 50) <= 10).length;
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
console.log(`見極めに回る人 ${(100 * borderPeople / N).toFixed(1)}%（1人あたり ${(borderDims / N).toFixed(2)} 指標）。前の条件（半々±10を全部）なら ${(100 * halfPeople / N).toFixed(1)}%（${(halfDims / N).toFixed(2)} 指標）`);
for (const [key, name] of [['now', '今の条件'], ['half', '前の条件']]) {
  console.log(`選び直した後の4文字一致・${name}: ` + PICK_SIGMA.map((sg, i) => `揺らぎ${sg}なら ${(100 * after[key][i] / N).toFixed(1)}%`).join(' / '));
}
console.log(`4文字とも一致（見極めで選び直す前） ${(100 * match4 / N).toFixed(1)}%、外れた指標のうち半々（±10）だったもの ${(100 * missNear / Math.max(1, missAll)).toFixed(1)}%`);
console.log('誤判定率（本当の傾きの大きさ別: |θ|<0.5 / 0.5〜1 / 1以上）');
for (let d = 0; d < 5; d++) {
  const f = b => `${(100 * err[d][b][0] / Math.max(1, err[d][b][1])).toFixed(1)}%`;
  console.log(`  ${NAMES[d]}: ${f('small')} / ${f('mid')} / ${f('big')}`);
}
const unused = Q.filter(q => !used[q.id]).map(q => q.id);
const top = Object.entries(used).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}:${(100 * v / N).toFixed(0)}%`);
console.log(`よく出る問題: ${top.join(' ')}`);
console.log(`一度も出ない問題: ${unused.length ? unused.join(' ') : 'なし'}`);

// 第2版の文章データ（data/types.js・data/facets.js）の形と分量を確かめる。
// 使い方: node work/check_texts.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ['data/questions.js', 'data/types.js', 'data/facets.js']) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) { console.log('NG ファイルが無い: ' + f); process.exitCode = 1; continue; }
  vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: f });
}
const W = ctx.window;
const errs = [];
const warns = [];
const len = (s) => [...String(s || '')].length;
const need = (cond, msg) => { if (!cond) errs.push(msg); };
const range = (s, lo, hi, where) => {
  const n = len(s);
  if (n === 0) errs.push(where + ' が空');
  else if (n < lo || n > hi) warns.push(`${where} ${n}字（目安 ${lo}〜${hi}）`);
};
const list = (a, n, lo, hi, where) => {
  need(Array.isArray(a) && a.length === n, `${where} は ${n} 個の配列`);
  (a || []).forEach((s, i) => range(s, lo, hi, `${where}[${i}]`));
};

const ORDER = ['INTJ','INTP','ENTJ','ENTP','INFJ','INFP','ENFJ','ENFP','ISTJ','ISFJ','ESTJ','ESFJ','ISTP','ISFP','ESTP','ESFP'];
const FUNCS = {
  INTJ:['Ni','Te','Fi','Se'], INTP:['Ti','Ne','Si','Fe'], ENTJ:['Te','Ni','Se','Fi'], ENTP:['Ne','Ti','Fe','Si'],
  INFJ:['Ni','Fe','Ti','Se'], INFP:['Fi','Ne','Si','Te'], ENFJ:['Fe','Ni','Se','Ti'], ENFP:['Ne','Fi','Te','Si'],
  ISTJ:['Si','Te','Fi','Ne'], ISFJ:['Si','Fe','Ti','Ne'], ESTJ:['Te','Si','Ne','Fi'], ESFJ:['Fe','Si','Ne','Ti'],
  ISTP:['Ti','Se','Ni','Fe'], ISFP:['Fi','Se','Ni','Te'], ESTP:['Se','Ti','Fe','Ni'], ESFP:['Se','Fi','Te','Ni'],
};
// 写してはいけない語（16Personalities のタイプ名など）
const BANNED = ['建築家','論理学者','指揮官','討論者','提唱者','仲介者','主人公','運動家','管理者','擁護者','幹部','領事','巨匠','冒険家','起業家','エンターテイナー','16Personalities','MBTI'];

const T = W.T16_TYPES;
need(T && typeof T === 'object', 'window.T16_TYPES が無い');
let total = 0;
if (T) {
  for (const k of ORDER) {
    const t = T[k];
    if (!t) { errs.push(k + ' が無い'); continue; }
    const w = (x) => `${k}.${x}`;
    range(t.name, 4, 16, w('name'));
    range(t.role, 2, 8, w('role'));
    range(t.one, 15, 40, w('one'));
    list(t.keys, 3, 2, 8, w('keys'));
    range(t.overview, 150, 300, w('overview'));
    list(t.scenes, 3, 15, 50, w('scenes'));
    range(t.strengths && t.strengths.body, 100, 250, w('strengths.body'));
    list(t.strengths && t.strengths.list, 4, 6, 30, w('strengths.list'));
    range(t.weaknesses && t.weaknesses.body, 100, 250, w('weaknesses.body'));
    list(t.weaknesses && t.weaknesses.list, 4, 6, 30, w('weaknesses.list'));
    range(t.work && t.work.body, 150, 300, w('work.body'));
    list(t.work && t.work.env, 3, 6, 30, w('work.env'));
    list(t.work && t.work.jobs, 5, 2, 20, w('work.jobs'));
    for (const r of ['boss','member','team']) range(t.roles && t.roles[r], 60, 130, w('roles.' + r));
    range(t.talk && t.talk.body, 120, 250, w('talk.body'));
    list(t.talk && t.talk.tips, 3, 10, 45, w('talk.tips'));
    range(t.decide && t.decide.body, 120, 250, w('decide.body'));
    list(t.decide && t.decide.blind, 2, 10, 45, w('decide.blind'));
    list(t.stress && t.stress.signs, 3, 8, 45, w('stress.signs'));
    range(t.stress && t.stress.recover, 120, 250, w('stress.recover'));
    range(t.conflict && t.conflict.body, 120, 250, w('conflict.body'));
    list(t.conflict && t.conflict.calm, 3, 10, 45, w('conflict.calm'));
    range(t.love, 150, 300, w('love'));
    range(t.friend, 150, 300, w('friend'));
    range(t.parent, 150, 300, w('parent'));
    list(t.grow, 3, 20, 70, w('grow'));
    need(t.funcs && JSON.stringify(t.funcs.order) === JSON.stringify(FUNCS[k]), w('funcs.order が正しくない（期待: ' + FUNCS[k].join(',') + '）'));
    range(t.funcs && t.funcs.body, 150, 300, w('funcs.body'));
    range(t.match && t.match.body, 100, 250, w('match.body'));
    for (const g of ['NT','NF','SJ','SP']) range(t.match && t.match.tips && t.match.tips[g], 20, 80, w('match.tips.' + g));
    const s = JSON.stringify(t);
    total += len(s);
    for (const b of BANNED) if (s.includes(b)) errs.push(`${k} に使ってはいけない語「${b}」`);
  }
}

const AT = W.T16_AT;
need(AT && AT.A && AT.T, 'window.T16_AT（A と T）が無い');
if (AT) for (const x of ['A','T']) for (const f of ['strengths','stress','grow']) range(AT[x] && AT[x][f], 30, 90, `T16_AT.${x}.${f}`);

const F = W.T16_FACETS;
need(F && typeof F === 'object', 'window.T16_FACETS が無い');
if (F && W.T16_Q) {
  for (const fc of W.T16_Q.facets) {
    const x = F[fc.id];
    if (!x) { errs.push('facet ' + fc.id + ' が無い'); continue; }
    range(x.p0, 70, 160, `${fc.id}.p0`);
    range(x.p1, 70, 160, `${fc.id}.p1`);
    range(x.mid, 70, 160, `${fc.id}.mid`);
    range(x.gap0, 30, 90, `${fc.id}.gap0`);
    range(x.gap1, 30, 90, `${fc.id}.gap1`);
    const s = JSON.stringify(x);
    for (const b of BANNED) if (s.includes(b)) errs.push(`${fc.id} に使ってはいけない語「${b}」`);
  }
}

console.log(`タイプ文章の合計 約${total}字`);
warns.forEach((m) => console.log('注意 ' + m));
errs.forEach((m) => console.log('NG ' + m));
console.log(errs.length ? `NG ${errs.length}件・注意 ${warns.length}件` : `OK（注意 ${warns.length}件）`);
if (errs.length) process.exitCode = 1;

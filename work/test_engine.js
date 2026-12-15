// 16タイプ性格診断 第2版 エンジン・統合テスト
// 使い方: node work/test_engine.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');
const ctx = { window: {}, globalThis: null };
ctx.globalThis = ctx.window;
vm.createContext(ctx);

for (const f of ['data/questions.js', 'data/types.js', 'data/facets.js']) {
  const code = fs.readFileSync(path.join(root, f), 'utf8');
  vm.runInContext(code, ctx, { filename: f });
}

const QDATA = ctx.window.T16_Q;
const TYPES = ctx.window.T16_TYPES;
const FACETS = ctx.window.T16_FACETS;
const E = require('../js/engine.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS:', name);
  } catch (err) {
    console.error('FAIL:', name);
    console.error(err);
    process.exitCode = 1;
  }
}

// 1. 全部「とても」で同じ側に答えたときの終了問題数
test('1. 全部「とても」同側の終了判定（既定 stopScore=3.5 で19問、stopScore=3.0 なら15問）', () => {
  // 既定 STOP_SCORE = 3.5: n=3 で |s|=3.0 < 3.5 のため主4指標は4問、A/Tは上限3問 => 19問
  const histDefault = [];
  const seed = 12345;
  while (true) {
    const q = E.nextQ(histDefault, QDATA.main, seed);
    if (!q) break;
    const choice = q.ap === 1 ? 'a' : 'b';
    histDefault.push({ id: q.id, v: E.answerValue(q, choice, true) });
    assert.ok(histDefault.length <= 43, '上限超過');
  }
  assert.strictEqual(histDefault.length, 19, '既定 STOP_SCORE=3.5 の最短終了数は19問');
  assert.strictEqual(E.typeOf(E.pcts(histDefault, QDATA.main)), 'ESTJ');
  assert.strictEqual(E.atOf(E.pcts(histDefault, QDATA.main)), 'A');

  // n=3, |s|=3.0 の時点では未確定であることを直接確認
  const histN3 = QDATA.main.filter(q => q.d === 0).slice(0, 3).map(q => ({ id: q.id, v: 1 }));
  assert.strictEqual(E.isDone(histN3, QDATA.main, 0), false);

  // stopScore: 3.0 を指定した場合は 3問×5指標 = 15問で終了する
  const hist15 = [];
  while (true) {
    const q = E.nextQ(hist15, QDATA.main, seed, { stopScore: 3.0 });
    if (!q) break;
    const choice = q.ap === 1 ? 'a' : 'b';
    hist15.push({ id: q.id, v: E.answerValue(q, choice, true) });
  }
  assert.strictEqual(hist15.length, 15, 'stopScore=3.0 なら15問で終了');
});

// 2. 仮想回答者 1000人シミュレーション（平均 25〜35、最大 43 以下）
test('2. 仮想回答者1000人の問題数分布（平均 25〜35、最大 <= 43）', () => {
  const r = E.rng(20261214);
  function randn() {
    const u1 = Math.max(1e-9, r());
    const u2 = r();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  const counts = [];
  for (let person = 0; person < 1000; person++) {
    // 潜在特性 theta ~ N(0, 1.0)
    const theta = [randn(), randn(), randn(), randn(), randn()];
    const seed = Math.floor(r() * 1e8) + 1;
    const hist = [];
    while (true) {
      const q = E.nextQ(hist, QDATA.main, seed);
      if (!q) break;
      // 質問への反応スコア（潜在特性 + 質問ごとのノイズ）
      const resp = theta[q.d] + randn() * 0.85;
      let v;
      if (resp > 1.05) v = 1;
      else if (resp > 0.25) v = 0.5;
      else if (resp >= -0.25) v = 0;
      else if (resp >= -1.05) v = -0.5;
      else v = -1;
      hist.push({ id: q.id, v });
      assert.ok(hist.length <= 43, '43問を超えた');
    }
    counts.push(hist.length);
  }

  const sum = counts.reduce((a, b) => a + b, 0);
  const avg = sum / counts.length;
  const max = Math.max(...counts);
  const min = Math.min(...counts);
  console.log(`   -> 1000人分布: min=${min}, avg=${avg.toFixed(2)}, max=${max}`);
  assert.ok(avg >= 25 && avg <= 35, `平均問題数が範囲外: ${avg}`);
  assert.ok(max <= 43, `最大問題数が43超過: ${max}`);

  // 一様ランダム回答者 200人でも無限ループなし・最大43以下を確認
  for (let p = 0; p < 200; p++) {
    const hist = [];
    const vals = [-1, -0.5, 0, 0.5, 1];
    while (true) {
      const q = E.nextQ(hist, QDATA.main, p + 1);
      if (!q) break;
      hist.push({ id: q.id, v: vals[Math.floor(r() * vals.length)] });
      assert.ok(hist.length <= 43);
    }
  }
});

// 3. 結果コードの作成と読み取りの往復一致（v2・第1版 r-・4文字）
test('3. 結果コードの作成と読み取り（v2 / r- / 4文字）', () => {
  const sample = [62, 30, 71, 55, 48];
  const code = E.formatCode(sample);
  assert.strictEqual(code, 'ENTJ-T v2-62-30-71-55-48');

  const pV2 = E.parseCode(code);
  assert.deepStrictEqual(pV2.p, sample);
  assert.strictEqual(pV2.version, 'v2');
  assert.strictEqual(pV2.only, false);

  // 端値（01〜99）と4指標のみ
  const edge = [1, 99, 50, 12, 88];
  const edgeParsed = E.parseCode(E.formatCode(edge));
  assert.deepStrictEqual(edgeParsed.p, edge);
  assert.strictEqual(E.formatCode(edgeParsed.p), E.formatCode(edge));

  // 第1版 r- 形式
  const pV1 = E.parseCode('ENTJ-A r-62-30-71-55-60');
  assert.strictEqual(pV1.version, 'v1');
  assert.strictEqual(pV1.only, false);
  assert.deepStrictEqual(pV1.p, [62, 30, 71, 55, 60]);

  // 4文字（＋-A/-T、小文字も可）
  const p4 = E.parseCode('intj-a');
  assert.strictEqual(p4.version, 'type');
  assert.strictEqual(p4.only, true);
  assert.strictEqual(p4.type, 'INTJ');
  assert.strictEqual(p4.at, 'A');
  assert.deepStrictEqual(p4.p, [30, 30, 70, 70, 70]);

  const p4NoAt = E.parseCode('ENFP');
  assert.strictEqual(p4NoAt.type, 'ENFP');
  assert.strictEqual(p4NoAt.at, '');
  assert.deepStrictEqual(p4NoAt.p, [70, 30, 30, 30]);

  assert.strictEqual(E.parseCode('invalid-text'), null);
});

// 4. 見極め補正と、もっと詳しくの gap 判定
test('4. 見極め補正（55%寄せ）と、もっと詳しくの gap 判定', () => {
  const base = [48, 52, 65, 38, 60];
  // 0番目(48)を第1極(0)へ => 55, 1番目(52)を第2極(1)へ => 45, 2番目(65)を第1極(0)へ => 65のまま
  const fixed = E.applyConfirm(base, { 0: 0, 1: 1, 2: 0 });
  assert.deepStrictEqual(fixed, [55, 45, 65, 38, 60]);

  // もっと詳しく: overall は I(30), N(30), T(70), P(35)
  const overall = [30, 30, 70, 35, 60];
  const fAns = {
    'ei-1a': 1, 'ei-1b': 1,     // s = +2 => p0 (E寄り)。全体はI(30)なので gap0
    'ei-2a': -1, 'ei-2b': -1,   // s = -2 => p1 (I寄り)。全体と同じなので gap = null
    'ei-3a': 1, 'ei-3b': -0.5,  // s = +0.5 => mid。gap = null
    'tf-1a': -1, 'tf-1b': 0     // s = -1 => p1 (F寄り)。全体はT(70)なので gap1
  };
  const fRes = E.scoreFacets(fAns, QDATA.facets, QDATA.facetQ, overall);
  const byId = Object.fromEntries(fRes.map(x => [x.id, x]));

  assert.strictEqual(byId['ei-1'].side, 'p0');
  assert.strictEqual(byId['ei-1'].gap, 'gap0');
  assert.strictEqual(byId['ei-2'].side, 'p1');
  assert.strictEqual(byId['ei-2'].gap, null);
  assert.strictEqual(byId['ei-3'].side, 'mid');
  assert.strictEqual(byId['ei-3'].gap, null);
  assert.strictEqual(byId['tf-1'].side, 'p1');
  assert.strictEqual(byId['tf-1'].gap, 'gap1');
  // 未回答は done=false, gap=null
  assert.strictEqual(byId['sn-1'].done, false);
  assert.strictEqual(byId['sn-1'].gap, null);
});

// 見極めに回すのは「ほぼ同点」だけ。半々（±10）の表示の範囲は変えない
test('4b. 見極めに回すのは±3以内だけで、A/Tは対象外', () => {
  assert.deepStrictEqual(E.confirmDims([50, 53, 46, 54, 50]), [0, 1]);
  assert.deepStrictEqual(E.confirmDims([47, 45, 60, 99, 50]), [0]);
  assert.deepStrictEqual(E.borderlineDims([47, 45, 60, 99, 50]), [0, 1, 2]);
});

// 5. 戻る（hist を1つ減らす）で確定していた指標が未確定に戻る
test('5. 戻るで確定指標が未確定に戻り、同じ問題が再出題される', () => {
  const seed = 998877;
  const hist = [];
  // d=0 が確定するまで d=0 を「とても」で進める（他の指標も混ぜつつ）
  let doneD0Count = 0;
  while (true) {
    const q = E.nextQ(hist, QDATA.main, seed);
    if (!q) break;
    const v = q.d === 0 ? (q.ap === 1 ? 1 : -1) : 0;
    hist.push({ id: q.id, v });
    if (E.isDone(hist, QDATA.main, 0)) {
      doneD0Count = hist.length;
      break;
    }
  }
  assert.ok(doneD0Count > 0);
  const lastEntry = hist[hist.length - 1];
  const lastQ = QDATA.main.find(q => q.id === lastEntry.id);
  assert.strictEqual(lastQ.d, 0);

  // 1つ戻す
  hist.pop();
  assert.strictEqual(E.isDone(hist, QDATA.main, 0), false, '戻した後は未確定に戻るべき');

  // nextQ を呼ぶと（d=0 が |s|=3.0 で確定済み他の状況によるが、d=0 の次問題は同じものか未出題になる）
  // すべて d=0 のみの履歴で厳密に確認
  const d0Hist = [];
  for (let i = 0; i < 4; i++) {
    const q = E.nextQ(d0Hist, QDATA.main, seed);
    d0Hist.push({ id: q.id, v: 1 });
  }
  // 1周目・2周目混在の中、d=0 だけ4問連続完了状態を作る
  const onlyD0 = E.orderMain(QDATA.main, seed)[0].slice(0, 4).map(q => ({ id: q.id, v: 1 }));
  assert.strictEqual(E.isDone(onlyD0, QDATA.main, 0), true);
  const popped = onlyD0.pop();
  assert.strictEqual(E.isDone(onlyD0, QDATA.main, 0), false);
  // 再度 orderMain から取れる次の d=0 問題が popped.id と一致する
  const nextD0 = E.orderMain(QDATA.main, seed)[0].find(q => !onlyD0.some(h => h.id === q.id));
  assert.strictEqual(nextD0.id, popped.id);
});

// 6. カード番号・レア度・あなたらしさの一貫性
test('6. 診断カード計算（番号・レア度・あなたらしさ）', () => {
  const p1 = [62, 30, 71, 55, 48];
  const n1a = E.cardNumber(p1);
  const n1b = E.cardNumber('ENTJ-T v2-62-30-71-55-48');
  assert.match(n1a, /^No\.\d{4}$/);
  assert.strictEqual(n1a, n1b, '配列と文字列コードで同じカード番号');

  const uniq = new Set();
  for (let i = 1; i <= 99; i++) {
    uniq.add(E.cardNumber([i, 100 - i, (i * 3) % 98 + 1, (i * 7) % 98 + 1, 50]));
  }
  assert.ok(uniq.size >= 95, `ユニーク数が少なすぎる: ${uniq.size}`);

  // レア度4段階
  assert.strictEqual(E.cardRarity([52, 48, 55, 45, 50]).id, 'prism');
  assert.strictEqual(E.cardRarity([68, 32, 65, 35, 50]).id, 'silver');
  assert.strictEqual(E.cardRarity([78, 22, 75, 25, 50]).id, 'crystal');
  assert.strictEqual(E.cardRarity([92, 10, 88, 12, 50]).id, 'gold');

  // あなたらしさ（gap なし・gap あり）
  const lineNoGap = E.personalLine([84, 52, 70, 20, 60], []);
  assert.ok(typeof lineNoGap === 'string' && lineNoGap.length > 8);
  assert.ok(lineNoGap.includes('半々'), `半々を含むべき: ${lineNoGap}`);

  const lineAllMid = E.personalLine([50, 49, 52, 48, 50], []);
  assert.ok(lineAllMid.includes('半々'));

  const overall = [30, 30, 70, 35, 60];
  const fRes = E.scoreFacets({ 'ei-1a': 1, 'ei-1b': 1 }, QDATA.facets, QDATA.facetQ, overall);
  const lineGap = E.personalLine(overall, fRes);
  assert.ok(lineGap.includes('内向') && lineGap.includes('話しかける'), `gap 反映: ${lineGap}`);
  // 割合が半々なら「〜寄り」と言い切らない
  const lineGapMid = E.personalLine([50, 30, 70, 35, 60], [{ d: 0, done: true, gap: 'gap1', s: -3, p: ['ア', 'イ'] }]);
  assert.ok(lineGapMid.includes('半々') && !lineGapMid.includes('寄り'), `半々の gap: ${lineGapMid}`);
});

// 8. 20特徴と4文字の食い違い
test('8. facetConflicts（5つ中4つ以上が逆寄りのときだけ返す）', () => {
  const ids = QDATA.facets.filter(f => f.d === 0).map(f => f.id);
  const make = nOpp => {
    const a = {};
    QDATA.facetQ.forEach(q => { const i = ids.indexOf(q.f); if (i >= 0) a[q.id] = i < nOpp ? -1 : 1; });
    return a;
  };
  const run = (a, p) => E.facetConflicts(E.scoreFacets(a, QDATA.facets, QDATA.facetQ, p), p);
  assert.deepStrictEqual(run(make(4), [60, 50, 50, 50, 50]), [{ d: 0, side: 1, count: 4 }]);
  assert.deepStrictEqual(run(make(3), [60, 50, 50, 50, 50]), []);
  assert.deepStrictEqual(run(make(0), [40, 50, 50, 50, 50]), [{ d: 0, side: 0, count: 5 }]);
  const part = make(5); delete part[Object.keys(part)[0]];
  assert.deepStrictEqual(run(part, [60, 50, 50, 50, 50]), []); // 答え終えていない指標は出さない
});

// 9. 古い js と新しい index.html が混ざらないための版番号
test('9. js / data の版番号が中身と合っている（違うときは node work/stamp_assets.js）', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok((html.match(/<script src="[^"]+\?v=\w{8}">/g) || []).length === 4, '4つの読み込みすべてに版番号が必要');
  assert.ok(require('./stamp_assets.js').stamp(html) === html, '版番号が古い');
});

// 7. index.html 構文とルールチェック
test('7. index.html 静的検証（JS構文・fetch不使用・t16v2-*・見出し禁止語）', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

  // fetch を使っていないこと
  assert.strictEqual(/\bfetch\s*\(/.test(html), false, 'fetch() を使用してはいけない');

  // t16- への書き込み（setItem / removeItem）が無いこと（t16-last の getItem だけ許可）
  const writes = html.match(/localStorage\.(setItem|removeItem)\([^)]*\)/g) || [];
  for (const w of writes) {
    assert.ok(!/['"]t16-/.test(w), `t16- への書き込みは禁止: ${w}`);
  }

  // <title> と <nav> と <h1>〜<h3> に MBTI / 16Personalities が含まれないこと
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  assert.ok(titleMatch && !/MBTI|16Personalities/i.test(titleMatch[1]));
  const navMatch = html.match(/<nav>([\s\S]*?)<\/nav>/i);
  assert.ok(navMatch && !/MBTI|16Personalities/i.test(navMatch[1]));
  const headings = html.match(/<h[1-3][^>]*>[\s\S]*?<\/h[1-3]>/gi) || [];
  for (const h of headings) {
    assert.ok(!/MBTI|16Personalities/i.test(h), `見出しに禁止語: ${h}`);
  }

  // インライン script の構文検査
  const scripts = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .filter(m => !m[0].includes('src='))
    .map(m => m[1]);
  assert.ok(scripts.length >= 1);
  for (const sc of scripts) {
    new vm.Script(sc);
  }
});

test('10. 結果コードの入力ゆれ（全角・ダッシュ・URL）と、画面に出す入力例', () => {
  const same = (a, b) => assert.deepStrictEqual(E.parseCode(a).p, E.parseCode(b).p, a);
  same('ＩＮＴＪ－Ａ　ｖ２－３８－３０－７１－５５－５８', 'v2-38-30-71-55-58');
  same('v2ー38ー30ー71ー55ー58', 'v2-38-30-71-55-58');
  same('v2–38–30–71–55–58', 'v2-38-30-71-55-58');
  same('https://example.com/#v2-38-30-71-55-58', 'v2-38-30-71-55-58');
  same('ｅｎｆｐ', 'ENFP');
  // 「INTJ-A v2-…」の形で書いた例は、コードから出るタイプと同じであること
  for (const f of ['index.html', 'DESIGN.md', 'README.md']) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of text.matchAll(/([EI][SN][TF][JP])-([AT]) (v2(?:-\d{2}){5})/g)) {
      const r = E.parseCode(m[3]);
      assert.strictEqual(`${r.type}-${r.at}`, `${m[1]}-${m[2]}`, `${f} の例: ${m[0]}`);
    }
  }
});

test('12. いつも左右の同じ側を選ぶだけでは、4指標が一方へ振り切れない', () => {
  for (const choice of ['a', 'b']) {
    for (let s = 1; s <= 300; s++) {
      const hist = [];
      for (let q; (q = E.nextQ(hist, QDATA.main, s * 7919));) hist.push({ id: q.id, v: E.answerValue(q, choice, true) });
      const p = E.pcts(hist, QDATA.main);
      for (let d = 0; d < 4; d++) assert.ok(Math.abs(p[d] - 50) <= 10, `種 ${s} の指標 ${d} が ${p[d]}%`);
    }
  }
});

test('11. index.html が読み込むファイルと、共有用の絵がそろっている', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="((?:js|data)\/[\w.-]+|[\w-]+\.png)/g)].map(m => m[1]);
  const og = html.match(/og:image" content="https:\/\/tngmshr\.github\.io\/type16-diagnosis\/([\w./-]+)"/);
  assert.ok(og && refs.length >= 5);
  for (const r of refs) assert.ok(fs.existsSync(path.join(root, r)), `無いファイル: ${r}`);
  // 共有用の絵は別に作って置くので、まだ無い間は落とさず知らせる（公開の前には必ず置く）
  if (!fs.existsSync(path.join(root, og[1]))) { console.warn(`注意: 共有用の絵 ${og[1]} がまだ無い。公開の前に置くこと`); return; }
  const b = fs.readFileSync(path.join(root, og[1]));
  assert.deepStrictEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1200, 630]);
});

console.log(`\n合計: ${passed} 件 PASS`);

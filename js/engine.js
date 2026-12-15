// 16タイプ性格診断 第2版 計算エンジン（画面非依存）
(function (root) {
  'use strict';

  var STOP_MIN_N = 3;
  var STOP_SCORE = 3.5;

  var DIMS = [
    { d: 0, key: 'EI', n: '外向/内向', p: ['E', 'I'], pn: ['外向', '内向'], t: 'エネルギーの向き', c: '#f07a2e', max: 10 },
    { d: 1, key: 'SN', n: '感覚/直観', p: ['S', 'N'], pn: ['感覚', '直観'], t: 'ものの見方', c: '#27a86b', max: 10 },
    { d: 2, key: 'TF', n: '思考/感情', p: ['T', 'F'], pn: ['思考', '感情'], t: '決め方', c: '#2f7fe0', max: 10 },
    { d: 3, key: 'JP', n: '計画/柔軟', p: ['J', 'P'], pn: ['計画', '柔軟'], t: '進め方・暮らし方', c: '#a052d6', max: 10 },
    { d: 4, key: 'AT', n: 'どっしり/こまやか', p: ['A', 'T'], pn: ['どっしり', 'こまやか'], t: '気持ちの揺れやすさ（参考）', c: '#d4a514', max: 3 }
  ];

  var ORDER = [
    'INTJ', 'INTP', 'ENTJ', 'ENTP',
    'INFJ', 'INFP', 'ENFJ', 'ENFP',
    'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ',
    'ISTP', 'ISFP', 'ESTP', 'ESFP'
  ];

  var GROUPS = {
    NT: { id: 'NT', n: '分析・探究グループ', d: '理屈と可能性で考える', c: '#3346b8', t: '#3346b8' },
    NF: { id: 'NF', n: '理想・共感グループ', d: '意味と人の気持ちを大切にする', c: '#d0445f', t: '#b8324f' },
    SJ: { id: 'SJ', n: '堅実・秩序グループ', d: '経験と約束を大切にする', c: '#11808c', t: '#0d6e78' },
    SP: { id: 'SP', n: '臨機応変グループ', d: 'いまの現実に強い', c: '#d98a0f', t: '#a85a00' }
  };

  var TYPE_EMOJI = {
    INTJ: '♟️', INTP: '🔬', ENTJ: '🧭', ENTP: '💡',
    INFJ: '🕯️', INFP: '🌿', ENFJ: '🤝', ENFP: '✨',
    ISTJ: '📐', ISFJ: '🛡️', ESTJ: '📋', ESFJ: '🌻',
    ISTP: '🔧', ISFP: '🎨', ESTP: '⚡', ESFP: '🎉'
  };

  function clamp(lo, hi, v) {
    return Math.max(lo, Math.min(hi, v));
  }

  function groupOf(code) {
    if (!code || code.length < 4) return 'NT';
    var up = String(code).toUpperCase();
    return up[1] === 'N' ? 'N' + up[2] : 'S' + up[3];
  }

  function makeSeed() {
    return Math.floor(Math.random() * 2147483646) + 1;
  }

  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function orderMain(mainQ, seed) {
    var buckets = [[], [], [], [], []];
    for (var i = 0; i < mainQ.length; i++) {
      var q = mainQ[i];
      if (buckets[q.d]) buckets[q.d].push(q);
    }
    if (seed == null) return buckets;
    for (var d = 0; d < buckets.length; d++) {
      var arr = buckets[d];
      var r = rng(((seed >>> 0) + d * 1013) >>> 0);
      for (var j = arr.length - 1; j > 0; j--) {
        var k = Math.floor(r() * (j + 1));
        var tmp = arr[j];
        arr[j] = arr[k];
        arr[k] = tmp;
      }
      // 2問ごとに「左が第1極」と「左が第2極」を1問ずつにする（前後はくじ引き）。
      // いつも同じ側を選ぶ癖だけで、指標が一方へ振り切れるのを防ぐ
      var first = arr.filter(function (q) { return q.ap === 1; });
      var second = arr.filter(function (q) { return q.ap !== 1; });
      var out = [];
      while (first.length && second.length) {
        var flip = r() < 0.5;
        out.push(flip ? second.shift() : first.shift(), flip ? first.shift() : second.shift());
      }
      buckets[d] = out.concat(first, second);
    }
    return buckets;
  }

  function indexQuestions(mainQ) {
    var map = Object.create(null);
    for (var i = 0; i < mainQ.length; i++) {
      map[mainQ[i].id] = mainQ[i];
    }
    return map;
  }

  function answerValue(q, choice, strong) {
    if (!choice || choice === 'neutral') return 0;
    var pole1 = (choice === 'a') === (q.ap === 1);
    return (pole1 ? 1 : -1) * (strong ? 1 : 0.5);
  }

  function stat(hist, mainQ, d) {
    var qMap = indexQuestions(mainQ);
    var s = 0;
    var n = 0;
    for (var i = 0; i < hist.length; i++) {
      var h = hist[i];
      var q = qMap[h.id];
      if (q && q.d === d) {
        n++;
        s += Number(h.v) || 0;
      }
    }
    return { s: s, n: n };
  }

  function left(hist, mainQ, d) {
    var answered = Object.create(null);
    for (var i = 0; i < hist.length; i++) answered[hist[i].id] = true;
    for (var j = 0; j < mainQ.length; j++) {
      var q = mainQ[j];
      if (q.d === d && !answered[q.id]) return true;
    }
    return false;
  }

  function isDone(hist, mainQ, d, opts) {
    var st = stat(hist, mainQ, d);
    var stopScore = opts && opts.stopScore != null ? opts.stopScore : STOP_SCORE;
    return st.n > 0 && (
      (st.n >= STOP_MIN_N && Math.abs(st.s) >= stopScore) ||
      st.n >= DIMS[d].max ||
      !left(hist, mainQ, d)
    );
  }

  function pct(hist, mainQ, d) {
    var st = stat(hist, mainQ, d);
    return clamp(1, 99, Math.round(50 + (50 * st.s) / (st.n + 1)));
  }

  function pcts(hist, mainQ) {
    var out = [];
    for (var d = 0; d < DIMS.length; d++) {
      out.push(pct(hist, mainQ, d));
    }
    return out;
  }

  function certainty(p) {
    var diff = Math.abs(p - 50);
    if (diff <= 10) return '半々';
    if (diff <= 25) return 'やや';
    return 'はっきり';
  }

  function letter(d, p) {
    return DIMS[d].p[p >= 50 ? 0 : 1];
  }

  function typeOf(pArr) {
    var code = '';
    for (var d = 0; d < 4; d++) {
      code += letter(d, pArr[d] != null ? pArr[d] : 50);
    }
    return code;
  }

  function atOf(pArr) {
    if (!pArr || pArr.length < 5 || pArr[4] == null) return '';
    return letter(4, pArr[4]);
  }

  function nextQ(hist, mainQ, seed, opts) {
    var orders = orderMain(mainQ, seed);
    var answered = Object.create(null);
    for (var i = 0; i < hist.length; i++) answered[hist[i].id] = true;

    var st = [];
    for (var d = 0; d < DIMS.length; d++) {
      var sObj = stat(hist, mainQ, d);
      st.push({
        d: d,
        s: sObj.s,
        n: sObj.n,
        done: isDone(hist, mainQ, d, opts)
      });
    }

    var pool = [];
    for (var j = 0; j < st.length; j++) {
      if (st[j].n < 2 && !st[j].done) pool.push(st[j]);
    }
    if (pool.length) {
      pool.sort(function (x, y) {
        return x.n - y.n || x.d - y.d;
      });
    } else {
      for (var k = 0; k < st.length; k++) {
        if (!st[k].done) pool.push(st[k]);
      }
      if (!pool.length) return null;
      pool.sort(function (x, y) {
        return Math.abs(x.s) - Math.abs(y.s) || x.n - y.n || x.d - y.d;
      });
    }

    for (var pIdx = 0; pIdx < pool.length; pIdx++) {
      var list = orders[pool[pIdx].d];
      for (var qIdx = 0; qIdx < list.length; qIdx++) {
        if (!answered[list[qIdx].id]) return list[qIdx];
      }
    }
    return null;
  }

  function borderlineDims(pArr) {
    var out = [];
    for (var d = 0; d < 4; d++) {
      var p = pArr[d] != null ? pArr[d] : 50;
      if (Math.abs(p - 50) <= 10) out.push(d);
    }
    return out;
  }

  // 診断の途中で見極め画面に回す指標。回答がほぼ同点（±3以内＝10問で|s|≤0.5）のものだけ。
  // 半々（±10）を全部回すと約73%の人に出て、模擬計算では回答より選び直しのほうが外れやすかった（work/sim.js）
  function confirmDims(pArr) {
    return borderlineDims(pArr).filter(function (d) {
      return Math.abs((pArr[d] != null ? pArr[d] : 50) - 50) <= 3;
    });
  }

  function flipType(code, d) {
    var chars = String(code || '').toUpperCase().split('');
    if (chars.length < 4 || d < 0 || d > 3) return code;
    chars[d] = chars[d] === DIMS[d].p[0] ? DIMS[d].p[1] : DIMS[d].p[0];
    return chars.join('');
  }

  function pairForDim(code, d) {
    var chars = String(code || '').toUpperCase().split('');
    if (chars.length < 4 || d < 0 || d > 3) return [code, code];
    var a = chars.slice();
    var b = chars.slice();
    a[d] = DIMS[d].p[0];
    b[d] = DIMS[d].p[1];
    return [a.join(''), b.join('')];
  }

  function applyConfirm(pArr, picks) {
    var out = pArr.slice();
    if (!picks) return out;
    for (var d = 0; d < 4; d++) {
      var pick = Array.isArray(picks) ? picks[d] : picks[d];
      if (pick === null || pick === undefined || pick === '') continue;
      if (pick === 0 || pick === '0' || pick === DIMS[d].p[0]) {
        out[d] = Math.max(out[d], 55);
      } else if (pick === 1 || pick === '1' || pick === DIMS[d].p[1]) {
        out[d] = Math.min(out[d], 45);
      }
    }
    return out;
  }

  function hashOf(pArr) {
    var parts = [];
    var len = Math.min(5, pArr.length);
    for (var i = 0; i < len; i++) {
      parts.push(String(clamp(1, 99, Math.round(pArr[i]))).padStart(2, '0'));
    }
    return 'v2-' + parts.join('-');
  }

  function formatCode(pArr) {
    var t = typeOf(pArr);
    var at = atOf(pArr);
    return t + (at ? '-' + at : '') + ' ' + hashOf(pArr);
  }

  function parseCode(text) {
    // 日本語入力のまま打った全角の英数字や、長音・ダッシュに変わったハイフンも受け付ける
    var s = String(text || '').normalize('NFKC').replace(/[\u2010-\u2015\u2212\u30fc]/g, '-').trim();
    if (!s) return null;

    var m = s.match(/v2-(\d{2})-(\d{2})-(\d{2})-(\d{2})(?:-(\d{2}))?/i);
    if (m) {
      var p2 = [];
      for (var i = 1; i <= 5; i++) {
        if (m[i] != null) p2.push(clamp(1, 99, Math.round(Number(m[i]))));
      }
      return { p: p2, version: 'v2', only: false, type: typeOf(p2), at: atOf(p2) };
    }

    m = s.match(/r-(\d{2})-(\d{2})-(\d{2})-(\d{2})(?:-(\d{2}))?/i);
    if (m) {
      var p1 = [];
      for (var j = 1; j <= 5; j++) {
        if (m[j] != null) p1.push(clamp(1, 99, Math.round(Number(m[j]))));
      }
      return { p: p1, version: 'v1', only: false, type: typeOf(p1), at: atOf(p1) };
    }

    m = s.toUpperCase().match(/([EI])([SN])([TF])([JP])(?:-([AT]))?/);
    if (m) {
      var pt = [];
      for (var d = 0; d < 4; d++) {
        pt.push(m[d + 1] === DIMS[d].p[0] ? 70 : 30);
      }
      if (m[5]) pt.push(m[5] === 'A' ? 70 : 30);
      return { p: pt, version: 'type', only: true, type: typeOf(pt), at: atOf(pt) };
    }

    return null;
  }

  // 20特徴が4文字と食い違う指標：5つのうち4つ以上が逆寄りなら、見直しの候補として返す
  function facetConflicts(facetRes, p) {
    var out = [];
    for (var d = 0; d < 4; d++) {
      var list = facetRes.filter(function (r) { return r.d === d; });
      if (!list.length || !list.every(function (r) { return r.done; })) continue;
      var opp = p[d] >= 50 ? 1 : 0;
      var count = list.filter(function (r) { return r.side === (opp ? 'p1' : 'p0'); }).length;
      if (count >= 4) out.push({ d: d, side: opp, count: count });
    }
    return out;
  }

  function scoreFacets(facetAnswers, facetsDef, facetQ, overallP) {
    var ansMap = Object.create(null);
    if (Array.isArray(facetAnswers)) {
      for (var i = 0; i < facetAnswers.length; i++) {
        var item = facetAnswers[i];
        if (item && item.id != null) ansMap[item.id] = Number(item.v) || 0;
      }
    } else if (facetAnswers && typeof facetAnswers === 'object') {
      var keys = Object.keys(facetAnswers);
      for (var k = 0; k < keys.length; k++) {
        var val = facetAnswers[keys[k]];
        if (val !== null && val !== undefined) ansMap[keys[k]] = Number(val) || 0;
      }
    }

    var qByFacet = Object.create(null);
    for (var qi = 0; qi < facetQ.length; qi++) {
      var q = facetQ[qi];
      if (!qByFacet[q.f]) qByFacet[q.f] = [];
      qByFacet[q.f].push(q);
    }

    var results = [];
    for (var fi = 0; fi < facetsDef.length; fi++) {
      var fc = facetsDef[fi];
      var qs = qByFacet[fc.id] || [];
      var s = 0;
      var n = 0;
      for (var j = 0; j < qs.length; j++) {
        if (Object.prototype.hasOwnProperty.call(ansMap, qs[j].id)) {
          n++;
          s += ansMap[qs[j].id];
        }
      }
      var done = qs.length > 0 && n >= qs.length;
      var side = n === 0 ? null : s >= 1 ? 'p0' : s <= -1 ? 'p1' : 'mid';
      var fpct = n === 0 ? 50 : clamp(1, 99, Math.round(50 + (50 * s) / (n + 1)));
      var gap = null;
      if (done && overallP && overallP[fc.d] != null) {
        if (overallP[fc.d] < 50 && side === 'p0') gap = 'gap0';
        else if (overallP[fc.d] >= 50 && side === 'p1') gap = 'gap1';
      }
      results.push({
        id: fc.id,
        d: fc.d,
        name: fc.name,
        p: fc.p,
        note: fc.note,
        s: s,
        n: n,
        done: done,
        side: side,
        pct: fpct,
        gap: gap
      });
    }
    return results;
  }

  function cardNumber(pArrOrCode) {
    var key;
    if (Array.isArray(pArrOrCode)) {
      key = formatCode(pArrOrCode);
    } else {
      var str = String(pArrOrCode || '').trim();
      var parsed = parseCode(str);
      key = parsed ? formatCode(parsed.p) : str;
    }
    // FNV-1a 32bit + avalanche mix
    var h = 2166136261;
    for (var i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    var num = (h >>> 0) % 10000;
    return 'No.' + String(num).padStart(4, '0');
  }

  function cardRarity(pArr) {
    var sum = 0;
    for (var d = 0; d < 4; d++) {
      var p = pArr && pArr[d] != null ? pArr[d] : 50;
      sum += Math.abs(p - 50);
    }
    var avg = sum / 4;
    if (avg <= 12) {
      return {
        id: 'prism',
        label: 'ゆらぎ枠',
        accent: 'rainbow',
        border: ['#ff6b9d', '#f5b041', '#4cd964', '#4da6ff', '#a569bd']
      };
    }
    if (avg <= 22) {
      return {
        id: 'silver',
        label: 'しなやか枠',
        accent: 'silver',
        border: ['#8ea4c8', '#d6e0f0', '#7c94ba']
      };
    }
    if (avg <= 32) {
      return {
        id: 'crystal',
        label: 'くっきり枠',
        accent: 'crystal',
        border: ['#38bdf8', '#818cf8', '#38bdf8']
      };
    }
    return {
      id: 'gold',
      label: 'はっきり枠',
      accent: 'gold',
      border: ['#d4a017', '#fbe17d', '#c88a12']
    };
  }

  function personalLine(pArr, facetResults) {
    if (Array.isArray(facetResults)) {
      var bestGap = null;
      for (var i = 0; i < facetResults.length; i++) {
        var f = facetResults[i];
        if (f && f.done && f.gap) {
          if (!bestGap || Math.abs(f.s) > Math.abs(bestGap.s)) {
            bestGap = f;
          }
        }
      }
      if (bestGap) {
        var ovSide = (pArr[bestGap.d] != null ? pArr[bestGap.d] : 50) >= 50 ? 0 : 1;
        var overallPn = DIMS[bestGap.d].pn[ovSide];
        var featPole = bestGap.gap === 'gap0' ? bestGap.p[0] : bestGap.p[1];
        // 半々の人に「〜寄り」と言い切らない
        if (certainty(pArr[bestGap.d] != null ? pArr[bestGap.d] : 50) === '半々') {
          return DIMS[bestGap.d].pn[0] + 'と' + DIMS[bestGap.d].pn[1] + 'が半々で「' + featPole + '」一面あり';
        }
        return overallPn + '寄りだが「' + featPole + '」一面あり';
      }
    }

    var dims = [];
    for (var d = 0; d < 4; d++) {
      var p = pArr && pArr[d] != null ? pArr[d] : 50;
      var side = p >= 50 ? 0 : 1;
      var val = side === 0 ? p : 100 - p;
      dims.push({
        d: d,
        p: p,
        diff: Math.abs(p - 50),
        side: side,
        val: Math.round(val),
        pn: DIMS[d].pn[side],
        cert: certainty(p)
      });
    }

    var byStrong = dims.slice().sort(function (a, b) {
      return b.diff - a.diff || a.d - b.d;
    });
    var byWeak = dims.slice().sort(function (a, b) {
      return a.diff - b.diff || a.d - b.d;
    });

    if (byStrong[0].diff <= 10) {
      return '4つの指標がどれも半々で、場面に合わせて自在に動けるタイプ';
    }

    var top = byStrong[0];
    var topPrefix = top.cert === 'はっきり' ? 'とても' : 'やや';
    var mid = byWeak[0];
    if (mid.diff <= 10 && mid.d !== top.d) {
      return topPrefix + top.pn + '派（' + top.val + '%）、' +
        DIMS[mid.d].pn[0] + 'と' + DIMS[mid.d].pn[1] + 'が半々';
    }

    var second = byStrong[1];
    return topPrefix + top.pn + '派（' + top.val + '%）×' + second.pn + '派（' + second.val + '%）';
  }

  var T16E = {
    STOP_MIN_N: STOP_MIN_N,
    STOP_SCORE: STOP_SCORE,
    DIMS: DIMS,
    ORDER: ORDER,
    GROUPS: GROUPS,
    TYPE_EMOJI: TYPE_EMOJI,
    groupOf: groupOf,
    makeSeed: makeSeed,
    rng: rng,
    orderMain: orderMain,
    answerValue: answerValue,
    stat: stat,
    left: left,
    isDone: isDone,
    pct: pct,
    pcts: pcts,
    certainty: certainty,
    letter: letter,
    typeOf: typeOf,
    atOf: atOf,
    nextQ: nextQ,
    borderlineDims: borderlineDims,
    confirmDims: confirmDims,
    flipType: flipType,
    pairForDim: pairForDim,
    applyConfirm: applyConfirm,
    hashOf: hashOf,
    formatCode: formatCode,
    parseCode: parseCode,
    facetConflicts: facetConflicts,
    scoreFacets: scoreFacets,
    cardNumber: cardNumber,
    cardRarity: cardRarity,
    personalLine: personalLine
  };

  root.T16E = T16E;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = T16E;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);

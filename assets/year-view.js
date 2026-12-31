/* ============================================================
   year-view.js — 러닝노트 결산 링크(?y=) 「1년 이야기」 (20261215b)

   지금 온라인 레포트 조각을 1년치로 모아 다시 쓴다 — 새 데이터는 모으지 않음(이미 받아 둔 앱 기록 data · old · 배지 · 완주증만)
     ① 첫 장면 — 「2026년, ○○는 마라톤을 n일 달렸습니다」 · 처음 달린 날 ~ 마지막 달린 날 · 함께한 달 (YearSum.compute 와 같은 셈)
     ② 1년 달력 — 12달 한눈에 · 낸 날만 색(늦게 낸 날 ▲) · 최장 연속 구간 테두리 · 달 누르면 그 달 달력 · 날짜 누르면 그날 낸 과제(HwCard.dayHtml 「하루 활동」)
     ③ 풀이 흔적 — 달마다 앱 공유 레포트 링크(지금 반 토큰 + hub_share_past 지난 반 토큰 · 없는 달은 조용히 뺌)
     ④ 선생님과 주고받은 말 — 앱 기록의 학생 메시지 · 선생님 피드백(history msg · sp · fb) · 최근 것 3개 + 더 보기
     ⑤ 성장 — 월별 정답률 선 그래프(Ability.items) · 가장 많이 오른 영역
     ⑥ 숫자 — 푼 문제 · 지문 · 정시 제출률 · 영상 · 월간 배지(완주한 달) · 레벨
     ⑦ 명예의 전당 — 레벨 · 배지(그해) · 완주증(FinishHub 보기 그대로)
     ⑧ 베스트 순간 — 가장 많이 달린 달 · 정답률이 가장 높았던 날 · 최장 연속
     ⑨ 강점과 보완 — 영역별 정답률(「기타」 · 분류 없음 뺌 · Ability.compute 1년 주력 스킬 · 성장 포인트)
     ⑩ 마지막 장면 — 다시 달리고 싶게 · 학생(반말) · 학부모(존댓말)
   넣지 않는 것: ✕ · 미제출 · 「n일 연속」(지금 이어 가는 연속) · n/5일 · 이번 주 칸 · 다른 학생 비교 · 순위 · 신청 · 가격 · 할인
   ============================================================ */
(function (global) {
  'use strict';

  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var ETC = /^(기타|분류없음|미분류|없음)$/;
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function valid(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
  function kstDay(v) { var t = Date.parse(String(v || '')); if (isNaN(t)) return valid(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : ''; return new Date(t + 9 * 3600000).toISOString().slice(0, 10); }
  function wd(d) { return new Date(d + 'T00:00:00Z').getUTCDay(); }
  /* 평일(월~금) 5칸 달력 — 1일이 월~금이면 그 앞 빈칸 · 토 · 일이면 빈칸 없음 (20261217e) */
  /* 월 ~ 일 7칸 (20261229f · DayCell) — 1일 앞 빈칸 = (요일 + 6) % 7 · 셈은 그대로 평일만(weekday) */
  function wdOff(d) { return (wd(d) + 6) % 7; }
  function weekday(d) { var w = wd(d); return w !== 0 && w !== 6; }
  function mdK(d) { return (+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일'; }
  function md(d) { return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)); }
  function daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /* 학생 글 — 공용 정리(utext.js) */
  function txt(v) { return typeof v === 'string' && v.trim() ? (global.UText ? global.UText.clean(v) : v.trim()) : ''; }
  /* 받침 — 있으면 「은」 · 없으면 「는」 */
  function eun(name) { var s = String(name || ''), c = s.charCodeAt(s.length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 > 0 ? '은' : '는'; }
  function isEtc(name, top) {
    var n = String(name || '').replace(/\s+/g, '');
    if (!n || ETC.test(n)) return true;
    var A = global.Ability;
    return !!(A && A.groupOf && A.groupOf(top || n, n) === '기타');
  }
  function AB() { return global.Ability; }

  /* ---------- 셈 ---------- */
  function calBy(data) {
    var by = {}, o = data && data.old && typeof data.old === 'object' ? data.old : {};
    var put = function (c) { if (c && typeof c === 'object' && valid(c.date)) by[c.date] = String(c.status || ''); };
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(put);
    (Array.isArray(data && data.calendar) ? data.calendar : []).forEach(put);
    return by;
  }
  /* 최장 연속 구간 — YearSum.compute 와 같은 규칙(주중 · 면제 건너뜀 · 안 낸 날에서 끊김 · 오늘 아직은 건너뜀) + 시작 · 끝 날 */
  function bestRun(by, a, end, today) {
    var ds = Object.keys(by).filter(function (d) { return d >= a && d <= end; }).sort(), run = 0, from = '', best = { n: 0, from: '', to: '' };
    ds.forEach(function (d) {
      var st = by[d];
      if (!weekday(d) || st === 'exempt') return;
      if (st === 'onTime' || st === 'late') {
        if (!run) from = d;
        run++;
        if (run > best.n) best = { n: run, from: from, to: d };
      } else if (d !== today) run = 0;
    });
    return best;
  }
  function hist(data) {
    var A = AB(), d = A && A.withOld ? A.withOld(data) : data;
    return ((d && (d.history || d.recent)) || []).filter(function (h) { return h && typeof h === 'object'; });
  }
  /* 강 번호 → 날짜 (그해 영상 수 셈) */
  function orderDates(data) {
    var m = {}, o = data && data.old && typeof data.old === 'object' ? data.old : {};
    [].concat(o.calendar || [], (data && data.calendar) || []).forEach(function (c) { if (c && c.order != null && valid(c.date)) m[c.order] = c.date; });
    return m;
  }
  function videos(data, a, z) {
    var od = orderDates(data), seen = {}, n = 0, o = data && data.old && typeof data.old === 'object' ? data.old : {};
    [].concat((data && data.lectures) || [], o.lectures || []).forEach(function (l) {
      if (!l || l.order == null || seen[l.order]) return;
      var d = od[l.order];
      if (!d || d < a || d > z) return;
      seen[l.order] = 1;
      var v = +l.videosDone;
      if (v > 0 && isFinite(v)) n += v;
    });
    return n;
  }
  function wavg(xs) { var q = 0, s = 0; xs.forEach(function (x) { s += x.r * x.n; q += x.n; }); return q ? { r: Math.round(s / q), q: q } : null; }

  /* 성장 — 월별 정답률 · 가장 많이 오른 영역(「기타」 뺌 · 그 영역을 푼 첫 달 → 마지막 달 · 문제 4개 이상인 달만) */
  function growth(items) {
    var months = [];
    for (var i = 0; i < 12; i++) months.push(null);
    var by = {};
    items.forEach(function (it) { var k = +it.date.slice(5, 7) - 1; (by[k] = by[k] || []).push(it); });
    Object.keys(by).forEach(function (k) { months[+k] = wavg(by[k]); });
    var area = {};
    items.forEach(function (it) {
      var key = it.sub || it.top;
      if (isEtc(key, it.top)) return;
      var m = it.date.slice(0, 7);
      ((area[key] = area[key] || {})[m] = area[key][m] || []).push(it);
    });
    var rises = [];
    Object.keys(area).forEach(function (k) {
      var ms = Object.keys(area[k]).sort().map(function (m) { var w = wavg(area[k][m]); return w && w.q >= 4 ? { m: m, r: w.r } : null; }).filter(Boolean);
      if (ms.length < 2) return;
      var f = ms[0], l = ms[ms.length - 1], d = l.r - f.r;
      if (d >= 5) rises.push({ name: k, from: f, to: l, d: d });
    });
    rises.sort(function (x, y) { return y.d - x.d || (x.name < y.name ? -1 : 1); });      /* 많이 오른 순 · 3개까지 (20261215c) */
    rises = rises.slice(0, 3);
    var all = wavg(items);
    return { months: months, rise: rises[0] || null, rises: rises, avg: all ? all.r : null };
  }
  /* 강점 · 보완 — Ability.compute 1년(주력 스킬 · 성장 포인트) · 영역 목록(「기타」 · 분류 없음 뺌 · 문제 5개 이상) */
  function areasOf(data, end) {
    var A = AB();
    if (!A || !A.compute) return { list: [], top: null, low: null };
    try {
      var v = A.compute(data, 'y1', end), ar = (v.areas || []).filter(function (x) { return x.enough && x.group !== '기타' && !isEtc(x.name, x.top); });
      var pick = function (n) { return n ? ar.filter(function (x) { return x.name === n; })[0] || null : null; };
      return { list: ar.slice().sort(function (x, y) { return y.rate - x.rate; }), top: pick(v.top), low: pick(v.low) };
    } catch (e) { return { list: [], top: null, low: null }; }
  }
  /* 선생님과 주고받은 말 — 학생 메시지(msg · 없으면 스스로 칭찬 sp) · 선생님 피드백(fb) · 최근 것부터 */
  function talks(list, a, z, top) {
    var out = talkList(list, a, z), seen = {};
    out.forEach(function (t) { if (t.fb) seen[t.fb] = 1; if (t.fb && t.fb.length >= 200) seen[t.fb.slice(0, 200)] = 1; });     /* 요약은 200자에서 잘림 — 같은 글 한 번 */
    /* 20261215c — 앱 기록 맨 위 요약의 선생님 피드백(data.fb · 최근 2개 · 기간 제한 없음) — 과제 칸 글은 최근 200일만 받아서 그보다 오래된 피드백도 나오게 · 같은 글은 한 번 */
    (Array.isArray(top) ? top : []).forEach(function (x) {
      var t = x && txt(x.t), d = x && valid(String(x.at || '').slice(0, 10)) ? String(x.at).slice(0, 10) : '';
      if (!t || seen[t] || !d || d < a || d > z) return;
      seen[t] = 1;
      out.push({ day: d, at: d, title: global.OnlineRun && OnlineRun.cleanTitle ? OnlineRun.cleanTitle(x.title) || '과제' : String(x.title || '과제'), me: '', meK: '', fb: t, sort: d + 'T23:59' });
    });
    return out.sort(function (x, y) { return x.sort < y.sort ? 1 : x.sort > y.sort ? -1 : 0; });
  }
  /* 20261215d — 과제 한 건의 학생 메시지(msg) · 선생님 피드백(fb) · 마라토니 코멘트(ai → 화면 「마라톤 코치」) · 하나라도 있으면 한 줄 */
  function talkList(list, a, z) {
    return list.map(function (h) {
      var fb = txt(h.fb), ai = txt(h.ai), msg = txt(h.msg), me = msg || (fb || ai ? txt(h.sp) : ''), day = kstDay(h.submittedAt), at = kstDay(h.fbAt) || day;
      if (!fb && !ai && !msg) return null;
      if (!day || day < a || day > z) return null;
      var T = global.HwCard && HwCard.titleOf ? HwCard.titleOf(h) : String(h.title || '');
      return { day: day, at: at, title: T, me: me, meK: msg ? 'msg' : 'sp', fb: fb, ai: ai, sort: String(h.fbAt || h.submittedAt || '') };
    }).filter(Boolean).sort(function (x, y) { return x.sort < y.sort ? 1 : x.sort > y.sort ? -1 : 0; });
  }

  /* model(data, o) — o = { year, today, name, parent, badges, level { i, name } } */
  function model(data, o) {
    o = o || {};
    var today = valid(o.today) ? o.today : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    var year = +o.year || +today.slice(0, 4), a = year + '-01-01', z = year + '-12-31', end = today < z ? today : z;
    data = data && typeof data === 'object' ? data : {};
    var Y = global.YearSum, sum = Y && Y.compute ? Y.compute(data, year, today) : { total: 0, streak: 0, months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], monthsN: 0, onTime: 0, any: false };
    var by = calBy(data), cal = {};
    Object.keys(by).forEach(function (d) { if (d >= a && d <= end && (by[d] === 'onTime' || by[d] === 'late')) cal[d] = by[d]; });
    var done = Object.keys(cal).filter(function (d) { return weekday(d); }).sort();
    var run = bestRun(by, a, end, today);
    /* 푼 문제 · 지문 — YearSum.work 한 곳(정밀 분석 머리 글과 같은 셈 · 20261230b) */
    var wk = Y && Y.work ? Y.work(data, year, today) : null;
    var hs = wk ? wk.list : hist(data).filter(function (h) { var d = kstDay(h.submittedAt); return d && d >= a && d <= end; });
    var qn = wk ? wk.questions : hs.reduce(function (s, h) { return s + (typeof h.total === 'number' && h.total > 0 ? h.total : 0); }, 0);
    var A = AB(), its = A && A.items ? A.items(data).filter(function (it) { return it.date >= a && it.date <= end; }) : [];
    var g = growth(its);
    /* 정답률이 가장 높았던 날 — 문제 5개 이상인 날 · 같으면 문제가 많은 날 · 그다음 늦은 날 */
    var dayR = {};
    its.forEach(function (it) { (dayR[it.date] = dayR[it.date] || []).push(it); });
    var topDay = null;
    Object.keys(dayR).forEach(function (d) {
      var w = wavg(dayR[d]);
      if (!w || w.q < 5) return;
      if (!topDay || w.r > topDay.r || (w.r === topDay.r && (w.q > topDay.q || (w.q === topDay.q && d > topDay.d)))) topDay = { d: d, r: w.r, q: w.q };
    });
    var bestM = -1;
    sum.months.forEach(function (n, i) { if (n > 0 && (bestM < 0 || n >= sum.months[bestM])) bestM = i; });
    var b = o.badges || null, wk = 0, mons = [];
    if (b) {
      wk = (b.weeks || []).filter(function (w) { return w && w.perfect && String(w.week || w.from || '').slice(0, 4) === String(year); }).length;
      mons = (b.months || []).filter(function (m) { return String(m).slice(0, 4) === String(year); }).sort();
    }
    return {
      year: year, today: today, end: end, name: String(o.name || ''), parent: !!o.parent, now: o.now === 'now' || o.now === 'gone' ? o.now : '',
      sum: sum, any: !!sum.any, cal: cal, run: run, ord: global.DayCell && global.DayCell.ordOf ? global.DayCell.ordOf(data) : null,   /* 주말 「어휘」 · 「복습」 = 앱 달력 강 번호 (표시만 · 20261229g) */ first: done[0] || '', last: done[done.length - 1] || '',
      passages: hs.length, questions: qn, onTimeRate: sum.total ? Math.round(sum.onTime * 100 / sum.total) : null,
      videos: videos(data, a, end), growth: g, topDay: topDay, bestMonth: bestM >= 0 ? { m: bestM + 1, n: sum.months[bestM] } : null,
      areas: areasOf(data, end), talks: talks(hist(data), a, end, data.fb),
      level: o.level || null, weekBadges: wk, monthBadges: mons, kings: (b && b.kings) || {}
    };
  }

  /* ---------- 그림 ---------- */
  function card(id, title, body, cls) {
    return '<section class="card yv-card' + (cls ? ' ' + cls : '') + '" id="' + id + '"><h2 class="yv-h">' + title + '</h2>' + body + '</section>';
  }
  function heroHtml(M, base) {
    var nm = M.name || '', P = M.parent;
    var who = nm ? (P ? esc(nm) + ' 학생은' : esc(nm) + eun(nm)) : (P ? '자녀는' : '너는');
    var head = M.any
      ? '<p class="yv-hero__y num">' + M.year + '년,</p><p class="yv-hero__t">' + who + ' 마라톤을 <b class="num">' + M.sum.total + '일</b> 달렸습니다</p>'
      : '<p class="yv-hero__y num">' + M.year + '년</p><p class="yv-hero__t">' + (P ? '한 해 기록을 모으는 중입니다' : '한 해 기록을 모으는 중이에요') + '</p>';
    var sub = M.any && M.first
      ? '<p class="yv-hero__s num">' + esc(mdK(M.first)) + ' 처음 달리고 ' + esc(mdK(M.last)) + '까지 · 함께한 달 <b>' + M.sum.monthsN + '달</b></p>' : '';
    return '<section class="yv-hero" id="yeHero" aria-label="' + M.year + '년 결산 첫 장면">' +
      '<img class="yv-hero__m" src="' + esc(base + 'maratoni.png') + '" alt="마라토니" width="72" height="72">' +
      '<div class="yv-hero__in">' + head + sub + '</div></section>';
  }
  /* ② 1년 달력 — 작은 달 12개(3 × 4) · 날짜 칸만(글자 없음) · 낸 날 색 · 늦게 ▲ · 최장 연속 테두리 */
  function inRun(M, d) { return M.run.n >= 2 && d >= M.run.from && d <= M.run.to; }
  function miniMonth(M, m, open) {
    var y = M.year, n = daysIn(y, m), off = wdOff(y + '-' + pad(m) + '-01'), cells = '', cnt = 0, late = 0;
    for (var i = 0; i < off; i++) cells += '<i class="yc-c yc-c--pad"></i>';
    for (var dd = 1; dd <= n; dd++) {
      var d = y + '-' + pad(m) + '-' + pad(dd), st = M.cal[d];
      if (st && weekday(d)) { cnt++; if (st === 'late') late++; }
      if (!weekday(d)) { cells += '<i class="yc-c yc-c--we' + (st && (!M.ord || M.ord(d)) ? ' is-wkdone' : '') + '"></i>'; continue; }   /* 토 · 일 칸 — 연하게(세지 않음) · 강 번호 0 주말은 냈어도 ✓ 없음(20261229g) */
      cells += '<i class="yc-c' + (st ? ' is-on' + (st === 'late' ? ' is-late' : '') : '') + (inRun(M, d) ? ' is-best' : '') + '"></i>';
    }
    return '<button type="button" class="yc-m' + (cnt ? '' : ' is-zero') + (open ? ' is-open' : '') + '" data-ye-m="' + m + '" aria-expanded="' + !!open + '" aria-label="' + m + '월 달력 보기">' +
      '<span class="yc-m__h"><b>' + m + '월</b>' + (cnt ? '<small class="num">' + cnt + '일</small>' : '') + '</span><span class="yc-g">' + cells + '</span></button>';
  }
  function monthHtml(M, m, day) {
    var y = M.year, n = daysIn(y, m), off = wdOff(y + '-' + pad(m) + '-01'), cnt = 0, late = 0, cells = '';
    for (var i = 0; i < off; i++) cells += '<span class="yc-d yc-d--pad"></span>';
    for (var dd = 1; dd <= n; dd++) {
      var d = y + '-' + pad(m) + '-' + pad(dd), st = M.cal[d];
      if (!weekday(d)) {
        /* 토 · 일 (세지 않음) — 앱 달력 따라 20261229g: 강 번호 있는 주말 「어휘」(냈으면 ✓ · 누르면 낸 과제) · 강 번호 0 · 달력에 없는 주말 회색 「복습」(✓ 없음) */
        var voc = M.ord ? M.ord(d) : !!st;
        if (M.ord && M.ord.last && d > M.ord.last) { cells += '<span class="yc-d is-we"><span class="num">' + dd + '</span></span>'; continue; }   /* 앱 달력 밖 — 날짜만 (20261229h) */
        if (!voc) { cells += '<span class="yc-d is-we yc-d--we yc-d--rv"><span class="num">' + dd + '</span><small>복습</small></span>'; continue; }
        cells += (st ? '<button type="button" class="yc-d is-we yc-d--we' + (d === day ? ' is-pick' : '') + '" data-ye-d="' + d + '" aria-label="' + esc(mdK(d)) + ' 어휘 · 낸 과제 보기">' : '<span class="yc-d is-we yc-d--we">') +
          '<span class="num">' + dd + '</span><small>어휘' + (st ? ' ✓' : '') + '</small>' + (st ? '</button>' : '</span>');
        continue;
      }
      var cls = 'yc-d' + (st ? ' is-on' + (st === 'late' ? ' is-late' : '') : '') + (inRun(M, d) ? ' is-best' : '') + (d === day ? ' is-pick' : '') + (wd(d) === 0 || wd(d) === 6 ? ' is-we' : '');
      if (st && weekday(d)) { cnt++; if (st === 'late') late++; }
      cells += st ? '<button type="button" class="' + cls + '" data-ye-d="' + d + '" aria-label="' + esc(mdK(d)) + ' 낸 과제 보기"><span class="num">' + dd + '</span>' + (st === 'late' ? '<i aria-hidden="true">▲</i>' : '') + '</button>'
        : '<span class="' + cls + '"><span class="num">' + dd + '</span></span>';
    }
    return '<div class="yc-big" id="yeMonth" data-m="' + m + '"><p class="yc-big__t num"><b>' + m + '월</b> · 낸 날 ' + cnt + '일' + (late ? ' · 지각한 날 ' + late + '일' : '') + '<small>날짜를 누르면 그날 낸 과제</small></p>' +
      '<div class="yc-dow">' + DOW.slice(1).concat(DOW[0]).map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div><div class="yc-days">' + cells + '</div>' +
      '<div class="yc-day" id="yeDay"' + (day ? '' : ' hidden') + '></div></div>';
  }
  function calHtml(M, st) {
    if (!M.any) return '';
    var ms = '';
    for (var m = 1; m <= 12; m++) ms += miniMonth(M, m, st.m === m);
    var lg = '<p class="yc-lg"><span><i class="yc-c is-on"></i>낸 날</span><span><i class="yc-c is-on is-late"></i>▲ 지각한 날</span>' +
      (M.run.n >= 2 ? '<span><i class="yc-c is-on is-best"></i>최장 연속 ' + esc(md(M.run.from)) + '~' + esc(md(M.run.to)) + '</span>' : '') + '</p>';
    return card('yeCal', '📅 ' + M.year + '년 달력', lg + '<div class="yc-ms">' + ms + '</div>' + (st.m ? monthHtml(M, st.m, st.d) : ''), 'yv-cal');
  }
  /* ③ 풀이 흔적 — [{ m, name, url }] */
  function traceHtml(M, links) {
    if (!links || !links.length) return '';
    return card('yeTrace', '📝 달마다 풀이 흔적', '<p class="yv-s">' + (M.parent ? '학생이 직접 푼 과제를 앱 화면 그대로 보실 수 있습니다' : '내가 직접 푼 과제를 앱 화면 그대로 볼 수 있어요') + '</p>' +
      '<div class="yt-l">' + links.map(function (x) {
        return '<a class="yt-a" href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.name) + ' 풀이 흔적 ↗</a>';
      }).join('') + '</div>');
  }
  /* ④ 선생님과 주고받은 말 */
  function talkOne(t) {
    return '<li class="yk-i"><p class="yk-h num"><b>' + esc(mdK(t.day)) + '</b><span>' + esc(t.title) + '</span></p>' +
      (t.me ? '<p class="yk-b yk-b--me"><small>' + (t.meK === 'msg' ? '학생 메시지' : '스스로 칭찬') + '</small>' + esc(t.me) + '</p>' : '') +
      (t.fb ? '<p class="yk-b yk-b--t"><small>선생님 피드백</small>' + esc(t.fb) + '</p>' : '') +
      (t.ai ? '<p class="yk-b yk-b--t yk-b--ai"><small>마라톤 코치</small>' + esc(t.ai) + '</p>' : '') + '</li>';
  }
  function talkHtml(M) {
    var L = M.talks.slice(0, 60);
    if (!L.length) return '';
    return card('yeTalk', '💬 선생님과 주고받은 말', '<p class="yv-s">' + (M.parent ? '한 해 동안 앱에서 오간 이야기 ' + M.talks.length + '개 · 최근 것부터 보여 드립니다' : '한 해 동안 앱에서 나눈 이야기 ' + M.talks.length + '개 · 최근 것부터') + '</p>' +
      '<ul class="yk-l">' + L.slice(0, 3).map(talkOne).join('') + '</ul>' +
      (L.length > 3 ? '<details class="yk-more"><summary>더 보기 (' + (L.length - 3) + '개)</summary><ul class="yk-l">' + L.slice(3).map(talkOne).join('') + '</ul></details>' : ''));
  }
  /* ⑤ 성장 — 선 그래프(SVG · 비는 달은 선을 잇지 않음) */
  function lineSvg(pts) {
    var W = 320, H = 120, L = 26, R = 8, T = 16, B = 20, step = (W - L - R) / 11;
    var lo = Math.min.apply(null, pts.filter(Boolean).map(function (p) { return p.r; }).concat([100]));
    var bot = Math.max(0, Math.min(50, Math.floor((lo - 10) / 10) * 10)), span = 100 - bot;     /* 아래 끝 — 가장 낮은 값보다 10 아래(10 단위 · 50 넘지 않게) */
    var x = function (i) { return L + i * step; }, y = function (r) { return T + (100 - r) * (H - T - B) / span; };
    var segs = [], cur = [];
    pts.forEach(function (p, i) { if (p) cur.push(x(i).toFixed(1) + ',' + y(p.r).toFixed(1)); else if (cur.length) { segs.push(cur); cur = []; } });
    if (cur.length) segs.push(cur);
    var grid = [bot, Math.round((bot + 100) / 2), 100].map(function (r) { return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(r) + '" y2="' + y(r) + '" class="yg-grid"/><text x="' + (L - 4) + '" y="' + (y(r) + 3) + '" class="yg-ax" text-anchor="end">' + r + '</text>'; }).join('');
    var mlab = pts.map(function (p, i) { return '<text x="' + x(i) + '" y="' + (H - 6) + '" class="yg-ax" text-anchor="middle">' + (i + 1) + '</text>'; }).join('');
    var dots = pts.map(function (p, i) { return p ? '<circle cx="' + x(i) + '" cy="' + y(p.r) + '" r="3" class="yg-dot"/>' : ''; }).join('');
    var shown = pts.map(function (p, i) { return p ? i : -1; }).filter(function (i) { return i >= 0; });
    var labs = shown.length ? [shown[0], shown[shown.length - 1]].filter(function (v, i, a) { return a.indexOf(v) === i; }).map(function (i) {
      return '<text x="' + Math.max(L + 10, Math.min(W - R - 10, x(i))) + '" y="' + (y(pts[i].r) - 6) + '" class="yg-v" text-anchor="middle">' + pts[i].r + '%</text>';
    }).join('') : '';
    return '<svg class="yg-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="월별 정답률">' + grid + mlab +
      segs.map(function (s) { return s.length > 1 ? '<polyline points="' + s.join(' ') + '" class="yg-line"/>' : ''; }).join('') + dots + labs + '</svg>';
  }
  function growHtml(M) {
    var g = M.growth, n = g.months.filter(Boolean).length;
    if (!n) return '';
    /* 20261215c — 가장 많이 오른 영역은 그래프 아래 큰 칸으로(1등은 한가운데 크게 · 2 · 3등은 아래 줄) · 없으면 칸 없음 */
    var mo = function (x) { return (+x.m.slice(5, 7)) + '월 ' + x.r + '%'; };
    var R = g.rises || [];
    var rise = R.length ? '<div class="yg-rise" id="yeRise"><p class="yg-rise__k">🚀 가장 많이 오른 영역</p>' +
      '<p class="yg-rise__n">' + esc(R[0].name) + '</p><p class="yg-rise__f num">' + esc(mo(R[0].from)) + ' → ' + esc(mo(R[0].to)) + '</p><p class="yg-rise__d num">+' + R[0].d + '%p</p>' +
      (R.length > 1 ? '<ul class="yg-rise__l">' + R.slice(1).map(function (x) { return '<li><b>' + esc(x.name) + '</b><span class="num">' + esc(mo(x.from)) + ' → ' + esc(mo(x.to)) + '</span><em class="num">+' + x.d + '%p</em></li>'; }).join('') + '</ul>' : '') + '</div>' : '';
    return card('yeGrow', '📈 정답률 성장', (g.avg != null ? '<p class="yv-s num">1년 평균 정답률 <b>' + g.avg + '%</b></p>' : '') + (n >= 2 ? lineSvg(g.months) : '') + rise);
  }
  /* ⑥ 숫자 카드 */
  function statsHtml(M) {
    var c = [];
    if (M.questions > 0) c.push(['✏️', M.questions + '<small>문제</small>', '푼 문제']);
    if (M.passages > 0) c.push(['📖', M.passages + '<small>개</small>', '낸 과제(지문)']);
    if (M.onTimeRate != null) c.push(['⏰', M.onTimeRate + '<small>%</small>', '정시 제출률']);
    if (M.videos > 0) c.push(['🎬', M.videos + '<small>개</small>', '본 강의 영상']);
    /* 20261215c — 「완주한 달」은 완주증 기준 하나로(아래 명예의 전당 완주증 장 수와 같음 · 월간 배지는 명예의 전당에서 따로) */
    var cn = certList(M.year).filter(function (x) { return x.key.indexOf('m:') === 0; }).length;
    if (cn) c.push(['🏁', cn + '<small>장</small>', '기록증(과제를 낸 달)']);
    if (M.level) c.push(['🏆', 'Lv.' + (M.level.i + 1), esc(M.level.name || '레벨')]);
    if (!c.length) return '';
    return card('yeStats', '🔢 숫자로 본 1년', '<div class="ys-g">' + c.map(function (x) { return '<p class="ys-n"><span class="ys-n__i" aria-hidden="true">' + x[0] + '</span><b class="num">' + x[1] + '</b><span>' + x[2] + '</span></p>'; }).join('') + '</div>');
  }
  /* ⑦ 명예의 전당 — 레벨 · 배지 · 완주증(FinishHub 목록 중 그해) */
  /* 그해 완주증 — FinishHub 목록(과제를 낸 달마다 한 장 · 지난달까지 · 공개된 1년 완주증) */
  function certList(year) {
    var fh = global.FinishHub && FinishHub._state ? FinishHub._state().list || [] : [];
    return fh.filter(function (x) { return x && (x.key.indexOf('m:' + year + '-') === 0 || (x.key.indexOf('y:') === 0 && String(x.label).indexOf(String(year)) === 0)); })
      .sort(function (p, q) { return p.sort < q.sort ? -1 : 1; });
  }
  function fameHtml(M) {
    var certs = certList(M.year), cm = certs.filter(function (x) { return x.key.indexOf('m:') === 0; }).length;
    var k = M.kings || {}, rows = [];
    if (M.level) rows.push('<p class="yf-r"><span aria-hidden="true">🏆</span><b class="num">Lv.' + (M.level.i + 1) + ' ' + esc(M.level.name || '') + '</b></p>');
    if (M.weekBadges) rows.push('<p class="yf-r"><span aria-hidden="true">⭐</span><b class="num">주간 배지 ' + M.weekBadges + '개</b><small>한 주 과제를 모두 낸 주</small></p>');
    if (M.monthBadges.length) rows.push('<p class="yf-r"><span aria-hidden="true">🏅</span><b class="num">월간 배지 ' + M.monthBadges.length + '개</b><small class="num">제출률이 특히 높았던 달 · ' + M.monthBadges.map(function (m) { return (+m.slice(5, 7)) + '월'; }).join(' · ') + '</small></p>');
    if (+k.wrong > 0) rows.push('<p class="yf-r"><span aria-hidden="true">📝</span><b class="num">오답정리 왕 ' + (+k.wrong) + '번</b></p>');
    if (+k.text > 0) rows.push('<p class="yf-r"><span aria-hidden="true">🔍</span><b class="num">지문 장악 왕 ' + (+k.text) + '번</b></p>');
    var cs = certs.length ? '<p class="yf-k">🏁 ' + (certs.length > cm ? '완주증 · 기록증' : '기록증') + (cm ? ' ' + cm + '장' : '') + ' <small>과제를 낸 달마다 한 장 · 누르면 크게</small></p><div class="yf-cs">' + certs.map(function (x) { return '<button type="button" class="yf-c" data-fh-open="' + esc(x.key) + '">' + esc(x.label) + '</button>'; }).join('') + '</div>' : '';
    if (!rows.length && !cs) return '';
    return card('yeFame', '🏛️ 명예의 전당', rows.join('') + cs);
  }
  /* ⑧ 베스트 순간 */
  function bestHtml(M) {
    var r = [];
    if (M.bestMonth) r.push(['🔥', '가장 많이 달린 달', M.bestMonth.m + '월 · ' + M.bestMonth.n + '일']);
    if (M.run.n >= 2) r.push(['🏃', '최장 연속', M.run.n + '일 · ' + md(M.run.from) + '~' + md(M.run.to)]);
    if (M.topDay) r.push(['🎯', '정답률이 가장 높았던 날', mdK(M.topDay.d) + ' · ' + M.topDay.r + '% (' + M.topDay.q + '문제)']);
    if (M.growth.rise) r.push(['🚀', '가장 많이 오른 영역', M.growth.rise.name + ' +' + M.growth.rise.d + '%p']);
    if (!r.length) return '';
    return card('yeBest', '✨ 베스트 순간', '<ul class="yb-l">' + r.map(function (x) { return '<li><span aria-hidden="true">' + x[0] + '</span><small>' + esc(x[1]) + '</small><b class="num">' + esc(x[2]) + '</b></li>'; }).join('') + '</ul>');
  }
  /* ⑨ 강점과 보완 — 강점은 칭찬 · 보완은 「이것만 채우면」 */
  function abHtml(M) {
    var A = M.areas, P = M.parent;
    if (!A.list.length) return '';
    var top = A.top, low = A.low, out = '';
    if (top) out += '<div class="ya-b ya-b--top"><p class="ya-k">💪 강점</p><p class="ya-n"><b>' + esc(top.name) + '</b><span class="num">정답률 ' + top.rate + '%</span></p><p class="ya-t">' +
      (P ? '1년 동안 가장 단단하게 다져진 영역입니다. 이 감각이 다른 영역의 바탕이 됩니다.' : '1년 동안 가장 단단하게 다진 영역이야. 이 감각이 다른 영역의 바탕이 돼!') + '</p></div>';
    if (low) out += '<div class="ya-b ya-b--low"><p class="ya-k">🌱 보완</p><p class="ya-n"><b>' + esc(low.name) + '</b><span class="num">정답률 ' + low.rate + '%</span></p><p class="ya-t">' +
      (P ? '이 영역만 채우면 됩니다. 조금씩 올리면 전체 점수가 함께 올라갑니다.' : '이것만 채우면 돼! 조금씩 올리면 전체 점수가 같이 올라가.') + '</p></div>';
    var bars = '<ul class="ya-l">' + A.list.map(function (a) { return '<li' + (top && a.name === top.name ? ' class="is-top"' : low && a.name === low.name ? ' class="is-low"' : '') + '><span>' + esc(a.name) + '</span><i><em style="width:' + Math.max(4, Math.min(100, a.rate)) + '%"></em></i><b class="num">' + a.rate + '%</b></li>'; }).join('') + '</ul>';
    return card('yeAB', '🧭 강점과 보완', out + '<p class="ya-k ya-k--all">영역별 정답률</p>' + bars);
  }
  /* ⑩ 마지막 장면 — 20261218b: M.now 'now' 지금 수강 중 · 'gone' 그만둔 학생(예전 문구) · '' 모름(중립) */
  function endHtml(M, base) {
    var nm = M.name, P = M.parent, n = M.any ? M.sum.total : 0, ny = (+M.year || 0) + 1, t, s;
    if (M.now === 'now') {
      t = P ? '지금처럼 꾸준히 달리면 됩니다.' : '지금처럼 쭉 달리면 돼.';
      s = P ? (nm ? esc(nm) + ' 학생이 ' : '') + (n ? n + '일 동안 쌓은 힘으로 ' : '') + ny + '년에도 함께 달리겠습니다.'
        : (n ? n + '일 동안 쌓은 힘으로, ' : '') + (nm ? esc(nm) + ', ' : '') + ny + '년도 같이 달리자!';
    } else if (M.now === 'gone') {
      t = P ? '멈춘 자리에서 다시 출발하면 됩니다.' : '멈춘 자리에서 다시 출발하면 돼.';
      s = P ? (nm ? esc(nm) + ' 학생이 쌓은 ' : '한 해 동안 쌓은 ') + (n ? n + '일의 ' : '') + '기록은 그대로 남아 있습니다. 다음 걸음도 함께 응원하겠습니다.'
        : (n ? n + '일 동안 쌓은 힘은 그대로 남아 있어. ' : '') + (nm ? esc(nm) + ', ' : '') + '다음 1km도 같이 달리자!';
    } else {
      t = P ? '올해도 정말 잘 달렸습니다.' : '올해도 정말 잘 달렸어.';
      s = P ? (nm ? esc(nm) + ' 학생이 ' : '') + (n ? n + '일 동안 ' : '한 해 동안 ') + '쌓은 힘은 그대로 남아 있습니다.'
        : (n ? n + '일 동안 ' : '한 해 동안 ') + '쌓은 힘은 그대로 남아 있어.';
    }
    return '<section class="yv-end" id="yeEnd"><div class="yv-end__m"><img src="' + esc(base + 'maratoni.png') + '" alt="마라토니" width="56" height="56"><img src="' + esc(base + 'marabugi.png') + '" alt="마라부기" width="56" height="56"></div>' +
      '<p class="yv-end__t">' + t + '</p><p class="yv-end__s">' + s + '</p></section>';
  }

  /* ---------- 붙이기 ---------- */
  var ST = { key: '', m: 0, d: '', links: null, M: null, data: null };
  function parts(M, o) {
    var base = o.base || '../assets/chars/';
    if (ST.key !== o.key) ST = { key: o.key, m: 0, d: '', links: null, M: null, data: null };
    var st = ST;
    st.M = M; st.data = o.data;
    return {
      hero: heroHtml(M, base),
      body: calHtml(M, st) + '<div id="yeTraceHost">' + traceHtml(M, st.links) + '</div>' + growHtml(M) + statsHtml(M) + abHtml(M) + bestHtml(M) + talkHtml(M) + '<div id="yeFameHost">' + fameHtml(M) + '</div>',
      end: endHtml(M, base)
    };
  }
  function setLinks(key, links) {
    if (ST.key !== key) ST = { key: key, m: 0, d: '', links: null, M: null, data: null };
    ST.links = links || [];
    var h = global.document && global.document.getElementById('yeTraceHost');
    if (h && ST.M) h.innerHTML = traceHtml(ST.M, ST.links);
  }
  function repaintFame() {
    var h = global.document && global.document.getElementById('yeFameHost');
    if (h && ST.M) h.innerHTML = fameHtml(ST.M);
  }
  function dayItems(data, date) {
    var H = global.HwCard;
    if (!H || !H.itemsOn) return [];
    return H.itemsOn(data, date).filter(function (h) { return h && h.submittedAt; });
  }
  function paintMonth() {
    var D = global.document, cal = D.getElementById('yeCal');
    if (!cal || !ST.M) return;
    var old = D.getElementById('yeMonth');
    if (old) old.parentNode.removeChild(old);
    Array.prototype.forEach.call(cal.querySelectorAll('[data-ye-m]'), function (b) { var on = +b.getAttribute('data-ye-m') === ST.m; b.classList.toggle('is-open', on); b.setAttribute('aria-expanded', String(on)); });
    if (!ST.m) return;
    cal.insertAdjacentHTML('beforeend', monthHtml(ST.M, ST.m, ST.d));
    if (ST.d) paintDay();
  }
  function paintDay() {
    var D = global.document, el = D.getElementById('yeDay');
    if (!el) return;
    if (!ST.d) { el.hidden = true; el.innerHTML = ''; return; }
    var its = dayItems(ST.data || {}, ST.d);
    el.innerHTML = global.HwCard && HwCard.dayHtml ? HwCard.dayHtml(ST.data || {}, ST.d, { items: its, noVid: true }) : '';
    el.hidden = false;
    Array.prototype.forEach.call(D.querySelectorAll('#yeMonth [data-ye-d]'), function (b) { b.classList.toggle('is-pick', b.getAttribute('data-ye-d') === ST.d); });
  }
  if (global.document && !global.__yvBound) {
    global.__yvBound = true;
    global.document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest || !t.closest('#yeCal')) return;
      var m = t.closest('[data-ye-m]');
      if (m) { var k = +m.getAttribute('data-ye-m'); ST.m = ST.m === k ? 0 : k; ST.d = ''; paintMonth(); var mm = global.document.getElementById('yeMonth'); if (mm && mm.scrollIntoView) mm.scrollIntoView({ block: 'nearest' }); return; }
      var d = t.closest('[data-ye-d]');
      if (d) { var v = d.getAttribute('data-ye-d'); ST.d = ST.d === v ? '' : v; paintDay(); var dy = global.document.getElementById('yeDay'); if (dy && !dy.hidden && dy.scrollIntoView) dy.scrollIntoView({ block: 'nearest' }); }
    });
    global.addEventListener('mh:fin', repaintFame);
  }

  /* 홈을 다시 그린 뒤 — 열어 둔 날짜의 「하루 활동」을 다시 채움 */
  function after() { if (ST.d) paintDay(); }
  global.YearView = { model: model, parts: parts, setLinks: setLinks, repaintFame: repaintFame, after: after, isEtc: isEtc, eun: eun, bestRun: bestRun, growth: growth,
                      _st: function () { return ST; } };
})(typeof window !== 'undefined' ? window : globalThis);

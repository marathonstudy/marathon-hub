/* ============================================================
   trial-view.js — 체험 마라톤 학생 화면 (20261225h · migration-217)
   체험 학생 = 수강 중이 아니고(NoteStats.enrolled === false) · 가장 늦게 시작한 체험 반(NoteStats.clsKind 'trial')이 있고 · 그보다 늦게 시작한 관리 대상 반이 없음
               (서버 _hub_trial 과 같은 규칙) → 「끝난 반 완주 기록」 대신 이 화면
   탭은 「홈 · 체험 레포트」 둘만 · 정밀 분석(deep.css)의 모양을 그대로(.dp.dp-in — 전체 화면이 아니라 탭 안에)
   20261225j — 체험은 매일 내지 않아도 됨(1 ~ 2개만 내는 학생이 많음): 날짜 칸은 낸 날만 채움(완료) · 안 낸 날은 빈 칸 · ✕ · △ · ⏳ · 미제출 · 연속 · 「n일 중 n일」 없음 · 「완료 n개」만
           ✍️ 필기 칸(체험 기간 필기 사진 · 필기량 요약 · 필기량 높은 사진) · 체험 기간이 끝나면 레포트 맨 위 「체험 결과」(낸 과제 · 정답률 · 풀이 시간 · 필기)
   홈:     체험 마라톤 n일째 + 체험 기간 칸(낸 날 ● · 나머지 빈 칸) + 완료 n개
           🔎 첫 진단 한 줄 · 🏅 달성(공개 단계가 staff 면 숨김) · 🎯 체험 완주까지 n개 · 🔒 정규반에서 열리는 것 + [n월 마라톤 보기]
   레포트: 🔎 첫 진단 · 📸 나의 제출(날짜별 · 사진 · PDF · 쌤 피드백 · 점수는 있을 때만 · 학생 메시지는 학생 화면에서만)
           🏅 달성 + 공유 카드 · 🔒 열리는 칸(2개 또래 비교 · 3개 갈래별 정답률 · 전부 체험 완주 + 완주증) · 정규반 미리보기 · 이 페이스로 한 달이면
   안 열린 칸 · 정규반 미리보기는 흐린 견본(만든 숫자 · 실제 학생 기록 아님) · 칸마다 감싸서 오류 · 데이터 없음이면 그 칸만 숨김
   숫자 계산은 순수 함수(시험) — pick · cells · subs · diag · areas · pace
   ============================================================ */
(function (global) {
  'use strict';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var DONE = '●';
  function valid(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function md(d) { return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)); }
  function mdw(d) { return md(d) + '(' + DOW[new Date(d + 'T00:00:00Z').getUTCDay()] + ')'; }
  function plus(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function wd(d) { var x = new Date(d + 'T00:00:00Z').getUTCDay(); return x >= 1 && x <= 5; }
  function num(v) { var n = Number(v); return v !== null && v !== '' && isFinite(n) ? n : null; }
  function safe(f) { try { return f() || ''; } catch (e) { return ''; } }
  function josa(w, a, b) { var c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? a : b; }
  function kind(t) { var NS = global.NoteStats; return NS && NS.clsKind ? NS.clsKind(t) : (/체험/.test(String(t || '')) ? 'trial' : 'other'); }
  function span(c) { var OR = global.OnlineRun; return OR && OR.metaSpan ? OR.metaSpan(c) : c; }
  function secText(s) {
    s = Math.round(+s || 0);
    if (!(s > 0)) return '';
    var m = Math.floor(s / 60), r = s % 60;
    return m ? m + '분' + (r ? ' ' + r + '초' : '') : r + '초';
  }

  /* ---------- 체험 반 고르기 (서버 _hub_trial 과 같음 · 수강 중인지는 부르는 쪽이 먼저 봄) ---------- */
  function pick(data, today) {
    if (!data || typeof data !== 'object' || !valid(today)) return null;
    var cs = [].concat(Array.isArray(data.classes) ? data.classes : [], data.old && Array.isArray(data.old.classes) ? data.old.classes : []);
    var list = [];
    cs.forEach(function (c) {
      if (!c || typeof c !== 'object' || c.sus) return;
      var m = span(c) || c;
      if (!valid(m.openDate) || !valid(m.closeDate) || m.closeDate < m.openDate) return;
      list.push({ t: String(c.title || ''), k: kind(c.title), o: m.openDate, z: m.closeDate });
    });
    var tr = list.filter(function (x) { return x.k === 'trial'; }).sort(function (a, b) { return a.o < b.o ? 1 : a.o > b.o ? -1 : a.z < b.z ? 1 : a.z > b.z ? -1 : 0; })[0];
    if (!tr) return null;
    if (list.some(function (x) { return x.k === 'managed' && x.o > tr.o; })) return null;
    return { title: tr.t, from: tr.o, to: tr.z, days: daysOf(data, tr.o, tr.z) };
  }
  /* 체험 날 — 기간 안 평일 + 앱 달력에 과제가 걸린 날(주말 체험도) · 10칸까지 */
  function calBy(data) {
    var by = {}, o = data && data.old && typeof data.old === 'object' ? data.old : {};
    var put = function (c) { if (c && typeof c === 'object' && valid(c.date)) by[c.date] = c; };
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(put);
    (Array.isArray(data && data.calendar) ? data.calendar : []).forEach(put);
    return by;
  }
  function daysOf(data, from, to) {
    var by = calBy(data), out = [];
    for (var d = from, i = 0; d <= to && i < 40; d = plus(d, 1), i++) {
      var c = by[d];
      if (wd(d) || (c && +c.order > 0)) out.push(d);
    }
    return out.slice(0, 10);
  }

  /* ---------- 체험 기간 칸 — 정밀 분석 「이번 주 집계 중」 띠(Deep.curWeek)와 같은 규칙 ---------- */
  function cells(data, T, today) {
    var by = calBy(data), n = 0, m = 0, on = 0, out = [], dayNo = 0;
    (T.days || []).forEach(function (d) {
      var st = by[d] ? String(by[d].status || '') : '', c;
      if (d <= today) dayNo++;
      /* 낸 날만 채움(정시 · 늦게 구분 없이 「완료」) · 그 밖(안 낸 날 · 오늘 · 아직 · 면제 · 과제 없음)은 빈 칸 — m(지난 과제 날 수)은 「이 페이스」 셈에만(화면에 쓰지 않음) */
      if (d <= today && (st === 'onTime' || st === 'late')) { c = { k: 'dn', s: DONE, t: '완료' }; n++; m++; if (st === 'onTime') on++; }
      else { c = { k: 'em', s: '', t: '' }; if (d < today && st && st !== 'exempt' && st !== 'wait') m++; }
      c.d = d; c.w = DOW[new Date(d + 'T00:00:00Z').getUTCDay()]; c.today = d === today;
      out.push(c);
    });
    var total = (T.days || []).length, tSt = by[today] ? String(by[today].status || '') : '';
    var tPend = (T.days || []).indexOf(today) >= 0 && !(tSt === 'onTime' || tSt === 'late' || tSt === 'exempt');
    var state = today < T.from ? 'before' : today > T.to ? 'done' : 'run';
    return { cells: out, n: n, m: m, on: on, total: total, dayNo: Math.max(dayNo, state === 'before' ? 0 : 1), state: state, tPend: tPend,
             all: total > 0 && n >= total, left: Math.max(0, total - n) };
  }

  /* ---------- 낸 과제 — 체험 시작일부터 · 같은 과제 한 번(이름 + 제출 시각) ---------- */
  function subs(data, T, today) {
    var HC = global.HwCard, seen = {}, out = [];
    var hs = [].concat(data && data.old && Array.isArray(data.old.history) ? data.old.history : [], data && Array.isArray(data.history) ? data.history : []);
    hs.forEach(function (h) {
      if (!h || typeof h !== 'object' || !h.submittedAt) return;
      var k = String(h.title || '') + '|' + String(h.submittedAt);
      if (seen[k]) return;
      var d = HC && HC.dayOf ? HC.dayOf(h, data) : String(h.submittedAt).slice(0, 10);
      if (!valid(d)) d = String(h.submittedAt).slice(0, 10);
      if (!valid(d) || d < T.from || (valid(today) && d > today)) return;
      seen[k] = 1;
      out.push({ h: h, d: d });
    });
    return out.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : String(a.h.submittedAt) < String(b.h.submittedAt) ? -1 : 1; });
  }
  function secOf(h) { var s = num(h.sec); return s && s > 0 ? s : null; }
  /* 갈래별 — 앱 영역별 결과(parts: c 영역 · k 맞힘 · n 문항) · 이름은 Ability 세부 갈래(없으면 앱 이름 그대로) */
  function areas(list) {
    var AB = global.Ability, g = {}, order = [];
    list.forEach(function (x) {
      (Array.isArray(x.h.parts) ? x.h.parts : []).forEach(function (p) {
        if (!p || !(+p.n > 0) || p.k == null || !isFinite(+p.k)) return;
        var a = AB && AB.areaOfName ? AB.areaOfName(p.c) : null, name = String((a && (a.sub || a.top)) || p.c || '기타');
        if (!g[name]) { g[name] = { name: name, k: 0, n: 0 }; order.push(name); }
        g[name].k += +p.k; g[name].n += +p.n;
      });
    });
    return order.map(function (k) { var x = g[k]; x.r = Math.round(100 * x.k / x.n); return x; })
      .sort(function (a, b) { return b.r - a.r || b.n - a.n; });
  }
  function totals(list) {
    var k = 0, n = 0, secs = [];
    list.forEach(function (x) {
      var kk = num(x.h.correct), nn = num(x.h.total);
      if (nn && nn > 0 && kk !== null) { k += kk; n += nn; }
      var s = secOf(x.h); if (s) secs.push(s);
    });
    return { k: k, n: n, r: n ? Math.round(100 * k / n) : null, sec: secs.length ? secs.reduce(function (a, b) { return a + b; }, 0) / secs.length : null, secN: secs.length };
  }
  function took(sec) { var w = secText(sec); return w + josa(w, '이', '가') + ' 걸렸습니다.'; }
  /* 🔎 첫 진단 한 줄 — 기록 1개부터 · 단정적으로 · 정답 수 · 문항 수 · 풀이 시간 · 갈래 */
  function diag(list) {
    if (!list || !list.length) return '';
    var t = totals(list), A = areas(list), one = list.length === 1, s = '';
    if (t.n) {
      s = (one ? '첫 과제에서 ' : '과제 ' + list.length + '개에서 ') + t.n + '문항 중 ' + t.k + '문항' + (one ? '' : '(정답률 ' + t.r + '%)') + '을 맞혔';
      s += t.sec ? '고, ' + (one ? '풀이에 ' : '과제당 평균 ') + took(t.sec) : '습니다.';
    } else {
      s = (one ? '첫 과제를 냈습니다.' : '과제 ' + list.length + '개를 냈습니다.') + (t.sec ? ' ' + (one ? '풀이에 ' : '과제당 평균 ') + took(t.sec) : '');
    }
    if (A.length >= 2 && A[0].r > A[A.length - 1].r) s += ' ' + A[0].name + ' 정답률이 ' + A[0].r + '%로 가장 높습니다.';
    else if (A.length === 1) s += ' ' + A[0].name + ' 지문 정답률은 ' + A[0].r + '%입니다.';
    return s;
  }
  /* 이 페이스로 한 달(평일 20일)이면 — 체험 기록 그대로(늘려 잡지 않음 · 과제 수만) */
  function pace(C) {
    if (!C || !(C.m > 0) || !(C.n > 0)) return null;
    return { hw: Math.max(C.n, Math.round(20 * C.n / C.m)) };
  }
  /* ✍️ 필기 한 줄 — 서버 요약(_trial_info.hand · 체험 기간 사진 · PDF · 필기량) · 1장부터 문장으로 */
  function handLine(H, k) {
    var n = H ? +H.n || 0 : 0, one = k === 1;
    if (!n) return (one ? '첫 과제는 사진 없이 냈습니다.' : '사진 없이 과제를 냈습니다.') + ' 다음 과제에 필기 사진을 함께 올리면 필기 기록이 쌓입니다.';
    var head = n === 1 ? (one ? '첫 과제 필기 사진' : '필기 사진 1장') : '필기 사진 ' + n + '장';
    if (+H.hi > 0) return head + ' — 밑줄 · 동그라미 · 메모를 넓게 남긴 필기' + (n > 1 ? ' ' + H.hi + '장' : '') + '이 있습니다.';
    if (+H.mid > 0) return head + ' — 지문에 표시와 메모를 남겼습니다.';
    if (+H.scored > 0) return head + ' — 핵심만 짧게 표시했습니다. 지문에 밑줄과 메모를 더 남기면 필기 기록이 풍성해집니다.';
    return head + '을 냈습니다.';
  }
  function nextMonth(today) { var m = +String(today).slice(5, 7); return m === 12 ? 1 : m + 1; }

  /* ============================================================ 그리기 ============================================================ */
  function bandHtml(T, C) {
    var head = C.state === 'done' ? '✅ 체험 기간 · ' : '🗓️ 체험 기간 · ';
    var txt = C.state === 'before' ? md(T.from) + '부터 시작합니다' : C.n ? '완료 ' + C.n + '개' : '과제를 내면 낸 날에 표시됩니다';
    return '<div class="wkband tv-band"><div class="wbh">' + head + esc(md(T.from) + '~' + md(T.to)) + '</div>' +
      '<div class="wbc" style="grid-template-columns:repeat(' + Math.max(1, C.cells.length) + ',minmax(0,1fr))">' +
      C.cells.map(function (c) { return '<span class="wc ' + c.k + (c.today ? ' td' : '') + '" title="' + esc(md(c.d) + (c.t ? ' ' + c.t : '')) + '"><small>' + esc(c.w) + '</small><b>' + esc(c.s) + '</b></span>'; }).join('') +
      '</div><div class="wbn" data-tv-count>' + esc(txt) + '</div></div>';
  }
  function heroHtml(S) {
    var C = S.C, T = S.T, h1 = C.state === 'before' ? '체험 마라톤 시작 전' : C.state === 'done' ? '체험 마라톤 ' + C.total + '일 끝' : '체험 마라톤 ' + C.dayNo + '일째';
    return '<section class="hero tv-hero"><div class="w"><div class="eye">' + esc((S.name ? S.name + ' 학생 · ' : '') + T.title) + '</div><h1 data-tv-h1>' + esc(h1) + '</h1>' + bandHtml(T, C) + '</div></section>';
  }
  function emptyLine() { return '첫 과제를 내면 레포트가 시작됩니다'; }
  function diagCard(S, home) {
    var line = diag(S.L);
    return '<section class="sec tv-sec" data-tv="diag"><div class="w"><div class="lab">🔎 첫 진단</div>' +
      (line ? '<p class="tv-diag" data-tv-diag>' + esc(line) + '</p>' : '<p class="tv-diag tv-diag--0" data-tv-diag>' + esc(emptyLine()) + '</p>') +
      (!home && line ? chipsHtml(S) : '') +
      (home ? '<button type="button" class="tv-btn" data-tv-go="report">체험 레포트 전체 보기</button>' : '') + '</div></section>';
  }
  function chipsHtml(S) {
    var t = totals(S.L), A = areas(S.L), out = [];
    out.push(['낸 과제', S.L.length + '개']);
    if (t.n) out.push(['정답', t.k + '/' + t.n + '문항']);
    if (t.sec) out.push([S.L.length > 1 ? '평균 풀이 시간' : '풀이 시간', secText(t.sec)]);
    if (A.length) out.push(['갈래', A.slice(0, 3).map(function (a) { return a.name; }).join(' · ')]);
    return '<div class="tv-chips">' + out.map(function (x) { return '<span><small>' + esc(x[0]) + '</small><b>' + esc(x[1]) + '</b></span>'; }).join('') + '</div>';
  }
  function goalCard(S) {
    var C = S.C, pct = C.total ? Math.round(100 * Math.min(C.n, C.total) / C.total) : 0;
    var t = C.all ? '🏁 체험 완주!' : C.state === 'done' ? '체험 기간이 끝났습니다 · 완료 ' + C.n + '개' : '체험 완주까지 ' + C.left + '개';
    var bar = C.state === 'done' ? '' : '<div class="tv-bar" role="img" aria-label="' + esc('완료 ' + C.n + '개') + '"><i style="width:' + pct + '%"></i></div>';
    return '<section class="sec tv-sec" data-tv="goal"><div class="w"><div class="lab">🎯 체험 완주</div><p class="tv-goal" data-tv-goal>' + esc(t) + '</p>' + bar +
      '<p class="tv-sm">완료 ' + C.n + '개</p></div></section>';
  }
  var LOCKED = ['📅 1년 기록 — 달마다 낸 날 · 정답률 흐름', '🩺 약점 처방 — 갈래별로 다시 풀 지문', '🏅 달성 목표 전체 — 과제 수 · 정시 제출 · 월간 배지', '🏆 주간 우수자 · 완주증'];
  function joinBtn(S) {
    var I = S.info;
    if (!I || !/^https?:\/\//.test(String(I.url || ''))) return '';
    var lab = String(I.label || '') || nextMonth(S.today) + '월 마라톤 보기';
    return '<a class="tv-btn tv-btn--go" href="' + esc(I.url) + '" target="_blank" rel="noopener" data-tv-join>' + esc(lab) + '</a>';
  }
  /* [n월 마라톤 신청하기] 큰 버튼 — 체험 홈 · 체험 레포트 맨 위 · 맨 아래 (20261225i · 링크는 설정 app_settings 'trial' 한 곳 · 알림톡 · 문자 본문에는 넣지 않음) */
  function applyBtn(S, at) {
    var I = S.info;
    if (!I || !/^https?:\/\//.test(String(I.url || ''))) return '';
    var lab = String(I.apply || '') || nextMonth(S.today) + '월 마라톤 신청하기';
    return '<section class="sec tv-sec tv-apply" data-tv-apply-at="' + at + '"><div class="w"><a class="tv-btn tv-btn--go tv-btn--apply" href="' + esc(I.url) + '" target="_blank" rel="noopener" data-tv-apply>' + esc(lab) + '</a></div></section>';
  }
  /* 실제 사례 사본(/case/?k= · 학생 링크 코드 없음 · 원장이 코치룸에서 지정) — 없으면 견본 그대로 */
  function caseLink(S) {
    var k = S.info && String(S.info.case || '');
    if (!/^[a-f0-9]{40}$/.test(k)) return '';
    return '<a class="tv-btn tv-btn--case" href="' + esc((S.caseBase || '../case/') + '?k=' + k) + '" target="_blank" rel="noopener" data-tv-case>1년 하면 이런 레포트를 받습니다 → 실제 사례 보기</a>';
  }
  function lockHomeCard(S) {
    return '<section class="sec tv-sec" data-tv="lock"><div class="w"><div class="lab">🔒 정규반에서 열리는 것</div><ul class="tv-locks">' +
      LOCKED.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><span data-tv-join-slot>' + joinBtn(S) + '</span></div></section>';
  }
  function achSlot(where) { return '<section class="sec tv-sec" data-tv="ach" data-tv-ach="' + where + '" hidden></section>'; }

  /* 📸 나의 제출 — 날짜별 · HwCard 한 건 카드(사진 · PDF 는 화면에 보일 때 받음 · 쌤 피드백 전문 · 점수는 있을 때만) · 학부모 화면은 학생 메시지 뺌 */
  function subsCard(S) {
    var HC = global.HwCard;
    if (!S.L.length || !HC || !HC.itemHtml) return '';
    var by = {}, ds = [];
    S.L.forEach(function (x) { if (!by[x.d]) { by[x.d] = []; ds.push(x.d); } by[x.d].push(x.h); });
    return '<section class="sec tv-sec" data-tv="subs"><div class="w"><div class="lab">📸 나의 제출</div><h2>날짜별 풀이 · 쌤 피드백</h2>' +
      ds.map(function (d) {
        return '<div class="tv-day"><p class="tv-day__t">' + esc(mdw(d)) + '</p>' + by[d].map(function (h) {
          var hh = S.role === 'student' ? h : Object.assign({}, h, { msg: '', qn: '' });
          return safe(function () { return HC.itemHtml(hh, S.data, { date: d, detail: true }); });
        }).join('') + '</div>';
      }).join('') + '</div></section>';
  }
  /* 흐린 견본 — 만든 숫자(실제 학생 기록 아님) */
  var SAMPLE_AREAS = [['현대시', 86], ['고전소설', 74], ['법 · 경제', 68], ['과학 · 기술', 61], ['인문', 79]];
  function barsHtml(list) {
    return '<div class="tv-bars">' + list.map(function (x) { return '<div class="tv-br"><span>' + esc(x[0]) + '</span><i><b style="width:' + Math.max(4, Math.min(100, x[1])) + '%"></b></i><em>' + x[1] + '%</em></div>'; }).join('') + '</div>';
  }
  function sampleBox(inner, msg) {
    return '<div class="tv-smp"><div class="tv-smp__in" aria-hidden="true">' + inner + '</div><p class="tv-smp__m">' + esc(msg) + '<small>견본 화면 · 실제 기록이 아닙니다</small></p></div>';
  }
  function peerHtml(S) {
    var P = S.info && S.info.peer, n = P ? +P.n || 0 : 0;
    if (!P || n < 3) return '<p class="tv-sm" data-tv-peer="none">같은 과제를 낸 학생이 더 모이면 비교가 나옵니다.</p>';
    var it = [];
    if (P.acc != null && +P.acc <= 50) it.push({ p: +P.acc, t: '정답률' });
    if (P.time != null && +P.time <= 50) it.push({ p: +P.time, t: '풀이 시간(빠르기)' });
    it.sort(function (a, b) { return a.p - b.p; });
    if (!it.length) return '<p class="tv-sm" data-tv-peer="none">같은 과제를 낸 ' + n + '명과 비교했습니다. 과제를 더 내면 다시 비교합니다.</p>';
    return '<p class="tv-peer" data-tv-peer="' + esc(it[0].t) + '">같은 과제를 낸 <b>' + n + '명</b> 중 <b>' + esc(it[0].t) + ' 상위 ' + it[0].p + '%</b></p>';
  }
  function unlockCard(S) {
    var k = S.L.length, C = S.C, A = areas(S.L), out = '';
    /* 2개 → 또래 비교 */
    out += '<div class="tv-ul" data-tv-ul="peer"><h3>👥 또래 비교 <small>과제 2개</small></h3>' +
      (k >= 2 ? '<div data-tv-peer-slot>' + (S.info ? peerHtml(S) : '<p class="tv-sm">비교하는 중…</p>') + '</div>'
        : sampleBox('<p class="tv-peer">같은 과제를 낸 <b>24명</b> 중 <b>정답률 상위 18%</b></p>', (2 - k) + '개 더 내면 열립니다')) + '</div>';
    /* 3개 → 갈래별 정답률 */
    out += '<div class="tv-ul" data-tv-ul="area"><h3>📊 갈래별 정답률 <small>과제 3개</small></h3>' +
      (k >= 3 ? (A.length ? barsHtml(A.slice(0, 6).map(function (a) { return [a.name + ' ' + a.k + '/' + a.n, a.r]; })) : '<p class="tv-sm">앱이 갈래별 결과를 보내 준 과제가 아직 없습니다.</p>')
        : sampleBox(barsHtml(SAMPLE_AREAS), (3 - k) + '개 더 내면 열립니다')) + '</div>';
    /* 체험 전부 → 체험 완주 배지 · 완주증 · 요약 */
    out += '<div class="tv-ul" data-tv-ul="fin"><h3>🏁 체험 완주 <small>체험 과제 전부</small></h3>' +
      (C.all ? finHtml(S) : sampleBox('<div class="tv-cert0"><b>체험 마라톤 완주증</b><span>TRIAL FINISHER</span><em>체험 완주</em></div>', C.left + '개 더 내면 열립니다')) + '</div>';
    return '<section class="sec tv-sec" data-tv="unlock"><div class="w"><div class="lab">🔒 내면 열리는 칸</div><h2>과제를 낼수록 레포트가 열립니다</h2>' + out + '</div></section>';
  }
  function finHtml(S) {
    var t = totals(S.L), C = S.C, F = global.Finish, hls = [{ icon: '📝', big: C.n + '일', desc: '체험 기간 과제 제출' }];
    if (t.n) hls.push({ icon: '🎯', big: t.r + '%', desc: '정답률 (' + t.k + '/' + t.n + '문항)' });
    if (t.sec) hls.push({ icon: '⏱️', big: secText(t.sec), desc: '과제당 평균 풀이 시간' });
    if (C.on) hls.push({ icon: '⏰', big: C.on + '일', desc: '정시 제출' });
    var sum = '<p class="tv-sum" data-tv-sum>' + esc('체험 과제 완료 ' + C.n + '개' + (t.n ? ' · ' + t.n + '문항 중 ' + t.k + '문항' : '') + (t.sec ? ' · 평균 ' + secText(t.sec) : '')) + '</p>';
    var cert = F && F.pageHtml ? safe(function () {
      return '<div class="tv-cert">' + F.pageHtml({ kind: 'month', span: true, head: '체험 마라톤 완주증', headSub: 'TRIAL FINISHER', from: S.T.from, to: S.T.to, name: S.name || '', cls: S.T.title,
                                                   title: '체험 완주', hls: hls, game: null, level: null }, { link: true, base: S.base || '../assets/chars/' }) + '</div>';
    }) : '';
    return '<p class="tv-badge" data-tv-badge>🏅 체험 완주</p>' + sum + cert;
  }
  function regCard(S) {
    var tiles = [
      ['📅 1년 기록', barsHtml([['3월', 72], ['6월', 81], ['9월', 88], ['12월', 93]])],
      ['🩺 약점 처방', '<p class="tv-sm">법 · 경제 지문 — 다시 풀 지문 3개 · 이번 주 처방</p>'],
      ['🏅 달성 목표 전체', '<p class="tv-sm">과제 100개 · 정시 제출 50일 · 월간 배지 3개</p>']];
    return '<section class="sec tv-sec" data-tv="reg"><div class="w"><div class="lab">정규반 미리보기</div><h2>정규반에서 열립니다</h2>' + caseLink(S) + '<div class="tv-regs">' +
      tiles.map(function (x) { return '<div class="tv-reg"><h3>' + esc(x[0]) + '</h3>' + sampleBox(x[1], '정규반에서 열립니다') + '</div>'; }).join('') +
      '</div><span data-tv-join-slot>' + joinBtn(S) + '</span></div></section>';
  }
  function paceCard(S) {
    var p = pace(S.C);
    if (!p) return '';
    return '<section class="sec tv-sec" data-tv="pace"><div class="w"><p class="tv-pace" data-tv-pace>' + esc('이 페이스로 한 달(평일 20일)이면 과제 ' + p.hw + '개') + '</p>' +
      '<p class="tv-sm">체험 기간에 낸 과제 ' + S.C.n + '개 그대로 셌습니다.</p></div></section>';
  }
  /* ✍️ 필기 — 1장부터 · 사진은 필기량 높은 장(hub_sub_list 대표 · 화면에 보일 때 받음) */
  function handCard(S) {
    if (!S.L.length) return '';
    var H = S.info && S.info.hand;
    return '<section class="sec tv-sec" data-tv="hand"><div class="w"><div class="lab">✍️ 필기</div><p class="tv-hand" data-tv-hand>' + esc(handLine(H, S.L.length)) + '</p>' +
      (H && +H.n > 0 ? '<div class="tv-hand-f" data-tv-hand-files data-from="' + esc(S.T.from) + '" data-to="' + esc(S.today < S.T.to ? S.today : S.T.to) + '"></div>' : '') + '</div></section>';
  }
  /* 🧾 체험 결과 — 체험 기간이 끝난 뒤 레포트 맨 위(낸 과제 · 정답률 · 풀이 시간 · 필기 · 신청 버튼은 바로 아래) */
  function resultCard(S) {
    if (S.C.state !== 'done' || !S.L.length) return '';
    var t = totals(S.L), H = S.info && S.info.hand, out = [['낸 과제', S.L.length + '개']];
    if (t.n) out.push(['정답률', t.r + '% (' + t.k + '/' + t.n + '문항)']);
    if (t.sec) out.push([S.L.length > 1 ? '평균 풀이 시간' : '풀이 시간', secText(t.sec)]);
    if (H && +H.n > 0) out.push(['필기', H.n + '장']);
    return '<section class="sec tv-sec" data-tv="result"><div class="w"><div class="lab">🧾 체험 결과</div><h2>' + esc(md(S.T.from) + '~' + md(S.T.to) + ' 체험 마라톤') + '</h2>' +
      '<div class="tv-chips">' + out.map(function (x) { return '<span><small>' + esc(x[0]) + '</small><b>' + esc(x[1]) + '</b></span>'; }).join('') + '</div>' +
      '<p class="tv-sm" data-tv-result>' + esc(diag(S.L)) + '</p></div></section>';
  }
  function zeroCard() {
    return '<section class="sec tv-sec" data-tv="zero"><div class="w"><p class="tv-zero">' + esc(emptyLine()) + '</p>' +
      sampleBox('<p class="tv-diag">과제 3개에서 36문항 중 29문항(정답률 81%)을 맞혔고, 과제당 평균 13분이 걸렸습니다.</p>' + barsHtml(SAMPLE_AREAS.slice(0, 3)), '첫 과제를 내면 이런 레포트가 시작됩니다') + '</div></section>';
  }

  function state(ctx) {
    var T = ctx.T, today = ctx.today, data = ctx.data || {};
    var C = cells(data, T, today), L = subs(data, T, today);
    return { T: T, C: C, L: L, data: data, today: today, role: ctx.role || '', name: ctx.name || '', info: ctx.info || null, base: ctx.base, caseBase: ctx.caseBase };
  }
  function homeHtml(ctx) {
    var S = state(ctx);
    return '<div class="dp dp-in tv tv--home" data-tv-root="home">' + safe(function () { return heroHtml(S); }) + safe(function () { return applyBtn(S, 'top'); }) + safe(function () { return diagCard(S, true); }) + achSlot('home') +
      safe(function () { return goalCard(S); }) + safe(function () { return lockHomeCard(S); }) + safe(function () { return applyBtn(S, 'bottom'); }) + '</div>';
  }
  function reportHtml(ctx) {
    var S = state(ctx), h = '<div class="dp dp-in tv tv--rep" data-tv-root="report"><section class="hero tv-hero"><div class="w"><div class="eye">' + esc((S.name ? S.name + ' 학생 · ' : '') + S.T.title) + '</div><h1>체험 레포트</h1>' +
      '<p class="lede">' + esc(md(S.T.from) + '~' + md(S.T.to) + ' · 낸 과제 ' + S.L.length + '개') + '</p></div></section>' + safe(function () { return resultCard(S); }) + safe(function () { return applyBtn(S, 'top'); });
    var end = safe(function () { return applyBtn(S, 'bottom'); }) + '</div>';
    if (!S.L.length) return h + safe(zeroCard) + safe(function () { return unlockCard(S); }) + safe(function () { return regCard(S); }) + end;
    return h + safe(function () { return diagCard(S, false); }) + safe(function () { return subsCard(S); }) + safe(function () { return handCard(S); }) + achSlot('report') + safe(function () { return unlockCard(S); }) +
      safe(function () { return regCard(S); }) + safe(function () { return paceCard(S); }) + end;
  }

  /* 🏅 달성 — hub_achieve 저장 결과를 읽기만(공개 단계가 staff 면 서버가 null → 칸 숨김) · 공유 카드(이름은 학생 화면에서만) */
  function achHtml(d, where) {
    var done = (d.goals || []).filter(function (g) { return g && g.done && !/연속/.test(String(g.label || '')); });       /* 체험 화면에는 「연속」 목표를 쓰지 않음 */
    var chips = done.length ? done.slice(0, where === 'home' ? 4 : 12).map(function (g) { return '<span class="ach-chip ach-chip--on"><b>' + esc(g.label) + '</b><small>' + esc(valid(String(g.on || '').slice(0, 10)) ? md(String(g.on).slice(0, 10)) + ' 달성' : '달성') + '</small></span>'; }).join('')
      : '<p class="tv-sm">첫 과제를 내면 「첫 제출」을 달성합니다.</p>';
    return '<div class="w"><div class="lab">🏅 달성</div><div class="ach-chips tv-ach">' + chips + '</div>' +
      (where === 'report' && done.length ? '<button type="button" class="tv-btn" data-tv-share>공유 카드 저장</button><p class="tv-sm" id="achMsg" role="status"></p>' : '') + '</div>';
  }
  function paintAch(root, ctx) {
    var HA = global.HubAchieve, slots = root.querySelectorAll('[data-tv-ach]');
    if (!slots.length || !HA || !HA.load || !ctx.rpc || !ctx.code) return;
    HA.load(ctx.code, ctx.rpc).then(function (d) {
      Array.prototype.forEach.call(slots, function (el) {
        try {
          if (!d || !Array.isArray(d.goals)) { el.hidden = true; el.innerHTML = ''; return; }
          el.innerHTML = achHtml(d, el.getAttribute('data-tv-ach'));
          el.hidden = false;
          var b = el.querySelector('[data-tv-share]');
          if (b) b.onclick = function () {
            var done = d.goals.filter(function (g) { return g && g.done && !/연속/.test(String(g.label || '')); });
            HA.share({ title: done.length === 1 ? done[0].label + ' 달성!' : done.length + '개 달성', sub: '체험 마라톤', items: done, one: done.length === 1, first: false },
                     { code: ctx.code, rpc: ctx.rpc, role: ctx.role, name: ctx.name });
          };
        } catch (e) { el.hidden = true; }
      });
    }, function () { Array.prototype.forEach.call(slots, function (el) { el.hidden = true; }); });
  }
  function paintHand(root, ctx) {
    var box = root.querySelector('[data-tv-hand-files]'), SV = global.SubView;
    if (!box || !SV || !SV.hubFetch || !ctx.code) { if (box) box.hidden = true; return; }
    Promise.resolve().then(function () { return SV.hubFetch(ctx.code, box.getAttribute('data-from'), box.getAttribute('data-to')); }).then(function (d) {
      var files = (d && Array.isArray(d.files)) ? d.files : [], rep = (d && Array.isArray(d.rep)) ? d.rep : [];
      var list = rep.map(function (id) { return files.filter(function (f) { return f && f.id === id; })[0]; }).filter(Boolean).slice(0, 2);
      if (!list.length || !box.isConnected) { box.hidden = true; return; }
      box.setAttribute('data-sv-host', '');
      box._sv = { files: list };
      box.innerHTML = '<div class="hwd-files__l">' + list.map(function (f, i) {
        return '<button type="button" class="sv-sm hwd-files__b" data-sv-i="' + i + '" aria-label="' + esc((i + 1) + '번째 필기 크게 보기') + '">' + (SV.thumbHtml ? SV.thumbHtml(f, false) : '🖼️') + '</button>';
      }).join('') + '</div>';
    }, function () { box.hidden = true; });
  }
  function mount(el, which, ctx) {
    if (!el) return false;
    try {
      el.innerHTML = which === 'report' ? reportHtml(ctx) : homeHtml(ctx);
    } catch (e) { return false; }
    paintAch(el, ctx);
    paintHand(el, ctx);
    var root = el.querySelector('[data-tv-root]');
    if (root) root.onclick = function (e) {
      var g = e.target.closest && e.target.closest('[data-tv-go]');
      if (g && ctx.go) { e.preventDefault(); ctx.go(g.getAttribute('data-tv-go')); }
    };
    return true;
  }

  global.TrialView = { pick: pick, daysOf: daysOf, cells: cells, subs: subs, areas: areas, totals: totals, diag: diag, pace: pace, secText: secText, handLine: handLine,
                       homeHtml: homeHtml, reportHtml: reportHtml, mount: mount, peerHtml: peerHtml, nextMonth: nextMonth, applyBtn: applyBtn, caseLink: caseLink, SAMPLE_AREAS: SAMPLE_AREAS };
})(typeof window !== 'undefined' ? window : globalThis);

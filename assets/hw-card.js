/* ============================================================
   숙제 한 건 카드 · 하루 활동 타임라인 (20261121a) — 러닝노트 현강 · 온라인 · 학생 · 학부모 · 코치룸 미리보기가 같이 쓴다
   재료 = 저장해 둔 앱 기록(app_records.data · hub_app_record — 그 학생 링크로만) 의 history · lectures · calendar
     history 한 줄(app-sync pick): title · order · day · submittedAt · late · correct/total · sec · parts
       + 20261121a: wa(오답정리 점수) · tc(지문 장악 점수) · sp(스스로 칭찬해 주고 싶은 점) · im(발전하고 싶은 점) · qa(영상 강의 퀴즈 답변)
                    fb · fbAt(사람이 쓴 선생님 피드백 · 작성 시각 — AI 피드백은 받지 않음) · re(반려됐다 다시 냄) · rs(앱이 다시 낸 횟수)
     lectures 한 줄: order · title · videosDone/videosTotal + va(영상 처음 연 시각) · na(필기노트 처음 연 시각) — 앱이 보내 줄 때만
     data.sk — 앱이 점수 칸(wrongAnswerScore · textComprehensionScore)을 보내는지(보내는데 비어 있으면 「채점 전」 · 안 보내면 줄 숨김)
   빠진 값은 그 줄만 숨긴다 · 순위 · 비교 · AI 분석 · 금액 · 전화번호 없음
   ============================================================ */
(function (global) {
  'use strict';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function valid(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
  function AW() { return global.AppWeek || {}; }
  function md(d) { return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)); }
  function mdw(d) { return md(d) + '(' + DOW[new Date(d + 'T00:00:00Z').getUTCDay()] + ')'; }
  /* 한국 시각 { day, hm, t(정렬용 ms) } — 시각이 없는 날짜만이면 hm '' */
  function kst(v) {
    var x = String(v || '');
    if (!x) return null;
    if (/T\d{2}:\d{2}/.test(x)) {
      var tz = /(Z|[+-]\d\d:?\d\d)$/i.test(x), t = Date.parse(tz ? x : x + '+09:00');
      if (!isNaN(t)) { var k = new Date(t + 9 * 3600000).toISOString(); return { day: k.slice(0, 10), hm: k.slice(11, 16), t: t }; }
    }
    return valid(x.slice(0, 10)) ? { day: x.slice(0, 10), hm: '', t: Date.parse(x.slice(0, 10) + 'T23:59:00+09:00') } : null;
  }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  /* 학생 글 — 공용 정리(utext.js · <br> → 줄바꿈 · 태그 지움 · 엔티티 → 글자) */
  function txt(v) { return typeof v === 'string' && v.trim() ? (global.UText ? global.UText.clean(v) : v.trim()) : ''; }
  function clean(t) { return global.OnlineRun && OnlineRun.cleanTitle ? OnlineRun.cleanTitle(t) : AW().cleanTitle ? AW().cleanTitle(t) : String(t || ''); }

  /* 지문 제목 「독서 · 과학기술 · "해시 함수는…"」 — 장르 · 영역을 모르면 다듬은 제목만 */
  function titleOf(h) {
    if (global.OnlineRun && OnlineRun.cleanTitle) return OnlineRun.cleanTitle(h && h.title) || '숙제';     /* 지문 목록과 같은 다듬기(「장르 · 영역 · 제목」) */
    var p = AW().partOf ? AW().partOf(h && h.title) : null, t = clean(h && h.title);
    if (!p) return t || '숙제';
    return [p.genre === 'read' ? '독서' : p.genre === 'lit' ? '문학' : '', p.part, clean(p.rest)].filter(Boolean).join(' · ');
  }
  /* 옛 반 기록 + 지금 기록 — 같은 과제(같은 id · 같은 낸 시각)가 양쪽에 오면 한 번만(지금 기록 쪽 · 20261206b) */
  function all(data) {
    var list = [].concat((data && data.old && data.old.history) || [], (data && (data.history || data.recent)) || []).filter(function (h) { return h && typeof h === 'object'; });
    var seen = {}, out = [];
    for (var i = list.length - 1; i >= 0; i--) {
      var h = list[i], k = (h.id != null ? 'i' + h.id : 't' + String(h.title || '') + '|' + (h.order || '')) + '|' + String(h.submittedAt || '');
      if (seen[k]) continue;
      seen[k] = 1; out.unshift(h);
    }
    return out;
  }
  /* 그 숙제의 날짜(지문 날짜) — 강 번호의 반 달력 날짜 → 이름 안 날짜 → 낸 날 */
  function dayOf(h, data) {
    var A = AW();
    if (A.hwDateOf) return A.hwDateOf(h, A.orderDays ? A.orderDays(data) : {}).date || '';
    var k = kst(h && h.submittedAt); return k ? k.day : '';
  }
  function itemsOn(data, date) {
    return all(data).filter(function (h) { return dayOf(h, data) === date; })
      .sort(function (a, b) { return (+a.io || 0) - (+b.io || 0) || String(a.submittedAt || '').localeCompare(String(b.submittedAt || '')); });
  }
  function lectureOn(data, date) {
    var c = ((data && data.calendar) || []).filter(function (x) { return x && x.date === date && x.order; })[0];
    if (!c) { var it = itemsOn(data, date).filter(function (h) { return h.order; })[0]; c = it ? { order: it.order } : null; }
    if (!c) return null;
    return ((data && data.lectures) || []).filter(function (l) { return l && l.order === c.order; })[0] || null;
  }
  function graded(data) { return !!(data && data.sk); }
  function waOf(h) { var v = num(h && h.wa); return v == null ? null : Math.round(v); }
  function tcOf(h) { var v = num(h && h.tc); return v == null ? null : Math.round(v); }

  /* 점수 줄 — 정답 n/n · 풀이 n분 · 오답정리 n점 · 지문 장악 n점(아직이면 「채점 전」) */
  function scoreBits(h, data) {
    var out = [];
    if (num(h.total) > 0 && num(h.correct) != null) out.push('정답 ' + h.correct + '/' + h.total);
    else if (h.correctRate != null && isFinite(+h.correctRate)) out.push('정답률 ' + Math.round(+h.correctRate) + '%');
    if (num(h.sec) > 0) out.push('풀이 ' + (h.sec >= 60 ? Math.round(h.sec / 6) / 10 + '분' : h.sec + '초'));
    /* 「채점 전」 = 앱이 점수 칸을 보내는데(sk) 아직 채점 전(g 아님 · 반려 아님) — 채점이 끝났는데 점수가 비면 그 줄은 숨김 */
    var wait = !!h.submittedAt && graded(data) && !h.g && !h.rj, w = waOf(h), t = tcOf(h);
    if (w != null) out.push('오답정리 ' + w + '점'); else if (wait) out.push('오답정리 채점 전');
    if (t != null) out.push('지문 장악 ' + t + '점'); else if (wait) out.push('지문 장악 채점 전');
    return out;
  }
  /* 긴 글 — 3줄까지 · [더 보기] */
  function longText(t, cls) {
    var long = t.length > 70 || (t.match(/\n/g) || []).length >= 2;
    return '<p class="hwc-txt ' + cls + (long ? ' is-clamp' : '') + '">' + esc(t) + '</p>' + (long ? '<button type="button" class="hwc-more" data-hwc-more aria-expanded="false">더 보기</button>' : '');
  }
  function bubble(label, t, cls) {
    return '<div class="hwc-bub ' + cls + '"><span class="hwc-bub__n">' + esc(label) + '</span>' + longText(t, '') + '</div>';
  }
  /* DAY 상세 (20261130b · c) — 받아 둔 학생 글(스스로 칭찬 · 발전 · 퀴즈 답 · 메시지) · 선생님 피드백 · 마라토니 코멘트 · 반려 사유는 11월 숙제 카드와 같은 모양으로 보이고
     없는 칸만 자리를 잡아 두고 숨김(앱이 보내 주면 채움 · .local/리플릿_학생글_피드백.md) · AI 채점 근거는 받지도 보이지도 않음 */
  var WORDS = true;
  var SLOTS = [['sp', 'selfPraise'], ['im', 'improvement'], ['qa', 'quizAnswer'], ['msg', 'studentMessage'], ['fb', 'teacherFeedback'], ['ai', 'marathonyComment'], ['rr', 'rejectionReason']];
  var CTX = { code: '', scores: null };
  function setCtx(o) {
    o = o || {};
    CTX.code = /^[A-Za-z0-9]{20,64}$/.test(String(o.code || '')) ? String(o.code) : '';
    CTX.rpc = typeof o.rpc === 'function' ? o.rpc : null;
    CTX.scores = null;
    if (o.scoresP && o.scoresP.then) o.scoresP.then(function (v) { CTX.scores = Array.isArray(v) ? v : []; }, function () { CTX.scores = []; });
  }
  /* 영역별 결과 — 앱 categoryResults(parts: c 영역 · k 맞힘 · n 문항) */
  function partsHtml(h) {
    var ps = (h && Array.isArray(h.parts) ? h.parts : []).filter(function (p) { return p && +p.n > 0; });
    if (!ps.length) return '';
    return '<p class="hwc-parts num"><b>영역별</b>' + ps.map(function (p) { return '<span>' + esc(String(p.c || '기타')) + ' ' + (+p.k || 0) + '/' + (+p.n) + '</span>'; }).join('') + '</p>';
  }
  /* 학생 글 · 피드백 중 아직 없는 칸 (숨김) — 칸 이름만 · 값은 넣지 않는다 */
  function wordSlots(h) {
    var miss = SLOTS.filter(function (x) { return !txt(h && h[x[0]]); });
    return miss.length ? '<div class="hwc-words" data-hwc-words hidden>' + miss.map(function (x) { return '<div class="hwc-slot" data-slot="' + x[1] + '"></div>'; }).join('') + '</div>' : '';
  }

  /* 「숙제 한 건」 카드 — o.date(지문 날짜) · o.day(DAY) · o.open(details 펼침) · o.fold(접어 두기)
     o.detail(DAY 상세 — 제출 시각 늘 · 영역별 결과 · 제출 사진 · PDF 칸(접은 카드도) · 학생 글 · 피드백은 있으면 보이고 없는 칸만 숨김) */
  function itemHtml(h, data, o) {
    o = o || {};
    var date = o.date || dayOf(h, data), day = o.day || (+h.day > 0 ? +h.day : 0), sub = kst(h.submittedAt), det = !!o.detail, words = !det || WORDS;
    var head = '<div class="hwc-h"><span class="hwc-d num">' + (valid(date) ? esc(mdw(date)) : '') + (day ? ' · DAY ' + day : '') + '</span>' +
      (o.cls ? '<span class="hwc-tag hwc-tag--cls">' + esc(o.cls) + '</span>' : '') +     /* 겸반 — 반 짧은 이름 (20261206d) */
      (h.re ? '<span class="hwc-tag hwc-tag--re">다시 제출</span>' : h.rj ? '<span class="hwc-tag hwc-tag--rj">반려 · 다시 내기</span>' : '') +
      (h.norec ? (h.late ? '<span class="hwc-tag hwc-tag--late">늦게 제출</span>' : '<span class="hwc-tag">정시 제출</span>') : !h.submittedAt && o.wait ? '<span class="hwc-tag hwc-tag--wait" title="집계 중 — 앱 기록을 아직 받지 못한 날">집계 중</span>' : !h.submittedAt && o.pend ? '<span class="hwc-tag hwc-tag--pend">마감 전</span>' : !h.submittedAt ? '<span class="hwc-tag hwc-tag--miss">미제출</span>' : h.late ? '<span class="hwc-tag hwc-tag--late">늦게 제출</span>' : '<span class="hwc-tag">정시 제출</span>') + '</div>' +
      '<p class="hwc-t">' + esc(titleOf(h)) + '</p>';
    var bits = h.submittedAt ? scoreBits(h, data) : h.norec ? ['앱 기록 없음'] : [];       /* 20261209c — 달력에만 낸 날(앱이 숙제 기록을 안 줌) · 점수 · 정답 칸 비움 */
    var body = (bits.length ? '<p class="hwc-s num">' + bits.map(function (b) { return '<span' + (/채점 전|기록 없음/.test(b) ? ' class="is-wait"' : '') + '>' + esc(b) + '</span>'; }).join('') + '</p>' : '') +
      (det && sub && sub.hm ? '<p class="hwc-at num">' + esc(md(sub.day) + ' ' + sub.hm) + ' 제출' + (h.late ? ' · 늦게' : ' · 정시') + '</p>'
        : sub && sub.day !== date && sub.hm ? '<p class="hwc-at num">' + esc(md(sub.day) + ' ' + sub.hm) + ' 제출</p>' : '') +
      (det ? partsHtml(h) : '') +
      ((det || o.fold) && sub && CTX.code ? '<div class="hwd-files" data-hwd-files data-day="' + esc(sub.day) + '" data-title="' + esc(String(h.title || '').slice(0, 200)) + '"></div>' : '') +
      (words && txt(h.sp) ? bubble('스스로 칭찬해 주고 싶은 점', txt(h.sp), 'hwc-bub--me') : '') +
      (words && txt(h.im) ? bubble('발전하고 싶은 점', txt(h.im), 'hwc-bub--me') : '') +
      (words && txt(h.qa) ? bubble('영상 강의 퀴즈 답변', txt(h.qa), 'hwc-bub--q') : '') +
      (words && txt(h.msg) ? bubble('학생 메시지', txt(h.msg), 'hwc-bub--me') : '') +
      (words && txt(h.fb) ? bubble('선생님 피드백', txt(h.fb), 'hwc-bub--t') : '') +
      (words && txt(h.ai) ? bubble('마라톤 코치', txt(h.ai), 'hwc-bub--t') : '') +     /* 20261215d — 앱 마라토니 코멘트(app-sync ai) · 결산과 같은 이름 */
      (words && txt(h.rr) ? bubble('반려 사유', txt(h.rr), 'hwc-bub--t') : '') +
      (det ? wordSlots(h) : '');
    if (o.fold) return '<details class="hwc hwc--fold"' + (o.open ? ' open' : '') + '><summary>' + head + (bits.length ? '<p class="hwc-s hwc-s--sum num">' + esc(bits.join(' · ')) + '</p>' : '') + '</summary>' + body + '</details>';
    return '<article class="hwc' + (det ? ' hwc--day' : '') + '">' + head + body + '</article>';
  }

  /* 하루 활동 타임라인 — 시간 순서 · 빠진 값은 그 줄만 숨김 · o.detail(DAY 상세)면 학생 글 · 선생님 피드백 줄은 숨김(WORDS) */
  function timeline(data, date, items, o) {
    var words = !(o && o.detail) || WORDS;
    var ev = [], L = lectureOn(data, date);
    if (L) {
      var va = kst(L.va), na = kst(L.na);
      /* 20261130a — 날짜에는 실제로 연 시각이 그날일 때만(앱이 보내 줄 때) · 시각 없는 「다 봄」은 날짜에서 빼고 🎬 강 기준 줄로(lecVidHtml) */
      if (va && va.hm && va.day === date) ev.push({ t: va.t, hm: va.hm, d: va.day, k: 'v', s: '🎬 강의 영상 열어 봄' });
      if (na && na.hm && na.day === date) ev.push({ t: na.t, hm: na.hm, d: na.day, k: 'n', s: '필기노트 열어 봄' });
    }
    (items || itemsOn(data, date)).forEach(function (h) {
      var s = kst(h.submittedAt);
      if (!s) return;
      var bits = scoreBits(h, data);
      ev.push({ t: s.t, hm: s.hm, d: s.day, k: 'h', s: '📝 ' + (h.re ? '반려 후 다시 제출' : '숙제 제출') + ' (' + (h.late ? '늦게' : '정시') + ')',
                sub: [bits.join(' · '), words && txt(h.sp) ? '스스로 칭찬 ' + txt(h.sp) : '', words && txt(h.im) ? '발전 ' + txt(h.im) : '', words && txt(h.qa) ? '퀴즈 답 ' + txt(h.qa) : ''].filter(Boolean) });
      var f = kst(h.fbAt);
      if (words && txt(h.fb)) ev.push({ t: f ? f.t : s.t + 1, hm: f ? f.hm : '', d: f ? f.day : '', k: 'f', s: '선생님 피드백' });
    });
    if (!ev.length) return '';
    ev.sort(function (a, b) { return a.t - b.t; });
    return '<ol class="hwt">' + ev.map(function (e) {
      return '<li class="hwt-r hwt-r--' + e.k + '"><span class="hwt-hm num">' + esc(e.hm ? (e.d && e.d !== date ? md(e.d) + ' ' : '') + e.hm : '') + '</span><div class="hwt-b"><b>' + esc(e.s) + '</b>' +
        (e.sub ? e.sub.map(function (x) { return '<span class="hwt-sub">' + esc(x.length > 60 ? x.slice(0, 58) + '…' : x) + '</span>'; }).join('') : '') + '</div></li>';
    }).join('') + '</ol>';
  }
  /* 🎬 그 강(이 날 숙제가 걸린 회차) 영상 열어 봄 — 날짜가 아니라 강 기준 (20261130a · b) */
  function vidHtml(data, date, day) {
    var L = lectureOn(data, date);
    if (!L || !(num(L.videosTotal) > 0)) return '';
    /* 20261203c — 그날 🎬 ✓ 시청 / ✕ 미시청 / 오늘 (같은 기록 · 글자만 · 20261204a 늘 켜짐) */
    var seen = (num(L.videosDone) || 0) >= num(L.videosTotal), td = global.DDay && global.DDay.today ? global.DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    return '<p class="hwd-vid">🎬 영상 <b>' + (seen ? '✓ 시청' : date === td ? '오늘' : '✕ 미시청') + '</b><small>앱에서 영상을 연 기록 기준</small></p>';
  }
  /* 그 주(월 ~ 일) 내 점수 — 본인 것만 · 다른 학생 비교 · 순위 · AI 근거 없음
     ① 앱 선생님 점수(history wa · tc) 평균 ② 주간 점수(king_scores · hub_scores — 숫자만) */
  function weekOf(date) {
    var t = Date.parse(date + 'T00:00:00Z'), w = new Date(t).getUTCDay(), mon = t - ((w + 6) % 7) * 864e5;
    var f = function (x) { return new Date(x).toISOString().slice(0, 10); };
    return { from: f(mon), to: f(mon + 6 * 864e5) };
  }
  function weekScoresHtml(data, date) {
    if (!valid(date)) return '';
    var wk = weekOf(date), av = avg(data, wk.from, wk.to), rows = [];
    if (av.wa || av.tc) rows.push('<span>선생님 채점 — ' + esc(avgText(av)) + '</span>');
    var ks = (CTX.scores || []).filter(function (x) { return x && valid(x.d) && x.d >= wk.from && x.d <= wk.to && isFinite(+x.s); });
    var kv = function (k) { var v = ks.filter(function (x) { return x.k === k; }).map(function (x) { return Math.round(+x.s); }); return v.length ? v[v.length - 1] : null; };
    var kw = kv('wrong'), kt = kv('text');
    if (kw != null || kt != null) rows.push('<span>주간 점수 — ' + esc([kw != null ? '오답정리 ' + kw + '점' : '', kt != null ? '지문 장악 ' + kt + '점' : ''].filter(Boolean).join(' · ')) + '</span>');
    if (!rows.length) return '';
    return '<div class="hwd-wk"><p class="hwd-wk__t num">✍️ 그 주(' + esc(md(wk.from) + '~' + md(wk.to)) + ') 내 점수</p>' + rows.join('') + '</div>';
  }
  /* 날짜 하나 (DAY 상세 · 20261130b) — 📝 그날 제출한 과제(타임라인 · 숙제 한 건 카드: 제출 사진 · PDF · 정답 · 점수 · 지각 · 영역별 · 제출 시각)
       → 🎬 그 강 영상 열어 봄 x/y → ✍️ 그 주 내 점수
     o.day(DAY) · o.items(그날 숙제 — 온라인 반 달력이 고른 것 · 없으면 지문 날짜로 찾음) · o.noVid(🎬 줄은 부르는 쪽이 따로 그림) */
  function dayHtml(data, date, o) {
    o = o || {};
    /* 20261207a — 그날 숙제는 NoteStats.hwOn(같은 과제 한 건 · 오늘 안 낸 것은 「마감 전」 · 겸반 반 꼬리표) */
    var NS = global.NoteStats, xs = !o.items && NS && NS.hwOn ? NS.hwOn(data, date).filter(function (x) { return !x.synth; }) : null;
    var its = (o.items || (xs ? xs.map(function (x) { return x.h; }) : itemsOn(data, date))).filter(function (h) { return h && (h.submittedAt || h.title); }), tl = timeline(data, date, its, { detail: true });
    var meta = function (h) { var x = xs && xs.filter(function (y) { return y.h === h; })[0]; return x ? { pend: x.st === 'pend', wait: x.st === 'wait', cls: x.cls } : {}; };
    var vid = o.noVid ? '' : vidHtml(data, date, o.day), wks = weekScoresHtml(data, date);
    if (!tl && !its.length && !vid && !wks) return '<div class="hwd"><p class="hwd-none">이 날은 앱 활동 기록이 없어요</p></div>';
    return '<div class="hwd"><p class="hwd-t num">' + esc(mdw(date)) + (o.day ? ' · DAY ' + o.day : '') + ' 하루 활동</p>' +
      '<p class="hwd-k">📝 그날 제출한 과제</p>' +
      (tl || its.length ? tl + (its.length ? '<div class="hwd-cards">' + its.map(function (h) { var m = meta(h); return itemHtml(h, data, { date: date, day: o.day, detail: true, pend: m.pend, wait: m.wait, cls: m.cls }); }).join('') + '</div>' : '')
        : '<p class="hwd-none">이 날 낸 과제가 없어요</p>') +
      vid + wks + (CTX.code && CTX.rpc && valid(date) ? '<div class="hwd-notes" data-hwd-notes data-day="' + esc(date) + '" hidden></div>' : '') + '</div>';
  }

  /* 💬 내가 남긴 한마디 (20261203e · migration-138 hub_sub_notes) — 그 학생 본인 · 학부모 링크로만 · 그날 내가 쓴 글만(다른 학생 · 질문 표시 · 반 없음)
     스위치(코치룸 「학생 한마디」)가 꺼져 있거나 글이 없으면 칸을 그리지 않는다 */
  var NOTES = {};
  function notesOf(day) {
    var k = CTX.code + '|' + day, code = CTX.code, rpc = CTX.rpc;
    if (!NOTES[k]) NOTES[k] = Promise.resolve().then(function () { return rpc('hub_sub_notes', { p_code: code, p_day: day }); }).then(function (v) { return Array.isArray(v) ? v : []; }, function () { return []; });
    return NOTES[k];
  }
  function noteHtml(n) {
    var t = function (v) { return global.UText ? global.UText.clean(v) : String(v == null ? '' : v).trim(); }, out = '';   /* 학생 글 — 공용 정리(utext.js) */
    if (t(n.msg)) out += '<p class="hwd-note__k">✉️ 선생님께 남긴 말</p><p class="hwd-note__t">' + esc(t(n.msg)) + '</p>';
    if (t(n.sp)) out += '<p class="hwd-note__k">👏 스스로 칭찬</p><p class="hwd-note__t">' + esc(t(n.sp)) + '</p>';
    if (t(n.im)) out += '<p class="hwd-note__k">🌱 다음엔 이렇게</p><p class="hwd-note__t">' + esc(t(n.im)) + '</p>';
    return out ? '<div class="hwd-note">' + (n.cat ? '<span class="hwd-note__c">' + esc(n.cat) + '</span>' : '') + out + '</div>' : '';
  }
  function fillNotes(el) {
    if (!el || el.getAttribute('data-done')) return;
    el.setAttribute('data-done', '1');
    var day = el.getAttribute('data-day');
    if (!CTX.code || !CTX.rpc || !valid(day)) return;
    notesOf(day).then(function (list) {
      var h = list.map(noteHtml).join('');
      if (!h) return;
      el.innerHTML = '<p class="hwd-k">💬 내가 남긴 한마디</p>' + h;
      el.hidden = false;
    });
  }

  /* 제출 사진 · PDF 작은 미리보기 (DAY 상세) — 화면에 보일 때만 그 학생 링크로 그날 것만 받아(sub-view · hub_sub_list) 그 숙제 이름과 같은 것만 · 누르면 크게(SubView 크게 보기) */
  var FILES = {};
  function filesOf(day) {
    if (!FILES[day]) FILES[day] = global.SubView && SubView.hubFetch ? SubView.hubFetch(CTX.code, day, day).then(function (d) { return (d && d.files) || []; }, function () { return []; }) : Promise.resolve([]);
    return FILES[day];
  }
  function fillFiles(el) {
    if (!el || el.getAttribute('data-done')) return;
    el.setAttribute('data-done', '1');
    var day = el.getAttribute('data-day'), title = el.getAttribute('data-title') || '';
    if (!CTX.code || !valid(day)) return;
    el.innerHTML = '<p class="hwd-files__w">제출 사진 불러오는 중…</p>';
    filesOf(day).then(function (all) {
      var same = all.filter(function (f) { return f && String(f.title || '') === title; });
      var list = same.length ? same : all.filter(function (f) { return f; });      /* 이름이 맞는 것이 없으면(예전 기록) 그날 낸 것 모두 */
      if (!el.isConnected) return;
      if (!list.length) { el.innerHTML = ''; el.hidden = true; return; }
      el.setAttribute('data-sv-host', '');
      el._sv = { files: list };
      el.innerHTML = '<p class="hwd-files__t">제출 사진 · PDF <small>' + list.length + '개 · 누르면 크게</small></p><div class="hwd-files__l">' + list.map(function (f, i) {
        return '<button type="button" class="sv-sm hwd-files__b" data-sv-i="' + i + '" aria-label="' + esc((i + 1) + '번째 제출물 크게 보기') + '">' + (SubView.thumbHtml ? SubView.thumbHtml(f, false) : '🖼️') + '</button>';
      }).join('') + '</div>';
    });
  }
  if (global.document && global.MutationObserver && !global.__hwdFiles) {
    global.__hwdFiles = true;
    var io = global.IntersectionObserver ? new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { io.unobserve(x.target); fillFiles(x.target); } }); }, { rootMargin: '120px 0px' }) : null;
    var scan = function () {
      global.document.querySelectorAll('[data-hwd-files]:not([data-seen])').forEach(function (el) { el.setAttribute('data-seen', '1'); if (io) io.observe(el); else fillFiles(el); });
      global.document.querySelectorAll('[data-hwd-notes]:not([data-seen])').forEach(function (el) { el.setAttribute('data-seen', '1'); fillNotes(el); });
    };
    new MutationObserver(function () { scan(); }).observe(global.document.documentElement, { childList: true, subtree: true });
  }

  /* 평균 — from ~ to(지문 날짜) 오답정리 · 지문 장악 { wa:{a,n}, tc:{a,n} } */
  function avg(data, from, to) {
    var w = [], t = [];
    all(data).forEach(function (h) {
      if (!h.submittedAt) return;
      var d = dayOf(h, data);
      if ((from && d < from) || (to && d > to)) return;
      if (waOf(h) != null) w.push(waOf(h));
      if (tcOf(h) != null) t.push(tcOf(h));
    });
    var a = function (v) { return v.length ? { a: Math.round(v.reduce(function (p, q) { return p + q; }, 0) / v.length), n: v.length } : null; };
    return { wa: a(w), tc: a(t) };
  }
  function avgText(av) {
    return [av.wa ? '오답정리 평균 ' + av.wa.a + '점' : '', av.tc ? '지문 장악 평균 ' + av.tc.a + '점' : ''].filter(Boolean).join(' · ');
  }

  /* 이번 달 활동 한눈에 (온라인 기록 탭) — 숙제 제출 · 정시 · 영상 · 필기노트 · 선생님 피드백 · 스스로 쓴 칭찬/발전 · 점수 평균 · 날짜별 추이 · 숙제 카드(최신순) */
  function monthHtml(data, ym, today, mo) {
    var from = ym + '-01', to = ym + '-31', its = all(data).filter(function (h) { var d = dayOf(h, data); return h.submittedAt && d >= from && d <= to; });
    var fb = its.filter(function (h) { return txt(h.fb); }).length;
    /* 20261206b — 숙제 제출 · 정시 제출은 낸 날 기준(같은 날 · 같은 과제 한 번 · 주중만 · NoteStats.monthDays = 달력 「이번 달 인증」과 같은 기준)
       예전에는 숙제 한 건마다 세어(옛 반 기록 · 지금 기록에 같은 과제 · 하루 여러 건) 5일 낸 학생이 「8회」로 보였다 */
    var NS = global.NoteStats, md0 = NS && NS.monthDays ? NS.monthDays(data, ym, today) : null;
    var dn = md0 ? md0.done : its.length, on = md0 ? md0.on : its.filter(function (h) { return !h.late; }).length, unit = md0 ? '일' : '회';
    var self = its.reduce(function (s, h) { return s + (txt(h.sp) ? 1 : 0) + (txt(h.im) ? 1 : 0); }, 0);
    var cal = {}; ((data && data.calendar) || []).forEach(function (c) { if (c && c.order && String(c.date || '').slice(0, 7) === ym && (!today || c.date <= today)) cal[c.order] = c.date; });
    var vids = 0, notes = 0, anyNote = false;
    ((data && data.lectures) || []).forEach(function (l) {
      if (!l || !cal[l.order]) return;
      vids += num(l.videosDone) || 0;
      if (l.na !== undefined) anyNote = true;
      if (kst(l.na)) notes++;
    });
    var av = avg(data, from, to);
    var k = function (v, label) { return '<div><b class="num">' + v + '</b><span>' + esc(label) + '</span></div>'; };
    var mon = (+ym.slice(5, 7)) + '월';
    var html = '<section class="card hwm"><h2 class="card-title">🗂️ ' + esc(mon) + ' 활동 한눈에</h2><div class="hwm-k">' +
      k(dn + unit, '숙제 제출') + k(on + unit, '정시 제출') + k(vids + '편', '🎬 강의 영상 열어 봄') + (anyNote ? k(notes + '회', '필기노트 열어 봄') : '') +
      k(fb + '개', '선생님 피드백') + k(self + '개', '스스로 쓴 칭찬 · 발전') + '</div>';
    if (av.wa || av.tc) {
      var days = {};
      its.forEach(function (h) { var d = dayOf(h, data), x = days[d] || (days[d] = { w: [], t: [] }); if (waOf(h) != null) x.w.push(waOf(h)); if (tcOf(h) != null) x.t.push(tcOf(h)); });
      var mean = function (v) { return v.length ? Math.round(v.reduce(function (p, q) { return p + q; }, 0) / v.length) : null; };
      var keys = Object.keys(days).sort().filter(function (d) { return days[d].w.length || days[d].t.length; });
      html += '<p class="hwm-avg num">' + esc(avgText(av)) + '</p>' +
        (keys.length ? '<div class="hwm-bars" role="img" aria-label="' + esc(mon + ' 날짜별 오답정리 · 지문 장악 점수') + '">' + keys.map(function (d) {
          var w = mean(days[d].w), t = mean(days[d].t);
          return '<span class="hwm-bar" title="' + esc(md(d) + (w != null ? ' 오답정리 ' + w : '') + (t != null ? ' 지문 장악 ' + t : '')) + '">' +
            '<i class="hwm-bar__w" style="height:' + (w == null ? 0 : Math.max(4, w)) + '%"></i><i class="hwm-bar__t" style="height:' + (t == null ? 0 : Math.max(4, t)) + '%"></i><small class="num">' + (+d.slice(8)) + '</small></span>';
        }).join('') + '</div><p class="hwm-lg"><i class="hwm-bar__w"></i>오답정리 <i class="hwm-bar__t"></i>지문 장악</p>' : '');
    }
    html += '</section>';
    if (mo && mo.sumOnly) return html;   /* 현강 과제 탭 — 요약만(숙제 카드 목록은 「날짜별 과제」와 겹침 · 20261227l) */
    /* 20261206d — 카드 목록 한 곳(NoteStats.hwList) · 날짜 내림차순(오늘이 맨 위) · 같은 과제 한 장 · 겸반은 반 꼬리표 · 오늘 마감 전 한 장 · 개수 = 카드 수 */
    var list = NS && NS.hwItems ? NS.hwList(data, ym, today)          /* 20261207a — 숙제 한 건씩(NoteStats.hwItems) 한 곳 */
      : its.slice().sort(function (a, b) { return dayOf(b, data).localeCompare(dayOf(a, data)) || String(b.submittedAt).localeCompare(String(a.submittedAt)); }).map(function (h) { return { h: h, date: dayOf(h, data) }; });
    /* 20261222i — 집계 중인 날(지난 평일 · 마지막으로 받은 날 뒤)은 「MM/DD · 집계 중」 줄 · 날짜 자리에 끼움 · 개수(카드 수)에는 안 셈 */
    var waits = global.SyncPend && SyncPend.monthWait ? SyncPend.monthWait(data, ym, today) : [];
    if (list.length || waits.length) {
      var rows = list.map(function (x, i) { return { d: x.date, h: x.pend ? pendHtml(x) : itemHtml(x.h, data, { fold: true, open: i === 0, date: x.date, cls: x.cls }) }; });
      waits.forEach(function (d) { var k = 0; while (k < rows.length && rows[k].d > d) k++; rows.splice(k, 0, { d: d, h: SyncPend.waitRowHtml(d) }); });
      html += '<section class="card hwm-list"><h2 class="card-title">📝 ' + esc(mon) + ' 숙제 <span class="card-note">최신순 · ' + list.length + '개</span></h2>' +
        rows.map(function (r) { return r.h; }).join('') + '</section>';
    }
    return html;
  }

  /* 오늘 과제 · 마감 전(아직 안 냄) 카드 (20261206d) */
  function pendHtml(x) {
    var day = +x.h.day > 0 ? +x.h.day : 0;
    return '<article class="hwc hwc--pend"><div class="hwc-h"><span class="hwc-d num">' + esc(mdw(x.date)) + (day ? ' · DAY ' + day : '') + '</span>' +
      (x.cls ? '<span class="hwc-tag hwc-tag--cls">' + esc(x.cls) + '</span>' : '') +
      '<span class="hwc-tag hwc-tag--pend">오늘 · 마감 전</span></div><p class="hwc-t">' + esc(titleOf(x.h)) + '</p><p class="hwc-at">오늘 밤 12시까지 내면 정시 제출이에요</p></article>';
  }
  /* 오늘의 지문 카드 아래 — 오늘 낸 숙제가 있으면 점수 줄 + 스스로 칭찬 · 발전 한 줄씩 */
  function todayHtml(items, data) {
    var its = (items || []).filter(function (h) { return h && h.submittedAt; });
    if (!its.length) return '';
    return '<div class="hwc-today">' + its.map(function (h) {
      var bits = scoreBits(h, data);
      return (bits.length ? '<p class="hwc-s num">' + bits.map(function (b) { return '<span' + (/채점 전|기록 없음/.test(b) ? ' class="is-wait"' : '') + '>' + esc(b) + '</span>'; }).join('') + '</p>' : '') +
        (txt(h.sp) ? '<p class="hwc-one"><b>스스로 칭찬</b> ' + esc(txt(h.sp)) + '</p>' : '') +
        (txt(h.im) ? '<p class="hwc-one"><b>발전</b> ' + esc(txt(h.im)) + '</p>' : '');
    }).join('') + '</div>';
  }

  /* 오답정리 · 지문 장악 작은 칩(지문 목록 · 과제 탭 줄 끝) */
  function chipHtml(h) {
    var w = waOf(h), t = tcOf(h);
    if (w == null && t == null) return '';
    return '<span class="hwc-chip num">' + (w != null ? '<i title="오답정리">오 ' + w + '</i>' : '') + (t != null ? '<i title="지문 장악">장 ' + t + '</i>' : '') + '</span>';
  }

  /* [더 보기] — 어디서든 */
  if (global.document && !global.__hwcBound) {
    global.__hwcBound = true;
    global.document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-hwc-more]');
      if (!b) return;
      e.stopPropagation();
      var p = b.previousElementSibling;
      if (!p) return;
      var on = p.classList.toggle('is-open');
      b.textContent = on ? '접기' : '더 보기';
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
    }, true);
  }

  global.HwCard = { setCtx: setCtx, WORDS: WORDS, vidHtml: vidHtml, weekScoresHtml: weekScoresHtml, weekOf: weekOf, fillFiles: fillFiles, fillNotes: fillNotes, noteHtml: noteHtml, partsHtml: partsHtml,
                    itemHtml: itemHtml, dayHtml: dayHtml, timeline: timeline, monthHtml: monthHtml, todayHtml: todayHtml, chipHtml: chipHtml,
                    avg: avg, avgText: avgText, itemsOn: itemsOn, dayOf: dayOf, titleOf: titleOf, scoreBits: scoreBits, kst: kst };
})(typeof window !== 'undefined' ? window : globalThis);

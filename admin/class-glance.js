/* ============================================================
   class-glance.js — 📊 반 한눈에 (20261203e · migration-138 · 강사 · 조교만 · 20261204a 스위치 없앰 — 늘 켜짐 · 되돌리기 git revert)
   반 화면 [📊 반 한눈에] → 큰 창 하나에 그 반의 오늘 · 날짜별 기록 · 분석 · 챙길 학생 · 제출률 일지 · 학생 한마디
     숫자는 기존 계산 그대로 — 날짜 칸 · 제출 · 영상은 AppWeek.compute(러닝노트 · 레포트와 같은 부품) · 이틀 이상 미제출 · 연속 · 구간 위험은 반 현황 요약(online_student_stats)
     새 계산식 없음 · 앱 값과 어긋나지 않게 앱 기록(app_records)만 읽음
   열어 두면 5분마다 새로 고침 · 「○시 ○분 기준」 · 앱 기록이 1시간 넘게 늦으면 「앱 기록 n분 전」
   시연 모드 — 이름은 번호 없는 「학생」 · 인원(n/N · n명 · n건) 대신 비율 · 「있음 · 일부」 · 표는 대표 8줄 + 「…」 · 글씨 크게 (20261204d) / 📸 홍보 캡처는 promo-card.js
   그리다 오류 나면 그 칸만 빠짐 · 오류는 종류만 class_c_err
   ============================================================ */
(function (global) {
  'use strict';
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return global.SB && SB.client; }
  function today() { return global.DDay ? DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function addD(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  /* 20261208f — 올해가 아닌 날짜는 연도까지(2028.8.31) */
  function md(d) { var s = String(d || '').slice(0, 10), y = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 4); if (!d) return ''; return /^\d{4}-/.test(s) && s.slice(0, 4) !== y ? s.slice(0, 4) + '.' + (+s.slice(5, 7)) + '.' + (+s.slice(8, 10)) : (+s.slice(5, 7)) + '/' + (+s.slice(8, 10)); }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function dowOf(d) { return new Date(d + 'T00:00:00Z').getUTCDay(); }
  function kst(iso) { var t = Date.parse(iso || ''); if (!isFinite(t)) return null; var s = new Date(t + 9 * 3600000).toISOString(); return { day: s.slice(0, 10), hm: s.slice(11, 16) }; }
  function pct(a, b) { return b ? Math.round(a / b * 100) : null; }
  function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

  var G = { conf: {}, cls: '', d: null, at: 0, busy: false, err: '', timer: null, el: null, demo: false, alias: {}, log: null, open: {} };
  function note(kind) { var c = sb(); if (c) Promise.resolve(c.rpc('class_c_err', { p_kind: kind })).catch(function () {}); }
  function safe(kind, fn) { try { return fn() || ''; } catch (e) { note(kind); try { console.warn('[반 한눈에] ' + kind, e && e.message); } catch (e2) { /* 그대로 */ } return ''; } }

  /* ---------- 받아 둔 글 · 일지 날 수 (설정 창 상태 줄) ---------- */
  function loadConf() {
    var c = sb();
    if (!c) return Promise.resolve(G.conf);
    return Promise.resolve(c.rpc('class_c_get')).then(function (r) { G.conf = r && !r.error && r.data ? r.data : {}; return G.conf; }, function () { G.conf = {}; return G.conf; });
  }
  function on() { return true; }   /* 반 한눈에 · 일지 · 학생 한마디 · 홍보/시연 — 늘 켜짐 (20261204a · 허브는 스위치 없음 · 되돌리기 git revert) */
  function btnHtml(cls) { return on('glance') ? '<button type="button" class="btn btn--sm" data-cg-open="' + esc(cls) + '">📊 반 한눈에</button>' : ''; }

  /* ---------- 시연 모드 (20261204d) — 이름 · 인원이 드러나지 않게
     이름은 번호 없는 「학생」 · 분자/분모 · 「n명」 · 「n건」 대신 비율(%)이나 「있음 · 일부」 · 줄 수로 셀 수 없게 대표 몇 줄만 + 「…」
     평소 화면(원장 · 조교)은 그대로 실제 인원 ---------- */
  var DEMO_ROWS = 8;
  function nameOf(s) { return G.demo ? '학생' : (s.name || ''); }
  /* 230 — 이름 + 사진 동그라미 (데모에서는 사진도 숨김 · 첫 글자만) */
  function nmHtml(s) { return Profile.nameHtml({ id: G.demo ? '' : s.id, name: nameOf(s) }, { narrow: true }); }
  function some(list) { return list.length ? '<span class="cg-some">있음 · 일부</span>' : '<span class="muted-note">없어요</span>'; }
  function more(n, cols) { return n > 0 ? '<tr class="cg-more" aria-hidden="true"><td colspan="' + cols + '">…</td></tr>' : ''; }

  /* ---------- 기간 ---------- */
  function period() {
    var d = G.d || {}, m = d.meta || {}, t = today(), ended = !!(global.OnlineEnded && OnlineEnded.isEnded(G.cls));
    var open = m.open || d.first_lesson || '', close = m.close || d.end_on || '';
    /* 20261204f — 월별 마라톤 기간 규칙(이름에 「N월」 → 그 달 1일 ~ 말일 · 서버 143 과 같은 OnlineRun.span) · 시즌 반은 앱 날짜 그대로 */
    if (d.kind === 'online' && m.open && global.OnlineRun && OnlineRun.span) {
      var sp = OnlineRun.span(OnlineRun.monthOfName(m.title) || OnlineRun.monthOfName(G.cls), m.open, m.close);
      if (sp.open) { open = sp.open; close = sp.close || close; }
    }
    if (!open) { var st = (d.students || []).map(function (s) { return s.start_on; }).filter(Boolean).sort(); open = st[0] || addD(t, -29); }
    var to = close && close < t ? close : t, from = open > addD(to, -61) ? open : addD(to, -61);
    return { open: open, close: close, from: from, to: to, ended: ended };
  }
  function weeks(t) { var w = dowOf(t), mon = addD(t, -((w + 6) % 7)); return { mon: mon, prevMon: addD(mon, -7) }; }

  /* ---------- 계산 — AppWeek 그대로 ---------- */
  /* AppWeek.compute 는 한 번에 31일까지 — 길면 31일씩 나눠 이어 붙임(날짜 칸 · 제출 수만 · 값은 그대로) */
  /* 집계 중 (20261222h · sync-pend.js) — 받은 날(s.fetched) 뒤 · 오늘 앞 평일의 안 낸 칸은 「집계 중」(세지 않음) · 같은 data 는 한 번만 */
  function dataOf(s) {
    var d = s.data || {};
    if (global.AppCls && !s._bound && !(G.d && G.d.kind === 'online')) d = AppCls.view(d);   /* 셈 반(특강 아닌 반) 기록만 — AppCls 한 곳 (20261229h) · 온라인 반은 그대로 */
    /* 그 반 기준 (평일 수업 현강 반 = 토요일 과제일 · 수업일 쉬는 날 — 판단은 AppWeek 한 곳 · 20261229e) · 학생마다 한 번만 붙임 */
    if (global.AppWeek && AppWeek.bind && !s._bound) { s.data = d = AppWeek.bind(Object.assign({}, d), function () { var sc = global.Store && Store.schedOf ? Store.schedOf(G.cls) : null; return sc && sc.dow != null ? { dow: sc.dow, hw: sc.hw || null } : null; }); s._bound = 1; }
    return s.fetched && global.SyncPend ? SyncPend.mark(d, s.fetched, today()) : d;
  }
  function stuW(s, from, to) {
    /* 온라인 반 — 반 기간 밖(12월 반의 11/30 처럼 미리 열린 날 · 끝난 뒤)은 세지 않음 · 기록은 그대로 (20261204f) */
    var P0 = G.d && G.d.kind === 'online' && G.d.meta && G.d.meta.open ? period() : null;
    if (P0 && from < P0.open) from = P0.open;
    if (P0 && P0.close && to > P0.close) to = P0.close;
    if (!global.AppWeek || to < from) return null;
    var out = null;
    for (var a = from; a <= to; a = addD(a, 31)) {
      var b = addD(a, 30) < to ? addD(a, 30) : to, w = AppWeek.compute(dataOf(s), a, b, today());
      if (!w) return out;
      if (!out) { out = w; continue; }
      out = { from: out.from, to: w.to, days: out.days.concat(w.days), hwDone: out.hwDone + w.hwDone, hwOnTime: out.hwOnTime + w.hwOnTime, hwDays: out.hwDays + w.hwDays,
              lecDone: out.lecDone + w.lecDone, lecDays: out.lecDays + w.lecDays, wa: out.wa, tc: out.tc };
    }
    return out;
  }
  function todayRow() {
    var t = today(), out = { n: 0, done: 0, on: 0, late: 0, vn: 0, vd: 0, miss: [] };
    (G.d.students || []).forEach(function (s) {
      var w = stuW(s, t, t), x = w && w.days[0];
      if (!x || x.weekend || x.hw === 'off' || x.hw === 'new' || x.hw === 'exempt' || x.hw === 'wait') return;
      out.n++;
      if (x.hw === 'onTime') { out.done++; out.on++; } else if (x.hw === 'late') { out.done++; out.late++; } else out.miss.push(s);
      if (x.lec === 'done' || x.lec === 'today' || x.lec === 'todo') { out.vn++; if (x.lec === 'done') out.vd++; }
    });
    return out;
  }
  function weekRate(from, to) {
    var d = 0, n = 0;
    if (to < from) return null;
    (G.d.students || []).forEach(function (s) { var w = stuW(s, from, to); if (w) { d += w.hwDone; n += w.hwDays; } });
    return pct(d, n);
  }
  function miss2() {
    return (G.d.students || []).filter(function (s) {
      if (s.stat && s.stat.calc_day === today()) return (s.stat.miss_run || 0) >= 2;
      var w = stuW(s, addD(today(), -14), addD(today(), -1));
      if (!w) return false;
      var run = 0;
      for (var i = w.days.length - 1; i >= 0; i--) { var x = w.days[i]; if (x.weekend || x.hw === 'off' || x.hw === 'exempt' || x.hw === 'new' || x.hw === 'wait') continue; if (x.hw === 'none') run++; else break; }
      return run >= 2;
    });
  }

  /* ---------- 칸 그리기 ---------- */
  function headHtml(P) {
    var d = G.d, t = today(), fetched = (d.students || []).map(function (s) { return Date.parse(s.fetched || ''); }).filter(isFinite).sort()[0];
    var late = fetched && Date.now() - fetched > 3600000 ? Math.round((Date.now() - fetched) / 60000) : 0, at = kst(new Date(G.at).toISOString());
    var nday = P.open && P.open <= t ? daysBetween(P.open, P.ended ? P.close : t) + 1 : null;
    var dd = P.close && P.close >= t ? daysBetween(t, P.close) : null, sec = '';
    if (P.open && P.close && !P.ended) { var tot = daysBetween(P.open, P.close) + 1, k = daysBetween(P.open, t) + 1, bs = Math.floor(tot / 3); sec = k <= bs ? '1구간' : k <= bs * 2 ? '2구간' : '3구간'; }
    return '<div class="cg-head"><h2 class="cg-title">📊 ' + esc(G.cls) + '</h2>' +
      '<p class="cg-sub">' + [nday ? '마라톤 ' + nday + '일째' : '', P.ended ? '종강 · ' + md(P.open) + '~' + md(P.close) : dd != null ? '종강까지 D-' + dd : '', sec ? '지금 ' + sec : '']
        .filter(Boolean).map(esc).join(' · ') + '</p>' +
      '<p class="cg-at muted-note">' + esc((at ? at.hm.replace(':', '시 ') + '분 기준' : '')) + (late ? ' · <b class="cg-late">앱 기록 ' + late + '분 전</b>' : '') + ' · 5분마다 새로 고침</p>' +
      '<div class="cg-tools"><button type="button" class="btn btn--sm" data-cg-reload>지금 새로 고침</button>' +
        (on('promo') ? '<label class="chk-inline"><input type="checkbox" data-cg-demo' + (G.demo ? ' checked' : '') + '> 시연 모드(이름 · 인원 가림 · 글씨 크게)</label><button type="button" class="btn btn--sm" data-cg-promo>📸 홍보 캡처</button>' : '') +
        '<button type="button" class="btn btn--sm btn--ghost" data-cg-close>닫기</button></div></div>';
  }
  function cardsHtml(P) {
    if (P.ended) {
      var x = global.OnlineEnded && OnlineEnded._state ? (OnlineEnded._state().by[G.cls] || {}) : {}, s = x.summary || {};
      return '<div class="cg-cards"><div class="cg-card"><b>최종 평균 제출률</b><span class="num">' + (s.avg == null ? '—' : s.avg + '%') + '</span></div>' +
        '<div class="cg-card"><b>완주</b><span class="num">' + (!s.finish_known ? '—' : G.demo ? pct(s.finish, s.finish_known) + '%' : s.finish + '/' + s.finish_known + '명') + '</span></div>' +
        '<div class="cg-card"><b>정시</b><span class="num">' + (s.on_rate == null ? '—' : s.on_rate + '%') + '</span></div>' +
        '<div class="cg-card"><b>' + (x.final_at ? '최종본' : '최종본 전') + '</b><span>' + esc(x.final_at ? md(kst(x.final_at).day) : x.freeze_on ? md(x.freeze_on) + ' 예정' : '') + '</span></div></div>';
    }
    var r = todayRow(), t = today(), wk = weeks(t), y = addD(t, -1);
    var thisW = weekRate(wk.mon, y), lastW = weekRate(wk.prevMon, addD(y, -7)), m2 = miss2();
    G.m2 = m2;
    var arrow = thisW != null && lastW != null ? (thisW > lastW ? ' <small class="cg-up">▲' + (thisW - lastW) + '</small>' : thisW < lastW ? ' <small class="cg-down">▼' + (lastW - thisW) + '</small>' : ' <small>=</small>') : '';
    if (G.demo) {
      /* 시연 — 숫자는 비율만 · 오늘 과제는 마감(밤 12시) 전이라 「진행 중」 · 미제출은 있음/없음만 */
      return '<div class="cg-cards">' +
        '<div class="cg-card"><b>오늘 과제</b><span class="cg-big">' + (r.n ? '진행 중' : '숙제 없는 날') + '</span><small>' + (r.n ? '마감 전 · 밤 12시까지' : '') + '</small></div>' +
        '<div class="cg-card"><b>오늘 영상 시청</b><span class="num">' + (r.vn ? pct(r.vd, r.vn) + '%' : '—') + '</span><small>앱에서 영상을 연 기록</small></div>' +
        '<div class="cg-card"><b>이번 주 제출률</b><span class="num">' + (thisW == null ? '—' : thisW + '%') + arrow + '</span><small>월 ~ 어제</small></div>' +
        '<div class="cg-card"><b>챙길 학생</b><span class="cg-big">' + (m2.length ? '있음' : '없음') + '</span><small>이틀 이상 미제출</small></div></div>';
    }
    return '<div class="cg-cards">' +
      '<div class="cg-card"><b>오늘 과제 제출</b><span class="num">' + r.done + '/' + r.n + '</span><small>정시 ' + r.on + ' · 늦게 ' + r.late + '</small></div>' +
      '<div class="cg-card"><b>오늘 영상 시청</b><span class="num">' + r.vd + '/' + r.vn + '</span><small>앱에서 영상을 연 기록</small></div>' +
      '<div class="cg-card"><b>이번 주 제출률</b><span class="num">' + (thisW == null ? '—' : thisW + '%') + arrow + '</span><small>월 ~ 어제 · 지난주 같은 요일까지 ' + (lastW == null ? '—' : lastW + '%') + '</small></div>' +
      '<button type="button" class="cg-card cg-card--btn" data-cg-m2><b>이틀 이상 미제출</b><span class="num">' + m2.length + '명</span><small>누르면 명단</small></button></div>' +
      (G.open.m2 ? '<div class="cg-m2">' + (m2.length ? m2.map(function (s) { return '<button type="button" class="ot-nm" data-cs-open="' + esc(s.id) + '">' + nmHtml(s) + '</button>'; }).join(' ') : '없어요') +
        (m2.length && global.OnlineToday && OnlineToday.pickCls ? ' <button type="button" class="btn btn--sm" data-cg-cheer>응원 문자 화면 열기</button>' : '') + '</div>' : '');
  }
  var HW = { onTime: '●', late: '△', none: '✕', today: '대기', exempt: '면', wait: '집계 중' }   /* 대기 = 오늘 마감(밤 12시) 전 · 아직 · 제출 수에 안 셈 (20261204d) */, LEC = { done: '✓', todo: '✕', today: '', wait: '' };   /* 집계 중 = 앱 기록을 아직 받지 못한 날 · 제출 수에 안 셈 (sync-pend.js · 20261222h) */
  function gridHtml(P) {
    var t = today(), days = [], rows = (G.d.students || []).slice(), cut = 0;
    if (G.demo && rows.length > DEMO_ROWS) { cut = rows.length - DEMO_ROWS; rows = rows.slice(0, DEMO_ROWS); }   /* 시연 — 대표 몇 줄만 · 나머지는 「…」 */
    for (var d = P.from; d <= P.to && days.length < 62; d = addD(d, 1)) days.push(d);   /* 월 ~ 일 모든 날 (20261229f · 수업일 「수업」 · 과제 없는 주말 「어휘」 · 숫자 그대로) */
    var sc = G.cls && Store.schedOf ? Store.schedOf(G.cls) : null;
    var W = {};
    rows.forEach(function (s) { W[s.id] = stuW(s, P.from, P.to); });
    return '<section class="cg-sec"><h3 class="cg-h">학생 × 날짜 <small class="muted-note">📝 과제 ● 정시 △ 늦게 ✕ 미제출 · 대기 오늘 마감 전 · 집계 중 앱 기록 받기 전 · 수업 = 현강 수업일 · 어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날 · 🎬 영상 ✓ 시청 ✕ 미시청 · ' + esc(md(P.from) + '~' + md(P.to)) + '</small></h3>' +
      '<div class="cg-gridwrap"><table class="cg-grid"><thead><tr><th class="cg-nmcol">이름</th>' + days.map(function (d) { return '<th class="' + (d === t ? 'is-today' : '') + (dowOf(d) % 6 ? '' : ' cg-th--we') + '"><span class="num">' + (+d.slice(8)) + '</span><small>' + DOW[dowOf(d)] + '</small></th>'; }).join('') + '<th>제출</th></tr></thead><tbody>' +
      rows.map(function (s) {
        var w = W[s.id];
        if (!w) return '';
        var lessonAt = sc && global.DayCell ? DayCell.lessonFn(sc, function (mon) { var r = global.Attend && Attend.rowOf ? Attend.rowOf(mon, s.id) : null; return r ? r.s : ''; }) : null;
        return '<tr><th class="cg-nmcol"><button type="button" class="ot-nm" data-cs-open="' + esc(s.id) + '">' + nmHtml(s) + '</button></th>' +
          w.days.map(function (x) {
            var les = (x.weekend || x.rest) && lessonAt ? lessonAt(x.date) : null;
            if (les || x.weekend || x.rest) {
              /* 앱 달력 따라 (20261229g) — 강 번호 있는 주말 「어휘」(냈으면 ✓) · 강 번호 0 · 달력에 없는 날 「복습」 · 숫자 그대로 */
              var o = DayCell.off({ lesson: les, date: x.date, weekend: !!x.weekend, ord: DayCell.ordOf(dataOf(s)), doneF: DayCell.doneOf(dataOf(s)), done: x.hw === 'wkDone' });
              return '<td class="cg-x cg-x--' + o.k + '" title="' + esc(o.tip) + '">' + esc(o.t) + (o.sub ? '<b>' + esc(o.sub) + '</b>' : '') + '</td>';
            }
            if (x.hw === 'new') return '<td class="cg-off"></td>';
            return '<td class="cg-c cg-h--' + x.hw + '"' + (x.hw === 'wait' ? ' title="집계 중 — 앱 기록을 아직 받지 못한 날"' : '') + '><i class="cg-hw">' + (HW[x.hw] || '') + (x.tw && global.SyncPend ? SyncPend.todaySub() : '') + '</i><i class="cg-lec cg-l--' + x.lec + '">' + (LEC[x.lec] || '') + '</i></td>';
          }).join('') + '<td class="num">' + w.hwDone + '/' + w.hwDays + '</td></tr>';
      }).join('') + more(cut, days.length + 2) + '</tbody></table></div></section>';
  }
  function todaySubsHtml() {
    var t = today(), list = [];
    (G.d.students || []).forEach(function (s) {
      ((s.data && s.data.history) || []).forEach(function (h) { var k = kst(h.submittedAt); if (k && k.day === t) list.push({ s: s, h: h, hm: k.hm }); });
    });
    list.sort(function (a, b) { return a.hm < b.hm ? -1 : 1; });
    var cut = G.demo && list.length > 5 ? list.length - 5 : 0;       /* 시연 — 몇 건인지 셀 수 없게 앞 5건만 + 「…」 */
    if (cut) list = list.slice(0, 5);
    return '<section class="cg-sec"><h3 class="cg-h">오늘 들어온 제출 <small class="muted-note">' + (G.demo ? '' : list.length + '건 · ') + '시간순</small></h3>' +
      (list.length ? '<ul class="cg-subs">' + list.map(function (x) {
        var c = x.h.total ? ' · 정답 ' + (x.h.correct || 0) + '/' + x.h.total : '';
        return '<li><span class="num">' + esc(x.hm) + '</span> <button type="button" class="ot-nm" data-cs-open="' + esc(x.s.id) + '">' + nmHtml(x.s) + '</button> 제출' + esc(c) +
          ' <span class="cg-thumbs" data-cg-thumbs="' + esc(x.s.id) + '"></span></li>';
      }).join('') + (cut ? '<li class="cg-more" aria-hidden="true">…</li>' : '') + '</ul>' : '<p class="muted-note">아직 없어요</p>') + '</section>';
  }
  function fillThumbs() {
    var c = sb(), host = G.el;
    if (!c || !c.functions || !host || !global.SubView) return;
    c.functions.invoke('sub-view', { body: { action: 'class', class: G.cls, day: today() } }).then(function (r) {
      var by = {};
      (((r && r.data) || {}).students || []).forEach(function (s) { by[s.sid] = s.files || []; });
      Array.prototype.forEach.call(host.querySelectorAll('[data-cg-thumbs]'), function (el) {
        var f = (by[el.getAttribute('data-cg-thumbs')] || []).slice(0, 3);
        el.innerHTML = f.map(function (x) { return '<span class="cg-th">' + SubView.thumbHtml(x) + '</span>'; }).join('');
        el._files = f;
      });
    }, function () {});
  }
  function analysisHtml(P) {
    var t = today(), wk = weeks(t), parts = {}, titles = {}, wa = [], tc = [], lv = {}, st = [];
    (G.d.students || []).forEach(function (s) {
      ((s.data && s.data.history) || []).forEach(function (h) {
        var k = kst(h.submittedAt);
        if (!k || k.day < wk.mon || k.day > t) return;
        var r = h.correctRate != null ? Number(h.correctRate) : h.total ? (h.correct || 0) / h.total * 100 : null;
        if (r == null || !isFinite(r)) return;
        var p = AppWeek.partOf ? AppWeek.partOf(h.title) : null, key = p ? p.part : '기타';
        (parts[key] = parts[key] || []).push(r);
        var tt = AppWeek.cleanTitle ? AppWeek.cleanTitle(h.title) : h.title;
        (titles[tt] = titles[tt] || []).push(r);
      });
      var w = stuW(s, wk.mon, t);
      if (w && w.wa != null) wa.push(w.wa);
      if (w && w.tc != null) tc.push(w.tc);
      if (global.Game && Game.compute && Game.levelOf) { try { var g = Game.compute((dataOf(s), s.data || {}), { today: t }); var L = Game.levelOf(g.xp || 0); lv[L.name] = (lv[L.name] || 0) + 1; } catch (e) { /* 그 학생만 뺌 */ } }
      if (s.stat && s.stat.streak) st.push({ s: s, n: s.stat.streak });
    });
    var avg = function (a) { return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length) : null; };
    var pk = Object.keys(parts).map(function (k) { return { k: k, v: avg(parts[k]), n: parts[k].length }; }).sort(function (a, b) { return a.v - b.v; });
    var worst = Object.keys(titles).map(function (k) { return { k: k, v: avg(titles[k]), n: titles[k].length }; }).filter(function (x) { return x.n >= 2; }).sort(function (a, b) { return a.v - b.v; }).slice(0, 3);
    st.sort(function (a, b) { return b.n - a.n; });
    var D = G.demo, cnt = function (n, u) { return D ? '' : ' <small>(' + n + u + ')</small>'; };   /* 시연 — 건수 · 인원은 빼고 비율만 */
    var lvN = Object.keys(lv).reduce(function (a, k) { return a + lv[k]; }, 0);
    return '<section class="cg-sec"><h3 class="cg-h">반 분석 <small class="muted-note">이번 주(월 ~ 오늘) 낸 과제</small></h3><div class="cg-ana">' +
      '<div><b>파트별 평균 정답률</b>' + (pk.length ? '<ul>' + pk.map(function (x) { return '<li>' + esc(x.k) + ' <span class="num">' + x.v + '%</span>' + cnt(x.n, '건') + '</li>'; }).join('') + '</ul>' : '<p class="muted-note">아직 없어요</p>') + '</div>' +
      '<div><b>많이 틀린 지문</b>' + (worst.length ? '<ul>' + worst.map(function (x) { return '<li>' + esc(x.k) + ' <span class="num">' + x.v + '%</span>' + cnt(x.n, '명') + '</li>'; }).join('') + '</ul>' : '<p class="muted-note">' + (D ? '아직 없어요' : '2명 넘게 낸 지문이 아직 없어요') + '</p>') + '</div>' +
      '<div><b>오답정리 · 지문 장악 평균</b><p class="num">' + (avg(wa) == null ? '—' : avg(wa) + '점') + ' · ' + (avg(tc) == null ? '—' : avg(tc) + '점') + '</p></div>' +
      '<div><b>레벨 분포</b>' + (Object.keys(lv).length ? '<ul>' + Object.keys(lv).map(function (k) { return '<li>' + esc(k) + ' <span class="num">' + (D ? pct(lv[k], lvN) + '%' : lv[k] + '명') + '</span></li>'; }).join('') + '</ul>' : '<p class="muted-note">—</p>') + '</div>' +
      '<div><b>연속 기록 상위</b>' + (st.length ? '<ul>' + st.slice(0, 5).map(function (x) { return '<li><button type="button" class="ot-nm" data-cs-open="' + esc(x.s.id) + '">' + nmHtml(x.s) + '</button> <span class="num">' + x.n + '일</span></li>'; }).join('') + '</ul>' : '<p class="muted-note">—</p>') + '</div>' +
      '</div></section>';
  }
  function careHtml() {
    var risk = [], brk = [], t = today();
    (G.d.students || []).forEach(function (s) {
      if (s.stat && s.stat.risk) risk.push(s);
      if (s.stat && (s.stat.streak || 0) >= 3 && s.stat.today === 'today' && s.stat.calc_day === t) brk.push(s);
    });
    var nm = function (a) { if (G.demo) return some(a); return a.length ? a.map(function (s) { return '<button type="button" class="ot-nm" data-cs-open="' + esc(s.id) + '">' + nmHtml(s) + '</button>'; }).join(' ') : '<span class="muted-note">없어요</span>'; };
    /* 구간 환급 위험은 인강(온라인 반)만 — 현강 반은 환급 · 구간 없음 (20261229h) */
    return '<section class="cg-sec"><h3 class="cg-h">챙길 학생</h3>' + (G.d && G.d.kind === 'online' ? '<p><b>구간 환급 위험</b> ' + nm(risk) + '</p>' : '') + '<p><b>연속 끊길 위기</b> <small class="muted-note">(3일 넘게 이어 왔는데 오늘 아직)</small> ' + nm(brk) + '</p></section>';
  }

  /* ---------- 📈 제출률 일지 ---------- */
  function loadLog() {
    var c = sb(), P = period();
    if (!c || !on('daylog')) return;
    Promise.resolve(c.rpc('class_day_log_get', { p_class: G.cls, p_from: P.open && P.open > addD(today(), -400) ? P.open : addD(today(), -60), p_to: today() })).then(function (r) {
      G.log = r && !r.error && Array.isArray(r.data) ? r.data : [];
      var el = G.el && G.el.querySelector('[data-cg-log]');
      if (el) el.innerHTML = safe('ui_daylog', logInner);
    }, function () {});
  }
  function logInner() {
    var L = (G.log || []).slice(-30);
    if (!L.length) return '<p class="muted-note">아직 저장된 일지가 없어요 · 매일 밤 12시 마감 직후 그날 숫자를 한 줄씩 저장해요</p>';
    var by = {}; (G.log || []).forEach(function (x) { by[x.day] = x; });
    var last = L[L.length - 1], w1 = by[addD(last.day, -7)], m1 = by[addD(last.day, -28)];
    var cmp = function (a, b) { return b && a.rate != null && b.rate != null ? (a.rate > b.rate ? '▲' + (a.rate - b.rate) : a.rate < b.rate ? '▼' + (b.rate - a.rate) : '=') : '—'; };
    /* 시연 — 날짜별 표(제출 n/n · 미제출 수 · 글 n/n)는 빼고 비율 막대 · % 만 */
    var tbl = G.demo ? '' : '<details><summary>표로 보기 (반 기간 전체 ' + (G.log || []).length + '일)</summary><table class="ot-table cg-logt"><thead><tr><th>날짜</th><th>제출</th><th>정시</th><th>늦게</th><th>미제출</th><th>영상 시청</th><th>제출률</th><th>학생 글</th></tr></thead><tbody>' +
      (G.log || []).slice().reverse().map(function (x) {
        return '<tr><td>' + esc(md(x.day)) + '(' + DOW[dowOf(x.day)] + ')' + (x.late_made ? ' <small title="처음 시작할 때 한 번 채운 날">*</small>' : '') + '</td><td class="num">' + x.done + '/' + x.n + '</td><td class="num">' + x.ontime + '</td><td class="num">' + x.late + '</td><td class="num">' + x.miss + '</td>' +
          '<td class="num">' + x.vid_done + '/' + x.vid_n + '</td><td class="num">' + (x.rate == null ? '—' : x.rate + '%') + '</td><td class="num">' + x.note_w + '/' + x.note_sub + '</td></tr>';
      }).join('') + '</tbody></table><p class="muted-note">* 표시는 처음 시작할 때 지난 30일을 한 번 채운 날 · 그 밖의 날은 그날 밤 확정본(다시 계산하지 않음)</p></details>';
    return '<div class="cg-bars" role="img" aria-label="날짜별 제출률">' + L.map(function (x) {
        return '<span class="cg-bar" title="' + esc(md(x.day) + ' ' + (x.rate == null ? '' : x.rate + '%')) + '"><i style="height:' + (x.rate || 0) + '%"></i><small>' + (+x.day.slice(8)) + '</small></span>';
      }).join('') + '</div>' +
      '<p class="muted-note">' + esc(md(last.day)) + '(' + DOW[dowOf(last.day)] + ') ' + (last.rate == null ? '—' : last.rate + '%') + ' · 지난주 같은 요일 대비 ' + cmp(last, w1) + ' · 4주 전 같은 요일 대비 ' + cmp(last, m1) + '</p>' + tbl;
  }

  /* ---------- 창 ---------- */
  function paint() {
    if (!G.el) return;
    if (G.busy && !G.d) { G.el.innerHTML = '<div class="cg"><p class="muted-note">불러오는 중…</p></div>'; return; }
    if (G.err) { G.el.innerHTML = '<div class="cg"><p class="muted-note">' + esc(G.err) + '</p><button type="button" class="btn btn--sm" data-cg-reload>다시 불러오기</button> <button type="button" class="btn btn--sm btn--ghost" data-cg-close>닫기</button></div>'; return; }
    if (!G.d) return;
    var P = period();
    G.el.classList.toggle('cg-demo', !!G.demo);
    G.el.innerHTML = '<div class="cg">' + safe('ui_glance', function () { return headHtml(P); }) +
      safe('ui_glance', function () { return cardsHtml(P); }) +
      safe('ui_glance', function () { return gridHtml(P); }) +
      (P.ended ? '' : safe('ui_glance', todaySubsHtml)) +
      safe('ui_glance', function () { return analysisHtml(P); }) +
      (P.ended ? '' : safe('ui_glance', careHtml)) +
      (on('daylog') ? '<section class="cg-sec"><h3 class="cg-h">📈 제출률 일지</h3><div data-cg-log>' + (G.log ? safe('ui_daylog', logInner) : '<p class="muted-note">불러오는 중…</p>') + '</div></section>' : '') +
      (on('notes') && global.StudentNotes ? '<section class="cg-sec"><h3 class="cg-h">💬 학생 한마디</h3><div data-cg-notes></div></section>' : '') +
      '</div>';
    if (!P.ended) fillThumbs();
    var nh = G.el.querySelector('[data-cg-notes]');
    if (nh) safe('ui_notes', function () { StudentNotes.mount(nh, G.cls, { demo: G.demo }); });
  }
  function load() {
    var c = sb();
    if (!c || !G.cls) return;
    G.busy = true; G.err = '';
    paint();
    Promise.resolve(c.rpc('class_glance_data', { p_class: G.cls })).then(function (r) {
      G.busy = false; G.at = Date.now();
      if (!r || r.error) { G.err = r && r.error && /Could not find the function|does not exist|schema cache/i.test(r.error.message) ? 'migration-138 SQL 을 먼저 실행해 주세요' : '불러오지 못했어요'; paint(); return; }
      if (r.data && r.data.off) { G.err = 'migration-139 SQL 을 먼저 실행해 주세요'; paint(); return; }
      G.d = r.data; paint(); loadLog();
    }, function () { G.busy = false; G.err = '불러오지 못했어요'; paint(); });
  }
  function open(cls) {
    G.cls = cls; G.d = null; G.log = null; G.open = {}; G.alias = {};
    if (!G.el) {
      G.el = document.createElement('dialog');
      G.el.className = 'modal cg-dlg';
      G.el.setAttribute('aria-label', '반 한눈에');
      document.body.appendChild(G.el);
      G.el.addEventListener('click', click);
    }
    G.shown = true;
    if (global.Layer && Layer.show) Layer.show(G.el, { onClose: function () { G.shown = false; stop(); } });
    else G.el.setAttribute('open', '');
    load();
    stop(); G.timer = setInterval(function () { if (G.shown) load(); else stop(); }, 300000);
  }
  function stop() { if (G.timer) { clearInterval(G.timer); G.timer = null; } }
  function close() {
    stop(); G.shown = false;
    if (!G.el) return;
    if (global.Layer && Layer.hide) Layer.hide(G.el); else G.el.removeAttribute('open');
  }
  function click(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-cg-close]')) { close(); return; }
    if (t.closest('[data-cg-reload]')) { load(); return; }
    if (t.closest('[data-cg-m2]')) { G.open.m2 = !G.open.m2; paint(); return; }
    if (t.closest('[data-cg-cheer]')) { var n = G.cls; close(); if (global.OnlineToday && OnlineToday.pickCls) OnlineToday.pickCls(n); return; }
    if (t.closest('[data-cg-promo]')) { if (global.PromoCard) safe('ui_promo', function () { PromoCard.open({ cls: G.cls, d: G.d, period: period(), log: G.log }); }); return; }
    var th = t.closest('.cg-th');
    if (th && global.SubView) { var host = th.parentNode; if (host && host._files) SubView.lbOpen(host._files.map(function (f) { return { f: f }; }), Array.prototype.indexOf.call(host.children, th)); }
  }
  document.addEventListener('change', function (e) {
    if (e.target && e.target.matches && e.target.matches('[data-cg-demo]')) { G.demo = !!e.target.checked; G.alias = {}; safe('ui_demo', function () { paint(); }); }
  });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-cg-open]');
    if (b) { e.preventDefault(); open(b.getAttribute('data-cg-open')); }
  });

  /* ---------- 설정 창 (받아 둔 학생 글 · 일지 날 수 · 최근 7일 기록 — 20261204a 스위치 없앰) ---------- */
  var LOG_K = { notes_run: '학생 한마디 받기', notes_saved: '받은 글', notes_noapi: '리플릿 연결 전', notes_fail: '받기 실패', notes_err: '받기 오류', daylog_made: '일지 저장(반)', daylog_fill: '지난 30일 채움(반)', daylog_err: '일지 오류',
    ui_glance: '화면 오류 · 반 한눈에', ui_daylog: '화면 오류 · 일지', ui_notes: '화면 오류 · 한마디', ui_promo: '화면 오류 · 홍보', ui_demo: '화면 오류 · 시연', ui_png: '화면 오류 · PNG' };
  function setPaint() {
    var st = document.querySelector('#ccState');
    if (!st) return;
    st.textContent = G.conf.notes_n != null ? '받아 둔 학생 글 ' + G.conf.notes_n + '건 · 제출률 일지 ' + (G.conf.log_days || 0) + '일' : '';
  }
  function setLoad() {
    var c = sb(), lg = document.querySelector('#ccLog');
    if (!document.querySelector('#ccState')) return;
    loadConf().then(setPaint);
    if (c && lg) Promise.resolve(c.rpc('online_final_log7')).then(function (r) {
      var rows = (r && !r.error && Array.isArray(r.data) ? r.data : []).filter(function (x) { return LOG_K[x.kind]; });
      lg.innerHTML = rows.length ? '<table class="an-log"><tbody>' + rows.map(function (x) { return '<tr><td>' + esc(md(x.day)) + '</td><td>' + esc(LOG_K[x.kind]) + '</td><td class="num">' + esc(x.n) + '</td></tr>'; }).join('') + '</tbody></table>' : '기록 없음';
    }, function () { lg.textContent = '불러오지 못했어요'; });
  }
  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;
    if (e.target.closest('#tdSettingsBtn')) setTimeout(setLoad, 0);
    else if (e.target.closest('[data-cg-ydnew]')) paintYday();
  });

  /* ---------- 「어제의 학생 한마디」 — 오늘 화면 맨 위(#tdBody 바로 위 · 화면 안에서만) ---------- */
  function paintYday() {
    var body = document.getElementById('tdBody');
    if (!body || !body.parentNode) return;
    var host = document.getElementById('snYday');
    if (!on('notes') || !global.StudentNotes) { if (host) host.innerHTML = ''; return; }
    if (!host) { host = document.createElement('div'); host.id = 'snYday'; body.parentNode.insertBefore(host, body); }
    try { StudentNotes.yday(host); } catch (e) { note('ui_notes'); }
  }
  function boot() {
    if (!global.SB || !SB.getSession) return;
    SB.getSession().then(function (s) { if (s) paintYday(); }, function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 2500); });
  else setTimeout(boot, 2500);

  global.ClassGlance = { loadConf: loadConf, setLoad: setLoad, paintYday: paintYday, on: on, btnHtml: btnHtml, open: open, close: close, _state: function () { return G; }, _nameOf: nameOf, _todayRow: todayRow, _miss2: miss2 };
})(window);

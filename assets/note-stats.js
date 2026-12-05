/* ============================================================
   note-stats.js — 러닝노트 여러 화면에 같이 나오는 값 한 곳 (20261205a)

   반 이름 · 마라톤 N일째 · 연속 · 배지 수 · 정답률(기간 이름 붙여) · 낸 날 · 누적 제출 · 지난 달 풀이 흔적 이름
   홈 학생 카드 · 바로가기 · 달력 · 기록 · 분석 · 배지 탭 · 학생용 · 학부모용이 모두 여기 함수를 쓴다
   (문자에 나오는 것은 「n월 풀이 흔적 보기」의 달 하나 — 서버 _class_month(지금 반 이름) · 아래 className 과 같은 반)
   규칙
   · 같은 이름이면 같은 값 — 기간이 다른 숫자는 이름에 기간을 붙인다(「이번 주 정답률」 「최근 4주 정답률」)
   · 기준이 다른 수는 이름을 다르게 — 「지금까지 낸 날」(앱 기록 날짜 칸에서 낸 날 수 · 레벨 XP 기준 · 20261206a) / 「누적 제출」(옛 반 기록까지 낸 과제 수)
   · 데이터가 아직 안 왔으면 숫자 대신 「…」(0 으로 보였다가 바뀌지 않게)
   새 데이터를 모으지 않는다 — 이미 받은 앱 기록 · 배지 · 반 종류만. 현강 화면은 이 이름표를 쓰지 않는다(예전 그대로)
   ============================================================ */
(function (global) {
  'use strict';

  var WAIT = '…';
  function valid(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function kstDay(v) { var t = Date.parse(String(v || '')); return isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ''; }
  function dayN(from, to) { return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000) + 1; }

  /* ---------- 반 이름 ---------- */
  function norm(s) { return String(s || '').replace(/[\s\[\]()·]/g, '').toLowerCase(); }
  function sameCls(a, b) { return !!norm(a) && norm(a) === norm(b); }
  function monthOf(name) { var m = /(?:^|[^0-9])([0-9]{1,2})\s*월/.exec(String(name || '')); var n = m ? +m[1] : 0; return n >= 1 && n <= 12 ? n : null; }
  /* 학년 꼬리표 — 「예비고3」 「고2」 「중3」 (없으면 '') */
  function gradeOf(name) { var m = /(예비\s*)?(초|중|고)\s*([1-6])/.exec(String(name || '')); return m ? (m[1] ? '예비' : '') + m[2] + m[3] : ''; }
  /* 오늘 기준 얼마나 지난 달인지 — 미리 열린 다음 달 반(11/30 에 연 12월 반)은 -1 (가장 최근) */
  function monthAge(m, today) {
    var t = valid(today) ? +today.slice(5, 7) : new Date().getMonth() + 1;
    if (!m) return 99;
    var a = (t - m + 12) % 12;
    return a === 11 ? -1 : a;
  }
  /* 지금 반 이름 — 학생 기록의 지금 반(st.class_name)이 온라인 반 목록에 있으면 그것 · 없으면(현강 + 온라인) 가장 최근 달의 온라인 반
     (반 목록은 이름순이라 「[고2] 11월」이 「[예비고2] 12월」보다 앞 — 첫 칸을 쓰면 지난 반이 나왔다 · 20261205a) */
  function className(st, mode, today) {
    var own = (st && st.class_name) || '';
    var on = mode && Array.isArray(mode.classes) ? mode.classes.filter(function (x) { return x && x.kind === 'online' && x.name; }) : [];
    if (!on.length) return own;
    if (own && on.some(function (x) { return sameCls(x.name, own); })) return own;
    if (on.length === 1) return on[0].name;
    return on.slice().sort(function (a, b) { return monthAge(monthOf(a.name), today) - monthAge(monthOf(b.name), today); })[0].name;
  }
  /* 짧은 반 이름 — 「12월」 · 같은 달 반이 여럿이면 「12월 예비고3」 (학년이 없으면 과목 · 그것도 없으면 이름 앞부분) */
  function clsShort(name, m, many) {
    m = m || monthOf(name);
    var raw = String(name || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!m) return global.OnlineRun && OnlineRun.shortName ? OnlineRun.shortName(raw, null) : raw.slice(0, 12);
    if (!many) return m + '월';
    var g = gradeOf(name);
    if (g) return m + '월 ' + g;
    var sn = global.OnlineRun && OnlineRun.shortName ? OnlineRun.shortName(raw, m) : '';
    return sn && sn !== m + '월' ? sn : raw.slice(0, 12) || m + '월';
  }
  /* 지난 달 풀이 흔적 목록 — 지금 반(이름이 같거나 · 같은 달 같은 학년)은 빼고 · 이름은 clsShort
     list = [{ label, title, m, url }] · cur = { m, names: [지금 반 이름들] } */
  function pastList(list, cur) {
    cur = cur || {};
    var names = (cur.names || []).filter(Boolean), cg = names.map(gradeOf).filter(Boolean)[0] || '';
    var isCur = function (x) {
      var nm = x.title || x.label || '';
      if (names.some(function (n) { return sameCls(n, x.title) || sameCls(n, x.label); })) return true;
      var xm = x.m || monthOf(nm);
      return !!(cur.m && xm === cur.m && gradeOf(nm) === cg);
    };
    var rest = (list || []).filter(function (x) { return x && x.url && !isCur(x); });
    return rest.map(function (x) {
      var nm = x.title || x.label || '', xm = x.m || monthOf(nm);
      var many = !!xm && (xm === cur.m || rest.filter(function (y) { return (y.m || monthOf(y.title || y.label)) === xm; }).length > 1);
      return { url: x.url, name: clsShort(nm, xm, many) || '지난 반', m: xm };
    });
  }

  /* ---------- 마라톤 N일째 — 앱 기록상 첫 제출일(이전 기록 data.old 포함) ~ 오늘 ---------- */
  function firstDay(data, today) {
    var best = '';
    if (!data || typeof data !== 'object') return '';
    var o = data.old && typeof data.old === 'object' ? data.old : {};
    var take = function (iso) { if (valid(iso) && (!today || iso <= today) && (!best || iso < best)) best = iso; };
    [].concat(o.history || [], data.history || data.recent || []).forEach(function (h) { if (h && h.submittedAt) take(kstDay(h.submittedAt)); });
    [].concat(o.calendar || [], data.calendar || []).forEach(function (c) { if (c && (c.status === 'onTime' || c.status === 'late')) take(String(c.date || '')); });
    return best;
  }
  function marathonDay(data, today) { var f = firstDay(data, today); return f && valid(today) ? dayN(f, today) : null; }

  /* ---------- 연속 — 반이 바뀌어도 이어서 센다 (20261206a · 원장 원칙 「끊고 싶지 않게」) ----------
     서버 _note_streak(migration-146 · 코치룸 「연속」 · 주간 레포트 #{연속})와 같은 규칙 —
     앱 기록 날짜 칸(지난 반 기록 old + 지금 기록 · 같은 날은 지금 기록 · 같은 기록 안에서는 뒤의 것)을 오늘부터 거꾸로
     · 토 · 일 · 면제 · 과제 없는 날(날짜 칸 없음 — 강의 없는 날 · 반 사이 방학) 건너뜀 · 오늘 아직(마감 전)은 건너뜀
     · 정시 · 늦게 낸 날 +1 · 안 낸 날에서 멈춤 → 지난 반 마지막 날 다음 평일에 지금 반 첫날이 이어지면 끊기지 않음
     「이번 달 연속」(이번 달 칸만 · OnlineRun.streakOf)은 이름에 「이번 달」을 붙여 따로 둔다 */
  function streakAll(data, today) {
    if (!data || typeof data !== 'object' || !valid(today)) return null;
    var by = {}, o = data.old && typeof data.old === 'object' ? data.old : {};
    var put = function (c) { if (c && typeof c === 'object' && valid(c.date)) by[c.date] = String(c.status || ''); };
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(put);
    (Array.isArray(data.calendar) ? data.calendar : []).forEach(put);
    var ds = Object.keys(by).filter(function (d) { return d <= today; }).sort().reverse(), n = 0;
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i], w = new Date(d + 'T00:00:00Z').getUTCDay(), st = by[d];
      if (w === 0 || w === 6 || st === 'exempt') continue;
      if (st === 'onTime' || st === 'late') n++;
      else if (d === today) continue;
      else break;
    }
    return n;
  }
  /* 화면에 쓰는 연속 — 기록이 있으면 streakAll · 없으면 레벨 계산 값(현강 · 예전) */
  function streak(data, today, g) {
    var v = streakAll(data, today);
    return v != null ? v : g ? +g.streak || 0 : null;
  }

  /* ---------- 배지 — 서버 배지 목록(주간 + 월간) · 아직 안 왔으면 null ---------- */
  function badges(b) {
    if (!b || typeof b !== 'object') return null;
    var w = +b.perfect || 0, m = Array.isArray(b.months) ? b.months.length : 0;
    return { weekly: w, monthly: m, total: w + m };
  }
  /* 화면 글 — 받은 뒤 숫자 · 받는 중 「…」 · 못 받음 「–」 */
  function show(v, wait) { return v != null ? String(v) : wait ? WAIT : '–'; }

  /* ---------- 정답률 — 문제 수로 무게를 둔 평균(분석 탭 · 홈 · 능력치 종합이 같은 식) · 이름에 기간 ---------- */
  var PNAME = { month: '이번 달', w4: '최근 4주', y1: '최근 1년' };
  function periodName(kind, R) { return kind === 'y1' && R && R.all ? '지금까지' : PNAME[kind] || PNAME.w4; }
  function rateLabel(kind, R) { return periodName(kind, R) + ' 정답률'; }
  function wavg(xs) { var q = 0, s = 0; (xs || []).forEach(function (x) { s += x.r * x.n; q += x.n; }); return q ? Math.round(s / q) : null; }
  function rate(data, kind, today) {
    var Ab = global.Ability;
    if (!Ab || !Ab.items || !Ab.range) return null;
    var its = Ab.items(data || {}), R = Ab.range(kind || 'w4', today, its[0] ? its[0].date : '');
    var cur = its.filter(function (x) { return x.date >= R.from && x.date <= R.to; });
    var v = wavg(cur);
    return v == null ? null : { v: v, label: rateLabel(kind || 'w4', R), kind: kind || 'w4' };
  }
  /* 정한 날짜 사이(온라인 「이번 주 정답률」) — 같은 식 · 기록이 없으면 null */
  function rateIn(data, from, to) {
    var Ab = global.Ability;
    if (!Ab || !Ab.items || !valid(from) || !valid(to)) return null;
    return wavg(Ab.items(data || {}).filter(function (x) { return x.date >= from && x.date <= to; }));
  }

  /* ---------- 제출 수 — 이름이 다르면 기준도 다르다 ---------- */
  var LABEL = {
    done: '지금까지 낸 날',         /* 앱 기록 날짜 칸 전체에서 낸 날 수 — 레벨 XP 와 같은 기준(game.js total · 20261206a · 예전 이름 「이번 반 낸 날」은 값과 안 맞았음) */
    monthStreak: '이번 달 연속',    /* 이번 달 칸만 (OnlineRun.streakOf · 「12월 한눈에」) */
    total: '누적 제출',             /* 옛 반 기록까지 낸 과제 수 (분석 탭 · Ability.submitted) */
    weekRate: '이번 주 정답률',
    streak: '연속 제출',
    badge: '배지'
  };
  function totalAll(data) { return global.Ability && Ability.submitted ? Ability.submitted(data || {}) : null; }

  global.NoteStats = { WAIT: WAIT, LABEL: LABEL, className: className, clsShort: clsShort, pastList: pastList, gradeOf: gradeOf, monthOf: monthOf, sameCls: sameCls,
    firstDay: firstDay, marathonDay: marathonDay, streak: streak, streakAll: streakAll, badges: badges, show: show,
    periodName: periodName, rateLabel: rateLabel, wavg: wavg, rate: rate, rateIn: rateIn, totalAll: totalAll };
})(window);

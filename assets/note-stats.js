/* ============================================================
   note-stats.js — 러닝노트 여러 화면에 같이 나오는 값 한 곳 (20261205a)

   반 이름 · 마라톤 N일째 · 연속 · 배지 수 · 정답률(기간 이름 붙여) · 낸 날 · 누적 제출 · 지난 달 풀이 흔적 이름
   홈 학생 카드 · 바로가기 · 달력 · 기록 · 분석 · 배지 탭 · 학생용 · 학부모용이 모두 여기 함수를 쓴다
   (문자에 나오는 것은 「n월 풀이 흔적 보기」의 달 하나 — 서버 _class_month(지금 반 이름) · 아래 className 과 같은 반)
   규칙
   · 같은 이름이면 같은 값 — 기간이 다른 숫자는 이름에 기간을 붙인다(「이번 주 정답률」 「최근 4주 정답률」)
   · 기준이 다른 수는 이름을 다르게 — 「지금까지 낸 날」(주중 낸 날 · 지난 반 기록까지 · 20261206c 분석 탭 「누적 제출」과 합침) / 예전 「누적 제출」(옛 반 기록까지 낸 과제 수)
   · 데이터가 아직 안 왔으면 숫자 대신 「…」(0 으로 보였다가 바뀌지 않게)
   새 데이터를 모으지 않는다 — 이미 받은 앱 기록 · 배지 · 반 종류만. 현강 화면은 이 이름표를 쓰지 않는다(예전 그대로)
   ============================================================ */
(function (global) {
  'use strict';

  var WAIT = '…';
  function valid(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  /* 과제 평일 · 쉬는 날 — AppWeek 스위치 한 곳을 따른다(꺼져 있으면 토 · 일 · 예전 그대로 · 20261229e) */
  function weekday(d) { var w = new Date(d + 'T00:00:00Z').getUTCDay(); return global.AppWeek && AppWeek.isWeekend ? !AppWeek.isWeekend(d) : w !== 0 && w !== 6; }
  function putOf(by) { return function (src) { return function (c) { if (c && typeof c === 'object' && valid(c.date) && !(global.AppWeek && AppWeek.restDay && AppWeek.restDay(src, c))) by[c.date] = String(c.status || ''); }; }; }
  function todayKst() { return kstDay(new Date().toISOString()); }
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
  /* 시즌 반 이름 — 글자 수로 자르지 않고(예전 「통합과학2 화학변화 마」) 끝의 「마라톤」 「온라인」 「반」만 뗀다 · 너무 길면 화면이 말줄임표(CSS) · 20261206d */
  function nameShort(raw) {
    var s = String(raw || '').replace(/\s+/g, ' ').trim(), t = s;
    for (var i = 0; i < 3; i++) t = t.replace(/\s*(국어\s*)?(마라톤|온라인|반)\s*$/, '').trim();
    return t || s;
  }
  /* 짧은 반 이름 — 「12월」 · 같은 달 반이 여럿이면 「12월 예비고3」 (학년이 없으면 과목 · 그것도 없으면 이름(nameShort)) */
  function clsShort(name, m, many) {
    m = m || monthOf(name);
    var raw = String(name || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!m) { var vol = /(파이널|final)?\s*vol\.?\s*(\d+)/i.exec(raw); return vol ? (vol[1] ? '파이널 ' : '') + 'VOL.' + vol[2] : nameShort(raw); }
    if (!many) return m + '월';
    var g = gradeOf(name);
    if (g) return m + '월 ' + g;
    var sn = global.OnlineRun && OnlineRun.shortName ? OnlineRun.shortName(raw, m) : '';
    return sn && sn !== m + '월' ? sn : nameShort(raw) || m + '월';
  }
  /* 지난 달 풀이 흔적 · 같이 듣는 반 나누기 (20261206b) — 지금 반(이름이 같거나 · 같은 달 같은 학년)은 빼고
     · 지금 같이 듣는 다른 반(겸반 · 같은 달 반 · cur.also 이름)은 「같이 듣는 반」 줄로 · 「지난 달 풀이 흔적」에는 끝난 반만
     list = [{ label, title, m, url }] · cur = { m, names: [지금 반 이름들], also: [같이 듣는 다른 반 이름들] } → { past: [{ url, name, m }], now: [...] } */
  function splitPast(list, cur) {
    cur = cur || {};
    var also = (cur.also || []).filter(Boolean);
    var nowOf = function (x) {
      if (also.some(function (n) { return sameCls(n, x.title) || sameCls(n, x.label); })) return true;
      var xm = x.m || monthOf(x.title || x.label);
      return !!(cur.m && xm && xm === cur.m);
    };
    var rest = pastList(list, cur, true), now = [], past = [];
    rest.forEach(function (x) { (nowOf(x.src) ? now : past).push(x); });
    var nm = function (arr) {
      return arr.map(function (x) {
        var y = x.src, s = y.title || y.label || '', xm = y.m || monthOf(s);
        var many = !!xm && (arr === now || arr.filter(function (z) { return (z.src.m || monthOf(z.src.title || z.src.label)) === xm; }).length > 1);
        return { url: x.url, name: clsShort(s, xm, many) || (arr === now ? '같이 듣는 반' : '지난 반'), m: xm, full: s };
      });
    };
    return { past: nm(past), now: nm(now) };
  }
  /* 지난 달 풀이 흔적 목록 — 지금 반(이름이 같거나 · 같은 달 같은 학년)은 빼고 · 이름은 clsShort
     list = [{ label, title, m, url }] · cur = { m, names: [지금 반 이름들] } */
  function pastList(list, cur, raw) {
    cur = cur || {};
    var names = (cur.names || []).filter(Boolean), cg = names.map(gradeOf).filter(Boolean)[0] || '';
    var isCur = function (x) {
      var nm = x.title || x.label || '';
      if (names.some(function (n) { return sameCls(n, x.title) || sameCls(n, x.label); })) return true;
      var xm = x.m || monthOf(nm);
      return !!(cur.m && xm === cur.m && gradeOf(nm) === cg);
    };
    var rest = (list || []).filter(function (x) { return x && x.url && !isCur(x); });
    if (raw) return rest.map(function (x) { return { url: x.url, src: x }; });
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
    var put = putOf(by);
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(put(o));
    (Array.isArray(data.calendar) ? data.calendar : []).forEach(put(data));
    var ds = Object.keys(by).filter(function (d) { return d <= today; }).sort().reverse(), n = 0;
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i], st = by[d];
      if (!weekday(d) || st === 'exempt' || st === 'wait') continue;     /* 집계 중(앱 기록을 아직 못 받은 날 · sync-pend.js)은 끊지도 늘리지도 않음 */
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
    done: '지금까지 낸 날',         /* 주중 낸 날(지난 반 기록까지 · doneAll · 20261206c) — 배지 탭 · 분석 탭 · 홈 같은 값 · 예전 이름 「이번 반 낸 날」 「누적 제출」 */
    monthStreak: '이번 달 연속',    /* 이번 달 칸만 (OnlineRun.streakOf · 「12월 한눈에」) */
    total: '지금까지 낸 날',        /* 20261206c — 예전 「누적 제출」(과제 건수 · 토 · 일 포함)을 주중 낸 날(doneAll)로 바꿔 「지금까지 낸 날」 하나로 합침 */
    weekRate: '이번 주 정답률',
    streak: '연속 제출',
    badge: '배지'
  };
  function totalAll(data) { return global.Ability && Ability.submitted ? Ability.submitted(data || {}) : null; }

  /* ---------- 그 달 낸 날 (20261206b) — 같은 날 · 같은 과제는 한 번(낸 날 기준) · 주중(월~금)만 ----------
     앱 기록 날짜 칸(지난 반 기록 + 지금 기록 · 같은 날은 지금 기록) — 정시 · 늦게 낸 날 / 그중 정시 · 면제 · 토 · 일 · 앞으로 날은 뺌
     「n월 활동 한눈에」 숙제 제출 · 정시 제출 · 달력 「이번 달 인증」 · 서버 요약표 month_done 과 같은 기준(토 · 일은 ✓ 만 · 세지 않음) */
  function monthDays(data, ym, today) {
    if (!data || typeof data !== 'object' || !/^\d{4}-\d{2}$/.test(String(ym || ''))) return { done: 0, on: 0 };
    var by = {}, o = data.old && typeof data.old === 'object' ? data.old : {};
    var put = putOf(by);
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(put(o));
    (Array.isArray(data.calendar) ? data.calendar : []).forEach(put(data));
    var done = 0, on = 0;
    Object.keys(by).forEach(function (d) {
      if (d.slice(0, 7) !== ym || (valid(today) && d > today) || !weekday(d)) return;
      if (by[d] === 'onTime' || by[d] === 'late') { done++; if (by[d] === 'onTime') on++; }
    });
    return { done: done, on: on };
  }

  /* ---------- 지금까지 낸 날 · 최근 4주 정시 제출 (20261206c · 서버 migration-148 _routine_done · _routine_rate4 와 같은 규칙) ----------
     앱 기록 날짜 칸(지난 반 기록 + 지금 기록 · 같은 날은 지금 기록) · 주중(월~금)만 · 면제 빼고
     doneDays — 정시 · 늦게 낸 날(오늘까지) · 「지금까지 낸 날」 한 이름(분석 탭 예전 「누적 제출」 · 배지 탭 · 홈 「지금까지 쌓은 것」)
     rate4 — 오늘 기준 지난 28일(오늘 포함 · 오늘은 냈을 때만) 주중 과제 중 정시 비율 · 과제 10개 미만이면 rate null(비교에서 빠짐) */
  function calBy(data) {
    var by = {}, o = data && data.old && typeof data.old === 'object' ? data.old : {};
    var put = putOf(by);
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(put(o));
    (Array.isArray(data && data.calendar) ? data.calendar : []).forEach(put(data));
    return by;
  }
  function doneDays(data, today) {
    if (!data || typeof data !== 'object') return [];
    var by = calBy(data);
    return Object.keys(by).filter(function (d) { return (!valid(today) || d <= today) && weekday(d) && (by[d] === 'onTime' || by[d] === 'late'); }).sort();
  }
  function doneAll(data, today) { return data && typeof data === 'object' ? doneDays(data, today).length : null; }
  function rate4(data, today) {
    if (!data || typeof data !== 'object' || !valid(today)) return { on: 0, n: 0, rate: null };
    var by = calBy(data), from = new Date(Date.parse(today + 'T00:00:00Z') - 27 * 864e5).toISOString().slice(0, 10), on = 0, n = 0;
    Object.keys(by).forEach(function (d) {
      var st = by[d];
      if (d < from || d > today || !weekday(d) || st === 'exempt' || st === 'wait') return;     /* 집계 중은 뺌 (20261222h) */
      if (d === today && st !== 'onTime' && st !== 'late') return;        /* 오늘 아직(마감 전)은 뺌 */
      n++; if (st === 'onTime') on++;
    });
    return { on: on, n: n, rate: n >= 10 ? Math.round(on / n * 100) : null };
  }

  /* ---------- 숙제 한 건씩 — 날짜 · 반 · 상태 (20261207a · 기록 탭 「n월 숙제」 · 「날짜별 과제」 · 하루 활동 · 영상 · 자동 점검이 모두 이것 하나) ----------
     앱 기록(app-sync mergeClasses)은 반마다 강 번호를 1000 단위로 띄우고(off) 달력은 날짜마다 한 칸(더 좋은 상태)만 남긴다
     → 겸반의 둘째 반 숙제는 달력에 강 번호가 없다 · 그 반 안 강 번호(raw)가 같은 다른 반 달력 날짜로 맞춘다(안 낸 숙제만 · 낸 것은 제목 날짜 · 낸 날)
     · 같은 과제(같은 날 · 같은 반 · 같은 DAY · 같은 제목 — 옛 기록에도 온 것 · 다시 낸 것)는 한 건(늦게 받은 것)
     · 반이 다르면 따로 · 지금 반이 둘 이상이면 반 짧은 이름 꼬리표(cls · 「예비고3」)
     · st: onTime · late · pend(오늘 · 아직 안 냄 · 마감 전 — 「정시」 「미제출」로 쓰지 않음) · none(지난날 안 냄) · wk(주말 · 안 냄) · future
     · 달력에 오늘 숙제가 있는데 그 반 숙제 기록이 없으면 강 제목으로 pend 한 건(synth) */
  /* 반 꼬리표 글 — 반 이름에서 학년 · 과정(「예비고3」 · 「통합과학2 화학변화」) · 「12월」처럼 달만 남으면 쓰지 않음 · 반끼리 같으면 학년 + 과정 · 그래도 같으면 빈칸 (20261208a) */
  function clsCourse(t) {
    return String(t || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/(^|\s)\d{1,2}\s*월/g, ' ').replace(/(마라톤|온라인|클래스|국어|반)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function clsLabels(ts) {
    var a = ts.map(function (t) { return gradeOf(t) || clsCourse(t); });
    var dup = function (v, i) { return !v || a.some(function (w, j) { return j !== i && w === v; }); };
    a = a.map(function (v, i) { if (!dup(v, i)) return v; var g = gradeOf(ts[i]), c = clsCourse(ts[i]); return g && c && c.indexOf(g) < 0 ? g + ' ' + c : c || g; });
    return a.map(function (v, i) { return v && !a.some(function (w, j) { return j !== i && w === v; }) && !/^\d{1,2}\s*월$/.test(v) ? v : ''; });
  }
  /* 지금 반인지 — 한 곳(20261208d · 겸반 판정 · 반 꼬리표 · 등록 확인 필요 · 공유 토큰 점검 모두 이것)
     · 반 이름에 월이 있으면 그 달 1일 ~ 말일만(「[11-12월]」처럼 범위면 그 범위 · 12-1월처럼 해를 넘기면 이어서) · 앱 끝날이 그 달 전이면 끝난 반
     · 월이 없는 반만 앱 기간(시작일 ~ 끝날) · 기간도 없으면 지금 반 아님 */
  function clsMonths(name) {
    var s = String(name || ''), r = /(?:^|[^0-9])([0-9]{1,2})\s*[-~]\s*([0-9]{1,2})\s*월/.exec(s);
    if (r && +r[1] >= 1 && +r[1] <= 12 && +r[2] >= 1 && +r[2] <= 12) return [+r[1], +r[2]];
    var m = monthOf(s); return m ? [m, m] : null;
  }
  /* 코치룸 관리 대상 반인지 — 한 곳(20261208f · 원장 기준)
     · 월별 마라톤 = 이름에 「N월」(또는 「N-M월」)과 「마라톤」 · 썸머 · 윈터 마라톤 = 「썸머」 · 「윈터」와 「마라톤」
     · 그 밖(약점 정복 · 체험마라톤 · 수능특강 · 수능완성 패키지 · 언어와 매체 · 음운변동 · 내신대비 · 수학 · 과학 마라톤 등)은 아님
     · 「새 달 반」 안내 · 「온라인 반 가져오기」 목록 · 점검의 반 세기에만 씀 — 이미 코치룸에 있는 반은 건드리지 않음 */
  function clsManaged(name) {
    var s = String(name || '');
    if (!/마라톤/.test(s)) return false;
    if (/약점|체험|수능\s*특강|수능\s*완성|패키지|언어\s*와\s*매체|언매|음운|내신|수학|과학/.test(s)) return false;
    return !!clsMonths(s) || /썸머|윈터/.test(s);
  }
  /* 반 종류 한 곳 (20261225h · migration-217 _cls_kind 와 같은 규칙) — 'trial' 이름에 「체험」(체험마라톤 3일 · 5일) · 'managed' 관리 대상(clsManaged) · 'other' 그 밖
     체험은 수강 중 · 제출률 · 주간 우수자에서 빼고 · 동기화 차례에는 넣음 · 체험만 남은 학생은 체험 홈 · 체험 레포트(trial-view.js) */
  function clsKind(name) {
    var s = String(name || '');
    return /체험/.test(s) ? 'trial' : clsManaged(s) ? 'managed' : 'other';
  }
  function clsLive(name, open, close, day) {
    day = valid(day) ? day : todayKst();
    var mm = clsMonths(name), m = +day.slice(5, 7);
    if (mm) {
      if (valid(close) && close < day.slice(0, 7) + '-01') return false;
      return mm[0] <= mm[1] ? m >= mm[0] && m <= mm[1] : m >= mm[0] || m <= mm[1];
    }
    if (!valid(open) && !valid(close)) return false;
    return (!valid(open) || open <= day) && (!valid(close) || day <= close);
  }
  /* 「수강 중」 한 곳 (20261225g · migration-216 _hub_enrolled 와 같은 규칙)
     = 코치룸 지금 반(hub_class_mode classes — 보관 안 한 반 · 이름에 달이 있으면 이번 달 · 다음 달 · 183 _deep_active 그대로)
       또는 앱의 지금 관리 대상 반(clsManaged · clsLive · 정지 반 뺌)
     · 「언어와 매체 8주완성」(openType completion) · 약점 정복 · 체험 · 패키지 · 내신대비처럼 관리 대상이 아닌 반만 남으면 수강 중 아님
     · 반 정보를 못 받았으면 null(모름 — 화면은 예전 그대로) */
  function hubLive(mode, day) {
    if (!mode || !Array.isArray(mode.classes)) return null;
    day = valid(day) ? day : todayKst();
    var m = +day.slice(5, 7), nx = m === 12 ? 1 : m + 1;
    return mode.classes.some(function (c) {
      if (!c || !c.name || /체험/.test(String(c.name))) return false;       /* 20261225h — 코치룸 반 이름에 「체험」이면 수강 중 아님(217) */
      if (valid(c.end) && c.end < day) return false;                       /* 20261225j — 반 끝나는 날(end_on · 없으면 온라인 반 기간 · migration-219 _cls_end)이 지났으면 지금 반 아님 */
      var r = /(\d{1,2})(?:-\d+)?월/.exec(String(c.name));
      return !r || +r[1] === m || +r[1] === nx;
    });
  }
  function appLive(data, day) {
    day = valid(day) ? day : todayKst();
    var cs = data && Array.isArray(data.classes) ? data.classes : [];
    return cs.some(function (c) { return c && typeof c === 'object' && !c.sus && clsManaged(c.title) && clsLive(c.title, c.openDate, c.closeDate, day); });
  }
  function enrolled(mode, data, day) {
    var h = hubLive(mode, day);
    if (h === null) return null;
    return h || appLive(data, day);
  }
  /* 앱에서 「클래스 정지」된 반 (20261209d) — [{ id, title }]
     app-sync 가 정지 반을 classes 에서 빼고 이름만 susCls 로 줌 · 옛 기록(old.classes · old.history)에 그 반이 남아 있어도 같은 반 id 로 뺀다
     (classes 에 sus 1 로 온 반도 · 반이 모두 정지면 빈 목록 — 서버 mergeClasses 와 같은 규칙) */
  function susList(data) {
    var ok = function (c) { return c && typeof c === 'object' && (c.title || c.id != null); };
    var cs = data && Array.isArray(data.classes) ? data.classes.filter(ok) : [];
    var out = (data && Array.isArray(data.susCls) ? data.susCls.filter(ok) : []).concat(cs.some(function (c) { return !c.sus; }) ? cs.filter(function (c) { return c.sus; }) : []);
    return out.map(function (c) { return { id: c.id, title: String(c.title || '') }; });
  }
  /* 반 고정 자리 — app-sync classOff 와 같은 셈(옛 기록을 달마다 받을 때 반 id(없으면 이름)로 강 번호를 띄움) */
  function classOff(c) {
    var k = String(c && c.id != null && c.id !== '' ? c.id : (c && c.title) || ''), h = 0;
    for (var i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
    return (h % 89 + 1) * 1000;
  }
  function offOfOrder(o) { o = +o || 0; return o > 0 && o < 100000 ? Math.floor(o / 1000) * 1000 : null; }
  /* ---------- 늦게 낸 숙제의 날짜 (20261209b) — 숙제 목록도 달력 · 홈과 같은 「낸 날」 기준
     실제 기록: 늦게 낸 숙제는 강 번호로 달력 날짜를 못 찾으면 「낸 날」(다음 날 이후)로 밀려 그날 「늦게 제출」 카드가 되고 원래 날짜 칸이 비었다
     (달력은 원래 날짜에 「늦은 인증」 · 홈 「과제 n/m일」도 그날로 셈 · 하루에 두 숙제를 몰아 내면 한 날로 겹침)
     → 낸 날로만 날짜를 정한 숙제(how 'sub')를 원래 날짜로: ① 같은 숙제 id ② 같은 반 같은 DAY ③ 달력에 낸 날인데 그 반 숙제 카드가 없는 날(낸 날 전 14일 안 · 가까운 날부터)
     · 앱이 늦었다고 한 숙제(late) · 그날 같은 반 다른 숙제와 겹친 숙제만 옮긴다(제때 낸 숙제 · 날짜를 아는 숙제는 그대로) */
  var HOW = { order: 3, raw: 3, id: 3, day: 3, title: 2, cal: 2, sub: 1 };
  function fixLate(rows, data, old) {
    var idD = {}, dayD = {};
    rows.forEach(function (r) {
      if (r.how !== 'order' && r.how !== 'raw') return;
      if (r.h.id != null && r.h.id !== '') idD[r.h.id] = r.date;
      if (+r.h.day > 0) { var k = r.ck + '|' + (+r.h.day); dayD[k] = dayD[k] && dayD[k] !== r.date ? '?' : r.date; }
    });
    var subs = rows.filter(function (r) { return r.how === 'sub' && r.h.submittedAt; });
    if (!subs.length) return;
    var cal = {};
    [].concat(old.calendar || [], data.calendar || []).forEach(function (c) { if (c && valid(c.date)) cal[c.date] = String(c.status || ''); });
    subs.forEach(function (r) {
      var d = r.h.id != null && r.h.id !== '' ? idD[r.h.id] : '';
      if (d) { r.date = d; r.how = 'id'; r.cs = cal[d] === 'late' || cal[d] === 'onTime' ? cal[d] : ''; return; }
      d = +r.h.day > 0 ? dayD[r.ck + '|' + (+r.h.day)] : '';
      if (d && d !== '?') { r.date = d; r.how = 'day'; r.cs = cal[d] === 'late' || cal[d] === 'onTime' ? cal[d] : ''; }
    });
    var has = function (d, ck, me) { return rows.some(function (x) { return x !== me && x.date === d && (!ck || !x.ck || x.ck === ck) && x.h.submittedAt; }); };   /* 반을 모르는 기록(강 번호 없음)은 어느 반과도 겹침 */
    subs.filter(function (r) { return r.how === 'sub'; }).sort(function (a, b) {
      return String(b.h.submittedAt).localeCompare(String(a.h.submittedAt)) || (+b.h.day || 0) - (+a.h.day || 0);
    }).forEach(function (r) {
      if (!r.h.late && !rows.some(function (x) { return x !== r && x.date === r.date && HOW[x.how] >= 2 && (!r.ck || !x.ck || x.ck === r.ck) && x.h.submittedAt; })) return;   /* 날짜를 아는 같은 반 숙제와 겹칠 때만 */
      var from = addDay(r.date, -14);
      for (var d = addDay(r.date, -1); d >= from; d = addDay(d, -1)) {
        if (!weekday(d) || (cal[d] !== 'late' && cal[d] !== 'onTime')) continue;
        if (has(d, r.ck, r)) continue;
        r.date = d; r.how = 'cal'; r.cs = cal[d] === 'late' || cal[d] === 'onTime' ? cal[d] : ''; return;
      }
    });
  }
  /* ---------- 앱 숙제 기록이 없는 낸 날 (20261209c) — 실제 기록: 앱은 숙제 기록을 최근 몇 개만 준다 · 옛 기록(old · cut 앞)과 지금 기록 사이가 비면
     달력 · 강(lectures)에는 「제출(늦음)」인데 숙제 기록은 어디에도 없음 → 숙제 목록 · 날짜별 과제 · 하루 활동에서 그날이 빠지고 홈 · 달력 · 활동 한눈에와 어긋났다
     → 지금 달력 칸(낸 날 · 정시 · 늦게 · 오늘까지)마다 그 강 번호 숙제 기록이 없고 그날 같은 반(또는 반 모름) 낸 숙제도 없으면:
        ① 회차로 짝 찾기 — 옛 기록 강 번호(100000 + 반 자리 + 회차 · 예 148001)와 지금 강 번호(반 자리 + 회차 · 예 4001)는 끝 세 자리(회차)가 같음
           · 같은 반(또는 옛 기록) · 같은 회차 · 14일 안 · 강 번호로 날짜를 정하지 못한 낸 숙제 → 그 칸 날짜로(같은 숙제 두 장 없음)
        ② 없으면 그 칸 날짜에 카드 한 장(norec) — 제목 = 같은 강 번호 강 제목 · 상태 = 달력(정시 · 늦게) · 점수 칸은 「앱 기록 없음」 */
  function fillCal(rows, data, src, lec, classOf, today) {
    var has = {}; src.forEach(function (h) { if (+h.order > 0) has[+h.order] = 1; });
    var gap = function (a, b) { return Math.abs(Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5; };
    (Array.isArray(data.calendar) ? data.calendar : []).forEach(function (c) {
      var o = c && +c.order || 0, d = c && String(c.date || '');
      if (!o || has[o] || !valid(d) || d > today || (c.status !== 'onTime' && c.status !== 'late')) return;
      var f = offOfOrder(o), ck = f == null ? '' : classOf(f), raw = o % 1000;
      if (ck === null) return;                                                       /* 정지된 반 칸 (20261209d) */
      var same = function (r) { return !ck || !r.ck || r.ck === ck; };
      if (rows.some(function (r) { return r.date === d && (r.h.submittedAt || r.h.norec) && same(r); })) return;
      var pair = raw ? rows.filter(function (r) {
        var ro = +r.h.order || 0;
        return r.h.submittedAt && r.how !== 'order' && r.how !== 'raw' && ro % 1000 === raw && (ro >= 100000 || (r.ck && r.ck === ck)) && gap(r.date, d) <= 14;
      })[0] : null;
      if (pair) { pair.date = d; pair.how = 'order'; pair.cs = c.status; if (!pair.ck) pair.ck = ck; return; }     /* 상태도 달력 칸 */
      var l = lec[o] || {};
      /* DAY — 강 기록의 DAY · 없으면 강 번호 회차(끝 세 자리) — 다른 카드와 같은 「· DAY n」 (20261209d) */
      rows.push({ h: { order: o, day: +l.day > 0 ? +l.day : raw, title: String(l.title || '숙제'), submittedAt: '', late: c.status === 'late', norec: 1 }, date: d, f: f, ck: ck, how: 'order' });
      has[o] = 1;
    });
  }
  function addDay(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  var ITEMS = typeof WeakMap === 'function' ? new WeakMap() : null;
  function hwItems(data, today) {
    if (!data || typeof data !== 'object') return [];
    today = valid(today) ? today : todayKst();
    var memo = ITEMS && ITEMS.get(data);
    var rk = global.AppWeek && AppWeek.restOn && AppWeek.restOn() ? (AppWeek.wkName ? AppWeek.wkName() : 'r') : '-';   /* 스위치마다 따로 (20261229e) */
    if (memo && memo.t === today && memo.r === rk) return memo.v;
    var AW = global.AppWeek || {}, old = data.old && typeof data.old === 'object' ? data.old : {};
    /* 20261208a — 반 하나 = 앱 반 id(없으면 이름) · 같은 반이 두 번 들어와도(지난 반 기록 이어붙이기 · 같은 반 두 번) 한 반 · 꼬리표는 실제로 다른 반이 둘 이상일 때만 */
    /* 20261208b — 실제 기록: 앱은 학생이 다닌 반을 모두 보낸다(지난 달 반 · 긴 과정 반까지 · 반마다 강 번호 +1000) → 「지금 반」 = 이번 달 숙제가 있는 반만 · 겸반 = 그런 반이 둘 이상 */
    var ident = {}, titleOf = {};
    var idOf = function (c) { return c.id != null && c.id !== '' ? 'i' + c.id : 't' + String(c.title || '').replace(/\s+/g, ''); };
    [].concat(old.classes || [], data.classes || []).forEach(function (c) { if (c && typeof c === 'object' && (c.title || c.id != null)) { ident[+c.off || 0] = idOf(c); titleOf[idOf(c)] = String(c.title || ''); } });
    var classOf = function (f) { return f == null ? '' : ident[f] || ''; };                 /* 반 정보가 없는 강 번호(옛 기록 이어붙이기 등)는 「모름」 */
    /* 20261208d — 지금 반인지는 한 곳(clsLive) — 이름에 월이 있으면 그 달(범위면 그 범위) · 월이 없으면 앱 기간 */
    var live = {}; [].concat(old.classes || [], data.classes || []).forEach(function (c) { if (c && typeof c === 'object' && (c.title || c.id != null)) live[idOf(c)] = clsLive(c.title, c.openDate, c.closeDate, today); });
    /* 20261209d — 앱에서 「클래스 정지」된 반(app-sync sus) = 지금 반 아님 · 관리 대상 · 겸반 · 꼬리표 · 점검 · 「같이 듣는 반」 모두에서 뺌 (susList 한 곳) */
    /* 옛 기록(old · 강 번호 100000 + 반 고정 자리 + 회차 · 예 148001)에는 반 정보가 없음 → 정지 반의 고정 자리(app-sync classOff · 반 id 로 셈)와 같은 옛 강 번호도 뺌 */
    var sus = {}, susOff = {}; susList(data).forEach(function (c) { var k = idOf(c); sus[k] = 1; live[k] = false; if (!titleOf[k]) titleOf[k] = c.title; susOff[classOff(c)] = 1; });
    [].concat(old.classes || [], data.classes || []).forEach(function (c) { if (c && typeof c === 'object' && !sus[idOf(c)]) delete susOff[classOff(c)]; });   /* 다른 반과 자리가 겹치면 빼지 않음 */
    var oldSus = function (o) { return o >= 100000 && !!susOff[Math.floor((o - 100000) / 1000) * 1000]; };
    var byOrder = {}, byRaw = {}, calToday = [];
    [].concat(old.calendar || [], data.calendar || []).forEach(function (c) { if (c && +c.order > 0 && valid(c.date)) byOrder[+c.order] = c.date; });
    (data.calendar || []).forEach(function (c) {
      if (!c || !(+c.order > 0) || !valid(c.date)) return;
      var f = offOfOrder(c.order); if (f != null) byRaw[+c.order - f] = c.date;
      if (c.date === today) calToday.push(c);
    });
    var lec = {}; [].concat(old.lectures || [], data.lectures || []).forEach(function (l) { if (l && +l.order > 0) lec[+l.order] = l; });
    var src = [].concat(old.history || [], data.history || data.recent || []).filter(function (h) { return h && typeof h === 'object'; });
    /* 1) 숙제마다 날짜 · 반 → 2) 지금 반(이번 달 숙제가 있는 반) → 반이 하나면 「모름」도 그 반 → 3) 같은 숙제 합치기 (20261208b) */
    var rows = [], mon = today.slice(0, 7), act = {};
    src.forEach(function (h) {
      var o = +h.order || 0, f = offOfOrder(o), sub = kstDay(h.submittedAt), date = '', how = '';
      if (o && byOrder[o]) { date = byOrder[o]; how = 'order'; }
      else if (AW.hwDateOf) { var hd = AW.hwDateOf(h, {}); date = hd.date || ''; how = hd.how || 'sub'; }
      var ck = classOf(f);
      if (!date && !sub && f != null && byRaw[o - f] && (!ck || live[ck])) { date = byRaw[o - f]; how = 'raw'; }   /* 겸반 둘째 반 · 안 낸 숙제 — 같은 회차 날짜(끝난 반은 안 맞춤 · 20261208d) */
      if (!valid(date) || (ck && sus[ck]) || oldSus(o)) return;                                      /* 정지된 반 숙제는 넣지 않음 */
      rows.push({ h: h, date: date, f: f, ck: ck, how: how });
    });
    fixLate(rows, data, old);
    fillCal(rows, data, src, lec, function (f) { var k = classOf(f); return sus[k] ? null : k; }, today);
    rows.forEach(function (r) { if (r.ck && live[r.ck] && r.date.slice(0, 7) === mon) act[r.ck] = 1; });
    calToday.forEach(function (c) { var ck = classOf(offOfOrder(c.order)); if (ck && live[ck]) act[ck] = 1; });
    var actIds = Object.keys(act);
    /* 20261208c — 「등록 확인 필요」 반: 지금 반이 둘 이상 · 그중 이번 달 제출 0 인 반(다른 반에 제출이 1개 이상일 때만) → 러닝노트 어디에도 안 넣음 · 남은 반이 하나면 단일반처럼
       (앱에서 그 반을 빼면 다음부터 저절로 사라짐 · 버튼 · 스위치 없음) */
    var subN = {}; actIds.forEach(function (k) { subN[k] = 0; });
    rows.forEach(function (r) { if (r.ck && subN[r.ck] != null && (r.h.submittedAt || r.h.norec) && r.date.slice(0, 7) === mon) subN[r.ck]++; });
    /* 20261208f — 판정은 코치룸 관리 대상 반(clsManaged)끼리만 — 관리 대상이 아닌 반의 기록은 화면에 그대로 · 「제출 있는 반」으로 쓰지 않음 */
    var man = actIds.filter(function (k) { return clsManaged(titleOf[k]); });
    var okIds = man.filter(function (k) { return subN[k] > 0; }), badIds = man.length > 1 && okIds.length ? man.filter(function (k) { return !subN[k]; }) : [];
    var bad = {}; badIds.forEach(function (k) { bad[k] = 1; });
    if (badIds.length) { actIds = actIds.filter(function (k) { return !bad[k]; }); rows = rows.filter(function (r) { return !bad[r.ck]; }); }
    var many = actIds.length > 1;
    var by = {}, keys = [], alias = {};
    rows.forEach(function (r) {
      var h = r.h, date = r.date, f = r.f, ck = r.ck || (actIds.length === 1 ? actIds[0] : '');
      var tt = String(h.title || '').replace(/\s+/g, ''), day = +h.day > 0 ? +h.day : 0;
      /* 같은 과제 — 앱 숙제 id 가 같거나(같은 반이 두 번 들어와 강 번호만 다른 것 · 다시 낸 것) · 같은 날 · 같은 반 · 같은 DAY · 같은 제목 */
      var kd = date + '|' + ck + '|' + day + '|' + tt, ki = h.id != null ? 'i' + h.id : '';
      var k = (ki && alias[ki]) || alias[kd] || kd, was = by[k];
      if (ki) alias[ki] = k;
      alias[kd] = k;
      if (!was) { by[k] = { h: h, date: date, off: f, ck: ck, hr: HOW[r.how] || 0, cs: r.cs || '' }; keys.push(k); return; }
      var a = String(was.h.submittedAt || ''), b = String(h.submittedAt || '');
      /* 20261209b — 늦게 받은 기록을 쓰되 날짜는 더 믿을 만한 쪽(강 번호 > 제목 날짜 > 낸 날) — 예전엔 늦게 낸 기록의 「낸 날」로 덮여 원래 날짜 칸이 비었음 */
      if (b && (!a || b >= a)) by[k] = (HOW[r.how] || 0) >= was.hr ? { h: h, date: date, off: f, ck: ck, hr: HOW[r.how] || 0, cs: r.cs || '' } : { h: h, date: was.date, off: was.off, ck: was.ck, hr: was.hr, cs: was.cs };
    });
    var out = keys.map(function (k) { return by[k]; });
    out.forEach(function (x) {
      var h = x.h, we = !weekday(x.date);
      if (h.norec) x.st = h.late ? 'late' : 'onTime';                  /* 앱 숙제 기록 없이 달력에만 낸 날(fillCal) — 상태는 달력 */
      else if (h.submittedAt && x.cs) x.st = x.cs;                    /* 원래 날짜로 옮긴 숙제 — 상태는 그날 달력 칸(정시 · 늦은 인증) */
      else if (h.submittedAt) x.st = (AW.lateOf ? AW.lateOf(h, x.date) : !!h.late) ? 'late' : 'onTime';   
      else x.st = x.date > today ? 'future' : we ? 'wk' : x.date === today ? 'pend' : global.SyncPend && data.syncAt && SyncPend.isPend(x.date, data.syncAt, today) ? 'wait' : 'none';   /* 집계 중 (20261222h) */
    });
    calToday.forEach(function (c) {
      var f = offOfOrder(c.order);
      if (c.status === 'onTime' || c.status === 'late' || c.status === 'exempt' || !weekday(today)) return;
      var cf = classOf(f) || (actIds.length === 1 ? actIds[0] : '');
      if (bad[cf] || sus[cf]) return;
      if (out.some(function (x) { return x.date === today && x.ck === cf; })) return;
      var l = lec[+c.order] || {};
      out.push({ h: { order: +c.order, day: +l.day > 0 ? +l.day : 0, title: String(l.title || '오늘 과제') }, date: today, off: f, ck: cf, st: 'pend', synth: true });
    });
    /* 지금 반 — 이번 달 숙제가 있는 반(반을 모르는 옛 기록 숙제는 빼고 셈) · 하나면 모르는 숙제도 그 반 · 둘 이상이면 반 꼬리표 */
    var lab = clsLabels(actIds.map(function (k) { return titleOf[k] || ''; })), label = {};
    actIds.forEach(function (k, i) { label[k] = lab[i]; });
    out.forEach(function (x) { x.cls = many ? label[x.ck] || '' : ''; x.man = !!(x.ck && clsManaged(titleOf[x.ck])); });
    var clsInfo = function (k) { return { id: k.charAt(0) === 'i' ? k.slice(1) : '', title: titleOf[k] || '' }; };
    out.reg = { ok: okIds.map(clsInfo), bad: badIds.map(clsInfo), sus: Object.keys(sus).map(clsInfo) };     /* 점검(코치룸)용 — 화면에는 안 씀 · sus = 앱에서 정지된 반(점검에 안 잡음) */
    if (ITEMS) ITEMS.set(data, { t: today, r: rk, v: out });
    return out;
  }
  /* 「n월 숙제」 카드 목록 — 그 달 낸 숙제 + 오늘 마감 전 · 날짜 내림차순(오늘이 맨 위) · 같은 날은 마감 전 먼저 · 낸 시각 내림차순 · 개수 = 카드 수 */
  function hwList(data, ym, today) {
    today = valid(today) ? today : todayKst();
    return hwItems(data, today).filter(function (x) {
      /* 20261208b — 겸반(반 꼬리표가 있는 숙제)은 지난 주중 안 낸 숙제도 「미제출」 카드 — 반마다 그날 카드가 다 있게(「날짜별 과제」 과제 수 = 카드 수) · 실제 기록: 두 반에 같은 숙제가 따로 있고 한 반에만 냄 */
      return x.date.slice(0, 7) === ym && (x.st === 'onTime' || x.st === 'late' || (x.st === 'pend' && x.date === today) || (x.st === 'none' && !!x.cls));
    }).slice().sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.st === 'pend') !== (b.st === 'pend') ? (a.st === 'pend' ? -1 : 1)
        : String(b.h.submittedAt || '').localeCompare(String(a.h.submittedAt || '')) || String(a.cls).localeCompare(String(b.cls));
    }).map(function (x) { return Object.assign({}, x, { pend: x.st === 'pend' }); });
  }
  /* 그날 숙제(하루 활동 · 날짜별 과제) — 같은 기준 */
  function hwOn(data, date, today) { return hwItems(data, today).filter(function (x) { return x.date === date && x.st !== 'future'; }); }
  /* 표시 글자 — 어디서든 같게 */
  var ST_TXT = { onTime: '정시', late: '지각', pend: '마감 전', none: '미제출', wk: '주말 자율', future: '아직', wait: '집계 중' };

  /* ---------- 루틴 「상위 N%」 꼬리표 (20261206b · 원장 결정 · 서버 migration-147 _routine_pct) ----------
     학생 · 학부모 화면에 순위 · 비교는 넣지 않는다 — 한 가지 예외: 잘하는 학생에게만 칭찬 꼬리표
     · 루틴(노력) 3항목만 — 연속 제출 · 최근 4주 정시 제출 · 지금까지 낸 날 (정답률 · 점수 · 능력치 같은 성적 항목은 절대 안 씀)
     · 서버가 그 학생 퍼센트만 보냄(다른 학생 값 · 인원수 없음) · 상위 5 · 10 · … · 30% 일 때만 · 밖이면 아무것도 안 보임(낮은 쪽을 알리는 말은 쓰지 않음) */
  var ROUTINE = { streak: '연속 제출', rate: '최근 4주 정시 제출', done: '지금까지 낸 날' };   /* rate — 20261206c 「이번 달 정시 제출률」 → 최근 4주(rate4) */
  var RKEYS = ['streak', 'rate', 'done'];
  function pctOk(v) { v = +v; return isFinite(v) && v >= 5 && v <= 30 && v % 5 === 0 ? v : null; }
  function routineTag(p, key) {
    if (!p || typeof p !== 'object' || !ROUTINE[key]) return null;
    var v = pctOk(p[key]);
    return v == null ? null : { key: key, p: v, label: ROUTINE[key], text: ROUTINE[key] + ' 상위 ' + v + '%' };
  }
  /* 가장 좋은 항목 하나 (퍼센트가 작은 것 · 같으면 연속 → 정시 → 낸 날 순) */
  function routineBest(p) {
    var best = null;
    RKEYS.forEach(function (k) { var t = routineTag(p, k); if (t && (!best || t.p < best.p)) best = t; });
    return best;
  }

  /* 기록에 붙은 반 기준으로 셈 (AppWeek.under · 코치룸 학생마다 · 20261229e) — 붙지 않은 기록은 그대로 */
  function byData(fn) { return function () { var a = arguments, s = this; return global.AppWeek && AppWeek.under ? AppWeek.under(a[0], function () { return fn.apply(s, a); }) : fn.apply(s, a); }; }
  global.NoteStats = { WAIT: WAIT, LABEL: LABEL, className: className, clsShort: clsShort, pastList: pastList, gradeOf: gradeOf, monthOf: monthOf, sameCls: sameCls,
    splitPast: splitPast, monthDays: byData(monthDays), hwList: byData(hwList), hwItems: byData(hwItems), clsManaged: clsManaged, clsKind: clsKind, clsLive: clsLive, clsMonths: clsMonths, hubLive: hubLive, appLive: appLive, enrolled: enrolled, susList: susList, regOf: function (data, today) { return (hwItems(data, today).reg) || { ok: [], bad: [] }; }, hwOn: hwOn, ST_TXT: ST_TXT, nameShort: nameShort, doneDays: doneDays, doneAll: doneAll, rate4: rate4, ROUTINE: ROUTINE, routineTag: routineTag, routineBest: routineBest,
    firstDay: firstDay, marathonDay: marathonDay, streak: byData(streak), streakAll: byData(streakAll), badges: badges, show: show,
    periodName: periodName, rateLabel: rateLabel, wavg: wavg, rate: byData(rate), rateIn: byData(rateIn), totalAll: totalAll };
})(window);

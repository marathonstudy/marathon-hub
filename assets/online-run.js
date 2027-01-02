/* ============================================================
   online-run.js — 온라인 마라톤 구간 (20261117b · 앱 실제 코드 기준으로 다시)

   이미 받아 둔 앱 기록(app_records — 날짜별 제출 calendar · 과제 history · 강별 lectures · 반 정보 classes)만 쓴다. 앱 · 앱 DB 는 건드리지 않는다.

   ① 앱 기준 구간 (학생 · 학부모 · 직원 모두) — 앱과 똑같이
      · 앱 shared/sections.ts calculateSections — 총 일수 = 종료일 - 시작일 + 1(getSectionOnTimeStats 와 같게) · 27일 이상이고 has_sections 반만 3구간
        baseSize = floor(총 일수 / 3) · 1구간 1 ~ base · 2구간 base+1 ~ 2base · 3구간 2base+1 ~ 총 일수(나머지는 3구간) · 회차 = 강 번호(lectures.order)
      · 앱 server/storage.ts getSectionOnTimeStats — 구간 안의 열린 숙제 중 정시(isLate=false) 제출 비율 · 기준(반 refund_threshold → 시스템 → 70) 이상이면 그 구간 환급 가능
        허브는 강마다 앱이 준 「열린 숙제 수(totalHomework) · 정시 제출 수(onTimeHomework)」를 구간마다 더한다
        (앱 강별 정시 수는 「마지막 제출」 기준 · 구간 판정은 「정시 제출이 하나라도」 기준 — 같은 숙제를 늦게 다시 낸 경우만 다를 수 있음)
      · 반 시작 · 종료일 · 구간 반 여부 · 기준 % 를 앱이 아직 보내지 않으면 「앱 기록 확인 전」(지어내지 않음 · .local/replit_구간요청.md)
      · 학생 · 학부모 화면에는 기준 % · 금액 없이 「1구간 완주」처럼만 · 구간이 끝나야 「완주」(끝나기 전에는 「진행 중」)
   ② 허브 기준 (직원 화면만) — 날짜별 인증 + 골든패스(그 달 첫 미제출 1번) + 사정 인정(직원 체크) · 앱에는 없는 규칙
   ③ 영상 · 퀴즈는 판정에서 뺀다 — 「영상 열어 봄」(앱은 페이지만 열어도 완료) · 「퀴즈 답 제출」(앱은 채점 없음 · 앱이 보낼 때만) 참고 표시
   ④ 주말 — 앱처럼 숙제(강 번호)가 걸린 날이면 회차 · 아니면 「숙제 없는 날」
   ============================================================ */
(function (global) {
  'use strict';

  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var WK_MON = ['월', '화', '수', '목', '금', '토', '일'];   /* 날짜 칸 머리 — 홈 「이번 주」 · 달력 탭 한 달 모두 월요일부터 */
  var KIND = {
    ok:      { t: '정시 인증',  i: '✓',  c: 'ok' },
    excused: { t: '사정 인정',  i: '📋', c: 'ex' },
    golden:  { t: '골든패스',   i: '🎫', c: 'gp' },
    late:    { t: '늦은 인증',  i: '⏰', c: 'late' },
    miss:    { t: '미제출',     i: '·',  c: 'miss' },
    today:   { t: '오늘 진행 중', i: '🏃', c: 'today' },
    wait:    { t: '집계 중',    i: '',   c: 'wait' },        /* 앱 기록을 아직 받지 못한 날 · 세지 않음 (sync-pend.js · 20261222h) */
    future:  { t: '아직 안 옴', i: '',   c: 'fu' },
    nodata:  { t: '기록 없음',  i: '',   c: 'fu' },
    weekend: { t: '숙제 없는 날', i: '',  c: 'we' },
    off:     { t: '',           i: '',   c: 'off' }
  };
  var OKISH = { ok: 1, excused: 1, golden: 1 };

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function valid(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
  function dowOf(d) { return new Date(d + 'T00:00:00Z').getUTCDay(); }
  function isWeekend(d) { var w = dowOf(d); return w === 0 || w === 6; }
  function md(d) { return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)); }
  function mdw(d) { return md(d) + '(' + DOW[dowOf(d)] + ')'; }
  function ymOf(d) { return String(d || '').slice(0, 7); }
  function lastDay(ym) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function datesOf(ym) { var n = lastDay(ym), out = []; for (var i = 1; i <= n; i++) out.push(ym + '-' + (i < 10 ? '0' : '') + i); return out; }
  function shiftYm(ym, k) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + k; var d = new Date(Date.UTC(y, m, 1)); return d.toISOString().slice(0, 7); }
  function plus(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function monthName(ym) { return (+ym.slice(5, 7)) + '월'; }
  function todayKst() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function kst(v) {
    var t = Date.parse(v || '');
    if (!isFinite(t)) return null;
    var s = new Date(t + 9 * 3600000).toISOString();
    return { day: s.slice(0, 10), hm: s.slice(11, 16) };
  }

  /* 지문 제목 다듬기 (20261120d) — 앞의 [숙제인증] 같은 머리표 · 「11/20(금)」 같은 날짜 반복 · DAY 번호를 빼고 「독서 · 과학기술 · 지문 제목」
     (날짜 · DAY 는 줄 앞에 따로 보인다) · 다 지우면 원래 제목 그대로 */
  function cleanTitle(t) {
    var raw = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(), s = raw;
    if (!s) return '';
    s = s.replace(/^(\s*[\[［【〔][^\]］】〕]{0,24}[\]］】〕]\s*)+/, '');                       /* [숙제인증] [온라인] … */
    s = s.replace(/\(?\s*\d{1,2}\s*월\s*\d{1,2}\s*일\s*(\(\s*[일월화수목금토]\s*\))?\s*\)?/g, ' ');   /* 11월 20일(금) */
    s = s.replace(/(^|[\s·|,_\-\/(])\d{1,2}\s*[\/.]\s*\d{1,2}\s*(\(\s*[일월화수목금토]\s*\)|[일월화수목금토]요일)?(?=$|[\s·|,_\-\/)])/g, '$1 ');   /* 11/20(금) · 11.20 */
    s = s.replace(/\d{4}-\d{2}-\d{2}/g, ' ').replace(/(^|\s)\[?\d{6}\]?(?=\s|$)/g, '$1 ');          /* 2026-11-20 · 251120 */
    s = s.replace(/\bDAY\s*\d{1,3}\b|\b\d{1,3}\s*회차/gi, ' ').replace(/\(\s*\)/g, ' ');
    for (var i = 0; i < 2; i++) s = s.replace(/([가-힣A-Za-z)\]])\s*[-–—_|>\/]\s*([가-힣A-Za-z(\[])/g, '$1 · $2');
    s = s.replace(/\s+-\s+/g, ' · ').replace(/\s*·\s*/g, ' · ').replace(/(\s·\s){2,}/g, ' · ').replace(/\s+/g, ' ').replace(/^[\s·:\-|,]+|[\s·:\-|,]+$/g, '').trim();
    return s || raw;
  }

  /* 날짜별 앱 기록(지금 + 옛 기록) · 강 번호별 과제 · 영상
     20261120d — 강 하나에 숙제가 여럿이면 모두(all) · 화면 DAY 번호 = 앱 lectureDisplayNumber 와 같게 반(1000 단위) 안에서 강 번호 순서(rank)
     (예전: 낸 숙제가 없으면 강 번호 % 1000 을 DAY 로 써서 강 번호에 빈 번호가 있으면 앱 DAY 와 어긋났다) */
  function index(data) {
    data = data || {};
    var old = data.old && typeof data.old === 'object' ? data.old : {};
    var cal = {}, hist = {}, lec = {}, all = {}, rank = {};
    [].concat(old.calendar || [], data.calendar || []).forEach(function (c) { if (c && valid(c.date)) cal[c.date] = c; });
    [].concat(old.history || [], data.history || data.recent || []).forEach(function (h) {
      if (!h || h.order == null) return;
      var k = String(+h.order), cur = hist[k];
      /* 대표 숙제 — 낸 것 중 가장 이른 것(20261120d: 안 낸 숙제의 빈 제출 시각 "" 이 가장 이른 값으로 잡혀 안 낸 둘째 숙제가 대표가 되던 것 고침) */
      var hs = String(h.submittedAt || ''), cs = cur ? String(cur.submittedAt || '') : '';
      if (!cur || (hs && (!cs || hs < cs))) hist[k] = h;
      /* 같은 숙제(앱 id · 없으면 제목)는 한 번 — 낸 쪽을 남긴다 */
      var L = all[k] || (all[k] = []), id = h.id != null ? 'i' + h.id : 't' + String(h.title || ''), j = -1;
      for (var q = 0; q < L.length; q++) if (L[q].__id === id) { j = q; break; }
      var row = Object.assign({}, h, { __id: id });
      if (j < 0) L.push(row);
      else if (!L[j].submittedAt && h.submittedAt) L[j] = row;
    });
    Object.keys(all).forEach(function (k) {
      all[k].sort(function (a, b) { return (+a.io || 0) - (+b.io || 0) || String(a.title || '').localeCompare(String(b.title || '')); });
    });
    var byOff = {};
    (data.lectures || []).forEach(function (l) {
      if (!l || l.order == null) return;
      lec[String(+l.order)] = l;
      var o = +l.order; if (!(o > 0 && o < 100000)) return;
      (byOff[Math.floor(o / 1000)] = byOff[Math.floor(o / 1000)] || []).push(o);
    });
    Object.keys(byOff).forEach(function (f) { byOff[f].sort(function (a, b) { return a - b; }).forEach(function (o, i) { if (!rank[String(o)]) rank[String(o)] = i + 1; }); });
    return { cal: cal, hist: hist, lec: lec, all: all, rank: rank };
  }

  /* ---------- 월별 마라톤 기간 규칙 (20261204f · 서버 migration-143 _mh_month · _mh_span · _mh_meta 와 같은 규칙) ----------
     반 이름(앱 반 이름 · 없으면 코치룸 반 이름)에 「N월」이 있으면 언제나 그 달 1일 ~ 말일(앱에서 11/30 에 미리 열어도 12월 반은 12/1 ~ 12/31)
     「N월」이 없는 시즌 반(파이널 VOL.1 · 썸머 · 윈터 …)만 앱 openDate ~ closeDate 그대로 · 해는 앱 날짜(가운데)에 가장 가까운 그 달 */
  function monthOfName(name) { var m = /(?:^|[^0-9])([0-9]{1,2})\s*월/.exec(String(name == null ? '' : name)); var n = m ? +m[1] : 0; return n >= 1 && n <= 12 ? n : null; }
  function dayNum(d) { return Math.round(Date.parse(d + 'T00:00:00Z') / 864e5); }
  function span(m, open, close) {
    var o = valid(open) ? open : '', c = valid(close) ? close : '';
    var ref = o && c ? plus(o, Math.floor((dayNum(c) - dayNum(o)) / 2)) : (o || c);
    if (!(m >= 1 && m <= 12) || !ref) return { open: o, close: c };
    var best = '', y0 = +ref.slice(0, 4);
    for (var k = -1; k <= 1; k++) {
      var s = (y0 + k) + '-' + (m < 10 ? '0' : '') + m + '-01';
      if (!best || Math.abs(dayNum(s) - dayNum(ref)) < Math.abs(dayNum(best) - dayNum(ref))) best = s;
    }
    return { open: best, close: best.slice(0, 8) + String(lastDay(best.slice(0, 7))).padStart(2, '0') };
  }
  /* 앱 반 정보 — 앱에서 「클래스 정지」된 반(sus · 20261209d)은 지금 반 기간 · 반 묶음에서 뺌(모두 정지면 그대로 · app-sync mergeClasses 와 같은 규칙) */
  function clsOf(data) {
    var cs = (data && Array.isArray(data.classes) ? data.classes : []).filter(function (c) { return c && typeof c === 'object'; });
    return cs.some(function (c) { return !c.sus; }) ? cs.filter(function (c) { return !c.sus; }) : cs;
  }
  function metaSpan(info, name) {
    if (!info || typeof info !== 'object') return info;
    var m = monthOfName(info.title) || monthOfName(name);
    if (!m || !(valid(info.openDate) || valid(info.closeDate))) return info;
    var s = span(m, info.openDate, info.closeDate);
    if (s.open === info.openDate && s.close === info.closeDate) return info;
    var out = Object.assign({}, info, { openDate: s.open, closeDate: s.close });
    if (!('appOpenDate' in info)) { out.appOpenDate = info.openDate; out.appCloseDate = info.closeDate; }
    return out;
  }
  /* 짧은 반 이름 — 「파이널 VOL.1」 · 「11월 국어」 · 그 밖은 앞 12자 (러닝노트 앱 카드 · 지난 달 과제 버튼) */
  function shortName(name, m) {
    var raw = String(name || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    var vol = /(파이널|final)?\s*vol\.?\s*(\d+)/i.exec(raw);
    if (vol) return (vol[1] ? '파이널 ' : '') + 'VOL.' + vol[2];
    var subj = /(국어|수학|영어|과학|사회|독서|문학|언매|화작)/.exec(raw);
    if (m && subj) return m + '월 ' + subj[1];
    if (m) return m + '월';
    return raw.slice(0, 12);
  }
  /* 지금 반 기간 — 앱 반 정보(규칙대로) 중 오늘이 든 반(앱 classTitle 과 같은 반 먼저) · 없으면 가장 최근에 시작한 반 · 그것도 없으면 이번 달 1일 ~ 말일 */
  /* 관리 대상 반인지 (1 · 0) — 한 곳 NoteStats.clsManaged (없으면 모두 같게) */
  function man(t) { return global.NoteStats && NoteStats.clsManaged ? (NoteStats.clsManaged(t) ? 1 : 0) : 0; }
  /* 20270101f — 덤 반(체험반 · 조건달성형 반) — 서버 app-sync auxCls 와 같은 규칙(반 이름에 「체험」 · 앱 openType completion)
     정규 반이 있으면 지금 반 기간으로 고르지 않음(7/5 에 연 체험반이 2028년까지 열려 있어 1월 반 시작 전 12/28 에 지금 반이 되던 것) */
  function auxCls(c) { return !!c && typeof c === 'object' && (/체험/.test(String(c.title || c.classTitle || '')) || String(c.openType || '').toLowerCase() === 'completion'); }
  function curSpan(data, today) {
    data = data || {}; today = valid(today) ? today : todayKst();
    var ms = clsOf(data).map(function (c) { return metaSpan(c); })
      .filter(function (c) { return valid(c.openDate) && valid(c.closeDate) && c.openDate <= c.closeDate; });
    if (ms.some(function (c) { return !auxCls(c); })) ms = ms.filter(function (c) { return !auxCls(c); });
    var now = ms.filter(function (c) { return c.openDate <= today && today <= c.closeDate; });
    var ct = String(data.classTitle || '');
    /* 20261225g — 관리 대상 반(월별 · 썸머 · 윈터 마라톤 · NoteStats.clsManaged)을 앞에 — 「언어와 매체 8주완성」처럼 1년 내내 열린 반이 지금 반 · 「n/253일」이 되지 않게(서버 216 과 같음) */
    now.sort(function (a, b) { return (man(b.title) - man(a.title)) || ((b.title === ct) - (a.title === ct)) || (a.openDate < b.openDate ? 1 : a.openDate > b.openDate ? -1 : 0); });
    var pick = now[0] || ms.filter(function (c) { return c.openDate <= today; }).sort(function (a, b) { return (man(b.title) - man(a.title)) || (a.openDate < b.openDate ? 1 : -1); })[0] || null;
    if (!pick) { var ym = ymOf(today); return { open: ym + '-01', close: ym + '-' + String(lastDay(ym)).padStart(2, '0'), title: '', m: +ym.slice(5, 7), def: true }; }
    var m = monthOfName(pick.title);
    return { open: pick.openDate, close: pick.closeDate, title: String(pick.title || ''), m: m, off: +pick.off || 0, def: false };
  }
  /* 지금 반의 달 (20270101a · 한 곳) — 홈 바로가기 「n월 달력」 · 달력 탭이 처음 여는 달 · 과제 탭 「이번 달 활동」이 모두 이 값
     오늘이 반 기간 안이면 오늘 달 · 반이 끝났으면(오늘이 어느 반에도 없음) 그 반 마지막 달(12월 반을 1/1 에 열면 12월) · 반 정보가 없으면 오늘 달 */
  function curYm(data, today) {
    today = valid(today) ? today : todayKst();
    var sp = curSpan(data, today);
    if (sp.def || !valid(sp.close)) return ymOf(today);
    if (today <= sp.close) return weekYm(today, sp.open, sp.close);
    return ymOf(sp.close);
  }
  /* 달력이 처음 여는 달 (20270101f · 한 곳 — 온라인 달력 탭 · 현강 과제 탭 같은 규칙)
     이번 주(월 ~ 일)가 두 달에 걸치면 평일이 더 많은 달(그 주 수요일이 든 달) — 오늘 달보다 앞 달로만 · 그 수요일이 반 기간 [from, to] 안일 때만
     예) 1/1(금) — 이번 주 12/28 ~ 1/3 · 수요일 12/30 → 12월(이번 주 기록이 바로 보임) · 월별 온라인 반(1월 반 1/1 시작)은 12/30 이 기간 밖이라 1월 그대로 */
  function weekYm(today, from, to) {
    if (!valid(today)) return ymOf(todayKst());
    var w = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7, wed = plus(today, 2 - w);
    return ymOf(wed) < ymOf(today) && (!valid(from) || wed >= from) && (!valid(to) || wed <= to) ? ymOf(wed) : ymOf(today);
  }

  /* ---------- ① 앱 기준 구간 ---------- */
  /* 앱 calculateSections 그대로 */
  function sectionsOf(totalDays) {
    if (!(totalDays > 26)) return [];
    var b = Math.floor(totalDays / 3);
    return [{ no: 1, s: 1, e: b }, { no: 2, s: b + 1, e: b * 2 }, { no: 3, s: b * 2 + 1, e: totalDays }];
  }
  /* 반(강 번호 묶음)마다 — data.classes(앱 반 정보 · off = 강 번호 띄움) · 없으면 강 번호로 묶음만 */
  function groups(data) {
    data = data || {};
    var lec = (data.lectures || []).filter(function (l) { return l && +l.order > 0 && +l.order < 100000; });
    var metas = clsOf(data).map(function (c) { return metaSpan(c); });   /* 20261204f — 월별 마라톤 기간 규칙 · 20261209d 정지 반 뺌 */
    var offs = {};
    lec.forEach(function (l) { offs[Math.floor(+l.order / 1000) * 1000] = 1; });
    metas.forEach(function (m) { offs[+m.off || 0] = 1; });
    return Object.keys(offs).map(Number).sort(function (a, b) { return a - b; }).map(function (off) {
      var info = metas.filter(function (m) { return (+m.off || 0) === off; })[0] || null;
      var ls = lec.filter(function (l) { return Math.floor(+l.order / 1000) * 1000 === off; }).map(function (l) { return Object.assign({}, l, { raw: +l.order - off }); });
      return { off: off, info: info, lectures: ls };
    });
  }
  /* 한 반의 앱 기준 구간 */
  function appSections(g, today, cal) {
    var info = g.info || {}, out = { off: g.off, title: info.title || '', status: 'unknown', missing: [], secs: [], threshold: null, open: '', close: '' };
    if (!valid(info.openDate)) out.missing.push('반 시작일');
    if (!valid(info.closeDate)) out.missing.push('반 종료일');
    if (typeof info.hasSections !== 'boolean') out.missing.push('구간 반 여부');
    if (!(info.refundThreshold != null && isFinite(+info.refundThreshold))) out.missing.push('환급 기준');
    /* 반 날짜 — 그 반 강 번호가 걸린 날(앱 calendar)로 어림(표시용 · 판정에는 안 씀) */
    var ds = Object.keys(cal || {}).filter(function (d) { var o = +cal[d].order || 0; return o > 0 && o < 100000 && Math.floor(o / 1000) * 1000 === g.off; }).sort();
    out.days = ds;
    out.ym = valid(info.openDate) ? ymOf(info.openDate) : ds.length ? ymOf(ds[Math.floor(ds.length / 2)]) : '';
    if (out.missing.length) return out;
    out.open = info.openDate; out.close = info.closeDate; out.threshold = +info.refundThreshold;
    var total = Math.ceil((Date.parse(info.closeDate + 'T00:00:00Z') - Date.parse(info.openDate + 'T00:00:00Z')) / 864e5) + 1;
    out.totalDays = total;
    if (!info.hasSections || !(total > 26)) { out.status = 'nosec'; return out; }
    out.status = 'ok';
    var given = Array.isArray(info.sectionStats) ? info.sectionStats : null;
    out.fromApp = !!(given && given.length === 3);
    out.secs = sectionsOf(total).map(function (s) {
      var on = 0, n = 0, rate;
      var gv = out.fromApp ? given.filter(function (x) { return +x.section === s.no; })[0] : null;
      if (gv) { on = +gv.on || 0; n = +gv.n || 0; rate = +gv.rate || 0; }           /* 앱이 직접 계산한 값(getSectionOnTimeStats) — 그대로 */
      else {
        /* 20261204d · 141 — 마감(그날 밤 12시) 전 오늘 회차를 아직 안 냈으면 뺌 */
        var tc = cal && cal[today], tOrd = tc && !(tc.status === 'onTime' || tc.status === 'late') ? +tc.order || 0 : 0;
        /* 20261204f · 서버 143 — 미리 열린 날(반 시작일 전 · 12월 반의 11/30)에 걸린 강은 뺌(기록은 그대로) */
        var pre = {}; Object.keys(cal || {}).forEach(function (d) { if ((d < info.openDate || isWeekend(d)) && +cal[d].order > 0) pre[+cal[d].order] = 1; });   /* 20261206b · 147 — 토 · 일 강도 뺌(주중만) */
        g.lectures.forEach(function (l) { if (l.raw >= s.s && l.raw <= s.e && !(tOrd > 0 && +l.order === tOrd) && !pre[+l.order]) { n += +l.hwTotal || 0; on += +l.hwOnTime || 0; } });
        rate = n > 0 ? Math.round(on / n * 100) : 0;
      }
      var from = plus(info.openDate, s.s - 1), to = plus(info.openDate, s.e - 1);
      var ended = today > to, started = today >= from;
      var pass = rate >= out.threshold;
      return { no: s.no, s: s.s, e: s.e, from: from, to: to, on: on, n: n, rate: rate, pass: pass, ended: ended,
               state: !started ? 'wait' : !ended ? 'run' : pass ? 'done' : 'missed' };
    });
    return out;
  }
  /* 그 달의 반(앱 기준) — 그 달에 열린 반 · 없으면 null */
  function appOf(data, ym, today) {
    var ix = index(data), list = groups(data).map(function (g) { return appSections(g, today, ix.cal); });
    /* 20261225h — 체험 반(NoteStats.clsKind 'trial')은 제출률 반으로 고르지 않음(서버 217 _online_calc 와 같음) */
    var hit = list.filter(function (a) { return a.ym === ym && !(global.NoteStats && NoteStats.clsKind && NoteStats.clsKind(a.title) === 'trial'); });
    /* 20261225g — 같은 달에 반이 둘이면 관리 대상 반을 앞에(서버 216 _online_calc 와 같음) · 관리 대상이 없으면 예전처럼 마지막 */
    var hm = hit.filter(function (a) { return man(a.title); });
    return (hm.length ? hm : hit)[(hm.length ? hm : hit).length - 1] || null;
  }
  /* 기본 구간 (20261118c) — 앱 반 정보가 없으면(없음 · 확인 전) 온라인 반은 그 달 1일 ~ 말일(KST)을 반 기간으로
     앱 calculateSections 와 같이 3등분(나머지는 3구간) · 회차 = 숙제가 열린 날짜(그 달 며칠째) · 환급 기준 = 반 설정(허브 · 없으면 70)
     구간마다 열린 숙제(날짜 기록 · 오늘까지) 중 정시 제출 비율 · 앱 반 정보가 오면 자동으로 앱 값(def 없음) */
  var DEF_TH = 70;
  /* 오늘 과제 · 마감(그날 밤 12시 · 한국 시간) 전 · 아직 안 냄 → 제출률 · 구간 분모에서 뺌 (20261204d · 서버 migration-141 과 같은 규칙) */
  function pendToday(x, today) { return !!x && x.date === today && x.st !== 'onTime' && x.st !== 'late'; }
  function defaultApp(ym, today, days, th) {      /* days = compute 의 반 달력(20261118d) — 오늘까지 열린 날 · 정시 */
    var by = {}; (days || []).forEach(function (x) { by[x.date] = x; });
    var total = lastDay(ym), first = ym + '-01';
    th = th != null && isFinite(+th) ? +th : DEF_TH;
    var out = { off: 0, title: '', status: 'ok', def: true, missing: [], threshold: th, open: first, close: ym + '-' + String(total).padStart(2, '0'), totalDays: total, fromApp: false };
    out.secs = sectionsOf(total).map(function (s) {
      var on = 0, n = 0;
      for (var i = s.s; i <= s.e; i++) {
        var d = ym + '-' + (i < 10 ? '0' : '') + i, x = by[d];
        if (!x || !x.counted || d > today || pendToday(x, today) || x.kind === 'wait') continue;      /* 141 — 마감 전 오늘 아직은 뺌 · 집계 중도 뺌 */
        n++; if (x.kind === 'ok') on++;
      }
      var rate = n > 0 ? Math.round(on / n * 100) : 0, from = plus(first, s.s - 1), to = plus(first, s.e - 1);
      var ended = today > to, started = today >= from, pass = rate >= th;
      return { no: s.no, s: s.s, e: s.e, from: from, to: to, on: on, n: n, rate: rate, pass: pass, ended: ended,
               state: !started ? 'wait' : !ended ? 'run' : pass ? 'done' : 'missed' };
    });
    return out;
  }
  /* 연속 (20261118c · 서버 _online_calc 와 같은 규칙) — 끝에서부터
     · 숙제 있는 날(회차)만 · 오늘이 아직 안 낸 상태(마감 전)면 건너뜀 · 앞으로 올 날 건너뜀
     · 낸 날(정시 · 늦게 · 늦게 낸 날의 골든패스) +1 · 사정 인정은 끊지도 늘리지도 않음 · 안 낸 날(골든패스로 넘긴 미제출 포함)에서 끊김 */
  function streakOf(days, today) {
    var n = 0;
    for (var i = days.length - 1; i >= 0; i--) {
      var y = days[i];
      if (!y.counted || y.date > today || y.kind === 'today' || y.kind === 'future' || y.kind === 'wait') continue;   /* 집계 중은 끊지도 늘리지도 않음 */
      if (y.kind === 'excused') continue;
      var k = y.kind === 'golden' ? y.gpFrom : y.kind;
      if (k === 'ok' || k === 'late') n++; else break;
    }
    return n;
  }

  /* 볼 수 있는 달 — 앱 기록 첫 달 ~ 이번 달 · 최대 12달 */
  function months(data, today) {
    var ix = index(data), first = Object.keys(ix.cal).sort()[0] || '';
    var from = ymOf(first || today), to = ymOf(today), out = [];
    for (var ym = to; ym >= from && out.length < 12; ym = shiftYm(ym, -1)) out.push(ym);
    return out;
  }

  /* ---------- 날짜별 (달력) + ② 허브 기준 ----------
     o.staff — 골든패스 · 사정 인정 · 허브 기준 구간(직원만) · 학생 · 학부모는 날짜별 인증만 */
  function compute(data, ym, o) {
    o = o || {};
    var today = o.today || todayKst();
    ym = ym || ymOf(today);
    var ix = index(data), ex = {}, staff = !!o.staff;
    if (staff) (o.excuse || []).forEach(function (d) { if (valid(d)) ex[d] = 1; });
    var all = datesOf(ym), inCal = all.filter(function (d) { return ix.cal[d]; });
    var empty = !inCal.length;
    /* 반 달력 (20261118d · 서버 _online_calc 와 같은 규칙) — 학생 본인 기록의 날짜 칸이 아니라
       평일 전부(20261206b · 147 부터 주말은 세지 않음 · o.extra 는 받기만) · 앱 반 정보가 다 있으면 그 기간 안만
       학생마다 그 달 1일 또는 앱 기록 첫날 중 늦은 날부터 · 기록이 빠진 날은 「안 냄」 */
    var extra = {}; (o.extra || []).forEach(function (d) { if (valid(d)) extra[d] = 1; });
    var join = Object.keys(ix.cal).filter(function (d) { return +ix.cal[d].order > 0; }).sort()[0] || '';
    var app0 = appOf(data, ym, today), rOpen = app0 && valid(app0.open) ? app0.open : '', rClose = app0 && valid(app0.close) ? app0.close : '';
    /* 20261216c — 끝난 현강 반(ended-class.js) 「완주 기록」: o.range 기간 안 날짜만 셈 · 기간 밖은 빈칸 · 기본 구간 없음 */
    var rg = o.range && valid(o.range.from) && valid(o.range.to) ? o.range : null;
    var days = all.map(function (d) {
      var c = ix.cal[d] || null, order = c ? +c.order || 0 : 0, h = order ? ix.hist[String(order)] : null, l = order ? ix.lec[String(order)] : null;
      /* 20261206b · 서버 147 — 주중(월~금)만 센다 · 토 · 일은 앱에 내면 ✓ 만(제출 수 · 구간 · 제출률 · 연속에 넣지 않음 · 기호 설명 · 환급 기준과 같음) */
      /* 20270102a — 과제 없는 칸(앱 달력 강 번호 0 · none · AppWeek.noHw 한 곳)은 미제출로 세지 않음 — 빈칸 · 제출 수 · 구간에서 뺌 */
      var nh = !!(c && global.AppWeek && AppWeek.noHw && AppWeek.noHw(c));
      var counted0 = !nh && !isWeekend(d) && (!rOpen || d >= rOpen) && (!rClose || d <= rClose) && (!rg || (d >= rg.from && d <= rg.to));
      var counted = counted0 && (!join || d >= join);
      var x = { date: d, dow: dowOf(d), counted: counted, order: order, day: (h && +h.day > 0 ? +h.day : order ? (ix.rank[String(order)] || order % 1000) : 0), title: h ? String(h.title || '') : '',
                pre: counted0 && !counted,                                         /* 합류 전 (지문 목록 「합류 전」 · 20261120d) */
                items: order ? (ix.all[String(order)] || []) : [], hwN: l && +l.hwTotal > 0 ? +l.hwTotal : 0,   /* 그날 숙제 모두 · 앱이 알려 준 숙제 수 */
                genre: h && h.parts && h.parts[0] && h.parts[0].c ? String(h.parts[0].c) : '', correct: h && h.total ? +h.correct || 0 : null, total: h && h.total ? +h.total : null,
                at: h && h.submittedAt ? kst(h.submittedAt) : null, quiz: h && typeof h.quiz === 'boolean' ? h.quiz : null,
                vids: l && +l.videosTotal > 0 ? { done: +l.videosDone || 0, total: +l.videosTotal } : null, kind: 'off' };
      if (!counted) { x.kind = (c && !nh) || isWeekend(d) ? 'weekend' : 'off'; if (isWeekend(d) && c && (c.status === 'onTime' || c.status === 'late') && d <= today) x.wkDone = true; return x; }
      var st = c ? c.status : 'none';
      x.st = st;
      if (st === 'onTime') x.kind = 'ok';
      else if (ex[d]) x.kind = 'excused';
      else if (d > today) x.kind = 'future';
      else if (d === today) x.kind = st === 'late' ? 'late' : 'today';
      else x.kind = st === 'late' ? 'late' : 'miss';
      /* 집계 중 (20261222h · sync-pend.js) — 앱 기록을 받은 날 뒤 · 오늘 앞 평일에 아직 낸 기록이 없으면 ✕ 대신 「집계 중」 · 셈에서 뺌 */
      /* 오늘 칸 — 아직 안 냈고 받은 지 1시간이 넘었으면 「오늘」 밑에 작게 「집계 중」(표시만 · 셈 그대로) */
      if (x.kind === 'today' && global.SyncPend && SyncPend.todayWait && data && data.syncAt) x.tw = SyncPend.todayWait(data, data.syncAt, today);
      if (x.kind === 'miss' && (st === 'wait' || (global.SyncPend && data && data.syncAt && SyncPend.isPend(d, data.syncAt, today)))) x.kind = 'wait';
      return x;
    });
    var golden = null;
    if (staff && !empty) days.some(function (x) { if (x.counted && (x.kind === 'miss' || x.kind === 'late')) { x.gpFrom = x.kind; x.kind = 'golden'; golden = x.date; return true; } return false; });
    var cd = days.filter(function (x) { return x.counted; }), n = cd.length;
    /* 허브 기준 구간 — 회차를 3으로(앱처럼 나머지는 3구간) · 직원 화면만 */
    var hub = [];
    if (staff) {
      var b = Math.floor(n / 3), cuts = [[0, b], [b, b * 2], [b * 2, n]];
      cuts.forEach(function (ct, i) {
        var part = cd.slice(ct[0], ct[1]);
        var okN = part.filter(function (x) { return OKISH[x.kind]; }).length;
        var missN = part.filter(function (x) { return x.kind === 'miss' || x.kind === 'late'; }).length;
        var open = part.some(function (x) { return x.kind === 'future' || x.kind === 'today' || x.kind === 'wait'; });
        hub.push({ no: i + 1, from: part[0] ? part[0].date : '', to: part.length ? part[part.length - 1].date : '', n: part.length, ok: okN,
                   state: !part.length ? 'none' : missN ? 'missed' : !open ? 'done' : okN ? 'run' : 'wait' });
      });
    }
    /* 앱 기준 구간 · 달력의 구간 경계(회차 → 날짜) */
    var app = app0;
    /* 앱 반 정보가 없으면 기본 구간(그 달 1일 ~ 말일 · o.noDefault 면 예전처럼 「앱 기록 확인 전」) · 구간 반이 아니라고 앱이 알려 주면(nosec) 그대로 */
    if (!o.noDefault && !rg && (!app || app.status === 'unknown')) {
      app = defaultApp(ym, today, days, o.th);
      days.forEach(function (x) { if (x.counted) { var dn = +x.date.slice(8, 10); app.secs.forEach(function (s) { if (dn >= s.s && dn <= s.e) x.seg = s.no; }); } });
      app.secs.forEach(function (s) { if (s.no > 1) { var f = days.filter(function (x) { return x.seg === s.no; })[0]; if (f) f.segStart = s.no; } });
    } else if (app && app.status === 'ok') app.secs.forEach(function (s) {
      var first = null;
      days.forEach(function (x) { if (x.order && x.order < 100000 && Math.floor(x.order / 1000) * 1000 === app.off) { var r = x.order - app.off; if (r >= s.s && r <= s.e) { x.seg = s.no; if (!first) first = x; } } });
      if (first && s.no > 1) first.segStart = s.no;         /* 그 구간 첫 회차 날에 경계 표시 */
    });
    /* 20261120a (서버 _online_calc · migration-123 과 같은 규칙) — 구간마다 같은 기간 · 같은 판정 시점으로
       left = 남은 숙제(오늘 아직 · 앞으로) · hx = 오늘까지 골든패스 · 사정 인정 날(직원만) · pass = 앱 기준 · hpass = 허브 기준(정시 + 인정)
       반 현황표: pass ≠ hpass 일 때만 「허」 · 끝나기 전에 남은 숙제 없이 기준을 넘으면 「◕ 완주 예정」 */
    if (app && app.status === 'ok') app.secs.forEach(function (s) {
      var l = 0, hx = 0;
      days.forEach(function (x) {
        if (!x.counted || x.date < s.from || x.date > s.to) return;
        var me = x.kind === 'excused' ? (x.date > today ? 'future' : x.date === today && x.st !== 'late' ? 'today' : '') : x.kind;
        if (me === 'future' || me === 'today') l++;
        if (x.date <= today && (x.kind === 'golden' || x.kind === 'excused')) hx++;
      });
      var hr = hx === 0 ? s.rate : s.n > 0 ? Math.round(Math.min(s.on + hx, s.n) / s.n * 100) : 0;
      s.left = l; s.hx = hx; s.pass = s.rate >= app.threshold; s.hpass = hr >= app.threshold;
    });
    var streak = streakOf(days, today);
    return { ym: ym, today: today, days: days, app: app, hub: hub, golden: golden, streak: streak, n: n, empty: empty, staff: staff,
             todayDay: days.filter(function (x) { return x.date === today; })[0] || null,
             okN: cd.filter(function (x) { return x.kind === 'ok'; }).length, hubOkN: cd.filter(function (x) { return OKISH[x.kind]; }).length,
             exN: days.filter(function (x) { return x.kind === 'excused'; }).length, current: ym === ymOf(today) && !rg, sk: !!data.sk, ended: !!rg };
  }

  /* ---------- 화면 조각 ---------- */
  var NOTE = '<p class="orn-note">날짜 칸은 📝 숙제 제출만 · 🎬 영상 열어 봄 · 퀴즈는 참고로만 보여요 · 구간은 앱의 숙제 정시 제출 기록으로 정해져요</p>';
  var VID_NOTE = '언제 열었는지는 아직 앱에서 받지 못함';
  /* 20261203c · 스위치 vid2(migration-136) — 날짜마다 🎬 ✓ 시청 · ✕ 미시청 · 강의 없는 날 빈칸 · 오늘은 「오늘」 (판정 · 구간 · 환급은 그대로 · 보여 주기만) */
  function v2() { return true; }   /* 늘 켜짐 (20261204a) */
  function todayOf() { return global.DDay && global.DDay.today ? global.DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  var NOTE2 = '<p class="orn-note">날짜 칸 위 큰 표시는 📝 숙제 제출 · 아래 작은 🎬 는 영상(✓ 시청 ✕ 미시청 · 빈칸은 강의 없는 날) · 시청 = 앱에서 영상을 연 기록 기준 · 구간은 앱의 숙제 정시 제출 기록으로 정해져요</p>';
  function vidState(x, today) {
    if (!x || !x.counted || !x.vids || x.date > today) return '';
    if (x.vids.done >= x.vids.total) return 'done';
    return x.date === today ? 'today' : 'todo';
  }
  function vidMark(x, today) {
    var s = vidState(x, today);
    return s ? '<span class="orn-cal__v orn-cal__v--' + s + '" aria-hidden="true">' + (s === 'done' ? '🎬✓' : s === 'todo' ? '🎬✕' : '🎬') + '</span>' : '';
  }
  /* 20261207a — 겸반(달력에 강 번호가 없는 둘째 반) · 오늘 칸이 달력에 없을 때 — NoteStats.hwItems 의 그날 숙제 강으로 줄을 더한다(반 꼬리표 · 「영상 n/n일」 셈은 예전 그대로 달력 날짜만) */
  function lecExtra(data, r) {
    var NS = global.NoteStats; if (!NS || !NS.hwItems || !data) return [];
    var ix = index(data), have = {}, out = [];
    r.days.forEach(function (x) { if (x.order) have[x.order] = 1; });
    NS.hwItems(data, r.today).forEach(function (it) {
      var o = +it.h.order || 0, l = ix.lec[String(o)];
      if (o && it.cls) r.days.forEach(function (x) { if (x.order === o && !x.cls) x.cls = it.cls; });     /* 달력 줄에도 반 꼬리표 */
      if (!o || have[o] || it.date > r.today || ymOf(it.date) !== r.ym || isWeekend(it.date) || !l || !(+l.videosTotal > 0)) return;
      have[o] = 1;
      out.push({ date: it.date, title: it.h.title, day: +it.h.day || 0, cls: it.cls || '', extra: true, vids: { done: +l.videosDone || 0, total: +l.videosTotal }, counted: true });
    });
    return out;
  }
  function lecDaysHtml(r, data) {
    var base = r.days.filter(function (x) { return vidState(x, r.today); });
    var rows = base.concat(lecExtra(data, r)).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.extra ? 1 : 0) - (b.extra ? 1 : 0); });
    if (!rows.length) return '';
    var n = 0, d = 0;
    base.forEach(function (x) { var s = vidState(x, r.today); if (s !== 'today') { n++; if (s === 'done') d++; } });
    return '<section class="card orn-rec orn-vids"><h2 class="card-title">🎬 날짜별 영상 시청 <span class="card-note">' + esc(monthName(r.ym)) + ' · 영상 ' + d + '/' + n + '일 시청</span></h2>' +
      '<p class="orn-hint">✓ 시청 · ✕ 미시청 · 오늘은 아직 세지 않아요 · 시청 = 앱에서 영상을 연 기록 기준</p>' +
      '<ul class="orn-vids__ul">' + rows.map(function (x) {
        var s = vidState(x, r.today);
        return '<li class="' + (s === 'done' ? 'is-done' : '') + '"><span class="orn-vids__d num">' + esc(mdw(x.date)) + '</span>' +
          '<span class="orn-vids__t">' + (x.cls ? '<span class="orn-vids__c">' + esc(x.cls) + '</span> ' : '') + esc(cleanTitle(x.title) || (x.day ? 'DAY ' + x.day : md(x.date) + ' 강의')) + '</span><b>' + (s === 'done' ? '✓ 시청' : s === 'today' ? '오늘' : '✕ 미시청') + '</b></li>';
      }).join('') + '</ul></section>';
  }
  /* 🎬 강(회차)별 영상 열어 봄 (20261130a · 기록 탭) — 그 달 숙제가 걸린 강만 · DAY 최신순 · 앱은 영상 화면을 열면 「열어 봄」 */
  function lecVidsHtml(data, r) {
    if (v2()) { try { return lecDaysHtml(r, data); } catch (e) { if (global.MH_FLAGS && typeof global.MH_FLAGS.err === 'function') global.MH_FLAGS.err('ui_vid2'); } }
    var ix = index(data || {}), seen = {}, rows = [];
    r.days.forEach(function (x) {
      if (!x.counted || !x.order || x.date > r.today || seen[x.order]) return;
      var l = ix.lec[String(x.order)];
      if (!l || !(+l.videosTotal > 0)) return;
      seen[x.order] = 1;
      rows.push({ day: x.day, date: x.date, title: x.title, done: +l.videosDone || 0, total: +l.videosTotal });
    });
    if (!rows.length) return '';
    rows.reverse();
    var done = rows.filter(function (y) { return y.done >= y.total; }).length;
    return '<section class="card orn-rec orn-vids"><h2 class="card-title">🎬 강의 영상 열어 봄 <span class="card-note">' + esc(monthName(r.ym)) + ' · 강 ' + done + '/' + rows.length + '개 다 열어 봄</span></h2>' +
      '<p class="orn-hint">강(회차) 기준이에요 · ' + esc(VID_NOTE) + ' · 앱은 영상 화면을 열면 「열어 봄」으로 적어요</p>' +
      '<ul class="orn-vids__ul">' + rows.map(function (y) {
        return '<li class="' + (y.done >= y.total ? 'is-done' : '') + '"><span class="orn-vids__d num">' + (y.day ? 'DAY ' + y.day : esc(md(y.date))) + '</span>' +
          '<span class="orn-vids__t">' + esc(cleanTitle(y.title) || md(y.date) + ' 강의') + '</span><b class="num">' + y.done + '/' + y.total + '</b></li>';
      }).join('') + '</ul></section>';
  }
  /* 학생 · 학부모 — 앱 기준 (기준 % · 금액 없음) */
  function appLine(s) {
    /* 20261217g — 짧게: 완주는 꼬리표 「완주」만 · 「~12/20」 · 「12/21 시작」 (이모지 없음) */
    if (s.state === 'done') return '';                 /* 완주 — 오른쪽 보라 「완주」 꼬리표 하나만(아래 글 없음 · 같은 말 두 번 안 나오게) */
    if (s.state === 'missed') return s.no < 3 ? '이 구간은 아쉽게 놓쳤어요 · 다음 구간에서 다시 시작할 수 있어요' : '이 구간은 아쉽게 놓쳤어요 · 다음 클래스에서 다시 시작할 수 있어요';
    if (s.state === 'run') return '~' + md(s.to);
    return md(s.from) + ' 시작';
  }
  function appSegsHtml(app, o) {
    o = o || {};
    if (!app || app.status === 'unknown') return '<div class="orn-wait"><b>앱 기준 구간 · 앱 기록 확인 전</b><span>구간은 앱에서 반 정보를 받은 뒤 보여요</span>' +
      (o.staff && app ? '<small>없는 값: ' + esc(app.missing.join(' · ')) + '</small>' : '') + '</div>';
    if (app.status === 'nosec') return '<div class="orn-wait"><b>이 클래스는 구간 없이 진행돼요</b>' + (o.staff ? '<small>총 ' + app.totalDays + '일 · 구간 반 ' + (app.totalDays > 26 ? '아님' : '아님(26일 이하)') + '</small>' : '') + '</div>';
    /* 기본 구간(앱 반 정보 없음 · 그 달 1일 ~ 말일) — 직원 화면에만 작은 「기본」 · 학생 · 학부모는 표시 없이 같은 값 (20261118c) */
    return (o.staff && app.def ? '<p class="orn-def"><span class="orn-def__b">기본</span> 앱 반 정보가 없어 그 달 1일 ~ 말일 · 환급 기준 ' + esc(app.threshold) + '%로 계산했어요 (앱 값이 오면 자동으로 바뀜)</p>' : '') +
      '<ol class="orn-segs">' + app.secs.map(function (s) {
      var pct = s.n ? Math.round(s.on / s.n * 100) : 0;
      return '<li class="orn-seg orn-seg--' + s.state + '"><div class="orn-seg__h"><b>' + s.no + '구간</b><span class="num">' + esc(app.def ? md(s.from) + '~' + md(s.to) : s.s + '~' + s.e + '회차') + '</span>' +
        (o.staff ? '<span class="orn-seg__n num">정시 ' + s.on + '/' + s.n + ' · ' + s.rate + '% (기준 ' + app.threshold + '%)</span>' : '<span class="orn-seg__n num">정시 제출 ' + s.on + '/' + s.n + '</span>') +
        (s.state === 'done' ? '<span class="orn-seg__done">완주</span>' : '') +
        (o.staff && s.state === 'run' ? '<span class="orn-seg__run">' + (s.pass ? '지금 기준 넘음' : '지금 기준 아래') + '</span>' : '') + '</div>' +
        '<div class="orn-bar" role="img" aria-label="' + s.no + '구간 정시 제출 ' + s.on + '/' + s.n + '"><i style="width:' + pct + '%"></i></div>' +
        (function () { var tx = o.staff ? (s.state === 'done' ? '환급 가능' : s.state === 'missed' ? '환급 기준 아래로 끝남' : s.state === 'run' ? '진행 중 · ' + md(s.to) + '까지' : md(s.from) + '부터') : appLine(s); return tx ? '<p class="orn-seg__t">' + esc(tx) + '</p>' : ''; })() + '</li>';
    }).join('') + '</ol>';
  }
  function todayHtml(r) {
    var x = r.todayDay;
    if (!r.current) return '';
    if (!x || !x.counted) return '<div class="orn-stat"><span><b>오늘의 지문</b>오늘은 숙제가 없는 날이에요</span></div>';
    var t = x.kind === 'ok' ? '오늘 정시 인증 ✓' + (x.at ? ' · ' + x.at.hm : '') : x.kind === 'late' ? '오늘은 지각 인증했어요' : x.kind === 'excused' ? '사정 인정 날이에요' : '아직 인증 전 · 오늘 밤 12시까지';
    return '<div class="orn-stat"><span><b>오늘의 지문' + (x.day ? ' · ' + x.day + '회차' : '') + '</b>' + esc(t) + '</span></div>';
  }
  /* 홈 맨 위 카드 (학생 · 학부모) — 20261117c: 오늘의 지문(제목 · 장르는 앱에 있으면) · 「오늘도 완주!」 · 연속 · 구간 진행 · 구간 완주 배지 · 마라토니 · 마라부기 한마디
     학부모(o.parent) — 맨 위 한 줄 요약(이번 달 인증 n일 · 연속 n일 · 구간) + 같은 구간 + 카카오톡 채널 안내 */
  var KAKAO = '궁금한 점은 카카오톡 채널 <b>jh국어연구소</b>로 문의해 주세요';
  function secLine(app) {
    if (!app || app.status === 'unknown') return '구간 · 앱 기록 확인 전';
    if (app.status === 'nosec') return '구간 없는 클래스';
    var run = app.secs.filter(function (s) { return s.state === 'run'; })[0], done = app.secs.filter(function (s) { return s.state === 'done'; }).map(function (s) { return s.no; });
    return (done.length ? done.join('·') + '구간 완주' : '') + (run ? (done.length ? ' · ' : '') + run.no + '구간 달리는 중' : '') || '구간 시작 전';
  }
  function badgesHtml(app) {
    if (!app || app.status !== 'ok') return '';
    var done = app.secs.filter(function (s) { return s.state === 'done'; });
    return done.length ? '<div class="orn-badges">' + done.map(function (s) { return '<span class="orn-badge">' + s.no + '구간 완주</span>'; }).join('') + '</div>' : '';
  }
  function monthBar(r) {
    if (r.app && r.app.status === 'ok') return '';
    var past = r.days.filter(function (x) { return x.counted && x.date <= r.today && !pendToday(x, r.today); }).length, pct = past ? Math.round(r.okN / past * 100) : 0;
    return '<div class="orn-mbar"><span class="num">지금까지 ' + past + '회차 중 정시 인증 ' + r.okN + '회</span><span class="orn-bar"><i style="width:' + pct + '%"></i></span></div>';
  }
  /* 마라토니(장난스럽고 감각적) · 마라부기(차분하고 꾸준) 한마디 — 상황별 · 꼭 · 반드시 · 무조건 · 꾸짖는 말 없음 */
  function talkOf(r) {
    var cd = r.days.filter(function (x) { return x.counted && x.date < r.today; }), last = cd[cd.length - 1];
    var justDone = r.app && r.app.status === 'ok' ? r.app.secs.filter(function (s) { return s.state === 'done' && plus(s.to, 7) >= r.today; }).pop() : null;
    if (justDone) return { who: 'maratoni', t: justDone.no + '구간 결승선 통과! 박수 짝짝짝, 다음 구간도 같이 뛰어 보자고~' };   /* 20261217g 이모지 없음 */
    if (last && (last.kind === 'miss' || last.kind === 'late') && r.current) return { who: 'marabugi', t: '어제는 쉬어 갔네요. 괜찮아요, 오늘 한 지문부터 천천히 다시 걸어가요.' };
    if (r.streak >= 3) return (r.streak % 2) ? { who: 'maratoni', t: '이번 달 벌써 ' + r.streak + '회 연속! 발바닥에 불붙었다! 이 리듬 그대로 가 보자!' } : { who: 'marabugi', t: '이번 달 ' + r.streak + '회째 이어지고 있어요. 꾸준함이 제일 멀리 가요.' };
    return (+r.today.slice(8) % 2) ? { who: 'maratoni', t: '오늘 지문 한 판 어때? 한 지문이면 몸풀기 끝!' } : { who: 'marabugi', t: '오늘도 한 지문, 한 걸음씩이면 충분해요.' };
  }
  function talkHtml(r, base) {
    var x = talkOf(r), nm = x.who === 'maratoni' ? '마라토니' : '마라부기';
    return '<div class="orn-talk orn-talk--' + x.who + '"><img class="orn-talk__img" src="' + esc((base || '../assets/chars/') + x.who + '.png') + '" alt="" width="40" height="40" loading="lazy"><p><b>' + nm + '</b>' + esc(x.t) + '</p></div>';
  }
  function cardHtml(r, o) {
    o = o || {};
    if (o.parent) {
      var sum = '이번 달 인증 ' + r.okN + '일 · 이번 달 연속 ' + r.streak + '일 · ' + secLine(r.app);   /* 「이번 달」 기준이라 이름에 붙임 · 반 넘어 이어 센 연속은 홈 · 배지 탭(NoteStats.streakAll · 20261206a) */
      return '<section class="gm-card orn-card orn-card--parent" id="ornCard" aria-label="이번 달 요약"><div class="orn-card__h"><h2 class="gm-h">' + esc(monthName(r.ym)) + ' 한눈에</h2></div>' +
        '<p class="orn-sum num">' + esc(sum) + '</p>' + (o.noSegs ? '' : appSegsHtml(r.app)) + monthBar(r) + badgesHtml(r.app) +
        '<p class="orn-kakao">' + KAKAO + '</p>' +
        (o.go ? '<button type="button" class="gm-link orn-card__go" data-orn-go="run">인증 달력 보기 ›</button>' : '') + '</section>';
    }
    var head = '<div class="orn-card__h"><h2 class="gm-h">' + esc(monthName(r.ym)) + ' 완주 현황</h2><span class="orn-card__s num">' + r.n + '회차 중 ' + r.okN + '회 정시 인증</span></div>';
    return '<section class="gm-card orn-card" id="ornCard" aria-label="이번 달 완주 현황">' + head +
      todayCardHtml(r) + (o.noSegs ? '' : appSegsHtml(r.app)) + monthBar(r) + badgesHtml(r.app) +
      '<div class="orn-stats"><div class="orn-stat"><span><b>이번 달 연속 인증</b><em class="num">' + r.streak + '일</em></span></div></div>' +
      /* 20261217g — 노란 안내 상자(NOTE) 없음 · 기호 설명은 「n월 날짜별 과제 · 영상」 제목 옆 ⓘ */
      talkHtml(r, o.base) +
      (o.go ? '<button type="button" class="gm-link orn-card__go" data-orn-go="run">완주 달력 보기 ›</button>' : '') +
    '</section>';
  }
  /* 오늘의 지문 카드 — 제목 · 장르는 앱 과제 기록에 있으면 · 인증하면 「오늘도 완주!」 */
  function todayCardHtml(r) {
    var x = r.todayDay;
    if (!r.current) return '';
    if (!x || !x.counted) return '<div class="orn-today orn-today--off"><div><b>오늘의 지문</b><p>오늘은 숙제가 없는 날이에요 · 주말 자율 과제(어휘테스트 · 모의고사)</p></div></div>';
    var done = x.kind === 'ok' || x.kind === 'late';
    return '<div class="orn-today' + (done ? ' is-done' : '') + '"><div><b>오늘의 지문'   /* 20261217g 📖 🎉 🌿 없음 */ + (x.day ? ' · DAY ' + x.day : '') + '</b>' +
      (x.title ? '<p class="orn-today__t">' + esc(cleanTitle(x.title)) + (x.genre ? ' <span class="orn-genre">' + esc(x.genre) + '</span>' : '') + '</p>' : '') +
      '<p>' + (x.kind === 'ok' ? '오늘도 완주! ✓' + (x.at ? ' · ' + esc(x.at.hm) + ' 인증' : '') : x.kind === 'late' ? '오늘도 완주! (조금 지각 인증)' : '아직 인증 전 · 오늘 밤 12시까지') + '</p>' +
      /* 오늘 낸 숙제 — 점수 줄 · 스스로 칭찬 · 발전 한 줄씩 (20261121a · hw-card.js) */
      (global.HwCard && x.items ? HwCard.todayHtml(x.items, { sk: r.sk }) : '') + '</div></div>';
  }

  /* 이번 달 지문 목록 (20261120d) — 반 달력에서 숙제가 열린 날을 DAY 순서대로 빠짐없이(오늘까지)
     · 하루에 숙제가 여럿이면 같은 날짜 아래 줄을 나눠 모두(앱이 준 숙제 수만큼 · 기록이 없는 숙제는 「기록 다시 받는 중」)
     · 안 낸 날 「미제출」(회색) · 합류 전 「합류 전」 · 제목은 cleanTitle · 한 줄 넘으면 말줄임 · 누르면 전체(data-orn-t)
     · 예전에 받아 둔 기록이라 제목이 비면 「기록 다시 받는 중」 · 직원 화면(o.staff · 미리보기)에는 [다시 받기] */
  var STALE = '기록 다시 받는 중';
  function itemKind(it, x) {
    if (it && it.submittedAt) return it.late ? 'late' : 'ok';
    if (!it) return x.kind;
    return x.kind === 'today' || x.kind === 'excused' || x.kind === 'future' || x.kind === 'wait' ? x.kind : x.kind === 'ok' || x.kind === 'late' ? 'miss' : x.kind === 'golden' ? 'miss' : x.kind;
  }
  function listRows(r) {
    var out = [];
    r.days.forEach(function (x) {
      if (x.date > r.today || !(x.counted || x.pre)) return;
      /* 합류 전 — 이어진 날은 한 줄로(「11/2(월) ~ 11/13(금) · 합류 전」) */
      if (x.pre) { var lp = out[out.length - 1]; if (lp && lp.kind === 'pre') { lp.to = x.date; lp.n++; } else out.push({ x: x, first: true, kind: 'pre', to: x.date, n: 1 }); return; }
      var its = (x.items || []).slice(), n = Math.max(its.length, x.hwN || 0, 1);
      for (var i = 0; i < n; i++) {
        var it = its[i] || null, t = it ? cleanTitle(it.title) : '';
        var live = !it && (x.kind === 'today' || x.kind === 'future');      /* 오늘 · 앞으로 — 앱이 아직 숙제를 안 보냄(예전 기록 아님) */
        out.push({ x: x, first: i === 0, it: it, kind: itemKind(it, x), title: t || (live ? '오늘의 지문' : ''), full: it ? String(it.title || '') : '', stale: !t && !live,
                   correct: it && +it.total > 0 ? +it.correct || 0 : null, total: it && +it.total > 0 ? +it.total : null });
      }
    });
    return out;
  }
  function listHtml(r, o) {
    o = o || {};
    var rows = listRows(r);
    if (!rows.length) return '';
    var stale = rows.filter(function (y) { return y.stale && y.kind !== 'pre'; }).length;
    var PRE = { t: '합류 전', c: 'pre' };
    return '<section class="card orn-list"><h2 class="card-title">📚 ' + esc(monthName(r.ym)) + ' 지문 목록</h2>' +
      (o.staff && stale ? '<p class="orn-stale">예전에 받아 둔 기록 ' + stale + '줄은 제목 · 정답 수가 비어 있어요 <button type="button" class="btn-ghost orn-stale__b" data-orn-refetch>다시 받기</button></p>' : '') +
      '<ul class="orn-list__ul">' + rows.map(function (y) {
        var x = y.x, K = y.kind === 'pre' ? PRE : (KIND[y.kind] || KIND.off);
        if (y.kind === 'pre') return '<li class="orn-list__r is-pre"><span class="orn-list__d num">' + esc(mdw(x.date)) + '</span><span class="orn-list__day num"></span>' +
          '<span class="orn-list__t orn-list__t--wait num">' + (y.n > 1 ? '~ ' + esc(mdw(y.to)) + ' · ' + y.n + '일' : '') + '</span><span class="orn-list__k orn-k--pre">' + PRE.t + '</span><span class="orn-list__s"></span></li>';
        var t = y.stale ? '' : y.title;
        /* 날짜를 누르면 그날 하루 활동 · 숙제 카드(20261121a · hub.js · hw-card.js) · 줄 끝에 오답정리 · 지문 장악 점수 작게 */
        var dcell = y.first ? (o.tap ? '<button type="button" class="orn-list__d orn-list__go num" data-orn-row="' + esc(x.date) + '" aria-expanded="false" aria-label="' + esc(mdw(x.date) + ' 하루 활동 보기') + '">' + esc(mdw(x.date)) + ' ›</button>'
                                     : '<span class="orn-list__d num">' + esc(mdw(x.date)) + '</span>') : '<span class="orn-list__d num"></span>';
        var chip = y.it && global.HwCard ? HwCard.chipHtml(y.it) : '';
        return '<li class="orn-list__r' + (y.first ? '' : ' orn-list__r--more') + '" data-orn-li="' + esc(x.date) + '">' +
          dcell + '<span class="orn-list__day num">' + (y.first && x.day ? 'DAY ' + x.day : '') + '</span>' +
          (t ? '<button type="button" class="orn-list__t" data-orn-t aria-expanded="false" title="' + esc(y.full || t) + '">' + esc(t) + '</button>'
             : '<span class="orn-list__t orn-list__t--wait">' + (y.kind === 'pre' || o.hideStale ? '' : STALE) + '</span>') +   /* 스위치 stale — 학생 · 학부모는 글자 없이 날짜와 「제출 · 미제출」만 (20261203b) */
          '<span class="orn-list__k orn-k--' + K.c + '">' + esc(K.t) + '</span>' +
          (y.total || chip ? '<span class="orn-list__s num">' + (y.total ? y.correct + '/' + y.total : '') + chip + '</span>' : '<span class="orn-list__s"></span>') + '</li>';
      }).join('') + '</ul></section>';
  }

  /* 나의 성장 (20261120d) — 지난 달 vs 이번 달 영역별 정답률 · 풀이 시간(앱에 있을 때만) · 본인 기록끼리만
     · 지난 달 기록이 없는 영역은 「— →」 대신 이번 달 값만 + 작게 「이번 달 첫 기록」
     · 모든 영역이 지난 달 기록 없음(첫 달)이면 제목 옆 「이번 달 기록」(화살표 없이)
     · 지난 달 값이 있으면 「72% → 83% ▲11」 · 오르면 초록 ▲ · 내리면 회색 ▼(빨강 없음)
     · 평균 풀이 시간도 같은 규칙(짧아짐 · 길어짐은 좋고 나쁨이 아니라 둘 다 회색)
     · 지난 달에 낸 과제는 있는데 영역 값이 하나도 없으면(예전 기록) 직원 화면에만 「지난 달 기록 다시 받기 필요 [다시 받기]」 */
  function growthHtml(data, today, o) {
    data = data || {}; o = o || {};
    var ym = ymOf(today), pm = shiftYm(ym, -1), by = {}, sec = {}, subN = {}, partN = {};
    [].concat((data.old && data.old.history) || [], data.history || []).forEach(function (h) {
      var k = h && h.submittedAt ? kst(h.submittedAt) : null;
      if (!k) return;
      var m = ymOf(k.day);
      if (m !== ym && m !== pm) return;
      subN[m] = (subN[m] || 0) + 1;
      (h.parts || []).forEach(function (p) { if (!p || !(+p.n > 0)) return; partN[m] = (partN[m] || 0) + 1; var b = (by[p.c] = by[p.c] || {}); var x = (b[m] = b[m] || { k: 0, n: 0 }); x.k += +p.k || 0; x.n += +p.n; });
      if (+h.sec > 0) { var s = (sec[m] = sec[m] || { t: 0, n: 0 }); s.t += +h.sec; s.n++; }
    });
    var names = Object.keys(by).filter(function (n) { return by[n][ym] || by[n][pm]; });
    var rate = function (x) { return x && x.n ? Math.round(x.k / x.n * 100) : null; };
    var mins = function (s) { return s && s.n ? Math.round(s.t / s.n / 60 * 10) / 10 : null; };
    var staleP = !!(subN[pm] && !partN[pm]);
    if (!names.length && !sec[ym] && !sec[pm]) return o.staff && staleP ? '<section class="card orn-rec orn-grow"><h2 class="card-title">🌱 나의 성장</h2>' + staleHtml() + '</section>' : '';
    var anyPrev = names.some(function (n) { return rate(by[n][pm]) != null; }) || mins(sec[pm]) != null;
    function staleHtml() { return '<p class="orn-stale">지난 달 기록 다시 받기 필요 <button type="button" class="btn-ghost orn-stale__b" data-orn-refetch>다시 받기</button></p>'; }
    function line(a, b, unit, flat) {
      if (a == null && b == null) return '';
      if (a == null) return '<span class="num"><b>' + b + unit + '</b> <small class="orn-first">이번 달 첫 기록</small></span><span></span>';
      if (b == null) return '<span class="num">' + a + unit + ' <small class="orn-first">지난 달 기록 · 이번 달은 아직</small></span><span></span>';
      var d = Math.round((b - a) * 10) / 10;
      return '<span class="num">' + a + unit + ' → <b>' + b + unit + '</b></span>' +
        '<span class="orn-d num ' + (d > 0 && !flat ? 'is-up' : d !== 0 ? 'is-down' : 'is-same') + '">' + (d > 0 ? '▲' + d : d < 0 ? '▼' + (-d) : '=') + (flat && d !== 0 ? unit : '') + '</span>';
    }
    return '<section class="card orn-rec orn-grow"><h2 class="card-title">🌱 나의 성장 <span class="card-note">' + esc(anyPrev ? monthName(pm) + ' → ' + monthName(ym) : '이번 달 기록') + ' · 내 기록끼리만</span></h2>' +
      (o.staff && staleP ? staleHtml() : '') +
      (names.length ? '<ul class="orn-grow__ul">' + names.map(function (n) {
        return '<li><span class="orn-grow__n">' + esc(n) + '</span>' + line(rate(by[n][pm]), rate(by[n][ym]), '%') + '</li>';
      }).join('') + '</ul>' : '') +
      (sec[ym] || sec[pm] ? '<ul class="orn-grow__ul orn-grow__ul--t"><li><span class="orn-grow__n">평균 풀이 시간</span>' + line(mins(sec[pm]), mins(sec[ym]), '분', true) + '</li></ul>' : '') +
    '</section>';
  }
  /* 학부모 — 앱 선생님 피드백 최근 1 ~ 2개(사람이 쓴 것만 · AI 피드백 없음) */
  function fbHtml(data) {
    var fb = (data && Array.isArray(data.fb) ? data.fb : []).filter(function (x) { return x && x.t; }).slice(0, 2);
    if (!fb.length) return '';
    return '<section class="card orn-rec orn-fb"><h2 class="card-title">💬 선생님 피드백 <span class="card-note">최근 ' + fb.length + '개</span></h2>' +
      fb.map(function (x) { return '<blockquote class="orn-fb__q"><p>' + esc(x.t) + '</p><footer class="num">' + esc([x.at ? md(x.at) : '', x.title || ''].filter(Boolean).join(' · ')) + '</footer></blockquote>'; }).join('') + '</section>';
  }

  /* ---------- 20261210a — 날짜 칸 하나(홈 「이번 주」 · 달력 탭 한 달 같이) ----------
     날짜 숫자 아래 칸을 좌우 둘로(테두리로 나눔) — 왼쪽 과제(● 정시 · ▲ 늦게 · ✕ 미제출 · 아직 안 온 날 · 숙제 없는 날 빈칸)
     오른쪽 영상(본 날만 ✓ · 안 본 날 빈칸) · 토 · 일 「주중 복습」(점선 · 앱에 냈으면 ✓) · 오늘 마감 전 「오늘」(✕ 로 세지 않음)
     판정은 compute 의 kind · vidState 그대로(새로 셈하지 않음) */
  var HW_SYM = { ok: '●', late: '▲', miss: '✕', golden: '🎫', excused: '📋' };
  function cellParts(x, today) {
    if (!x) return { k: 'pad', hw: '', v: '' };
    /* 수강 시작 전 날 (20261229n · hub.js startCell — 셈 시작일이 든 주의 그 앞 날) — 회색 「시작 전」 · 세지 않음 */
    if (x.preStart) return { k: 'pre', hw: '', v: '', t: '시작 전', sub: '', tip: '수강 시작 전 — 세지 않아요' };
    /* 과제 없는 날 칸(DayCell.off · 20261229f) — 현강 수업일 「수업」 + 출결 · 셈 그대로(counted)
       20261229g 앱 달력 따라 — 강 번호 있는 주말 「어휘」(냈으면 ✓) · 강 번호 0 · 달력에 없는 주말 · 평일 「복습」(✓ · ✕ 없음) · 합류 전 칸은 그대로 */
    var DC = global.DayCell, les0 = DC && DC.lessonAt ? DC.lessonAt(x.date) : null, les = les0 && !x.counted ? les0 : null;
    /* 수업일이면서 셈하는 과제일(화요일 줌 수업 · 20261229l) — 「수업」 + 1일 1지문 제출 표시 한 칸 · 칸 종류(k)는 과제 판정 그대로(셈 · 오늘 버튼 그대로) */
    if (les0 && x.counted && DC.lessonHw) {
      var lk = x.kind, lh = DC.lessonHw(les0, lk);
      return { k: lk, hw: HW_SYM[lk] || '', v: '', les: lh, tw: lk === 'today' && !!x.tw };
    }
    if (les) { var lo = DC.off({ lesson: les, date: x.date, ord: x.order != null ? +x.order > 0 : undefined }); return { k: 'class', hw: '', v: '', t: lo.t, sub: lo.sub, tip: lo.tip }; }   /* 수업일 주말 어휘 「수업 · 어휘」 (20261229h) */
    var ord = x.order != null ? +x.order > 0 : undefined;
    if (isWeekend(x.date) && !x.counted) {
      var wo = DC ? DC.off({ date: x.date, weekend: true, ord: ord, done: !!x.wkDone, online: !DC.lessonAt }) : { k: 'vocab', t: '어휘', sub: x.wkDone ? '✓' : '', tip: '주말 어휘 과제' };
      if (wo.k === 'blank') return { k: 'off', hw: '', v: '' };                    /* 앱 달력 밖(아직 기록 없는 날) — 날짜만 (20261229h) */
      return wo.k === 'vocab' ? { k: 'we', hw: '', v: '', done: !!x.wkDone, t: wo.t, sub: wo.sub, tip: wo.tip } : { k: 'rv', hw: '', v: '', t: wo.t, sub: '', tip: wo.tip };
    }
    if (DC && !x.counted && !x.pre && !x.nw && !ord && (x.kind === 'off' || x.kind === 'weekend')) { var ro = DC.off({ date: x.date, weekend: false, ord: false }); if (ro.k === 'blank') return { k: 'off', hw: '', v: '' }; return { k: 'rv', hw: '', v: '', t: ro.t, sub: '', tip: ro.tip }; }
    var k = x.counted ? x.kind : 'off', hw = HW_SYM[k] || (k === 'today' ? '오늘' : k === 'wait' ? '집계 중' : '');
    return { k: k, hw: hw, tw: k === 'today' && !!x.tw, v: x.counted && vidState(x, today) === 'done' ? '✓' : '' };
  }
  var CELL_TIP = { ok: '과제 정시 제출', late: '과제 지각 제출', miss: '과제 미제출', today: '오늘 — 밤 12시 마감 전(아직 세지 않음)', wait: '집계 중 — 앱 기록을 아직 받지 못한 날(세지 않음)', golden: '골든패스', excused: '사정 인정', future: '아직 안 온 날', off: '숙제 없는 날', weekend: '숙제 없는 날' };
  function cellHtml(x, today, o) {
    o = o || {};
    var p = cellParts(x, today), d = +x.date.slice(8), tap = x.kind !== 'future' || !!x.wkDone;   /* 예전 달력처럼 아직 안 온 날 빼고 모두 누름(토 · 일 · 합류 전도 그날 안내) */
    var nohw = p.k === 'we' || p.k === 'class' || p.k === 'rv' || p.k === 'pre';
    var lab = mdw(x.date) + ' · ' + (p.les ? p.les.t + ' · ' + p.les.tip : nohw ? p.t + ' · ' + p.tip : (CELL_TIP[p.k] || '') + (p.tw ? ' · 집계 중' : '') + (p.v ? ' · 영상 시청 ✓' : '')) + (x.seg ? ' · ' + x.seg + '구간' : '');
    var body = p.les
      ? '<span class="ocx__b ocx__b--class ocx__b--les">' + esc(p.les.t) + (p.les.sub ? '<b class="ocx__ls ocx__ls--' + p.k + '"> ' + esc(p.les.sub) + '</b>' : '') + '</span>'
      : nohw
      ? '<span class="ocx__b ocx__b--' + p.k + '">' + esc(p.t) + (p.sub ? '<b> ' + esc(p.sub) + '</b>' : '') + '</span>'
      : '<span class="ocx__b"><span class="ocx__h ocx__h--' + p.k + (p.hw === '오늘' || p.k === 'wait' ? ' ocx__h--txt' : '') + '">' + p.hw + (p.tw && global.SyncPend ? SyncPend.todaySub() : '') + '</span><span class="ocx__v">' + p.v + '</span></span>';
    var cls = 'ocx ocx--' + p.k + (p.les ? ' ocx--les' : '') + (x.date === today && !o.noToday && !nohw ? ' is-today' : '') + (o.open === x.date ? ' is-open' : '') + (x.pre ? ' is-pre' : '') + (x.segStart && o.seg ? ' is-segstart' : '');
    var inner = (x.segStart && o.seg ? '<span class="ocx__sg">' + x.segStart + '구간</span>' : '') + '<b class="ocx__d num">' + d + '</b>' + body;
    return tap && o.attr
      ? '<button type="button" class="' + cls + '" ' + o.attr + '="' + x.date + '" aria-label="' + esc(lab) + '"' + (o.open === x.date ? ' aria-pressed="true"' : '') + '>' + inner + '</button>'
      : '<span class="' + cls + '" title="' + esc(lab) + '"><span class="sr-only">' + esc(lab) + '</span>' + inner + '</span>';
  }
  /* 메달 달력 칸 (20261231f 4단계 · medal-cal.js) — 판정은 cellParts · vidState 그대로(새로 셈하지 않음) · 그리기만 메달로 */
  function medalCells(r) {
    return (r.days || []).map(function (x) {
      var p = cellParts(x, r.today), k = p.k;
      var c = { date: x.date, tap: x.kind !== 'future' || !!x.wkDone, today: x.date === r.today && !r.ended, future: x.kind === 'future' && !x.wkDone, hw: '', lec: '' };
      if (p.les) c.les = { k: 'class', t: p.les.t };
      if (k === 'we' || k === 'rv' || k === 'pre' || k === 'class') { c.txt = p.t; c.sub = p.sub || ''; if (k === 'pre') { c.pre = true; c.tap = false; } return c; }
      c.hw = k === 'ok' || k === 'golden' || k === 'excused' ? 'on' : k === 'late' ? 'late' : '';
      c.lec = x.counted ? vidState(x, r.today) : '';
      if (k === 'wait') c.txt = '집계 중';
      return c;
    });
  }
  /* 기호 설명 — 문단 대신 제목 옆 ⓘ (20261217e · 팀 피드백 · tip.js) · cellLegendHtml 은 예전 부르는 곳 위해 남김 */
  var CELL_TIP_TXT = '과제: ● 정시 · ▲ 지각 · ✕ 미제출\n영상: ✓ 시청 · 빈칸은 안 봄\n수업 = 현강 수업일 · 어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날\n「오늘」은 밤 12시 마감 전이라 아직 세지 않아요\n「집계 중」은 앱 기록을 아직 받지 못한 날이라 세지 않아요\n날짜를 누르면 그날 활동을 볼 수 있어요';
  function cellTip(name) { return global.InfoTip ? global.InfoTip.btn(CELL_TIP_TXT, name || '날짜 칸') : ''; }
  function cellLegendHtml() {
    return '<p class="ocx-legend"><span class="ocx-legend__k">과제</span> <i class="ocx-s ocx-s--ok">●</i> 정시 · <i class="ocx-s ocx-s--late">▲</i> 지각 · <i class="ocx-s ocx-s--miss">✕</i> 미제출' +
      ' <span class="ocx-legend__sep">/</span> <span class="ocx-legend__k">영상</span> <i class="ocx-s ocx-s--v">✓</i> 시청 · 빈칸 안 봄' +
      '<small>어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날 · 오늘은 밤 12시 마감 전이라 「오늘」 · 날짜를 누르면 그날 활동</small></p>';
  }
  /* 한 주(월 ~ 일) 칸 — run(ym) 은 그 달 compute 결과(화면과 같은 값) · 두 달에 걸친 주도 날짜마다 그 달 결과에서 */
  /* 월 ~ 일 7칸 (20261229f · DayCell) — 토 · 일은 「어휘」 칸(셈은 원래 주중만 · 147 · counted 그대로) */
  function weekDays(run, mon) {
    var by = {}, out = [];
    for (var i = 0; i < 7; i++) {
      var d = plus(mon, i), ym = ymOf(d);
      if (!by[ym]) by[ym] = run(ym) || { days: [] };
      out.push(by[ym].days.filter(function (x) { return x.date === d; })[0] || { date: d, dow: dowOf(d), counted: false, kind: isWeekend(d) ? 'weekend' : 'off' });
    }
    return out;
  }
  /* 홈 「이번 주」 — ◀ 지난주 · 2주 전 … · 지난 주를 볼 때만 ▶ · 칸 아래 그 주 한 줄(n/n일 제출 · 영상 n/n일 · 정답률) */
  function weekHtml(o) {
    /* 더 앞 주가 없으면(개강 주 · 20261228k) ◀ 자리만 남기고 숨김 — ▶ 와 같은 모양 */
    var head = '<div class="ocw-h">' + (o.prev ? '<button type="button" class="ocw-step" data-ocw-step="1" aria-label="지난주">◀</button>' : '<span class="ocw-step ocw-step--none" aria-hidden="true"></span>') +
      '<h2 class="ocw-t">' + esc(o.title) + cellTip('이번 주') + '</h2>' +
      (o.next ? '<button type="button" class="ocw-step" data-ocw-step="-1" aria-label="다음 주">▶</button>' : '<span class="ocw-step ocw-step--none" aria-hidden="true"></span>') + '</div>';
    return '<section class="card ocw" id="ocw" aria-label="' + esc(o.title) + '">' + head +
      '<div class="ocx-grid ocx-grid--wk" role="group" aria-label="날짜별 과제 · 영상">' + headW() +
        o.days.map(function (x) { return cellHtml(x, o.today, { attr: 'data-ocw-day', open: o.open }); }).join('') + '</div>' +
      (o.sum ? '<p class="ocw-sum num">' + o.sum + '</p>' : '') +
      (o.box ? '<div class="ocw-box">' + o.box + '</div>' : '') + '</section>';
  }

  /* 완주 달력 (학생 · 학부모 — 골든패스 · 사정 인정 없음) */
  function headW() { return global.DayCell ? DayCell.head('ocx-w') : WK_MON.map(function (w) { return '<span class="ocx-w">' + w + '</span>'; }).join(''); }
  function legend(staff) { return (staff ? ['ok', 'golden', 'excused', 'late', 'miss', 'today', 'weekend', 'future'] : ['ok', 'late', 'miss', 'today', 'weekend', 'future']); }
  function calHtml(r, o) {
    o = o || {};
    var mlist = o.months || [r.ym], i = mlist.indexOf(r.ym);
    var prev = i >= 0 && i < mlist.length - 1 ? mlist[i + 1] : '', next = i > 0 ? mlist[i - 1] : '';
    /* 20261210b — 한 달 칸도 홈 「이번 주」처럼 월요일부터(월 ~ 일) · 첫 줄 빈칸 = (요일 + 6) % 7 */
    /* 월 ~ 일 7칸 (20261229f · DayCell) — 첫 줄 빈칸 = 첫날의 (요일 + 6) % 7 · 마지막 줄 뒤 빈칸 · 토 · 일 「어휘」 */
    var wd = r.days;
    var first = wd[0] ? (dowOf(wd[0].date) + 6) % 7 : 0, cells = [];
    for (var k = 0; k < first; k++) cells.push('<span class="ocx ocx--pad" aria-hidden="true"></span>');
    /* 20261210a — 날짜 칸 모양 하나(cellHtml · 홈 「이번 주」와 같음) · 누르면 그날 활동은 예전 그대로(data-orn-day) */
    wd.forEach(function (x) { cells.push(cellHtml(x, r.today, { attr: 'data-orn-day', open: o.open, seg: true, noToday: !!r.ended })); });
    for (var tl = (7 - (first + wd.length) % 7) % 7; tl > 0; tl--) cells.push('<span class="ocx ocx--pad" aria-hidden="true"></span>');
    var open = o.open ? r.days.filter(function (x) { return x.date === o.open; })[0] : null;
    /* o.head — 달력 탭 맨 위 「N월 과제 요약」(◀ ▶ 달 넘기기를 그 제목에 하나로 · 20261210a) · 없으면 예전처럼 달력 위 ◀ ▶ */
    var nav = o.head ? '' : '<div class="orn-mnav"><button type="button" class="orn-mnav__b" data-orn-m="' + esc(prev) + '"' + (prev ? '' : ' disabled') + ' aria-label="지난 달">◀</button>' +
        '<h2 class="orn-mnav__t">' + esc(r.ym.slice(0, 4) + '년 ' + monthName(r.ym)) + ' 완주 달력' + cellTip('완주 달력') + '</h2>' +
        '<button type="button" class="orn-mnav__b" data-orn-m="' + esc(next) + '"' + (next ? '' : ' disabled') + ' aria-label="다음 달">▶</button></div>';
    return (o.head || '') + '<section class="card orn-calbox" id="ornCal">' + nav +
      (o.head ? '<h2 class="card-title orn-calbox__t">' + esc(monthName(r.ym)) + ' 날짜별 과제 · 영상' + cellTip('날짜별 과제') + '</h2>' : '') +
      (o.grid ? o.grid : '<div class="ocx-grid orn-cal" role="group" aria-label="날짜별 과제 · 영상">' + headW() + cells.join('') + '</div>' +   /* o.grid — 메달 달력(20261231f) */
      (open ? dayHtml(open, o.data, o.more) : '')) +
      (r.ended ? '' : '<div class="orn-calbox__segs">' + appSegsHtml(r.app) + '</div>') +   /* 끝난 반 완주 기록 — 구간 없음 (20261216c) */
    '</section>' + (o.mid || '') + listHtml(r, { staff: o.staff, hideStale: !o.staff && o.hideStale === true, tap: !!(o.data && global.HwCard) });
  }
  /* 20261209c — 앱 숙제 기록 없이 달력에만 낸 날(NoteStats.hwItems norec) — 하루 활동에도 같은 카드(「늦게 제출」 · 「앱 기록 없음」) */
  function norecOn(data, date) {
    var NS = global.NoteStats;
    return NS && NS.hwOn ? NS.hwOn(data, date).filter(function (x) { return x.h && x.h.norec; }).map(function (x) { return x.h; }) : [];
  }
  /* 날짜 칸 — 그날 지문 · 상태 + (앱 기록이 있으면) 하루 활동 타임라인 · 숙제 한 건 카드 (20261121a) */
  function dayHtml(x, data, more) {
    var base = dayBase(x);
    if (!data || !global.HwCard || !x.counted || x.pre || x.kind === 'future') return base;
    var its = (x.items && x.items.length ? x.items : HwCard.itemsOn(data, x.date)).filter(function (h) { return h && h.submittedAt; });
    if (!its.length) its = norecOn(data, x.date);
    /* DAY 상세 (20261130b) — 📝 그날 제출(사진 · 정답 · 점수 · 지각 · 영역별 · 제출 시각) → 🎬 그 강 영상 열어 봄 → ✍️ 그 주 내 점수
       (🎬 줄은 HwCard 가 📝 아래에 그리므로 위 칸(dayBase)에서는 뺀다)
       more — 「앱에서 자세히 보기 ↗」 작은 한 줄(hub.js appMoreHtml · 현강과 같은 부품 · 공유 링크 없는 학생은 빈 글 · 20261201a)
              앱 공유 리포트는 과제 한 건으로 바로 가는 주소가 없어 리포트 첫 화면으로 열린다 */
    return dayBase(x, true).replace(/<\/div>$/, '') + HwCard.dayHtml(data, x.date, { day: x.day, items: its }) + (more || '') + '</div>';
  }
  /* 지문 목록 줄 — 날짜를 누르면 그 줄 아래에 하루 활동 · 숙제 카드 (다시 누르면 접기 · 20261121a) */
  function rowTap(btn, r, data) {
    var date = btn.getAttribute('data-orn-row'), ul = btn.closest('ul'), open = btn.getAttribute('aria-expanded') === 'true';
    if (!ul) return;
    ul.querySelectorAll('.orn-list__x').forEach(function (n) { n.parentNode.removeChild(n); });
    ul.querySelectorAll('[data-orn-row]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    if (open) return;
    var x = (r.days || []).filter(function (d) { return d.date === date; })[0];
    var rows = ul.querySelectorAll('[data-orn-li="' + date + '"]'), last = rows[rows.length - 1];
    if (!x || !last) return;
    var li = document.createElement('li');
    li.className = 'orn-list__x';
    var its = (x.items || []).filter(function (h) { return h && h.submittedAt; });
    if (!its.length) its = norecOn(data, date);
    li.innerHTML = global.HwCard ? HwCard.dayHtml(data, date, { day: x.day, items: its }) : '';
    last.parentNode.insertBefore(li, last.nextSibling);
    btn.setAttribute('aria-expanded', 'true');
  }
  function dayBase(x, noVid) {
    var K = KIND[x.kind] || KIND.off, rows = [];
    if (!x.counted) rows.push(x.wkDone ? '주말 자율 과제를 냈어요 ✓ · 제출 수 · 구간 · 연속은 주중(월~금)만 세요' : x.kind === 'weekend' ? '숙제가 없는 날이에요' + (isWeekend(x.date) ? ' · 주말 자율 과제(어휘테스트 · 모의고사)' : '') : '지문이 없는 날이에요');
    else {
      var its = (x.items || []).filter(function (it) { return it && it.title; });
      if (its.length > 1) its.forEach(function (it) { rows.push('<b>' + esc(cleanTitle(it.title)) + '</b>' + (it.submittedAt ? '' : x.kind === 'today' ? ' <small>마감 전</small>' : ' <small>미제출</small>')); });
      else if (x.title) rows.push('<b>' + esc(cleanTitle(x.title)) + '</b>');
      rows.push((x.day ? x.day + '회차 · ' : '') + (x.seg ? x.seg + '구간 · ' : '') + esc(K.t));
      if (x.at) rows.push('인증 시각 ' + esc(md(x.at.day) + ' ' + x.at.hm));
      if (x.kind === 'golden') rows.push('골든패스로 인정(허브 기준)');
      if (x.kind === 'excused') rows.push('사정 인정(허브 기준)');
      if (x.kind === 'miss') rows.push('이 날은 인증이 없었어요');
      if (x.kind === 'wait') rows.push('앱 기록을 아직 받지 못했어요 · 받으면 바로 반영돼요 (제출 수에 넣지 않아요)');
      if (x.quiz != null) rows.push('퀴즈 답 ' + (x.quiz ? '제출' : '아직') + ' <small>(참고)</small>');
    }
    /* 📝 과제(숙제 제출)와 🎬 앱 강의 영상을 나눠서 (20261130a) — 영상은 날짜가 아니라 이 날 숙제가 걸린 강(회차) 기준 · 언제 열었는지는 앱이 아직 안 보냄 */
    var vs = v2() ? vidState(x, todayOf()) : '';
    var vid = !noVid && x.counted && x.vids ? (vs
      ? '<p class="orn-day__vid">🎬 영상 <b>' + (vs === 'done' ? '✓ 시청' : vs === 'today' ? '오늘' : '✕ 미시청') + '</b><small>앱에서 영상을 연 기록 기준</small></p>'
      : '<p class="orn-day__vid">🎬 ' + (x.day ? 'DAY ' + x.day + ' ' : '') + '강의 영상 열어 봄 <b class="num">' + x.vids.done + '/' + x.vids.total + '</b>' +
      '<small>강(회차) 기준 · ' + esc(VID_NOTE) + '</small></p>') : '';
    return '<div class="orn-day" id="ornDay"><p class="orn-day__d num">' + esc(mdw(x.date)) + '</p>' +
      (x.counted ? '<p class="orn-day__k">📝 과제</p>' : '') + rows.map(function (t) { return '<p>' + t + '</p>'; }).join('') + vid + '</div>';
  }

  /* 기록 탭 (학생 · 학부모) */
  function recordHtml(data, r, o) {
    o = o || {};
    data = data || {};
    var hist = [].concat((data.old && data.old.history) || [], data.history || data.recent || []);
    var parts = {}, tot = { k: 0, n: 0 }, rates = [];
    hist.forEach(function (h) {
      if (!h) return;
      if (h.correctRate != null && isFinite(+h.correctRate)) rates.push(+h.correctRate);
      (h.parts || []).forEach(function (p) {
        if (!p || !(+p.n > 0)) return;
        var b = parts[String(p.c || '기타')] || (parts[String(p.c || '기타')] = { k: 0, n: 0 });
        b.k += +p.k || 0; b.n += +p.n; tot.k += +p.k || 0; tot.n += +p.n;
      });
    });
    var list = Object.keys(parts).map(function (k) { var b = parts[k]; return { name: k, rate: Math.round(b.k / b.n * 100), k: b.k, n: b.n }; }).sort(function (a, b) { return b.n - a.n; });
    var sc = (o.scores || []).filter(function (x) { return x && (x.k === 'wrong' || x.k === 'text') && isFinite(+x.s); });
    function avg(k) { var v = sc.filter(function (x) { return x.k === k; }).map(function (x) { return +x.s; }); return v.length ? { a: Math.round(v.reduce(function (p, q) { return p + q; }, 0) / v.length), n: v.length } : null; }
    var w = avg('wrong'), t = avg('text');
    var app = r.app, doneN = app && app.status === 'ok' ? app.secs.filter(function (s) { return s.state === 'done'; }).length : null;
    /* 맨 위 — 이번 달 활동 한눈에 · 오답정리 · 지문 장악 평균 · 날짜별 추이 · 숙제 카드(최신순) (20261121a · hw-card.js) */
    /* 20261216c — 끝난 현강 반(o.ended = { title, months, done, days, on, rate }): 그 기간 달마다 숙제 목록 + 기간 숫자(낸 날 · 정시 · 정답률) · 완주 구간 · 이번 달 연속 없음 */
    var E = o.ended;
    /* o.noMonth (20261231f) — 이번 달 활동 · 숙제 카드는 과제 탭이 위에 따로 그림(hub.js monthSumsHtml · dayCardsHtml) */
    var html = (global.HwCard && !o.noMonth ? (E && E.months && E.months.length ? E.months : [r.ym]).map(function (ym) { return HwCard.monthHtml(data, ym, r.today); }).join('') : '') +
      (E ? '<section class="card orn-rec orn-rec--end"><h2 class="card-title">📒 ' + esc(E.title) + '</h2>' +
        '<div class="orn-kpis"><div><b class="num">' + E.done + '/' + E.days + '일</b><span>과제 낸 날</span></div>' +
        '<div><b class="num">' + (E.noDue ? '—' : E.on + '일') + '</b><span>정시 제출</span></div>' +   /* 마감 없는 현강 과제면 「—」 (20261225g) */
        '<div><b class="num">' + (E.rate == null ? '–' : E.rate + '%') + '</b><span>정답률</span></div></div></section>' :
      '<section class="card orn-rec"><h2 class="card-title">📒 ' + esc(monthName(r.ym)) + ' 기록</h2>' +
      '<div class="orn-kpis"><div><b class="num">' + r.okN + '회</b><span>정시 인증 (' + r.n + '회차 중)</span></div>' +
      '<div><b class="num">' + (doneN == null ? '확인 전' : doneN + '/3') + '</b><span>완주 구간</span></div>' +
      '<div><b class="num">' + r.streak + '일</b><span>이번 달 연속 인증</span></div></div></section>');
    html += lecVidsHtml(data, r);
    html += '<section class="card orn-rec"><h2 class="card-title">🎯 파트별 정답률 <span class="card-note">지금까지 누적</span></h2>' +
      (list.length ? '<ul class="orn-parts">' + list.map(function (p) {
        return '<li><span class="orn-parts__n">' + esc(p.name) + '</span><span class="orn-bar"><i style="width:' + p.rate + '%"></i></span><b class="num">' + p.rate + '%</b><small class="num">' + p.k + '/' + p.n + '문항</small></li>';
      }).join('') + '</ul><p class="orn-hint">지금까지 정답률 ' + (tot.n ? Math.round(tot.k / tot.n * 100) : 0) + '% · ' + tot.n + '문항</p>'
        : rates.length ? '<p class="orn-hint">지금까지 과제 정답률 평균 ' + Math.round(rates.reduce(function (p, q) { return p + q; }, 0) / rates.length) + '% · ' + rates.length + '개 과제</p>'
        : '<p class="orn-hint">과제를 내면 파트별 정답률이 쌓여요</p>') + '</section>';
    html += growthHtml(data, r.today, { staff: o.staff });
    if (o.parent) html += fbHtml(data);
    /* 왕 뽑기 점수(hub_scores) 칸 — 앱 선생님 점수(wa · tc)가 있으면 맨 위 「활동 한눈에」 평균과 겹치니 그릴 때만(20261121a) */
    var appSc = global.HwCard ? HwCard.avg(data, '', '') : null;
    if ((w || t) && !(appSc && (appSc.wa || appSc.tc))) html += '<section class="card orn-rec"><h2 class="card-title">✍️ 오답정리 · 지문 장악</h2><div class="orn-kpis">' +
      (w ? '<div><b class="num">' + w.a + '</b><span>오답정리 평균 · ' + w.n + '회</span></div>' : '') +
      (t ? '<div><b class="num">' + t.a + '</b><span>지문 장악 평균 · ' + t.n + '회</span></div>' : '') + '</div></section>';
    html += '<p class="orn-kakao">' + KAKAO + '</p>';
    return html;
  }

  /* ---------- 코치룸 (직원만) — 앱 기준(정시 제출률 · 기준 %) + 허브 기준(골든패스 · 사정 인정) ---------- */
  function hubSegsHtml(r) {
    return '<ol class="orn-segs orn-segs--hub">' + r.hub.map(function (g) {
      var pct = g.n ? Math.round(g.ok / g.n * 100) : 0;
      var t = g.state === 'done' ? '모든 회차 인정' : g.state === 'missed' ? '빠진 회차 있음' : g.state === 'run' ? '진행 중' : g.state === 'wait' ? '시작 전' : '';
      return '<li class="orn-seg orn-seg--' + g.state + '"><div class="orn-seg__h"><b>' + g.no + '구간</b><span class="num">' + (g.from ? esc(md(g.from) + '~' + md(g.to)) : '') + '</span><span class="orn-seg__n num">' + g.ok + '/' + g.n + '회</span></div>' +
        '<div class="orn-bar"><i style="width:' + pct + '%"></i></div><p class="orn-seg__t">' + esc(t) + '</p></li>';
    }).join('') + '</ol>';
  }
  function staffHtml(r, o) {
    o = o || {};
    var mlist = o.months || [r.ym], i = mlist.indexOf(r.ym);
    var prev = i >= 0 && i < mlist.length - 1 ? mlist[i + 1] : '', next = i > 0 ? mlist[i - 1] : '';
    var ex = {}; (o.excuse || []).forEach(function (d) { ex[d] = 1; });
    var rows = r.days.filter(function (x) { return x.counted; }).map(function (x) {
      var K = KIND[x.kind] || KIND.off, can = x.kind !== 'ok';
      return '<li class="orn-sd orn-k--' + K.c + '"><span class="num">' + esc(mdw(x.date)) + '</span><span class="orn-sd__k">' + esc(K.t) + (x.day ? ' · ' + x.day + '회차' : '') + '</span>' +
        '<label class="chk-inline orn-sd__ex"><input type="checkbox" data-orn-ex="' + x.date + '"' + (ex[x.date] ? ' checked' : '') + (can || ex[x.date] ? '' : ' disabled') + (o.busy ? ' disabled' : '') + '> 사정 인정</label></li>';
    }).join('');
    return '<div class="orn-staff"><div class="orn-mnav orn-mnav--sm"><button type="button" class="btn btn--sm" data-orn-sm="' + esc(prev) + '"' + (prev ? '' : ' disabled') + '>◀</button>' +
        '<b>' + esc(monthName(r.ym)) + '</b><button type="button" class="btn btn--sm" data-orn-sm="' + esc(next) + '"' + (next ? '' : ' disabled') + '>▶</button></div>' +
      '<h4 class="orn-sub">앱 기준 <small>앱과 같은 계산 · 학생 · 학부모 화면에 보이는 것(기준 % 는 직원만)</small></h4>' + appSegsHtml(r.app, { staff: true }) +
      '<h4 class="orn-sub">허브 기준 <small>골든패스 · 사정 인정 반영 · 직원만</small></h4>' + hubSegsHtml(r) +
      '<p class="orn-hint">골든패스 ' + (r.golden ? esc(mdw(r.golden)) : '안 씀') + ' · 사정 인정 ' + r.exN + '회 · 이번 달 연속 ' + r.streak + '회</p>' +
      (rows ? '<details class="orn-sdbox"' + (o.openList ? ' open' : '') + '><summary>날짜별 인증 · 사정 인정 체크</summary><ul class="orn-sdl">' + rows + '</ul>' +
        '<p class="orn-hint">시험 등으로 미리 알린 날만 체크해 주세요 · 허브 기준에만 반영돼요(앱 기준 · 학생 화면은 그대로)</p></details>' : '') +
      (o.msg ? '<p class="orn-hint" role="status">' + esc(o.msg) + '</p>' : '') +
    '</div>';
  }

  /* 반 표 한 줄 · CSV (직원) */
  function classRow(stu, ym, today, th, extra) {
    var r = compute(stu.data || {}, ym, { today: today, excuse: stu.excuse || [], staff: true, th: th, extra: extra || [] });
    return { id: stu.id, name: stu.name, linked: stu.linked !== false, r: r };
  }
  function appCell(a, no) {
    if (!a || a.status === 'unknown') return '앱 기록 확인 전';
    if (a.status === 'nosec') return '구간 없음';
    var s = a.secs[no - 1];
    return s.rate + '% ' + (s.state === 'done' ? '환급 가능' : s.state === 'missed' ? '기준 아래' : s.state === 'run' ? '진행 중' : '시작 전') + (a.def ? ' (기본)' : '');
  }
  function hubCell(g) { return !g || g.state === 'none' ? '' : g.state === 'done' ? '완주' : g.state === 'missed' ? '미완주' : g.state === 'run' ? '진행 중' : '시작 전'; }
  function csv(cls, ym, rows) {
    var q = function (v) { v = String(v == null ? '' : v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var head = ['반', '달', '이름', '앱 기준 1구간', '앱 기준 2구간', '앱 기준 3구간', '환급 기준 %', '허브 기준 1구간', '허브 기준 2구간', '허브 기준 3구간', '정시 인증 회', '회차', '골든패스', '사정 인정 회'];
    var out = [head].concat(rows.map(function (x) {
      var r = x.r, a = r.app;
      return [cls, ym, x.name, appCell(a, 1), appCell(a, 2), appCell(a, 3), a && a.threshold != null ? a.threshold : '',
              hubCell(r.hub[0]), hubCell(r.hub[1]), hubCell(r.hub[2]), r.okN, r.n, r.golden || '', r.exN];
    }));
    return out.map(function (r) { return r.map(q).join(','); }).join('\r\n');
  }

  global.OnlineRun = { auxCls: auxCls, monthOfName: monthOfName, span: span, metaSpan: metaSpan, shortName: shortName, curSpan: curSpan, curYm: curYm, weekYm: weekYm,
    compute: compute, months: months, groups: groups, appSections: appSections, sectionsOf: sectionsOf, appOf: appOf, defaultApp: defaultApp, streakOf: streakOf, DEF_TH: DEF_TH, pendToday: pendToday,
    cardHtml: cardHtml, cellTip: cellTip, medalCells: medalCells, vidState: vidState, secLine: secLine, calHtml: calHtml, cellHtml: cellHtml, cellParts: cellParts, weekDays: weekDays, weekHtml: weekHtml, cellLegendHtml: cellLegendHtml, dayHtml: dayHtml, rowTap: rowTap, recordHtml: recordHtml, listHtml: listHtml, listRows: listRows, cleanTitle: cleanTitle, growthHtml: growthHtml, fbHtml: fbHtml, talkOf: talkOf, KAKAO: KAKAO, staffHtml: staffHtml, appSegsHtml: appSegsHtml,
    classRow: classRow, csv: csv, appCell: appCell, hubCell: hubCell, KIND: KIND, monthName: monthName, shiftYm: shiftYm, ymOf: ymOf };
})(window);

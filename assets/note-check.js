/* ============================================================
   note-check.js — 러닝노트 자동 점검 (20261207b · migration-149)

   학생마다 러닝노트 화면끼리 숫자 · 상태가 어긋나는지 — 사람이 안 봐도 매일
   · 화면과 같은 함수(note-stats.js · hw-card.js · online-run.js · app-week.js)로 이미 받아 둔 앱 기록만 본다(앱 호출 · AI 없음)
   · 돌리는 곳: ① 밤 — 함수 note-check(서버가 이 파일을 그대로 읽어 돌림) ② 코치룸 「온라인 반 가져오기」 직후 ③ 코치룸 「러닝노트 점검 돌리기」
   · 남기는 것: 경고가 있는 학생의 id · 항목 코드 · 숫자만(이름 · 전화 · 글 · 사진 없음)

   항목(code)
     cnt    「n월 숙제」 「최신순 · N개」 ≠ 카드 수
     sort   최신순(날짜 내림차순)이 아님 · 오늘 마감 전 카드가 맨 위가 아님 · 마감 전 카드 수 ≠ 오늘 안 낸 숙제 수
     dual   겸반인데 앱 기록에 반이 하나뿐 · 반마다 카드가 다 있지 않음 · 반 꼬리표 없는 카드
     pend   오늘 안 낸 숙제가 「마감 전」이 아닌 「정시」 · 「미제출」로(하루 활동 · 달력 칸 · 상태)
     sum    홈 「과제 x/y일」 · 기록 「숙제 제출 N일 · 정시 N일」 · 달력 「이번 달 인증」이 서로 다름
     done   「지금까지 낸 날」이 이번 달 낸 날보다 적음
     streak 연속 일수 — 화면 값과 서버 요약표(146 · 같은 날 기준) 값이 다름
     drop   연속 일수가 하루 만에 3일 넘게 줄었는데 그 사이 안 낸 평일이 없음(반 이동 때 끊김)
     span   반 이름 「N월」과 기간(1일 ~ 말일)이 다름 · 코치룸 반 이름의 달과 앱 반의 달이 다름
     share  공유 토큰이 없음 · 지금 반 토큰이 아님
     wkend  주말을 셈 · 평일 낸 날 셈이 달력과 다름
     day    날짜마다 낸 날 다름 — 「n월 숙제」 카드 · 앱 날짜 칸(홈 퀘스트 · 기록 「낸 날」) · 달력이 날짜까지 같은지(개수만 같은 경우도) (20261209b)
     abil   능력치 카드 전체 정답률 · 등급 ≠ 분석 탭 정답률(같은 기간 · 문제 수 가중 평균) (20261209c)
     reg    반 등록 확인 필요 — 지금 반이 둘 이상인데 그중 이번 달 제출 0 인 반(다른 반에 제출이 있을 때만 · 러닝노트에는 그 반을 안 넣음 · 저장은 반 id 만) (20261208c)
   ============================================================ */
(function (global) {
  'use strict';

  var LABEL = {
    cnt: '「n월 숙제」 개수 ≠ 카드 수', sort: '최신순 · 오늘 카드 맨 위 아님', dual: '겸반 카드 · 반 꼬리표 빠짐', pend: '오늘 안 낸 숙제에 「정시」 · 「미제출」',
    sum: '홈 · 기록 · 달력 과제 수 다름', done: '「지금까지 낸 날」 어긋남', streak: '연속 일수 다름(화면 · 서버)', drop: '연속 일수 하루 만에 크게 줄어듦',
    span: '반 이름 「N월」과 기간 다름', share: '공유 토큰 없음 · 지금 반 것 아님', wkend: '주말 · 평일 세기 어긋남', reg: '반 등록 확인 필요',
    day: '낸 날이 화면마다 다름(숙제 카드 · 홈 퀘스트 · 달력)', abil: '능력치 정답률 · 등급이 분석 탭과 다름', err: '점검 중 오류'
  };
  var ORDER = Object.keys(LABEL);

  function valid(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function kstToday() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function plus(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function lastDay(ym) { return new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(); }
  function weekday(d) { var w = new Date(d + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6; }
  function monthOf(name) { var m = /(?:^|[^0-9])([0-9]{1,2})\s*월/.exec(String(name || '')); var n = m ? +m[1] : 0; return n >= 1 && n <= 12 ? n : null; }
  function strip(s) { return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }

  /* 「n월 숙제」 칸 — 머리 개수 · 카드 수 · 카드마다 날짜 · 꼬리표 */
  function cards(html) {
    var i = html.indexOf('hwm-list');
    if (i < 0) return { n: null, nCards: 0, heads: [] };
    var sec = html.slice(i), note = /최신순 · (\d+)개/.exec(sec), heads = [], re = /<span class="hwc-d num">([^<]*)<\/span>((?:<span class="hwc-tag[^"]*">[^<]*<\/span>)*)/g, m;
    while ((m = re.exec(sec))) {
      var tags = [], r2 = />([^<]+)</g, t;
      while ((t = r2.exec(m[2]))) tags.push(t[1]);
      heads.push({ d: m[1], tags: tags, cls: /hwc-tag--cls/.test(m[2]) });
    }
    return { n: note ? +note[1] : null, nCards: (sec.match(/class="hwc( |")/g) || []).length, heads: heads };
  }
  /* 홈 「과제 x/y일」 — hub.js spanW 와 같은 셈(31일씩 AppWeek.compute) */
  function spanW(d, from, to, t) {
    var AW = global.AppWeek, done = 0, days = 0, any = false;
    for (var a = from, k = 0; a <= to && k < 6; a = plus(a, 31), k++) {
      var b = plus(a, 30) < to ? plus(a, 30) : to, w = AW.compute(d, a, b, t);
      if (!w) break;
      done += w.hwDone; days += w.hwDays; any = true;
    }
    return any ? { done: done, days: days } : null;
  }

  /* 학생 한 명 — row { id, data, old, prev{day,streak}, srv{day,streak}, share, cls[] } → { id, codes[], info{}, streak } */
  function one(row, today) {
    today = valid(today) ? today : kstToday();
    var codes = {}, info = {}, streak = null;
    var add = function (c, v) { codes[c] = 1; if (v != null && info[c] == null) info[c] = v; };
    var NS = global.NoteStats, HC = global.HwCard, OR = global.OnlineRun, AW = global.AppWeek;
    var d0 = row && row.data && typeof row.data === 'object' ? row.data : {};
    var data = row && row.old && typeof row.old === 'object' ? Object.assign({}, d0, { old: row.old }) : d0;
    var ym = today.slice(0, 7);
    try {
      var items = NS.hwItems(data, today), html = HC.monthHtml(data, ym, today), c = cards(html);
      /* cnt — 개수 = 카드 수 */
      if (c.n != null && c.n !== c.nCards) add('cnt', { n: c.n, cards: c.nCards });
      /* sort — 날짜 내림차순 · 오늘 마감 전이 맨 위 · 마감 전 카드 수 = 오늘 안 낸 숙제 수 */
      var keys = c.heads.map(function (h) { var m = /^(\d+)\/(\d+)/.exec(h.d); return m ? +m[1] * 100 + +m[2] : 0; });
      var desc = keys.every(function (v, i) { return i === 0 || keys[i - 1] >= v; });
      var pendT = items.filter(function (x) { return x.date === today && x.st === 'pend'; }).length;
      var pendC = c.heads.filter(function (h) { return h.tags.indexOf('오늘 · 마감 전') >= 0; }).length;
      var firstPend = !pendT || (c.heads[0] && c.heads[0].tags.indexOf('오늘 · 마감 전') >= 0);
      if (!desc || !firstPend || pendT !== pendC) add('sort', { desc: desc ? 1 : 0, pend: pendT, cards: pendC });
      /* dual — 코치룸 반이 둘 이상인데 앱 기록 반이 하나 · 반마다 카드 · 꼬리표 */
      var offs = {}; (data.classes || []).forEach(function (k) { if (k && typeof k === 'object') offs[+k.off || 0] = 1; });
      /* 20261208a — 코치룸 반은 이름에 이번 달(「12월」)이 있는 반만(끝난 시즌 반 · 지난 달 반은 빼고) · 앱 반은 같은 반이 두 번 들어와도 하나(id · 이름) */
      /* 20261208d — 지금 반 판정은 화면과 같은 한 곳(NoteStats.clsLive) — 이름에 월(범위)이 있으면 그 달 · 없으면 기간(코치룸 반은 기간이 없어 지금 반 아님) */
      /* 20261208f — 코치룸 관리 대상 반(월별 · 썸머 · 윈터 마라톤)만 셈 — 겸반 · 공유 토큰 모두 */
      /* 20261209d — 앱에서 「클래스 정지」된 반(NS.susList)과 같은 이름의 코치룸 반도 지금 반으로 세지 않음(화면 「같이 듣는 반」과 같은 기준) */
      var susT = NS.susList ? NS.susList(data).map(function (k) { return k.title; }).filter(Boolean) : [];
      var hubCur = (row.cls || []).filter(function (n) { return (NS.clsLive ? NS.clsLive(n, null, null, today) : monthOf(n) === +today.slice(5, 7)) && (!NS.clsManaged || NS.clsManaged(n)) && !susT.some(function (t) { return NS.sameCls ? NS.sameCls(t, n) : t === n; }); });
      /* 20261208b — 앱은 다닌 반을 모두 보냄 → 앱 반 = 이번 달 숙제가 있는 반만(화면과 같은 기준) */
      /* 20261208f — 코치룸 관리 대상 반(월별 · 썸머 · 윈터 마라톤)만 셈 */
      var ids = {}; items.forEach(function (x) { if (x.ck && x.man !== false && x.date.slice(0, 7) === today.slice(0, 7)) ids[x.ck] = 1; });
      var nApp = Object.keys(ids).length, nHub = hubCur.length;
      var rg = NS.regOf ? NS.regOf(data, today) : { ok: [], bad: [] };
      if (rg.bad.length) add('reg', { ok: rg.ok.map(function (k) { return k.id; }), bad: rg.bad.map(function (k) { return k.id; }) });   /* 겸반 카드 경고와 따로 셈 */
      else if (nHub >= 2 && nApp < 2) add('dual', { hub: nHub, app: nApp });
      if (nApp >= 2) {
        var mon = items.filter(function (x) { return x.date.slice(0, 7) === ym && (x.st === 'onTime' || x.st === 'late' || (x.st === 'pend' && x.date === today)); });
        var want = {}; mon.forEach(function (x) { if (x.cls) want[x.cls] = 1; });
        var have = {}; c.heads.forEach(function (h) { h.tags.forEach(function (t) { have[t] = 1; }); });
        var lost = Object.keys(want).filter(function (k) { return !have[k]; }).length, untag = c.heads.filter(function (h) { return !h.cls; }).length;
        if (lost || untag) add('dual', { lost: lost, untag: untag });
      }
      /* 20261208a — 날짜마다 「날짜별 과제」 낸 숙제 수(앱 기록 그대로 · 같은 숙제 id 는 한 번) = 「n월 숙제」 카드 수 · 반마다 카드가 다 있는지(겸반은 dual · 아니면 cnt) */
      var byO = {}; [].concat((data.old && data.old.calendar) || [], data.calendar || []).forEach(function (k) { if (k && +k.order > 0 && valid(k.date)) byO[+k.order] = k.date; });
      var raw = {}, seenH = {};
      [].concat((data.old && data.old.history) || [], data.history || []).forEach(function (h) {
        if (!h || !h.submittedAt) return;
        var dd = AW.hwDateOf(h, byO).date;
        if (!valid(dd) || dd.slice(0, 7) !== ym || dd > today) return;
        var hk = h.id != null ? 'i' + h.id : dd + '|' + String(h.title || '').replace(/\s+/g, '');
        if (seenH[hk]) return;
        seenH[hk] = 1; raw[dd] = (raw[dd] || 0) + 1;
      });
      /* 20261208b — 겸반은 「날짜별 과제」의 지난 주중 안 낸 반 숙제도(반 꼬리표 있는 것) 카드로 — 날짜별 과제 수와 같게 */
      NS.hwItems(data, today).forEach(function (x) { if (x.st === 'none' && x.cls && !x.synth && x.date.slice(0, 7) === ym && x.date < today) raw[x.date] = (raw[x.date] || 0) + 1; });
      var perDay = {}; c.heads.forEach(function (h) {
        if (h.tags.indexOf('오늘 · 마감 전') >= 0) return;
        var m = /^(\d+)\/(\d+)/.exec(h.d); if (!m) return;
        var dd = ym + '-' + String(+m[2]).padStart(2, '0'); perDay[dd] = (perDay[dd] || 0) + 1;
      });
      var badDays = Object.keys(raw).filter(function (k) { return raw[k] !== (perDay[k] || 0); });
      if (badDays.length) add(nApp >= 2 ? 'dual' : 'cnt', { days: badDays.length, raw: raw[badDays[0]], cards: perDay[badDays[0]] || 0 });
      /* 달력(compute) — 아래 여러 항목이 같이 씀 */
      var r = OR.compute(data, ym, { today: today });
      /* pend — 오늘 안 낸 숙제는 「마감 전」만 */
      if (weekday(today)) {
        var badSt = items.filter(function (x) { return x.date === today && !x.h.submittedAt && x.st !== 'pend'; }).length;
        var dh = HC.dayHtml(data, today), miss = /hwc-tag--miss/.test(dh);
        var tx = r.days.filter(function (x) { return x.date === today; })[0], calMiss = false;
        if (tx && tx.kind === 'today' && OR.dayHtml) calMiss = /미제출/.test(strip(OR.dayHtml(tx, data)));
        if (badSt || miss || calMiss) add('pend', { st: badSt, day: miss ? 1 : 0, cal: calMiss ? 1 : 0 });
      }
      /* sum — 홈 · 기록 · 달력 */
      var md = NS.monthDays(data, ym, today);
      var calDone = r.days.filter(function (x) { return x.counted && x.date <= today && (x.kind === 'ok' || x.kind === 'late'); }).length;
      var sp = OR.curSpan(data, today), home = null;
      if (sp && !sp.def && valid(sp.open) && valid(sp.close) && sp.open.slice(0, 7) === ym && sp.close.slice(0, 7) === ym && AW && AW.compute) { var w = spanW(data, sp.open, sp.close, today); home = w ? w.done : null; }
      if (md.done !== calDone || md.on !== r.okN || (home != null && home !== md.done)) add('sum', { rec: md.done, on: md.on, cal: calDone, ok: r.okN, home: home });
      /* done — 지금까지 낸 날 ≥ 이번 달 낸 날 */
      var all = NS.doneAll(data, today);
      if (all != null && all < md.done) add('done', { all: all, month: md.done });
      /* streak — 화면 값 · 서버 요약표(같은 날 기준) */
      streak = NS.streakAll(data, today);
      var hs = NS.streak(data, today, null);
      if (hs != null && hs !== streak) add('streak', { home: hs, me: streak });
      if (row.srv && valid(row.srv.day) && row.srv.streak != null && row.srv.day <= today) {
        var sv = NS.streakAll(data, row.srv.day);
        if (sv != null && sv !== +row.srv.streak) add('streak', { srv: +row.srv.streak, me: sv });
      }
      /* drop — 하루 만에 3일 넘게 줄었는데 그 사이 안 낸 평일이 없음 */
      if (row.prev && valid(row.prev.day) && row.prev.day < today && +row.prev.streak >= 3 && streak != null && streak <= +row.prev.streak - 3) {
        var by = {}; [].concat((data.old && data.old.calendar) || [], data.calendar || []).forEach(function (k) { if (k && valid(k.date)) by[k.date] = String(k.status || ''); });
        var missed = Object.keys(by).some(function (k) { return k >= row.prev.day && k < today && weekday(k) && by[k] === 'none'; });
        if (!missed) add('drop', { prev: +row.prev.streak, now: streak });
      }
      /* span — 「N월」 반은 그 달 1일 ~ 말일 · 코치룸 반 이름의 달 = 앱 반의 달 */
      if (sp && !sp.def && sp.m) {
        var okSpan = valid(sp.open) && valid(sp.close) && sp.open.slice(5, 7) === String(sp.m).padStart(2, '0') && sp.open.slice(8) === '01' && sp.close.slice(0, 7) === sp.open.slice(0, 7) && +sp.close.slice(8) === lastDay(sp.open.slice(0, 7));
        var hm = (row.cls || []).map(monthOf).filter(Boolean);
        if (!okSpan || (hm.length && hm.indexOf(sp.m) < 0)) add('span', { m: sp.m, hub: hm.join(',') });
      }
      /* share */
      /* 지금 다니는 반이 있는 학생만(이번 달 이름 반 · 또는 앱 반 기간 안) — 끝난 반(11월 반 · 수능 파이널)만 남은 학생은 빼고 (20261208a) */
      /* 20261208c — 이번 달 반(코치룸 반 이름에 이번 달)에 등록된 학생만 · 앱 반 기간이 오늘을 덮어도(긴 과정 반 등) 이번 달 반 등록이 없으면 빼기 */
      var hasCur = nHub > 0;
      if (row.share === false && hasCur) add('share', 1);
      /* wkend — 주말은 세지 않음 · 평일 낸 날 = 달력 */
      var wk = r.days.filter(function (x) { return !weekday(x.date) && x.counted; }).length;
      var cb = {}; [].concat((data.old && data.old.calendar) || [], data.calendar || []).forEach(function (k) { if (k && valid(k.date)) cb[k.date] = String(k.status || ''); });
      var wd = Object.keys(cb).filter(function (k) { return k.slice(0, 7) === ym && k <= today && weekday(k) && (cb[k] === 'onTime' || cb[k] === 'late'); }).length;
      if (wk || wd !== md.done) add('wkend', { wk: wk, cal: wd, rec: md.done });
      /* 20261209b — day: 날짜마다 같은지(개수만 같고 날짜가 다른 경우까지) — 「n월 숙제」 카드에 낸 숙제가 있는 날 = 앱 날짜 칸(홈 퀘스트 · 기록 「낸 날」) 낸 날 = 달력(compute) 낸 날
         · 이번 달 · 오늘까지 · 평일만 · 면제 날은 뺌 · 저장은 개수와 첫 어긋난 날(월-일)만 */
      var cardD = {}, calD = {}, compD = {};
      items.forEach(function (x) { if (x.date.slice(0, 7) === ym && x.date <= today && weekday(x.date) && (x.st === 'onTime' || x.st === 'late')) cardD[x.date] = 1; });
      Object.keys(cb).forEach(function (k) { if (k.slice(0, 7) === ym && k <= today && weekday(k) && (cb[k] === 'onTime' || cb[k] === 'late')) calD[k] = 1; });
      r.days.forEach(function (x) { if (x.counted && x.date <= today && weekday(x.date) && (x.kind === 'ok' || x.kind === 'late')) compD[x.date] = 1; });
      var onlyCard = Object.keys(cardD).filter(function (k) { return !calD[k] && cb[k] !== 'exempt'; }).sort();
      var onlyCal = Object.keys(calD).filter(function (k) { return !cardD[k]; }).sort();
      var compX = Object.keys(calD).filter(function (k) { return !compD[k]; }).concat(Object.keys(compD).filter(function (k) { return !calD[k]; })).sort();
      /* 20261209c — abil: 능력치 카드 전체 정답률 · 등급 = 분석 탭 정답률(같은 기간 · 같은 문제 · 문제 수 가중 평균 — analysis.js wavg 와 같은 셈) · 이번 달 · 최근 4주 · 1년 */
      var AB = global.Ability;
      if (AB && AB.view && AB.items) {
        var its = AB.items(data);
        ['month', 'w4', 'y1'].forEach(function (kd) {
          var v = AB.view(data, { kind: kd, picked: true }, today);
          if (!v || v.src !== 'hw' || !v.total || !v.range) return;
          var q = 0, s = 0; its.forEach(function (x) { if (x.date >= v.range.from && x.date <= v.range.to) { s += x.r * x.n; q += x.n; } });
          var want = q ? Math.round(s / q) : null;
          if (want !== v.total.rate || (q >= 5 && AB.grade && AB.grade(want) !== v.total.grade)) add('abil', { k: kd, card: v.total.rate, an: want });
        });
      }
      if (onlyCard.length || onlyCal.length || compX.length) add('day', { card: onlyCard.length, cal: onlyCal.length, comp: compX.length, d: (onlyCard[0] || onlyCal[0] || compX[0]).slice(5) });
    } catch (e) {
      add('err', String((e && e.message) || e).replace(/[^\w .:()'-]/g, '').slice(0, 60));
    }
    return { id: row && row.id, codes: ORDER.filter(function (k) { return codes[k]; }), info: info, streak: streak };
  }

  /* 여러 명 — { n, counts{code: 명}, rows[경고 있는 학생], streaks[{id, streak}] } */
  function run(rows, today) {
    var out = { n: 0, counts: {}, rows: [], streaks: [] };
    (rows || []).forEach(function (row) {
      if (!row || !row.id) return;
      var x = one(row, today);
      out.n++;
      if (x.streak != null) out.streaks.push({ id: x.id, streak: x.streak });
      if (!x.codes.length) return;
      x.codes.forEach(function (k) { out.counts[k] = (out.counts[k] || 0) + 1; });
      out.rows.push({ id: x.id, codes: x.codes, info: x.info });
    });
    return out;
  }
  function merge(a, b) {
    a.n += b.n; a.rows = a.rows.concat(b.rows); a.streaks = a.streaks.concat(b.streaks);
    Object.keys(b.counts).forEach(function (k) { a.counts[k] = (a.counts[k] || 0) + b.counts[k]; });
    return a;
  }

  /* 코치룸(직원) — 30명씩 받아 돌리고(사이마다 쉼 · 화면이 멈추지 않게) 한 번에 저장 · trig 'button' | 'import' */
  var BUSY = null;
  function runStaff(client, trig, ver) {
    if (BUSY) return BUSY;
    var t0 = Date.now(), today = kstToday(), acc = { n: 0, counts: {}, rows: [], streaks: [] }, after = null, pages = 0;
    var rest = function () { return new Promise(function (res) { setTimeout(res, 0); }); };
    var page = function () {
      return Promise.resolve(client.rpc('note_check_targets_staff', { p_after: after, p_limit: 30 })).then(function (r) {
        if (r && r.error) throw r.error;
        var list = Array.isArray(r && r.data) ? r.data : [];
        if (!list.length) return null;
        merge(acc, run(list, today));
        after = list[list.length - 1].id; pages++;
        if (list.length < 30 || pages > 200 || Date.now() - t0 > 55000) return null;
        return rest().then(page);
      });
    };
    BUSY = page().then(function () {
      var sum = { n: acc.n, counts: acc.counts, ms: Date.now() - t0, ver: ver || '' };
      return Promise.resolve(client.rpc('note_check_save_staff', { p_trig: trig, p_sum: sum, p_rows: acc.rows, p_streaks: acc.streaks })).then(function (r) {
        if (r && r.error) throw r.error;
        return { ok: true, n: acc.n, warn: acc.rows.length, counts: acc.counts, ms: sum.ms };
      });
    }).then(function (x) { BUSY = null; return x; }, function (e) { BUSY = null; throw e; });
    return BUSY;
  }

  global.NoteCheck = { LABEL: LABEL, ORDER: ORDER, one: one, run: run, merge: merge, runStaff: runStaff, cards: cards };
})(typeof window !== 'undefined' ? window : this);

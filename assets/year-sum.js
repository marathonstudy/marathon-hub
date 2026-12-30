/* ============================================================
   year-sum.js — N년 결산 한 곳 (20261210c · migration-153)

   러닝노트 「N년 결산」 카드 · 코치룸 「🏁 결산 알림톡 · 1월 신청 문자」 창이 같은 함수를 쓴다
   · 숫자는 이미 받아 둔 앱 기록(지난 반 기록 old + 지금 기록)만 · 러닝노트 규칙 그대로
       합계 — 낸 날(주중 · 정시 · 늦게 · 그해 · 오늘까지) = NoteStats.doneDays 와 같은 셈
       연속 — 가장 길게 이어 간 날(NoteStats.streakAll 과 같은 규칙: 토 · 일 · 면제 · 과제 없는 날 건너뜀 · 안 낸 날에서 끊김 · 오늘 아직은 건너뜀)
       달마다 — 그달 낸 날 · 함께한 달 = 낸 날이 있는 달
       강점 · 보완 — 능력치(Ability.compute 1년) 주력 스킬 · 성장 포인트 + 정답률 · 하나라도 없으면 둘 다 없음(기본 템플릿)
   · 대상 규칙(앱 반 · 학년) — classInfo · gradeKind · decide
   · 문구 — 알림톡 템플릿 4개(등록용 초안 .local/알림톡_결산_템플릿.md 와 같은 글) · 광고 문자 글(SQL _yearend_sms_text 와 같은 글)
   ============================================================ */
(function (global) {
  'use strict';

  var BAN = /(1\s*월|신청|다시|할인|등록)/;          /* 알림톡 변수에 들어가면 안 되는 말(SQL _yearend_bad 와 같음) */
  var SITE = 'https://marathonstudy.github.io/marathon-hub';
  var PHONE = '010-2599-9055';

  function valid(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function kst() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function weekday(d) { var w = new Date(d + 'T00:00:00Z').getUTCDay(); return global.AppWeek && AppWeek.isWeekend ? !AppWeek.isWeekend(d) : w !== 0 && w !== 6; }   /* AppWeek 스위치 (20261229e) */
  function monthOf(name) { var m = /(?:^|[^0-9])([0-9]{1,2})\s*월/.exec(String(name || '')); var n = m ? +m[1] : 0; return n >= 1 && n <= 12 ? n : 0; }

  /* 결산할 해 — 11 · 12월은 올해 · 1 ~ 10월은 지난해 */
  function yearOf(today) { today = valid(today) ? today : kst(); var y = +today.slice(0, 4), m = +today.slice(5, 7); return m >= 11 ? y : y - 1; }

  /* ---------- 대상 규칙 ---------- */
  /* 앱 반 하나 — { take(그해 국어 월별 · 썸머 · 윈터 마라톤), grad(올해 고3 반), lvl(반 이름 학년: ok 포함 · mixed 학년 칸으로 · '' 표시 없음), at(반 시작 — 마지막 반 고르기), jan(다음 1월 반) }
     20261211a — 올해 고3 반: [고3] · [고3 현장] · [고3 정규] · [고3·N수] · N수(예비고3 없이) · 9평 대비 · 수능 파이널 · EBS 수특 · 수완 · 그해 1 ~ 2월 [예비고3(·N수)] 반
                 반 이름 학년(포함): [중등] · [중등 선행] · 중등 정규 · [PGA중등선행] · [중1~3] · [예비고1] · [고1] · [예비고2] · [고2] · 11 ~ 12월 [예비고3](지금 고2)
                 학년 칸으로: 그 밖 [예비고3·N수] 반(mixed) · 학년 표시 없는 반([현장] · [국어]PGA · 윈터 워밍업) */
  function classInfo(c, year, today) {
    var t = String((c && c.title) || ''), open = valid(c && c.open) ? c.open : '', close = valid(c && c.close) ? c.close : '';
    today = valid(today) ? today : kst();
    var out = { take: false, grad: false, mixed: false, jan: false, now: false, lvl: '', at: '', why: '' };
    if (!t) return out;
    if (/영어|수학|과학|사회|한국사|english|math/i.test(t)) { out.why = 'subject'; return out; }
    var a = year + '-01-01', z = year + '-12-31', ty = /(20\d{2})/.exec(t);
    var inYear = open || close ? (!open || open <= z) && (!close || close >= a) : ty ? (+ty[1] === year || (/윈터/.test(t) && +ty[1] === year + 1)) : true;
    var pre3 = /예비\s*고\s*3/.test(t), rest = t.replace(/예비\s*고\s*3/g, ' ');
    var g3 = /고\s*3/.test(rest), nsu = /N\s*수|n\s*수|재수/.test(t), fin = /파이널/.test(t);
    var exam = /9\s*평|수특|수완|EBS\s*수능|수능\s*특강|수능\s*완성/.test(t);
    var m = monthOf(t), managed = /마라톤|워밍업/.test(t) && !/약점|체험|수능\s*특강|수능\s*완성|수특|수완|패키지|언어\s*와\s*매체|언매|음운|내신/.test(t) && (!!m || /썸머|윈터/.test(t));
    out.at = open || (m ? year + '-' + (m < 10 ? '0' : '') + m + '-01' : close || '');
    /* 다음 1월 반 — 이름 달 1 · 아직 안 끝남(시작일이 그해 12월 이후 · 이름에 다음 해 · 날짜 없으면 끝나지 않은 반) */
    if (managed && m === 1 && !g3 && !fin) {
      var upcoming = open ? open >= year + '-12-01' : close ? close >= today : ty ? +ty[1] === year + 1 : !(c && c.ended);
      if (upcoming) { out.jan = true; out.why = 'jan'; return out; }
    }
    if (!inYear) { out.why = 'year'; return out; }
    /* 그해 1 ~ 2월에 걸친 반 — 날짜가 있으면 날짜로 · 없으면 이름 달 */
    var janFeb = open || close ? (open || close) <= year + '-02-29' && (close || open) >= a : (m === 1 || m === 2);
    if (fin || g3 || exam || (nsu && !pre3) || (pre3 && janFeb)) { out.grad = true; out.why = 'grad'; return out; }
    if (!managed) { out.why = 'other'; return out; }
    out.take = true; out.mixed = pre3 && nsu;
    /* 지금 수강 중 — 이번 달 월별 마라톤(이름 달 = 이번 달 · 이번 해) · 썸머 · 윈터는 날짜가 이번 달에 걸침 (20261211g · 결산 「지금 수강 중」 제외) */
    var ms = today.slice(0, 7) + '-01', me = today.slice(0, 7) + '-31', cy = +today.slice(0, 4);
    var cover = (open || close) ? (!open || open <= me) && (!close || close >= ms) : false;
    out.now = m ? m === +today.slice(5, 7) && ((open || close) ? cover : ty ? +ty[1] === cy : year === cy) : cover;
    out.lvl = out.mixed ? 'mixed' : pre3 || /중등|중\s*[1-3]|(예비\s*)?고\s*[12]/.test(rest) ? 'ok' : '';
    out.why = out.mixed ? 'mixed' : 'take';
    return out;
  }
  /* 학년 글 — grad(N수 · 재수 · 졸업 · 성인) · g3(고3) · pre3(예비고3) · g2(고2) · ok(그 밖 초 · 중 · 고) · n1 · n2 · n3(숫자만) · unknown
     글이 섞여도 읽음: 「중학교 2학년」 「신서중3학년」 「한지호(중3)」 「고등학교 2학년」 「2학년」 */
  function gradeKind(g) {
    var s = String(g || '').replace(/\s+/g, '');
    if (!s) return 'unknown';
    if (/N수|n수|재수|삼수|졸업|성인|일반/.test(s)) return 'grad';
    if (/예비고(등학교|등)?3/.test(s)) return 'pre3';
    var k = /(초|중|고)(?:등학교|등학생|등|학교|학생)?([1-6])/.exec(s.replace(/예비/g, ''));
    if (k) return k[1] === '고' ? (k[2] === '3' ? 'g3' : k[2] === '2' ? 'g2' : k[2] <= '3' ? 'ok' : 'unknown') : 'ok';
    var n = /^([1-6])(학년)?$/.exec(s);
    if (n) return n[1] <= '3' ? 'n' + n[1] : 'unknown';
    return 'unknown';
  }
  var WHY = { staff: '직원 · 제외 명단', grad: '올해 고3 반', nsu: '학년 N수 · 재수 · 졸업', g3: '학년 고3(졸업)', nograde: '학년 모름', mixed: '[예비고3·N수] 반 — 예비고3 아님', nohw: '그해 낸 숙제 없음', none: '대상 반 없음' };
  /* 학생 하나 — { classes:[classInfo], grade } → { ok, why }
     ① 대상 반 없음 → none  ② 올해 고3 반 → grad
     ③ 학년 표시가 있는 대상 반 중 마지막(시작이 늦은) 반: 포함 학년이면 대상(학년 칸 안 봄)
        [예비고3·N수] 반이면 학년 칸 — 예비고3 · 고2 · 「2」 대상 · 고3 · 「3」 · N수 · 재수 · 졸업 제외 · 모르면 그 앞 반 이름 학년 · 그래도 없으면 학년 모름
     ④ 학년 표시 없는 반만 → 학년 칸(숫자 「3」은 중3 · 고3 을 몰라 학년 모름) */
  function decide(st) {
    var cs = (st && st.classes) || [];
    var take = cs.filter(function (c) { return c.take; });
    if (!take.length) return { ok: false, why: 'none' };
    if (cs.some(function (c) { return c.grad; })) return { ok: false, why: 'grad' };
    var gk = gradeKind(st.grade);
    var lab = take.filter(function (c) { return c.lvl; }).sort(function (x, y) { return String(y.at || '').localeCompare(String(x.at || '')); });
    if (lab.length && lab[0].lvl === 'ok') return { ok: true, why: '' };
    if (lab.length) {                                   /* 마지막 반 = [예비고3·N수] */
      if (gk === 'pre3' || gk === 'g2' || gk === 'n2') return { ok: true, why: '' };
      if (gk === 'grad') return { ok: false, why: 'nsu' };
      if (gk === 'g3' || gk === 'n3') return { ok: false, why: 'g3' };
      if (lab.some(function (c) { return c.lvl === 'ok'; })) return { ok: true, why: '' };      /* 학년 칸이 비었거나 맞지 않으면 그 앞 반 이름 학년 */
      return { ok: false, why: gk === 'unknown' ? 'nograde' : 'mixed' };
    }
    if (gk === 'grad') return { ok: false, why: 'nsu' };
    if (gk === 'g3') return { ok: false, why: 'g3' };
    if (gk === 'unknown' || gk === 'n3') return { ok: false, why: 'nograde' };
    return { ok: true, why: '' };
  }

  /* ---------- 결산 숫자 ---------- */
  function calBy(data) {
    var by = {}, o = data && data.old && typeof data.old === 'object' ? data.old : {};
    var put = function (c) { if (c && typeof c === 'object' && valid(c.date)) by[c.date] = String(c.status || ''); };
    /* 쉬는 날(평일 수업 현강 반의 앱 달력 강 번호 0) — 연속을 끊지도 늘리지도 않게 빼 둠 · 규칙이 꺼져 있으면 예전 그대로 (AppWeek.restDay · 20261229d) */
    var R = global.AppWeek && AppWeek.restDay, skip = function (src) { return function (c) { if (!(R && R(src, c))) put(c); }; };
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(skip(o));
    (Array.isArray(data && data.calendar) ? data.calendar : []).forEach(skip(data));
    return by;
  }
  /* 「기타」 · 분류 없음 영역 이름인지 — 이름 그대로(기타 · 분류 없음 · 미분류) 또는 능력치 묶음이 「기타」 */
  function etcName(name, top) {
    var n = String(name || '').replace(/\s+/g, '');
    if (!n || /^(기타|분류없음|미분류|없음)$/.test(n)) return true;
    var AB = global.Ability;
    return !!(AB && AB.groupOf && AB.groupOf(top || n, n) === '기타');
  }
  /* 저장된 강점 · 보완 글(「기타(정답률 40%)」)이 「기타」인지 — 코치룸 ④ 보내기 전 확인(③ 다시 셈) */
  function etcText(s) { var m = /^(.*?)\(정답률/.exec(String(s || '')); return !!String(s || '').trim() && etcName(m ? m[1] : s); }
  function areaText(a) { return a && a.name ? a.name + '(정답률 ' + a.rate + '%)' : ''; }
  function compute(data, year, today) {
    today = valid(today) ? today : kst();
    year = +year || yearOf(today);
    var a = year + '-01-01', z = year + '-12-31', end = today < z ? today : z;
    var out = { year: year, total: 0, streak: 0, months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], monthsN: 0, onTime: 0, strong: '', weak: '', top: null, low: null, any: false };
    if (!data || typeof data !== 'object' || end < a) return out;
    var by = calBy(data), ds = Object.keys(by).filter(function (d) { return d >= a && d <= end; }).sort(), run = 0;
    ds.forEach(function (d) {
      var st = by[d];
      if (!weekday(d) || st === 'exempt' || st === 'wait') return;     /* 집계 중(sync-pend.js · 20261222h)은 끊지도 세지도 않음 */
      if (st === 'onTime' || st === 'late') {
        out.total++; out.months[+d.slice(5, 7) - 1]++; if (st === 'onTime') out.onTime++;
        run++; if (run > out.streak) out.streak = run;
      } else if (d !== today) run = 0;
    });
    out.monthsN = out.months.filter(function (n) { return n > 0; }).length;
    out.any = out.total > 0;
    var AB = global.Ability;
    if (AB && AB.compute) {
      try {
        var v = AB.compute(data, 'y1', end), ar = v.areas || [];
        var top = v.top ? ar.filter(function (x) { return x.name === v.top; })[0] : null, low = v.low ? ar.filter(function (x) { return x.name === v.low; })[0] : null;
        /* 20261215b — 「기타」 · 분류 없음 영역은 강점 · 보완에 넣지 않음(남는 영역이 없으면 둘 다 없음 → 기본 템플릿) */
        if (top && low && top.enough && low.enough && !etcName(top.name, top.top) && !etcName(low.name, low.top) && top.name !== low.name) {
          out.top = { name: top.name, rate: top.rate }; out.low = { name: low.name, rate: low.rate };
          out.strong = areaText(out.top); out.weak = areaText(out.low);
        }
      } catch (e) { /* 능력치가 없으면 강점 · 보완 없음 */ }
    }
    return out;
  }
  /* 푼 문제 · 지문 (20261230b) — 그해 1월 1일 ~ 오늘 낸 과제(지난 반 old 포함 · Ability.withOld) 수 = 지문 · 문항 수 합 = 문제
     결산 화면(YearView) · 정밀 분석 머리 글이 같은 셈 */
  function work(data, year, today) {
    today = valid(today) ? today : kst();
    year = +year || yearOf(today);
    var a = year + '-01-01', z = year + '-12-31', end = today < z ? today : z, AB = global.Ability;
    var day = function (v) { var t = Date.parse(String(v || '')); if (isNaN(t)) return valid(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : ''; return new Date(t + 9 * 3600000).toISOString().slice(0, 10); };
    var d = data && typeof data === 'object' ? (AB && AB.withOld ? AB.withOld(data) : data) : null;
    var hs = ((d && (d.history || d.recent)) || []).filter(function (h) { if (!h || typeof h !== 'object') return false; var k = day(h.submittedAt); return !!k && k >= a && k <= end; });
    return { passages: hs.length, questions: hs.reduce(function (s, h) { return s + (typeof h.total === 'number' && h.total > 0 ? h.total : 0); }, 0), list: hs };
  }
  /* 결산 화면 「선생님과 주고받은 말」이 나오는지 (20261215c · year-view.js 와 같은 규칙) — 그해 낸 과제의 선생님 피드백(fb) · 학생 메시지(msg) · 요약 피드백(data.fb 최근 2개) */
  function hasTalk(data, year, today) {
    if (!data || typeof data !== 'object') return false;
    today = valid(today) ? today : kst();
    year = +year || yearOf(today);
    var a = year + '-01-01', z = year + '-12-31', o = data.old && typeof data.old === 'object' ? data.old : {};
    var day = function (v) { var t = Date.parse(String(v || '')); return isNaN(t) ? '' : new Date(t + 9 * 3600000).toISOString().slice(0, 10); };
    var s = function (v) { return typeof v === 'string' && v.trim() !== ''; };
    var inY = function (d) { return d && d >= a && d <= z; };
    if ([].concat(o.history || [], data.history || data.recent || []).some(function (h) { return h && (s(h.fb) || s(h.ai) || s(h.msg)) && inY(day(h.submittedAt)); })) return true;     /* 20261215d — 마라토니 코멘트(ai)도 */
    return (Array.isArray(data.fb) ? data.fb : []).some(function (x) { return x && s(x.t) && inY(String(x.at || '').slice(0, 10)); });
  }
  /* 알림톡 변수에 광고로 보일 말이 있는지(이름 · 강점 · 보완) */
  function badWords(name, sum) { return [name, sum && sum.strong, sum && sum.weak].some(function (v) { return BAN.test(String(v || '')); }); }

  /* ---------- 문구 ---------- */
  /* 알림톡 템플릿 4개 — 정보성(광고 문구 없음) · 키 ys_full · yp_full(강점 · 보완 있음) · ys_base · yp_base · 버튼 [레포트 보기] /me/?c=#{코드} */
  function ktBody(key, year) {
    var y = year || 2026, stu = key.charAt(1) === 's', full = /_full$/.test(key);
    return '[마라톤스터디] ' + (stu ? '#{이름} 학생, ' + y + '년 국어 마라톤 결산 레포트가 도착했어요.' : '#{이름} 학생 학부모님, ' + y + '년 국어 마라톤 결산 레포트를 보내 드립니다.') + '\n\n' +
      '■ 숙제를 낸 날: #{합계}\n■ 가장 길게 이어 간 연속: #{연속}' + (full ? '\n■ 강점 영역: #{강점}\n■ 보완할 영역: #{보완}' : '') + '\n\n' +
      (stu ? '한 해 동안 쌓은 기록을 아래 [레포트 보기]에서 확인해 보세요.' : '한 해 동안 쌓은 기록은 아래 [레포트 보기]에서 보실 수 있습니다.');
  }
  var KT_KEYS = ['ys_full', 'yp_full', 'ys_base', 'yp_base'];
  var KT_LABEL = { ys_full: '학생 · 강점 · 보완 있음', yp_full: '학부모 · 강점 · 보완 있음', ys_base: '학생 · 기본', yp_base: '학부모 · 기본' };
  var KT_NAME = { ys_full: '결산_학생', yp_full: '결산_학부모', ys_base: '결산_학생_기본', yp_base: '결산_학부모_기본' };
  function ktFill(key, name, sum, year) {
    return ktBody(key, year).split('#{이름}').join(name || '').split('#{합계}').join((sum.total || 0) + '일').split('#{연속}').join(Math.max(1, sum.streak || 0) + '일')
      .split('#{강점}').join(sum.strong || '').split('#{보완}').join(sum.weak || '');
  }
  /* 받침이 있으면 「아」 · 없으면 「야」(SQL _yearend_ya 와 같음) */
  function ya(name) { var s = String(name || ''), c = s.charCodeAt(s.length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 > 0 ? '아' : '야'; }
  /* 광고 문자(LMS) — SQL _yearend_sms_text 와 글자까지 같음 */
  /* 20261215f · migration-160 — 1월 신청 문자(광고) 문구: ⚙ 에서 고침(설정 smsTpl) · 비었거나 규칙에 안 맞으면 처음 값 · 서버 _yearend_sms_text 와 같은 규칙
     학생 「이름 학습자님」 · 학부모 「이름 학생 학부모님,」 · 변수 {이름} {날수} {레포트링크} {신청링크} {마감일} {수신거부} · (광고)로 시작 · 「무료수신거부 {수신거부}」는 빼지 못함 */
  var SMS_DEFAULT = {
    student: '(광고)[마라톤국어] 1월 윈터 마라톤 신청이 열렸습니다.\n{이름} 학습자님은 2026년 {날수}일을 달렸습니다. 올해 기록은 아래 레포트에서 볼 수 있습니다.\n레포트: {레포트링크}\n{마감일}까지 신청하면 국어 정밀 진단과 1:1 분석 리포트를 드립니다.\n신청하기: {신청링크}\n무료수신거부 {수신거부}',
    parent: '(광고)[마라톤국어] 1월 윈터 마라톤 신청이 열렸습니다.\n{이름} 학생 학부모님, {이름} 학생은 2026년 {날수}일을 달렸습니다. 올해 기록은 아래 레포트에서 보실 수 있습니다.\n레포트: {레포트링크}\n{마감일}까지 신청하시면 국어 정밀 진단과 1:1 분석 리포트를 드립니다.\n신청하기: {신청링크}\n무료수신거부 {수신거부}'
  };
  var SMS_VARS = ['{이름}', '{날수}', '{레포트링크}', '{신청링크}', '{마감일}', '{수신거부}', '{강점영역}', '{강점정답률}'];
  function smsOk(t) { t = String(t == null ? '' : t); return /^\(광고\)/.test(t) && t.indexOf('무료수신거부 {수신거부}') >= 0 && t.length <= 1000 && !/[<>]/.test(t); }
  /* 20261218g · migration-172 — 지금 수강 중 학생(직접 선택)용 문구 smsTplNow — 칸마다 규칙에 맞으면 그 글, 비었거나 안 맞으면 일반 신청 문자 문구(smsTpl → 처음 값) · SQL _yearend_sms_text_n 과 같음 */
  function smsTplMix(tpl, now) {
    var pick = function (k) { var t = now && typeof now === 'object' ? String(now[k] || '').replace(/\r/g, '').trim() : ''; return smsOk(t) ? t : (tpl && typeof tpl === 'object' ? tpl[k] || '' : ''); };
    return { student: pick('student'), parent: pick('parent') };
  }
  function smsTplOf(target, tpl) { var k = target === 'student' ? 'student' : 'parent', t = tpl && typeof tpl === 'object' ? String(tpl[k] || '').replace(/\r/g, '').trim() : ''; return smsOk(t) ? t : SMS_DEFAULT[k]; }
  /* 20261218d · migration-170 — 강점 변수 {강점영역} {강점정답률}(숫자만 · 「정답률 {강점정답률}%」처럼 씀) — 결산 숫자 strong 글 「영역(정답률 n%)」 그대로
     쓸 수 있는 강점: 영역 이름이 있고 · 기타(분류 없음)가 아니고 · 광고로 보일 말(BAN · SQL _yearend_bad)이 없고 · 정답률 70% 이상
     아니면 「{강점영역}」 또는 「{강점정답률}」이 든 줄 전체를 아래 문장으로(줄 단위) — SQL _yearend_sms_strong · _yearend_sms_text 와 글자까지 같음 */
  var SMS_STRONG_MIN = 70;
  var SMS_NO_STRONG = { student: '{이름} 학습자님, 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.', parent: '{이름} 학생 학부모님, {이름} 학생이 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.' };
  function smsStrong(strong) {
    var s = String(strong || ''), m = /\(정답률\s*([0-9]+)%\)/.exec(s);
    if (!m) return null;
    var name = s.split('(정답률')[0].replace(/^ +| +$/g, ''), rate = +m[1], n = name.replace(/\s+/g, '');
    if (!n || /^(기타|분류없음|미분류|없음)/.test(n) || BAN.test(s) || rate < SMS_STRONG_MIN) return null;
    return { name: name, rate: rate };
  }
  function smsText(target, name, year, total, link, apply, deadline, optout, tpl, strong) {
    var k = target === 'student' ? 'student' : 'parent', st = smsStrong(strong);
    var v = { '{이름}': name || '', '{날수}': String(total == null ? '' : total).replace(/일$/, ''), '{레포트링크}': link || '', '{신청링크}': apply || '', '{마감일}': deadline || '', '{수신거부}': optout || '',
              '{강점영역}': st ? st.name : '', '{강점정답률}': st ? String(st.rate) : '' };
    var t = smsTplOf(k, tpl);
    if (!st) t = t.split('\n').map(function (l) { return l.indexOf('{강점영역}') >= 0 || l.indexOf('{강점정답률}') >= 0 ? SMS_NO_STRONG[k] : l; }).join('\n');
    return SMS_VARS.reduce(function (t, k) { return t.split(k).join(v[k]); }, t);
  }
  function linkOf(code, year, src) { return SITE + '/me/?c=' + code + '&y=' + year + '&src=' + src; }

  /* ---------- 러닝노트 카드 ---------- */
  /* 신청 띠 — src kt(알림톡)는 절대 없음 · sms(광고 문자)면 늘 · 없으면 지금 수강 반이 없을 때만 · 신청 링크가 있어야 */
  function bannerOn(src, live, info) {
    if (src === 'kt') return false;
    if (!info || !/^https?:\/\//.test(String(info.apply || ''))) return false;
    return src === 'sms' ? true : !live;
  }
  /* 지금 수강 반 — 20261225h: 러닝노트 홈 · 정밀 분석과 같은 「수강 중」 한 곳(NoteStats.enrolled · 서버 _hub_enrolled)
     반 정보(mode = hub_class_mode)가 있으면 코치룸 지금 반 또는 앱의 지금 관리 대상 반 · 없으면 앱의 지금 관리 대상 반만(NoteStats.appLive)
     「언어와 매체 8주완성」 · 체험 반만 남은 학생은 수강 중 아님 */
  function liveClass(data, today, mode) {
    var NS = global.NoteStats;
    if (!NS) return false;
    var e = mode && NS.enrolled ? NS.enrolled(mode, data, today) : null;
    if (e !== null && e !== undefined) return !!e;
    return NS.appLive ? !!NS.appLive(data, today) : false;
  }
  /* 지금 듣는 반 이름 — 오늘 듣는 반 또는 다음 달(1월) 반 · 없으면 '' (20261211e · 20261211f 결산 보기 이름 카드) */
  function liveTitle(data, day) {
    var NS = global.NoteStats, cs = data && Array.isArray(data.classes) ? data.classes : [];
    var c = cs.filter(function (c) { return c && !c.sus && NS && NS.clsLive && (!NS.clsManaged || NS.clsManaged(c.title)) && NS.clsLive(c.title, c.openDate, c.closeDate, day); })[0];   /* 20261225h — 관리 대상 반만 */
    return c ? String(c.title || '') || '반' : '';
  }
  function nowOrNextTitle(data, today) {
    var t = liveTitle(data, today);
    if (t) return t;
    var y = +String(today).slice(0, 4), m = +String(today).slice(5, 7);
    if (!y || !m) return '';
    return liveTitle(data, (m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0')) + '-01');
  }
  function nowOrNext(data, today) { return !!nowOrNextTitle(data, today); }
  function bannerHtml(info, next) {
    return '<a class="ye-band" href="' + esc(info.apply) + '" target="_blank" rel="noopener">' +
      '<span class="ye-band__t">🏃 ' + esc(next || '1월') + ' 마라톤으로 이어 달리기</span>' +
      '<span class="ye-band__s">' + (info.deadline ? esc(info.deadline) + ' 마감 · ' : '') + '지금 만든 루틴을 그대로 이어 가요</span>' +
      '<span class="ye-band__b">신청하기 ›</span></a>';
  }
  function cardHtml(sum, o) {
    o = o || {};
    var mx = Math.max.apply(null, sum.months.concat([1]));
    var bars = sum.months.map(function (n, i) {
      var h = n ? Math.max(6, Math.round(n / mx * 100)) : 0;
      return '<li class="ye-bar' + (n ? '' : ' is-zero') + '"><span class="ye-bar__n num">' + (n || '') + '</span><span class="ye-bar__c"><i style="height:' + h + '%"></i></span><span class="ye-bar__m">' + (i + 1) + '월</span></li>';
    }).join('');
    var ab = !o.noAb && sum.strong && sum.weak
      ? '<div class="ye-ab"><p class="ye-ab__i ye-ab__i--top"><span>💪 강점</span><b>' + esc(sum.top.name) + '</b><small class="num">정답률 ' + sum.top.rate + '%</small></p>' +
        '<p class="ye-ab__i ye-ab__i--low"><span>🌱 보완</span><b>' + esc(sum.low.name) + '</b><small class="num">정답률 ' + sum.low.rate + '%</small></p></div>'
      : '';
    return '<section class="card ye-card" id="yeCard" aria-label="' + sum.year + '년 결산">' + (o.band || '') +
      '<h2 class="ye-t">🏁 ' + sum.year + '년 국어 마라톤 결산</h2>' +
      (sum.any
        ? '<div class="ye-nums"><p class="ye-n"><b class="num">' + sum.total + '<small>일</small></b><span>달린 날</span></p>' +
            '<p class="ye-n"><b class="num">' + sum.streak + '<small>일</small></b><span>최장 연속</span></p>' +
            '<p class="ye-n"><b class="num">' + sum.monthsN + '<small>달</small></b><span>함께한 달</span></p></div>' + ab +
          '<ol class="ye-bars" aria-label="달마다 낸 날">' + bars + '</ol>'
        : '<p class="ye-none">' + sum.year + '년 기록을 모으는 중이에요</p>') +
      '<p class="ye-foot">숙제를 낸 평일만 셌어요<span class="ye-foot__now"> · 아래는 지금 러닝노트예요</span></p></section>';
  }

  /* 보내지 않을 사람(직원 등) — 설정값(서버 app_settings) · 이름 또는 앱 학생번호 · 줄 · 쉼표로 나눔 · 띄어쓰기 무시 · 겹침 없음 · 100개까지 */
  function skipParse(v) {
    var a = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[\n,;·]+/), seen = {}, out = [];
    a.forEach(function (x) {
      var s = String(x == null ? '' : x).replace(/\s+/g, '').replace(/[<>"]/g, '').slice(0, 40);
      if (s && !seen[s] && out.length < 100) { seen[s] = 1; out.push(s); }
    });
    return out;
  }
  /* 학생 p { uid, name } 이 명단에 있나 — 숫자만이면 앱 학생번호 · 아니면 이름(띄어쓰기 무시) */
  function skipHit(p, list) {
    if (!p || !list || !list.length) return false;
    var nm = String(p.name || '').replace(/\s+/g, ''), uid = String(p.uid == null ? '' : p.uid);
    return list.some(function (s) { return /^\d+$/.test(s) ? s === uid : !!nm && s === nm; });
  }

  /* 기록에 붙은 반 기준으로 셈 (AppWeek.under · 코치룸 학생마다 · 20261229e) — 붙지 않은 기록은 그대로 */
  function byData(fn) { return function () { var a = arguments, s = this; return global.AppWeek && AppWeek.under ? AppWeek.under(a[0], function () { return fn.apply(s, a); }) : fn.apply(s, a); }; }
  global.YearSum = { nowOrNext: nowOrNext, nowOrNextTitle: nowOrNextTitle, BAN: BAN, SITE: SITE, yearOf: yearOf, classInfo: classInfo, gradeKind: gradeKind, decide: decide, WHY: WHY, compute: byData(compute), badWords: badWords, skipParse: skipParse, skipHit: skipHit,
    ktBody: ktBody, ktFill: ktFill, KT_KEYS: KT_KEYS, KT_LABEL: KT_LABEL, KT_NAME: KT_NAME, smsText: smsText, smsStrong: smsStrong, SMS_NO_STRONG: SMS_NO_STRONG, SMS_STRONG_MIN: SMS_STRONG_MIN, smsOk: smsOk, smsTplOf: smsTplOf, smsTplMix: smsTplMix, SMS_DEFAULT: SMS_DEFAULT, SMS_VARS: SMS_VARS, ya: ya, linkOf: linkOf,
    bannerOn: bannerOn, liveClass: liveClass, bannerHtml: bannerHtml, cardHtml: cardHtml, areaText: areaText, etcName: etcName, etcText: etcText, hasTalk: hasTalk, work: work };
})(typeof window !== 'undefined' ? window : globalThis);

/* ============================================================
   deep.js — 러닝노트 「📊 정밀 분석」 (20261219k · 20261219l 고침 · 확정 시안 analysis-proto.html 의 순서 · 문구 · 색 · 움직임)
   데이터
     과제 기록 — 러닝노트가 이미 받는 앱 기록(hub_app_record · 지난 반 old 포함 · appData)
     사진 · 순간 포착 — hub_deep_photos · 전체 속 위치 — hub_deep_peer(미리 세어 둔 표 · migration-181) · 사진 주소는 함수 sub-view { action: 'deep' } 로 보이는 것만
   숫자 하나로 통일 — 「과제 낸 날」 = 올해 1월 1일 ~ 오늘 · 평일(월 ~ 금) · 앱 달력에서 정시 또는 늦게 낸 날
     (YearSum.compute · NoteStats 와 같은 셈 · 서버 _deep_stat 도 같은 셈) → 제목 · 카드 · 달력 · 레이스 · 순위 모두 이 값
   학생 화면에는 빼곡함 · 점수 · AI 같은 말을 쓰지 않는다 · 기록이 모자라면 칸을 숨긴다(가짜 숫자 없음)
   20261219m(2차 · migration-182) — 순간 포착 4장면(지문 장악 · 오답정리 · 질문 · 다짐) · 갤러리는 사진 종류(c)로 · 판별 전 사진은 빼고 · 초점 나간 사진(b)은 뒤로
     「질문과 쌤 답변」(학생: 원문 + 「부모님께도 보여 주기」 / 학부모: 쌤 답변 + 질문 번호 · 체크한 카드만 원문 — 서버(hub_app_record)가 거른 값 그대로)
     「성장 일기」(잘한 점 · 발전하고 싶은 점 — 그때의 다짐 → 지금의 나 · 가장 많이 쓴 말 · 매일의 한 줄 · 코치룸이 숨긴 카드는 서버가 뺌)
     크게 보기 = 보정본(sub-scan) · 없으면 앱 원본(긴 변 그대로) · 확대 · 이동
   ============================================================ */
(function (global) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var LABEL = { '인문': '인문예술', '사회': '사회문화', '현대시': '현대시가' };
  var QL = ['1~3월', '4~6월', '7~9월', '10~12월'];
  /* 화면에 쓰지 않는 말 — 20261219n: 「점수」는 쌤이 매긴 「오답정리 점수」 · 「필기 점수」로만 씀(3차 관리 기록 · 새로운 소식) */
  var BAN = /빼곡|(?<!오답정리 |필기 )점수|\bAI\b|인공지능|판별|보정/;

  /* ---------- 가이드북 처방 묶음 (20261219l) ----------
     근거: 「2026 국어 마라톤 학습법 가이드북」 8장 독서 영역별 접근 · 7장 문학 표 · 2장 3단 오답정리 / 지문 장악 · 5장 어휘
           (확정 시안 · 약점 챌린지 갈래 설명 8종 문구)
     영역마다 t = 처방 제목 뒷부분 · rx 첫째 = 그 영역 고유 읽기 방법 · 둘째 · 셋째 = 지문 장악 · 어휘 · 3단 오답정리 중 그 영역에 맞는 것
     한 줄 = [제목, 설명, 8주 일정 머리, 8주 일정 한 줄] */
  var R_DOUBT = ['맞았어도 고민한 선지는 3단 오답정리', '「나는 왜 이 선지를 골랐지?」(1단계) → 정답의 근거 문장(2단계) → 앞으로의 판단 기준(3단계)을 적어 애매함을 없앱니다.', '3단 오답정리', '고민한 선지까지 3단계로'];
  var R_TERM = ['모르는 개념어는 지문 위에 바로 적기', '뜻을 정확히 설명할 수 없으면 「모르는 단어」로 처리하고, 사전 뜻을 지문 위에 적은 뒤 그 문장을 다시 읽습니다.', '개념어', '모르는 개념어 뜻을 지문 위에'];
  var R_CORE = ['문단마다 한 줄 요약 + 역할, 마지막에 중심 한 줄', '정의 · 원리 제시 · 비교 · 예시 · 반박 · 결론 중 문단의 역할을 적고, 지문 전체의 중심을 한 줄로 정리합니다.', '문단 역할', '문단 요약 + 역할 · 중심 한 줄'];
  var R_SITU = ['「상황 → 반응」 한 줄로 지문 장악', '화자나 대상이 처한 상황과 그 속의 정서 · 태도를 한 줄로 정리합니다.', '한 줄 정리', '「상황 → 반응」 한 줄'];
  var RX = {
    '인문': { t: '나만의 말로 바꿔 읽기부터', why: '인문예술 지문은 개념 사이의 관계처럼 추상적인 내용을 다뤄, 개념이 머릿속에 그려지지 않으면 문단이 넘어갈수록 흐름을 놓치기 쉽습니다.',
      rx: [['추상 개념은 나만의 말로 바꿔 읽기', '「그러니까 쉽게 말하면 ~라는 거네」처럼 한 번 바꿔 봅니다. 두 사람 이상의 관점이 나오면 공통점과 차이점을 나눠 둡니다.', '나만의 말', '추상 개념을 쉬운 말로 바꾸기'], R_CORE, R_DOUBT] },
    '사회': { t: '원칙 · 예외와 이론 · 실제를 나눠 읽기부터', why: '사회문화에는 법 · 경제 지문이 섞여 있는데, 법은 원칙-예외 구조로, 경제는 이론과 실제 두 층위로 정보가 짜여 같은 방식으로 읽으면 근거를 놓치기 쉽습니다.',
      rx: [['법은 원칙 · 예외, 경제는 이론 · 실제로 나눠 읽기', '「원칙적으로 ~, 다만 ~」 자리에 표시하고, 경제 지문은 지금 문장이 이론 설명인지 실제 상황인지 구분하며 읽습니다.', '원칙 · 예외', '원칙과 예외 · 이론과 실제 표시'],
           ['「요건 → 효과」 · 「↑ ↓」 화살표로 지문 장악', '법은 조건과 결과를, 경제는 변수 사이의 관계를 화살표나 표로 정리하고 마지막에 중심을 한 줄로 적습니다.', '화살표 정리', '요건 → 효과 · 변수 ↑ ↓'],
           ['낯선 법률 · 경제 용어는 지문 위에 바로 적기', '비슷해 보이는 용어를 섞지 않도록 뜻을 지문 위에 적은 뒤 그 문장을 다시 읽습니다.', '용어', '낯선 용어 뜻을 지문 위에']] },
    '과학기술': { t: '과정마다 목적 확인부터', why: '과학기술 지문은 원리와 작동 과정을 길게 설명해, 지금 읽는 부분이 전체 과정의 어디쯤인지 놓치면 뒤의 설명과 선지가 함께 흔들립니다.',
      rx: [['과정마다 「이 단계는 무엇을 위한 거지?」 확인하기', '단계에 번호를 붙여 순서를 표시하고, 단계마다 목적을 확인하며 읽습니다.', '과정의 목적', '단계마다 목적 확인 · 번호'],
           ['과정은 순서도(①→②→③)로 지문 장악', '문단마다 한 줄 요약 + 역할을 적고, 과정은 그림이나 순서도로 정리합니다.', '순서도', '과정을 순서도로 정리'], R_DOUBT] },
    '주제통합': { t: '글마다 중심부터', why: '주제통합 지문은 두 글의 관점을 비교해야 해서, 글마다 중심을 따로 잡지 않으면 선지에서 섞이기 쉽습니다.',
      rx: [['(가) · (나) 글마다 중심을 한 줄씩', '두 글을 따로 장악한 뒤 공통점과 차이점을 한 줄로 비교합니다.', '두 글 비교', '글마다 중심 · 공통점 · 차이점'], R_CORE, R_DOUBT] },
    '현대소설': { t: '장면과 심리로', why: '현대소설은 인물의 심리를 직접 말해 주기보다 행동과 말로 보여 주는 간접 제시가 많아, 심리를 추론하는 단계에서 흔들리기 쉽습니다.',
      rx: [['행동과 말 뒤에 숨은 심리 추론하기', '「이 행동은 어떤 마음에서 나온 거지?」를 묻고, 시대적 배경을 떠올리며 주인공의 심리에 공감합니다.', '심리 추론', '행동 · 말 뒤의 심리 적기'],
           ['장면마다 이름 붙이고 심리 변화 적기', '줄거리를 길게 쓰지 않고 「주인공이 ○○와 갈등을 겪는 장면」처럼 이름을 붙이고, 장면마다 심리 변화를 함께 적습니다.', '장면 나누기', '장면 이름 + 심리 변화'], R_DOUBT] },
    '고전소설': { t: '인물 관계로', why: '고전소설은 인물이 많이 나오고 장면이 빠르게 바뀌어, 누가 누구의 편인지 관계를 놓치면 사건의 전모와 교훈을 잡기 어렵습니다.',
      rx: [['누가 누구의 편인지 인물 관계 정리하기', '편과 갈등을 나눠 읽고, 사건의 전모와 전달하려는 교훈(권선징악 · 효 · 충)을 잡습니다.', '인물 관계', '편 · 갈등으로 관계 정리'],
           ['장면 이름 + 인물 관계도로 지문 장악', '장면마다 이름을 붙이고, 인물 관계도를 간단히 그려 둡니다.', '관계도', '장면 이름 + 관계도'], R_DOUBT] },
    '현대시': { t: '상황 → 반응으로', why: '현대시는 화자가 처한 상황과 그 속의 정서를 다양한 표현으로 드러내, 상황과 정서를 나누지 않으면 선지의 근거를 찾기 어렵습니다.',
      rx: [['화자의 상황과 반응(정서)을 나눠 잡기', '상황은 화자나 대상이 처한 객관적인 상태(예: 이별), 반응은 그 속의 정서와 태도(예: 그리움)입니다. 표현마다 어떤 정서를 드러내는지 연결합니다.', '상황 → 반응', '상황과 정서 나눠 잡기'],
           R_SITU, ['뜻을 설명할 수 없는 시어 · 개념어는 지문 위에', '고즈넉하다 · 관조하다 · 달관하다처럼 뜻을 설명할 수 없는 말은 지문 위에 바로 적어 둡니다.', '시어 · 개념어', '모르는 시어 뜻 적기']] },
    '고전시가': { t: '대주제부터 잡고', why: '고전시가는 옛말과 한자어가 많아 낯설지만 주제가 풍류 · 한 · 기행 · 교훈으로 한정되어, 대주제를 먼저 잡지 않으면 해석이 흔들립니다.',
      rx: [['첫 몇 줄에서 대주제(풍류 · 한 · 기행 · 교훈) 정하기', '대주제를 먼저 정하고, 모르는 구절은 그 대주제에 맞춰 뜻을 짐작하며 읽습니다.', '대주제', '풍류 · 한 · 기행 · 교훈 먼저'],
           R_SITU, ['옛말 · 한자어는 뜻을 지문 위에 바로 적기', '모르는 옛말 · 한자어는 뜻을 지문 위에 적은 뒤 그 구절을 다시 읽습니다.', '옛말 · 한자어', '옛말 뜻을 지문 위에']] },
    '수필': { t: '경험과 깨달음으로', why: '수필은 글쓴이의 경험과 깨달음이 섞여 나와, 둘을 나누지 않으면 중심 생각을 놓치기 쉽습니다.',
      rx: [['경험과 깨달음을 나눠 적기', '상황(경험)과 반응(생각)을 두 축으로 정리합니다.', '경험 → 깨달음', '경험과 생각을 나눠 적기'], R_SITU, R_DOUBT] },
    '극': { t: '장면과 심리로', why: '극은 대사와 지시문으로만 장면이 전개되어, 장면과 인물의 마음을 나눠 잡지 않으면 갈등의 흐름을 놓치기 쉽습니다.',
      rx: [['대사 · 지시문 뒤에 숨은 심리 추론하기', '「이 말은 어떤 마음에서 나온 거지?」를 묻고, 지시문의 행동과 함께 읽습니다.', '심리 추론', '대사 · 지시문 뒤의 심리'],
           ['장면마다 이름 붙이고 갈등 적기', '장면마다 「○○와 ○○가 갈등하는 장면」처럼 이름을 붙이고 인물의 마음 변화를 함께 적습니다.', '장면 나누기', '장면 이름 + 갈등'], R_DOUBT] }
  };
  var RX_READ = { t: '문단 역할부터', why: '독서 지문은 문단마다 하는 일이 달라, 역할을 놓치면 글 전체의 구조를 잃기 쉽습니다.', rx: [R_CORE, R_TERM, R_DOUBT] };
  var RX_LIT = { t: '장면과 정서로', why: '문학은 정서와 심리를 직접 말해 주지 않는 경우가 많아, 장면과 상황을 나눠 잡지 않으면 근거를 놓치기 쉽습니다.', rx: [RX['현대소설'].rx[1], R_SITU, R_DOUBT] };
  var ROUTINE = [['스톱워치는 켜되 제한 시간은 두지 않기', '시간은 빨리 풀려고가 아니라 몰입하려고 잽니다.'],
                 ['채점 직후 3단 오답정리 → 지문 장악 → 코칭 영상', '영상은 필기하지 말고 내 생각과 쌤 생각의 차이를 비교하며 봅니다.'],
                 ['필기노트 5~10분 복습', '필기노트는 내게 부족한 부분만 과제에 옮겨 적습니다.']];

  /* ---------- 작은 도구 ---------- */
  function valid(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
  function kstDay(s) { var t = Date.parse(s); return isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : ''; }
  function wd(d) { var x = new Date(d + 'T00:00:00Z').getUTCDay(); return global.AppWeek && AppWeek.isWeekend ? !AppWeek.isWeekend(d) : x >= 1 && x <= 5; }   /* AppWeek 스위치 (20261229e) */
  /* 학생 글 — 공용 정리(utext.js · <br> → 줄바꿈 · 태그 지움) */
  function ut(v) { return global.UText ? global.UText.clean(v) : String(v == null ? '' : v).trim(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function md(d) { return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)); }
  function mdk(d) { return (+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일'; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function lab(sub) { return LABEL[sub] || sub; }
  function josa(w, a, b) { var c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? a : b; }
  function rateOf(list) { var q = 0, s = 0; list.forEach(function (x) { q += x.n; s += x.r * x.n; }); return q ? s / q : null; }
  function calBy(data) {   /* YearSum.calBy 와 같음 — 지난 반 먼저 · 지금 반이 덮음 */
    var by = {}, o = data && data.old && typeof data.old === 'object' ? data.old : {};
    var put = function (c) { if (c && typeof c === 'object' && valid(c.date)) by[c.date] = String(c.status || ''); };
    /* 쉬는 날(평일 수업 현강 반의 앱 달력 강 번호 0) — 연속을 끊지도 늘리지도 않게 빼 둠 · 규칙이 꺼져 있으면 예전 그대로 (AppWeek.restDay · 20261229d) */
    var R = global.AppWeek && AppWeek.restDay, skip = function (src) { return function (c) { if (!(R && R(src, c))) put(c); }; };
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(skip(o));
    (Array.isArray(data && data.calendar) ? data.calendar : []).forEach(skip(data));
    return by;
  }
  function yearSum(data, Y, today) {
    if (global.YearSum && YearSum.compute) return YearSum.compute(data, Y, today);
    var a = Y + '-01-01', end = today < Y + '-12-31' ? today : Y + '-12-31', by = calBy(data), run = 0;
    var out = { total: 0, streak: 0, onTime: 0, months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], monthsN: 0 };
    Object.keys(by).filter(function (d) { return d >= a && d <= end; }).sort().forEach(function (d) {
      var st = by[d];
      if (!wd(d) || st === 'exempt' || st === 'wait') return;     /* 집계 중(sync-pend.js · 20261222h)은 끊지도 세지도 않음 */
      if (st === 'onTime' || st === 'late') { out.total++; out.months[+d.slice(5, 7) - 1]++; if (st === 'onTime') out.onTime++; run++; if (run > out.streak) out.streak = run; }
      else if (d !== today) run = 0;
    });
    out.monthsN = out.months.filter(function (n) { return n > 0; }).length;
    return out;
  }
  /* 목표 — 지금 + (100 − 지금) ÷ 3 (반올림) · 95 넘지 않음 · 이미 95 이상이면 그대로 */
  function target(v) { return v >= 95 ? v : Math.min(95, Math.round(v + (100 - v) / 3)); }

  /* ============================================================
     계산 (순수 · 시험) — data: 러닝노트 앱 기록 · today: 'YYYY-MM-DD'
     ============================================================ */
  function compute(data, today, year) {
    var Y = +year || +String(today).slice(0, 4), a = Y + '-01-01', end = today < Y + '-12-31' ? today : Y + '-12-31';
    var M = { year: Y, today: today, end: end, from: '', ok: false };
    if (!data || typeof data !== 'object' || end < a) return M;
    var ys = yearSum(data, Y, today), by = calBy(data);
    M.total = ys.total; M.streak = ys.streak; M.onTimeN = ys.onTime; M.months = ys.months.slice(); M.monthsN = ys.monthsN;
    M.onTime = ys.total ? Math.round(100 * ys.onTime / ys.total) : 0;
    /* 과제가 있던 평일(분모) — 같은 달력 · 면제 뺌 · 오늘 아직 안 낸 것 뺌 */
    var has = [], base = 0, days = [];
    for (var i = 0; i < 12; i++) has.push(false);
    Object.keys(by).sort().forEach(function (d) {
      if (d < a || d > end) return;
      if (!M.from) M.from = d;
      has[+d.slice(5, 7) - 1] = true;
      if (!wd(d) || by[d] === 'exempt' || by[d] === 'wait') return;     /* 집계 중(앱 기록을 아직 못 받은 날)은 분모에서 뺌 (20261222h) */
      var done = by[d] === 'onTime' || by[d] === 'late';
      if (d === today && !done) return;
      base++; days.push(d);
    });
    M.base = base; M.days = days; M.by = by;
    M.ord = global.DayCell && global.DayCell.ordOf ? global.DayCell.ordOf(data) : null;   /* 주말 칸 「어휘」 · 「복습」 = 앱 달력 강 번호 (표시만 · 20261229g) */
    M.rate = base ? Math.round(100 * M.total / base) : 0;
    var m0 = has.indexOf(true), m1 = +end.slice(5, 7) - 1;
    M.m0 = m0; M.m1 = m1; M.rest = [];
    if (m0 >= 0) for (var m = m0; m <= m1; m++) if (!has[m]) M.rest.push(m);
    M.enrolled = m0 >= 0 ? (m1 - m0 + 1 - M.rest.length) : 0;
    /* 문항 · 영역 — 능력치와 같은 셈(Ability.items · 지난 반 포함) · 독서 · 문학 세부 영역만 */
    var AB = global.Ability, its = AB && AB.items ? AB.items(data) : [];
    M.items = its.filter(function (x) { return x.date >= a && x.date <= end && (x.top === '독서' || x.top === '문학') && x.sub; })
      .map(function (x) { return { date: x.date, g: x.top, k: x.sub, s: lab(x.sub), r: x.r, n: x.n }; });
    M.q = M.items.reduce(function (s, x) { return s + x.n; }, 0);
    M.work = global.YearSum && YearSum.work ? YearSum.work(data, Y, today) : null;     /* 푼 문제 · 지문 = 결산과 같은 셈 (20261230b) */
    M.acc = M.q ? r1(rateOf(M.items)) : null;
    var gAcc = function (g) { var xs = M.items.filter(function (x) { return x.g === g; }); return xs.length >= 3 ? Math.round(rateOf(xs)) : null; };
    M.read = gAcc('독서'); M.lit = gAcc('문학');
    /* 어휘 — 과제 이름 · 영역에 「어휘」가 있고 맞힌 수 · 문항 수가 있는 것 */
    var W = AB && AB.withOld ? AB.withOld(data) : data, voc = [];
    ((W && W.history) || []).forEach(function (h) {
      if (!h || !h.submittedAt) return;
      var d = kstDay(h.submittedAt);
      if (!d || d < a || d > end) return;
      var isV = /어휘/.test(String(h.title || '')), c = null, t = null;
      if (Array.isArray(h.parts)) {
        var vp = h.parts.filter(function (p) { return p && /어휘/.test(String(p.c || '')) && +p.n > 0 && isFinite(+p.k); });
        if (vp.length) { isV = true; c = vp.reduce(function (s, p) { return s + +p.k; }, 0); t = vp.reduce(function (s, p) { return s + +p.n; }, 0); }
      }
      if (!isV) return;
      if (c == null && typeof h.correct === 'number' && typeof h.total === 'number' && h.total > 0) { c = h.correct; t = h.total; }
      if (c == null || !(t > 0)) return;
      voc.push({ date: d, c: c, t: t });
    });
    voc.sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; });
    /* 20261219l — 어휘 테스트 = 가장 흔한 문항 수(보통 30)인 것만 · 평일 과제 안의 짧은 어휘 칸(4문항 등)은 섞지 않음 */
    var tc = {}; voc.forEach(function (v) { tc[v.t] = (tc[v.t] || 0) + 1; });
    M.vocT = +Object.keys(tc).sort(function (p, q) { return tc[q] - tc[p] || q - p; })[0] || 0;
    M.voc = M.vocT >= 10 ? voc.filter(function (v) { return v.t === M.vocT; }) : [];
    /* 첫 석 달 · 최근 석 달 평균(맞힌 개수) — 제목 · 그래프 옆 숫자 · 전체 스탯 「어휘」가 모두 이 값 */
    if (M.voc.length) {
      var avgC = function (a) { return a.length ? r1(a.reduce(function (s, v) { return s + v.c; }, 0) / a.length) : null; };
      var f0 = M.voc[0].date, fEnd = addMonths(f0.slice(0, 8) + '01', 3), rFrom = addMonths(end.slice(0, 8) + '01', -2);
      M.vocA = avgC(M.voc.filter(function (v) { return v.date < fEnd; }));
      M.vocR = avgC(M.voc.filter(function (v) { return v.date >= rFrom; }));
      M.vocRN = M.voc.filter(function (v) { return v.date >= rFrom; }).length;
      M.vocSame = fEnd > rFrom;                                  /* 기록이 석 달 남짓이면 처음 · 최근이 겹침 */
      M.vocRate = M.vocR == null ? null : r1(100 * M.vocR / M.vocT);
    }
    /* 영역 — 석 달(분기)마다 · 달마다 */
    var qOf = function (d) { return Math.floor((+d.slice(5, 7) - 1) / 3); };
    var qEnd = qOf(end), R = -1;
    for (var k = qEnd; k >= 0 && R < 0; k--) if (M.items.filter(function (x) { return qOf(x.date) === k; }).length >= 8) R = k;
    M.R = R;
    var names = [];
    M.items.forEach(function (x) { if (names.indexOf(x.k) < 0) names.push(x.k); });
    M.areas = names.map(function (key) {
      var xs = M.items.filter(function (x) { return x.k === key; });
      var q = [0, 1, 2, 3].map(function (k) { var y = xs.filter(function (x) { return qOf(x.date) === k; }); return { n: y.length, v: y.length >= 2 ? Math.round(rateOf(y)) : null }; });
      var mm = []; for (var m = 0; m < 12; m++) { var y = xs.filter(function (x) { return +x.date.slice(5, 7) - 1 === m; }); mm.push({ n: y.length, v: y.length ? Math.round(rateOf(y)) : null }); }
      var low = xs.slice().sort(function (p, q2) { return p.r - q2.r; })[0];
      return { k: key, a: lab(key), g: xs[0].g, n: xs.length, qn: xs.reduce(function (s, x) { return s + x.n; }, 0), y: Math.round(rateOf(xs)), q: q, m: mm,
               full: xs.filter(function (x) { return x.r >= 100; }).length, low: low ? { date: low.date, r: Math.round(low.r) } : null };
    });
    var cur = function (x) { return R >= 0 ? x.q[R] : { n: 0, v: null }; };
    var prev = function (x) { return R > 0 ? x.q[R - 1] : { n: 0, v: null }; };
    /* 20261219l — 비교 기준 하나: 최근 석 달 지문 3개 이상인 영역만(영역 지도 · 처방 「N개 영역 중」 같은 수) · 모자란 영역은 M.out 에 이름만 */
    M.out = M.areas.filter(function (x) { return R >= 0 && cur(x).n > 0 && cur(x).n < 3; }).map(function (x) { return x.a; });
    M.cards = M.areas.filter(function (x) { return cur(x).n >= 3 && cur(x).v != null; }).map(function (x) {
      var c = cur(x).v, p = prev(x).v, dl = p == null ? null : c - p;
      return { a: x.a, k: x.k, v: c, n: cur(x).n, p: p, d: dl, dn: dl != null && dl <= -5, up: dl != null && dl >= 5, area: x };
    }).sort(function (p, q) { return q.v - p.v || q.n - p.n; });
    /* 처방 고르기 — 가장 낮은 영역 · 가장 많이 내려간 영역(없으면 두 번째로 낮은) · 최강점 1개 */
    var el = M.cards;
    var low = el.slice().sort(function (p, q) { return p.v - q.v || q.n - p.n; })[0] || null;
    var rest = el.filter(function (c) { return c !== low; });
    var drops = rest.filter(function (c) { return c.p != null && c.area.q[R - 1].n >= 3 && c.d <= -5; }).sort(function (p, q) { return p.d - q.d; });
    var drop = drops[0] || null, second = null;
    if (!drop) second = rest.slice().sort(function (p, q) { return p.v - q.v || q.n - p.n; })[0] || null;
    if (second && second.v >= 90) second = null;            /* 90% 이상이면 공략 지점이 아님 */
    if (low && low.v >= 90) low = null;
    M.rx = [];
    if (M.monthsN >= 2 && R >= 0) {
      if (low) M.rx.push(rxArea('low', low, M, el.length));
      if (drop) M.rx.push(rxArea('drop', drop, M, el.length));
      else if (second) M.rx.push(rxArea('second', second, M, el.length));
    }
    /* 최강점 — 꾸준함(과제가 있던 평일 20일 이상 · 낸 비율 85% 이상) · 아니면 최근 석 달 가장 높은 영역 */
    var picked = M.rx.map(function (r) { return r.k; });
    var best = el.filter(function (c) { return picked.indexOf(c.k) < 0; })[0] || null;
    if (base >= 20 && M.rate >= 85) M.strong = { kind: 'routine' };
    else if (best && best.v >= 75) M.strong = { kind: 'area', c: best };
    else M.strong = null;
    if (M.monthsN >= 2 && M.strong) M.rx.push(M.strong.kind === 'routine' ? rxRoutine(M) : rxKeep(M.strong.c, M));
    M.ok = M.total > 0 || M.items.length > 0;
    return M;
  }
  function rxArea(kind, c, M, cnt) {
    var B = RX[c.k] || (c.area.g === '독서' ? RX_READ : RX_LIT), R = M.R, t = target(c.v);
    var qs = [], ql = [];
    c.area.q.forEach(function (x, i) { if (i <= R && x.v != null) { qs.push(x.v); ql.push(QL[i]); } });
    var dx = kind === 'drop'
      ? QL[R - 1] + ' ' + c.p + '%에서 ' + QL[R] + ' ' + c.v + '%로 내려왔습니다(지문 ' + c.n + '개' + (c.n < 8 ? '라 한두 지문의 영향일 수 있습니다' : '') + '). '
      : (c.p != null && c.p - c.v >= 3 ? QL[R - 1] + ' ' + c.p + '%에서 ' : '') + QL[R] + ' ' + c.v + '%로 ' + (cnt > 1 ? cnt + '개 영역 중 ' + (kind === 'low' ? '가장' : '두 번째로') + ' 낮습니다' : '정답률이 아직 높지 않습니다') + '(지문 ' + c.n + '개). ';
    return { kind: kind, k: c.k, t: c.a + josa(c.a, '은', '는') + ' ' + B.t,
             ev: c.v, evu: '%', evs: kind === 'drop' ? QL[R - 1] + ' ' + c.p + '% → ' + QL[R] : QL[R] + ' 정답률' + (cnt > 1 ? ' · ' + cnt + '개 영역 중 ' + (kind === 'low' ? '가장' : '두 번째로') + ' 낮음' : ''),
             sp: { v: qs, l: ql, t: t, u: '%' }, dx: dx + B.why, rx: B.rx, g: { cur: c.v, tgt: t, u: '%', lo: Math.max(0, Math.min(c.v, t) - 20), hi: 100 }, wk: B.rx };
  }
  function rxRoutine(M) {
    var ms = [], ml = [];
    for (var m = Math.max(M.m0, M.m1 - 5); m <= M.m1; m++) if (M.rest.indexOf(m) < 0) {
      var b = M.days.filter(function (d) { return +d.slice(5, 7) - 1 === m; }).length;
      if (b) { ms.push(Math.round(100 * M.months[m] / b)); ml.push((m + 1) + '월'); }
    }
    var vocOn = M.voc.length >= 4, rx = ROUTINE.map(function (x) { return x.slice(); });
    if (vocOn) rx[2] = ['필기노트 5~10분 복습 · 주말 어휘 테스트 꾸준히', rx[2][1]];
    return { kind: 'routine', k: '', t: '최강점인 루틴은 그대로', ev: M.total + '/' + M.base, evu: '일', evs: '평일 과제 제출', sp: { v: ms, l: ml, t: 90, u: '%' },
             dx: '평일 과제 ' + M.base + '일 중 ' + M.total + '일을 냈고, 가장 길게 ' + M.streak + '일 연속으로 이어 냈습니다. 꾸준함이 지금 성장의 바탕입니다. 방학에 루틴이 끊기면 가장 먼저 흔들리는 것이 이 꾸준함입니다. 하루 30~50분, 1일 1지문 1코칭의 순서를 그대로 지키는 것이 가장 강력한 처방입니다.',
             rx: rx, g: { cur: M.rate, tgt: 90, u: '%', lo: 50, hi: 100, keep: '90% 이상 유지' } };
  }
  function rxKeep(c, M) {
    var B = RX[c.k] || (c.area.g === '독서' ? RX_READ : RX_LIT), R = M.R, qs = [], ql = [];
    c.area.q.forEach(function (x, i) { if (i <= R && x.v != null) { qs.push(x.v); ql.push(QL[i]); } });
    return { kind: 'keep', k: c.k, t: '최강점인 ' + c.a + josa(c.a, '은', '는') + ' 그대로', ev: c.v, evu: '%', evs: QL[R] + ' 정답률 · 가장 높음', sp: { v: qs, l: ql, t: c.v, u: '%' },
             dx: c.a + josa(c.a, '은', '는') + ' ' + QL[R] + ' ' + c.v + '%로 가장 높은 영역입니다. 지금 읽는 방식이 맞다는 뜻이니 같은 순서를 그대로 지키는 것이 가장 강력한 처방입니다.',
             rx: [B.rx[0], ROUTINE[1], ROUTINE[0]], g: { cur: c.v, tgt: c.v, u: '%', lo: Math.max(0, c.v - 30), hi: 100, keep: c.v + '% 이상 유지' } };
  }
  /* 8주 일정 — 처방 영역 두 개의 묶음 + 점검 두 번 */
  function weeks(M) {
    var A = M.rx.filter(function (r) { return r.wk; }), a = A[0] ? A[0].wk : null, b = A[1] ? A[1].wk : null;
    if (!a) return null;
    var w = function (x) { return [x[2], x[3]]; };
    /* 고를 차례 — 처방 1 의 1 · 2 → 처방 2 의 1 · 2 → 남은 것 · 3단 오답정리 · 개념어 · 문단 역할 (8주 일정 머리가 겹치지 않게) */
    var pool = [a[0], a[1], b ? b[0] : a[2], b ? b[1] : null, a[2], b ? b[2] : null, R_DOUBT, R_TERM, R_CORE].filter(Boolean), used = [], heads = {};
    pool.forEach(function (x) { if (used.length < 5 && !heads[x[2]]) { heads[x[2]] = 1; used.push(x); } });
    var L = [w(used[0]), w(used[1]), w(used[2]), ['중간 점검', '러닝노트 영역별 정답률 확인', 1], w(used[3]), w(used[4]), ['실전 점검', '주 1회 모의고사로 기준 확인'], ['결과 확인', '다음 정밀 분석에서 목표 달성 비교', 1]];
    return L.map(function (x, i) { return [(i + 1) + '번째 주', x[0], x[1], x[2]]; });
  }
  /* 전체 속 위치 — 다른 학생 숫자(내림차순 · 나 빼고) + 내 숫자 */
  function rank(me, arr) {
    var all = (arr || []).filter(function (v) { return typeof v === 'number' && isFinite(v); }).concat([me]).sort(function (p, q) { return p - q; });
    var N = all.length, r = 1 + all.filter(function (v) { return v > me; }).length;
    var at = function (p) { return all[Math.min(N - 1, Math.max(0, Math.round(p * (N - 1))))]; };
    return { N: N, r: r, med: at(0.5), p90: at(0.9), max: all[N - 1] };
  }
  /* 제목 한 문장 */
  function headline(M, name, pr) { return headline0(M, name, pr).replace(/%(?=[가-힣])/g, '%\u2060'); }   /* 「95%를」이 줄에서 갈라지지 않게 */
  function headline0(M, name, pr) {
    var who = (name ? name + ' ' : '') + '학습자님';
    var S = '', T = '';
    if (M.strong) {
      if (M.strong.kind === 'routine') S = pr && pr.days && pr.days.N >= 20 && rankTxt(pr.days, 'days', true) ? rankTxt(pr.days, 'days', true) + '의 꾸준함' : '평일 과제 ' + M.rate + '%를 낸 꾸준함';
      else S = '정답률 ' + M.strong.c.v + '%의 ' + M.strong.c.a;
    }
    /* 20261219n — 다음 공략 지점 = 지금 진행 중인 처방(저장 · 8주 고정)의 첫 번째 영역 · 최강점은 열 때마다 최신 기록 */
    var first = M.rx.filter(function (r) { return r.kind !== 'routine' && r.kind !== 'keep'; })[0];
    if (M.lead !== undefined) { if (M.lead) T = M.lead + ' 지문'; }
    else if (first) T = lab(first.k) + ' 지문';
    if (S && T) return who + '의 최강점은 ' + S + '이고, 다음 공략 지점은 ' + T + '입니다.';
    if (S) return who + '의 최강점은 ' + S + '입니다.';
    if (T) return who + '의 다음 공략 지점은 ' + T + '입니다.';
    return who + '은 올해 과제를 ' + M.total + '일 냈습니다.';
  }

  /* ============================================================
     화면
     ============================================================ */
  var S = null;   /* 열린 화면 하나 */
  function RM() { return !!(global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function col(n) { return S && S.root ? getComputedStyle(S.root).getPropertyValue(n).trim() : ''; }
  function el(n, a, p) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
  function $(id) { return S && S.root ? S.root.querySelector('#' + id) : null; }
  function tipOn(box) {
    var t = box.querySelector('.tip');
    return { show: function (x, y, h) { if (!t) return; t.innerHTML = h; t.style.left = x + 'px'; t.style.top = y + 'px'; t.style.opacity = 1; }, hide: function () { if (t) t.style.opacity = 0; } };
  }
  function mascot(w, d) {
    var src = '../assets/chars/' + (w === 'tony' ? 'deep-maratoni.webp' : 'deep-marabugi.webp');
    return '<div class="ms" style="--d:' + d + 's" aria-hidden="true"><span class="ms-sp"><i></i><i></i><i></i></span><span class="ms-sh"></span><span class="ms-b"><img src="' + src + '" alt="" decoding="async"></span></div>';
  }
  function peerStrip(me, med, p90, max, hot) {
    var W = 220, X = function (v) { return 6 + (W - 12) * Math.min(v, max) / (max || 1); };
    var c = hot ? '#fff' : col('--pu'), m = hot ? 'rgba(255,255,255,.55)' : col('--mute');
    return '<svg viewBox="0 0 ' + W + ' 30"><line x1="6" x2="' + (W - 6) + '" y1="12" y2="12" stroke="' + (hot ? 'rgba(255,255,255,.25)' : col('--line')) + '" stroke-width="6" stroke-linecap="round"/>' +
      '<line x1="6" x2="' + X(me) + '" y1="12" y2="12" stroke="' + c + '" stroke-width="6" stroke-linecap="round" class="draw" style="--len:300"/>' +
      '<line x1="' + X(med) + '" x2="' + X(med) + '" y1="5" y2="19" stroke="' + m + '" stroke-width="2"/><line x1="' + X(p90) + '" x2="' + X(p90) + '" y1="5" y2="19" stroke="' + m + '" stroke-width="2"/>' +
      '<circle cx="' + X(me) + '" cy="12" r="6.5" fill="' + c + '" stroke="' + (hot ? 'rgba(0,0,0,.15)' : col('--bg')) + '" stroke-width="2"/>' +
      '<text x="' + X(med) + '" y="29" text-anchor="middle" font-size="9" fill="' + m + '">중간 ' + med + '</text><text x="' + X(p90) + '" y="29" text-anchor="middle" font-size="9" fill="' + m + '">상위10% ' + p90 + '</text></svg>';
  }
  function pbar(v, hot) {
    var W = 220, X = function (x) { return 6 + (W - 12) * Math.max(0, Math.min(100, x)) / 100; }, c = hot ? '#fff' : col('--pu'), m = hot ? 'rgba(255,255,255,.6)' : col('--mute');
    return '<svg viewBox="0 0 ' + W + ' 30"><line x1="6" x2="' + (W - 6) + '" y1="12" y2="12" stroke="' + (hot ? 'rgba(255,255,255,.25)' : col('--line')) + '" stroke-width="6" stroke-linecap="round"/>' +
      '<line x1="6" x2="' + X(v) + '" y1="12" y2="12" stroke="' + c + '" stroke-width="6" stroke-linecap="round" class="draw" style="--len:300"/>' +
      '<circle cx="' + X(v) + '" cy="12" r="6.5" fill="' + c + '" stroke="' + (hot ? 'rgba(255,255,255,.35)' : col('--bg')) + '" stroke-width="2"/>' +
      '<text x="6" y="29" font-size="9" fill="' + m + '">0</text><text x="' + (W - 6) + '" y="29" text-anchor="end" font-size="9" fill="' + m + '">100%</text></svg>';
  }

  /* ---------- 질문과 쌤 답변 · 성장 일기 (20261219m · 계산만 · AI 없음) ---------- */
  /* 기록 한 줄 키 — 서버 _deep_key 와 같음(앱 숙제 id · 없으면 제출 시각) */
  function keyOf(h) { return String(h.id != null && h.id !== '' ? h.id : (h.submittedAt || '')).slice(0, 60); }
  /* 아주 짧은 인사만 — 서버 _deep_greet 와 같은 규칙(학부모 화면은 서버가 qg 로 알려 줌) */
  var GREET = /^(과제|제출|완료|확인|감사|수고|안녕|잘부탁|늦어서죄송|죄송|늦게|오늘|열심히|했습니다|합니다|드립니다|드려요|해요|했어요|ㅎ|ㅋ)+(합니다|했습니다|드립니다|해요|했어요|요|니다)?$/;
  function greet(t) { var s = String(t || '').replace(/[\s!~.,·^♡♥❤😊🙂🙏ㅠㅜ\-]+/g, ''); return s.length <= 14 && GREET.test(s); }
  function hwList(data, Y, end) {
    var AB = global.Ability, W = AB && AB.withOld ? AB.withOld(data) : data, a = Y + '-01-01', seen = {};
    return ((W && W.history) || []).filter(function (h) {
      if (!h || !h.submittedAt) return false;
      var d = kstDay(h.submittedAt), k = keyOf(h);
      if (!d || d < a || d > end || seen[k]) return false;
      seen[k] = 1; return true;
    }).map(function (h) { return { h: h, d: kstDay(h.submittedAt), k: keyOf(h) }; })
      .sort(function (p, q) { return p.d < q.d ? -1 : p.d > q.d ? 1 : 0; });
  }
  function areaOf(M, d) { var x = (M.items || []).filter(function (i) { return i.date === d; })[0]; return x ? x.s : ''; }
  /* 질문 카드 — 학생: 메시지(인사만 · 빈 것 뺌) + 쌤 답변(있으면) / 학부모: 쌤 답변이 있는 날만 · 질문은 번호 요약(qn) · 학생이 보여 주기로 한 카드만 원문 */
  function qaCards(data, M, role) {
    var par = role !== 'student';
    /* 20261219n — 「모든 날」을 위해 쌤 답변만 있는 날도(q = 질문 있음) · 인사만 쓴 글은 질문이 아님 */
    return hwList(data, M.year, M.end).map(function (x) {
      var h = x.h, msg = ut(h.msg), qn = String(h.qn || ''), fb = ut(h.fb);
      if (h.qg === 1 || (msg && greet(msg))) { msg = ''; qn = ''; }
      var q = !!(msg || qn);
      if (!q && !fb) return null;
      if (par && !fb) return null;
      return { ref: x.k, d: x.d, s: areaOf(M, x.d), msg: msg, qn: msg ? '' : qn, fb: fb, q: q };
    }).filter(Boolean);
  }
  /* 성장 일기 — 빈 칸 · 「없음」 · 5자 이하 · 흔한 다짐(「열심히 했다」 등) · 같은 글 반복은 뺌 */
  var CLICHE = /^(딱히|특별히|별로|그냥)?(없|모르|몰라|글쎄)|^(오늘도|다음에도?|더|좀더|조금더|앞으로|계속|항상)?(열심히|최선|꾸준히|잘)(을다)?(했|하겠|하자|할게|할것|했어요|했습니다|하고싶|하기|해야|합니다)|^(다)?(맞았|맞춤|맞음|틀렸다|틀림)|^(성적|점수|등급)(올리|을올리|이오르)/;
  function cliche(t) { var s = String(t || '').replace(/[\s!~.,·^♡♥❤😊🙂🙏ㅠㅜ\-]+/g, ''); return s.length <= 5 || (s.length <= 16 && CLICHE.test(s)); }
  /* all = 같은 글이 여러 번이어도 모두(짝 찾기용 · 가장 늦은 「잘한 점」을 쓰려고) · 기본은 같은 글 한 번만(매일의 한 줄 · 가장 많이 쓴 말) */
  function diaryList(data, M, all) {
    var out = [], seen = {};
    hwList(data, M.year, M.end).forEach(function (x) {
      ['sp', 'im'].forEach(function (k) {
        var t = String(x.h[k] || '').replace(/\s+/g, ' ').trim();
        if (!t || cliche(t)) return;
        var nk = t.replace(/\s/g, '');
        if (seen[nk] && !all) return;
        seen[nk] = 1;
        out.push({ ref: x.k + ':' + k, k: k, d: x.d, s: areaOf(M, x.d), t: t });
      });
    });
    return out;
  }
  /* 그때의 다짐 → 지금의 나 — 같은 주제(낱말 묶음) · 앞의 「발전하고 싶은 점」과 1주 이상 뒤의 「잘한 점」 · 주제가 겹치지 않게 3쌍까지 */
  var TOPICS = [['선지', /선지|선택지|보기를|보기에서/], ['시간', /시간|속도|타이머|스톱워치|오래 ?걸/], ['지문 장악', /지문 ?장악|문단|요약|구조|중심 ?문장/],
                ['오답정리', /오답|틀린|틀렸|실수/], ['어휘', /어휘|단어|개념어|한자|사자성어/], ['집중', /집중|몰입|딴생각|산만/], ['근거', /근거|해설/],
                ['문학', /화자|정서|인물|심리|시어|소설|시가|작품/], ['꾸준함', /매일|꾸준|미루|밀리|밀려|제때|정시|빠짐없/], ['복습', /복습|필기 ?노트|영상/]];
  function topicsOf(t) { return TOPICS.filter(function (x) { return x[1].test(t); }).map(function (x) { return x[0]; }); }
  function pairs(list) {
    var cand = [];
    TOPICS.forEach(function (tp) {
      var ims = list.filter(function (e) { return e.k === 'im' && tp[1].test(e.t); });
      var sps = list.filter(function (e) { return e.k === 'sp' && tp[1].test(e.t); });
      if (!ims.length || !sps.length) return;
      var a = ims[0], later = sps.filter(function (e) { return tOf(e.d) - tOf(a.d) >= 7 * 864e5; });
      if (!later.length) return;
      var b = later[later.length - 1];
      cand.push({ t: tp[0], a: a, b: b, gap: tOf(b.d) - tOf(a.d) });
    });
    cand.sort(function (p, q) { return q.gap - p.gap; });
    var used = {}, out = [];
    cand.forEach(function (c) { if (out.length < 3 && !used[c.a.ref] && !used[c.b.ref]) { used[c.a.ref] = used[c.b.ref] = 1; out.push(c); } });
    return out.sort(function (p, q) { return p.a.d < q.a.d ? -1 : 1; });
  }
  /* 가장 많이 쓴 말 — 두 글자 이상 · 조사 · 끝말 떼고 · 흔한 말(열심히 · 오늘 등) 뺌 · 두 번 이상 쓴 말 5개 */
  var STOP = ('열심히 오늘 내일 어제 이번 다음 정말 너무 조금 많이 그리고 그래서 하지만 그런데 그냥 계속 항상 매우 아주 진짜 다시 처음 생각 부분 문제 과제 공부 ' +
    '이번주 저번 지난 앞으로 거의 모두 모든 같다 같은 하나 그것 이것 저것 때문 그래도 또한 혹시 제가 저는 나는 내가 우리 선생님 다만 좀더 조금더 것을 것이 ' +
    '이었다 있었다 없었다 하는 했던 하는데 했는데 해서 하기 하고 했다 한다 있다 없다 된다 되었다 되는 되고 같아요 같습니다 잘한 잘했다 점은 점이 점을 싶다 싶은 싶어요 ' +
    '좋겠다 좋았다 좋은 앞으론 이제 아직 벌써 오늘은 이번엔 다음엔 다음에 이번에 최대한 최선 꾸준히 확실히 제대로 스스로 자신 정도 이상 이하 모든 무엇 어떻게 왜냐하면').split(' ');
  function stem(w) {
    var s = w.replace(/(으로|에서|에게|한테|까지|부터|처럼|보다|이랑|라고|이라|은|는|이|가|을|를|에|로|와|과|도|만|의|랑)$/, '');
    if (s.length < 2) s = w;
    var v = s.replace(/(했습니다|했어요|하겠다|하겠습니다|했다|했고|하기|하는|하자|하고|해서|해야|하며|되었다|됐다|된다|었다|았다|겠다|습니다|어요|아요|한다|했던|하게|할|한|함|다)$/, '');
    return v.length >= 2 ? v : s;
  }
  function topWords(list) {
    var c = {}, first = {};
    list.forEach(function (e, i) {
      var seenIn = {};
      (e.t.match(/[가-힣]{2,}/g) || []).forEach(function (w) {
        var s = stem(w);
        if (s.length < 2 || STOP.indexOf(s) >= 0 || STOP.indexOf(w) >= 0 || /^(않|못하|못했|했더|하니|해도|되니|하면|해서|해야)/.test(w) || seenIn[s]) return;
        seenIn[s] = 1; c[s] = (c[s] || 0) + 1; if (first[s] == null) first[s] = i;
      });
    });
    return Object.keys(c).filter(function (w) { return c[w] >= 2; }).sort(function (p, q) { return c[q] - c[p] || first[p] - first[q]; }).slice(0, 5).map(function (w) { return { w: w, n: c[w] }; });
  }
  /* 순간 포착 4장면 고르기 — 서로 다른 날 · 되도록 다른 영역 */
  function pickScenes(M, D, qa, dl, role) {
    var used = {}, areas = {}, out = {};
    var pick = function (list) {
      var ok = list.filter(function (x) { return x && x.d && !used[x.d]; });
      var y = ok.filter(function (x) { return !x.s || !areas[x.s]; })[0] || ok[0];
      if (y) { used[y.d] = 1; if (y.s) areas[y.s] = 1; }
      return y || null;
    };
    var sc = (D.deep && D.deep.scenes) || {}, files = D.files || {};
    var ph = function (ids) { return (Array.isArray(ids) ? ids : []).map(function (id) { var f = files[id]; return f && !f.b ? { id: f.id, d: f.day, s: areaOf(M, f.day) } : null; }); };
    out.text = pick(ph(sc.text));
    out.wrong = pick(ph(sc.wrong));
    out.q = pick(qa.filter(function (x) { return x.fb && (role === 'student' ? x.msg : (x.msg || x.qn)); }).slice().sort(function (p, q) { return q.fb.length - p.fb.length; }));
    out.diary = pick(dl.filter(function (x) { return x.t.length >= 15; }).slice().sort(function (p, q) { return q.t.length - p.t.length; }));
    return out;
  }
  function cut(t, n) { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; }

  /* ============================================================
     3차 (20261219n) — 계산만(순수 · 시험)
     ============================================================ */
  /* 수강 기간 말 — 실제로 수강한 달 수(달력에 과제가 있던 달) · 12달 = 1년 · 1달 = 첫 달 · 그 밖 n개월 */
  function perOf(M) { var n = M.enrolled || 0; return n >= 12 ? '1년' : n <= 1 ? '첫 달' : n + '개월'; }
  function perDur(M) { return perOf(M) + ' 동안'; }
  /* 날짜 · 주(월 ~ 일) */
  function addDays(d, n) { return new Date(tOf(d) + n * 864e5).toISOString().slice(0, 10); }
  function monOf(d) { var w = (new Date(tOf(d)).getUTCDay() + 6) % 7; return addDays(d, -w); }
  function isoWeek(mon) {
    var thu = addDays(mon, 3), y = +thu.slice(0, 4), doy = Math.round((tOf(thu) - Date.UTC(y, 0, 1)) / 864e5) + 1;
    var w = Math.floor((doy - 1) / 7) + 1;
    return y + '-W' + (w < 10 ? '0' : '') + w;
  }
  function weekMon(s) {
    var m = /^(\d{4})-W(\d{1,2})$/.exec(String(s || '').trim());
    if (!m || +m[2] < 1 || +m[2] > 53) return '';
    var j4 = m[1] + '-01-04';
    return addDays(monOf(j4), (+m[2] - 1) * 7);
  }
  var NTH = ['첫째', '둘째', '셋째', '넷째', '다섯째'];
  function weekLabel(mon) { var thu = addDays(mon, 3); return (+thu.slice(5, 7)) + '월 ' + NTH[Math.floor((+thu.slice(8, 10) - 1) / 7)] + ' 주'; }
  function hourOf(s) { var t = Date.parse(s); return isFinite(t) ? new Date(t + 9 * 3600e3).getUTCHours() + new Date(t + 9 * 3600e3).getUTCMinutes() / 60 : null; }
  function wAvg(xs) { var n = 0, s = 0; xs.forEach(function (x) { n += x.n; s += x.r * x.n; }); return n ? s / n : null; }
  function mmss(sec) { sec = Math.round(sec); var m = Math.floor(sec / 60), s = sec % 60; return m + '분 ' + (s < 10 ? '0' : '') + s + '초'; }
  function mins(sec) { return Math.round(sec / 60) + '분'; }

  /* 풀이 시간 — 과제마다 풀이 시간(sec)을 독서 · 문학 구간(문항 범위별 결과의 문항 수 비율)으로 나눔 · 1분 미만 · 60분 초과 · 빈 기록은 뺌 */
  function solveList(data, M) {
    var AB = global.Ability, out = [];
    hwList(data, M.year, M.end).forEach(function (x) {
      var h = x.h, sec = +h.sec;
      if (!(sec > 0)) return;
      var g = {}, all = 0;
      if (Array.isArray(h.parts) && h.parts.length) {
        h.parts.forEach(function (p) {
          if (!p || !(+p.n > 0) || p.k == null || !isFinite(+p.k)) return;
          all += +p.n;
          var a = AB && AB.areaOfName ? AB.areaOfName(p.c) : null;
          if (!a || (a.top !== '독서' && a.top !== '문학')) return;
          if (!g[a.top]) g[a.top] = { k: 0, n: 0, sub: a.sub };
          g[a.top].k += +p.k; g[a.top].n += +p.n;
        });
      } else if (typeof h.correct === 'number' && typeof h.total === 'number' && h.total > 0) {
        var a2 = AB && AB.areaOf ? AB.areaOf(h.title) : null;
        if (a2 && (a2.top === '독서' || a2.top === '문학')) { g[a2.top] = { k: h.correct, n: h.total, sub: a2.sub }; all = h.total; }
      }
      Object.keys(g).forEach(function (top) {
        var t = sec * g[top].n / (all || g[top].n);
        if (t < 60 || t > 3600) return;
        out.push({ d: x.d, g: top, t: t, r: 100 * g[top].k / g[top].n, n: g[top].n });
      });
    });
    return out;
  }
  function speedOf(x, rec) { var R = (x.g === '독서' ? rec.read : rec.lit) * 60; return x.t < R * 0.6 ? 'fast' : x.t <= R ? 'in' : 'slow'; }
  function timeStats(list, rec) {
    if (!list || list.length < 10) return null;
    var G = ['독서', '문학'].map(function (g) {
      var xs = list.filter(function (x) { return x.g === g; });
      if (!xs.length) return null;
      var avg = xs.reduce(function (s, x) { return s + x.t; }, 0) / xs.length, R = (g === '독서' ? rec.read : rec.lit);
      return { g: g, n: xs.length, avg: avg, rec: R, over: avg - R * 60 };
    }).filter(Boolean);
    var B = ['fast', 'in', 'slow'].map(function (k) {
      var xs = list.filter(function (x) { return speedOf(x, rec) === k; });
      return { k: k, n: xs.length, acc: xs.length ? Math.round(wAvg(xs)) : null };
    });
    return { G: G, B: B, n: list.length, rec: rec };
  }
  /* 공부 시간대 — 낸 날마다 그날 처음 낸 시각(한국 시간) · 막대 = 그 시간대에 낸 날 수 · 정답률 = 그날 지문 */
  var HB = ['오전', '오후 12~3시', '오후 3~6시', '저녁 6~9시', '밤 9~10시', '밤 10~11시', '밤 11~12시', '자정 이후'];
  function hbOf(h) { return h < 6 ? 7 : h < 12 ? 0 : h < 15 ? 1 : h < 18 ? 2 : h < 21 ? 3 : h < 22 ? 4 : h < 23 ? 5 : 6; }
  function hourStats(data, M) {
    var first = {};
    hwList(data, M.year, M.end).forEach(function (x) {
      var h = hourOf(x.h.submittedAt);
      if (h == null) return;
      /* 자정 넘어 낸 과제도 그날 과제 — 제출 시각 그대로 묶음 */
      if (first[x.d] == null || h < first[x.d]) first[x.d] = h;
    });
    var days = Object.keys(first);
    if (days.length < 10) return null;
    var bins = HB.map(function (l) { return { l: l, n: 0, items: [] }; });
    days.forEach(function (d) { var b = bins[hbOf(first[d])]; b.n++; b.items = b.items.concat(M.items.filter(function (i) { return i.date === d; })); });
    var all = wAvg(M.items) || 0;
    bins.forEach(function (b) { b.acc = b.items.length >= 3 ? Math.round(wAvg(b.items)) : null; b.low = b.acc != null && b.n >= 3 && all - b.acc >= 7; delete b.items; });
    var top = bins.reduce(function (p, b, i) { return b.n > bins[p].n ? i : p; }, 0);
    /* 정시 제출이 크게 떨어진 달 — 낸 날 5일 이상인 달 중 전체 정시 비율보다 15%p 이상 낮은 달(가장 낮은 달 하나) */
    var low = null;
    for (var m = 0; m < 12; m++) {
      var ds = M.days.filter(function (d) { return +d.slice(5, 7) - 1 === m && (M.by[d] === 'onTime' || M.by[d] === 'late'); });
      if (ds.length < 5) continue;
      var r = Math.round(100 * ds.filter(function (d) { return M.by[d] === 'onTime'; }).length / ds.length);
      if (M.onTime - r >= 15 && (!low || r < low.r)) low = { m: m + 1, r: r };
    }
    return { bins: bins, top: top, days: days.length, all: Math.round(all), low: low };
  }
  /* 관리 기록 — 쌤 피드백 수 · 오답정리(wa) · 필기(tc) 점수 평균(5번 이상) */
  function careStats(data, M) {
    var L = hwList(data, M.year, M.end), num = function (v) { return typeof v === 'number' && isFinite(v) ? v : (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? +v : null); };
    var avg = function (k) { var xs = L.map(function (x) { return num(x.h[k]); }).filter(function (v) { return v != null; }); return xs.length >= 5 ? { v: r1(xs.reduce(function (s, v) { return s + v; }, 0) / xs.length), n: xs.length } : null; };
    return { hw: L.length, fb: L.filter(function (x) { return String(x.h.fb || '').trim(); }).length, wa: avg('wa'), tc: avg('tc') };
  }
  function topPct(p) { return p && p.N ? Math.max(1, Math.ceil(100 * p.r / p.N)) : null; }
  /* 순위 → 글 (20261222c · 정밀 분석 7차) — 순위 · 인원이 나오는 모든 자리가 이 함수 하나를 씀
     kind 'days' · 'streak': 상위 10% 안(동점은 같은 순위)이면 「1,029명 중 n위」(실제 인원 · 천 단위 쉼표) · 밖이면 인원 없이 「상위 n%」
     kind 'score'(오답정리 · 필기): 언제나 「상위 n%」 · onlyTop: 10% 밖이면 '' */
  function rankTxt(p, kind, onlyTop) {
    if (!p || !p.N) return '';
    var top = kind !== 'score' && p.r <= Math.max(1, Math.round(p.N * 0.1));
    if (top) return p.N.toLocaleString('ko-KR') + '명 중 ' + p.r + '위';
    return onlyTop ? '' : '상위 ' + topPct(p) + '%';
  }

  /* 성장 일기 — 날마다 한 칸(잘한 점 · 발전하고 싶은 점 · 그날 가장 길게 쓴 것) */
  function diaryDays(data, M) {
    var by = {};
    hwList(data, M.year, M.end).forEach(function (x) {
      ['sp', 'im'].forEach(function (k) {
        var t = String(x.h[k] || '').replace(/\s+/g, ' ').trim();
        if (!t || cliche(t)) return;
        var o = by[x.d] || (by[x.d] = { d: x.d, s: areaOf(M, x.d), sp: '', im: '' });
        if (t.length > o[k].length) o[k] = t;
      });
    });
    return Object.keys(by).sort().map(function (d) { return by[d]; });
  }
  /* 기억에 남는 한 줄 — 달마다 잘한 점 · 발전하고 싶은 점을 둘 다 쓴 날 중 가장 길게 쓴 날 2개(같은 문장은 한 번) */
  function bestDays(days) {
    var used = {}, out = [];
    for (var m = 1; m <= 12; m++) {
      days.filter(function (x) { return +x.d.slice(5, 7) === m && x.sp && x.im; })
        .sort(function (p, q) { return (q.sp.length + q.im.length) - (p.sp.length + p.im.length); })
        .filter(function (x) { var a = x.sp.replace(/\s/g, ''), b = x.im.replace(/\s/g, ''); if (used[a] || used[b]) return false; return true; })
        .slice(0, 2).forEach(function (x) { used[x.sp.replace(/\s/g, '')] = used[x.im.replace(/\s/g, '')] = 1; out.push(x); });
    }
    return out;
  }
  /* 기억에 남는 질문 — 달마다 쌤 답변이 가장 긴 날 2개(질문이 있는 날) */
  function bestQa(qa) {
    var out = [];
    for (var m = 1; m <= 12; m++) qa.filter(function (x) { return +x.d.slice(5, 7) === m && x.q && x.fb; }).sort(function (p, q) { return q.fb.length - p.fb.length; }).slice(0, 2).forEach(function (x) { out.push(x); });
    return out;
  }
  /* 사진 태그 — 지문 장악(j) · 오답정리(o) · 둘 다면 둘 다 · 그 밖(기타 · 아직 안 나눔)은 「필기」(p) */
  function tagsOf(f) { return f.c === 'text' ? ['j'] : f.c === 'wrong' ? ['o'] : f.c === 'both' ? ['j', 'o'] : ['p']; }
  /* 필기량 순서 (20261225j · migration-219) — 필기량(hd · AI 가 매긴 0 ~ 100) 높은 장 먼저 · 낮은 장(lo · 25 미만)은 맨 뒤 · 점수 없는 장은 그 사이
     10점 단위가 같으면 흐리거나 어두운 장(dm) · 초점 나간 장(b)은 뒤로 · 그다음 빼곡함(n) · 최근 */
  function handRk(f) { return f.lo ? 2 : f.hd == null ? 1 : 0; }
  function byHand(p, q) {
    return handRk(p) - handRk(q) || Math.floor((q.hd || 0) / 10) - Math.floor((p.hd || 0) / 10) || ((p.dm || p.b) ? 1 : 0) - ((q.dm || q.b) ? 1 : 0) ||
      (q.hd == null ? -1 : q.hd) - (p.hd == null ? -1 : p.hd) || (q.n == null ? -1 : q.n) - (p.n == null ? -1 : p.n) || (p.day < q.day ? 1 : p.day > q.day ? -1 : 0);
  }
  /* 기억에 남는 필기 — 달마다 지문 장악 1장 + 오답정리 1장 · 서버가 고른 것(best · 필기량 낮은 장 · 초점 나간 장 뺌) · 없으면 같은 규칙으로 여기서 */
  function bestPhotos(files, best) {
    if (Array.isArray(best)) {
      var byId = {}; files.forEach(function (f) { byId[f.id] = f; });
      return best.map(function (b) { return b && byId[b.id] ? { f: byId[b.id], k: b.k === 'o' ? 'o' : 'j' } : null; }).filter(Boolean);
    }
    var out = [];
    for (var m = 1; m <= 12; m++) {
      var xs = files.filter(function (f) { return +String(f.day).slice(5, 7) === m && !f.b && !f.lo; }), j = null;
      var by = byHand;
      j = xs.filter(function (f) { return f.c === 'text' || f.c === 'both'; }).sort(by)[0] || null;
      var o = xs.filter(function (f) { return (f.c === 'wrong' || f.c === 'both') && f !== j; }).sort(by)[0] || null;
      if (j) out.push({ f: j, k: 'j' });
      if (o) out.push({ f: o, k: 'o' });
    }
    return out;
  }

  /* ---------- 새로운 소식 — 한 주(월 ~ 일) ---------- */
  function weekStats(ctx, mon) {
    if (ctx.cache[mon]) return ctx.cache[mon];
    var M = ctx.M, sun = addDays(mon, 6), fri = addDays(mon, 4), inW = function (d) { return d >= mon && d <= sun; };
    var task = 0, done = 0, late = 0;
    for (var i = 0; i < 5; i++) {
      var d = addDays(mon, i), st = M.by[d];
      if (!st || st === 'exempt' || st === 'wait' || d > M.end) continue;     /* 집계 중은 그 주 과제 수에서 뺌 */
      var dn = st === 'onTime' || st === 'late';
      if (d === M.today && !dn) continue;
      task++; if (dn) { done++; if (st === 'late') late++; }
    }
    var its = M.items.filter(function (x) { return inW(x.date); }), q = its.reduce(function (s, x) { return s + x.n; }, 0);
    var tm = {};
    ['독서', '문학'].forEach(function (g) { var xs = ctx.solve.filter(function (x) { return x.g === g && inW(x.d); }); if (xs.length) tm[g] = xs.reduce(function (s, x) { return s + x.t; }, 0) / xs.length; });
    var hw = ctx.hw.filter(function (x) { return inW(x.d); });
    var sc = function (k) { var xs = hw.map(function (x) { var v = x.h[k]; return typeof v === 'number' ? v : /^\d+(\.\d+)?$/.test(String(v)) ? +v : null; }).filter(function (v) { return v != null; }); return xs.length ? r1(xs.reduce(function (s, v) { return s + v; }, 0) / xs.length) : null; };
    var voc = M.voc.filter(function (v) { return inW(v.date); }).pop() || null;
    var hrs = hw.map(function (x) { var h = hourOf(x.h.submittedAt); return h == null ? null : h < 6 ? h + 24 : h; }).filter(function (v) { return v != null; });
    var areas = {};
    its.forEach(function (x) { (areas[x.s] = areas[x.s] || []).push(x); });
    var o = { mon: mon, sun: sun, fri: fri, task: task, done: done, late: late, its: its, q: q, acc: q ? Math.round(wAvg(its)) : null, tm: tm, wa: sc('wa'), tc: sc('tc'), voc: voc,
              hour: hrs.length ? hrs.reduce(function (s, v) { return s + v; }, 0) / hrs.length : null, hn: hrs.length, areas: areas,
              tot: M.days.filter(function (d) { return d <= sun && (M.by[d] === 'onTime' || M.by[d] === 'late'); }).length,
              qs: M.items.filter(function (x) { return x.date <= sun; }).reduce(function (s, x) { return s + x.n; }, 0), run: ctx.runAt(fri) };
    ctx.cache[mon] = o;
    return o;
  }
  function newsCtx(M, data, D, rec) {
    var hw = hwList(data, M.year, M.end), run = {}, r = 0;
    Object.keys(M.by).sort().forEach(function (d) {
      if (d > M.end || !wd(d) || M.by[d] === 'exempt' || M.by[d] === 'wait') return;
      if (M.by[d] === 'onTime' || M.by[d] === 'late') r++; else if (d !== M.today) r = 0;
      run[d] = r;
    });
    var keys = Object.keys(run).sort();
    return { M: M, D: D, rec: rec, hw: hw, solve: D.solve || solveList(data, M), cache: {}, first: M.from ? monOf(M.from) : '',
             runAt: function (d) { var v = 0; keys.forEach(function (k) { if (k <= d) v = run[k]; }); return v; } };
  }
  /* 이 주의 발견 — 처음 기록 → 올해 최고 → 약점 회복 → 연속 → 습관 변화 → 큰 숫자 · 같은 종류면 변화가 큰 것 · 떨어진 것은 쓰지 않음 · 시상은 따로(③) */
  function candidates(ctx, mon) {
    var W = weekStats(ctx, mon), M = ctx.M, out = [], prev = [];
    for (var p = addDays(mon, -7); ctx.first && p >= ctx.first; p = addDays(p, -7)) prev.push(weekStats(ctx, p));
    var last4 = prev.slice(0, 4);
    var add = function (type, mag, t) { out.push({ type: type, mag: mag, t: t }); };
    /* 0 처음 기록 */
    ['독서', '문학'].forEach(function (g) {
      var R = (g === '독서' ? ctx.rec.read : ctx.rec.lit), cur = W.tm[g];
      if (cur == null || cur > R * 60) return;
      var ps = prev.filter(function (x) { return x.tm[g] != null; });
      if (ps.length >= 2 && ps.every(function (x) { return x.tm[g] > R * 60; })) add(0, (Math.min.apply(null, ps.map(function (x) { return x.tm[g]; })) - cur) / 60, g + ' 풀이 시간이 처음으로 권장 ' + R + '분 안에 들어왔습니다. (평균 ' + mmss(cur) + ')');
    });
    Object.keys(W.areas).forEach(function (a) {
      if (!a || !W.areas[a].some(function (x) { return x.r >= 100; })) return;
      var before = M.items.filter(function (x) { return x.s === a && x.date < mon; });
      if (before.length >= 2 && !before.some(function (x) { return x.r >= 100; })) add(0, 100 - Math.max.apply(null, before.map(function (x) { return x.r; })), '처음으로 ' + a + ' 지문을 모두 맞혔습니다.');
    });
    if (W.task >= 5 && W.done === W.task && prev.length >= 1 && !prev.some(function (x) { return x.task >= 5 && x.done === x.task; })) add(0, 5, '처음으로 한 주 평일 과제를 모두 냈습니다.');
    /* 1 올해 최고 */
    var best = function (key, minN, fmt, unit) {
      var cur = W[key];
      if (cur == null || (minN && W.q < minN)) return;
      var ps = prev.filter(function (x) { return x[key] != null && (!minN || x.q >= minN); });
      if (ps.length < 4) return;
      var mx = Math.max.apply(null, ps.map(function (x) { return x[key]; }));
      if (cur > mx) add(1, (cur - mx) * unit, fmt(cur));
    };
    best('acc', 8, function (v) { return '이번 주 정답률 ' + v + '%는 올해 가장 높은 기록입니다.'; }, 1);
    best('wa', 0, function (v) { return '오답정리 점수 평균 ' + v + '점으로 올해 가장 높았습니다.'; }, 1);
    best('tc', 0, function (v) { return '필기 점수 평균 ' + v + '점으로 올해 가장 높았습니다.'; }, 1);
    if (W.voc) {
      var pv = M.voc.filter(function (v) { return v.date < mon; });
      if (pv.length >= 4 && W.voc.c > Math.max.apply(null, pv.map(function (v) { return v.c; }))) add(1, (W.voc.c - Math.max.apply(null, pv.map(function (v) { return v.c; }))) * 3, '주말 어휘 테스트에서 ' + W.voc.t + '문항 중 ' + W.voc.c + '개를 맞혀 올해 가장 많이 맞혔습니다.');
    }
    /* 2 약점 회복 — 지난 4주 65% 이하였던 영역이 이번 주 80% 이상 */
    Object.keys(W.areas).forEach(function (a) {
      if (!a) return;
      var now = wAvg(W.areas[a]), bef = [];
      last4.forEach(function (x) { bef = bef.concat(x.areas[a] || []); });
      if (bef.length < 2) return;
      var b = wAvg(bef);
      if (b <= 65 && now >= 80) add(2, now - b, a + ' 정답률이 지난 4주 ' + Math.round(b) + '%에서 이번 주 ' + Math.round(now) + '%로 올라왔습니다.');
    });
    /* 3 연속 */
    var fw = 0;
    for (var k = 0, all = [W].concat(prev); k < all.length; k++) { if (all[k].task >= 4 && all[k].done === all[k].task) fw++; else break; }
    if (fw >= 2) add(3, fw, fw + '주 연속으로 평일 과제를 모두 냈습니다.');
    if (W.run >= 10 && W.done === W.task && W.task > 0) add(3, W.run / 5, '평일 ' + W.run + '일 연속으로 과제를 내고 있습니다.');
    /* 4 습관 변화 */
    var pd = 0, po = 0;
    last4.forEach(function (x) { pd += x.done; po += x.done - x.late; });
    if (W.done >= 3 && W.late === 0 && pd >= 5 && 100 * po / pd < 80) add(4, 100 - 100 * po / pd, '이번 주는 과제를 모두 정시에 냈습니다.');
    var ph = [], phn = 0;
    last4.forEach(function (x) { if (x.hour != null) { ph.push(x.hour * x.hn); phn += x.hn; } });
    if (W.hour != null && W.hn >= 3 && phn >= 5) {
      var pa = ph.reduce(function (s, v) { return s + v; }, 0) / phn, gap = pa - W.hour;
      if (gap >= 1.5) add(4, gap, '과제를 내는 시각이 지난 4주보다 평균 ' + (Math.round(gap * 2) / 2) + '시간 빨라졌습니다.');
    }
    /* 5 큰 숫자 */
    var pt = prev.length ? prev[0].tot : 0, pq = prev.length ? prev[0].qs : 0;
    for (var t = 50; t <= 300; t += 50) if (pt < t && W.tot >= t) add(5, t, '올해 과제 낸 날이 ' + t + '일을 넘었습니다.');
    for (var qq = 500; qq <= 5000; qq += 500) if (pq < qq && W.qs >= qq) add(5, qq / 10, '올해 푼 문항이 ' + qq.toLocaleString('ko-KR') + '문항을 넘었습니다.');
    return out.sort(function (a, b) { return a.type - b.type || b.mag - a.mag; });
  }
  function calm(ctx, mon) {
    var W = weekStats(ctx, mon);
    return W.done ? '이번 주 평일 ' + W.done + '일 과제를 냈습니다. 지금의 흐름을 그대로 이어 가면 됩니다.' : '이번 주 기록을 정리했습니다.';
  }
  /* 지난 4주에 쓴 문장은 다시 쓰지 않음 — 앞 주부터 차례로 골라 기억(저장 없이 같은 결과) */
  function discover(ctx, mon) {
    var from = addDays(mon, -7 * 12), chosen = {};
    if (ctx.first && from < ctx.first) from = ctx.first;
    for (var w = from; w <= mon; w = addDays(w, 7)) {
      var ban = {};
      for (var b = 1; b <= 4; b++) { var bw = addDays(w, -7 * b); if (chosen[bw]) ban[chosen[bw]] = 1; }
      var c = candidates(ctx, w).filter(function (x) { return !ban[x.t]; })[0];
      chosen[w] = c ? c.t : calm(ctx, w);
    }
    return chosen[mon];
  }
  /* 숫자 6칸 — 지난주 대비(좋아지면 up · 떨어지면 dn) */
  function newsNums(ctx, mon) {
    var W = weekStats(ctx, mon), P = weekStats(ctx, addDays(mon, -7)), rec = ctx.rec;
    var cmp = function (a, b, u, dec) {
      if (a == null) return { s: '기록 없음', c: '' };
      if (b == null) return { s: '지난주 기록 없음', c: '' };
      var d = dec ? r1(a - b) : Math.round(a - b);
      return d > 0 ? { s: '지난주보다 +' + d + u, c: 'up' } : d < 0 ? { s: '지난주보다 −' + Math.abs(d) + u, c: 'dn' } : { s: '지난주와 같음', c: '' };
    };
    var out = [];
    out.push({ l: '낸 날', v: W.task ? W.done + '/' + W.task + '일' : '—', x: W.task ? cmp(W.done, P.task ? P.done : null, '일') : { s: '과제 없는 주', c: '' } });
    out.push({ l: '정답률', v: W.acc == null ? '—' : W.acc + '%', x: cmp(W.acc, P.acc, '%p') });
    var tv = ['독서', '문학'].filter(function (g) { return W.tm[g] != null; });
    var tx = { s: tv.length ? '' : '기록 없음', c: '' };
    tv.forEach(function (g) {
      var R = (g === '독서' ? rec.read : rec.lit) * 60, a = W.tm[g], b = P.tm[g];
      if (b == null) return;
      if (b > R && a <= R) tx = { s: g + ' 권장 시간 안으로', c: 'up' };
      else if (!tx.c && b <= R && a > R) tx = { s: g + ' 권장보다 오래', c: 'dn' };
      else if (!tx.c && !tx.s) { var dm = Math.round((a - b) / 60); tx = { s: dm ? g + ' 지난주보다 ' + (dm > 0 ? '+' : '−') + Math.abs(dm) + '분' : g + ' 지난주와 비슷', c: '' }; }
    });
    if (tv.length && !tx.s) tx = { s: '지난주 기록 없음', c: '' };
    out.push({ l: '평균 풀이 시간', v: tv.length ? tv.map(function (g) { return g + ' ' + mins(W.tm[g]); }).join(' · ') : '—', x: tx });
    out.push({ l: '오답정리 점수', v: W.wa == null ? '—' : '평균 ' + W.wa + '점', x: cmp(W.wa, P.wa, '점', 1) });
    out.push({ l: '필기 점수', v: W.tc == null ? '—' : '평균 ' + W.tc + '점', x: cmp(W.tc, P.tc, '점', 1) });
    var pv = ctx.M.voc.filter(function (v) { return v.date < mon; }).pop() || null;
    out.push({ l: '주말 어휘 테스트', v: W.voc ? W.voc.c + '/' + W.voc.t + '개' : '—', x: W.voc ? (pv ? cmp(W.voc.c, pv.c, '개') : { s: '처음 본 테스트', c: '' }) : { s: '기록 없음', c: '' } });
    return out;
  }
  /* 한 주 소식 전부 (화면 · 시험 공통) */
  function newsOf(ctx, mon, kings) {
    var W = weekStats(ctx, mon), D = ctx.D, inW = function (d) { return d >= W.mon && d <= W.sun; };
    var qa = (D.qa || []).filter(function (x) { return inW(x.d); });
    var ph = ((D.deep && D.deep.files) || []).filter(function (f) { return inW(f.day); }).sort(function (p, q) { return p.day < q.day ? -1 : p.day > q.day ? 1 : 0; });
    var aw = (kings || []).filter(function (k) { return k && valid(k.f) && valid(k.t) && k.t >= W.mon && k.f <= W.sun; }).map(function (k) { return k.k === 'wrong' ? '오답정리왕' : '지문장악왕'; });
    return { mon: mon, iso: isoWeek(mon), label: weekLabel(mon), range: mdk(mon) + ' ~ ' + mdk(W.fri), disc: discover(ctx, mon), nums: newsNums(ctx, mon),
             aw: aw.filter(function (x, i) { return aw.indexOf(x) === i; }), qa: qa, fbN: qa.filter(function (x) { return x.fb; }).length, myN: qa.filter(function (x) { return x.q; }).length,
             ph: ph, pj: ph.filter(function (f) { return tagsOf(f).indexOf('j') >= 0; }).length, po: ph.filter(function (f) { return tagsOf(f).indexOf('o') >= 0; }).length,
             dy: (D.days || []).filter(function (x) { return inW(x.d); }) };
  }

  /* ---------- 화면 틀 ---------- */
  /* 화면 이름 (20261231f) — 러닝노트 학생 · 학부모는 「성장 기록」(o.title) · 사례 · 코치룸은 「정밀 분석」 그대로 */
  function nameOf(o) { return (o && o.title) || '정밀 분석'; }
  function shell(M, D, name) {
    var who = (name ? name + ' ' : '') + '학습자님', pr = D.pr, h = '';
    h += '<header class="top"><div class="w"><div class="brand">마라톤국어 러닝노트 · <b>' + esc(nameOf(S.o)) + '</b></div>' + (S.o.noClose ? '' : '<button type="button" class="dp-x" data-dp-close>✕ 닫기</button>') + '</div></header>';
    /* 실제 사례 사본(case/ · 20261225i) — 맨 위 한 줄 */
    if (S.o.banner) h += '<div class="dp-case" data-dp-case><div class="w">' + esc(S.o.banner) + '</div></div>';
    h += '<section class="hero"><div class="w">';
    h += '<div class="eye">' + M.year + '년 ' + mdk(M.from || (M.year + '-01-01')) + ' ~ ' + mdk(M.end) + ' · ' + esc(who) + '</div>';
    h += '<h1>' + esc(headline(M, name, pr)) + '</h1>';
    var parts = [];
    /* 20261230b — 쌓은 문항 · 지문 = 결산 「푼 문제 · 지문」과 같은 셈(YearSum.work · 그해 낸 과제 전체) · 정답률 칸의 문항(독서 · 문학)은 그대로 */
    var WK = M.work || null;
    if (WK && WK.questions) parts.push(WK.questions.toLocaleString('ko-KR') + '문항', WK.passages + '개 지문');
    else if (M.q) parts.push(M.q.toLocaleString('ko-KR') + '문항', M.items.length + '개 지문');
    if (M.voc.length >= 4) parts.push(M.voc.length + '번의 어휘 테스트');
    h += '<p class="lede">' + esc(who) + josa('님', '이', '가') + ' 올해 ' + (parts.length ? '쌓은 ' + parts.join(', ') + ' 기록' : '과제를 낸 ' + M.total + '일의 기록') + '을 분석했습니다. 숫자가 보여 주는 강점' + (M.rx.length ? '과 다음에 집중할 지점을' : '을') + ' 정리했습니다.</p>';
    h += '<div class="kpi" id="dpKpi"></div><div id="dpNews"></div>';
    h += '<div id="dpMoments"></div><div id="dpGal"></div><div id="dpQa"></div><div id="dpDiary"></div><div id="dpPeer"></div>';
    h += '<div class="cal" id="dpCalBox"><div class="calh"><div><h3 id="calTitle"></h3><p class="note" style="margin:2px 0 0"><span class="lg" style="background:var(--pu)"></span>과제 낸 날 &nbsp; <span class="lg" style="background:var(--bg)"></span>제출 없음 · 평일(월~금)만' + (M.rest.length ? ' · 점선 칸 = 수강 안 한 달' : '') + ' · 칸을 누르면 그날 기록</p></div>' +
      '<div class="calc"><span class="num" id="calN"></span><button type="button" class="btn" id="replay">▶ 다시 달리기</button></div></div>' +
      '<div class="course"><div class="ch"><div><div class="note" style="margin:0 0 4px" id="kmLab"></div><div class="km num"><span id="kmN">0</span><small id="kmTot"></small></div></div><div class="cs" id="kmS"></div></div><svg id="courseSvg" role="img" aria-label="과제 낸 날 레이스"></svg></div>' +
      '<div class="chart" id="cCal"><svg id="calSvg" role="img" aria-label="제출 달력"></svg><div class="tip"></div></div></div>';
    h += '</div></section>';
    h += '<div id="dpSecs"></div><div id="dpRx"></div>';
    h += '<div id="dpAll"></div>';
    h += '<footer class="foot"><div class="w note">숫자는 마라톤 앱 제출 기록(정답 수 · 문항 수 · 제출 날짜)' + (M.voc.length >= 4 ? '과 주말 어휘 테스트' : '') + '에서 계산했습니다. 「과제 낸 날」은 올해 평일(월~금) 중 과제를 정시 또는 지각라도 낸 날입니다. · 마라톤국어 드림</div></footer>';
    return h;
  }

  function kpiHtml(M, pr) {
    var cards = [], hasP = pr && pr.days && pr.days.N >= 20;
    var bd = function (p, icon) { return p ? icon + ' ' + rankTxt(p, 'days') : ''; };
    cards.push('<div class="kc hot">' + mascot('tony', 0) + '<div class="kl">과제 낸 날' + (S && S.active === true ? ' <span class="stat2">수강 중</span>' : '') + '</div><b class="num">' + M.total + '<small>일</small></b><span class="bd">' + (hasP ? bd(pr.days, pr.days.r === 1 ? '🥇' : pr.days.r === 2 ? '🥈' : pr.days.r === 3 ? '🥉' : '🏃') : '📅 평일 ' + M.base + '일 중') + '</span>' +
      '<div class="vz">' + (hasP ? peerStrip(M.total, pr.days.med, pr.days.p90, pr.days.max, 1) : pbar(M.rate, 1)) + '</div></div>');
    cards.push('<div class="kc">' + mascot('bugi', -0.12) + '<div class="kl">최장 연속 제출</div><b class="num">' + M.streak + '<small>일</small></b><span class="bd">' + (hasP ? bd(pr.streak, pr.streak.r === 1 ? '🥇' : pr.streak.r === 2 ? '🥈' : pr.streak.r === 3 ? '🥉' : '🔥') : '🔥 평일 이어 낸 날') + '</span>' +
      '<div class="vz">' + (hasP ? peerStrip(M.streak, pr.streak.med, pr.streak.p90, pr.streak.max, 0) : pbar(M.base ? 100 * M.streak / M.base : 0)) + '</div></div>');
    if (M.total) cards.push('<div class="kc">' + mascot('tony', -0.24) + '<div class="kl">정시 제출</div><b class="num">' + M.onTime + '<small>%</small></b><span class="bd">⏱ 마감 전에 낸 비율</span><div class="vz">' + pbar(M.onTime) + '</div></div>');
    if (M.q >= 20) cards.push('<div class="kc">' + mascot('bugi', -0.36) + '<div class="kl">정답률</div><b class="num">' + M.acc + '<small>%</small></b><span class="bd">🎯 ' + M.q.toLocaleString('ko-KR') + '문항 기준</span><div class="vz">' + pbar(M.acc) + '</div></div>');
    return cards.join('');
  }

  /* 순간 포착 — 4장면까지(🔍 지문 장악 · 📝 오답정리 · 💬 질문 · ✍️ 다짐) · 서로 다른 날 · 되도록 다른 영역 · 기록이 없는 장면은 숨김
     20261219n — 사진은 빼곡함 높은 순(서버 _deep_scene_list) · 「1년」은 수강 기간에 맞춰 · 말풍선 = 학생 이름 · 마라톤쌤 */
  function momentsHtml(M, D, name) {
    var P = D.scenes || {}, out = [];
    var head = function (x) { return esc(mdk(x.d) + (x.s ? ' · ' + x.s : '')); };
    [['text', '🔍 지문 장악의 순간', '문단마다 핵심을 짚어 내고 글 전체의 구조를 남긴 필기'], ['wrong', '📝 오답정리의 순간', '틀린 문항 옆에 나의 생각과 정답의 근거를 정리한 기록']].forEach(function (x) {
      var p = P[x[0]];
      if (!p) return;
      out.push('<div class="bc"><button type="button" class="ph" data-dp-ph="' + p.id + '" aria-label="' + esc(mdk(p.d)) + ' 필기 크게 보기"></button><div class="bd"><div class="k">' + x[1] + '</div><h3>' + head(p) + '</h3><p>' + x[2] + '</p></div></div>');
    });
    if (P.q) {
      var q = P.q;
      out.push('<div class="bc bq"><div class="bd"><div class="k">💬 질문의 순간</div><h3>' + head(q) + '</h3><div class="bub">' + stuBub(q, 120) + '<div class="qr"><span class="who">마라톤쌤</span>' + esc(cut(q.fb, 220)) + '</div></div></div></div>');
    }
    if (P.diary) {
      var dy = P.diary;
      out.push('<div class="bc bq bd-' + dy.k + '"><div class="bd"><div class="k">✍️ 다짐의 순간</div><h3>' + head(dy) + '</h3><p class="qq">「' + esc(cut(dy.t, 200)) + '」</p><p class="note" style="margin:6px 0 0">' + (dy.k === 'sp' ? '그날 스스로 잘한 점' : '그날 더 발전하고 싶은 점') + '</p></div></div>');
    }
    if (!out.length) return '';
    var who = (name ? name + ' ' : '') + '학습자님';
    return '<div class="moments"><div class="mh"><div class="lab2">순간 포착</div><h3>' + esc(who) + '의 ' + perOf(M) + ', ' + ['', '한 장면', '두 장면', '세 장면', '네 장면'][out.length] + '</h3></div>' +
      '<p class="note" style="margin:0 0 12px">' + perDur(M) + ' 쌓인 제출 기록 속에서 서로 다른 날의 장면을 꺼냈습니다. 사진을 누르면 크게 볼 수 있습니다.</p><div class="best n' + out.length + '">' + out.join('') + '</div></div>';
  }

  /* ---------- 세 칸 공통 틀 (20261219n) — 위: 골라 낸 기록이 흐르는 줄 · 아래: 전체(달 탭 + 더 보기 · 안쪽 스크롤 없음) ---------- */
  function sName() { return (S && S.o && S.o.name) || '학습자'; }
  function stuBub(x, n) {
    if (x.msg) return '<div class="qm"><span class="who">' + esc(sName()) + '</span>' + esc(cut(x.msg, n || 260)) + '</div>';
    if (x.qn) return '<div class="qm plain"><span class="who">' + esc(sName()) + '</span>' + esc(x.qn) + '</div>';
    return '';
  }
  function visTag(x) {
    if (!S || S.role !== 'student' || !x.msg) return '';
    var on = !!S.shared[x.ref];
    return '<span class="vis' + (on ? ' on' : '') + '" data-dp-vis="' + esc(x.ref) + '">' + (on ? '👀 부모님도 봄' : '🔒 나만 보기') + '</span>';
  }
  function swHtml(x) {
    if (!S || S.role !== 'student' || !x.msg) return '';
    return '<label class="sw"><input type="checkbox" role="switch" data-dp-share="' + esc(x.ref) + '"' + (S.shared[x.ref] ? ' checked' : '') + '><span class="sl" aria-hidden="true"></span>부모님께 내 글도 보이기</label>';
  }
  function qaCard(x, o) {
    o = o || {};
    var pid = o.photo && S.D ? dayPhoto(S.D, x.d) : null;
    return '<article class="qcard"><div class="meta"><span>' + esc(mdk(x.d) + (x.s ? ' · ' + x.s : '')) + '</span>' + (o.badge ? visTag(x) : '') + '</div>' +
      (pid != null ? '<button type="button" class="qp" data-dp-tile="' + pid + '" aria-label="' + esc(mdk(x.d)) + ' 필기 크게 보기"><span class="im"></span></button>' : '') +
      stuBub(x) + (x.fb ? '<div class="qr"><span class="who">마라톤쌤</span>' + esc(cut(x.fb, 400)) + '</div>' : '') + (o.sw ? swHtml(x) : '') + '</article>';
  }
  function tagHtml(f) { return tagsOf(f).map(function (t) { return '<span class="kd ' + t + '">' + (t === 'j' ? '지문 장악' : t === 'o' ? '오답정리' : '필기') + '</span>'; }).join(''); }
  function tileHtml(f) { return '<button type="button" class="tile" data-dp-tile="' + f.id + '"><div class="im">사진</div><div class="cp"><b>' + esc(md(f.day)) + '</b>' + tagHtml(f) + '</div></button>'; }
  function dayCard(x, f, cls) {
    return '<div class="' + (cls || 'dday') + '"><div class="dt">' + esc(mdk(x.d) + (x.s ? ' · ' + x.s : '')) + '</div>' +
      (x.sp && f !== 'v' ? '<span class="g">' + esc(cut(x.sp, 220)) + '</span>' : '') + (x.im && f !== 'g' ? '<span class="v">' + esc(cut(x.im, 220)) + '</span>' : '') + '</div>';
  }
  function dayPhoto(D, d) {
    var fs = ((D.deep && D.deep.files) || []).filter(function (f) { return f.day === d; });
    var f = fs.slice().sort(byHand)[0];       /* 20261225j — 그날 필기량 가장 많은 장(낮은 장 · 흐린 장은 뒤로) */
    return f ? f.id : null;
  }
  /* 전체 목록 — g 필기(8개) · q 주고받은 기록(6개) · d 성장 일기(6개) */
  var LS = { g: { lim: 8, more: function (m, n) { return m + '월 필기 ' + n + '장 더 보기'; } }, q: { lim: 6, more: function (m, n) { return m + '월 기록 ' + n + '개 더 보기'; } }, d: { lim: 6, more: function (m, n) { return m + '월 일기 ' + n + '일 더 보기'; } } };
  function lsItems(k) {
    var st = S.ls[k], D = S.D;
    if (k === 'g') {
      /* 20261225j — 필기량 낮은 장만 있는 제출은 그달 목록 뒤쪽 · 날마다 첫 장은 필기량 가장 많은 장 */
      var fs = ((D.deep && D.deep.files) || []).slice().sort(function (p, q) { return (p.lo ? 1 : 0) - (q.lo ? 1 : 0) || (p.b ? 1 : 0) - (q.b ? 1 : 0) || (p.day < q.day ? -1 : p.day > q.day ? 1 : 0) || byHand(p, q); });
      return st.f === 'a' ? fs : fs.filter(function (f) { return tagsOf(f).indexOf(st.f) >= 0; });
    }
    if (k === 'q') return st.f === 'q' ? D.qa.filter(function (x) { return x.q; }) : D.qa;
    return st.f === 'a' ? D.days : D.days.filter(function (x) { return st.f === 'g' ? x.sp : x.im; });
  }
  function lsHtml(k) {
    var st = S.ls[k], xs = lsItems(k), dOf = function (x) { return k === 'g' ? x.day : x.d; };
    if (!xs.length) return '<p class="empty">아직 기록이 없습니다.</p>';
    var ms = []; xs.forEach(function (x) { var m = +dOf(x).slice(5, 7); if (ms.indexOf(m) < 0) ms.push(m); });
    ms.sort(function (a, b) { return a - b; });
    var cur = ms.indexOf(st.m) >= 0 ? st.m : ms[ms.length - 1];
    st.m = cur;
    var mine = xs.filter(function (x) { return +dOf(x).slice(5, 7) === cur; }), lim = LS[k].lim, open = st.more[cur], shown = open ? mine : mine.slice(0, lim);
    var body = k === 'g' ? '<div class="pgrid">' + shown.map(tileHtml).join('') + '</div>'
      : k === 'q' ? '<div class="qlist">' + shown.map(function (x) { return qaCard(x, { sw: 1, photo: 1 }); }).join('') + '</div>'
      : '<div class="days">' + shown.map(function (x) { return dayCard(x, st.f); }).join('') + '</div>';
    return '<div class="mtabs" role="group" aria-label="달 고르기">' + ms.map(function (m) { return '<button type="button" data-ls="' + k + '" data-lm="' + m + '" aria-pressed="' + (m === cur) + '">' + m + '월<small>' + xs.filter(function (x) { return +dOf(x).slice(5, 7) === m; }).length + '</small></button>'; }).join('') + '</div>' +
      '<div class="mbox">' + body + (!open && mine.length > lim ? '<button type="button" class="more" data-ls="' + k + '" data-lmore="' + cur + '">' + LS[k].more(cur, mine.length - lim) + '</button>' : '') + '</div>';
  }
  function drawLs(k) {
    var box = $('ls-' + k);
    if (!box) return;
    box.innerHTML = lsHtml(k);
    if (k !== 'd') { observeTiles(box); box.querySelectorAll('[data-dp-tile]').forEach(function (t) { var id = +t.getAttribute('data-dp-tile'); if (S.img[id] !== undefined) paintImg(id); }); }
    if (k === 'g') { var hd = $('lsHead-g'); if (hd) hd.textContent = '필기 전체 · ' + lsItems('g').length + '장'; }
    if (k === 'd') { var dh = $('lsHead-d'); if (dh) dh.textContent = '성장 일기 전체 · ' + lsItems('d').length + '일'; }
  }
  function segHtml(k, list) {
    return '<div class="seg" role="group" aria-label="고르기">' + list.map(function (x) { return '<button type="button" data-lf="' + k + '" data-v="' + x[0] + '" aria-pressed="' + (S.ls[k].f === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
  }

  /* 1-1 필기 갤러리 */
  function galHtml(M, D, name) {
    var fs = (D.deep && D.deep.files) || [];
    if (!fs.length) return '';
    var who = (name ? name + ' ' : '') + '학습자님', best = bestPhotos(fs, D.deep && D.deep.best);
    var nj = fs.filter(function (f) { return tagsOf(f).indexOf('j') >= 0; }).length, no = fs.filter(function (f) { return tagsOf(f).indexOf('o') >= 0; }).length;
    return '<div class="gal"><div class="mh"><div class="lab2">필기 갤러리</div><h3>' + esc(who) + '의 ' + perOf(M) + ' 필기</h3></div>' +
      (best.length ? '<div class="dh">기억에 남는 필기 <span class="note">· 달마다 가장 정성 들인 지문 장악 · 오답정리를 골랐습니다. 사진을 누르면 크게 볼 수 있습니다.</span></div>' +
        '<div class="strip' + (RM() ? ' rm' : '') + '" id="strip" tabindex="0" aria-label="기억에 남는 필기"><div class="track2" id="track2">' + best.map(function (b) { return tileHtml(b.f); }).join('') + '</div></div>' : '') +
      '<div class="qah"><div class="dh" id="lsHead-g">필기 전체 · ' + fs.length + '장</div>' + segHtml('g', [['a', '모두'], ['j', '지문 장악 ' + nj], ['o', '오답정리 ' + no]]) + '</div>' +
      '<p class="note lsd">고르지 않고 낸 필기 전부입니다. 사진을 누르면 크게 볼 수 있습니다.</p><div class="dym" id="ls-g"></div></div>';
  }

  /* 1-2 쌤과 주고받은 기록 */
  var LOCK_NOTE = '🔒 내가 쓴 글은 기본으로 나만 봅니다. 부모님 화면에는 쌤 답변과 질문 번호만 보입니다. 글마다 「부모님께 내 글도 보이기」 스위치를 켜면 그 글만 부모님께도 보입니다.';
  /* 20261220a — 「n일」은 날짜 수(한 날 과제가 여럿이어도 하루) */
  function dayN(xs) { var o = {}; xs.forEach(function (x) { if (x && x.d) o[x.d] = 1; }); return Object.keys(o).length; }
  function allShared() { var ms = S.D.qa.filter(function (x) { return x.msg; }); return ms.length > 0 && ms.every(function (x) { return S.shared[x.ref]; }); }
  function qaHtml(M, D, name) {
    var qa = D.qa || [], stu = S.role === 'student';
    if (!qa.length) return '';
    var who = (name ? name + ' ' : '') + '학습자님', best = bestQa(qa), nq = qa.filter(function (x) { return x.q; }).length, nf = qa.filter(function (x) { return x.fb; }).length;
    if (!nq) S.ls.q.f = 'a';
    var hasMsg = qa.some(function (x) { return x.msg; });
    return '<section class="sec fx" data-z="qa"><div class="w"><div class="lab">쌤과 주고받은 기록</div><h2>' + esc(who) + josa('님', '이', '가') + ' 남긴 질문 ' + nq + '개와 쌤 피드백 ' + nf + '개</h2>' +
      (stu ? '<div class="lock" role="note">' + LOCK_NOTE + '</div>' : '') +
      (best.length ? '<div class="dh">기억에 남는 질문 <span class="note">· 달마다 쌤과 가장 깊이 주고받은 날을 골랐습니다.</span></div>' +
        '<div class="strip qstrip' + (RM() ? ' rm' : '') + '" id="qstrip" tabindex="0" aria-label="기억에 남는 질문"><div class="track2" id="qtrack">' + best.map(function (x) { return qaCard(x, { badge: 1 }); }).join('') + '</div></div>' : '') +
      '<div class="qah"><div class="dh">주고받은 기록 전체</div>' + segHtml('q', [['q', '질문한 날만 ' + dayN(qa.filter(function (x) { return x.q; })) + '일'], ['a', '모든 날 ' + dayN(qa) + '일']]) + '</div>' +
      '<p class="note lsd">고르지 않고 남긴 질문과 그날 쌤의 피드백 전부입니다.</p>' +
      (stu && hasMsg ? '<label class="sw allsw"><input type="checkbox" role="switch" data-dp-share-all' + (allShared() ? ' checked' : '') + '><span class="sl" aria-hidden="true"></span>내가 쓴 글 모두 부모님께도 보여 주기</label>' : '') +
      '<div class="dym" id="ls-q"></div></div></section>';
  }

  /* 1-3 성장 일기 — 5개 미만이면 숨김 */
  function diaryHtml(M, D, name) {
    var dl = D.diary || [];
    if (dl.length < 5) return '';
    var who = (name ? name + ' ' : '') + '학습자님', h = '';
    var pr = pairs(D.diaryAll || dl), tw = topWords(dl), best = bestDays(D.days || []);
    h += '<section class="sec fx" data-z="diary"><div class="w"><div class="lab">성장 일기</div><h2>' + esc(who) + '의 성장 일기</h2><p class="note">매일 과제를 내며 쓴 잘한 점과 발전하고 싶은 점을 모았습니다.</p>';
    if (pr.length) {
      h += '<div class="gd"><h3>그때의 다짐 → 지금의 나</h3><div class="gdp">' + pr.map(function (p) {
        return '<div class="gdc"><div class="gdt">' + esc(p.t) + '</div><div class="gda"><span class="gdl">그때의 다짐 · ' + esc(mdk(p.a.d)) + (p.a.s ? ' · ' + esc(p.a.s) : '') + '</span><p>「' + esc(cut(p.a.t, 140)) + '」</p></div>' +
          '<div class="gdarr" aria-hidden="true">→</div><div class="gdb"><span class="gdl">지금의 나 · ' + esc(mdk(p.b.d)) + (p.b.s ? ' · ' + esc(p.b.s) : '') + '</span><p>「' + esc(cut(p.b.t, 140)) + '」</p></div></div>';
      }).join('') + '</div></div>';
    }
    if (tw.length >= 3) {
      var mx = tw[0].n, mn = tw[tw.length - 1].n;
      h += '<div class="gd"><h3>' + perDur(M) + ' 가장 많이 쓴 말</h3><div class="gdw">' + tw.map(function (x, i) {
        var k = mx === mn ? 0.5 : (x.n - mn) / (mx - mn);
        return '<span class="w' + (i % 3) + '" style="font-size:' + Math.round(17 + k * 21) + 'px" title="' + x.n + '번">' + esc(x.w) + '<small>' + x.n + '번</small></span>';
      }).join('') + '</div></div>';
    }
    if (best.length) h += '<div class="dh">기억에 남는 한 줄 <span class="note">· 달마다 가장 구체적으로 쓴 날을 골랐습니다.</span></div>' +
      '<div class="strip dstrip' + (RM() ? ' rm' : '') + '" id="dstrip" tabindex="0" aria-label="기억에 남는 한 줄"><div class="track2" id="dtrack">' + best.map(function (x) { return dayCard(x, 'a', 'lday'); }).join('') + '</div></div>';
    h += '<div class="qah"><div class="dh" id="lsHead-d">성장 일기 전체 · ' + (D.days || []).length + '일</div>' + segHtml('d', [['a', '모두'], ['g', '잘한 점'], ['v', '발전하고 싶은 점']]) + '</div>' +
      '<p class="note lsd">고르지 않고 쓴 날 전부입니다.</p><div class="dym" id="ls-d"></div>';
    return h + '</div></section>';
  }

  /* ---------- 이번 주 집계 중 띠 (20261225f) — 새로운 소식 위 · 월 ~ 금 칸만 · 접기 없음 · 정답률 · 점수 · 시간 숫자 없음
     칸 표시는 러닝노트 달력(hub.js CAL_SYM)과 같음 — ● 정시 · △ 늦게 · ✕ 안 냄 · 면제 · 과제 없는 날 —
     오늘: 기록이 들어왔으면 ● / △ · 아니면 ⏳ 집계 중(✕ 안 씀) · 어제까지 확정 · 아직 안 온 날 ·
     20261227b — 한 주 기준은 AppWeek.weekNow 하나(카드 · 홈과 같음) · 토 · 일은 방금 끝난 그 주(월 ~ 금)를 그대로 보여 주고 「주말 어휘 테스트까지 모아 월요일에 확정돼요」 · 월요일 0시에 새 주
     숫자: 오늘 기록이 있으면 오늘 포함 n/m일 제출 · 없으면 어제까지 n/m일 제출 · 오늘 집계 중 · 셀 날이 없으면 「이번 주 시작 · 월요일부터 집계」 */
  var WK_SYM = { onTime: '●', late: '△', none: '✕' }, WK_DAY = ['월', '화', '수', '목', '금'];
  function rngTxt(mon) { var f = addDays(mon, 4); return md(mon) + '~' + (f.slice(0, 7) === mon.slice(0, 7) ? String(+f.slice(8, 10)) : md(f)); }
  function weekNow(today) {
    if (global.AppWeek && AppWeek.weekNow) return AppWeek.weekNow(today);
    var m = monOf(today), w = new Date(today + 'T00:00:00Z').getUTCDay();
    return { mon: m, last: addDays(m, -7), weekend: global.AppWeek && AppWeek.isWeekend ? AppWeek.isWeekend(today) : w === 0 || w === 6 };
  }
  var WK_END = '주말 어휘 테스트까지 모아 월요일에 확정돼요';
  function curWeek(M, today) {
    if (!M || !M.by || !M.from || !valid(today)) return null;
    var W0 = weekNow(today), wkEnd = W0.weekend;
    var mon = W0.mon, by = M.by, st0 = by[today];
    var tDone = !wkEnd && (st0 === 'onTime' || st0 === 'late'), tEx = !wkEnd && st0 === 'exempt', cells = [], n = 0, m = 0;
    for (var i = 0; i < 5; i++) {
      var d = addDays(mon, i), st = by[d], c;
      if (d > today) c = { k: 'fut', s: '·', t: '아직' };
      else if (st === 'onTime' || st === 'late') { c = { k: st === 'onTime' ? 'on' : 'lt', s: WK_SYM[st], t: st === 'onTime' ? '정시' : '지각' }; n++; m++; }
      else if (st === 'exempt') c = { k: 'ex', s: '면제', t: '면제' };
      else if (d === today || st === 'wait') c = { k: 'wt', s: '⏳', t: '집계 중' };
      else if (!st) c = { k: 'no', s: '—', t: '과제 없음' };
      else { c = { k: 'x', s: WK_SYM.none, t: '안 냄' }; m++; }
      c.d = d; c.w = WK_DAY[i]; c.today = d === today; cells.push(c);
    }
    /* 토 · 일 칸 (20261229f · 월 ~ 일 7칸) — 표시만 · n · m 에 넣지 않음 · 「오늘」 · 집계 중 없음
       20261229g 앱 달력 따라 — 강 번호 있는 주말 「어휘」(냈으면 ✓) · 강 번호 0 · 달력에 없는 주말 회색 「복습」(✓ 없음) */
    for (var j = 5; j < 7; j++) {
      var dw = addDays(mon, j), sw = by[dw], wk = dw <= today && (sw === 'onTime' || sw === 'late'), voc = M.ord ? M.ord(dw) : wk;
      if (M.ord && M.ord.last && dw > M.ord.last) { cells.push({ k: 'fut', s: '·', t: '아직 앱 기록 없는 날', d: dw, w: j === 5 ? '토' : '일', today: false }); continue; }   /* 앱 달력 밖 — 빈칸 (20261229h) */
      cells.push(voc ? { k: 'we', s: '어휘' + (wk ? ' ✓' : ''), t: '어휘 · 주말 어휘 과제(세지 않음)' + (wk ? ' · 냄 ✓' : ''), d: dw, w: j === 5 ? '토' : '일', today: false }
                     : { k: 'we rv', s: '복습', t: '복습 · 과제 없는 날(세지 않음)', d: dw, w: j === 5 ? '토' : '일', today: false });
    }
    var txt = wkEnd ? (m ? n + '/' + m + '일 제출 · ' : '') + WK_END
      : !m && !tDone ? '이번 주 시작 · 월요일부터 집계' : n + '/' + m + '일 제출' + (tDone || tEx ? '' : ' · 오늘 집계 중');
    return { mon: mon, range: rngTxt(mon), cells: cells, n: n, m: m, txt: txt, weekend: wkEnd };
  }
  function bandHtml(W) {
    return '<div class="wkband" id="dpWeekBand"><div class="wbh">⏳ 이번 주 집계 중 · ' + esc(W.range) + '</div><div class="wbc wbc--7">' +
      W.cells.map(function (c) { return '<span class="wc ' + c.k + (c.today ? ' td' : '') + '" title="' + esc(md(c.d) + ' ' + c.t) + '"><small>' + c.w + '</small><b>' + esc(c.s) + '</b>' + (c.k === 'wt' && c.today ? '<i>집계 중</i>' : '') + '</span>'; }).join('') +
      '</div><div class="wbn">' + esc(W.txt) + '</div></div>';
  }

  /* ---------- 새로운 소식 (누적 기록 바로 아래 · 접기 / 펼치기 · 기본 펼침) ---------- */
  function newsHtml(M, D, nw, off) {
    var stu = S.role === 'student', h = '';
    /* 20261225f — 수강 중이면 「✅ 지난주 확정 · 12/14~18」(주소로 연 앞 주는 「✅ 확정 · …」) · 확정 뒤 3일 NEW · 미수강은 예전 제목 그대로 */
    var head = !off && nw.conf ? '<summary><div class="nh"><b>✅ ' + (nw.conf.last ? '지난주 확정' : '확정') + ' · ' + esc(nw.conf.rng) + '</b>' + (nw.conf.isNew ? '<span class="newtag">NEW</span>' : '') + '</div><span class="ar" aria-hidden="true"></span></summary>'
      : '<summary><div class="nh"><b>' + esc(nw.label) + ' · 새로운 소식</b>' + (off ? '<span class="offtag">미수강</span>' : '') + '<small>' + esc(nw.range) + '</small></div><span class="ar" aria-hidden="true"></span></summary>';
    if (off) {
      /* 미수강 — 진짜 데이터 대신 견본 틀(흐리게) · 신청 안내 없음 */
      var nums = ['낸 날', '정답률', '평균 풀이 시간', '오답정리 점수', '필기 점수', '주말 어휘 테스트'].map(function (l) { return '<div><span>' + l + '</span><b>—</b><small>지난주보다 —</small></div>'; }).join('');
      h = '<div class="offmsg">🔒 미수강 중이라 이번 주 새로운 소식이 없습니다.<small>마지막 소식 · ' + esc(off) + ' · 다시 달리기 시작하면 이 칸이 매주 채워집니다.</small></div>' +
        '<div class="disc"><span>이 주의 발견</span>한 주 동안의 기록에서 칭찬할 거리를 하나 골라 적습니다.</div><div class="nst">' + nums + '</div>' +
        '<h5>이번 주 쌤과 주고받은 글</h5><div class="wqs"><div class="wq"><div class="m">날짜 · 영역</div><div class="qr"><span class="who">마라톤쌤</span>그날의 피드백이 여기에 놓입니다.</div></div></div>' +
        '<h5>이번 주 필기</h5><div class="nph"><div class="tile"><div class="im"></div></div><div class="tile"><div class="im"></div></div><div class="tile"><div class="im"></div></div></div>' +
        '<h5>이번 주 성장 일기</h5><div class="dg5"><div class="hq"><div class="m">날짜</div>🟢 잘한 점 · 🟣 발전하고 싶은 점</div></div>';
    } else {
      h += '<div class="disc"><span>이 주의 발견</span>' + esc(nw.disc) + '</div>';
      h += '<div class="nst">' + nw.nums.map(function (n) { return '<div><span>' + esc(n.l) + '</span><b>' + esc(n.v) + '</b><small' + (n.x.c ? ' class="' + n.x.c + '"' : '') + '>' + esc(n.x.s) + '</small></div>'; }).join('') + '</div>';
      nw.aw.forEach(function (a) { h += '<div class="aw">🏅 이번 주 <b>' + esc(a) + '</b>에 뽑혔습니다.</div>'; });
      if (nw.qa.length) h += '<h5>이번 주 쌤과 주고받은 글 <span class="note">· 쌤 피드백 ' + nw.fbN + '개 · ' + (stu ? '내가 쓴 글' : '학생 글') + ' ' + nw.myN + '개</span></h5><div class="wqs">' +
        nw.qa.map(function (x) { return '<div class="wq"><div class="m">' + esc(mdk(x.d) + (x.s ? ' · ' + x.s : '')) + '</div>' + stuBub(x, 200) + (x.fb ? '<div class="qr"><span class="who">마라톤쌤</span>' + esc(cut(x.fb, 300)) + '</div>' : '') + swHtml(x) + '</div>'; }).join('') + '</div>';
      if (nw.ph.length) h += '<h5>이번 주 필기 ' + nw.ph.length + '장 <span class="note">· 지문 장악 ' + nw.pj + ' · 오답정리 ' + nw.po + '</span></h5><div class="nph" id="newsPh">' + nw.ph.map(tileHtml).join('') + '</div>';
      if (nw.dy.length) h += '<h5>이번 주 성장 일기 <span class="note">· ' + nw.dy.length + '일</span></h5><div class="dg5">' + nw.dy.map(function (x) { return dayCard(x, 'a', 'hq'); }).join('') + '</div>';
      h += '<p class="note nfoot">새로운 소식은 매주 일요일 밤에 바뀝니다. 아래는 지금까지 쌓인 전체 기록입니다.</p>';
    }
    return '<details class="news' + (off ? ' off' : '') + '" id="dpNewsBox" data-week="' + esc(nw.iso) + '" open>' + head + '<div class="in2">' + h + '</div></details>';
  }

  /* ---------- 새 칸 3개 — 풀이 시간 · 공부 시간대 · 관리 기록 ---------- */
  function hbRow(l, pct, v, small, cls) {
    return '<div class="hb' + (cls ? ' ' + cls : '') + '"><span class="l">' + esc(l) + '</span><span class="t"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%"></i></span><b>' + esc(v) + '</b>' + (small ? '<small>' + esc(small) + '</small>' : '') + '</div>';
  }
  function timeHtml(T) {
    if (!T || !T.G.length) return '';
    var cl = T.G.map(function (g, i) {
      var last = i === T.G.length - 1, inn = g.over <= 0, m = Math.max(1, Math.round(g.over / 60));
      return g.g + josa(g.g, '은', '는') + ' ' + (inn ? '권장 시간 안에 ' + (last ? '풉니다' : '풀고') : '권장보다 평균 ' + m + '분 더 ' + (last ? '씁니다' : '쓰고'));
    }).join(', ');
    var B = {}; T.B.forEach(function (b) { B[b.k] = b; });
    var facts = '';
    if (B.fast.n >= 3 && B['in'].n >= 3 && B['in'].acc - B.fast.acc >= 5) facts += '<div class="fact r"><b class="num">−' + (B['in'].acc - B.fast.acc) + '%p</b><span>권장보다 빨리 푼 지문은 권장 시간 안에 푼 지문보다 정답률이 ' + (B['in'].acc - B.fast.acc) + '%p 낮았습니다. 서두르지 않는 것이 점수입니다.</span></div>';
    if (B.slow.n >= 3 && B['in'].n >= 3 && B.slow.acc - B['in'].acc >= 5) facts += '<div class="fact"><b class="num">+' + (B.slow.acc - B['in'].acc) + '%p</b><span>시간을 더 들인 지문의 정답률이 더 높았습니다. 정확하게 읽는 힘이 있습니다.</span></div>';
    facts += '<div class="fact"><b class="num">' + T.n + '개</b><span>풀이 시간이 기록된 지문 수입니다. 1분 미만 · 60분 초과 기록은 뺐습니다.</span></div>';
    return '<section class="sec fx" data-z="time"><div class="w"><div class="lab">풀이 시간</div><h2>' + esc(cl) + '</h2>' +
      '<p class="d">지문마다 기록한 풀이 시간을 권장 시간(독서 ' + T.rec.read + '분, 문학 ' + T.rec.lit + '분)과 비교했습니다. 한 과제 안에 독서와 문학이 함께 있으면 문항 범위별 결과로 나눠 따로 계산했습니다.</p>' +
      '<div class="grid2"><div><div class="box"><h4>영역별 평균 풀이 시간</h4><div class="hbs">' + T.G.map(function (g) {
        var inn = g.over <= 0;
        return hbRow(g.g + ' · 권장 ' + g.rec + '분', 100 * g.avg / (g.rec * 60 * 1.6), r1(g.avg / 60) + '분', '평균 ' + mmss(g.avg) + ' · ' + (inn ? '권장 안' : '권장보다 ' + Math.max(1, Math.round(g.over / 60)) + '분 느림'), inn ? 'hl' : '');
      }).join('') + '</div></div>' +
      '<div class="box"><h4>빨리 푼 지문과 오래 푼 지문의 정답률</h4><div class="hbs">' + [['fast', '권장보다 빨리'], ['in', '권장 시간 안'], ['slow', '권장보다 오래']].map(function (x) {
        var b = B[x[0]];
        return hbRow(x[1], b.acc == null ? 0 : b.acc, b.acc == null ? '—' : b.acc + '%', '지문 ' + b.n + '개', x[0] === 'in' ? 'hl' : '');
      }).join('') + '</div><p class="note" style="margin:8px 0 0">권장보다 빨리 = 권장 시간의 60% 미만 · 권장 시간 안 = 권장 시간까지 · 권장보다 오래 = 권장 시간 넘음</p></div></div><div>' + facts + '</div></div></div></section>';
  }
  function hourHtml(H, M) {
    if (!H) return '';
    var mx = Math.max.apply(null, H.bins.map(function (b) { return b.n; })) || 1, top = H.bins[H.top];
    var lows = H.bins.filter(function (b) { return b.low; }).sort(function (a, b) { return a.acc - b.acc; }), lo = lows[0];
    var h2 = '주로 ' + top.l + '에 과제를 내고' + (lo ? ', ' + lo.l + '에 낸 날은 정답률이 ' + (H.all - lo.acc) + '%p 낮았습니다' : ', 시간대마다 정답률이 고르게 나옵니다');
    return '<section class="sec fx" data-z="hour"><div class="w"><div class="lab">공부 시간대</div><h2>' + esc(h2) + '</h2>' +
      '<p class="d">과제를 제출한 시각(한국 시간)을 모았습니다. 막대는 그 시간대에 처음 낸 날 수, 아래 숫자는 그 시간대의 정답률입니다.</p>' +
      '<div class="grid2"><div><div class="hours">' + H.bins.map(function (b, i) { return '<div class="' + (i === H.top ? 'hl' : '') + (b.low ? ' lo' : '') + '" style="height:' + Math.max(2, Math.round(100 * b.n / mx)) + '%"><span>' + b.n + '</span></div>'; }).join('') + '</div>' +
      '<div class="hl8">' + H.bins.map(function (b) { return '<span>' + esc(b.l) + '</span>'; }).join('') + '</div>' +
      '<div class="hl8 acc">' + H.bins.map(function (b) { return '<span' + (b.low ? ' class="lo"' : '') + '>' + (b.acc == null ? '—' : b.acc + '%') + '</span>'; }).join('') + '</div></div><div>' +
      '<div class="fact"><b>' + esc(top.l) + '</b><span>가장 많이 공부한 시간대입니다. 낸 날 ' + H.days + '일 중 ' + top.n + '일.</span></div>' +
      (lo ? '<div class="fact r"><b>' + esc(lo.l) + ' ' + lo.acc + '%</b><span>평소(' + H.all + '%)보다 ' + (H.all - lo.acc) + '%p 낮습니다.</span></div>' : '') +
      '<div class="fact"><b>정시 제출 ' + M.onTime + '%</b><span>' + (H.low ? H.low.m + '월에 ' + H.low.r + '%까지 내려간 적이 있습니다.' : '달마다 크게 흔들리지 않았습니다.') + '</span></div></div></div></div></section>';
  }
  function careHtml(C, pr) {
    if (!C || !C.hw) return '';
    var pw = pr && pr.wa, pt = pr && pr.tc, cards = [];
    cards.push('<div class="pc"><div class="pt">쌤 피드백</div><div class="pv">' + C.fb + '번</div><div class="note">과제 ' + C.hw + '개 중 ' + Math.round(100 * C.fb / C.hw) + '%에 쌤이 직접 피드백을 남겼습니다.</div></div>');
    [['오답정리 점수', C.wa, pw], ['필기 점수', C.tc, pt]].forEach(function (x) {
      if (!x[1]) return;
      var tp = topPct(x[2]);
      cards.push('<div class="pc"><div class="pt">' + x[0] + '</div><div class="pv">' + (tp ? rankTxt(x[2], 'score') : '평균 ' + x[1].v + '점') + '</div>' + (tp ? '<div class="t"><i style="width:' + (100 - tp) + '%"></i></div><div class="note">' + x[0] + '를 받은 학생 기준</div>' : '<div class="note">' + x[1].n + '번 매긴 것의 평균</div>') + '</div>');
    });
    /* 영상 강의 퀴즈 — 앱이 「답을 냈는지」만 보내고 맞았는지는 보내지 않아 칸에서 뺌(20261219n) */
    var tw = topPct(pw), h2 = '쌤 피드백 ' + C.fb + '번' + (tw ? ', 오답정리 습관은 ' + rankTxt(pw, 'score') + '입니다' : '을 받았습니다');
    return '<section class="sec fx" data-z="care"><div class="w"><div class="lab">관리 기록</div><h2>' + esc(h2) + '</h2>' +
      '<p class="d">쌤이 남긴 피드백 수와, 쌤이 매긴 오답정리 · 필기 점수를 같은 해 학생들과 비교한 위치입니다.</p><div class="pcs n' + cards.length + '">' + cards.join('') + '</div></div></section>';
  }

  /* 맨 아래 한 칸 — 올해 함께 달린 인원 · 쌤 피드백(0이면 둘째 줄 뺌) · 비교 기록이 없으면 칸 없음 */
  function allHtml(pr, C, name) {
    if (!pr || !pr.days || pr.days.N < 20) return '';
    var who = (name ? name + ' ' : '') + '학습자님';
    return '<section class="sec dpall"><div class="w"><p class="t">올해 ' + pr.days.N.toLocaleString('ko-KR') + '명이 국어 마라톤을 함께 달렸습니다.</p>' +
      (C && C.fb ? '<p class="note">그 안에서 ' + esc(who) + '의 과제 ' + C.hw + '개 중 ' + C.fb + '개에 쌤이 직접 피드백을 남겼습니다.</p>' : '') + '</div></section>';
  }
  function peerHtml(M, pr, name) {
    if (!pr || !pr.days || pr.days.N < 20) return '';
    var who = (name ? name + ' ' : '') + '학습자님';
    var blk = function (h, me, p, u) {
      var mx = p.max || 1;
      return '<div class="pb"><h3>' + h + '</h3><div class="big num">' + me + u + '<small>' + rankTxt(p, 'days') + '</small></div><div class="track"><i style="left:' + (100 * p.med / mx) + '%"></i><i style="left:' + (100 * p.p90 / mx) + '%"></i><b style="left:' + (100 * Math.min(me, mx) / mx) + '%"></b></div>' +
        '<div class="ticks"><span>0</span><span>중간 ' + p.med + u + ' · 상위 10% ' + p.p90 + u + '</span><span>' + p.max + u + '</span></div></div>';
    };
    var rt = rankTxt(pr.days, 'days', true);
    return '<div class="peerwrap"><div class="lab">함께 달린 학생 속의 위치</div><h2>' + (rt ? '올해 국어 마라톤에 함께한 ' + rt.replace(/ (\d+)위$/, ' 꾸준함 $1위') : '올해 국어 마라톤에 함께한 학생 중 과제 낸 날 ' + rankTxt(pr.days, 'days')) + '</h2>' +
      '<p class="d">올해 국어 마라톤에 함께한 학생들과 비교했습니다. 함께한 학생들의 중간은 ' + pr.days.med + '일, 상위 10%는 ' + pr.days.p90 + '일이며, ' + esc(who) + '은 ' + M.total + '일입니다.</p>' +
      '<div class="peer">' + blk('과제 낸 날', M.total, pr.days, '일') + blk('최장 연속 제출', M.streak, pr.streak, '일') + '</div></div>';
  }

  /* ---------- 스스로 쓴 기록 분석 (20261222b · 정밀 분석 6차) ----------
     재료: 과제 기록(옛 기록 포함 · 코치룸에서 숨긴 글은 서버가 이미 뺌)의 sp(칭찬하고픈 점) · im(발전하고 싶은 점) · parts · 제출일
     학생 메시지(msg)는 쓰지 않음 · 학생 · 학부모 링크 모두 같은 칸 */
  var SELF_T = [['시간', '시간', /시간|빨리|빠르|속도|권장|소요/], ['어휘 · 표현 외우기', '어휘', /어휘|단어|뜻|외우|사자성어|고사성어|용어|표현/],
                ['내용 이해 · 요약', '내용 이해', /이해|요약|흐름|주제|맥락|파악/], ['근거 · 감으로 풀기', '근거', /근거|느낌|감으로|찍|확신/],
                ['집중 · 방심', '집중', /집중|방심|졸|대충|침착|당황/], ['고전 해석', '고전', /고전/], ['읽은 부분 또 읽기', '다시 읽기', /다시 ?읽|또 ?읽|번갈아|왔다 ?갔다|다시 ?찾/]];
  /* 주제 → 분야(극복 판정에 오답 수도 봄) */
  var SELF_LINK = { '고전 해석': ['고전시가', '고전소설'], '어휘 · 표현 외우기': ['어휘'] };
  /* 분야 이름 · 관련어(「스스로 쓴 적 있나」) — 「방법」 · 「적극」 같은 말에 걸리지 않게 */
  var SELF_A = { '인문예술': /인문|예술|철학/, '사회문화': /사회|문화/, '과학기술': /과학|기술/, '법학': /법학|법률|법 ?지문|법조|법적/, '경제': /경제/,
                 '고전시가': /고전|시가/, '현대시가': /현대시|시어|화자/, '고전소설': /고전|소설/, '현대소설': /소설/, '현대산문': /산문|수필/, '수필': /수필|산문/,
                 '극': /희곡|시나리오|극 ?지문/, '주제통합': /주제 ?통합|통합/ };
  var SELF_RXK = { '인문예술': '인문', '사회문화': '사회', '법학': '사회', '경제': '사회', '현대시가': '현대시' };
  var SELF_SOL = /(기|하자|해야지|해야겠다|하겠다|할 것)$/;
  /* 20261222d — 인용할 해법은 방법(행동 말)이 들어 있어야 함 · 「빨리 풀기 · 시간 단축 · 집중하기」 같은 다짐만은 뺌 */
  var SELF_HOW = /횟수|순서|표시|비교|요약|번갈아|먼저|문단|근거|밑줄|체크|메모|적어|적기|적고|[0-9]+ ?(분|번|회)/;
  /* 요즘도 쓰지만 오답은 0 — 주제마다 다짐 말 */
  var SELF_VOW = { '어휘 · 표현 외우기': '외우기', '고전 해석': '고전 해석' };
  function selfQs(h) {
    var AB = global.Ability, out = [];
    var put = function (a, k, n) { out.push({ a: a, k: Math.max(0, Math.min(+k, +n)), n: +n }); };
    var nm = function (a) { return a && (a.top === '독서' || a.top === '문학') && a.sub ? lab(a.sub) : ''; };
    if (Array.isArray(h.parts) && h.parts.length) {
      h.parts.forEach(function (p) {
        if (!p || !(+p.n > 0) || p.k == null || p.k === '' || !isFinite(+p.k)) return;
        if (/어휘/.test(String(p.c || ''))) put('어휘', p.k, p.n);
        else put(nm(AB && AB.areaOfName ? AB.areaOfName(p.c) : null), p.k, p.n);
      });
    } else if (typeof h.correct === 'number' && typeof h.total === 'number' && h.total > 0) {
      if (/어휘/.test(String(h.title || ''))) put('어휘', h.correct, h.total);
      else put(nm(AB && AB.areaOf ? AB.areaOf(h.title) : null), h.correct, h.total);
    }
    return out;
  }
  function selfWrong(list, test) {
    var w = 0, n = 0;
    list.forEach(function (e) { e.qs.forEach(function (q) { if (test(q.a)) { n += q.n; w += q.n - q.k; } }); });
    return { w: w, n: n };
  }
  /* 직접 적은 해법 — 그 주제 글에서 「~하기 · ~하자」로 끝나는 마디(원문 그대로) */
  function selfQuotes(E, re) {
    var seen = {}, out = [];
    E.forEach(function (e) {
      if (!e.im || !re.test(e.im)) return;
      e.im.split(/[.!?\n,]+|\s+(?:그리고|다음엔|다음에는|다음에)\s+/).forEach(function (f) {
        var t = f.replace(/[\s~^♡♥❤😊🙂🙏ㅠㅜ]+$/g, '').trim(), kk = t.replace(/\s/g, '');
        if (t.length < 6 || t.length > 30 || !SELF_SOL.test(t) || !SELF_HOW.test(t) || cliche(t) || /열심히|최선|노력|잘하기|잘 하기/.test(t) || seen[kk]) return;
        seen[kk] = 1; out.push({ t: t, m: e.m, i: out.length });
      });
    });
    /* 가장 구체적인(긴) 마디 2개 · 쓴 순서대로 */
    return out.sort(function (p, q) { return q.t.length - p.t.length || p.i - q.i; }).slice(0, 2).sort(function (p, q) { return p.i - q.i; }).map(function (x) { return { t: x.t, m: x.m }; });
  }
  function selfStats(data, M, T, solve, rec) {
    var L = hwList(data, M.year, M.end);
    if (!L.length) return null;
    var tx = function (v) { return ut(v).replace(/\s+/g, ' ').trim(); };
    var E = L.map(function (x) { return { d: x.d, m: +x.d.slice(5, 7), sp: tx(x.h.sp), im: tx(x.h.im), qs: selfQs(x.h) }; });
    var X = { n: E.length, writ: E.filter(function (e) { return e.sp || e.im; }).length, both: E.filter(function (e) { return e.sp && e.im; }).length,
              imN: E.filter(function (e) { return e.im; }).length };
    X.pct = Math.round(100 * X.both / X.n);
    if (X.writ < 20) { X.lock = true; return X; }
    /* 기간 — 첫 제출 달 ~ 마지막 제출 달 · 6개월 이상 4구간 · 3 ~ 5개월 2구간 · 그보다 짧으면 표 없음 */
    var m0 = E[0].m, m1 = E[E.length - 1].m, span = m1 - m0 + 1, k = span >= 6 ? 4 : span >= 3 ? 2 : 1, P = [];
    for (var i = 0; i < k; i++) {
      var a = m0 + Math.round(i * span / k), b = m0 + Math.round((i + 1) * span / k) - 1;
      P.push({ a: a, b: b, l: a === b ? a + '월' : a + '~' + b + '월' });
    }
    E.forEach(function (e) { var j = P.length - 1; while (j > 0 && e.m < P[j].a) j--; e.p = j; });
    X.table = k >= 2; X.k = k;
    X.P = P.map(function (p, j) { var ims = E.filter(function (e) { return e.p === j && e.im; }); return { l: p.l, a: p.a, b: p.b, n: ims.length, ims: ims }; });
    X.rows = SELF_T.map(function (t) {
      return { t: t[0], s: t[1], v: X.P.map(function (p) { var c = p.ims.filter(function (e) { return t[2].test(e.im); }).length; return { c: c, v: p.n ? Math.round(100 * c / p.n) : 0 }; }) };
    }).filter(function (r) { return r.v.some(function (x) { return x.c > 0; }); });
    /* 앞쪽 · 뒤쪽 절반(구간 기준) */
    var H = k >= 2 ? P[k / 2].a : null;
    var front = E.filter(function (e) { return H != null && e.m < H; }), back = H != null ? E.filter(function (e) { return e.m >= H; }) : E;
    X.fl = H != null ? (P[0].a === H - 1 ? P[0].a + '월' : P[0].a + '~' + (H - 1) + '월') : '';
    X.bl = H != null ? (H === m1 ? H + '월' : H + '~' + m1 + '월') : P[0].l;
    X.ll = P[k - 1].a + '월 이후';
    var lastP = X.P[k - 1], lastE = E.filter(function (e) { return e.p === k - 1; });
    /* 극복한 약점 — 앞쪽 절반 3번 이상 · 마지막 구간 비중이 앞쪽의 1/3 이하 · 이어진 분야가 있으면 오답 수도 줄어야 */
    X.over = [];
    if (H != null && lastP.n >= 3) {
      var fIm = front.filter(function (e) { return e.im; });
      SELF_T.forEach(function (t) {
        var fc = fIm.filter(function (e) { return t[2].test(e.im); }).length;
        if (fc < 3) return;
        var lc = lastP.ims.filter(function (e) { return t[2].test(e.im); }).length;
        var ln = SELF_LINK[t[0]], sc = null;
        /* 20261222d — 이어진 분야(어휘 · 고전) 오답이 뒤쪽 절반 0개(30문항 이상)면 요즘도 써도 극복 */
        if (ln && lc / lastP.n > fc / fIm.length / 3) {
          var tz = function (a) { return ln.indexOf(a) >= 0; }, fz = selfWrong(front, tz), bz = selfWrong(back, tz);
          if (fz.w > 0 && bz.n >= 30 && bz.w === 0) X.over.push({ t: t[0], s: t[1], fc: fc, lc: lc, still: SELF_VOW[t[0]] || t[1], sc: { f: fz, b: bz, nm: ln[0] === '어휘' ? '어휘 테스트' : ln.join(' · ') } });
          return;
        }
        if (lc / lastP.n > fc / fIm.length / 3) return;
        if (ln) {
          var tst = function (a) { return ln.indexOf(a) >= 0; }, f = selfWrong(front, tst), b = selfWrong(back, tst);
          if (f.n && b.n) { if (b.w >= f.w) return; sc = { f: f, b: b, nm: ln[0] === '어휘' ? '어휘 테스트' : ln.join(' · ') }; }
        }
        X.over.push({ t: t[0], s: t[1], fc: fc, lc: lc, sc: sc });
      });
      /* 스스로 쓴 적 없지만 — 앞쪽 오답 5개 이상 → 뒤쪽 1/3 이하 · 1개 */
      var allIm = E.filter(function (e) { return e.im; }).map(function (e) { return e.im; }).join('\n'), ar = {};
      E.forEach(function (e) { e.qs.forEach(function (q) { if (q.a && q.a !== '어휘') ar[q.a] = 1; }); });
      var cand = Object.keys(ar).filter(function (a) { return !(SELF_A[a] || new RegExp(a)).test(allIm); }).map(function (a) {
        var tst = function (x) { return x === a; };
        return { a: a, f: selfWrong(front, tst), b: selfWrong(back, tst) };
      }).filter(function (c) { return c.f.w >= 5 && c.b.n > 0 && c.b.w <= c.f.w / 3; }).sort(function (p, q) { return (q.f.w - q.b.w) - (p.f.w - p.b.w); });
      if (cand[0]) X.over.push({ t: cand[0].a, s: cand[0].a, area: true, sc: { f: cand[0].f, b: cand[0].b, nm: '' } });
      X.over = X.over.slice(0, 4);
    }
    /* 마지막 구간 정답률(어휘 테스트 뺌) */
    var kk = 0, nn = 0;
    lastE.forEach(function (e) { e.qs.forEach(function (q) { if (q.a !== '어휘') { nn += q.n; kk += q.k; } }); });
    X.acc = nn ? Math.round(100 * kk / nn) : null;
    /* b. 가장 큰 남은 고민 — 마지막 구간 1위 주제(30% 이상) */
    var top = X.rows.slice().sort(function (p, q) { return q.v[k - 1].c - p.v[k - 1].c; })[0];
    if (top && lastP.n >= 5 && top.v[k - 1].c / lastP.n >= 0.3) {
      X.worry = { t: top.t, s: top.s, v: Math.round(100 * top.v[k - 1].c / lastP.n), l: lastP.l };
      X.worry.q = selfQuotes(E, SELF_T.filter(function (t) { return t[0] === top.t; })[0][2]);
      if (top.s === '시간' && T) {
        var tl = timeStats((solve || []).filter(function (x) { return +x.d.slice(5, 7) >= lastP.a; }), rec) || T;
        X.worry.tm = tl.G.map(function (g) { return { g: g.g, avg: g.avg, rec: g.rec }; });
      }
    }
    X.timeOk = !!T;
    X.lit = rec && rec.lit ? rec.lit : 7;
    /* c. 오답률 1위 분야(뒤쪽 절반 · 30문항 이상) · im 에 1년 동안 2번 이하면 「스스로 느끼지 못한 약점」 */
    var cs = {};
    back.forEach(function (e) { e.qs.forEach(function (q) { if (!q.a || q.a === '어휘') return; var c = cs[q.a] || (cs[q.a] = { w: 0, n: 0 }); c.n += q.n; c.w += q.n - q.k; }); });
    var cc = Object.keys(cs).filter(function (a) { return cs[a].n >= 30 && cs[a].w > 0; })
      .sort(function (p, q) { return cs[q].w / cs[q].n - cs[p].w / cs[p].n || cs[q].n - cs[p].n; })[0];
    if (cc) {
      var re = SELF_A[cc] || new RegExp(cc), said = E.filter(function (e) { return e.im && re.test(e.im); }).length;
      X.blind = { a: cc, w: cs[cc].w, n: cs[cc].n, r: r1(100 * cs[cc].w / cs[cc].n), said: said, un: said <= 2, l: X.bl };
    }
    /* d. 형식적인 글 — 마지막 구간 같은 sp + im 조합(공백 · 마침표 무시) 1위 40% 이상 */
    var lw = lastE.filter(function (e) { return e.sp || e.im; }), cnt = {};
    lw.forEach(function (e) { var key = (e.sp + '|' + e.im).replace(/[\s.]/g, ''); (cnt[key] = cnt[key] || { n: 0, e: e }).n++; });
    var tk = Object.keys(cnt).sort(function (p, q) { return cnt[q].n - cnt[p].n; })[0];
    if (lw.length >= 5 && tk && cnt[tk].n > 1 && cnt[tk].n / lw.length >= 0.4) {
      var len = function (list) { return list.length ? Math.round(list.reduce(function (s, e) { return s + (e.sp + e.im).replace(/\s/g, '').length; }, 0) / list.length) : null; };
      X.form = { v: Math.round(100 * cnt[tk].n / lw.length), sp: cnt[tk].e.sp, im: cnt[tk].e.im, l: lastP.l, fl: P[0].l,
                 a0: k >= 2 ? len(E.filter(function (e) { return e.p === 0 && (e.sp || e.im); })) : null, a1: len(lw) };
    }
    return X;
  }
  function selfSolW(X) {
    var w = X.worry, q = w.q || [], qt = '';
    if (q.length) {
      var ms = q.map(function (x) { return x.m; }).filter(function (m, i, a) { return a.indexOf(m) === i; });
      qt = ' ' + ms.map(function (m) { return m + '월'; }).join('과 ') + '에 직접 적은 ' + q.map(function (x) { return '「' + x.t + '」'; }).join(' ') + josa(q[q.length - 1].t, '이', '가') + ' 바로 이 학생에게 맞는 해법입니다.';
    }
    var S2 = {
      '시간': '「시간 단축」 대신 숫자로 목표를 적습니다. 예) 「문학 ' + X.lit + '분 안 · 선지에서 지문으로 돌아가는 횟수 2번 이하」.' + qt + ' 첫 문단을 읽고 지문 장악 표시를 끝낸 뒤 문제로 넘어가는 순서를 매일 지킵니다.',
      '어휘': '「외우기」 다짐 대신 모르는 어휘를 지문 위에 바로 적고, 그 주에 적은 어휘를 주말 어휘 테스트 전에 한 번 더 봅니다.' + qt,
      '내용 이해': '문단마다 한 줄 요약과 역할을 적고, 마지막에 글 전체의 중심을 한 줄로 남깁니다.' + qt + ' 요약이 막힌 문단은 오답정리에 「어느 문단에서 흐름을 놓쳤는지」를 적습니다.',
      '근거': '고른 선지마다 지문의 근거 문장에 표시합니다.' + qt + ' 근거를 찾지 못하고 고른 선지는 맞았어도 3단 오답정리로 남깁니다.',
      '집중': '풀기 전에 타이머를 켜고, 마지막 문항까지 선지를 끝까지 읽은 뒤 고릅니다.' + qt + ' 실수한 문항은 오답정리에 「어느 순간 놓쳤는지」를 적습니다.',
      '고전': '첫 몇 줄에서 대주제(풍류 · 한 · 기행 · 교훈)를 정하고, 모르는 옛말 · 한자어는 뜻을 지문 위에 바로 적습니다.' + qt,
      '다시 읽기': '문단을 읽은 뒤 한 줄 요약을 남기고 다음 문단으로 넘어갑니다.' + qt + ' 선지에서 지문으로 돌아간 횟수를 세어 오답정리에 적습니다.'
    };
    return S2[w.s] || '';
  }
  function selfSolB(c) {
    var B = RX[SELF_RXK[c.a] || c.a];
    if (B && B.rx && B.rx[0]) {
      var d = String(B.rx[0][1] || '').trim();
      if (d && !/[.!?]$/.test(d)) d += '.';
      return '틀린 ' + c.w + '문항을 다시 풉니다. ' + B.rx[0][0] + '. ' + d + ' 다음 4주 동안 ' + c.a + ' 지문은 문단마다 한 줄 요약을 남기고, 오답정리에 「어느 부분에서 놓쳤는지」를 적습니다.';
    }
    return '틀린 ' + c.w + '문항을 다시 풀고, 지문 장악에서 「원리 → 과정 → 결과」 순서로 화살표를 그립니다. 다음 4주 동안 ' + c.a + ' 지문은 문단마다 한 줄 요약을 남기고, 오답정리에 「어느 과정에서 놓쳤는지」를 적습니다.';
  }
  function selfHtml(X, M) {
    if (!X) return '';
    var h = '<section class="sec fx" data-z="self"><div class="w"><div class="lab">스스로 쓴 기록 분석</div>';
    if (X.lock) return h + '<p class="empty">발전하고 싶은 점을 20번 이상 쓰면 이 분석이 열립니다 (지금 ' + X.writ + '번)</p></div></section>';
    var dur = perDur(M), lead = dur + ' 직접 쓴 「발전하고 싶은 점」 ' + X.imN + '개';
    var ov = X.over.map(function (o) { return o.area ? o.t : o.s; }), rem = [];
    if (X.worry) rem.push(X.worry.s);
    if (X.blind && rem.indexOf(X.blind.a) < 0) rem.push(X.blind.a);
    rem = rem.filter(function (r) { return ov.indexOf(r) < 0; });   /* 극복한 주제는 남은 과제에서 뺌 */
    var remS = rem.map(function (r, i) { return '「' + r + '」' + (i < rem.length - 1 ? josa(r, '과', '와') : ''); }).join(' ');
    var h2 = ov.length && rem.length ? lead + ' 중 ' + ov.join(' · ') + josa(ov[ov.length - 1], '은', '는') + ' 숫자로도 극복했고, 남은 과제는 ' + remS + '입니다'
      : ov.length ? lead + ' 중 ' + ov.join(' · ') + josa(ov[ov.length - 1], '은', '는') + ' 숫자로도 극복했습니다'
      : rem.length ? lead + '에서 지금 남은 과제는 ' + remS + '입니다'
      : lead + '를 주제별로 묶어 실제 정답 기록과 맞춰 봤습니다';
    h += '<h2>' + esc(h2) + '</h2>';
    h += '<p class="d">과제마다 직접 쓴 「칭찬하고픈 점」과 「발전하고 싶은 점」 ' + X.both + '쌍을 주제별로 묶고, 같은 기간의 실제 정답 기록과 맞춰 봤습니다. 스스로 쓴 고민이 실제로 해결됐는지, 쓰지 않았지만 숫자에는 드러난 약점이 있는지 함께 봅니다.</p>';
    /* 왼쪽 — 주제별 비중 표 · 극복한 약점 */
    h += '<div class="grid2"><div><div class="box"><h4>「발전하고 싶은 점」 주제별 비중 <span class="note" style="font-weight:600">· 그 기간에 쓴 글 중 몇 %</span></h4>';
    if (!X.table) h += '<p class="note" style="margin:0">글이 쌓이면 기간별 비교가 열립니다.</p>';
    else if (!X.rows.length) h += '<p class="note" style="margin:0">아직 주제로 묶이는 글이 없습니다.</p>';
    else {
      h += '<table class="tht"><thead><tr><th></th>' + X.P.map(function (p) { return '<th>' + p.l + '<small>' + p.n + '개</small></th>'; }).join('') + '</tr></thead><tbody>' +
        X.rows.map(function (r) {
          return '<tr><th>' + esc(r.t) + '</th>' + r.v.map(function (v) {
            var c = Math.min(100, Math.round(v.v * 1.15));
            return '<td style="background:var(--soft);background:color-mix(in srgb,var(--pu) ' + c + '%,var(--bg));color:' + (c >= 50 ? '#fff' : 'var(--ink)') + '">' + v.v + '%</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table><p class="note" style="margin:8px 0 0">한 글에 주제가 둘이면 둘 다 셉니다.</p>';
    }
    h += '</div>';
    if (X.over.length) {
      h += '<div class="box"><h4>극복한 약점 · 쓴 고민과 실제 정답 기록이 함께 좋아진 것</h4><div class="hbs">' + X.over.map(function (o) {
        var nm = o.area ? o.t : o.sc && o.sc.nm === '어휘 테스트' ? '어휘' : o.t, a, b;
        var sc = o.sc ? (o.sc.nm ? o.sc.nm + ' ' : '') + '오답 ' + X.fl + ' ' + o.sc.f.w + '개(' + o.sc.f.n + '문항) → ' + X.bl + ' ' + o.sc.b.w + '개(' + o.sc.b.n + '문항)' : '';
        if (o.area) { a = '스스로 쓴 적은 없지만'; b = sc; }
        else if (o.still) { a = '요즘도 「' + o.still + '」' + josa(o.still, '을', '를') + ' 다짐하지만,'; b = '오답은 ' + o.sc.f.w + '개 → 0개 (' + (o.sc.nm ? o.sc.nm + ' ' : '') + X.fl + ' → ' + X.bl + ' ' + o.sc.b.n + '문항)'; }
        else if (o.sc) { a = '고민으로 쓴 횟수 ' + X.fl + ' ' + o.fc + '번 → ' + X.ll + ' ' + o.lc + '번'; b = sc; }
        else { a = X.fl + ' ' + o.fc + '번 쓴 고민'; b = o.lc ? X.ll + ' ' + o.lc + '번으로 줄어듦' : X.ll + ' 한 번도 쓰지 않음'; }
        return '<div class="ov"><b>' + esc(nm) + '</b><span>' + esc(a) + '</span><span>' + esc(b) + '</span></div>';
      }).join('') + '</div></div>';
    }
    h += '</div><div>';
    /* 오른쪽 — 큰 숫자 */
    h += '<div class="fact"><b class="num">' + X.both + ' / ' + X.n + '</b><span>과제 ' + X.n + '개 중 ' + X.both + '개에 칭찬과 보완을 모두 적었습니다. ' +
      (X.pct >= 90 ? esc(perOf(M)) + ' 내내 스스로 점검하는 습관이 가장 큰 강점입니다.' : '둘 다 적은 과제는 ' + X.pct + '%입니다.') + '</span></div>';
    if (X.worry) {
      var w = X.worry, goal = w.s === '시간' ? '속도' : w.t;
      h += '<div class="fact r"><b class="num">「' + esc(w.s) + '」 ' + w.v + '%</b><span>' + w.l + '에 쓴 「발전하고 싶은 점」의 ' + (w.v >= 50 ? '절반 이상이' : w.v + '%가') + ' ' + esc(w.t) + ' 이야기입니다. ' +
        (X.acc != null && X.acc >= 95 ? '같은 기간 정답률은 ' + X.acc + '%이니, 지금 남은 과제는 정확도가 아니라 ' + esc(goal) + '입니다.' : X.acc != null ? '같은 기간 정답률은 ' + X.acc + '%입니다.' : '') +
        (w.tm && w.tm.length ? ' 실제 풀이 시간은 ' + w.tm.map(function (g) { return g.g + ' 평균 ' + r1(g.avg / 60) + '분(권장 ' + g.rec + '분)'; }).join(' · ') + '입니다.' : '') + '</span></div>';
    }
    if (X.blind) {
      var c = X.blind, said = ['한 번도 없습니다', '한 번뿐입니다', '두 번뿐입니다'][c.said] || c.said + '번입니다';
      h += '<div class="fact r"><b class="num">' + esc(c.a) + ' ' + c.r + '%</b><span>' + c.l + ' 오답률이 가장 높은 분야입니다(' + c.n + '문항 중 ' + c.w + '개). ' +
        (c.un ? '그런데 ' + esc(dur) + ' ' + esc(c.a) + josa(c.a, '을', '를') + ' 고민으로 쓴 적은 ' + said + '. 스스로 느끼지 못한 약점입니다.' : '「발전하고 싶은 점」에도 ' + c.said + '번 썼습니다.') + '</span></div>';
    }
    if (X.form) {
      var f = X.form, line = f.sp && f.im ? f.sp + ' / ' + f.im : f.sp || f.im;
      if (line.length > 40) line = line.slice(0, 40) + '…';
      h += '<div class="fact"><b class="num">' + f.v + '%</b><span>' + f.l + ' 글의 ' + (f.v >= 50 ? '절반 이상이' : f.v + '%가') + ' 「' + esc(line) + '」 한 줄입니다. ' +
        (f.a0 != null && f.a0 !== f.a1 ? '글 길이도 ' + f.fl + ' 평균 ' + f.a0 + '자 → ' + f.a1 + '자로 ' + (f.a1 < f.a0 ? '줄었습니다' : '늘었습니다') + '. ' : '') +
        (X.acc != null && X.acc >= 95 ? '다 맞힌 날에도 적을 거리를 바꿀 때입니다.' : '같은 문장 대신 그날 고민한 지점을 적을 때입니다.') + '</span></div>';
    }
    h += '</div></div>';
    /* 해결책 — b · c · d 순서 · 없는 것은 빼고 꾸준함 유지 문구로 채움 */
    var sol = [];
    if (X.worry) sol.push([X.worry.s, selfSolW(X)]);
    if (X.blind) sol.push([X.blind.a, selfSolB(X.blind)]);
    if (X.form) sol.push(['스스로 점검', '다 맞힌 날에는 「가장 오래 고민한 선지와 그 근거」를 적습니다. 정답 여부가 아니라 고민한 지점을 남겨야 다음 약점이 보입니다.']);
    if (sol.length < 3) sol.push(['스스로 점검 유지', (X.pct >= 90 ? '지금처럼 과제마다 칭찬하고픈 점과 발전하고 싶은 점을 모두 적습니다.' : '칭찬하고픈 점과 발전하고 싶은 점을 과제마다 빠짐없이 적습니다. 지금은 둘 다 적은 과제가 ' + X.pct + '%입니다.') +
      ' 발전하고 싶은 점에는 다음 과제에서 바로 해 볼 행동 하나를 함께 적습니다.']);
    h += '<div class="box"><h4>분석에서 나온 해결책</h4><div class="sol">' + sol.map(function (s, i) { return '<div><b>' + (i + 1) + ' · ' + esc(s[0]) + '</b><p>' + esc(s[1]) + '</p></div>'; }).join('') + '</div></div>';
    if (!X.timeOk) h += '<p class="note" style="margin:10px 0 0">풀이 시간 기록은 앱 저장 방식이 일정하지 않아, 「시간」 고민은 실제 풀이 시간과 아직 대조하지 못했습니다.</p>';
    return h + '</div></section>';
  }
  function secsHtml(M, name) {
    var who = (name ? name + ' ' : '') + '학습자님', h = '';
    /* 어휘 */
    if (M.voc.length >= 4) {
      var V = M.voc, T = M.vocT, a0 = M.vocA, a1 = M.vocR, same = M.vocSame || a0 == null;
      var mx = V.reduce(function (s, v) { return Math.max(s, v.c); }, 0);
      var verb = a1 - a0 >= 1 ? '늘었습니다' : a0 - a1 >= 1 ? '줄었습니다' : '비슷하게 유지됐습니다';
      /* 20261219l — 제목 · 숫자 · 전체 스탯 「어휘」 모두 같은 값(첫 석 달 · 최근 석 달 평균 맞힌 개수) */
      h += '<section class="sec fx" data-z="voc"><div class="w"><div class="lab">어휘력</div><h2>' + (same ? '어휘 테스트에서 ' + T + '문항 중 평균 ' + a1 + '개를 맞혔습니다' : '어휘 정답은 ' + T + '문항 중 평균 ' + a0 + '개에서 ' + a1 + '개로 ' + verb) + '</h2>' +
        '<p class="d">' + esc(who) + josa('님', '이', '가') + ' 올해 치른 어휘 테스트 ' + V.length + '회의 맞힌 개수입니다. 점 하나가 한 번의 테스트입니다.' + (same ? '' : ' 처음 석 달 평균과 최근 석 달 평균을 비교했습니다.') + '</p>' +
        '<div class="grid2"><div class="chart" id="cVoc"><svg id="vocSvg" role="img" aria-label="어휘 테스트 맞힌 개수 추이"></svg><div class="tip"></div></div><div>' +
        (same ? '' : '<div class="fact"><b class="num">' + a0 + ' → ' + a1 + '</b><span>처음 석 달 평균 → 최근 석 달 평균 (' + T + '문항 중)</span></div>') +
        '<div class="fact"><b class="num">' + M.vocRate + '%</b><span>최근 석 달 정답률 (평균 ' + a1 + '개 ÷ ' + T + '문항)</span></div>' +
        '<div class="fact"><b class="num">' + mx + '개</b><span>올해 가장 많이 맞힌 개수 (' + T + '문항 중)</span></div></div></div></div></section>';
    }
    /* 정답률 흐름 */
    if (M.items.length >= 15) {
      var win = M.items.length >= 45 ? 20 : 10, wins = [10, 20, 40].filter(function (w) { return M.items.length >= w + 5; });
      var avg = M.acc;
      h += '<section class="sec fx" data-z="roll"><div class="w"><div class="lab">정답률의 흐름</div><h2 id="rollH"></h2>' +
        '<p class="d">선의 한 점은 「그 날까지 최근 지문 <span id="rollW">' + win + '</span>개」의 정답률입니다. 점선은 전체 평균 ' + avg + '%입니다.</p>' +
        (wins.length > 1 ? '<div class="seg ctl" role="group" aria-label="묶는 지문 수">' + wins.map(function (w) { return '<button type="button" data-win="' + w + '" aria-pressed="' + (w === win) + '">' + w + '지문</button>'; }).join('') + '</div>' : '') +
        '<div class="chart" id="cRoll"><svg id="rollSvg" role="img" aria-label="최근 지문 정답률 흐름"></svg><div class="tip"></div></div></div></section>';
      S.win = win;
    }
    /* 영역 지도 */
    if (M.cards.length >= 2) {
      var R = M.R, hi = M.cards.filter(function (c) { return c.v >= 85; }).map(function (c) { return c.a; }), lo = M.cards[M.cards.length - 1];
      var h2 = '최근 석 달(' + QL[R] + '), ' + (hi.length ? hi.slice(0, 2).join('·') + josa(hi.slice(0, 2).join('·'), '은', '는') + ' 85% 이상, ' : M.cards[0].a + josa(M.cards[0].a, '은', '는') + ' ' + M.cards[0].v + '%, ') + lo.a + josa(lo.a, '은', '는') + ' ' + lo.v + '%입니다';
      h += '<section class="sec fx" data-z="area"><div class="w"><div class="lab">가장 큰 발견 · 영역 지도</div><h2>' + esc(h2) + '</h2>' +
        '<p class="d">' + M.cards.length + '개 영역의 정답률을 석 달 단위 그래프로 나란히 놓았습니다.' + (M.out.length ? ' ' + M.out.join(' · ') + josa(M.out[M.out.length - 1], '은', '는') + ' 최근 석 달 지문이 3개 미만이라 비교에서 뺐습니다.' : '') + ' 한 점에 지문이 몇 개뿐이면 점 하나는 흔들릴 수 있으니, 선이 이어지는 방향을 봐 주세요.</p>' +
        '<div class="rdw' + (M.cards.length >= 3 ? '' : ' solo') + '">' + (M.cards.length >= 3 ? '<div><svg id="radar" role="img" aria-label="영역별 정답률 레이더"></svg><div class="rleg"><i style="background:var(--grey);opacity:.6"></i>전체 평균 정답률 &nbsp; <i style="background:var(--pu)"></i>최근 석 달(' + QL[R] + ') 정답률</div></div>' : '') +
        '<div><h4 style="margin:0 0 12px;font-size:17px">전체 스탯</h4><div class="st" id="stats"></div></div></div>' +
        '<p class="amleg">영역마다 석 달 단위 정답률의 흐름입니다. 점선은 전체 평균 ' + M.acc + '%. 최근 석 달 정답률이 높은 순서이고, 빨간색은 직전 석 달보다 5%p 이상 내려간 영역입니다. 카드를 누르면 달별 정답률이 아래에 펼쳐집니다.</p>' +
        '<div class="chart" id="cArea"><div class="am" id="am"></div></div><div class="drill" id="drill"></div></div></section>';
    }
    return h;
  }

  function rxSpark(sp) {
    var vals = sp.v, labels = sp.l, tg = sp.t, fmt = function (v) { return v + (sp.u || ''); };
    if (!vals.length) return '';
    var W = 300, H = 96, L = 4, Rm = 4, T = 14, B = 18, mn = Math.min.apply(null, vals.concat([tg])) - 6, mx = Math.max.apply(null, vals.concat([tg])) + 4;
    var n = vals.length, bw = (W - L - Rm) / Math.max(n, 3), Y = function (v) { return T + (H - T - B) * (1 - (v - mn) / ((mx - mn) || 1)); };
    var h = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="근거 데이터 막대">';
    vals.forEach(function (v, i) {
      var x = L + i * bw + bw * 0.18, w = bw * 0.64, last = i === n - 1;
      h += '<rect class="sg" style="transition-delay:' + (i * 0.09) + 's" x="' + x + '" y="' + Y(v) + '" width="' + w + '" height="' + Math.max(1, H - B - Y(v)) + '" rx="3" fill="' + (last ? 'var(--rxl)' : 'color-mix(in srgb,var(--rxl) 35%,transparent)') + '"/>' +
        '<text x="' + (x + w / 2) + '" y="' + (Y(v) - 4) + '" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">' + fmt(v) + '</text><text x="' + (x + w / 2) + '" y="' + (H - 4) + '" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">' + labels[i] + '</text>';
    });
    /* 목표 글자 — 마지막 막대 숫자와 겹치면 왼쪽 끝으로 */
    var lastY = Y(vals[n - 1]) - 4, nearR = Math.abs(lastY - (Y(tg) - 4)) < 13 && n * bw > W - 90;
    h += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + Y(tg) + '" y2="' + Y(tg) + '" stroke="var(--rxl)" stroke-dasharray="4 4"/><text x="' + (nearR ? L : W - Rm) + '" y="' + (Y(tg) + (nearR ? 12 : -4)) + '" text-anchor="' + (nearR ? 'start' : 'end') + '" font-size="10" font-weight="700" fill="var(--rxl)">목표 ' + fmt(tg) + '</text></svg>';
    return h;
  }
  function gmHtml(g) {
    var p = function (v) { return Math.max(0, Math.min(100, 100 * (v - g.lo) / ((g.hi - g.lo) || 1))); };
    return '<div class="gm"><div class="gt"><span>지금 ' + g.cur + g.u + '</span><span>' + (g.keep || '목표 ' + g.tgt + g.u) + '</span></div><div class="bar"><i style="width:' + p(g.cur) + '%"></i><b style="left:' + p(g.tgt) + '%"></b></div></div>';
  }
  /* 약점 보강 솔루션 (20261219n) — 큰 제목 = 처방 제목을 이어 붙인 문장 · 화면에 「8주」라는 말은 쓰지 않음(처방은 8주마다 새로 · hub_deep_rx_set)
     미수강이면 「다시 시작하면 이 처방부터」 */
  function rxTitle(M) {
    return M.rx.map(function (r) { return r.t.replace(/^최강점인 /, '').replace(/ 그대로$/, ' 지금 그대로'); }).join(', ');
  }
  function rxHtml(M, name) {
    if (!M.rx.length) return '';
    var W = weeks(M), off = S && S.active === false;
    return '<section class="rx" data-z="rx"><div class="w"><div class="rxbig">약점 보강 솔루션</div><h2>' + esc(rxTitle(M)) + '</h2>' +
      '<p class="sub">' + (off ? '지금은 수강하지 않는 중이라, 다시 시작하면 이 처방부터 하면 됩니다. ' : '') + '처방마다 근거가 된 숫자, 그 숫자가 뜻하는 것, 할 일, 확인할 목표를 함께 적었습니다. 할 일은 모두 「국어 마라톤 학습법 가이드북」의 공부법에서 가져왔습니다.</p>' +
      '<div class="flow"><span>근거 데이터</span><i>→</i><span>진단</span><i>→</i><span>처방</span><i>→</i><span>목표</span></div>' +
      M.rx.map(function (r, i) {
        return '<div class="rxc"><div><div class="k">근거 데이터</div><div class="no">처방 ' + (i + 1) + '</div><h3>' + esc(r.t) + '</h3><div class="ev num">' + esc(String(r.ev)) + (r.evu === '%' ? '%' : '') + '<small>' + esc((r.evu === '일' ? '일 · ' : '') + r.evs + (r.kind === 'routine' && S && S.D && S.D.pr && rankTxt(S.D.pr.days, 'days', true) ? ' · ' + rankTxt(S.D.pr.days, 'days', true) : '')) + '</small></div>' + rxSpark(r.sp) + '</div>' +
          '<div><div class="k">진단</div><p>' + esc(r.dx) + '</p></div>' +
          '<div><div class="k">' + (off ? '다시 시작하면 이 처방부터' : '처방 · 할 일') + '</div><ol>' + r.rx.map(function (x) { return '<li><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>'; }).join('') + '</ol>' + gmHtml(r.g) + '</div></div>';
      }).join('') +
      (W ? '<div class="wk"><h3>주차별 일정</h3><div class="wkg">' + W.map(function (x, i) { return '<div class="' + (x[3] ? 'cp' : '') + '" style="transition-delay:' + (i * 0.07) + 's"><b>' + esc(x[0] + ' · ' + x[1]) + '</b><span>' + esc(x[2]) + '</span></div>'; }).join('') + '</div></div>' : '') +
      '</div></section>';
  }
  /* 처방 고정 — 저장된 처방(시작일 · 목록)이 8주(56일) 안이면 그 목록으로 다시 만듦(숫자는 지금 기록) · 없거나 지났으면 새로 계산한 것 */
  function rxFrom(M, picks) {
    var out = [];
    (Array.isArray(picks) ? picks : []).forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      var c = M.cards.filter(function (x) { return x.k === p.k; })[0];
      if (p.kind === 'routine') out.push(rxRoutine(M));
      else if (p.kind === 'keep') { if (c) out.push(rxKeep(c, M)); }
      else if (/^(low|drop|second)$/.test(p.kind) && c) out.push(rxArea(p.kind, c, M, M.cards.length));
    });
    return out;
  }
  function rxPicks(M) { return M.rx.map(function (r) { return { kind: r.kind, k: r.k || '' }; }); }
  function rxFix(M, saved, today) {
    var ok = saved && valid(saved.start) && Array.isArray(saved.picks) && (tOf(today) - tOf(saved.start)) < 56 * 864e5;
    if (!ok) return false;
    var lead = saved.picks.filter(function (p) { return p && /^(low|drop|second)$/.test(p.kind) && p.k; })[0];
    M.lead = lead ? lab(lead.k) : '';
    var rx = rxFrom(M, saved.picks);
    if (rx.length) M.rx = rx;
    M.rxStart = saved.start;
    return true;
  }

  /* ---------- 달력 · 레이스 ---------- */
  function drawCal() {
    var M = S.M, s = $('calSvg'), T = tipOn($('cCal'));
    if (!s) return;
    s.innerHTML = ''; S.cal = [];
    var W = s.clientWidth || 800, MS = [];
    for (var m = M.m0; m <= M.m1; m++) MS.push(m);
    var n = MS.length, cols = n <= 3 ? Math.min(n, W >= 480 ? 3 : n <= 2 ? n : 2) : W >= 900 ? 6 : W >= 600 ? 4 : W >= 300 ? 3 : 2, G = W >= 480 ? 20 : 14;
    var mw = Math.min((W - (cols - 1) * G) / cols, n <= 3 ? 300 : 9999), st = mw / 5, cell = st - 3, TH = 24, DH = Math.min(st, 22), mh = TH + DH + 6 * st, rows = Math.ceil(n / cols), RG = 18, H = rows * mh + (rows - 1) * RG, big = cell >= 34;
    s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.setAttribute('height', H);
    var pu = col('--pu'), bg = col('--bg'), mu = col('--mute'), ink = col('--ink'), WD = ['월', '화', '수', '목', '금'], Y = M.year;
    var dayInfo = function (key) {
      var xs = M.items.filter(function (x) { return x.date === key; }), vs = M.voc.filter(function (v) { return v.date === key; });
      return xs.map(function (x) { return x.s + ' ' + Math.round(x.n * x.r / 100) + '/' + x.n; }).concat(vs.map(function (v) { return '어휘 ' + v.c + '/' + v.t; })).join(' · ');
    };
    MS.forEach(function (m, i) {
      var ox = (i % cols) * (mw + G), oy = Math.floor(i / cols) * (mh + RG), first = new Date(Date.UTC(Y, m, 1)), off = (first.getUTCDay() + 6) % 7, nd = new Date(Date.UTC(Y, m + 1, 0)).getUTCDate(), rest = M.rest.indexOf(m) >= 0;
      var t = el('text', { x: ox, y: oy + 16, style: 'font-size:14px;font-weight:700;fill:' + (rest ? mu : ink) }, s); t.textContent = (m + 1) + '월';
      var t2 = el('text', { x: ox + mw - 3, y: oy + 16, 'text-anchor': 'end', 'class': 'ax' }, s); t2.textContent = rest ? (mw >= 140 ? '쉼 · 수강 안 함' : '쉼') : M.months[m] ? M.months[m] + '일' : '';
      WD.forEach(function (w, j) { var q = el('text', { x: ox + j * st + cell / 2, y: oy + TH + DH - 6, 'text-anchor': 'middle', 'class': 'ax' }, s); q.textContent = w; });
      var sk = off >= 5 ? 1 : 0;
      for (var d = 1; d <= nd; d++) {
        var key = Y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'), idx = off + d - 1;
        if (idx % 7 > 4) continue;
        var x = ox + (idx % 7) * st, y = oy + TH + DH + (Math.floor(idx / 7) - sk) * st, stt = rest ? '' : (M.by[key] || ''), kind = stt === 'onTime' || stt === 'late', fut = key > M.end;
        var rc = el('rect', { x: x, y: y, width: cell, height: cell, rx: Math.min(5, cell / 4), fill: kind ? pu : bg, opacity: rest ? 0.28 : kind ? 1 : fut ? 0.35 : 1, stroke: rest ? mu : 'none', 'stroke-dasharray': rest ? '3 3' : '', 'stroke-opacity': 0.4 }, s);
        var o = { rc: rc, kind: kind, fut: fut, key: key, m: m, rest: rest, run: M.days.indexOf(key) >= 0 };
        if (big) { var dn = el('text', { x: x + 6, y: y + 15, style: 'font-size:11px;font-weight:600;fill:' + (kind ? '#fff' : mu) + ';pointer-events:none' }, s); dn.textContent = d; if (!kind) dn.setAttribute('opacity', rest ? 0.4 : 0.8); o.dn = dn; }
        S.cal.push(o);
        (function (o, x, y, key, stt) {
          var show = function () {
            var r = s.getBoundingClientRect(), info = o.rest ? '수강 안 한 달' : stt === 'onTime' ? '정시 제출' : stt === 'late' ? '지각 제출' : stt === 'exempt' ? '면제' : stt === 'wait' ? '집계 중 — 앱 기록을 아직 받지 못한 날' : o.fut ? '아직' : stt ? '제출 없음' : '과제 없는 날';
            var di = o.kind ? dayInfo(key) : '';
            T.show((x + cell / 2) * r.width / W, y * r.height / H, esc(md(key) + ' · ' + info + (di ? ' · ' + di : '')));
          };
          o.rc.addEventListener('pointerenter', show); o.rc.addEventListener('click', show); o.rc.addEventListener('pointerleave', T.hide);
        })(o, x, y, key, stt);
      }
    });
    var nOn = M.enrolled;
    $('calTitle').textContent = M.m0 === 0 && M.m1 === 11 && !M.rest.length ? '1년 제출 달력' : M.m0 === M.m1 ? (M.m0 + 1) + '월 제출 달력 · 수강 1개월' : (M.m0 + 1) + '월~' + (M.m1 + 1) + '월 제출 달력 · 수강 ' + nOn + '개월';
    $('replay').textContent = '▶ 다시 달리기';
  }
  function drawCourse() {
    var M = S.M, s = $('courseSvg');
    if (!s) return;
    var CK = Math.max(1, M.base), stp = CK <= 30 ? 5 : CK <= 90 ? 20 : 50, MARKS = [];
    for (var k = stp; k < CK - stp * 0.4; k += stp) MARKS.push([k, k + '일']);
    MARKS = MARKS.slice(-4); MARKS.push([CK, '완주']);
    /* 좁은 화면 — 눈금 글자가 겹치지 않게(완주 쪽부터 44px 안쪽 눈금은 뺌) */
    var Wc = s.clientWidth || 800, px = function (k2) { return (Wc - 28) * k2 / CK; }, keep = [MARKS[MARKS.length - 1]];
    for (var mi = MARKS.length - 2; mi >= 0; mi--) if (px(keep[0][0]) - px(MARKS[mi][0]) >= 44) keep.unshift(MARKS[mi]);
    MARKS = keep;
    var valid = S.cal.filter(function (c) { return c.run; }), km = 0, hit = {};
    var seq = valid.map(function (c) { if (c.kind) km++; MARKS.forEach(function (x) { if (x[1] !== '완주' && !hit[x[1]] && km >= x[0]) hit[x[1]] = c.key; }); return km; });
    if (km >= CK && valid.length) hit['완주'] = valid[valid.length - 1].key;
    $('kmLab').textContent = (M.enrolled >= 12 ? '1년 레이스' : '수강 ' + M.enrolled + '개월 레이스') + ' · 과제를 낸 날마다 한 칸씩 앞으로';
    $('kmTot').textContent = '일 / 평일 ' + M.base + '일';
    s.innerHTML = '';
    var W = s.clientWidth || 800, H = 74, L = 14, Rr = 14, Yy = 34;
    s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.setAttribute('height', H);
    var X = function (k) { return L + (W - L - Rr) * k / CK; }, pu = col('--pu'), ink = col('--ink'), mu = col('--mute');
    el('line', { x1: L, x2: W - Rr, y1: Yy, y2: Yy, stroke: col('--line'), 'stroke-width': 8, 'stroke-linecap': 'round' }, s);
    var pr = el('line', { x1: L, x2: L, y1: Yy, y2: Yy, stroke: pu, 'stroke-width': 8, 'stroke-linecap': 'round' }, s), labs = {}, NL = MARKS.length - 1;
    MARKS.forEach(function (x, i) {
      var xx = X(x[0]);
      el('line', { x1: xx, x2: xx, y1: Yy - 14, y2: Yy + 14, stroke: ink, 'stroke-width': x[1] === '완주' ? 2.5 : 1, 'stroke-dasharray': x[1] === '완주' ? '' : '2 2' }, s);
      var t = el('text', { x: xx, y: Yy - 18, 'text-anchor': i === NL ? 'end' : 'middle', style: 'font-size:12px;font-weight:700;fill:' + ink }, s); t.textContent = x[1];
      var t2 = el('text', { x: xx, y: Yy + 28, 'text-anchor': i === NL ? 'end' : 'middle', 'class': 'ax' }, s); t2.dataset.x = xx; labs[x[1]] = t2;
    });
    var stt = el('text', { x: L, y: Yy - 18, style: 'font-size:12px;font-weight:700;fill:' + mu }, s); stt.textContent = (M.m0 + 1) + '월';
    var g = el('g', {}, s);
    el('circle', { cx: 0, cy: 0, r: 11, fill: pu, stroke: col('--bg'), 'stroke-width': 3 }, g);
    var rt = el('text', { x: 0, y: 4.5, 'text-anchor': 'middle', style: 'font-size:12px' }, g); rt.textContent = '🏃';
    S.cp = { valid: valid, seq: seq, total: km, set: function (k2, key) {
      var x = X(Math.min(k2, CK));
      pr.setAttribute('x2', x); g.setAttribute('transform', 'translate(' + x + ',' + Yy + ')'); $('kmN').textContent = Math.round(k2);
      MARKS.forEach(function (mk) { var hk = hit[mk[1]]; labs[mk[1]].textContent = hk && (!key || hk <= key) ? (+hk.slice(5, 7)) + '/' + (+hk.slice(8, 10)) + ' 통과' : ''; });
      var rx = 1e9;
      MARKS.slice().reverse().forEach(function (mk) { var t = labs[mk[1]]; if (!t.textContent) return; var xx = +t.dataset.x; if (rx - xx < 80) t.textContent = ''; else rx = xx; });
    } };
    S.cp.set(km, null);
    $('kmS').innerHTML = '제출률 ' + M.rate + '%<br>' + (M.base && M.total >= M.base ? '한 번도 빠지지 않고 완주 🎉' : '빠진 날 ' + Math.max(0, M.base - M.total) + '일');
  }
  function replay() {
    if (!S || !S.cal) return;
    var pu = col('--pu'), bg = col('--bg'), mu = col('--mute');
    if (RM()) { drawCal(); drawCourse(); return; }
    var id = ++S.playing;
    S.cal.forEach(function (c) {
      c.rc.setAttribute('fill', bg); c.rc.setAttribute('opacity', c.rest ? 0.28 : c.fut ? 0.35 : 1);
      if (c.dn && c.kind) c.dn.setAttribute('style', 'font-size:11px;font-weight:600;pointer-events:none;fill:' + mu);
    });
    if (S.cp) S.cp.set(0, '0000');
    var i = 0, cal = S.cal;
    var step = function () {
      if (!S || id !== S.playing) return;
      if (i < cal.length) {
        var c = cal[i++];
        if (c.kind) { c.rc.setAttribute('fill', pu); c.rc.setAttribute('opacity', 1); if (c.dn) c.dn.setAttribute('style', 'font-size:11px;font-weight:600;pointer-events:none;fill:#fff'); }
        if (S.cp) { var vi = S.cp.valid.indexOf(c); if (vi >= 0) S.cp.set(S.cp.seq[vi], c.key); }
      }
      var cn = $('calN'); if (cn) cn.textContent = i < cal.length ? (cal[i].m + 1) + '월 달리는 중…' : (S.M.enrolled >= 12 ? '1년 완주' : '코스 완주');
      if (i >= cal.length) { if (S.cp) S.cp.set(S.cp.total, null); return; }
      requestAnimationFrame(step);
    };
    step();
  }

  /* ---------- 선 그래프 (어휘 · 정답률 흐름) ---------- */
  function line(svgId, pts, o) {
    var s = $(svgId);
    if (!s || !pts.length) return;
    var box = s.parentNode, T = tipOn(box);
    s.innerHTML = '';
    var W = s.clientWidth || 700, H = Math.round(Math.min(320, Math.max(220, W * 0.42))), L = 36, Rm = 12, Tp = 30, B = 28;
    s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.setAttribute('height', H);
    var t0 = pts[0].x, t1 = pts[pts.length - 1].x;
    var X = function (t) { return L + (W - L - Rm) * (t - t0) / ((t1 - t0) || 1); }, Y = function (v) { return Tp + (H - Tp - B) * (1 - (v - o.min) / ((o.max - o.min) || 1)); };
    if (o.ytitle) { var yt0 = el('text', { x: 0, y: 12, 'class': 'ax', style: 'font-weight:700' }, s); yt0.textContent = o.ytitle; }
    o.yt.forEach(function (v) { el('line', { x1: L, x2: W - Rm, y1: Y(v), y2: Y(v), stroke: col('--line') }, s); var t = el('text', { x: L - 6, y: Y(v) + 4, 'class': 'ax', 'text-anchor': 'end' }, s); t.textContent = v; });
    var yy = S.M.year;
    for (var m = 0; m < 12; m++) {
      var d = Date.UTC(yy, m, 1);
      if (d < t0 - 5e8 || d > t1 + 5e8 || (W < 500 && m % 2)) continue;
      var tx = el('text', { x: X(d), y: H - 8, 'class': 'ax', 'text-anchor': 'middle' }, s); tx.textContent = (m + 1) + '월';
    }
    if (o.ref != null) {
      el('line', { x1: L, x2: W - Rm, y1: Y(o.ref), y2: Y(o.ref), stroke: col('--grey'), 'stroke-dasharray': '4 4' }, s);
      var rt = el('text', { x: L + 6, y: Y(o.ref) - 6, 'class': 'ax', 'text-anchor': 'start' }, s); rt.textContent = '전체 평균 ' + o.ref + '%';
    }
    if (o.dots) pts.forEach(function (p) { el('circle', { cx: X(p.x), cy: Y(p.y), r: 3, fill: col('--pu'), opacity: 0.35 }, s); });
    var pth = el('path', { d: pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1); }).join(''), fill: 'none', stroke: col('--pu'), 'stroke-width': 2, 'stroke-linejoin': 'round', 'class': 'draw' }, s);
    try { pth.style.setProperty('--len', Math.ceil(pth.getTotalLength ? pth.getTotalLength() : 3000)); } catch (e) { pth.style.setProperty('--len', 3000); }
    var lp = pts[pts.length - 1];
    el('circle', { cx: X(lp.x), cy: Y(lp.y), r: 5, fill: col('--pu'), stroke: col('--bg'), 'stroke-width': 2 }, s);
    var hv = el('line', { y1: Tp, y2: H - B, stroke: col('--mute'), 'stroke-width': 1, opacity: 0 }, s), dot = el('circle', { r: 5, fill: col('--pu'), stroke: col('--bg'), 'stroke-width': 2, opacity: 0 }, s);
    var hit = el('rect', { x: L, y: 0, width: W - L - Rm, height: H, fill: 'transparent' }, s);
    var mv = function (e) {
      var r = s.getBoundingClientRect(), mx = (e.clientX - r.left) * W / r.width, b = pts[0], bd = 1e9;
      pts.forEach(function (p) { var dd = Math.abs(X(p.x) - mx); if (dd < bd) { bd = dd; b = p; } });
      hv.setAttribute('x1', X(b.x)); hv.setAttribute('x2', X(b.x)); hv.setAttribute('opacity', 0.5);
      dot.setAttribute('cx', X(b.x)); dot.setAttribute('cy', Y(b.y)); dot.setAttribute('opacity', 1);
      T.show(X(b.x) * r.width / W, Y(b.y) * r.height / H, o.fmt(b));
    };
    hit.addEventListener('pointermove', mv); hit.addEventListener('pointerdown', mv);
    hit.addEventListener('pointerleave', function () { T.hide(); hv.setAttribute('opacity', 0); dot.setAttribute('opacity', 0); });
    if (S.seen[svgId]) { pth.style.transition = 'none'; pth.style.strokeDashoffset = '0'; }
  }
  function tOf(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); }
  function rollPts(W) {
    var P = S.M.items, o = [];
    for (var i = W - 1; i < P.length; i++) { var w = P.slice(i - W + 1, i + 1); o.push({ x: tOf(P[i].date), y: r1(rateOf(w)), a: md(P[i - W + 1].date), b: md(P[i].date) }); }
    return o;
  }
  function rollHead(pts) {
    var H = $('rollH');
    if (!H || !pts.length) return;
    var Y = S.M.year, h1 = pts.filter(function (p) { return p.x < Date.UTC(Y, 6, 1); }), h2 = pts.filter(function (p) { return p.x >= Date.UTC(Y, 6, 1); });
    var mn = function (a) { return Math.round(Math.min.apply(null, a.map(function (p) { return p.y; }))); };
    if (h1.length >= 5 && h2.length >= 5 && mn(h2) > mn(h1)) H.textContent = '하반기에는 정답률이 크게 떨어진 시기가 없었습니다';
    else if (h1.length >= 5 && h2.length >= 5) H.textContent = '하반기 가장 낮을 때 ' + mn(h2) + '% — 흔들린 구간을 다음에 잡습니다';
    else H.textContent = '최근 지문 ' + S.win + '개의 정답률은 ' + Math.round(pts[pts.length - 1].y) + '%입니다';
  }

  /* ---------- 영역 지도 ---------- */
  function areaScale() {
    var vs = [];
    S.M.cards.forEach(function (c) { c.area.q.forEach(function (q, i) { if (i <= S.M.R && q.v != null) vs.push(q.v); }); vs.push(c.area.y); });
    var lo = Math.max(0, Math.floor((Math.min.apply(null, vs) - 5) / 10) * 10), hi = Math.min(100, Math.ceil((Math.max.apply(null, vs) + 3) / 10) * 10);
    if (hi - lo < 20) lo = Math.max(0, hi - 20);
    return { lo: lo, hi: hi };
  }
  function dumb() {
    var M = S.M, box = $('am');
    if (!box) return;
    var sc = areaScale(), pu = col('--pu'), red = col('--red'), mu = col('--mute'), ink = col('--ink'), bg = col('--bg'), avg = M.acc, R = M.R;
    box.innerHTML = M.cards.map(function (c) {
      var W = 460, H = 190, L = 26, Rm = 26, T0 = 26, B = 26, mn = sc.lo, mx = sc.hi, nq = R + 1;
      var X = function (i) { return nq <= 1 ? W / 2 : L + (W - L - Rm) * i / (nq - 1); }, Y = function (v) { return T0 + (H - T0 - B) * (1 - (Math.max(mn, Math.min(mx, v)) - mn) / (mx - mn)); };
      var clr = c.dn ? red : pu, q = c.area.q.slice(0, nq), g = '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">';
      c.area.m.forEach(function (x, m) { if (x.v == null || Math.floor(m / 3) > R) return; var xm = nq <= 1 ? W / 2 + (m % 3 - 1) * 60 : L + (W - L - Rm) * ((m - 1) / 3) / (nq - 1); g += '<circle cx="' + xm + '" cy="' + Y(x.v) + '" r="3" fill="' + mu + '" opacity=".35"></circle>'; });
      g += '<line x1="' + L + '" x2="' + (W - Rm) + '" y1="' + Y(avg) + '" y2="' + Y(avg) + '" stroke="' + mu + '" stroke-dasharray="3 4" opacity=".7"/>';
      var segs = [], cur = '';
      q.forEach(function (x, i) { if (x.v == null) { if (cur) segs.push(cur); cur = ''; return; } cur += (cur ? 'L' : 'M') + X(i) + ' ' + Y(x.v); });
      if (cur) segs.push(cur);
      segs.forEach(function (d) { g += '<path d="' + d + '" fill="none" stroke="' + clr + '" stroke-width="3.5" stroke-linejoin="round" class="draw" style="--len:2000"/>'; });
      q.forEach(function (x, i) {
        g += '<text x="' + X(i) + '" y="' + (H - 2) + '" text-anchor="middle" font-size="13" fill="' + mu + '">' + QL[i] + '</text>';
        if (x.v == null) return;
        var last = i === R;
        g += '<circle cx="' + X(i) + '" cy="' + Y(x.v) + '" r="' + (last ? 7 : 5) + '" fill="' + (last ? clr : bg) + '" stroke="' + clr + '" stroke-width="2"/><text x="' + X(i) + '" y="' + (Y(x.v) - 14) + '" text-anchor="middle" font-size="16" font-weight="' + (last ? 800 : 600) + '" fill="' + (last ? ink : mu) + '">' + x.v + '</text>';
      });
      g += '</svg>';
      var dl = c.d == null ? '' : '<small class="' + (c.dn ? 'down' : c.d > 0 ? 'up' : '') + '"' + (!c.dn && c.d <= 0 ? ' style="color:var(--mute)"' : '') + '>' + (c.d > 0 ? '▲' : c.d < 0 ? '▼' : '–') + ' ' + Math.abs(c.d) + '%p</small>';
      return '<div class="amc' + (c.dn ? ' dn' : '') + '" data-a="' + esc(c.k) + '" role="button" tabindex="0" aria-label="' + esc(c.a) + ' 달별 정답률 보기"><h4>' + esc(c.a) + '</h4><div class="v num"><span class="cu">' + c.v + '</span>%' + dl + '</div><div class="n">' + QL[R] + ' 정답률 · 지문 ' + c.n + '개 &nbsp;|&nbsp; 전체 평균 ' + c.area.y + '%</div>' + g + '</div>';
    }).join('') + (R > 0 ? (function () {
      var w = M.cards.filter(function (c) { return c.d != null; }), up = w.filter(function (c) { return c.up; }).length, dn = w.filter(function (c) { return c.dn; }).length, fl = w.length - up - dn;
      return w.length ? '<div class="amc sum"><h4>한눈에</h4><div class="n" style="margin:4px 0 10px">' + QL[R - 1] + ' → ' + QL[R] + ' (5%p 이상 변화)</div><div class="v num" style="font-size:20px"><span class="up">▲ 오름 ' + up + '</span></div><div class="v num" style="font-size:20px"><span style="color:var(--mute)">– 비슷 ' + fl + '</span></div><div class="v num" style="font-size:20px"><span class="down">▼ 내림 ' + dn + '</span></div></div>' : '';
    })() : '');
  }
  function radar() {
    var M = S.M, s = $('radar');
    if (s) {
      var A = M.cards, W = 440, H = 380, cx = W / 2, cy = H / 2 + 6, Rr = 140, sc = areaScale(), mn = sc.lo, mx = sc.hi, n = A.length;
      var ang = function (i) { return -Math.PI / 2 + i * 2 * Math.PI / n; }, pt = function (i, v) { var r = Rr * (Math.max(mn, Math.min(mx, v)) - mn) / (mx - mn); return [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))]; };
      var mu = col('--mute'), ln = col('--line'), pu = col('--pu'), gr = col('--grey'), ink = col('--ink'), red = col('--red'), h = '';
      var fz = (s.clientWidth || 440) < 400 ? 1.45 : 1;     /* 휴대폰 — 그림이 작아지는 만큼 글자를 키움 */
      for (var v = mn; v <= mx; v += 10) { h += '<polygon points="' + A.map(function (_, i) { return pt(i, v).join(','); }).join(' ') + '" fill="none" stroke="' + ln + '"/>'; var p0 = pt(0, v); h += '<text x="' + (p0[0] + 4) + '" y="' + (p0[1] + 4) + '" font-size="10" fill="' + mu + '">' + v + '</text>'; }
      A.forEach(function (_, i) { var p = pt(i, mx); h += '<line x1="' + cx + '" y1="' + cy + '" x2="' + p[0] + '" y2="' + p[1] + '" stroke="' + ln + '"/>'; });
      h += '<polygon points="' + A.map(function (c, i) { return pt(i, c.area.y).join(','); }).join(' ') + '" fill="' + gr + '" fill-opacity=".28" stroke="' + gr + '" stroke-width="2" class="rg" style="transform-origin:' + cx + 'px ' + cy + 'px"/>';
      h += '<polygon points="' + A.map(function (c, i) { return pt(i, c.v).join(','); }).join(' ') + '" fill="' + pu + '" fill-opacity=".18" stroke="' + pu + '" stroke-width="2.5" stroke-linejoin="round" class="rg rg2" style="transform-origin:' + cx + 'px ' + cy + 'px"/>';
      A.forEach(function (c, i) {
        var p = pt(i, c.v), lp = [cx + (Rr + 30) * Math.cos(ang(i)), cy + (Rr + 26) * Math.sin(ang(i))], anc = Math.abs(Math.cos(ang(i))) < 0.2 ? 'middle' : Math.cos(ang(i)) > 0 ? 'start' : 'end';
        h += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4.5" fill="' + pu + '" stroke="' + col('--bg') + '" stroke-width="2" class="rg rg2" style="transform-origin:' + cx + 'px ' + cy + 'px"/>';
        h += '<text x="' + lp[0] + '" y="' + lp[1] + '" text-anchor="' + anc + '" font-size="' + 14 * fz + '" font-weight="800" fill="' + ink + '">' + esc(c.a) + '</text><text x="' + lp[0] + '" y="' + (lp[1] + 16 * fz) + '" text-anchor="' + anc + '" font-size="' + 12 * fz + '" font-weight="700" fill="' + (c.dn ? red : pu) + '"><tspan class="cu">' + c.v + '</tspan>% <tspan fill="' + mu + '" font-weight="500">· 평균 ' + c.area.y + '%</tspan></text>';
      });
      s.setAttribute('viewBox', '-70 -10 ' + (W + 140) + ' ' + (H + 30));
      s.innerHTML = h;
    }
    var st = $('stats');
    if (!st) return;
    var ST = [['꾸준함', M.rate, '평일 과제 낸 비율']];
    if (M.total) ST.push(['정시', M.onTime, '정시 제출 비율']);
    /* 20261219l — 어휘 = 어휘 그래프와 같은 값(최근 석 달 평균 맞힌 개수 ÷ 문항 수) */
    var vOn = M.voc.length >= 4 && M.vocRate != null;
    if (vOn) ST.push(['어휘', M.vocRate, '최근 석 달 평균 ' + M.vocR + '개 / ' + M.vocT + '문항']);
    if (M.read != null) ST.push(['독서', M.read, '전체 정답률']);
    if (M.lit != null) ST.push(['문학', M.lit, '전체 정답률']);
    st.innerHTML = ST.map(function (x) { return '<div title="' + x[2] + '"><b>' + x[0] + '</b><i><em style="width:' + x[1] + '%"></em></i><span><span class="cu">' + x[1] + '</span>%</span></div>'; }).join('') +
      '<p class="note" style="margin:4px 0 0">꾸준함 · 정시' + (vOn ? ' · 어휘' : '') + '는 100%에 가까울수록, 독서 · 문학은 정답률이 높을수록 좋습니다.</p>';
  }
  function addMonths(d, n) { var x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); }
  function drill(k) {
    var box = $('drill');
    if (!box) return;
    if (box.dataset.a === k && box.classList.contains('on')) { box.classList.remove('on'); box.dataset.a = ''; return; }
    var c = S.M.cards.filter(function (x) { return x.k === k; })[0];
    if (!c) return;
    box.dataset.a = k;
    var A = c.area, ms = A.m;
    box.innerHTML = '<h4>' + esc(A.a) + ' · 달별 정답률</h4><p>지문 ' + A.n + '개 · ' + A.qn + '문항 · 만점 지문 ' + A.full + '개' + (A.low ? ' · 가장 낮았던 날 ' + md(A.low.date) + ' (' + A.low.r + '%)' : '') + '</p>' +
      '<div class="mb">' + ms.map(function (m) { return '<div class="' + (m.v == null ? 'z' : '') + '" style="height:' + (m.v == null ? 2 : Math.max(4, (m.v - 40) / 60 * 100)) + '%">' + (m.v == null ? '' : '<span>' + m.v + '</span>') + '</div>'; }).join('') + '</div>' +
      '<div class="ml">' + ms.map(function (_, i) { return '<span>' + (i + 1) + '월</span>'; }).join('') + '</div>';
    box.classList.add('on');
  }

  /* ---------- 사진 (보이는 것만 서명 주소 · 40장씩) ---------- */
  function signDefault(code, ids) {
    var C = global.CONFIG && global.CONFIG.supabase;
    if (!C) return Promise.resolve([]);
    return fetch(C.url + '/functions/v1/sub-view', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.key }, body: JSON.stringify({ action: 'deep', code: code, ids: ids }) })
      .then(function (r) { return r.json(); }).then(function (d) { return d && d.ok && Array.isArray(d.files) ? d.files : []; }, function () { return []; });
  }
  function okThumb(u) { return /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/sign\//.test(String(u || '')) ? String(u) : ''; }
  function okOpen(u) { return /^https:\/\/(www\.)?marathonstudy\.com\//.test(String(u || '')) ? String(u) : ''; }
  function want(id) {
    if (!S || S.img[id] !== undefined || S.q.indexOf(id) >= 0) return;
    S.q.push(id);
    if (!S.qt) S.qt = setTimeout(flush, 200);
  }
  function flush() {
    if (!S) return;
    S.qt = 0;
    var ids = S.q.splice(0, 40), my = S;
    if (!ids.length) return;
    ids.forEach(function (id) { my.img[id] = null; });
    my.sign(my.code, ids).then(function (fs) {
      if (S !== my) return;
      var got = {};
      (fs || []).forEach(function (f) { if (f && f.id != null) got[f.id] = { thumb: okThumb(f.thumb), open: okOpen(f.open), big: okThumb(f.big) || okOpen(f.big) || okOpen(f.open) }; });
      ids.forEach(function (id) { my.img[id] = got[id] && got[id].thumb ? got[id] : false; paintImg(id); });
      if (S.q.length) S.qt = setTimeout(flush, 200);
    });
  }
  function paintImg(id) {
    var g = S.img[id];
    S.root.querySelectorAll('[data-dp-ph="' + id + '"],[data-dp-tile="' + id + '"] .im').forEach(function (x) {
      if (g === false) { var ph = x.closest('.bc'); if (ph && x.matches('.ph')) ph.hidden = true; else x.textContent = '사진 없음'; return; }
      if (!g || x.querySelector('img')) return;
      x.textContent = '';
      /* 순간 포착은 큰 사진(보정본 · 없으면 원본) — 미리보기를 먼저 보이고 큰 사진이 오면 바꿈 · 갤러리는 미리보기 그대로 */
      var im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.src = g.thumb;
      im.onerror = function () { x.textContent = '사진 없음'; };
      x.appendChild(im);
      if (x.matches('.ph') && g.big && g.big !== g.thumb) { var bi = new Image(); bi.decoding = 'async'; bi.onload = function () { im.src = g.big; }; bi.src = g.big; }
    });
    /* 순간 포착 사진이 모두 없으면 그 칸을 숨김 */
    var mo = S.root.querySelector('.moments');
    if (mo && !mo.querySelector('.bc:not([hidden])')) mo.hidden = true;
  }
  /* 크게 보기 (20261219m) — 큰 사진(보정본 · 없으면 앱 원본) · 미리보기를 먼저 보이고 큰 사진이 오면 바꿈 · 확대(＋ · 휠 · 두 번 누르기 · 두 손가락) · 끌어서 이동 */
  function lightbox(id) {
    var g = S.img[id];
    if (!g) return;
    closeLb();
    var lb = document.createElement('div');
    lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-label', '필기 크게 보기');
    lb.innerHTML = '<div class="lbv"><img alt="필기 사진" draggable="false" src="' + esc(g.thumb) + '"></div><div class="lbb"><button type="button" data-dp-z="-1" aria-label="작게">－</button><button type="button" data-dp-z="0">맞춤</button><button type="button" data-dp-z="1" aria-label="크게">＋</button>' +
      (g.open ? '<a href="' + esc(g.open) + '" target="_blank" rel="noopener">앱에서 원본 보기 ↗</a>' : '') + '<button type="button" data-dp-lbx>닫기</button></div>';
    var v = lb.querySelector('.lbv'), im = v.querySelector('img'), Z = { s: 1, x: 0, y: 0 }, pts = {}, d0 = 0, s0 = 1, last = 0;
    var put = function () { Z.s = Math.max(1, Math.min(6, Z.s)); if (Z.s === 1) { Z.x = 0; Z.y = 0; } im.style.transform = 'translate(' + Z.x + 'px,' + Z.y + 'px) scale(' + Z.s + ')'; v.classList.toggle('zm', Z.s > 1); };
    var zoom = function (k, cx, cy) {
      var r = v.getBoundingClientRect(), px = (cx == null ? r.width / 2 : cx - r.left) - r.width / 2, py = (cy == null ? r.height / 2 : cy - r.top) - r.height / 2, s1 = Math.max(1, Math.min(6, Z.s * k));
      Z.x = px - (px - Z.x) * s1 / Z.s; Z.y = py - (py - Z.y) * s1 / Z.s; Z.s = s1; put();
    };
    if (g.big && g.big !== g.thumb) { var bi = new Image(); bi.decoding = 'async'; bi.onload = function () { if (S && S.lb === lb) im.src = g.big; }; bi.src = g.big; }
    v.addEventListener('wheel', function (e) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY); }, { passive: false });
    v.addEventListener('dblclick', function (e) { if (Z.s > 1) { Z.s = 1; put(); } else zoom(2.5, e.clientX, e.clientY); });
    v.addEventListener('pointerdown', function (e) { pts[e.pointerId] = { x: e.clientX, y: e.clientY }; try { v.setPointerCapture(e.pointerId); } catch (er) { /* 없음 */ } var k = Object.keys(pts); if (k.length === 2) { d0 = Math.hypot(pts[k[0]].x - pts[k[1]].x, pts[k[0]].y - pts[k[1]].y); s0 = Z.s; } });
    v.addEventListener('pointermove', function (e) {
      var p = pts[e.pointerId]; if (!p) return;
      var k = Object.keys(pts);
      if (k.length === 2) { pts[e.pointerId] = { x: e.clientX, y: e.clientY }; var d = Math.hypot(pts[k[0]].x - pts[k[1]].x, pts[k[0]].y - pts[k[1]].y); if (d0 > 0) { Z.s = s0 * d / d0; put(); } return; }
      if (Z.s > 1) { Z.x += e.clientX - p.x; Z.y += e.clientY - p.y; put(); }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    });
    var up = function (e) { delete pts[e.pointerId]; var t = Date.now(); if (e.pointerType === 'touch' && !Object.keys(pts).length && t - last < 300) { if (Z.s > 1) { Z.s = 1; put(); } else zoom(2.5, e.clientX, e.clientY); } last = t; };
    v.addEventListener('pointerup', up); v.addEventListener('pointercancel', function (e) { delete pts[e.pointerId]; });
    lb.addEventListener('click', function (e) {
      var z = e.target.closest('[data-dp-z]');
      if (z) { var k = +z.getAttribute('data-dp-z'); if (k === 0) { Z.s = 1; put(); } else zoom(k > 0 ? 1.5 : 1 / 1.5); return; }
      if (e.target === lb || e.target.closest('[data-dp-lbx]')) closeLb();
    });
    S.root.appendChild(lb); S.lb = lb;
    var b = lb.querySelector('[data-dp-lbx]'); if (b) b.focus();
  }
  function closeLb() { if (S && S.lb) { S.lb.remove(); S.lb = null; } }
  /* 사진 칸이 화면 가까이 오면 그때 서명 주소를 받음(갤러리 · 질문 카드 · 새로운 소식 공통) */
  function observeTiles(box) {
    if (!box) return;
    var ts = box.querySelectorAll('[data-dp-tile]');
    if (!('IntersectionObserver' in global)) { [].slice.call(ts, 0, 40).forEach(function (t) { want(+t.getAttribute('data-dp-tile')); }); return; }
    if (!S.tio) S.tio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) want(+e.target.getAttribute('data-dp-tile')); }); }, { rootMargin: '400px 400px 400px 400px' });
    ts.forEach(function (t) { S.tio.observe(t); });
  }
  /* 천천히 흐르기 — 기억에 남는 필기 · 질문 · 한 줄 (20261219n)
     마우스를 올리면 멈춤 · 빼면 다시 · 마우스가 화면 밖으로 나가거나 창이 바뀌면 바로 · 올려 둔 채 6초 가만있어도 다시(멈춘 채 굳지 않게)
     손가락으로 누르고 있는 동안 멈춤 · 화면 밖 · 다른 탭이면 쉼 · 움직임 줄이기면 흐르지 않음 */
  var FLOWS = [['strip', 'track2', 0.35], ['qstrip', 'qtrack', 0.3], ['dstrip', 'dtrack', 0.3]], IDLE_MS = 6000;
  function fxOf(id) { if (!S.fx[id]) S.fx[id] = { x: 0, vis: true, hold: false, hov: false, mv: 0 }; return S.fx[id]; }
  function flowFree() { if (S) Object.keys(S.fx).forEach(function (k) { S.fx[k].hov = false; S.fx[k].hold = false; }); }
  function paused(f) { return f.hold || (f.hov && Date.now() - f.mv < IDLE_MS); }
  function bindFlows() {
    FLOWS.forEach(function (fl) {
      var st = $(fl[0]);
      if (!st) return;
      var f = fxOf(fl[0]);
      st.addEventListener('mouseenter', function () { f.hov = true; f.mv = Date.now(); });
      st.addEventListener('mousemove', function () { f.hov = true; f.mv = Date.now(); });
      st.addEventListener('mouseleave', function () { f.hov = false; });
    });
  }
  function galLoop() {
    cancelAnimationFrame(S.raf);
    if (RM()) return;
    var my = S;
    var step = function () {
      if (S !== my) return;
      S.raf = requestAnimationFrame(step);
      if (document.hidden) return;
      FLOWS.forEach(function (fl) {
        var st = $(fl[0]), tr = $(fl[1]);
        if (!st || !tr) return;
        var f = fxOf(fl[0]);
        if (!f.vis || paused(f)) return;
        var max = tr.scrollWidth - st.clientWidth;
        if (max <= 0) { if (f.x) { f.x = 0; tr.style.transform = 'translateX(0)'; } return; }
        f.x -= fl[2];
        if (-f.x > max) f.x = 0;
        tr.style.transform = 'translateX(' + f.x + 'px)';
      });
    };
    step();
  }

  /* ---------- 움직임 ---------- */
  function countUp(b) {
    var n = b.firstChild;
    if (!n || n.nodeType !== 3) return;
    if (!b.dataset.end) { var m = /^([\d.,]+)(.*)$/.exec(n.nodeValue); if (!m) return; b.dataset.end = m[1]; b.dataset.sfx = m[2]; }
    var raw = b.dataset.end, sfx = b.dataset.sfx || '', end = parseFloat(raw.replace(/,/g, '')), dec = (raw.split('.')[1] || '').length, cm = raw.indexOf(',') >= 0, t0 = performance.now();
    var f = function (v) { var x = v.toFixed(dec); return (cm ? Number(x).toLocaleString('en-US', { minimumFractionDigits: dec }) : x) + sfx; };
    var st = Math.min(1, end), dur = 1800 + Math.min(900, end * 3);
    var tick = function (t) {
      var p = Math.min(1, (t - t0) / dur), e = p < 0.85 ? p / 0.85 * 0.97 : 0.97 + (p - 0.85) / 0.15 * 0.03, v = st + (end - st) * (1 - Math.pow(1 - e, 1.6));
      n.nodeValue = f(dec ? v : Math.floor(v));
      if (p < 1) requestAnimationFrame(tick); else n.nodeValue = raw + sfx;
    };
    requestAnimationFrame(tick);
  }
  function grow(z) { z.classList.add('g0'); z.getBoundingClientRect(); z.classList.remove('g0'); }
  function redraw(root) { root.querySelectorAll('.draw').forEach(function (p) { p.style.transition = 'none'; p.style.strokeDashoffset = 'var(--len)'; p.getBoundingClientRect(); p.style.transition = ''; p.style.strokeDashoffset = ''; }); }
  /* 처방 글자 — 처음 한 번만 적혀나감(자리는 그대로) */
  function typeIn(els, cps) {
    cps = cps || 70;
    var prep = [].slice.call(els).map(function (e) {
      var nodes = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      e._tw = e.innerHTML;
      while (w.nextNode()) nodes.push(w.currentNode);
      return { el: e, parts: nodes.map(function (t) { var full = t.nodeValue, r = document.createElement('span'); r.className = 'twr'; r.textContent = full; t.nodeValue = ''; t.parentNode.insertBefore(r, t.nextSibling); return { t: t, r: r, full: full, i: 0 }; }) };
    });
    var k = 0;
    var next = function () {
      var o = prep[k++];
      if (!o) return;
      var parts = o.parts, pi = 0, done = 0, t0 = performance.now(), tot = parts.reduce(function (a, p) { return a + p.full.length; }, 0);
      var step = function (t) {
        if (!o.el.isConnected) return;
        var wantN = Math.min(tot, Math.floor((t - t0) / 1000 * cps));
        while (done < wantN && pi < parts.length) { var p = parts[pi]; p.i++; done++; p.t.nodeValue = p.full.slice(0, p.i); p.r.textContent = p.full.slice(p.i); if (p.i >= p.full.length) { p.r.remove(); pi++; } }
        if (done < tot) requestAnimationFrame(step); else { o.el.innerHTML = o.el._tw; next(); }
      };
      requestAnimationFrame(step);
    };
    next();
  }
  function motion() {
    var root = S.root, rm = RM(), my = S;
    var secs = root.querySelectorAll('.sec');
    if (rm || !('IntersectionObserver' in global)) { secs.forEach(function (x) { x.classList.add('in'); }); root.querySelectorAll('.kpi,.vz').forEach(function (x) { x.classList.add('in'); }); return; }
    root.querySelectorAll('.kpi b.num').forEach(countUp);
    root.querySelectorAll('.kc .draw').forEach(function (p) { p.closest('svg').parentElement.classList.add('in'); });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); S.seen[e.target.getAttribute('data-z')] = 1; grow(e.target); e.target.querySelectorAll('.cu').forEach(countUp); io.unobserve(e.target); } });
    }, { threshold: 0.15 });
    secs.forEach(function (x) { io.observe(x); });
    S.obs.push(io);
    var rx = root.querySelector('section.rx');
    if (rx) {
      var ro = new IntersectionObserver(function (es) {
        if (!es[0].isIntersecting) return;
        ro.disconnect(); grow(rx); rx.querySelectorAll('.ev.num').forEach(countUp);
        rx.querySelectorAll('.rxc').forEach(function (c) { typeIn(c.querySelectorAll('h3,p,li b,li span')); });
      }, { threshold: 0.12 });
      ro.observe(rx); S.obs.push(ro);
    }
    var cal = $('dpCalBox');
    if (cal) {
      var co = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { co.disconnect(); setTimeout(replay, 300); } }, { threshold: 0.2 });
      co.observe(cal); S.obs.push(co);
    }
    FLOWS.forEach(function (fl) { var st = $(fl[0]); if (!st) return; var go = new IntersectionObserver(function (es) { if (S === my) fxOf(fl[0]).vis = es[0].isIntersecting; }); go.observe(st); S.obs.push(go); });
    /* 10초마다 화면에 보이는 구역 하나씩 다시 — 스크롤 중 · 다른 탭이면 쉼 · 처방 글자는 다시 적지 않음 */
    var zones = function () { return [$('dpKpi'), cal].concat([].slice.call(root.querySelectorAll('.sec')), [rx]).filter(Boolean); };
    var seen = function (z) { var r = z.getBoundingClientRect(), vh = global.innerHeight, ov = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)); return ov >= Math.min(r.height * 0.35, vh * 0.45); };
    var k = 0;
    S.timers.push(setInterval(function () {
      if (S !== my || RM() || document.hidden || Date.now() - S.lastScroll < 2500) return;
      var on = zones().filter(seen);
      if (!on.length) return;
      var z = on[k++ % on.length];
      if (z === cal) { replay(); return; }
      redraw(z); grow(z);
      z.querySelectorAll('.kc b.num,.big.num,.ev.num,.v.num .cu,.cu').forEach(countUp);
      z.querySelectorAll('.ms-b').forEach(function (m) { m.style.animation = 'none'; m.getBoundingClientRect(); m.style.animation = ''; });
    }, 10000));
  }

  /* ---------- 그리기 (처음 · 크기 바뀔 때) ---------- */
  /* ---------- 휴대폰 정리 (20261222c · 정밀 분석 7차 · 시안 v5) — 720px 이하에서만 · PC 는 그대로(칩 · 버튼 · 안내는 CSS 로 숨김 · 접힘은 휴대폰 CSS 에만)
     목차 칩(sticky · 지금 칸 보라 · 칩 줄이 그 칩을 가운데로) · 접기(정한 높이 + 220 보다 길 때만 · 그려진 뒤 한 번 · 늦은 사진 · 달력 뒤 한 번 더) · 영역 카드 옆으로 넘기기 */
  var MOB_Q = '(max-width:720px)';
  var MOB_FOLD = [['#dpNews', 640, '이번 주 소식 모두 보기'], ['#dpMoments', 520, '순간 포착 더 보기'], ['#dpGal', 560, '필기 갤러리 더 보기'],
                  ['#dpQa', 600, '쌤과 주고받은 기록 더 보기'], ['#dpDiary', 560, '성장 일기 더 보기'], ['#dpCalBox', 620, '1년 기록 더 보기']];
  function isMob() { return !!(global.matchMedia && matchMedia(MOB_Q).matches); }
  function mobTop() { var r = S.root, t = r.querySelector('.top'), n = r.querySelector('.mnav'); return (t ? t.offsetHeight : 0) + (n ? n.offsetHeight : 0); }
  function mobGo(el, smooth) {
    var r = S.root, y = el.getBoundingClientRect().top - r.getBoundingClientRect().top + r.scrollTop - mobTop() - 4;
    y = Math.max(0, Math.round(y));
    if (smooth && !RM() && r.scrollTo) { try { r.scrollTo({ top: y, behavior: 'smooth' }); return; } catch (e) { /* 아래로 */ } }
    r.scrollTop = y;
  }
  function mobFold(el, h, label) {
    if (!el || el.classList.contains('fold') || el.scrollHeight < h + 220) return 0;
    el.classList.add('fold'); el.style.setProperty('--fh', h + 'px');
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'foldbtn'; b.textContent = label + ' ▾'; b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', function () {
      var o = el.classList.toggle('open');
      b.textContent = o ? '접기 ▴' : label + ' ▾'; b.setAttribute('aria-expanded', o ? 'true' : 'false');
      if (!o) mobGo(el, false);
    });
    el.parentNode.insertBefore(b, el.nextSibling);
    return 1;
  }
  function mobFolds() {
    if (!S || !S.root || !isMob()) return 0;
    var r = S.root, n = 0;
    MOB_FOLD.forEach(function (x) { n += mobFold(r.querySelector(x[0]), x[1], x[2]); });
    [].forEach.call(r.querySelectorAll('#dpSecs > section.sec > .w'), function (w) { n += mobFold(w, 620, '자세히 보기'); });
    n += mobFold(r.querySelector('#dpRx section.rx > .w'), 1100, '솔루션 모두 보기');
    return n;
  }
  function mobNav() {
    var r = S.root, top = r.querySelector('.top');
    if (!top || r.querySelector('.mnav')) return;
    var full = function (id) { var e = $(id); return e && e.children.length ? e : null; };
    var items = [
      ['새 소식', function () { return full('dpNews'); }],
      ['사진', function () { return full('dpMoments') || full('dpGal'); }],
      ['쌤과 기록', function () { return full('dpQa'); }],
      ['1년 기록', function () { return $('dpCalBox'); }],
      ['분석', function () { return [].filter.call(r.querySelectorAll('#dpSecs > section.sec'), function (s) { return s.getAttribute('data-z') !== 'self'; })[0] || null; }],
      ['스스로 쓴 기록', function () { return r.querySelector('#dpSecs > section[data-z="self"]'); }],
      ['솔루션', function () { return r.querySelector('#dpRx section.rx'); }]
    ].filter(function (x) { return x[1](); });
    if (!items.length) return;
    var nav = document.createElement('nav');
    nav.className = 'mnav'; nav.setAttribute('aria-label', nameOf(S && S.o) + ' 목차');
    nav.style.top = top.offsetHeight + 'px';
    items.forEach(function (x) {
      var a = document.createElement('a');
      a.href = '#'; a.textContent = x[0]; a._el = x[1];
      a.addEventListener('click', function (e) { e.preventDefault(); var el = x[1](); if (el) mobGo(el, true); });
      nav.appendChild(a);
    });
    top.parentNode.insertBefore(nav, top.nextSibling);
    var as = [].slice.call(nav.children), raf = 0, my = S;
    var spy = function () {
      raf = 0;
      if (S !== my) return;
      var lim = r.getBoundingClientRect().top + mobTop() + 60, cur = null;
      as.forEach(function (a) { var el = a._el(); if (el && el.getBoundingClientRect().top < lim) cur = a; });
      as.forEach(function (a) { a.classList.toggle('on', a === cur); });
      nav.scrollLeft = cur ? cur.offsetLeft - nav.clientWidth / 2 + cur.offsetWidth / 2 : 0;
    };
    r.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(spy); }, { passive: true });
    spy();
  }
  function mobSwipe() {
    var r = S.root, am = r.querySelector('#am'), ch = am && am.parentNode;
    if (!am || !ch || r.querySelector('.swipe') || !am.querySelector('.amc')) return;
    var p = document.createElement('p');
    p.className = 'swipe'; p.textContent = '← 옆으로 넘겨 다른 영역 보기';
    ch.parentNode.insertBefore(p, ch);
  }
  function mobTidy() {
    if (!S || !S.root) return;
    var my = S;
    var go = function () {
      if (S !== my || S.mobDone || !isMob()) return;
      S.mobDone = true;
      mobNav(); mobSwipe();
      S.timers.push(setTimeout(function () { if (S === my) mobFolds(); }, 400));     /* 그래프 · 사진이 그려진 뒤 */
      S.timers.push(setTimeout(function () { if (S === my) mobFolds(); }, 2200));    /* 늦게 그려지는 사진 · 달력 · 처방 다시 그림 뒤 한 번 더 */
    };
    go();
    if (!S.mobDone && global.matchMedia) {   /* PC 로 연 뒤 휴대폰 폭이 되면 그때 한 번 */
      var mq = matchMedia(MOB_Q), fn = function () { if (mq.matches) go(); };
      if (mq.addEventListener) { mq.addEventListener('change', fn); S.mq2 = [mq, fn]; }
    }
  }
  function drawAll() {
    if (!S || !S.M) return;
    var M = S.M;
    if ($('calSvg')) { drawCal(); drawCourse(); }
    if ($('vocSvg')) {
      var T = M.vocT || M.voc[0].t, mx = Math.max(T, M.voc.reduce(function (s, v) { return Math.max(s, v.c); }, 0)), step = mx <= 10 ? 2 : mx <= 30 ? 5 : 10;
      var lo = Math.max(0, Math.floor((Math.min.apply(null, M.voc.map(function (v) { return v.c; })) - step) / step) * step), yt = [];
      for (var y = lo; y <= mx; y += step) yt.push(y);
      line('vocSvg', M.voc.map(function (v) { return { x: tOf(v.date), y: v.c, d: v.date, t: v.t }; }), { min: lo, max: mx, yt: yt, ytitle: '맞힌 개수 (' + T + '문항 중) · 가로: 날짜', dots: true, fmt: function (p) { return md(p.d) + ' 어휘 테스트 · <b>' + p.y + '</b>/' + p.t; } });
    }
    if ($('rollSvg')) {
      var pts = rollPts(S.win), mn = pts.length ? Math.min.apply(null, pts.map(function (p) { return p.y; })) : 50, lo2 = Math.max(0, Math.min(50, Math.floor((mn - 5) / 10) * 10)), yt2 = [];
      for (var y2 = lo2; y2 <= 100; y2 += 10) yt2.push(y2);
      line('rollSvg', pts, { min: lo2, max: 100, yt: yt2, ref: M.acc, ytitle: '정답률(%) · 가로: 날짜', fmt: function (p) { return p.a + '~' + p.b + ' 지문 ' + S.win + '개 · <b>' + p.y + '%</b>'; } });
      rollHead(pts);
    }
    if ($('am')) { dumb(); radar(); }
  }

  /* ============================================================
     열기 · 닫기
     ============================================================ */
  var FAIL = { fail: 1 }, CALL_MS = 8000;
  function LATER(what) { return '<section class="sec"><div class="w"><p class="empty dp-later">' + what + josa(what, '을', '를') + ' 지금 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p></div></section>'; }
  function open(o) {
    close(true);
    o = o || {};
    var root = document.createElement('div');
    root.className = 'dp'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', nameOf(o));
    root.innerHTML = '<header class="top"><div class="w"><div class="brand">마라톤국어 러닝노트 · <b>' + esc(nameOf(o)) + '</b></div><button type="button" class="dp-x" data-dp-close>✕ 닫기</button></div></header><div class="w wait">기록을 모으는 중입니다…</div>';
    document.body.appendChild(root);
    document.documentElement.classList.add('dp-lock');
    S = { root: root, o: o, code: o.code || '', sign: o.sign || signDefault, img: {}, q: [], qt: 0, timers: [], obs: [], raf: 0, playing: 0, seen: {}, lastScroll: 0, fx: {}, win: 20, role: 'parent', shared: {},
          active: null, rec: { read: 12, lit: 7 }, ls: { g: { f: 'a', m: null, more: {} }, q: { f: 'q', m: null, more: {} }, d: { f: 'a', m: null, more: {} } } };
    var my = S;
    root.addEventListener('scroll', function () { my.lastScroll = Date.now(); }, { passive: true });
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', function (e) { var a = e.target.closest && e.target.closest('.amc[data-a]'); if (a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); a.click(); } });
    root.addEventListener('pointerdown', function (e) { var st = e.target.closest && e.target.closest('.strip'); if (st && st.id && S === my && e.pointerType !== 'mouse') fxOf(st.id).hold = true; });
    var unhold = function () { if (S === my) Object.keys(my.fx).forEach(function (k) { my.fx[k].hold = false; }); };
    root.addEventListener('pointerup', unhold);
    root.addEventListener('pointercancel', unhold);
    root.addEventListener('change', onChange);
    /* 마우스가 화면 밖으로 · 창이 바뀌면 바로 다시 흐름 */
    S.onOut = function (e) { if (!e.relatedTarget && S === my) flowFree(); };
    S.onBlur = function () { if (S === my) flowFree(); };
    document.addEventListener('mouseout', S.onOut);
    global.addEventListener('blur', S.onBlur);
    S.onKey = function (e) { if (e.key === 'Escape') { if (my.lb) closeLb(); else close(); } };
    document.addEventListener('keydown', S.onKey);
    var x = root.querySelector('[data-dp-close]'); if (x) x.focus();
    var today = o.today || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), Y = +o.year || +today.slice(0, 4);
    /* 주소에 주차(?w=2026-W51)가 있으면 그 주 소식 */
    var wk = o.week;
    if (wk == null) { try { wk = new URLSearchParams(global.location.search).get('w'); } catch (e) { wk = null; } }
    S.week = weekMon(wk);
    var pd = Promise.resolve().then(function () { return o.data ? o.data() : null; }).catch(function () { return null; });
    /* 20261219l — 사진 · 장면(hub_deep_photos)과 전체 속 위치(hub_deep_peer)를 따로 부름 · 하나가 실패해도 나머지는 그대로 · 실패 = FAIL(그 칸만 「잠시 뒤」) · null = 없음(숨김) */
    var call = function (fn) {
      if (!o.rpc) return Promise.resolve(null);
      return new Promise(function (ok) {
        var t = setTimeout(function () { ok(FAIL); }, CALL_MS);
        Promise.resolve().then(function () { return o.rpc(fn, { p_code: o.code, p_year: Y }); })
          .then(function (v) { clearTimeout(t); ok(v && typeof v === 'object' && v.ok === false ? FAIL : v); }, function () { clearTimeout(t); ok(FAIL); });
      });
    };
    /* 20261219m — 링크 종류(학생 · 학부모)와 학생이 켠 「부모님께 내 글도 보이기」 목록 · 실패하면 학부모 화면처럼(원문은 서버가 이미 거름) */
    var marks = !o.rpc ? Promise.resolve(null) : Promise.resolve().then(function () { return o.rpc('hub_deep_marks', { p_code: o.code }); }).catch(function () { return null; });
    /* 20261219n — 풀이 시간 권장값 · 수강 중 · 우수자로 뽑힌 주 · 지금 처방(8주 고정) */
    return Promise.all([pd, call('hub_deep_photos'), call('hub_deep_peer'), marks, call('hub_deep_more')]).then(function (r) {
      if (S !== my) return;
      var mk = r[3], more = r[4] && r[4] !== FAIL && r[4].ok ? r[4] : null;
      if (mk && mk.ok) { my.role = mk.role === 'student' ? 'student' : 'parent'; (Array.isArray(mk.shared) ? mk.shared : []).forEach(function (x) { my.shared[x] = 1; }); }
      if (more) {
        my.active = more.active === true ? true : more.active === false ? false : null;
        var c = more.cfg || {};
        if (+c.read > 0 && +c.read <= 60) my.rec.read = +c.read;
        if (+c.lit > 0 && +c.lit <= 60) my.rec.lit = +c.lit;
        my.kings = Array.isArray(more.kings) ? more.kings : [];
        my.rxSaved = more.rx || null;
      }
      render(r[0], { ph: r[1], pr: r[2] }, today, Y);
    });
  }
  /* 미수강 — 숫자는 마지막으로 낸 날까지 */
  function lastDay(data, Y, today) {
    var by = calBy(data || {}), a = Y + '-01-01', last = '';
    Object.keys(by).forEach(function (d) { if (d >= a && d <= today && (by[d] === 'onTime' || by[d] === 'late') && d > last) last = d; });
    return last;
  }
  function render(data, deep, today, Y) {
    var off = S.active === false, endDay = today;
    if (off) { var ld = lastDay(data, Y, today); if (ld) endDay = ld; }
    var M = compute(data, endDay, Y), name = S.o.name || '';
    /* 20261231b — 쌓은 문항 · 지문은 진짜 오늘까지(결산과 같음) · 수강 중이 아니면 다른 숫자는 마지막으로 낸 날까지(endDay)지만
       그날 뒤에 늦게 낸 과제(앞 강의 과제를 나중에 냄)가 문항 셈에서 빠지던 것 (낸 날 · 연속은 강의 날짜로 세어 같았음) */
    if (endDay !== today && global.YearSum && YearSum.work) M.work = YearSum.work(data, Y, today);
    S.M = M;
    if (!M.ok) { S.root.querySelector('.wait').textContent = '기록이 쌓이면 보여 드려요.'; return; }
    deep = deep || {};
    var phFail = deep.ph === FAIL, prFail = deep.pr === FAIL, peer = deep.pr && deep.pr.ok ? deep.pr : null;
    deep = deep.ph && deep.ph.ok ? deep.ph : null;
    var files = {};
    ((deep && deep.files) || []).forEach(function (f) { if (f && f.id != null && valid(f.day)) files[f.id] = f; });
    if (deep) deep.files = (deep.files || []).filter(function (f) { return f && f.id != null && valid(f.day); });
    var pr = null;
    if (peer && Array.isArray(peer.days)) {
      pr = { days: rank(M.total, peer.days), streak: rank(M.streak, peer.streak || []) };
      if (pr.days.N < 20) pr = null;
    }
    S.D = { deep: deep || { files: [] }, files: files, pr: pr };
    S.D.qa = qaCards(data, M, S.role);
    S.D.diary = diaryList(data, M);
    S.D.diaryAll = diaryList(data, M, true);
    S.D.days = diaryDays(data, M);
    S.D.scenes = pickScenes(M, S.D, S.D.qa, S.D.diary, S.role);
    S.D.solve = solveList(data, M);
    S.D.time = timeStats(S.D.solve, S.rec);
    S.D.hour = hourStats(data, M);
    S.D.care = careStats(data, M);
    try { S.D.self = selfStats(data, M, S.D.time, S.D.solve, S.rec); } catch (e) { S.D.self = null; }   /* 20261222b — 스스로 쓴 기록 분석(못 그려도 다른 칸은 그대로) */
    /* 오답정리 · 필기 점수 위치(같은 해 · 5번 이상 받은 학생 · 나 빼고) */
    var cpr = {};
    if (peer && S.D.care.wa && Array.isArray(peer.wa) && peer.wa.length >= 19) cpr.wa = rank(S.D.care.wa.v, peer.wa.map(Number));
    if (peer && S.D.care.tc && Array.isArray(peer.tc) && peer.tc.length >= 19) cpr.tc = rank(S.D.care.tc.v, peer.tc.map(Number));
    /* 처방 고정 — 저장된 처방이 8주 안이면 그대로 · 아니면 지금 계산한 처방을 저장(서버가 8주 규칙을 다시 지킴) */
    if (!rxFix(M, S.rxSaved, today) && M.rx.length && S.o.rpc && !S.o.noSave) {
      var picks = rxPicks(M), my = S;
      Promise.resolve().then(function () { return S.o.rpc('hub_deep_rx_set', { p_code: S.o.code, p_picks: picks }); }).then(function (r) {
        if (S !== my || !r || !r.ok || !r.kept) return;
        /* 그사이 다른 화면이 먼저 저장했으면 그 처방으로 다시 그림 */
        if (rxFix(M, { start: r.start, picks: r.picks }, today)) { var box = $('dpRx'); if (box) box.innerHTML = rxHtml(M, name); var h1 = S.root.querySelector('.hero h1'); if (h1) h1.textContent = headline(M, name, pr); }
      }, function () { /* 저장 못 해도 화면은 그대로 */ });
    }
    S.root.innerHTML = shell(M, S.D, name);
    /* o.extra(el) — 맨 아래(바닥 글 위)에 부르는 쪽이 채우는 칸 (러닝노트: 학습 분석 · 능력치 · 모의고사 · 20261231f) */
    if (typeof S.o.extra === 'function') {
      var ex = document.createElement('section'); ex.className = 'dp-more'; ex.innerHTML = '<div class="w" data-dp-extra></div>';
      var ft = S.root.querySelector('footer.foot');
      if (ft) ft.parentNode.insertBefore(ex, ft); else S.root.appendChild(ex);
      try { S.o.extra(ex.firstChild); } catch (e) { ex.remove(); }
    }
    $('dpKpi').innerHTML = kpiHtml(M, pr);
    /* 새로운 소식 — 마감된 지난주(월 ~ 일) · 주소의 주차가 그보다 앞이면 그 주 */
    var lastMon = weekNow(today).last, mon = S.week && S.week <= lastMon && S.week >= Y + '-01-01' ? S.week : lastMon;
    if (off) {
      var ld2 = lastDay(data, Y, today);
      $('dpNews').innerHTML = newsHtml(M, S.D, { label: weekLabel(lastMon), range: mdk(lastMon) + ' ~ ' + mdk(addDays(lastMon, 4)), iso: isoWeek(lastMon) }, ld2 ? weekLabel(monOf(ld2)) : '기록 없음');
    } else {
      /* 20261225f — 이번 주 집계 중 띠(주소로 지난 주차를 열면 숨김) + 확정 카드 · 어느 하나가 안 되면 그 칸만 빠짐 */
      var band = '', card = '';
      if (!S.week) { try { var cw = curWeek(M, today); band = cw ? bandHtml(cw) : ''; } catch (e) { band = ''; } }
      if (M.from && mon >= monOf(M.from)) {
        try {
          S.ctx = newsCtx(M, data, S.D, S.rec);
          var nwo = newsOf(S.ctx, mon, S.kings);
          nwo.conf = { last: mon === lastMon, rng: rngTxt(mon), isNew: mon === lastMon && today <= addDays(mon, 9) };    /* 월요일 0시 확정 → 월 · 화 · 수 */
          card = newsHtml(M, S.D, nwo, '');
        } catch (e) { card = ''; }
      }
      $('dpNews').innerHTML = band + card;
    }
    $('dpMoments').innerHTML = momentsHtml(M, S.D, name);
    $('dpGal').innerHTML = galHtml(M, S.D, name);
    $('dpQa').innerHTML = qaHtml(M, S.D, name);
    $('dpDiary').innerHTML = diaryHtml(M, S.D, name);
    $('dpPeer').innerHTML = peerHtml(M, pr, name);
    $('dpAll').innerHTML = allHtml(pr, S.D.care, name);
    if (phFail) { $('dpGal').innerHTML = ''; if (!$('dpMoments').querySelector('.bq')) $('dpMoments').innerHTML = LATER('필기 사진'); }
    if (prFail) $('dpPeer').innerHTML = LATER('전체 속 위치');
    if (!M.base && !M.total) { var cb = $('dpCalBox'); if (cb) cb.remove(); }
    $('dpSecs').innerHTML = secsHtml(M, name) + timeHtml(S.D.time) + hourHtml(S.D.hour, M) + careHtml(S.D.care, cpr) + selfHtml(S.D.self, M);
    $('dpRx').innerHTML = rxHtml(M, name) || (M.monthsN < 2 && M.total ? '<div class="w"><p class="empty">약점 보강 솔루션은 두 달 이상 기록이 쌓이면 보여 드려요.</p></div>' : '');
    S.root.querySelectorAll('[data-dp-ph]').forEach(function (b) { want(+b.getAttribute('data-dp-ph')); });
    drawAll();
    ['g', 'q', 'd'].forEach(drawLs);
    observeTiles($('track2')); observeTiles($('qtrack')); observeTiles($('dpNews'));
    bindFlows();
    galLoop();
    motion();
    mobTidy();   /* 20261222c — 휴대폰 정리(720px 이하에서만) */
    if (global.ResizeObserver) {
      var w0 = S.root.clientWidth, rt = 0, my2 = S;
      var ro = new ResizeObserver(function () { if (S !== my2 || Math.abs(S.root.clientWidth - w0) < 4) return; w0 = S.root.clientWidth; clearTimeout(rt); rt = setTimeout(function () { if (S === my2) drawAll(); }, 150); });
      ro.observe(S.root); S.obs.push(ro);
    }
    if (global.matchMedia) { var mq = matchMedia('(prefers-color-scheme: dark)'), fn = function () { drawAll(); }; if (mq.addEventListener) { mq.addEventListener('change', fn); S.mq = [mq, fn]; } }
    var x = S.root.querySelector('[data-dp-close]'); if (x) x.focus({ preventScroll: true });
    if (S.week) { var nb = $('dpNewsBox'); if (nb) { nb.open = true; try { nb.scrollIntoView({ block: 'start' }); } catch (e) { /* 없음 */ } } }
  }
  function onClick(e) {
    var t = e.target;
    if (!t.closest) return;
    if (t.closest('[data-dp-close]')) { close(); return; }
    var ph = t.closest('[data-dp-ph]'); if (ph) { lightbox(+ph.getAttribute('data-dp-ph')); return; }
    var tl = t.closest('[data-dp-tile]'); if (tl) { lightbox(+tl.getAttribute('data-dp-tile')); return; }
    if (t.closest('#replay')) { replay(); return; }
    /* 전체 목록 — 고르기 · 달 · 더 보기 */
    var lf = t.closest('[data-lf]');
    if (lf) { var k = lf.getAttribute('data-lf'); S.ls[k].f = lf.getAttribute('data-v'); S.root.querySelectorAll('[data-lf="' + k + '"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === lf)); }); drawLs(k); return; }
    var lm = t.closest('[data-lm]');
    if (lm) { S.ls[lm.getAttribute('data-ls')].m = +lm.getAttribute('data-lm'); drawLs(lm.getAttribute('data-ls')); return; }
    var lmore = t.closest('[data-lmore]');
    if (lmore) { var kk = lmore.getAttribute('data-ls'); S.ls[kk].more[+lmore.getAttribute('data-lmore')] = 1; drawLs(kk); return; }
    var wn = t.closest('[data-win]');
    if (wn) { S.win = +wn.getAttribute('data-win'); S.root.querySelectorAll('[data-win]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === wn)); }); var rw = $('rollW'); if (rw) rw.textContent = S.win; S.seen.rollSvg = 0; drawAll(); return; }
    var am = t.closest('.amc[data-a]');
    if (am) { var was = am.classList.contains('on'); S.root.querySelectorAll('.amc').forEach(function (x) { x.classList.remove('on'); }); if (!was) am.classList.add('on'); drill(am.getAttribute('data-a')); }
  }
  /* 「부모님께 내 글도 보이기」 — 학생 링크만(서버도 학생 링크만 받음) · 같은 글의 스위치 · 표시를 모두 맞춤 · 실패하면 되돌림 */
  function syncShare() {
    S.root.querySelectorAll('input[data-dp-share]').forEach(function (c) { c.checked = !!S.shared[c.getAttribute('data-dp-share')]; });
    S.root.querySelectorAll('[data-dp-vis]').forEach(function (v) { var on = !!S.shared[v.getAttribute('data-dp-vis')]; v.classList.toggle('on', on); v.textContent = on ? '👀 부모님도 봄' : '🔒 나만 보기'; });
    var all = S.root.querySelector('input[data-dp-share-all]'); if (all) all.checked = allShared();
  }
  function onChange(e) {
    var c = e.target;
    if (!c || !c.matches || !S || S.role !== 'student' || !S.o.rpc) return;
    var my = S, on = c.checked;
    if (c.matches('input[data-dp-share-all]')) {
      var refs = S.D.qa.filter(function (x) { return x.msg; }).map(function (x) { return x.ref; });
      c.disabled = true;
      Promise.resolve().then(function () { return S.o.rpc('hub_deep_share_many', { p_code: S.o.code, p_refs: refs, p_on: on }); }).then(function (r) {
        if (S !== my) return;
        c.disabled = false;
        if (r && r.ok) refs.forEach(function (x) { if (on) my.shared[x] = 1; else delete my.shared[x]; });
        syncShare();
      }, function () { if (S === my) { c.disabled = false; syncShare(); } });
      return;
    }
    if (!c.matches('input[data-dp-share]')) return;
    var ref = c.getAttribute('data-dp-share');
    c.disabled = true;
    Promise.resolve().then(function () { return S.o.rpc('hub_deep_share', { p_code: S.o.code, p_ref: ref, p_on: on }); }).then(function (r) {
      if (S !== my) return;
      c.disabled = false;
      if (r && r.ok) { if (on) my.shared[ref] = 1; else delete my.shared[ref]; }
      syncShare();
    }, function () { if (S === my) { c.disabled = false; syncShare(); } });
  }
  function close(silent) {
    if (!S) return;
    var s = S, cb = s.o && s.o.onClose;
    S = null;
    s.timers.forEach(clearInterval); clearTimeout(s.qt); cancelAnimationFrame(s.raf);
    s.obs.forEach(function (x) { try { x.disconnect(); } catch (e) { /* 없음 */ } });
    if (s.tio) s.tio.disconnect();
    if (s.mq) s.mq[0].removeEventListener('change', s.mq[1]);
    if (s.mq2) s.mq2[0].removeEventListener('change', s.mq2[1]);
    document.removeEventListener('keydown', s.onKey);
    document.removeEventListener('mouseout', s.onOut);
    global.removeEventListener('blur', s.onBlur);
    if (s.root && s.root.parentNode) s.root.parentNode.removeChild(s.root);
    document.documentElement.classList.remove('dp-lock');
    if (!silent && cb) cb();
  }
  function isOpen() { return !!S; }
  /* 월간 알림톡에 넣을 링크 형식 (발송 연결은 아직 없음) — 알림톡 변수 #{코드} 와 # 주소가 겹치지 않게 ?c= */
  /* 20261219n — 주차(2026-W51)를 붙이면 그 주 「새로운 소식」이 펼쳐진 채 열림 */
  function link(code, week) { return ((global.YearSum && YearSum.SITE) || 'https://marathonstudy.github.io/marathon-hub') + '/me/?c=' + encodeURIComponent(code) + '&v=deep' + (weekMon(week) ? '&w=' + encodeURIComponent(week) : ''); }

  /* 기록에 붙은 반 기준으로 셈 (AppWeek.under · 코치룸 학생마다 · 20261229e) — 붙지 않은 기록은 그대로 */
  function byData(fn) { return function () { var a = arguments, s = this; return global.AppWeek && AppWeek.under ? AppWeek.under(a[0], function () { return fn.apply(s, a); }) : fn.apply(s, a); }; }
  global.Deep = { compute: byData(compute), rank: rank, headline: headline, target: target, weeks: weeks, open: open, close: close, isOpen: isOpen, link: link, BAN: BAN, RX: RX,
                  qaCards: qaCards, diaryList: diaryList, pairs: pairs, topWords: topWords, pickScenes: pickScenes, greet: greet, cliche: cliche, keyOf: keyOf, LOCK_NOTE: LOCK_NOTE,
                  perOf: perOf, monOf: monOf, isoWeek: isoWeek, weekMon: weekMon, weekLabel: weekLabel, solveList: solveList, curWeek: curWeek, weekNow: weekNow, rngTxt: rngTxt, timeStats: timeStats, hourStats: hourStats, careStats: careStats, topPct: topPct,
                  diaryDays: diaryDays, bestDays: bestDays, bestQa: bestQa, bestPhotos: bestPhotos, byHand: byHand, tagsOf: tagsOf, newsCtx: newsCtx, newsOf: newsOf, candidates: candidates, discover: discover, rxFix: rxFix, rxPicks: rxPicks, rxTitle: rxTitle, selfStats: selfStats, selfHtml: selfHtml, rankTxt: rankTxt, mobFolds: mobFolds };
})(typeof window !== 'undefined' ? window : globalThis);

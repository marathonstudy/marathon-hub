/* ============================================================
   deep.js — 러닝노트 「📊 정밀 분석」 (20261219k · 20261219l 고침 · 확정 시안 analysis-proto.html 의 순서 · 문구 · 색 · 움직임)
   데이터
     과제 기록 — 러닝노트가 이미 받는 앱 기록(hub_app_record · 지난 반 old 포함 · appData)
     사진 · 순간 포착 — hub_deep_photos · 전체 속 위치 — hub_deep_peer(미리 세어 둔 표 · migration-181) · 사진 주소는 함수 sub-view { action: 'deep' } 로 보이는 것만
   숫자 하나로 통일 — 「과제 낸 날」 = 올해 1월 1일 ~ 오늘 · 평일(월 ~ 금) · 앱 달력에서 정시 또는 늦게 낸 날
     (YearSum.compute · NoteStats 와 같은 셈 · 서버 _deep_stat 도 같은 셈) → 제목 · 카드 · 달력 · 레이스 · 순위 모두 이 값
   학생 화면에는 빼곡함 · 점수 · AI 같은 말을 쓰지 않는다 · 기록이 모자라면 칸을 숨긴다(가짜 숫자 없음)
   ============================================================ */
(function (global) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var LABEL = { '인문': '인문예술', '사회': '사회문화', '현대시': '현대시가' };
  var QL = ['1~3월', '4~6월', '7~9월', '10~12월'];
  var BAN = /빼곡|점수|\bAI\b|인공지능/;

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
  function wd(d) { var x = new Date(d + 'T00:00:00Z').getUTCDay(); return x >= 1 && x <= 5; }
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
    (Array.isArray(o.calendar) ? o.calendar : []).forEach(put);
    (Array.isArray(data && data.calendar) ? data.calendar : []).forEach(put);
    return by;
  }
  function yearSum(data, Y, today) {
    if (global.YearSum && YearSum.compute) return YearSum.compute(data, Y, today);
    var a = Y + '-01-01', end = today < Y + '-12-31' ? today : Y + '-12-31', by = calBy(data), run = 0;
    var out = { total: 0, streak: 0, onTime: 0, months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], monthsN: 0 };
    Object.keys(by).filter(function (d) { return d >= a && d <= end; }).sort().forEach(function (d) {
      var st = by[d];
      if (!wd(d) || st === 'exempt') return;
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
      if (!wd(d) || by[d] === 'exempt') return;
      var done = by[d] === 'onTime' || by[d] === 'late';
      if (d === today && !done) return;
      base++; days.push(d);
    });
    M.base = base; M.days = days; M.by = by;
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
             rx: rx, g: { cur: M.rate, tgt: 90, u: '%', lo: 50, hi: 100, keep: '8주 동안 90% 이상 유지' } };
  }
  function rxKeep(c, M) {
    var B = RX[c.k] || (c.area.g === '독서' ? RX_READ : RX_LIT), R = M.R, qs = [], ql = [];
    c.area.q.forEach(function (x, i) { if (i <= R && x.v != null) { qs.push(x.v); ql.push(QL[i]); } });
    return { kind: 'keep', k: c.k, t: '최강점인 ' + c.a + josa(c.a, '은', '는') + ' 그대로', ev: c.v, evu: '%', evs: QL[R] + ' 정답률 · 가장 높음', sp: { v: qs, l: ql, t: c.v, u: '%' },
             dx: c.a + josa(c.a, '은', '는') + ' ' + QL[R] + ' ' + c.v + '%로 가장 높은 영역입니다. 지금 읽는 방식이 맞다는 뜻이니 같은 순서를 그대로 지키는 것이 가장 강력한 처방입니다.',
             rx: [B.rx[0], ROUTINE[1], ROUTINE[0]], g: { cur: c.v, tgt: c.v, u: '%', lo: Math.max(0, c.v - 30), hi: 100, keep: '8주 동안 ' + c.v + '% 이상 유지' } };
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
    return L.map(function (x, i) { return [(i + 1) + '주', x[0], x[1], x[2]]; });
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
      if (M.strong.kind === 'routine') S = pr && pr.days && pr.days.N >= 20 && pr.days.r <= Math.max(1, Math.round(pr.days.N * 0.1)) ? pr.days.N.toLocaleString('ko-KR') + '명 중 ' + pr.days.r + '위의 꾸준함' : '평일 과제 ' + M.rate + '%를 낸 꾸준함';
      else S = '정답률 ' + M.strong.c.v + '%의 ' + M.strong.c.a;
    }
    var first = M.rx.filter(function (r) { return r.kind !== 'routine' && r.kind !== 'keep'; })[0];
    if (first) T = lab(first.k) + ' 지문';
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

  /* ---------- 화면 틀 ---------- */
  function shell(M, D, name) {
    var who = (name ? name + ' ' : '') + '학습자님', pr = D.pr, h = '';
    h += '<header class="top"><div class="w"><div class="brand">마라톤국어 러닝노트 · <b>정밀 분석</b></div><button type="button" class="dp-x" data-dp-close>✕ 닫기</button></div></header>';
    h += '<section class="hero"><div class="w">';
    h += '<div class="eye">' + M.year + '년 ' + mdk(M.from || (M.year + '-01-01')) + ' ~ ' + mdk(M.end) + ' · ' + esc(who) + '</div>';
    h += '<h1>' + esc(headline(M, name, pr)) + '</h1>';
    var parts = [];
    if (M.q) parts.push(M.q.toLocaleString('ko-KR') + '문항', M.items.length + '개 지문');
    if (M.voc.length >= 4) parts.push(M.voc.length + '번의 어휘 테스트');
    h += '<p class="lede">' + esc(who) + josa('님', '이', '가') + ' 올해 ' + (parts.length ? '쌓은 ' + parts.join(', ') + ' 기록' : '과제를 낸 ' + M.total + '일의 기록') + '을 분석했습니다. 숫자가 보여 주는 강점' + (M.rx.length ? '과 다음 8주에 집중할 지점을' : '을') + ' 정리했습니다.</p>';
    h += '<div class="kpi" id="dpKpi"></div>';
    h += '<div id="dpMoments"></div><div id="dpGal"></div><div id="dpPeer"></div>';
    h += '<div class="cal" id="dpCalBox"><div class="calh"><div><h3 id="calTitle"></h3><p class="note" style="margin:2px 0 0"><span class="lg" style="background:var(--pu)"></span>과제 낸 날 &nbsp; <span class="lg" style="background:var(--bg)"></span>제출 없음 · 평일(월~금)만' + (M.rest.length ? ' · 점선 칸 = 수강 안 한 달' : '') + ' · 칸을 누르면 그날 기록</p></div>' +
      '<div class="calc"><span class="num" id="calN"></span><button type="button" class="btn" id="replay">▶ 다시 달리기</button></div></div>' +
      '<div class="course"><div class="ch"><div><div class="note" style="margin:0 0 4px" id="kmLab"></div><div class="km num"><span id="kmN">0</span><small id="kmTot"></small></div></div><div class="cs" id="kmS"></div></div><svg id="courseSvg" role="img" aria-label="과제 낸 날 레이스"></svg></div>' +
      '<div class="chart" id="cCal"><svg id="calSvg" role="img" aria-label="제출 달력"></svg><div class="tip"></div></div></div>';
    h += '</div></section>';
    h += '<div id="dpSecs"></div><div id="dpRx"></div>';
    h += '<footer class="foot"><div class="w note">숫자는 마라톤 앱 제출 기록(정답 수 · 문항 수 · 제출 날짜)' + (M.voc.length >= 4 ? '과 주말 어휘 테스트' : '') + '에서 계산했습니다. 「과제 낸 날」은 올해 평일(월~금) 중 과제를 정시 또는 늦게라도 낸 날입니다. · 마라톤국어 드림</div></footer>';
    return h;
  }

  function kpiHtml(M, pr) {
    var cards = [], hasP = pr && pr.days && pr.days.N >= 20;
    var bd = function (p, icon) { return p ? icon + ' ' + p.N.toLocaleString('ko-KR') + '명 중 ' + p.r + '위' : ''; };
    cards.push('<div class="kc hot">' + mascot('tony', 0) + '<div class="kl">과제 낸 날</div><b class="num">' + M.total + '<small>일</small></b><span class="bd">' + (hasP ? bd(pr.days, pr.days.r === 1 ? '🥇' : pr.days.r === 2 ? '🥈' : pr.days.r === 3 ? '🥉' : '🏃') : '📅 평일 ' + M.base + '일 중') + '</span>' +
      '<div class="vz">' + (hasP ? peerStrip(M.total, pr.days.med, pr.days.p90, pr.days.max, 1) : pbar(M.rate, 1)) + '</div></div>');
    cards.push('<div class="kc">' + mascot('bugi', -0.12) + '<div class="kl">최장 연속 제출</div><b class="num">' + M.streak + '<small>일</small></b><span class="bd">' + (hasP ? bd(pr.streak, pr.streak.r === 1 ? '🥇' : pr.streak.r === 2 ? '🥈' : pr.streak.r === 3 ? '🥉' : '🔥') : '🔥 평일 이어 낸 날') + '</span>' +
      '<div class="vz">' + (hasP ? peerStrip(M.streak, pr.streak.med, pr.streak.p90, pr.streak.max, 0) : pbar(M.base ? 100 * M.streak / M.base : 0)) + '</div></div>');
    if (M.total) cards.push('<div class="kc">' + mascot('tony', -0.24) + '<div class="kl">정시 제출</div><b class="num">' + M.onTime + '<small>%</small></b><span class="bd">⏱ 마감 전에 낸 비율</span><div class="vz">' + pbar(M.onTime) + '</div></div>');
    if (M.q >= 20) cards.push('<div class="kc">' + mascot('bugi', -0.36) + '<div class="kl">정답률</div><b class="num">' + M.acc + '<small>%</small></b><span class="bd">🎯 ' + M.q.toLocaleString('ko-KR') + '문항 기준</span><div class="vz">' + pbar(M.acc) + '</div></div>');
    return cards.join('');
  }

  /* 순간 포착 — 사진이 있는 장면만(질문 장면은 기록을 받지 않아 없음) */
  function momentsHtml(M, D, name) {
    var sc = (D.deep && D.deep.scene) || {}, files = D.files || {}, out = [];
    var areaOn = function (day) { var x = M.items.filter(function (i) { return i.date === day; })[0]; return x ? x.s : ''; };
    [['text', '🔍 지문 장악의 순간', '문단마다 핵심을 짚어 내고 글 전체의 구조를 남긴 필기'], ['wrong', '📝 오답정리의 순간', '「나의 생각」과 「해설지의 생각」을 나란히 비교한 기록']].forEach(function (x) {
      var f = files[sc[x[0]]];
      if (!f) return;
      out.push('<div class="bc"><button type="button" class="ph" data-dp-ph="' + f.id + '" aria-label="' + esc(mdk(f.day)) + ' 필기 크게 보기"></button><div class="bd"><div class="k">' + x[1] + '</div><h3>' + esc(mdk(f.day) + (areaOn(f.day) ? ' · ' + areaOn(f.day) : '')) + '</h3><p>' + x[2] + '</p></div></div>');
    });
    if (!out.length) return '';
    var who = (name ? name + ' ' : '') + '학습자님';
    return '<div class="moments"><div class="mh"><div class="lab2">순간 포착</div><h3>' + esc(who) + '의 올해, ' + (out.length === 1 ? '한 장면' : '두 장면') + '</h3></div>' +
      '<p class="note" style="margin:0 0 12px">올해 쌓인 제출 기록 속에서 꺼낸 장면입니다. 사진을 누르면 크게 볼 수 있습니다.</p><div class="best n' + out.length + '">' + out.join('') + '</div></div>';
  }

  /* 갤러리 — 지문 장악(올해 낸 필기 전부) / 오답정리(틀린 문항이 있던 날의 필기) */
  function galItems(M, D, kind) {
    var wrongDay = {};
    M.items.forEach(function (x) { if (x.r < 100) wrongDay[x.date] = (wrongDay[x.date] || 0) + Math.round(x.n * (100 - x.r) / 100); });
    return (D.deep.files || []).filter(function (f) { return kind === 'j' || wrongDay[f.day] > 0; }).map(function (f) {
      var s = M.items.filter(function (x) { return x.date === f.day; })[0];
      return { id: f.id, day: f.day, s: s ? s.s : '', w: wrongDay[f.day] || 0 };
    });
  }
  function galHtml(M, D) {
    if (!D.deep || !(D.deep.files || []).length) return '';
    var nj = galItems(M, D, 'j').length, no = galItems(M, D, 'o').length;
    return '<div class="gal"><div class="gh"><b>올해 필기 갤러리</b>' + (no ? '<div class="seg" role="group" aria-label="갤러리 종류"><button type="button" data-gl="j" aria-pressed="true">지문 장악 ' + nj + '장</button><button type="button" data-gl="o" aria-pressed="false">오답정리 ' + no + '장</button></div>' : '') + '</div>' +
      '<div class="strip' + (RM() ? ' rm' : '') + '" id="strip" tabindex="0" aria-label="필기 사진 목록"><div class="track2" id="track2"></div></div>' +
      '<p class="note" style="margin:8px 0 0">사진이 천천히 흘러갑니다. 손을 올리면 멈추고, 누르면 크게 열립니다.</p></div>';
  }

  function peerHtml(M, pr) {
    if (!pr || !pr.days || pr.days.N < 20) return '';
    var N = pr.days.N.toLocaleString('ko-KR');
    var blk = function (h, me, p, u) {
      var mx = p.max || 1;
      return '<div class="pb"><h3>' + h + '</h3><div class="big num">' + me + u + '<small>' + N + '명 중 ' + p.r + '위</small></div><div class="track"><i style="left:' + (100 * p.med / mx) + '%"></i><i style="left:' + (100 * p.p90 / mx) + '%"></i><b style="left:' + (100 * Math.min(me, mx) / mx) + '%"></b></div>' +
        '<div class="ticks"><span>0</span><span>중간 ' + p.med + u + ' · 상위 10% ' + p.p90 + u + '</span><span>' + p.max + u + '</span></div></div>';
    };
    var top = pr.days.r <= Math.max(1, Math.round(pr.days.N * 0.1));
    return '<div class="peerwrap"><div class="lab">' + N + '명 속의 위치</div><h2>올해 마라톤을 달린 ' + N + '명 중 ' + (top ? '꾸준함 ' + pr.days.r + '위' : '과제 낸 날 ' + pr.days.r + '위') + '</h2>' +
      '<p class="d">같은 해 국어 마라톤에 참여한 학생 ' + N + '명과 비교했습니다. 과제 낸 날의 중간값은 ' + pr.days.med + '일, 상위 10%는 ' + pr.days.p90 + '일이며, 이 학습자님은 ' + M.total + '일입니다.</p>' +
      '<div class="peer">' + blk('과제 낸 날', M.total, pr.days, '일') + blk('최장 연속 제출', M.streak, pr.streak, '일') + '</div></div>';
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
        '<p class="d">선의 한 점은 「그 날까지 최근 지문 <span id="rollW">' + win + '</span>개」의 정답률입니다. 점선은 올해 평균 ' + avg + '%입니다.</p>' +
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
        '<div class="rdw' + (M.cards.length >= 3 ? '' : ' solo') + '">' + (M.cards.length >= 3 ? '<div><svg id="radar" role="img" aria-label="영역별 정답률 레이더"></svg><div class="rleg"><i style="background:var(--grey);opacity:.6"></i>올해 평균 정답률 &nbsp; <i style="background:var(--pu)"></i>최근 석 달(' + QL[R] + ') 정답률</div></div>' : '') +
        '<div><h4 style="margin:0 0 12px;font-size:17px">전체 스탯</h4><div class="st" id="stats"></div></div></div>' +
        '<p class="amleg">영역마다 석 달 단위 정답률의 흐름입니다. 점선은 올해 전체 평균 ' + M.acc + '%. 최근 석 달 정답률이 높은 순서이고, 빨간색은 직전 석 달보다 5%p 이상 내려간 영역입니다. 카드를 누르면 달별 정답률이 아래에 펼쳐집니다.</p>' +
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
    return '<div class="gm"><div class="gt"><span>지금 ' + g.cur + g.u + '</span><span>' + (g.keep || '8주 뒤 목표 ' + g.tgt + g.u) + '</span></div><div class="bar"><i style="width:' + p(g.cur) + '%"></i><b style="left:' + p(g.tgt) + '%"></b></div></div>';
  }
  function rxHtml(M, name) {
    if (!M.rx.length) return M.monthsN < 2 ? '' : '';
    var who = (name ? name + ' ' : '') + '학습자님', W = weeks(M);
    var n = ['한', '두', '세'][M.rx.length - 1];
    return '<section class="rx" data-z="rx"><div class="w"><div class="lab">다음 8주 처방</div><h2>' + esc(who) + '의 데이터가 가리키는 ' + n + ' 가지</h2>' +
      '<p class="sub">처방마다 근거가 된 숫자, 그 숫자가 뜻하는 것, 8주 동안 할 일, 8주 뒤 확인할 목표를 함께 적었습니다. 할 일은 모두 「국어 마라톤 학습법 가이드북」의 공부법에서 가져왔습니다.</p>' +
      '<div class="flow"><span>근거 데이터</span><i>→</i><span>진단</span><i>→</i><span>처방</span><i>→</i><span>8주 뒤 목표</span></div>' +
      M.rx.map(function (r, i) {
        return '<div class="rxc"><div><div class="k">근거 데이터</div><div class="no">처방 ' + (i + 1) + '</div><h3>' + esc(r.t) + '</h3><div class="ev num">' + esc(String(r.ev)) + (r.evu === '%' ? '%' : '') + '<small>' + esc((r.evu === '일' ? '일 · ' : '') + r.evs) + '</small></div>' + rxSpark(r.sp) + '</div>' +
          '<div><div class="k">진단</div><p>' + esc(r.dx) + '</p></div>' +
          '<div><div class="k">처방 · 8주 동안</div><ol>' + r.rx.map(function (x) { return '<li><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>'; }).join('') + '</ol>' + gmHtml(r.g) + '</div></div>';
      }).join('') +
      (W ? '<div class="wk"><h3>8주 일정</h3><div class="wkg">' + W.map(function (x, i) { return '<div class="' + (x[3] ? 'cp' : '') + '" style="transition-delay:' + (i * 0.07) + 's"><b>' + esc(x[0] + ' · ' + x[1]) + '</b><span>' + esc(x[2]) + '</span></div>'; }).join('') + '</div></div>' : '') +
      '</div></section>';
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
            var r = s.getBoundingClientRect(), info = o.rest ? '수강 안 한 달' : stt === 'onTime' ? '정시 제출' : stt === 'late' ? '늦게 제출' : stt === 'exempt' ? '면제' : o.fut ? '아직' : stt ? '제출 없음' : '과제 없는 날';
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
      var rt = el('text', { x: L + 6, y: Y(o.ref) - 6, 'class': 'ax', 'text-anchor': 'start' }, s); rt.textContent = '올해 평균 ' + o.ref + '%';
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
    else if (h1.length >= 5 && h2.length >= 5) H.textContent = '하반기 가장 낮을 때 ' + mn(h2) + '% — 흔들린 구간을 다음 8주에 잡습니다';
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
      return '<div class="amc' + (c.dn ? ' dn' : '') + '" data-a="' + esc(c.k) + '" role="button" tabindex="0" aria-label="' + esc(c.a) + ' 달별 정답률 보기"><h4>' + esc(c.a) + '</h4><div class="v num"><span class="cu">' + c.v + '</span>%' + dl + '</div><div class="n">' + QL[R] + ' 정답률 · 지문 ' + c.n + '개 &nbsp;|&nbsp; 올해 평균 ' + c.area.y + '%</div>' + g + '</div>';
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
    if (M.read != null) ST.push(['독서', M.read, '올해 정답률']);
    if (M.lit != null) ST.push(['문학', M.lit, '올해 정답률']);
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
      (fs || []).forEach(function (f) { if (f && f.id != null) got[f.id] = { thumb: okThumb(f.thumb), open: okOpen(f.open) }; });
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
      var im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.src = g.thumb;
      im.onerror = function () { x.textContent = '사진 없음'; };
      x.appendChild(im);
    });
    /* 순간 포착 사진이 모두 없으면 그 칸을 숨김 */
    var mo = S.root.querySelector('.moments');
    if (mo && !mo.querySelector('.bc:not([hidden])')) mo.hidden = true;
  }
  function lightbox(id) {
    var g = S.img[id];
    if (!g) return;
    closeLb();
    var lb = document.createElement('div');
    lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-label', '필기 크게 보기');
    lb.innerHTML = '<img alt="필기 사진" src="' + esc(g.thumb) + '"><div class="lbb">' + (g.open ? '<a href="' + esc(g.open) + '" target="_blank" rel="noopener">앱에서 원본 보기 ↗</a>' : '') + '<button type="button" data-dp-lbx>닫기</button></div>';
    lb.addEventListener('click', function (e) { if (e.target === lb || e.target.closest('[data-dp-lbx]')) closeLb(); });
    S.root.appendChild(lb); S.lb = lb;
    var b = lb.querySelector('button'); if (b) b.focus();
  }
  function closeLb() { if (S && S.lb) { S.lb.remove(); S.lb = null; } }
  function drawGal() {
    var tr = $('track2');
    if (!tr) return;
    var items = galItems(S.M, S.D, S.gl);
    tr.innerHTML = items.map(function (x) {
      return '<button type="button" class="tile" data-dp-tile="' + x.id + '"><div class="im">사진</div><div class="cp"><b>' + esc(md(x.day) + (x.s ? ' · ' + x.s : '')) + '</b>' + (S.gl === 'j' ? '지문 장악' : '오답정리' + (x.w ? ' · ' + x.w + '문항' : '')) + '</div></button>';
    }).join('');
    S.galX = 0; tr.style.transform = 'translateX(0)';
    if (S.tio) S.tio.disconnect();
    if ('IntersectionObserver' in global) {
      S.tio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) want(+e.target.getAttribute('data-dp-tile')); }); }, { rootMargin: '0px 400px 0px 400px' });
      tr.querySelectorAll('.tile').forEach(function (t) { S.tio.observe(t); });
    } else items.slice(0, 40).forEach(function (x) { want(x.id); });
    items.forEach(function (x) { if (S.img[x.id] !== undefined) paintImg(x.id); });
  }
  function galLoop() {
    cancelAnimationFrame(S.raf);
    if (RM()) return;
    var tr = $('track2'), st = $('strip');
    if (!tr || !st) return;
    var my = S;
    var step = function () {
      if (S !== my) return;
      S.raf = requestAnimationFrame(step);
      if (!S.galVis || S.galHold || document.hidden || st.matches(':hover') || st.matches(':focus-within')) return;
      S.galX -= 0.35;
      var max = tr.scrollWidth - st.clientWidth;
      if (max <= 0) { S.galX = 0; return; }
      if (-S.galX > max) S.galX = 0;
      tr.style.transform = 'translateX(' + S.galX + 'px)';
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
    var strip = $('strip');
    if (strip) { var go = new IntersectionObserver(function (es) { S.galVis = es[0].isIntersecting; }); go.observe(strip); S.obs.push(go); }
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
    root.className = 'dp'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', '정밀 분석');
    root.innerHTML = '<header class="top"><div class="w"><div class="brand">마라톤국어 러닝노트 · <b>정밀 분석</b></div><button type="button" class="dp-x" data-dp-close>✕ 닫기</button></div></header><div class="w wait">기록을 모으는 중입니다…</div>';
    document.body.appendChild(root);
    document.documentElement.classList.add('dp-lock');
    S = { root: root, o: o, code: o.code || '', sign: o.sign || signDefault, img: {}, q: [], qt: 0, timers: [], obs: [], raf: 0, playing: 0, seen: {}, lastScroll: 0, galVis: true, galHold: false, gl: 'j', win: 20 };
    var my = S;
    root.addEventListener('scroll', function () { my.lastScroll = Date.now(); }, { passive: true });
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', function (e) { var a = e.target.closest && e.target.closest('.amc[data-a]'); if (a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); a.click(); } });
    root.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('#strip')) my.galHold = true; });
    root.addEventListener('pointerup', function () { my.galHold = false; });
    root.addEventListener('pointercancel', function () { my.galHold = false; });
    S.onKey = function (e) { if (e.key === 'Escape') { if (my.lb) closeLb(); else close(); } };
    document.addEventListener('keydown', S.onKey);
    var x = root.querySelector('[data-dp-close]'); if (x) x.focus();
    var today = o.today || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), Y = +o.year || +today.slice(0, 4);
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
    return Promise.all([pd, call('hub_deep_photos'), call('hub_deep_peer')]).then(function (r) {
      if (S !== my) return;
      render(r[0], { ph: r[1], pr: r[2] }, today, Y);
    });
  }
  function render(data, deep, today, Y) {
    var M = compute(data, today, Y), name = S.o.name || '';
    S.M = M;
    if (!M.ok) { S.root.querySelector('.wait').textContent = '기록이 쌓이면 보여 드려요.'; return; }
    deep = deep || {};
    var phFail = deep.ph === FAIL, prFail = deep.pr === FAIL, peer = deep.pr && deep.pr.ok ? deep.pr : null;
    deep = deep.ph && deep.ph.ok ? deep.ph : null;
    var files = {};
    ((deep && deep.files) || []).forEach(function (f) { if (f && f.id != null && valid(f.day)) files[f.id] = f; });
    var pr = null;
    if (peer && Array.isArray(peer.days)) {
      pr = { days: rank(M.total, peer.days), streak: rank(M.streak, peer.streak || []) };
      if (pr.days.N < 20) pr = null;
    }
    S.D = { deep: deep || { files: [] }, files: files, pr: pr };
    S.root.innerHTML = shell(M, S.D, name);
    $('dpKpi').innerHTML = kpiHtml(M, pr);
    $('dpMoments').innerHTML = momentsHtml(M, S.D, name);
    $('dpGal').innerHTML = galHtml(M, S.D);
    $('dpPeer').innerHTML = peerHtml(M, pr);
    if (phFail) { $('dpMoments').innerHTML = LATER('필기 사진'); $('dpGal').innerHTML = ''; }
    if (prFail) $('dpPeer').innerHTML = LATER('전체 속 위치');
    if (!M.base && !M.total) { var cb = $('dpCalBox'); if (cb) cb.remove(); }
    $('dpSecs').innerHTML = secsHtml(M, name);
    $('dpRx').innerHTML = rxHtml(M, name) || (M.monthsN < 2 && M.total ? '<div class="w"><p class="empty">다음 8주 처방은 두 달 이상 기록이 쌓이면 보여 드려요.</p></div>' : '');
    S.root.querySelectorAll('[data-dp-ph]').forEach(function (b) { want(+b.getAttribute('data-dp-ph')); });
    drawAll();
    if ($('track2')) { drawGal(); galLoop(); }
    motion();
    if (global.ResizeObserver) {
      var w0 = S.root.clientWidth, rt = 0, my = S;
      var ro = new ResizeObserver(function () { if (S !== my || Math.abs(S.root.clientWidth - w0) < 4) return; w0 = S.root.clientWidth; clearTimeout(rt); rt = setTimeout(function () { if (S === my) drawAll(); }, 150); });
      ro.observe(S.root); S.obs.push(ro);
    }
    if (global.matchMedia) { var mq = matchMedia('(prefers-color-scheme: dark)'), fn = function () { drawAll(); }; if (mq.addEventListener) { mq.addEventListener('change', fn); S.mq = [mq, fn]; } }
    var x = S.root.querySelector('[data-dp-close]'); if (x) x.focus({ preventScroll: true });
  }
  function onClick(e) {
    var t = e.target;
    if (!t.closest) return;
    if (t.closest('[data-dp-close]')) { close(); return; }
    var ph = t.closest('[data-dp-ph]'); if (ph) { lightbox(+ph.getAttribute('data-dp-ph')); return; }
    var tl = t.closest('[data-dp-tile]'); if (tl) { lightbox(+tl.getAttribute('data-dp-tile')); return; }
    if (t.closest('#replay')) { replay(); return; }
    var gl = t.closest('[data-gl]');
    if (gl) { S.gl = gl.getAttribute('data-gl'); S.root.querySelectorAll('[data-gl]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === gl)); }); drawGal(); return; }
    var wn = t.closest('[data-win]');
    if (wn) { S.win = +wn.getAttribute('data-win'); S.root.querySelectorAll('[data-win]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === wn)); }); var rw = $('rollW'); if (rw) rw.textContent = S.win; S.seen.rollSvg = 0; drawAll(); return; }
    var am = t.closest('.amc[data-a]');
    if (am) { var was = am.classList.contains('on'); S.root.querySelectorAll('.amc').forEach(function (x) { x.classList.remove('on'); }); if (!was) am.classList.add('on'); drill(am.getAttribute('data-a')); }
  }
  function close(silent) {
    if (!S) return;
    var s = S, cb = s.o && s.o.onClose;
    S = null;
    s.timers.forEach(clearInterval); clearTimeout(s.qt); cancelAnimationFrame(s.raf);
    s.obs.forEach(function (x) { try { x.disconnect(); } catch (e) { /* 없음 */ } });
    if (s.tio) s.tio.disconnect();
    if (s.mq) s.mq[0].removeEventListener('change', s.mq[1]);
    document.removeEventListener('keydown', s.onKey);
    if (s.root && s.root.parentNode) s.root.parentNode.removeChild(s.root);
    document.documentElement.classList.remove('dp-lock');
    if (!silent && cb) cb();
  }
  function isOpen() { return !!S; }
  /* 월간 알림톡에 넣을 링크 형식 (발송 연결은 아직 없음) — 알림톡 변수 #{코드} 와 # 주소가 겹치지 않게 ?c= */
  function link(code) { return ((global.YearSum && YearSum.SITE) || 'https://marathonstudy.github.io/marathon-hub') + '/me/?c=' + encodeURIComponent(code) + '&v=deep'; }

  global.Deep = { compute: compute, rank: rank, headline: headline, target: target, weeks: weeks, open: open, close: close, isOpen: isOpen, link: link, BAN: BAN, RX: RX };
})(typeof window !== 'undefined' ? window : globalThis);

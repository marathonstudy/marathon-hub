/* ============================================================
   weeks.js — 레포트 발송 → 1 작성 → 반을 고르면 처음 나오는 「주차 현황」 (migration-018)

   · 그 반의 첫 주부터 다음 주까지 모든 주차 — 최신 주가 위. 최근 8주만 펼치고 나머지는 [이전 주 더 보기]
   · 주차마다: 수업일(휴강 · 바뀐 날), 레포트(공개 전 · 공개 n/전체 · 발송 n/전체 · 보냄), 수업 내용 첫 줄 · 초안,
     배부 · 필수 · 선택 파일 수, 영상 차시, 출석, 복습테스트, 빠진 것(빨간 표시)
   · 줄을 누르면 그 주 작성 화면, [보기] = 그 주 공개된 레포트를 학부모 화면 미리보기로
   · 주소: #tab=write&cls=반이름 (작성 화면은 &week= 가 붙는다 — nav.js)
   서버 함수 staff_class_weeks 하나로 가져온다 (직원만 — 학생 · 학부모 링크는 못 부른다).
   ============================================================ */

(function () {
  'use strict';

  var $ = UI.$;
  var SHOW = 8;
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var st = { cls: '', data: null, more: false, run: 0, err: '', why: {}, whyData: {} };

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function host() { return $('#wkvPanel'); }
  function firstLine(s) { return String(s || '').split('\n')[0].trim(); }

  /* 과정 — 회차 고르기 = 작은 달력 (회차마다 같은 색 띠 · 반 수업일에 반 이름 · 오늘 동그라미 · 누르면 그 회차 · 20261031a) */
  function renderCourse() {
    var h = host(), co = Course.byKey(st.cls);
    if (!h || !co) return;
    var no = Course.roundNow(co);
    if (!st.month || st.monthCls !== st.cls) { st.month = Course.range(co, no).from.slice(0, 7); st.monthCls = st.cls; }
    h.innerHTML = '<div class="panel__head wkv-head"><div class="wkv-head__text"><h2 class="panel__title">📚 ' + esc(co.name) + ' · 회차 고르기</h2>' +
        '<p class="panel__hint">지금 ' + esc(Course.label(co, no)) + ' · ' + esc(Course.membersAt(co, no).map(function (m) { return Course.shortName(m.cls); }).join(' · ')) + '</p></div>' +
        '<div class="spacer"></div><button class="btn btn--primary" type="button" data-round="' + no + '">레포트 작성</button></div>' +
      Course.calendarHtml(co, st.month, no);
  }

  function load(cls) {
    var run = ++st.run;
    st.cls = cls;
    st.err = '';
    if (window.Course && Course.isKey(cls)) { renderCourse(); return Promise.resolve(); }
    if (!st.data || st.data.class !== cls) { st.data = null; st.more = false; st.why = {}; st.whyData = {}; }
    render();
    if (!cls) return Promise.resolve();
    return SB.client.rpc('staff_class_weeks', { p_class: cls }).then(function (r) {
      if (run !== st.run) return;
      if (r.error) {
        st.err = /Could not find the function|does not exist|schema cache/i.test(r.error.message) ? 'missing' : r.error.message;
      } else if (!r.data || !r.data.ok) {
        st.err = '이 반을 찾지 못했습니다.';
      } else {
        st.data = r.data;
      }
      render();
    }, function (e) {
      if (run !== st.run) return;
      st.err = e.message || '불러오지 못했습니다.';
      render();
    });
  }

  function schedText(s) {
    if (!s || s.dow === null || s.dow === undefined) return '수업 요일 미정';
    var days = [s.dow].concat(s.extra || []).filter(function (d, i, a) { return a.indexOf(d) === i; }).sort();
    return '매주 ' + days.map(function (d) { return DOW[d]; }).join(' · ') +
      (s.first ? ' · 첫 수업 ' + Lesson.md(String(s.first).slice(0, 10), false) : '');
  }

  /* Lesson.of 가 쓰는 일정 — 그 주만 바꾼 것은 작성 화면이 여는 시작일로 */
  function schedOf(d) {
    var s = d.schedule || {};
    var weeks = {};
    d.weeks.forEach(function (w) { if (w.cw) weeks[w.open_start] = w.cw; });
    return Lesson.normalize({ dow: s.dow, extra: s.extra || [], first: s.first || '', weeks: weeks });
  }

  function dateHtml(L) {
    if (!L) return '<span class="wkv-muted">수업일 —</span>';
    if (L.canceled) return '<span class="wkv-tag wkv-tag--off">휴강</span>' + (L.note ? ' <span class="wkv-muted">' + esc(L.note) + '</span>' : '');
    var days = (L.days && L.days.length ? L.days : [L.date]).map(function (x) { return Lesson.md(x); }).join(' · ');
    return esc(days) + (L.moved ? ' <span class="wkv-tag wkv-tag--moved">바뀜</span>' : '') +
      (L.note && !L.canceled ? ' <span class="wkv-muted">' + esc(L.note) + '</span>' : '');
  }

  function statusHtml(w, total) {
    if (total > 0 && w.sent >= total) return '<span class="wkv-st wkv-st--sent">보냄</span>';
    /* 공개 · 발송 두 단계만 (「작성 중」 구분은 없앴다 · 20261030a) */
    /* 누르면 공개 · 발송이 안 된 학생 이름과 이유를 바로 아래에 (20261102e) */
    if (w.published > 0) return '<button type="button" class="wkv-st wkv-st--doing wkv-why-b" data-wkv-why="' + esc(w.open_start) + '" aria-expanded="' + !!st.why[w.open_start] + '" title="공개 · 발송이 안 된 학생 보기">공개 <b class="num">' + w.published + '/' + total + '</b> · 발송 <b class="num">' + (w.sent || 0) + '/' + total + '</b> <span class="wkv-why-b__c" aria-hidden="true">' + (st.why[w.open_start] ? '▴' : '▾') + '</span></button>';
    return '<span class="wkv-st wkv-st--empty">공개 전</span>';
  }

  function missingOf(w, L, d) {
    var out = [];
    if (w.week_start > d.this_week) return out;               /* 다음 주 — 아직 */
    if (L && L.canceled) return out;                          /* 휴강 */
    var s = d.schedule || {};
    if (!L && s.dow !== null && s.dow !== undefined) return out;   /* 첫 수업 전 주 */
    if (!w.lesson) out.push('수업 내용 없음');
    if (!w.videos.n) out.push('영상 없음');
    if (!w.files.required && !w.files.optional) out.push('과제 파일 없음');      /* 수기 과제 이름(hw_names)은 이제 안 셈 · 20261029g */
    /* 학생 과제 미제출이 아니라 레포트를 아직 보내지 못한 학생 수 (전체 − 발송 · 20261102e 예전 「미제출 레포트 n」) */
    if (w.week_start < d.this_week && d.total > 0 && w.sent < d.total) out.push({ why: true, text: '레포트 발송 안 됨 ' + (d.total - w.sent) + '명' });
    return out;
  }

  function rowHtml(w, d, sched) {
    var L = Lesson.of(sched, w.open_start);
    var isNow = w.week_start === d.this_week, isNext = w.week_start > d.this_week;
    var total = d.total;
    var v = w.videos;
    var parts = [v.p1 ? '1차시' : '', v.p2 ? '2차시' : '', v.makeup ? '보강' : ''].filter(Boolean).join(' · ');
    var rv = w.review;
    var rvText = !rv ? '복습 —' : rv.off ? '복습 없음' :
      '복습 ' + (rv.avg != null ? '평균 <b class="num">' + rv.avg + '</b>' : '평균 —') + ' · 제출 <span class="num">' + rv.submitted + '/' + total + '</span>';
    /* 건너뛴 수업 (skips.js · 20261031e) — 「공개 전」 대신 회색 「건너뜀」 · 빨간 빠진 것 숨김 · 줄 전체 옅게 · [되돌리기]
       아직 다 안 보낸 지난 수업 · 이번 주 수업은 [건너뛰기] 작은 버튼 */
    var lessonDay = L && L.date && !L.canceled ? L.date : '';
    var skipped = !!lessonDay && total > 0 && w.sent < total && !!(window.Skips && Skips.skipped(st.cls, lessonDay));
    var canSkip = !!lessonDay && !isNext && !skipped && total > 0 && w.sent < total && lessonDay <= DDay.today();
    /* 「지금 보낼 차례」 — 이 반에서 안 보낸 지난 수업 중 가장 오래된 것 (「오늘」 반 카드 칩과 같은 기준 · 줄 순서는 그대로 · 20261031h) */
    var isTurn = !!lessonDay && !!st.turn && st.turn.date === lessonDay;
    var miss = skipped ? [] : missingOf(w, L, d);
    /* 줄 이름 = 수업일 「10/22(목) 수업」 (주 시작일 대신 · 수업 요일이 없으면 「10/12~10/18」 · 20261030b) */
    var nm = L && L.date && !L.canceled ? Lesson.md(L.date) + ' 수업' : Lesson.md(w.week_start, false) + '~' + Lesson.md(Lesson.addDays(w.week_start, 6), false);
    /* 과정에 든 회차면 「7회차 · 10/24(토) ~ 10/25(일)」를 함께 (20261031a) */
    var cr = window.Course ? Course.roundOfClassWeek(st.cls, w.open_start) : null;
    if (cr) nm = Course.label(cr.course, cr.no) + ' · ' + nm;
    return '<div class="wkv-row' + (isNow ? ' is-now' : '') + (isNext ? ' is-next' : '') + (skipped ? ' is-skipped' : '') + (isTurn ? ' is-turn' : '') + '" role="button" tabindex="0" data-wo="' + esc(w.open_start) + '" aria-label="' + esc(nm) + ' 작성 화면 열기">' +
      '<div class="wkv-wk">' +
        '<div class="wkv-wk__name"><b>' + esc(nm) + '</b>' +
          (isNow ? ' <span class="wkv-tag wkv-tag--now">이번 주</span>' : isNext ? ' <span class="wkv-tag">다음 주</span>' : '') +
          (isTurn ? ' <span class="wkv-tag wkv-tag--turn">지금 보낼 차례</span>' : '') + '</div>' +
        '<div class="wkv-wk__date">' + dateHtml(L) + '</div>' +
      '</div>' +
      '<div class="wkv-status">' + (skipped ? '<span class="wkv-st wkv-st--skip">건너뜀</span>' : statusHtml(w, total)) + '</div>' +
      '<div class="wkv-body">' +
        '<div class="wkv-lesson">' + (w.lesson ? esc(firstLine(w.lesson)) : '<span class="wkv-muted">수업 내용 —</span>') +
          (w.draft ? ' <span class="wkv-tag wkv-tag--draft">초안</span>' : '') + '</div>' +
        '<div class="wkv-stats">' +
          '<span>배부 <b class="num">' + w.files.material + '</b> · 필수 <b class="num">' + w.files.required + '</b> · 선택 <b class="num">' + w.files.optional + '</b></span>' +
          '<span>영상 <b class="num">' + v.n + '</b>' + (parts ? ' <span class="wkv-muted">' + parts + '</span>' : '') + '</span>' +
          (isNext ? '' : '<span>출석 <b class="num">' + w.attend + '/' + total + '</b></span><span>' + rvText + '</span>') +
        '</div>' +
        (miss.length ? '<div class="wkv-miss">' + miss.map(function (m) {
          return m && m.why ? '<button type="button" class="wkv-miss__i wkv-why-b" data-wkv-why="' + esc(w.open_start) + '" aria-expanded="' + !!st.why[w.open_start] + '" title="누가 왜 빠졌는지 보기">' + esc(m.text) + ' ' + (st.why[w.open_start] ? '▴' : '▾') + '</button>'
            : '<span class="wkv-miss__i">' + esc(m) + '</span>';
        }).join('') + '</div>' : '') +
      '</div>' +
      '<div class="wkv-act">' +
        (skipped ? '<button class="btn btn--sm btn--ghost wkv-skip" type="button" data-wunskip="' + esc(lessonDay) + '" title="건너뛰기를 되돌립니다">되돌리기</button>'
          : canSkip ? '<button class="btn btn--sm btn--ghost wkv-skip" type="button" data-wskip="' + esc(lessonDay) + '" title="이 수업 레포트를 보내지 않고 넘깁니다 (기록은 남음)">건너뛰기</button>' : '') +
        '<button class="btn btn--sm" type="button" data-wv="' + esc(w.pub_week || '') + '" data-sid="' + esc(w.pub_sid || '') + '"' +
        (w.pub_sid ? ' title="이 수업 레포트를 학부모 화면으로 미리보기"' : ' disabled title="공개된 레포트가 없습니다"') + '>보기</button></div>' +
    '</div>';
  }

  function render() {
    var h = host();
    if (!h) return;
    var d = st.data;
    var head = '<div class="panel__head wkv-head">' +
        '<div class="wkv-head__text"><h2 class="panel__title">' + esc(st.cls || '반을 골라 주세요') + ' · 수업일 고르기</h2>' +
        '<p class="panel__hint">' + (d ? esc(schedText(d.schedule)) + ' · 학생 ' + d.total + '명' : '') + '</p></div>' +
        '<div class="spacer"></div>' +
        (st.cls ? '<button class="btn btn--primary" type="button" id="wkvThisWeek">레포트 작성</button>' : '') +
      '</div>';
    if (!st.cls) { h.innerHTML = head; return; }
    if (st.err === 'missing') {
      h.innerHTML = head + '<p class="panel__hint">주차 현황용 함수가 아직 없습니다. <code>migration-018-class-weeks.sql</code> 을 실행해 주세요. 그 전에도 [레포트 작성]으로 작성할 수 있습니다.</p>';
      return;
    }
    if (st.err) { h.innerHTML = head + '<p class="panel__hint">' + esc(st.err) + '</p>'; return; }
    if (!d) { h.innerHTML = head + '<p class="panel__hint">불러오는 중…</p>'; return; }
    var sched = schedOf(d);
    st.turn = window.Today && Today.ready && Today.ready() ? Today.sendState([st.cls]).unsent[0] || null : null;
    var shown = st.more ? d.weeks : d.weeks.slice(0, SHOW);
    var rest = d.weeks.length - shown.length;
    h.innerHTML = head +
      '<div class="wkv-list">' + shown.map(function (w) { return rowHtml(w, d, sched) + (st.why[w.open_start] ? whyHtml(w) : ''); }).join('') + '</div>' +
      (rest > 0 ? '<button class="btn wkv-more" type="button" id="wkvMore">이전 주 더 보기 (' + rest + '주)</button>' : '');
  }

  /* ============================================================
     빠진 학생 — 「공개 n/전체 · 발송 n/전체」 · 「레포트 발송 안 됨 n명」을 누르면 (20261102e)
       전체 = 그 반 다니는 학생(퇴원 처리 안 한 학생 · 수강 시작 전 신입생도 들어 있다 — staff_class_weeks 와 같은 기준)
       공개 = 그 주 공개된 레포트가 있는 학생 · 발송 = 그 주 「보냄」(sent) 기록이 있는 학생(레포트 안내 문자 성공 · 카톡)
       이유 — 수강 시작 전 · 퇴원(대상 제외) / 레포트 작성 전 · 작성 중(공개 안 함) / 번호 없음 / 문자 발송 실패(사유) · 바뀌지 않은 칸 / 보내는 중 · 아직 안 보냄
       이름 → 그 주 작성 화면의 그 학생 카드 · 발송 실패 → [다시 보내기](문자 발송 화면 · 그 학생 · 그 주 레포트 안내)
     ============================================================ */
  function weekOf(open) { return (st.data && st.data.weeks || []).find(function (x) { return x.open_start === open; }) || null; }
  function lessonDayOf(w) {
    var L = st.data ? Lesson.of(schedOf(st.data), w.open_start) : null;
    return L && L.date && !L.canceled ? L.date : w.week_start;
  }
  function phonesOf(s) {
    var ok = function (v) { return /^01[016789]\d{7,8}$/.test(Store.phoneDigits(v || '')); };
    return ok(s.studentPhone) || ok(s.parentPhone);          /* 두 번째 학부모 번호로는 보내지 않는다 (229) */
  }
  function toggleWhy(open) {
    if (st.why[open]) { delete st.why[open]; render(); return; }
    st.why[open] = true;
    var w = weekOf(open);
    if (w && !(st.whyData[open] && st.whyData[open].rows)) { st.whyData[open] = { loading: true }; loadWhy(w); }
    render();
  }
  function loadWhy(w) {
    var open = w.open_start, mon = w.week_start, to = Lesson.addDays(mon, 6), cls = st.cls, day = lessonDayOf(w);
    var list = (Store.getStudents() || []).filter(function (s) { return s.className === cls && !s.archived; });
    var ids = list.map(function (s) { return s.id; });
    if (!ids.length) { st.whyData[open] = { rows: [] }; render(); return Promise.resolve(); }
    var q = function (p) { return Promise.resolve(p).then(function (r) { return r && !r.error ? r.data || [] : null; }, function () { return null; }); };
    var c = SB.client;
    return Promise.all([
      q(c.from('published').select('student_id,week_start,visible').gte('week_start', mon).lte('week_start', to).in('student_id', ids)),
      q(c.from('sent').select('student_id,week_start').gte('week_start', mon).lte('week_start', to).in('student_id', ids)),
      q(c.from('entries').select('student_id,week_start,comment,attend_status').gte('week_start', mon).lte('week_start', to).in('student_id', ids)),
      q(c.from('sms_log').select('student_id,target,status,error,mark_week,created_at,test').gte('mark_week', mon).lte('mark_week', to).in('student_id', ids).order('created_at', { ascending: false }))
    ]).then(function (res) {
      if (st.cls !== cls) return;
      var pub = {}, snt = {}, ent = {}, log = {};
      (res[0] || []).forEach(function (r) { if (r.visible !== false) pub[r.student_id] = 1; });
      (res[1] || []).forEach(function (r) { snt[r.student_id] = 1; });
      (res[2] || []).forEach(function (r) { if (String(r.comment || '').trim() || r.attend_status) ent[r.student_id] = 1; });
      (res[3] || []).forEach(function (r) { if (!r.test && !log[r.student_id]) log[r.student_id] = r; });     /* 가장 최근 한 줄 */
      var rows = [];
      list.slice().sort(function (a, b) { return (a.name || '').localeCompare(b.name || '', 'ko'); }).forEach(function (s) {
        if (pub[s.id] && snt[s.id]) return;
        var r = { sid: s.id, name: s.name || '', why: '', kind: '' };
        if (s.startOn && s.startOn > day) { r.why = '수강 시작 전(' + Lesson.md(s.startOn, false) + ' 시작) · 대상 제외'; r.kind = 'out'; }
        else if (s.leftOn && s.leftOn < day) { r.why = '퇴원(마지막 수업 ' + Lesson.md(s.leftOn, false) + ') · 대상 제외'; r.kind = 'out'; }
        else if (!pub[s.id]) { r.why = ent[s.id] ? '작성 중(공개 안 함)' : '레포트 작성 전'; r.kind = 'write'; }
        else if (!phonesOf(s)) { r.why = '번호 없음(학생 · 학부모)'; r.kind = 'phone'; }
        else if (log[s.id] && log[s.id].status === 'fail') {
          var er = String(log[s.id].error || '').trim();
          if (/바뀌지 않은 칸/.test(er)) { r.why = '바뀌지 않은 칸이 있어 보내지 않음'; r.kind = 'left'; }
          else { r.why = '문자 발송 실패(' + (er ? er.slice(0, 40) : '이유 모름') + ')'; r.kind = 'fail'; }
        }
        else if (log[s.id] && log[s.id].status === 'pending') { r.why = '보내는 중'; r.kind = 'wait'; }
        else { r.why = '공개함 · 아직 안 보냄'; r.kind = 'unsent'; }
        rows.push(r);
      });
      st.whyData[open] = { rows: rows, err: res.some(function (x) { return x === null; }) };
      render();
    });
  }
  function whyHtml(w) {
    var open = w.open_start, d = st.whyData[open] || { loading: true };
    var body = d.loading ? '<p class="wkv-why__hint">불러오는 중…</p>'
      : !d.rows.length ? '<p class="wkv-why__hint">빠진 학생이 없습니다' + (d.err ? ' (일부 기록을 불러오지 못했습니다)' : '') + '.</p>'
      : '<ul class="wkv-why__list">' + d.rows.map(function (r) {
          return '<li class="wkv-why__r wkv-why__r--' + r.kind + '">' +
            '<button type="button" class="wkv-why__n" data-wkv-open="' + esc(r.sid) + '" title="이 학생 레포트 작성 화면 열기">' + Profile.nameHtml({ id: r.sid, name: r.name }, { narrow: true }) + '</button>' +
            '<span class="wkv-why__t">' + esc(r.why) + '</span>' +
            (r.kind === 'fail' || r.kind === 'unsent' ? '<button type="button" class="btn btn--sm wkv-why__re" data-wkv-resend="' + esc(r.sid) + '">' + (r.kind === 'fail' ? '다시 보내기' : '보내기') + '</button>' : '') +
            '</li>';
        }).join('') + '</ul>' + (d.err ? '<p class="wkv-why__hint">일부 기록을 불러오지 못해 이유가 정확하지 않을 수 있습니다.</p>' : '');
    return '<div class="wkv-why" data-why-for="' + esc(open) + '" role="region" aria-label="공개 · 발송이 안 된 학생">' + body + '</div>';
  }
  function openStudent(open, sid) {
    Promise.resolve(Writer.openWeek(open)).then(function () { setTimeout(function () { if (Writer.goEntry) Writer.goEntry(sid); }, 60); });
  }
  /* [다시 보내기] — 문자 발송 화면을 그 학생 · 그 주 레포트 안내로 (보내기 전 받는 사람 · 글을 한 번 더 본다) */
  function resend(open, sid) {
    var w = weekOf(open);
    if (!window.Sms || !Sms.open || !w) return;
    Sms.open({ students: [sid], week: w.open_start, from: 'send', to: 'both' });
  }

  function thisWeekStart() {
    var d = st.data;
    var w = d && d.weeks.find(function (x) { return x.week_start === d.this_week; });
    return w ? w.open_start : Store.thisWeek().start;
  }

  function onClick(e) {
    var rd = e.target.closest('[data-round]');
    if (rd && window.Course && Course.isKey(st.cls)) { Writer.openWeek(Course.weekOfRound(Course.byKey(st.cls), +rd.dataset.round)); return; }
    var mm = e.target.closest('[data-rc-month]');
    if (mm && st.month) {
      var y = +st.month.slice(0, 4), m = +st.month.slice(5, 7) + Number(mm.dataset.rcMonth);
      if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
      st.month = y + '-' + String(m).padStart(2, '0');
      renderCourse();
      return;
    }
    if (e.target.closest('#wkvThisWeek')) { Writer.openWeek(thisWeekStart(), true); return; }   /* 사람이 고른 주 — 반을 바꿔도 그대로 (20261230a) */
    var sk = e.target.closest('[data-wskip]');
    if (sk) { if (window.Skips) Skips.skip(st.cls, sk.dataset.wskip); return; }
    var us = e.target.closest('[data-wunskip]');
    if (us) { if (window.Skips) Skips.unskip(st.cls, us.dataset.wunskip, true); return; }
    if (e.target.closest('#wkvMore')) { st.more = true; render(); return; }
    var wy = e.target.closest('[data-wkv-why]');
    if (wy) { toggleWhy(wy.dataset.wkvWhy); return; }
    var wo = e.target.closest('[data-wkv-open]');
    if (wo) { var box = wo.closest('[data-why-for]'); openStudent(box.dataset.whyFor, wo.dataset.wkvOpen); return; }
    var rs = e.target.closest('[data-wkv-resend]');
    if (rs) { resend(rs.closest('[data-why-for]').dataset.whyFor, rs.dataset.wkvResend); return; }
    if (e.target.closest('.wkv-why')) return;
    var v = e.target.closest('[data-wv]');
    if (v) {
      if (!v.disabled && v.dataset.sid && window.Preview) Preview.open(v.dataset.sid, 'parent', 'report', v.dataset.wv);
      return;
    }
    var row = e.target.closest('[data-wo]');
    if (row) Writer.openWeek(row.dataset.wo, true);
  }

  function init() {
    var h = host();
    if (!h) return;
    h.addEventListener('click', onClick);
    h.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-wo]')) {
        e.preventDefault();
        Writer.openWeek(e.target.dataset.wo, true);
      }
    });
    /* 레포트 발송 → 1 작성을 열 때 · 주차 현황으로 오거나 반을 바꾸면 새로 */
    document.addEventListener('jt:tab', function (e) {
      if (e.detail.index === 1 && Writer.mode() === 'weeks') load(Writer.currentClass());
    });
    window.addEventListener('jt:write-mode', function () {
      if (Writer.mode() === 'weeks') load(Writer.currentClass());
    });
    window.addEventListener('jt:courses', function () {
      if (window.Writer && Writer.mode() === 'weeks' && !$('#panel-write').hidden) load(Writer.currentClass());
    });
    window.addEventListener('jt:today', function () {
      if (window.Writer && Writer.mode() === 'weeks' && !$('#panel-write').hidden && st.data) render();
    });
    window.addEventListener('jt:skips', function () {
      if (window.Writer && Writer.mode() === 'weeks' && !$('#panel-write').hidden && st.data) render();
    });
    window.addEventListener('jt:schedule-changed', function () {
      if (Writer.mode() === 'weeks' && !$('#panel-write').hidden) load(Writer.currentClass());
    });
  }

  init();

  window.WeeksView = { load: load, state: function () { return st; } };

})();

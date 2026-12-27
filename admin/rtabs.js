/* ============================================================
   rtabs.js — 위쪽 탭 6개 (20261029a · 「레포트 발송」 단계 버튼 20261030e · 「문자 발송」 20261031m)

   오늘 · 레포트 발송 · 문자 발송 · 학생 · 교재 · 더보기 (번호 없음)
     · app.js 의 UI.selectTab(번호)를 그대로 쓴다
       (0 명단 · 1 작성 · 2 공개 · 3 발송 · 4 반 공지 · 5 교재 · 6 필기 노트 · 7 오늘 · 8 출석부 · 9 문자 발송).
     · 문자 발송 = 보내기 · 자주 쓰는 문구 · 보낸 기록 · 연결 상태 (안쪽 작은 탭은 sms.js)
       예전 탭 단추(#tab-write …)는 같은 id 로 안쪽 단계 · 화면 단추가 되었다 — 주소(#tab=write …)와 뒤로가기도 그대로 맞는다.
     · 레포트 발송 = 작성 · 공개 · 발송 세 단계. 맨 위 주차 띠(write.js)를 세 단계가 함께 쓰고, 그 아래 「작성 ── 공개 ── 발송」.
       지금 단계만 강조하고, 단계마다 그 반 그 주 진행(작성 n/전체 · 공개 n/전체 · 발송 n/전체)을 작게.
       주를 바꾸면(띠 ◀ ▶ · 날짜 직접 고르기 · 이번 주로) 세 단계가 같은 주를 본다 (jt:report-week).
     · 학생 = 명단 / 필기 노트 두 화면.
     · 더보기 = 반 공지 · 시험 관리 · 과정 관리 · 운영진 · 설정 · 사용 설명서.
     · 배지 — 「오늘」 급함 학생 수(today.js) · 레포트 발송 = 수업일 +n일(설정)이 지나도 안 보낸 학생 수(today.js · 「오늘」 급함과 같은 기준 · 20261029f)
   ============================================================ */

(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var REPORT = [1, 2, 3], STUDENTS = [0, 6, 8];          /* 학생 = 명단 · 필기 노트 · 출석부 (20261031i) */
  var last = { report: 1, students: 0 };
  var cur = -1;
  var counts = { week: '', pub: null, run: 0 };

  function active() {
    var ids = ['tab-roster', 'tab-write', 'tab-publish', 'tab-send', 'tab-notice', 'tab-book', 'tab-photo', 'tab-today', 'tab-attbook', 'tab-sms'];
    for (var i = 0; i < ids.length; i++) {
      var t = document.getElementById(ids[i]);
      if (t && t.getAttribute('aria-selected') === 'true') return i;
    }
    return -1;
  }

  function sync(idx) {
    cur = idx;
    var inReport = REPORT.indexOf(idx) !== -1, inStudents = STUDENTS.indexOf(idx) !== -1;
    if (inReport) last.report = idx;
    if (inStudents) last.students = idx;
    $('#grp-report').setAttribute('aria-selected', String(inReport));
    $('#grp-students').setAttribute('aria-selected', String(inStudents));
    $('#grp-more').setAttribute('aria-selected', String(idx === 4));
    $('#reportHead').hidden = !inReport;
    $('#studentsNav').hidden = !inStudents;
    document.body.classList.toggle('in-report', inReport);
    document.body.classList.toggle('report-step-write', idx === 1);
    updateCounts();
  }

  /* ---------- 위쪽 묶음 탭 ---------- */
  /* 「레포트 발송」 — 다른 화면에서 들어올 때, 그날 처음이거나 보던 레포트를 다 보냈으면 보낼 차례인 레포트를 연다 (write.js · 20261031h) */
  $('#grp-report').addEventListener('click', function () {
    if (REPORT.indexOf(cur) === -1 && window.Writer && Writer.autoOpen && Writer.autoOpen()) return;
    UI.selectTab(last.report);
  });
  $('#grp-students').addEventListener('click', function () { UI.selectTab(last.students); });
  $('#grp-more').addEventListener('click', function () { Layer.show($('#moreMenu')); });

  /* ---------- 더보기 ---------- */
  function closeMore(then) {
    $('#moreMenu').close();
    /* 메뉴를 닫으며 지운 뒤로가기 기록(nav.js)이 먼저 끝난 다음에 다음 창을 연다 */
    if (then) setTimeout(then, 60);
  }
  /* 반 공지 — 메뉴를 먼저 닫고(뒤로가기 기록 정리) 그다음 화면을 연다. app.js 의 바로 열기는 막는다 */
  $('#moreMenu').addEventListener('click', function (e) {
    if (!e.target.closest('#tab-notice')) return;
    e.stopPropagation();
    closeMore(function () { UI.selectTab(4); });
  }, true);
  $('#moreMenu').addEventListener('click', function (e) {
    var b = e.target.closest('[data-more]');
    if (!b) return;
    var k = b.dataset.more;
    if (k === 'guide') { closeMore(); return; }                         /* 새 창으로 링크가 열린다 */
    if (k === 'exams') closeMore(function () { $('#btnExams').click(); });
    if (k === 'settings') closeMore(function () { $('#tdSettingsBtn').click(); });
    if (k === 'staff') closeMore(function () { if (window.Staff) Staff.open(); });
    if (k === 'leaves') closeMore(function () { if (window.Leaves) Leaves.open(); });          /* 퇴원 기록 (leaves.js · 20261101s) */
    if (k === 'course') closeMore(function () { if (window.Course) Course.openManage(); });
    if (k === 'a2hs') closeMore(function () { if (window.A2HS) A2HS.how('coach'); });
    if (k === 'finish') closeMore(function () { if (window.FinishAdmin) FinishAdmin.open(); });          /* 🏁 완주증 (20261114a) */
    if (k === 'weeknote') closeMore(function () { if (window.WeekNoteAdmin) WeekNoteAdmin.open(); });   /* 📋 이번 주 알림장 (20261227g) */
    if (k === 'trial') closeMore(function () { if (window.TrialAdmin) TrialAdmin.open(); });             /* 🧪 체험반 (20261225h) */
    if (k === 'online') closeMore(function () { if (window.OnlineClass) OnlineClass.openImport(); });     /* 📥 온라인 반 가져오기 (20261113f) */
  });
  $('#moreMenuClose').addEventListener('click', function () { $('#moreMenu').close(); });

  /* 홈 화면 앱 (20261101k · a2hs.js) — 로그인한 직후 첫 화면 맨 위 「📱 홈 화면에 추가하면 앱처럼 바로 열려요」 (휴대폰 · 앱으로 연 게 아닐 때)
     서비스워커는 코치룸 범위(admin/sw.js)로 따로 */
  window.addEventListener('jt:loaded', function () { if (window.A2HS) A2HS.band($('#appRoot'), 'coach'); });
  if (window.A2HS) A2HS.register('sw.js');

  /* ---------- 주차 띠 ⋯ — 날짜 직접 고르기 · 이번 주로 ---------- */
  $('#btnWbarMore').addEventListener('click', function () { Layer.show($('#weekPickModal')); });
  $('#weekPickClose').addEventListener('click', function () { $('#weekPickModal').close(); });
  $('#btnThisWeek').addEventListener('click', function () { setTimeout(function () { if ($('#weekPickModal').open) $('#weekPickModal').close(); }, 0); });

  /* [← 주차 목록] 은 공개 · 발송에서 눌러도 작성 단계의 주차 목록으로 */
  $('#btnWbarBack').addEventListener('click', function () { if (cur !== 1) UI.selectTab(1); });

  /* ---------- 같은 주 — 띠에서 주를 바꾸면 세 단계에 알린다 ---------- */
  var lastWeek = '';
  function weekNow() {
    var d = window.Writer && Writer.current && Writer.current();
    return (d && d.weekStart) || '';
  }
  function checkWeek() {
    var w = weekNow();
    if (w && w !== lastWeek) {
      lastWeek = w;
      window.dispatchEvent(new CustomEvent('jt:report-week', { detail: { week: w } }));
      updateCounts();
    }
  }

  /* ---------- 단계마다 진행 — 그 반 그 주 (반을 안 골랐으면 모든 학생) ---------- */
  function classStudents() {
    var cls = window.Writer && Writer.currentClass ? Writer.currentClass() : '';
    var list = (window.UI ? UI.activeStudents(weekNow()) : Store.activeStudents(weekNow())) || [];
    /* 과정이면 그 회차에 같은 주로 쓰는 반들 (course.js · 20261031a) */
    if (cls && window.Course && Course.isKey(cls)) return list.filter(function (s) { return Course.inScope(cls, (s.className || '').trim(), weekNow()); });
    return cls ? list.filter(function (s) { return (s.className || '').trim() === cls; }) : list;
  }
  function updateCounts() {
    if (!$('#rstepWrite')) return;
    if (REPORT.indexOf(cur) === -1) return;
    var list = classStudents(), n = list.length;
    /* 「작성 중 / 작성 완료」 구분은 없앴다 — 단계 숫자는 공개 · 발송 두 개만 (20261030a) */
    $('#rstepWrite').textContent = '';
    var w = weekNow();
    if (!w || !window.DB || !DB.weekSendData) { $('#rstepPublish').textContent = $('#rstepSend').textContent = ''; return; }
    var run = ++counts.run;
    DB.weekSendData(w).then(function (x) {
      if (run !== counts.run) return;
      var pub = list.filter(function (s) { return x.published[s.id]; }).length;
      var sent = list.filter(function (s) { return x.published[s.id] && x.sent[s.id]; }).length;
      /* 「2 공개 11/11 ✓」 「3 발송 11/11 ✓」 — 끝난 단계는 초록 ✓ (작성은 반 전원이 공개되면 끝난 것으로 · 20261030e) */
      var mark = function (el, btn, a, done) {
        el.innerHTML = a === null ? '' : a + (done ? ' <b class="rstep__ok">✓</b>' : '');
        el.classList.toggle('is-done', done);
        $(btn).classList.toggle('is-done', done);
      };
      mark($('#rstepWrite'), '#tab-write', n && pub === n ? '' : null, !!n && pub === n);
      mark($('#rstepPublish'), '#tab-publish', n ? pub + '/' + n : null, !!n && pub === n);
      mark($('#rstepSend'), '#tab-send', n ? sent + '/' + n : null, !!n && sent === n);
    }, function () {});
  }

  document.addEventListener('jt:tab', function (e) { sync(e.detail.index); setTimeout(checkWeek, 0); });
  window.addEventListener('jt:write-nav', function () { setTimeout(checkWeek, 0); setTimeout(updateCounts, 0); });
  window.addEventListener('jt:write-mode', function (e) {
    document.body.classList.toggle('write-weeks', !!(e.detail && e.detail.mode === 'weeks'));
    setTimeout(checkWeek, 0);
  });
  window.addEventListener('jt:refreshed', function () { if (REPORT.indexOf(cur) !== -1) updateCounts(); });
  window.addEventListener('jt:remote', function (e) {
    var t = e.detail && e.detail.table;
    if (REPORT.indexOf(cur) !== -1 && (t === 'published' || t === 'sent' || t === 'entries')) updateCounts();
  });
  window.addEventListener('jt:loaded', function () {
    setTimeout(function () {
      document.body.classList.add('is-app');            /* 휴대폰 아래 탭 줄만큼 아래 여백 (style.css) */
      document.body.classList.toggle('write-weeks', !!(window.Writer && Writer.mode && Writer.mode() === 'weeks'));
      sync(active()); lastWeek = weekNow();
    }, 0);
  });
  /* 레포트 발송 → 1 작성에서 입력하면 작성 수가 바뀐다 (저장된 뒤 1초 안에 한 번) */
  var t0 = null;
  document.addEventListener('input', function () {
    if (cur !== 1) return;
    clearTimeout(t0); t0 = setTimeout(updateCounts, 1000);
  });

  window.RTabs = { sync: sync, counts: updateCounts, week: weekNow, current: function () { return cur >= 0 ? cur : active(); } };
})();

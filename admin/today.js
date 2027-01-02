/* ============================================================
   today.js — 마라톤 코치룸 「오늘」 총괄 (로그인 첫 화면)

   · 서버 함수 coach_today() 한 번으로 반 · 학생을 받고, 최근 6주 보낸 표시(sent)를 한 번 더 읽는다.
   · 맨 위 「오늘 할 일」 — 발송 안 한 레포트가 있는 반만 「목동반 · 10/20 레포트 안 보냄 12명 [보내기]」, 없으면 「오늘 할 일 없음」 (20261030e)
   · 반 카드 (촘촘하게 위아래로) — 반 이름 · 인원 / 최근 3번 수업 레포트 칩(보낸 학생 %) / 「수업일 10/29(목)」 · 「수업까지 D-3!」 / [전체 문자 발송] [레포트 작성]
       칩: 100% 초록 · 1~99% 주황 「64% · 안 보냄 4명」 · 0% 빨강 · 수업 당일 회색 「작성 중」 — 누르면 그 수업 발송 화면
       수업일이 없으면 [수업일 미정 · 수업 요일 정하기] → 그 반 작성 화면의 수업 요일 칸
     「학생 11명 보기 ▾」 — 누르면 전원 (펼친 반은 이 기기에 기억). 학생 줄 = 이름 · 「과제 n/5일」 · 상담 카드 · 문자 · 미리보기 둘
   · 과제는 서버가 미리 받아 둔 저장본(app_records · app-sync · 20261106h)을 읽는다 · 저장본이 없을 때만 예전처럼 app-report 함수로 (appfetch.js · 미리보기와 같은 기록을 같이 씀).
     그 반 지난 수업(L) 전 일주일 L-7 ~ L-1 의 평일 중 제출한 날 (토 · 일 주중 복습은 세지 않는다 · 러닝노트 레포트와 같은 AppWeek).
     불러온 값은 30분 동안 이 화면 메모리에만 둔다(브라우저에 저장하지 않는다).
   · 탭 배지 — 「오늘」 · 「레포트 발송」 모두 발송 안 한 레포트 학생 수 (수업 당일은 빼고). 금액은 이 화면에 넣지 않는다.
   ============================================================ */

(function () {
  'use strict';

  var $ = UI.$, $$ = UI.$$;
  var CFG = window.CONFIG;
  function sb() { return SB.client; }
  function toast(m, k) { UI.toast(m, k); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function isMissing(e) { return /does not exist|Could not find the|schema cache/i.test((e && e.message) || ''); }

  var APP_TTL = 30 * 60 * 1000;

  var st = { data: null, loading: false, last: 0, open: {}, role: '', settingsAt: '', links: null, linksAt: '' };

  /* 링크 전환 기간 (migration-015) — 학부모 링크로도 입력 허용. 켜져 있는 동안 맨 위에 알림 */
  function loadLinks() {
    return DB.getSettingRow('links').then(function (row) {
      st.links = row ? (row.value || {}) : null;
      st.linksAt = (row && row.updated_at) || '';
      if (st.data) render();
    }, function () { st.links = null; });
  }
  function transitionHtml() {
    if (!st.links || st.links.parentWrite === false) return '';
    return '<div class="td-transition">🔁 <b>전환 기간</b> — 학부모 링크로도 복습테스트 · 필기 사진 입력이 됩니다. ' +
      '학생 → 명단에서 반마다 [학생 링크 모두 복사]로 학생 링크를 다 보내면 <b>끄세요</b>.' +
      (st.role ? ' <button type="button" class="btn btn--sm" id="tdTransitionOpen">설정에서 끄기</button>' : ' (「설정」에서 끕니다)') +
      '</div>';
  }
  var app = {};                     /* 학생 id → { rate, ok, at } */
  var appRun = 0;

  /* ---------- 불러오기 ---------- */

  function load(force) {
    if (st.loading || $('#appRoot').hidden) return;            /* 로그아웃된 뒤에는 부르지 않는다 */
    if (!force && Date.now() - st.last < 10000) return;
    st.loading = true;
    st.last = Date.now();
    if (!st.data) $('#tdBody').innerHTML = '<p class="panel__hint">불러오는 중…</p>';
    Promise.all([sb().rpc('coach_today'), DB.getSettingRow('dashboard').catch(function () { return null; }), loadRecentSent(), loadCare(), loadFails(), loadAppAdmin(), null, loadUserLinks()]).then(function (res) {
      var r = res[0];
      if (r.error) throw new Error(r.error.message);
      st.dash = (res[1] && res[1].value) || {};
      st.data = prepare(r.data);
      st.classes = classList(st.data);
      /* 저장본은 명단을 받은 뒤 이 화면 학생만 (20261211c · 전체 표를 읽지 않음) */
      return fetchStore().then(function (rows) { res[6] = rows; return res; });
    }).then(function (res) {
      st.loading = false;
      /* 저장본이 있으면 그것만 — 앱 서버에 묻지 않는다 (20261106h) */
      var saved = res[6], firstStore = !STORE.on && !!saved && saved.some(function (x) { return x.lite; });
      if (firstStore) { STORE.on = true; try { localStorage.removeItem(CACHE_KEY); } catch (e0) {} }
      if (STORE.on) applyStore(saved || [], firstStore);
      render();
      loadApp();
      window.dispatchEvent(new CustomEvent('jt:today'));       /* 레포트 발송 — 반 고르기 「안 보냄 n」 · 지금 보낼 차례 (write.js · weeks.js · 20261031h) */
    }).catch(function (e) {
      st.loading = false;
      $('#tdBody').innerHTML = '<div class="empty-state">' + (isMissing(e)
        ? '「오늘」 화면용 함수가 아직 없습니다. Supabase SQL Editor 에서 <code>migration-007-dashboard.sql</code> 을 먼저 실행해 주세요.'
        : (window.ErrKo ? ErrKo.html(e, { retry: 'data-td-retry', staff: true }) : '불러오지 못했습니다 — ' + esc(e.message))) + '</div>';
    });
  }

  /* ---------- 최근 수업 레포트 발송 (20261030e) ----------
     최근 6주 동안 보낸 표시(sent)를 한 번에 — 주 시작일 → { 학생 id: 보낸 시각 }.
     반마다 최근 3번 수업일로 「그 수업 레포트를 보낸 학생 / 반 학생」을 센다 (반 + 수업일 단위) */
  st.recent = {};
  st.todoOpen = {};
  st.vids = null;              /* 반|주 → 반 전체 수업 영상 수 (20261101o · 레포트 칩 「영상 없음」) */
  function loadVids(from) {
    return Promise.resolve(sb().from('lesson_videos').select('class_name,week_start,student_ids').gte('week_start', from)).then(function (r) {
      if (!r || r.error) { st.vids = null; return; }
      var m = {};
      (r.data || []).forEach(function (x) { if (!(x.student_ids || []).length) { var k = (x.class_name || '').trim() + '|' + x.week_start; m[k] = (m[k] || 0) + 1; } });
      st.vids = m;
    }, function () { st.vids = null; });
  }
  /* 「영상 연결하기」로 넣으면 — 그 반 그 주는 영상 있음 (표시는 vidlink.js 가 바로 지운다) */
  window.addEventListener('jt:video-linked', function (e) { var d = e.detail || {}; if (st.vids && d.cls) st.vids[d.cls + '|' + d.week] = (st.vids[d.cls + '|' + d.week] || 0) + 1; });
  function loadRecentSent() {
    var from = Lesson.addDays(DDay.today(), -42);
    loadVids(from);
    return sb().from('sent').select('week_start,student_id,sent_at').gte('week_start', from).then(function (r) {
      if (r.error) return;
      var m = {};
      (r.data || []).forEach(function (x) { (m[x.week_start] = m[x.week_start] || {})[x.student_id] = x.sent_at || true; });
      st.recent = m;
    }, function () {});
  }

  /* 보낸 시각 — 오늘이면 18:09, 아니면 10/22 18:09 */
  function sentAt(iso) {
    var d = new Date(iso), now = new Date();
    var hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return d.toDateString() === now.toDateString() ? hm : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm;
  }

  /* 서버 값 그대로 (작성 완료 판정은 없앴다 · 20261030a) */
  /* 퇴원 표시 · 퇴원일이 지난 학생은 「오늘」 학생 목록에서 뺀다 (퇴원일을 지우면 다시 · 20261031i) */
  function prepare(d) {
    if (d && d.students) {
      /* 앱 학생 id 로 연결된 학생 (20261110m · migration-102) — 공유 코드가 없어도 과제 기록이 있다 · 반 코드 바꾸기 경고에서는 뺀다 */
      d.students.forEach(function (s) { if (st.appUser[s.id]) { s.appUser = true; if (!s.app) s.app = 'user'; } });
      st.allStudents = d.students; d.students = activeOnly(d.students);
    }
    return d;
  }
  st.appUser = {};
  function loadUserLinks() {
    var c = sb();
    if (!c || !c.from) return Promise.resolve();
    var q;
    /* 칸 이름을 고르지 않고 * 로 — 102 전(app_user_id 없음)에도 오류 없이 빈 값 · 1000줄 넘어도 sb-page.js 가 끝까지 (20261211d) */
    try { q = c.from('student_links').select('*'); } catch (e) { return Promise.resolve(); }
    return Promise.resolve(q).then(function (r) {
      var m = {};
      if (r && !r.error && Array.isArray(r.data)) r.data.forEach(function (x) { if (x && x.app_user_id) m[x.student_id] = 1; });
      st.appUser = m;
    }, function () {});
  }
  /* 종강한 반 (20261106c) — 종강일이 지나고 마지막 수업 레포트까지 보내거나 건너뛴 뒤에 「오늘」 · 발송 차례에서 뺀다 (기록 · 러닝노트는 그대로)
     그 전까지는 다른 반처럼 할 일 · 배지 · 발송 차례 · 반 카드(「종강 · 마지막 레포트 남음」)에 나온다.
     Store.isEnded(날짜 기준)는 그대로 — 챙길 학생은 종강일 다음 날부터 빠진다. 필기 · 수업 전 자동 문자는 서버(end_on >= 오늘)가 따로 멈춘다 */
  function activeOnly(list) {
    var by = {};
    Store.getStudents().forEach(function (s) { by[s.id] = s; });
    var act = (list || []).filter(function (s) { var x = by[s.id]; return !x || Store.isActiveOn(x); });
    return act.filter(function (s) { return !classGone(s.class_name, act); });
  }
  /* 마지막 수업 레포트 칩 — 다 보냈거나 건너뛰었거나 보낼 학생 · 수업이 없으면 null */
  function lastReportLeft(cls, rows) {
    var d = recentLessons(cls, 1)[0];
    if (!d) return null;
    var mine = (rows || st.allStudents || []).filter(function (s) { return (s.class_name || '') === cls; });
    if (!mine.length) return null;
    var x = chipOf({ name: cls, rows: mine }, d);
    return x.kind === 'part' || x.kind === 'none' ? x : null;
  }
  function classGone(cls, rows) { return !!cls && Store.isEnded(cls) && !lastReportLeft(cls, rows); }

  /* ---------- 과제 기록 불러오기 (20261031g) ----------
     예전: 학생마다 app-report 를 따로(6명씩) → 32명이면 약 6초 · 다시 열어도 처음부터
     지금: 반마다 한 번(app-report ?codes= · 함수 안에서 8명씩 동시에) · 반 여러 개를 함께
           받은 기록은 이 기기에 10분 동안 기억(mhub.appCache · 최근 70일만) → 10분 안에 다시 열면 바로 보이고, 뒤에서 조용히 새로 받아 바뀐 칸만 고친다
           「오늘」을 보고 있는 동안 5분마다 다시 받는다(다른 탭 · 다른 창이면 멈춤) · 반 카드 오른쪽 위 「과제 10:35 기준 · 새로고침」
           다시 받는 동안에는 칸만 바꾼다(깜빡이거나 줄 순서가 바뀌지 않게) · 처음 받을 때만 「과제 기록 불러오는 중 3/11」
     [다시 시도] · 링크를 새로 넣은 학생 한 명은 예전처럼 학생 하나로 (appfetch.js · 미리보기와 같은 기록)
     20261106h — 서버가 미리 받아 저장(app_records · app-sync · migration-065) → 화면은 저장본만 읽는다 (아래 STORE).
                 앱 서버에는 묻지 않는다 · 「과제 기록 10분 전 기준」 · 반 카드 · 학생 줄 [새로고침]은 그 반 · 그 학생만 서버가 다시 받아 저장.
                 저장 표가 아직 없거나 비어 있을 때만(065 전 · 첫 예약 전) 아래 예전 길 */
  var CACHE_KEY = 'mhub.appCache', CACHE_TTL = 10 * 60 * 1000, REFRESH_MS = 5 * 60 * 1000, KEEP_DAYS = 70;
  var appMeta = { at: 0, shown: 0, busy: false, cacheRead: false };     /* at = 마지막으로 새로 받은 때 · shown = 지금 보이는 기록의 때(기억한 것이면 그때) */
  var appProg = { done: 0, total: 0, start: 0, timer: null };
  function readCache() { try { var m = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } }
  function writeCache(m) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(m)); }
    catch (e) { try { localStorage.removeItem(CACHE_KEY); } catch (e2) {} }        /* 가득 차면 비운다 (다음에 새로 받는다) */
  }
  /* 기억할 때는 최근 70일만 (세 기간 · 날짜별 표에 충분) */
  function trimData(d) {
    var cutD = Lesson.addDays(DDay.today(), -KEEP_DAYS);
    var cal = (d.calendar || []).filter(function (c) { return c && c.date >= cutD; });
    var orders = {};
    cal.forEach(function (c) { if (c.order) orders[c.order] = 1; });
    return Object.assign({
      who: String(d.who || ''),
      classTitle: String(d.classTitle || '').slice(0, 120),
      calendar: cal,
      lectures: (d.lectures || []).filter(function (l) { return l && orders[l.order]; }).map(function (l) { return { order: l.order, title: l.title, videosDone: l.videosDone, videosTotal: l.videosTotal }; }),
      history: (d.history || d.recent || []).filter(function (h) { return h && (orders[h.order] || String(h.submittedAt || '').slice(0, 10) >= cutD); })
        .map(function (h) { return { title: h.title, order: h.order, submittedAt: h.submittedAt, late: h.late }; })
    }, window.AppCls && AppCls.keep ? AppCls.keep(d, cutD) : {});   /* 반이 둘 이상이면 반 정보 · 반별 달력도(fixed 의 AppCls.view 가 셈 반을 고름 · 20261229i) */
  }
  /* app-report 답 → 학생 칸 상태 · 앱 링크가 없음(nolink) · 만료(expired) = 「+ 과제 링크 연결」 · 그 밖의 실패 = 「못 불러옴 · 다시 시도」 */
  function entryOf(res) {
    var dt = res && res.ok && res.data ? res.data : null, why = (res && res.reason) || '';
    return dt ? { ok: true, data: trimData(dt), at: Date.now() }
      : why === 'nolink' || why === 'expired' ? { ok: false, need: true, reason: why, data: null, at: Date.now() }
      : { ok: false, failed: true, reason: why, data: null, at: Date.now() };
  }
  /* 과제 수정 (hwfix.js · migration-038 · 20261031j) — 앱 기록(raw)은 그대로 두고 고친 값을 덮은 것(data)으로 센다 */
  /* at = 앱 기록을 받은 시각 — 그 한국 날짜 뒤 · 오늘 앞 평일의 안 낸 칸은 「집계 중」(SyncPend · 세지 않음 · 20261222h) */
  function fixed(sid, raw, at) {
    /* 앱 반이 둘 이상이면 셈 반(특강 아닌 반) 기록만 — 규칙 한 곳 AppCls (20261229h) · 온라인 반 학생은 예전 기록 그대로(구간 · 환급 셈 그대로) */
    var sv = stu(sid), onl = !!(sv && window.OnlineClass && OnlineClass.isOnline && OnlineClass.isOnline(sv.class_name || sv.className));
    raw = raw && window.AppCls ? AppCls.view(raw, onl) : raw;
    var d = withStart(sid, raw && window.HwFix ? HwFix.apply(sid, raw) : raw);
    if (d && window.AppWeek && AppWeek.bind) { var s0 = stu(sid); d = AppWeek.bind(d === raw ? Object.assign({}, d) : d, function () { return ruleOfCls(s0 && (s0.class_name || s0.className)); }); }   /* 그 학생 현강 반 기준 · 셀 때마다(반 일정이 나중에 와도 · 20261229e) */
    return d && at && window.SyncPend ? SyncPend.mark(d, at, DDay.today()) : d;
  }
  /* 반 → 쉬는 날 규칙 { dow } (그 반 정해 둔 수업 요일 · 평일이면 AppWeek 가 켬 · 토 · 일 · 모름 = 꺼짐) — 판단은 AppWeek 한 곳 */
  function ruleOfCls(cls) {
    var sc = cls && Store.schedOf ? Store.schedOf(cls) : null, R = sc && sc.dow != null ? { dow: sc.dow, hw: sc.hw || null } : null;   /* 반 과제 요일(hw · migration-257) — AppWeek.ruleOf 가 판단 */
    if (R && window.AppWeek && AppWeek.ruleOf && !AppWeek.ruleOf(R)) R = null;
    /* 그 반 학생 앱 달력이 수업 요일을 강 번호 0 으로 주는 반만(과반 · AppWeek.fits · 서버 note-remind 와 같은 조건 · 20261229f) */
    if (R && window.AppWeek && AppWeek.fits) {
      var yes = 0, no = 0;
      Store.getStudents().forEach(function (s) {
        if ((s.class_name || s.className) !== cls) return;
        var a = app[s.id], d = a && a.ok && a.data;
        if (!d || !Array.isArray(d.calendar) || !d.calendar.length) return;
        if (AppWeek.fits(d, R)) yes++; else no++;
      });
      if (no > yes) R = null;
    }
    return R;
  }
  /* 반 단위 계산(기간 · 칩)도 그 반 기준으로 */
  function inCls(cls, fn) { return window.AppWeek && AppWeek.withClass ? AppWeek.withClass(ruleOfCls(cls), fn) : fn(); }
  /* 신입생 (20261031q · migration-044) — 앱 기록에 수강 시작일을 붙인다 · 그 앞 날은 AppWeek 가 「신입생」으로 (세지 않음) */
  function stu(sid) { return Store.getStudents().find(function (x) { return x.id === sid; }) || null; }
  function withStart(sid, d) {
    var sv = d ? stu(sid) : null, s0 = sv ? Store.startOf(sv) : '';
    /* 셈 시작일 (20261229n · AppWeek.countFrom = 서버 _cnt_start) — 첫 수업일이 수업일이면서 과제일인 반(화요일 밤 줌 수업)은 그 다음 날부터 · 다른 반은 그대로 */
    var cn = sv && (sv.class_name || sv.className), sc = cn && Store.schedOf && !(window.OnlineClass && OnlineClass.isOnline && OnlineClass.isOnline(cn)) ? Store.schedOf(cn) : null;
    if (sc && window.AppWeek && AppWeek.countFrom) s0 = AppWeek.countFrom(s0, { dow: sc.dow, hw: sc.hw || null, first: sc.first || '' }) || s0;
    return s0 && d && d.startOn !== s0 ? Object.assign({}, d, { startOn: s0 }) : d;
  }
  /* 그 수업 레포트에 드는 학생 — 수강 시작일 · 퇴원일 · 학생마다 건너뛰기(×) */
  function inLessonId(sid, cls, date) {
    var s = stu(sid);
    if (s && !Store.inLesson(s, date)) return false;
    return !(window.Skips && Skips.checked('report', cls, date, sid));
  }
  /* 짐작한 이유 — 신입 · 번호 없음 · 보내기 실패 · 결석 · 퇴원 예정 (모르면 '') */
  function whyOf(sid, date, week) {
    var s = stu(sid);
    if (!s) return '';
    var j = Store.joinedOf(s), cAt = Store.kstDay(s.createdAt), reg = cAt && cAt > j ? cAt : j;
    if (reg && date && reg > date) return '신입 · ' + md(reg) + ' 등록';
    if (week && (fails[week] || {})[sid]) return '보내기 실패';
    var A0 = window.Attend && Attend.rowOf ? Attend.rowOf(week, sid) : null;
    if (A0 && A0.s === 'absent') return '결석';
    if (!(Store.phonesOf(s) || []).length) return '번호 없음';
    var t = DDay.today();
    if (s.leftOn && s.leftOn >= t && (Date.parse(s.leftOn) - Date.parse(t)) / 86400000 <= 14) return '퇴원 예정';
    return '';
  }
  /* 보내기 실패 — 최근 6주 알림톡 · 문자 실패 (그 주 레포트) */
  var fails = {};
  function loadFails() {
    var from = Lesson.addDays(DDay.today(), -42) + 'T00:00:00Z';
    var put = function (w, sid) { if (w && sid) (fails[String(w).slice(0, 10)] = fails[String(w).slice(0, 10)] || {})[sid] = true; };
    return Promise.all([
      Promise.resolve(sb().from('kakao_log').select('week_start,student_id').eq('status', 'fail').gte('created_at', from)).then(function (r) { return r && !r.error ? r.data || [] : []; }, function () { return []; }),
      Promise.resolve(sb().from('sms_log').select('mark_week,student_id').eq('status', 'fail').gte('created_at', from)).then(function (r) { return r && !r.error ? r.data || [] : []; }, function () { return []; })
    ]).then(function (x) {
      fails = {};
      x[0].forEach(function (r) { put(r.week_start, r.student_id); });
      x[1].forEach(function (r) { put(r.mark_week, r.student_id); });
    });
  }
  function sameEntry(a, b) { return !!a && !!b && a.ok === b.ok && !!a.need === !!b.need && !!a.failed === !!b.failed && JSON.stringify(a.data) === JSON.stringify(b.data); }
  function setEntry(s, e) {
    var old = app[s.id];
    e.raw = e.data;
    e.data = fixed(s.id, e.raw, e.at);
    app[s.id] = e;
    if (!e.failed) {
      var m = readCache();
      m[s.code] = { at: e.at, ok: e.ok, need: !!e.need, reason: e.reason || '', data: e.raw };
      writeCache(m);
    }
    if (!sameEntry(old, e)) paintApp(s.id);
  }
  /* 처음 한 번 — 10분 안의 기억으로 바로 채운다 */
  function fromCache(list) {
    if (appMeta.cacheRead) return;
    appMeta.cacheRead = true;
    var m = readCache(), now = Date.now(), oldest = now;
    list.forEach(function (s) {
      var c = m[s.code];
      if (!c || now - c.at > CACHE_TTL || app[s.id]) return;
      app[s.id] = { ok: c.ok, need: c.need, reason: c.reason, raw: c.data, data: fixed(s.id, c.data, c.at), at: c.at, cached: true };
      if (c.at < oldest) oldest = c.at;
    });
    if (oldest < now) appMeta.shown = oldest;            /* at 은 그대로 0 — 기억한 것을 보여 준 뒤 곧바로 뒤에서 새로 받는다 */
    /* 기억한 기록을 바로 칸에 — 이미 그려진 줄이면 그 줄만 다시 (20261031q) */
    list.forEach(function (s) { if (app[s.id] && app[s.id].cached) setTimeout(function () { paintApp(s.id); }, 0); });
    setTimeout(paintAvg, 0);
  }
  function liveList() { return st.data ? st.data.students.filter(function (s) { return s.app && s.code; }) : []; }
  /* ---------- 저장본 (20261106h) ---------- */
  var STORE = { on: false, since: '', busy: {}, rows: {} };
  var COLS = 'student_id,lite,fetched_at,fail_reason,fail_count,updated_at';
  /* 저장본 — 필요한 열 · 이 화면 학생만(ids 가 없으면 앱 연결된 학생) · 100명씩 차례로 · 두 번째부터는 바뀐 줄만(updated_at) (20261211c) */
  var STORE_PART = 100;
  function fetchStore(ids) {
    if (!sb() || !sb().from) return Promise.resolve(null);
    var want = ids || liveList().map(function (s) { return s.id; }), since = ids ? '' : STORE.since, out = [], i = 0;
    if (!want.length) return Promise.resolve([]);
    var next = function () {
      if (i >= want.length) return out;
      var part = want.slice(i, i + STORE_PART), q; i += STORE_PART;
      try {
        q = sb().from('app_records').select(COLS).in('student_id', part);
        if (since) q = q.gt('updated_at', since);
      } catch (e) { return null; }
      return Promise.resolve(q).then(function (r) {
        if (!r || r.error || !Array.isArray(r.data)) return null;
        out = out.concat(r.data);
        return next();
      }, function () { return null; });
    };
    return Promise.resolve(next());
  }
  function storeEntry(r) {
    var why = (r && r.fail_reason) || '', at = r && r.fetched_at ? Date.parse(r.fetched_at) : 0;
    if (why === 'expired' || why === 'nolink') return { ok: false, need: true, reason: why, data: null, at: at };
    if (r && r.lite) return { ok: true, data: trimData(r.lite), at: at, why: why };
    return { ok: false, failed: true, reason: why || 'notyet', data: null, at: at };
  }
  /* 저장본을 칸에 — 받은 줄만 · 과제 수정은 읽을 때 위에 덮는다 (저장본은 안 바꾼다) */
  function applyStore(rows, first) {
    (rows || []).forEach(function (r) {
      STORE.rows[r.student_id] = r;
      if (r.updated_at && r.updated_at > STORE.since) STORE.since = r.updated_at;
    });
    var changed = [];
    liveList().forEach(function (s) {
      var r = STORE.rows[s.id];
      if (!first && !(rows || []).some(function (x) { return x.student_id === s.id; }) && app[s.id]) return;
      var e = storeEntry(r), old = app[s.id];
      e.raw = e.data; e.data = fixed(s.id, e.raw, e.at);
      app[s.id] = e;
      if (!sameEntry(old, e)) changed.push(s.id);
    });
    appMeta.at = Date.now();
    return changed;
  }
  /* 기록의 기준 시각 — 진행 중인 반에서 가장 오래된 것 */
  function storeOldest() {
    var t = 0, tt = 0;
    liveList().forEach(function (s) {
      var a = app[s.id];
      if (!a || !a.at) return;
      if (!Store.isEnded(s.class_name) && (!t || a.at < t)) t = a.at;
      if (!tt || a.at < tt) tt = a.at;
    });
    return t || tt;
  }
  function agoText(ms) {
    var m = Math.floor(Math.max(0, Date.now() - ms) / 60000);
    return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전';
  }
  /* 다시 읽기 — 바뀐 줄만 받아 그 칸만 고친다 */
  function reloadStore(ids) {
    return fetchStore(ids).then(function (rows) {
      if (!rows) return [];
      var ch = applyStore(rows, false);
      ch.forEach(paintApp);
      if (ch.length) paintAvg();
      paintStamp();
      if (ch.length) window.dispatchEvent(new CustomEvent('jt:app', { detail: { done: true } }));
      return ch;
    });
  }
  /* [새로고침] — 그 반 · 그 학생만 서버가 다시 받아 저장 */
  function syncApp(key, body, ids) {
    if (STORE.busy[key]) return Promise.resolve(null);
    STORE.busy[key] = true;
    paintRefresh();
    var fns = sb() && sb().functions;
    return Promise.resolve(fns && fns.invoke ? fns.invoke('app-sync', { body: Object.assign({ action: 'refresh' }, body) }) : { error: { message: 'no' } }).then(function (r) {
      return r && !r.error && r.data ? r.data : { ok: false, message: (r && r.error && r.error.message) || '' };
    }, function () { return { ok: false }; }).then(function (res) {
      return reloadStore(ids).then(function () {
        delete STORE.busy[key];
        paintRefresh();
        if (!res.ok) { console.warn('[과제 새로고침] 실패', res); toast('과제 기록을 다시 받지 못했습니다' + (res.message && res.reason !== 'error' ? ' — ' + res.message : ''), 'bad'); }
        else if (res.failed) toast('과제 기록 ' + res.saved + '명 받음 · ' + res.failed + '명 못 받음 (다음 차례에 다시 받습니다)', 'bad');
        else toast('과제 기록을 다시 받았습니다' + (res.saved > 1 ? ' (' + res.saved + '명)' : ''), 'good');
        return res;
      });
    });
  }
  function refreshBtn(attr, val, label) {
    return STORE.on ? '<button type="button" class="tdc-refresh" ' + attr + '="' + esc(val) + '"' + (STORE.busy[attr + val] ? ' disabled' : '') + ' aria-label="' + esc(label) + '" title="' + esc(label) + '">' + (STORE.busy[attr + val] ? '…' : '↻') + '</button>' : '';     /* 작은 아이콘 (20261108s) */
  }
  function paintRefresh() {
    Array.prototype.forEach.call(document.querySelectorAll('#tdBody .tdc-refresh'), function (b) {
      var attr = b.hasAttribute('data-app-refresh-cls') ? 'data-app-refresh-cls' : 'data-app-refresh-sid', on = !!STORE.busy[attr + b.getAttribute(attr)];
      b.disabled = on; b.textContent = on ? '…' : '↻';
    });
  }
  function loadApp(only, force, auto) {
    if (STORE.on) {
      if (only) {
        var one0 = rowById(only);
        return one0 ? syncApp('data-app-refresh-sid' + only, { students: [only] }, [only]) : undefined;
      }
      reloadStore();
      return;
    }
    liveLoad(only, force, auto);
  }
  function liveLoad(only, force, auto) {
    var d = st.data;
    if (!d) return;
    var all = liveList();
    if (only) {
      var one = all.find(function (s) { return s.id === only; });
      if (!one) return;
      delete app[one.id]; paintApp(one.id);
      AppFetch.get(one.code, true).then(function (res) { setEntry(one, entryOf(res)); paintAvg(); window.dispatchEvent(new CustomEvent('jt:app', { detail: { done: true } })); });
      return;
    }
    fromCache(all);
    var missing = all.filter(function (s) { return !app[s.id] || app[s.id].failed; });
    if (appMeta.busy) return;
    if (!force && !missing.length && (Date.now() - appMeta.at < REFRESH_MS || !todayVisible())) return;     /* 5분 안이면 그대로 · 20261209a 다 있는 기록 새로 받기는 「오늘」이 보일 때만 */
    appMeta.busy = true;
    paintStamp();
    /* 처음 받는 학생이 있을 때만 위에 「과제 기록 불러오는 중 3/11」 */
    appProg.total = missing.length; appProg.done = 0; appProg.start = Date.now();
    clearInterval(appProg.timer);
    if (missing.length) appProg.timer = setInterval(function () { renderApp(); }, 1000);
    renderApp();
    var firstFill = missing.length > 0;
    /* 반마다 한 번 — 반 4개씩 함께 */
    var by = {}, groups = [];
    all.forEach(function (s) { var k = s.class_name || '(반 없음)'; if (!by[k]) { by[k] = []; groups.push(k); } by[k].push(s); });
    var gi = 0, cut = false;
    function nextGroup() {
      if (gi >= groups.length) return Promise.resolve();
      /* 20261209a — 5분 자동 새로고침 도중 다른 탭 · 숨긴 창이 되면 남은 반 묶음은 받지 않음(앱 호출 줄임 · 다시 보이면 이어서 받음) */
      if (auto && !firstFill && !todayVisible()) { cut = true; return Promise.resolve(); }
      var rows = by[groups[gi++]];
      return AppFetch.getMany(rows.map(function (s) { return s.code; })).then(function (res) {
        rows.forEach(function (s) {
          var wasMissing = !app[s.id] || app[s.id].failed;
          var e = entryOf(res[s.code]);
          if (e.failed && app[s.id] && !app[s.id].failed) return;          /* 다시 받다 실패하면 원래 값을 둔다 */
          setEntry(s, e);
          if (wasMissing) appProg.done++;
        });
        renderApp();
        paintAvg();
        return nextGroup();
      });
    }
    /* 반 묶음도 하나씩 차례로 (20261101d · 예전 4개 동시) — 끝나면 못 불러온 학생만 1.5초 · 4초 쉬었다가 2번까지 다시 */
    nextGroup().then(function () { return autoRetry(all, 0); }).then(function () {
      appMeta.busy = false;
      if (!cut) appMeta.at = appMeta.shown = Date.now();
      clearInterval(appProg.timer);
      appProg.total = 0;
      renderApp();
      paintStamp();
      /* 처음 채웠을 때만 한 번 — 펼친 반을 정렬대로 다시 세운다 (다시 받을 때는 줄 순서를 바꾸지 않는다) */
      if (firstFill && !$('#appRoot').hidden && Object.keys(st.open).length) render();
      window.dispatchEvent(new CustomEvent('jt:app', { detail: { done: true } }));
    });
  }
  function autoRetry(all, k) {
    var bad = all.filter(function (s) { var a = app[s.id]; return a && a.failed; });
    if (!bad.length || k >= 2) return Promise.resolve();
    return new Promise(function (r) { setTimeout(r, k ? 4000 : 1500); }).then(function () {
      return AppFetch.getMany(bad.map(function (s) { return s.code; })).then(function (res) {
        bad.forEach(function (s) { var e = entryOf(res[s.code]); if (!e.failed || (app[s.id] && app[s.id].failed)) setEntry(s, e); });
        renderApp(); paintAvg();
        return autoRetry(all, k + 1);
      });
    });
  }
  /* 5분마다 — 「오늘」이 보일 때만 (다른 탭 · 숨긴 창이면 멈춤) */
  function todayVisible() { var p = $('#panel-today'); return !document.hidden && !$('#appRoot').hidden && !!p && !p.hidden; }
  function autoRefresh() { lateTick(); if (STORE.on) paintStamp(); if (st.data && todayVisible() && !appMeta.busy && Date.now() - appMeta.at >= REFRESH_MS) loadApp(null, true, true); }
  setInterval(autoRefresh, 30000);
  document.addEventListener('visibilitychange', autoRefresh);

  /* 앱 기록 갱신 늦음 (20261217f · migration-167 app_sync_late) — 지금 반 학생 중 6시간 넘게 앱 기록을 못 받은 수 · 5분마다 한 번 · 숫자만
     자동 받기(5분 예약)가 30분 넘게 안 돌았거나 꺼져 있으면 「자동 받기 멈춤」 · 167 전이면 함수가 없어 아무것도 안 보임 */
  var LATE = { at: 0, busy: false, v: null };
  function lateTick() {
    if (LATE.busy || Date.now() - LATE.at < REFRESH_MS || !todayVisible()) return;
    LATE.busy = true;
    Promise.resolve(sb().rpc('app_sync_late')).then(function (r) { LATE.v = r && !r.error && r.data && typeof r.data === 'object' ? r.data : null; },
      function () { LATE.v = null; }).then(function () { LATE.busy = false; LATE.at = Date.now(); paintStamp(); });
  }
  /* 최근 자동 복구 (20261218c · migration-169 app_sync_heal) — 「최근 자동 복구: HH:MM ○○」 · 24시간 안 · 한 일 코드만 글로 */
  var HEAL_W = { cron: '예약 다시 켬', kick: '막힘 풀고 다시 받음', unmark: '', unlock: '', cap80: '80명씩 받기', cap40: '40명으로 되돌림',
                 alert: '원장 알림', alert_ok: '해결 알림', hold: '알림 보류(밤)', hold_ok: '', nophone: '알림 번호 없음', cron_err: '예약 다시 켜기 실패', kick_err: '다시 부르기 실패' };
  function healText(v) {
    if (!v || !v.heal_at || !Array.isArray(v.heal) || !v.heal.length) return '';
    var w = [];
    v.heal.forEach(function (k) { var t = HEAL_W[k]; if (t && w.indexOf(t) < 0) w.push(t); });
    return w.length ? '최근 자동 복구: ' + hhmm(v.heal_at) + ' ' + w.join(' · ') : '';
  }
  function lateHtml() {
    var v = LATE.v;
    if (!v) return '';
    var lc = v.last_cron ? Date.parse(v.last_cron) : NaN, stop = v.job === false || (isFinite(lc) && Date.now() - lc > 30 * 60000);
    var n = +v.late6 || 0, ht = healText(v), ha = v.heal_at ? Date.parse(v.heal_at) : NaN;
    /* 20261224d(migration-205) — 지금 반 / 끝난 반 나눠 표시: 「갱신 늦음」은 지금 반만 · 끝난 반은 2일 넘게 밀린 학생만 따로 */
    var ol = +v.old_late || 0, od = /^\d{4}-\d{2}-\d{2}$/.test(String(v.old_oldest || '')) ? (+v.old_oldest.slice(5, 7)) + '/' + (+v.old_oldest.slice(8, 10)) : '';
    var oldTxt = ol ? '끝난 반 밀림 ' + ol + '명' : '';
    if (!n && !stop && !ol) return ht && isFinite(ha) && Date.now() - ha < 2 * 3600000 ? '<span class="td-applate num" id="tdAppLate"> · <span id="tdAppHeal">' + esc(ht) + '</span></span>' : '';
    var tip = '지금 반 학생 ' + (+v.cur || 0) + '명 중 6시간 넘게 앱 기록이 갱신되지 않은 학생 ' + n + '명 (24시간 넘음 ' + (+v.late24 || 0) + '명)' +
              (v.old != null ? ' / 끝난 반 학생 ' + (+v.old || 0) + '명 중 다음 차례가 지난 학생 ' + (+v.old_due || 0) + '명 · 2일 넘게 밀림 ' + ol + '명' + (od ? '(가장 오래 받은 날 ' + od + ')' : '') : '') +
              (v.last_cron ? ' · 마지막 자동 받기 ' + hhmm(v.last_cron) : '') + ' · 최근 1시간 자동 받기 ' + (+v.cron_1h || 0) + '번';
    var parts = [];
    if (n) parts.push('지금 반 앱 기록 갱신 늦음 ' + n + '명');
    if (oldTxt) parts.push('<span id="tdAppOld">' + esc(oldTxt) + '</span>');
    if (stop) parts.push('자동 받기 멈춤');
    return '<span class="td-applate num" id="tdAppLate" title="' + esc(tip) + '"> · ' + parts.join(' · ') +
      (ht ? ' · <span id="tdAppHeal">' + esc(ht) + '</span>' : '') + '</span>';
  }
  /* 필기 사진 진행 (20261222a · migration-187 app_sync_late.photo) — 직원만 · 「필기 사진 목록 n% · 미리보기 n% · 분류 n%」 · 다 100% 면 안 보임 · 숫자만 */
  function photoHtml() {
    var p = LATE.v && LATE.v.photo;
    if (!p || typeof p !== 'object') return '';
    var a = Math.max(0, Math.min(100, +p.list || 0)), b = Math.max(0, Math.min(100, +p.thumb || 0)), c = Math.max(0, Math.min(100, +p.sort || 0));
    if (a >= 100 && b >= 100 && c >= 100) return '';
    var tip = '1년 치 필기 사진 — 사진 목록(학생 × 달) ' + a + '% · 미리보기 ' + b + '%(기다림 ' + (+p.wait || 0) + '장) · 종류 나누기 ' + c + '%(남음 ' + (+p.unsorted || 0) + '장)';
    return '<span class="td-photoprog num" id="tdPhotoProg" title="' + esc(tip) + '"> · 필기 사진 목록 ' + a + '% · 미리보기 ' + b + '% · 분류 ' + c + '%</span>';
  }

  /* 반 카드 오른쪽 위 「과제 10:35 기준 · 새로고침」 */
  function stampHtml() { return '<div class="td-appstamp" id="tdAppStamp" aria-live="polite"></div>'; }
  function paintStamp() {
    var el = $('#tdAppStamp');
    if (!el) return;
    lateTick();
    if (!liveList().length) { el.hidden = true; return; }
    el.hidden = false;
    if (STORE.on) {
      var old = storeOldest();
      el.innerHTML = '<span class="td-appstamp__t num">' + (old ? '과제 기록 ' + agoText(old) + ' 기준' : '과제 기록 받기 전') + '</span>' + lateHtml() + photoHtml();
      return;
    }
    var t = appMeta.shown ? new Date(appMeta.shown) : null;
    el.innerHTML = (appMeta.busy ? '<span class="td-appstamp__t">과제 받는 중…</span>'
      : '<span class="td-appstamp__t num">' + (t ? '과제 ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') + ' 기준' : '과제') + '</span>') +
      ' · <button type="button" class="td-appstamp__b" data-app-refresh' + (appMeta.busy ? ' disabled' : '') + '>새로고침</button>' + lateHtml() + photoHtml();
  }

  /* 반 카드 위 「과제 기록 불러오는 중 3/11」 (처음 받는 학생이 있을 때만 · 10초가 넘으면 「조금 오래 걸리고 있습니다」) */
  function renderApp() {
    var el = $('#tdAppBar');
    var t = appProg.total, n = Math.min(appProg.done, t);
    var busy = t && n < t;
    if (!busy) clearInterval(appProg.timer);
    if (!el) return;
    el.hidden = !busy;
    el.innerHTML = busy ? '<i class="spin" aria-hidden="true"></i> ' + (Date.now() - appProg.start > 10000 ? '조금 오래 걸리고 있습니다 · ' : '') + '과제 기록 불러오는 중 <span class="num">' + n + '/' + t + '</span>' : '';
  }
  /* 그 학생 줄의 과제 칸만 다시 (세 칸 · 레포트 발송 · 명단도 jt:app 으로) */
  function paintApp(sid) {
    var s = st.data && st.data.students.find(function (x) { return x.id === sid; });
    if (!s) return;
    var c = (st.clsBy || {})[s.class_name || '(반 없음)'];
    Array.prototype.forEach.call(document.querySelectorAll('#tdBody .tdc-st[data-id="' + sid + '"] .tdc-app-slot'), function (el) {
      el.innerHTML = c ? triHtml(s, c) : appCell(s, (st.cyBy || {})[s.class_name || '(반 없음)']);
    });
    if (det.sid === sid) paintDetail();
    window.dispatchEvent(new CustomEvent('jt:app', { detail: { sid: sid } }));
  }
  /* 과제 평균 줄만 다시 (반 카드 · 과정 카드의 반마다) */
  function paintAvg() {
    paintAppCls();
    Array.prototype.forEach.call(document.querySelectorAll('#tdBody .tdc-line--app[data-cls]'), function (el) {
      var c = (st.clsBy || {})[el.dataset.cls];
      if (!c) return;
      var h = avgLineHtml(c);
      if (h) el.outerHTML = h;
    });
  }

  /* ---------- 앱 클래스 · 핀번호 (20261101p · migration-060 · app-report classTitle) ----------
     반 카드 수업 시각 줄 아래 작게 「앱 클래스: [현장]파이널 마라톤 과제 클래스 · 핀번호 993677 [바꾸기]」
       클래스 이름 = 그 반 학생들 앱 링크의 classTitle 중 가장 많이 나온 값 (같으면 기억한 값 · 그다음 가나다 순)
       핀번호 = 반 설정 「앱 핀번호(입장코드)」 (classes.app_code — 문자 {앱입장코드} · 웰컴 문자가 쓰는 값)
     클래스 바뀜 — 기억한 클래스 이름(classes.app_class)과 다른 학생이 절반 이상이면 노란 띠
       「앱 클래스가 바뀌었어요: 새 이름 · 핀번호를 확인해 주세요 [앱 관리자 열기 ↗] [핀번호 넣기] [그대로]」 — 핀번호를 넣거나 [그대로]면 새 이름을 기억 → 사라짐
       처음(기억한 값 없음)에는 지금 대표값을 조용히 기억만 한다
     반 안에서 클래스 이름이 다른 학생 — 「앱 클래스가 다른 학생 n명」 (누르면 이름 · 그 학생 클래스)
     [앱 관리자 열기 ↗] — 설정 「마라톤 앱 관리자 주소」(app_settings app_admin)를 새 탭으로 · 계정은 설정의 복사 버튼으로만 */
  var PIN_RE = /^[A-Za-z0-9가-힣_-]{2,30}$/;
  st.appAdmin = '';
  st.pinEdit = '';
  st.pinAsk = null;
  st.appDiffOpen = '';
  st.appRemember = {};
  function loadAppAdmin() {
    return Promise.resolve(DB.getSetting('app_admin')).then(function (v) {
      st.appAdmin = v && /^https:\/\/\S+$/.test(String(v.url || '')) ? String(v.url) : '';
      var inp = document.getElementById('tdSetAppAdmin');
      if (inp && document.activeElement !== inp) inp.value = st.appAdmin;
      if (window.SetState) SetState.mark('tdSetAppAdmin', !!st.appAdmin);   /* 「저장됨」 · 「아직 비어 있음」 (20261102b) */
    }, function () {});
  }
  /* 반 학생들 앱 클래스 — { list: [{ s, title }], rep, counts } (앱 기록을 받은 학생만) */
  function appTitles(c) {
    var list = [], counts = {};
    (c.rows || []).forEach(function (s) {
      if (s.appUser) return;                                      /* 앱 학생 id 로 받는 학생은 반이 바뀌어도 그대로 — 클래스 바뀜 띠에서 뺀다 (20261110m) */
      var a = app[s.id], t = a && a.ok && a.data ? String(a.data.classTitle || '').trim() : '';
      if (!t) return;
      list.push({ s: s, title: t });
      counts[t] = (counts[t] || 0) + 1;
    });
    var m = Store.metaOf(c.name) || {}, mem = m.appClass || '';
    var rep = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || (b === mem) - (a === mem) || (a < b ? -1 : a > b ? 1 : 0); })[0] || '';
    return { list: list, rep: rep, counts: counts, mem: mem, m: m };
  }
  /* ---------- 어제 반 전체 과제 제출 0명 (20261102f) ----------
     평일(공휴일 제외 · holidays.js) 하루 동안 그 반 학생 중 과제를 낸 사람이 한 명도 없으면 다음 날 노란 띠
       「어제(11/3 화) 반 전체 과제 제출 0명 · 앱 클래스가 바뀌었을 수 있어요. 학생 과제 링크와 핀번호를 확인해 주세요 [앱에서 확인 ↗] [링크 다시 연결] [괜찮아요]」
     안 띄움 — 주말 · 공휴일 다음 날 · 종강한 반 · 수강 시작 전 학생만 · 셀 학생 3명 미만 · 그날 과제가 아무에게도 없던 날 · 아직 불러오는 중
     과제 기록을 못 불러온 학생(링크 없음 · 만료 · 실패)이 절반 이상 → 띠 대신 「과제 기록을 못 불러와 확인할 수 없어요」
     「앱 클래스가 바뀌었어요」 띠와 같은 날이면 하나로 · [괜찮아요] = 그날만 숨김(이 기기) · 다음 평일도 0명이면 다시 */
  var ZERO_KEY = 'mhub.today.zeroOk';
  function zeroSeen() { try { return JSON.parse(localStorage.getItem(ZERO_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function zeroHide(cls, day) { var m = zeroSeen(); m[cls] = day; try { localStorage.setItem(ZERO_KEY, JSON.stringify(m)); } catch (e) {} }
  function zeroOf(c) {
    if (!c || c.name === '(반 없음)' || !c.rows || !c.rows.length) return null;
    var y = Lesson.addDays(DDay.today(), -1);
    if (window.AppWeek && inCls(c.name, function () { return AppWeek.isWeekend(y); })) return null;   /* 그 반 기준 주말 (20261229e) */
    if (window.Holidays && Holidays.is(y)) return null;
    if (Store.isArchivedClass(c.name) || (Store.isEnded && Store.isEnded(c.name, y))) return null;
    /* 앱 학생 id 로 받는 학생은 「링크 다시 연결」 띠 셈에서 뺀다 (20261110m) */
    var rows = c.rows.filter(function (s) { var so = Store.startOf(stu(s.id)); return !s.appUser && (!so || so <= y); });
    if (rows.length < 3) return null;
    var unknown = 0, loading = 0, sub = 0, hw = 0;
    rows.forEach(function (s) {
      if (!s.app || !s.code) { unknown++; return; }
      var a = app[s.id];
      if (!a) { loading++; return; }
      if (a.need || a.failed || !a.data) { unknown++; return; }
      var cal = (a.data.calendar || []).filter(function (x) { return x && x.date === y; })[0];
      if (!cal || (AppWeek.restDay && AppWeek.restDay(a.data, cal))) return;          /* 쉬는 날(평일 수업 현강 반의 수업일) = 과제 없는 날 */
      hw++;
      if (cal.status === 'onTime' || cal.status === 'late') sub++;
    });
    if (sub) return null;
    if (loading) return null;
    if (unknown * 2 >= rows.length) return { kind: 'unknown', day: y, n: rows.length, unknown: unknown };
    if (!hw) return null;                                   /* 그날 과제가 아무에게도 없었다 */
    if (zeroSeen()[c.name] === y) return null;
    return { kind: 'zero', day: y, n: rows.length };
  }
  function zeroDay(y) { return (+y.slice(5, 7)) + '/' + (+y.slice(8, 10)) + ' ' + ['일', '월', '화', '수', '목', '금', '토'][Lesson.dowOf(y)]; }
  function zeroBtns(k, extra) {
    return '<button type="button" class="btn btn--sm" data-app-check="' + k + '" title="클래스 이름을 복사하고 앱 관리자를 새 창으로 엽니다">앱에서 확인 ↗</button>' + (extra || '') +
      '<button type="button" class="btn btn--sm" data-zero-relink="' + k + '">링크 다시 연결</button>' +
      '<button type="button" class="btn btn--sm btn--ghost" data-zero-ok="' + k + '">괜찮아요</button>';
  }
  function zeroHtml(c, z) {
    if (!z) return '';
    var k = esc(c.name);
    if (z.kind === 'unknown') return '<p class="tdc-zero-unk" role="status" title="' + esc('어제(' + zeroDay(z.day) + ') — 학생 ' + z.n + '명 중 ' + z.unknown + '명 과제 기록을 불러오지 못했습니다') + '">과제 기록을 못 불러와 확인할 수 없어요</p>';
    return '<div class="tdc-appband tdc-zero" role="status"><span>어제(' + esc(zeroDay(z.day)) + ') 반 전체 과제 제출 <b>0명</b> · 앱 클래스가 바뀌었을 수 있어요. 학생 과제 링크와 핀번호를 확인해 주세요</span>' + zeroBtns(k) + '</div>';
  }
  function zeroRelink(cls) {
    var c = (st.clsBy || {})[cls];
    if (!c || !window.AppLink) return;
    var need = needIds(c.rows, c.cy);
    if (need.length) AppLink.open(need);
    else AppLink.open(c.rows.map(function (s) { return s.id; }), { edit: true });
  }
  function appClassHtml(c) {
    if (!c || c.name === '(반 없음)' || !c.rows || !c.rows.length) return '';
    var x = appTitles(c), m = x.m, z = zeroOf(c);
    if (!m.appSql) return zeroHtml(c, z);
    /* 처음 — 지금 대표값을 기억만 (띠 없음) */
    if (!x.mem && x.rep && !st.appRemember[c.name]) { st.appRemember[c.name] = 1; rememberApp(c.name, x.rep, true); }
    var diff = x.list.filter(function (y) { return y.title !== x.rep; });
    var away = x.mem ? x.list.filter(function (y) { return y.title !== x.mem; }).length : 0;
    var changed = !!(x.mem && x.rep && x.rep !== x.mem && x.list.length && away * 2 >= x.list.length);
    var k = esc(c.name), h = '';
    if (changed && z && z.kind === 'zero') {
      /* 같은 날 두 띠 → 하나로 (20261102f) */
      h += '<div class="tdc-appband tdc-zero" role="status"><span>어제(' + esc(zeroDay(z.day)) + ') 반 전체 과제 제출 <b>0명</b> · 앱 클래스가 바뀌었어요: <b>' + esc(x.rep) + '</b> · 학생 과제 링크와 핀번호를 확인해 주세요</span>' +
        zeroBtns(k, '<button type="button" class="btn btn--sm btn--primary" data-pin-edit="' + k + '" data-pin-new="1">핀번호 넣기</button>') + '</div>';
    } else if (z) h += zeroHtml(c, z);
    if (changed && !(z && z.kind === 'zero')) {
      h += '<div class="tdc-appband" role="status"><span>앱 클래스가 바뀌었어요: <b>' + esc(x.rep) + '</b> · 핀번호를 확인해 주세요</span>' +
        '<button type="button" class="btn btn--sm" data-app-check="' + k + '" title="클래스 이름을 복사하고 앱 관리자를 새 창으로 엽니다">앱 관리자 열기 ↗</button>' +
        '<button type="button" class="btn btn--sm btn--primary" data-pin-edit="' + k + '" data-pin-new="1">핀번호 넣기</button>' +
        '<button type="button" class="btn btn--sm btn--ghost" data-app-keep="' + k + '">그대로</button></div>';
    }
    if (st.pinAsk && st.pinAsk.cls === c.name) {
      /* 같은 앱 클래스를 쓰는 다른 반 — 같이 넣을지 묻기 (20261101q) */
      h += '<div class="tdc-appcls tdc-appcls--ask" role="group"><span>같은 앱 클래스인 <b>' + esc(st.pinAsk.others.join('·')) + '</b>에도 넣을까요? (핀번호 <b class="num">' + esc(st.pinAsk.pin || '지움') + '</b>)</span>' +
        '<button type="button" class="btn btn--sm btn--primary" data-pin-all="' + k + '">같이 넣기</button><button type="button" class="btn btn--sm" data-pin-one="' + k + '">이 반만</button></div>';
    } else if (st.pinEdit === c.name) {
      h += '<div class="tdc-appcls tdc-appcls--edit"><label>앱 핀번호(입장코드) <input class="input tdc-pin" type="text" inputmode="numeric" maxlength="30" autocomplete="off" spellcheck="false" data-pin-input="' + k + '" value="' + esc(m.appCode || '') + '" placeholder="예: 993677"></label>' +
        '<button type="button" class="btn btn--sm btn--primary" data-pin-save="' + k + '">저장</button><button type="button" class="btn btn--sm" data-pin-cancel>취소</button>' +
        '<small class="tdc-pin-err" data-pin-err></small></div>';
    } else {
      /* 핀번호 없으면 「핀번호 [넣기]」(보라 테두리) · 있으면 「핀번호 993677 [바꾸기]」 · 옆에 [앱에서 확인 ↗] (20261101q) */
      h += '<div class="tdc-appcls"><span>앱 클래스: ' + (x.rep ? '<b>' + esc(x.rep) + '</b>' : '<span class="muted-note">아직 모름</span>') + ' · 핀번호' +
        (m.appCode ? ' <b class="num">' + esc(m.appCode) + '</b></span><button type="button" class="tdc-appcls__edit" data-pin-edit="' + k + '">바꾸기</button>'
                   : '</span><button type="button" class="btn btn--sm tdc-appcls__add" data-pin-edit="' + k + '" data-pin-new="1">넣기</button>') +
        '<button type="button" class="btn btn--sm tdc-appcls__check" data-app-check="' + k + '" title="클래스 이름을 복사하고 앱 관리자를 새 창으로 엽니다">앱에서 확인 ↗</button></div>';
    }
    if (diff.length) {
      h += '<button type="button" class="tdc-appdiff" data-app-diff="' + k + '" aria-expanded="' + (st.appDiffOpen === c.name) + '">앱 클래스가 다른 학생 ' + diff.length + '명</button>' +
        (st.appDiffOpen === c.name ? '<div class="tdc-appdiff__list">' + diff.map(function (y) { return '<span>' + Profile.nameHtml(y.s, { narrow: true }) + ' · ' + esc(y.title) + '</span>'; }).join('') + '</div>' : '');
    }
    return h;
  }
  function paintAppCls() {
    Array.prototype.forEach.call(document.querySelectorAll('#tdBody [data-appcls]'), function (el) {
      if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
      var h = appClassHtml((st.clsBy || {})[el.dataset.appcls]);
      if (el.innerHTML !== h) el.innerHTML = h;
    });
  }
  function setMeta(cls, patch) { Store.setMetaLocal(cls, Object.assign({}, Store.metaOf(cls) || {}, patch)); }
  function rememberApp(cls, title, quiet) {
    return Promise.resolve(sb().rpc('class_app_class_set', { p_class: cls, p_title: title })).then(function (r) {
      if (r.error) { if (!quiet) UI.toast(r.error.message, 'bad'); return false; }
      setMeta(cls, { appClass: title });
      paintAppCls();
      return true;
    }, function () { return false; });
  }
  /* 반의 앱 클래스 이름 — 학생들 링크의 대표값, 없으면 기억한 값 */
  function appKey(c) { if (!c) return ''; var x = appTitles(c); return x.rep || x.mem || ''; }
  /* 같은 앱 클래스를 쓰는 다른 반 (핀번호가 이미 같은 반은 빼고) */
  function sameAppClasses(cls, pin) {
    var by = st.clsBy || {}, key = appKey(by[cls]);
    if (!key) return [];
    return Object.keys(by).filter(function (n) {
      if (n === cls || n === '(반 없음)') return false;
      var m = Store.metaOf(n) || {};
      return m.appSql && appKey(by[n]) === key && (m.appCode || '') !== pin;
    });
  }
  /* 붙여 넣은 글에서 핀번호만 — 띄어쓰기를 빼고, 그래도 안 맞으면 숫자 4 ~ 12자리 */
  function pinFromPaste(raw) {
    var s = String(raw || '').replace(/\s+/g, '');
    if (PIN_RE.test(s)) return s;
    var d = /\d{4,12}/.exec(s);
    return d ? d[0] : String(raw || '').trim();
  }
  function savePin(cls) {
    var box = document.querySelector('#tdBody [data-appcls="' + cls.replace(/"/g, '\\"') + '"]');
    var inp = box && box.querySelector('[data-pin-input]'), err = box && box.querySelector('[data-pin-err]');
    var pin = inp ? inp.value.trim() : '';
    if (pin && !PIN_RE.test(pin)) { if (err) err.textContent = '핀번호는 숫자 · 영문 2 ~ 30자로 적어 주세요 (띄어쓰기 없이)'; return Promise.resolve(false); }
    var others = sameAppClasses(cls, pin);
    if (others.length) {
      st.pinAsk = { cls: cls, pin: pin, others: others };
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      paintAppCls();
      return Promise.resolve(false);
    }
    return writePins([cls], pin, err);
  }
  /* 여러 반에 같은 핀번호 저장 — 반마다 지금 클래스 이름도 기억 (바뀜 띠가 사라진다) */
  function writePins(list, pin, err) {
    var done = [];
    return list.reduce(function (p, cls) {
      return p.then(function () {
        var c = (st.clsBy || {})[cls], rep = c ? appTitles(c).rep : '';
        return Promise.resolve(sb().rpc('class_app_code_set', { p_name: cls, p_code: pin })).then(function (r) {
          if (r.error) { if (err) err.textContent = r.error.message; else UI.toast(cls + ' — ' + r.error.message, 'bad'); return; }
          setMeta(cls, { appCode: pin });
          done.push(cls);
          window.dispatchEvent(new CustomEvent('jt:app-pin', { detail: { cls: cls, pin: pin } }));
          return rep ? rememberApp(cls, rep, true) : true;
        });
      });
    }, Promise.resolve()).then(function () {
      if (!done.length) return false;
      if (done.indexOf(st.pinEdit) >= 0) st.pinEdit = '';
      st.pinAsk = null;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   /* 입력칸에서 나와야 줄을 다시 그린다 */
      UI.toast(done.join('·') + ' 앱 핀번호(입장코드) — ' + (pin || '지움'), 'good');
      paintAppCls();
      return true;
    });
  }
  /* [앱에서 확인 ↗] — 클래스 이름을 복사해 두고 설정의 마라톤 앱 관리자 주소를 새 창으로 */
  function appCheck(cls) {
    if (!st.appAdmin) { UI.toast('설정 → 마라톤 앱 주소를 넣어 주세요', 'bad'); return; }
    var name = appKey((st.clsBy || {})[cls]);
    var copied = name ? UI.copyText(name) : null;   /* 새 창이 뜨기 전에 복사를 시작 */
    window.open(st.appAdmin, '_blank', 'noopener');
    if (!copied) { UI.toast('앱 관리자를 열었어요. 클래스 이름은 아직 몰라요', 'good'); return; }
    copied.then(function () { UI.toast('클래스 이름이 복사됐어요. 앱에서 검색해 핀번호를 확인하세요', 'good'); },
                function () { UI.toast('앱에서 「' + name + '」을 검색해 핀번호를 확인하세요', 'good'); });
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest || !t.closest('#tdBody, #tdSettingsModal, #otSetModal')) return;     /* #otSetModal — 온라인 ⚙ 반 설정 창 [앱에서 확인 ↗] (20261120b) */
    var b;
    if ((b = t.closest('[data-pin-edit]'))) { st.pinEdit = b.dataset.pinEdit; paintAppCls(); var i = document.querySelector('#tdBody [data-pin-input]'); if (i) { i.focus(); if (b.dataset.pinNew) i.select(); } return; }
    if (t.closest('[data-pin-cancel]')) { st.pinEdit = ''; paintAppCls(); return; }
    if ((b = t.closest('[data-pin-save]'))) { savePin(b.dataset.pinSave); return; }
    if ((b = t.closest('[data-pin-all]'))) { if (st.pinAsk) writePins([st.pinAsk.cls].concat(st.pinAsk.others), st.pinAsk.pin); return; }
    if ((b = t.closest('[data-pin-one]'))) { if (st.pinAsk) writePins([st.pinAsk.cls], st.pinAsk.pin); return; }
    if ((b = t.closest('[data-app-check]'))) { appCheck(b.dataset.appCheck); return; }
    if ((b = t.closest('[data-zero-relink]'))) { zeroRelink(b.dataset.zeroRelink); return; }
    if ((b = t.closest('[data-zero-ok]'))) {
      var zc = (st.clsBy || {})[b.dataset.zeroOk], zx = zc ? appTitles(zc) : null;
      zeroHide(b.dataset.zeroOk, Lesson.addDays(DDay.today(), -1));
      if (zx && zx.mem && zx.rep && zx.rep !== zx.mem) { rememberApp(zc.name, zx.rep); return; }   /* 합친 띠 — 「그대로」도 같이 */
      paintAppCls(); return;
    }
    if ((b = t.closest('[data-app-keep]'))) { var c = (st.clsBy || {})[b.dataset.appKeep]; if (c) rememberApp(c.name, appTitles(c).rep); return; }
    if ((b = t.closest('[data-app-diff]'))) { st.appDiffOpen = st.appDiffOpen === b.dataset.appDiff ? '' : b.dataset.appDiff; paintAppCls(); return; }
    if (t.closest('[data-app-admin-none]')) { UI.toast('더보기 → 설정 「마라톤 앱 관리자 주소」를 먼저 넣어 주세요', 'bad'); return; }
    if (t.closest('#tdSetAppAdminSave')) {
      /* 앞뒤 공백 지움 · http:// → https:// (20261102c) */
      var v = window.SetState ? SetState.fixInput($('#tdSetAppAdmin')) : ($('#tdSetAppAdmin').value || '').trim();
      if (v && !/^https:\/\/\S+$/.test(v)) { UI.toast('https:// 로 시작하는 주소를 넣어 주세요', 'bad'); return; }
      DB.saveSetting('app_admin', { url: v }, UI.whoami ? UI.whoami() : '').then(function () { st.appAdmin = v; if (window.SetState) SetState.mark('tdSetAppAdmin', !!v); UI.toast(v ? '마라톤 앱 관리자 주소를 저장했습니다' : '마라톤 앱 관리자 주소를 비웠습니다', 'good'); paintAppCls(); }, function (x) { UI.toast((x && x.message) || '저장하지 못했습니다', 'bad'); });
    }
  });
  document.addEventListener('paste', function (e) {
    var i = e.target.closest && e.target.closest('[data-pin-input]');
    var cd = e.clipboardData || window.clipboardData;
    if (!i || !cd) return;
    e.preventDefault();
    i.value = pinFromPaste(cd.getData('text'));
  });
  document.addEventListener('keydown', function (e) {
    var i = e.target.closest && e.target.closest('[data-pin-input]');
    if (i && e.key === 'Enter') { e.preventDefault(); savePin(i.dataset.pinInput); }
  });

  /* ---------- 그리기 ---------- */




  /* ---------- 반 카드 (20261026a) ----------
     반마다 카드: 반 이름 · 학원 · 다음 수업(「오늘 수업」 / 「D-2 10/22(목)」, 휴강 주 건너뜀) · 인원 · 이번 주 작성 · 공개 n/전체 ·
     급함 n · 살펴보기 n · [레포트 작성]. 순서 = 다음 수업이 가까운 반부터 (오늘 수업 맨 위, 같은 날은 이름 순, 수업일 미정은 맨 아래).
     카드를 누르면 그 반 학생 목록이 펼쳐진다 (여러 반 함께 · 펼친 반은 이 기기에만 기억).
       급함     최근 결석 기준 이상 · 복습테스트 미제출 · 확인 필요 상담
       살펴보기 과제 제출 기준(기본 50%) 미만 — 그 반 지난 수업일 L 의 레포트와 같은 기간(L-7 ~ L-1)의 제출일 / 과제 있던 날 (20261029h)
                · 필기 2주 연속 없음(설정에서 켰을 때만, 기본 끔)
     금액은 이 화면에 넣지 않는다. */
  var OPEN_KEY = 'mhub.today.open';
  function readOpen() { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveOpen() { try { localStorage.setItem(OPEN_KEY, JSON.stringify(st.open)); } catch (e) {} }
  st.open = readOpen();

  function dash() {
    var v = st.dash || {};
    var g = parseInt(v.reportGrace, 10);
    return { appLow: Math.max(1, Math.min(100, parseInt(v.appLow, 10) || 50)), photoWatch: v.photoWatch === true,
             grace: isNaN(g) ? 2 : Math.max(0, Math.min(14, g)) };
  }

  function endOnOf(cls) { var m = Store.metaOf ? Store.metaOf(cls) : null; return (m && m.endOn) || ''; }
  /* 다음 수업일 — 오늘 포함, 휴강 주는 건너뛴다 (주 2회 반은 가까운 요일) · 요일을 안 정했으면 null */
  function nextLesson(cls) {
    var s = Store.schedOf(cls);
    if (!s || !window.Lesson) return null;
    var today = DDay.today(), endOn = endOnOf(cls);
    var mon = Lesson.addDays(today, -((Lesson.dowOf(today) + 6) % 7));
    for (var k = 0; k < 10; k++) {
      var L = Lesson.of(s, Lesson.addDays(mon, 7 * k));
      if (!L || L.canceled) continue;
      var days = (L.days && L.days.length ? L.days : [L.date]).filter(function (d) { return d && d >= today && (!endOn || d <= endOn); }).sort();
      if (days.length) return { date: days[0], dday: Math.round((Date.parse(days[0]) - Date.parse(today)) / 86400000) };
    }
    return null;
  }


  /* ---------- 반마다 수업 주기 (20261027a · migration-022) ----------
     지난 수업일 L = 오늘 이하의 가장 최근 수업(휴강 반영) · 지금 주기 = L ~ 다음 수업 전날 · 직전 주기 = 그 앞 수업 ~ L 전날
     레포트   L 이 든 주의 레포트. L ~ L+1일은 「발송 전」(급함 아님), L+[설정 · 기본 2]일부터 아직 안 보낸 학생 = 급함
     복습     그 반 그 주에 실제로 만든 시험만. 시험 수업일 밤 12시(마감)가 지나도 안 낸 학생 = 급함
     필기     지금 주기 · 직전 주기 모두 사진이 없으면 살펴보기 (설정에서 켰을 때만) */
  function lessonDates(cls) {
    var s = Store.schedOf(cls);
    if (!s || !window.Lesson) return null;
    var today = DDay.today(), endOn = endOnOf(cls);
    var mon = Lesson.addDays(today, -((Lesson.dowOf(today) + 6) % 7));
    var out = [];
    for (var k = -14; k <= 10; k++) {
      var L = Lesson.of(s, Lesson.addDays(mon, 7 * k));
      if (!L || L.canceled) continue;
      (L.days && L.days.length ? L.days : [L.date]).forEach(function (d) { if (d && (!endOn || d <= endOn) && out.indexOf(d) === -1) out.push(d); });
    }
    return out.sort();
  }
  function cycleOf(cls) {
    var ds = lessonDates(cls);
    if (!ds) return null;
    var today = DDay.today();
    var past = ds.filter(function (d) { return d <= today; });
    var L = past.length ? past[past.length - 1] : '';
    if (!L) return { L: '' };
    var prev = ds.filter(function (d) { return d < L; }).pop() || '';
    var next = ds.filter(function (d) { return d > L; })[0] || '';
    return {
      L: L, prev: prev, next: next,
      week: Lesson.addDays(L, -((Lesson.dowOf(L) + 6) % 7)),
      from: L, to: next ? Lesson.addDays(next, -1) : Lesson.addDays(L, 6),
      pfrom: prev || Lesson.addDays(L, -7), pto: Lesson.addDays(L, -1),
      since: Math.round((Date.parse(today) - Date.parse(L)) / 86400000)
    };
  }
  /* 과제 — 수업일 D 레포트와 같은 기간 D-7 ~ D-1 (D = 그 반 지난 수업일 L · 오늘이 수업일이면 오늘). 과제 있던 날이 없으면 null (20261029h) */
  function appWeekOf(s, cy, lessonDate) {
    var a = app[s.id];
    var p = window.AppWeek && AppWeek.lastWeek ? AppWeek.lastWeek(lessonDate || (cy && cy.L), a && a.data) : null;
    if (!s.app || !a || !a.ok || !a.data || !p) return null;
    var w = AppWeek.compute(a.data, p.from, p.to, DDay.today());
    return w && w.hwDays ? w : null;
  }
  function md(iso) { return (+iso.slice(5, 7)) + '/' + (+iso.slice(8, 10)); }
  function classList(d) {
    var by = {};
    d.students.forEach(function (s) { var k = s.class_name || '(반 없음)'; (by[k] = by[k] || { name: k, academy: s.academy || '', rows: [] }).rows.push(s); });
    Store.getClasses().forEach(function (c) { if (!by[c.name]) by[c.name] = { name: c.name, academy: '', rows: [] }; });
    return Object.keys(by).map(function (k) { return by[k]; })
      .filter(function (c) { return !Store.isArchivedClass(c.name) && !classGone(c.name); })
      .map(function (c) { var no = c.name === '(반 없음)'; c.next = no ? null : nextLesson(c.name); c.cy = no ? null : cycleOf(c.name); c.per = no ? null : periodsOf(c.name); return c; })
      .sort(function (x, y) {
        if (!!x.next !== !!y.next) return x.next ? -1 : 1;               /* 수업일 미정은 맨 아래 */
        if (x.next && y.next && x.next.date !== y.next.date) return x.next.date < y.next.date ? -1 : 1;
        if ((x.name === '(반 없음)') !== (y.name === '(반 없음)')) return x.name === '(반 없음)' ? 1 : -1;
        return x.name.localeCompare(y.name, 'ko');
      });
  }

  /* ---------- 반 카드 (20261030e — 단순하게) ----------
     반 이름 · 인원 / 최근 3번 수업 레포트 발송 칩 / 「수업일 10/29(목)」 · 「수업까지 D-3!」 / [전체 문자 발송] [레포트 작성]
     수업일이 없으면 [수업일 미정 · 수업 요일 정하기] · 학생 목록은 접어 두고 「학생 11명 보기 ▾」 (펼친 반은 이 기기에 기억) */
  /* 최근 3번 수업 (오늘 포함 · 휴강 빼고) — 옛날 → 최근 */
  /* 「오늘 수업 D-day!」 · 「수업까지 D-3!」 (20261031c) */
  function ddayText(n) { return n === 0 ? '오늘 수업 D-day!' : '수업까지 D-' + n + '!'; }
  /* 최근 수업 — 그 반이 사이트를 쓰기 시작한 날(수업 요일 정하기의 첫 수업일)부터만 (그 앞 수업이 「0%」 빨간 칩으로 보이지 않게 · 20261031c)
     칩 · 「오늘 할 일」 · 탭 배지 · 과정 카드가 모두 이것으로 센다 */
  function recentLessons(cls, k) {
    var ds = lessonDates(cls);
    if (!ds) return [];
    var today = DDay.today(), s = Store.schedOf(cls), first = (s && s.first) || '';
    return ds.filter(function (d) { return d <= today && (!first || d >= first); }).slice(-(k || 3));
  }
  function weekOfDate(d) { return Lesson.addDays(d, -((Lesson.dowOf(d) + 6) % 7)); }
  /* 칩 하나 — { date, week, n, sent, pct, kind: ok | part | none | wip } */
  function chipOf(c, date) {
    var week = Store.lessonWeekOf ? Store.lessonWeekOf(c.name, date) : weekOfDate(date), m = st.recent[week] || {};   /* 옮긴 수업은 원래 주 (20261230a) */
    /* 수강 시작일 앞 수업 · 퇴원일 뒤 수업 · 이 학생만 건너뛴 레포트는 세지 않는다 (20261031q) */
    var rows = c.rows.filter(function (s) { return !!m[s.id] || inLessonId(s.id, c.name, date); });
    var n = rows.length;
    var sent = rows.filter(function (s) { return !!m[s.id]; }).length;
    var ids = rows.filter(function (s) { return !m[s.id]; }).map(function (s) { return s.id; });
    var pct = n ? Math.round(sent / n * 100) : 0;
    var wip = date === DDay.today() && sent < n;              /* 수업 당일 — 아직 보낼 때가 아니다 */
    /* 건너뛴 수업 (skips.js · migration-036) — 회색 「건너뜀」 · 「오늘 할 일」 · 배지에서 빠진다 (다 보냈으면 그대로 초록) */
    var skip = (sent < n || !n) && !!(window.Skips && Skips.skipped(c.name, date));
    var kind = skip ? 'skip' : wip ? 'wip' : !n ? 'wip' : sent === n ? 'ok' : sent ? 'part' : 'none';
    return { date: date, week: week, n: n, sent: sent, pct: pct, kind: kind, left: n - sent, ids: ids };
  }
  function chipsOf(c) {
    if (c.name === '(반 없음)' || !c.rows.length) return [];
    return recentLessons(c.name, 3).map(function (d) { return chipOf(c, d); });
  }
  /* 그 반 그 수업 레포트를 한 명이라도 공개했나 — 공개한 레포트에는 [건너뛰기]를 붙이지 않는다 (20261101b) */
  function publishedAny(c, x) {
    var pm = (Store.read && Store.KEYS ? Store.read(Store.KEYS.published, {}) : {})[x.week] || {};
    return c.rows.some(function (s) { return !!pm[s.id]; });
  }
  /* 가장 최근에 공개된 수업 레포트 (최근 3번 수업 중) */
  function latestPub(c, chips) {
    return (chips || []).filter(function (x) { return x.kind !== 'skip' && publishedAny(c, x); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; })[0] || null;
  }
  /* 그 수업 레포트를 공개한 학생들 (카드 순서) — 학부모 화면 미리보기 · ◀ 학생 ▶ */
  function openRep(cls, week) {
    var c = (st.clsBy || {})[cls];
    if (!c || !window.Preview) return;
    var pm = (Store.read && Store.KEYS ? Store.read(Store.KEYS.published, {}) : {})[week] || {};
    var ids = sortRows(c.rows, c).filter(function (s) { return !!pm[s.id]; }).map(function (s) { return s.id; });
    if (!ids.length) { UI.toast('공개된 레포트가 없습니다', 'bad'); return; }
    Preview.open(ids[0], 'parent', 'report', week, { list: ids });
  }
  function canSkipChip(c, x) { return x.kind === 'wip' && !!window.Skips && !publishedAny(c, x); }
  function chipHtml(c, x) {
    var day = Store.dateWithDow(x.date);
    if (x.kind === 'skip') {
      /* 「건너뜀」 — 누르면 [다시 작성하기] 하나만 (20261101b) */
      var sk = window.Skips && Skips.skipRow(c.name, x.date), mk = c.name + '|' + x.date;
      return '<span class="tdc-chipwrap"><button type="button" class="tdc-chip tdc-chip--skip num" data-skipmenu="' + esc(mk) + '" aria-expanded="' + (st.skipMenu === mk) + '" title="' +
        esc(day + ' 레포트 — 보내지 않고 건너뜀' + (sk && sk.skipped_name ? ' (' + sk.skipped_name + ')' : '')) + '">' + esc(day + ' 건너뜀') + '</button>' +
        (st.skipMenu === mk ? '<button type="button" class="tdc-chip__act" data-rewrite-cls="' + esc(c.name) + '" data-rewrite-date="' + esc(x.date) + '" data-rewrite-week="' + esc(x.week) + '">다시 작성하기</button>' : '') + '</span>';
    }
    /* 보낸 숫자 그대로 「11/8(일) 24/25」 (레포트 발송 반 카드와 같은 숫자 · 20261108q) */
    var t = x.kind === 'wip' ? day + ' 작성 중' : day + ' ' + x.sent + '/' + x.n;
    /* 공개 · 발송된 칩은 누르면 그 수업 레포트를 학부모 화면 그대로 미리보기 (◀ 학생 ▶ · 20261102f) · 「작성 중」은 예전처럼 작성 → 발송 화면 */
    var view = x.kind !== 'wip' && publishedAny(c, x);
    var chip = '<button type="button" class="tdc-chip tdc-chip--' + x.kind + ' num" ' + (view ? 'data-rep-view="' + esc(c.name) + '"' : 'data-go-send="' + esc(c.name) + '"') + ' data-week="' + esc(x.week) + '" title="' +
      esc(day + ' 수업 레포트 — 보냄 ' + x.sent + '/' + x.n + (view ? ' · 누르면 학부모 화면 미리보기' : ' · 누르면 발송 화면')) + '">' + esc(t) + '</button>';
    /* 공개한 레포트인데 그 수업 영상이 아직 없으면 작게 「영상 없음」 (20261101o · 영상을 넣으면 다시 공개 없이 바로 보인다)
       누르면 「영상 연결하기」 창 (vidlink.js · 20261107a) */
    if (st.vids && publishedAny(c, x) && !st.vids[c.name + '|' + x.week]) chip = '<span class="tdc-chipwrap">' + chip + '<button type="button" class="tdc-novid" data-vidlink-cls="' + esc(c.name) + '" data-vidlink-week="' + esc(x.week) + '" data-vidlink-gone title="' + esc(day + ' 수업 영상이 아직 없습니다 — 누르면 「영상 연결하기」 (넣으면 다시 공개 없이 바로 보입니다)') + '">영상 없음</button></span>';
    /* 「작성 중」 칩 바로 오른쪽 [건너뛰기] — 묻지 않고 바로 · 아래 「되돌리기」 5초 (20261101b) */
    return canSkipChip(c, x) ? '<span class="tdc-chipwrap">' + chip + '<button type="button" class="tdc-chip__skip" data-skipq-cls="' + esc(c.name) + '" data-skipq-date="' + esc(x.date) + '" aria-label="' + esc(day + ' 레포트 건너뛰기') + '">건너뛰기</button></span>' : chip;
  }
  /* 반 이름 줄 — 지난 「작성 중」이 2개 이상이면 [지난 작성 중 n개 모두 건너뛰기] */
  function skipAllHtml(c, chips) {
    var list = chips.filter(function (x) { return x.date < DDay.today() && canSkipChip(c, x); });
    return list.length >= 2 ? '<button type="button" class="tdc-skipall" data-skipall="' + esc(c.name) + '" data-dates="' + esc(list.map(function (x) { return x.date; }).join(',')) + '">지난 작성 중 ' + list.length + '개 모두 건너뛰기</button>' : '';
  }
  /* 아직 다 안 보낸 지난 수업 레포트 (수업 당일은 빼고) — 「오늘 할 일」 · 배지 */
  function unsentOf(classes) {
    var out = [];
    classes.forEach(function (c) {
      chipsOf(c).forEach(function (x) { if (x.kind === 'part' || x.kind === 'none') out.push({ cls: c.name, x: x }); });
    });
    return out;
  }

  /* 과제 칸 상태 (20261031d)
       need  과제 링크 연결 필요 — 앱 공유 링크가 없음 · 학부모 링크 코드가 없음(과제 기록을 그 코드로 부른다) · 앱에서 링크가 만료됨
             (예전에는 앱 링크가 없으면 칸이 아예 비었고, 학부모 링크 코드가 없으면 「불러오는 중」에 멈춰 있었다)
       wait  불러오는 중 · fail  링크는 있는데 못 불러옴(시간 초과 · 앱 서버 오류) → 다시 시도
       ok    그 기간 과제 n/5일 (w) · none  그 기간 과제 없음 */
  function appState(s, cy, lessonDate) {
    if (!s.app || !s.code) return { k: 'need', why: !s.app ? 'nolink' : 'nohub' };
    var a = app[s.id];
    if (!a) return { k: 'wait' };
    if (a.need) return { k: 'need', why: a.reason };
    if (a.failed) return { k: 'fail' };
    /* 셀 기간이 없다 = 수업일이 정해지지 않은 반 · 기간은 있는데 앱 과제가 하나도 없다 = 과제 없음 (20261031e) */
    if (!(window.AppWeek && AppWeek.lastWeek && AppWeek.lastWeek(lessonDate || (cy && cy.L)))) return { k: 'nosched' };
    var w = appWeekOf(s, cy, lessonDate);
    return w ? { k: 'ok', w: w } : { k: 'none' };
  }
  /* ---------- 링크 확인 필요 (20261031k) ----------
     앱 공유 링크가 만료됐거나(expired) · 앱에 등록된 이름(app-report 의 who)이 우리 학생 이름과 달라 보이면(다른 학생 링크를 넣은 것) — 주황 「링크 확인 필요」
     누르면 그 자리에 「링크 바꾸기」 칸 (applink.js). 이름은 띄어쓰기 · 괄호를 빼고 비교 · 한쪽이 다른 쪽을 품으면 같다고 본다 · 「김*수」처럼 가린 글자는 건너뛴다 */
  function normName(v) { return String(v || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ''); }
  function nameDiffers(who, name) {
    var a = normName(who), b = normName(name);
    if (!a || !b || a.indexOf(b) !== -1 || b.indexOf(a) !== -1) return false;
    if (/[*＊○●]/.test(a) && a.length === b.length) {
      for (var i = 0; i < a.length; i++) if (!/[*＊○●]/.test(a[i]) && a[i] !== b[i]) return true;
      return false;
    }
    return true;
  }
  function linkWarn(s) {
    var a = app[s.id];
    if (!a || !s.app) return '';
    if (a.need && a.reason === 'expired') return 'expired';
    return a.ok && a.raw && nameDiffers(a.raw.who, s.name) ? 'other' : '';
  }
  var WARN_TIP = { expired: '앱 공유 링크가 만료되었습니다 — 누르면 새 링크를 넣는 칸', other: '앱에 등록된 이름이 이 학생과 다릅니다 — 다른 학생 링크일 수 있습니다 · 누르면 링크 바꾸기' };
  function warnHtml(s) {
    var w = linkWarn(s);
    if (!w) return '';
    var a = app[s.id], who = w === 'other' && a && a.raw ? a.raw.who : '';
    return '<button type="button" class="tdc-warn" data-app-relink="' + esc(s.id) + '" data-warn="' + w + '" title="' + esc(WARN_TIP[w] + (who ? ' (앱 이름: ' + who + ')' : '')) + '">링크 확인 필요</button>';
  }
  /* 과제 칩 색 — 5일(다 냄) 초록 · 3~4일 파랑 · 1~2일 주황 · 0일 빨강 (레포트 발송 · 과제 상세와 같은 색 · 20261031e) */
  function hwTone(done, days) { return AppWeek.tone ? AppWeek.tone(done, days) : done >= days ? 'ok' : done >= 3 ? 'mid' : done >= 1 ? 'low' : 'zero'; }
  var NEED_TIP = { nolink: '앱 공유 링크가 아직 없습니다', nohub: '학부모 링크가 없어 과제 기록을 못 부릅니다', expired: '앱 공유 링크가 만료되었습니다 — 새 링크를 붙여 넣어 주세요' };
  /* 과제 「n/5일」 — 그 반 지난 수업 레포트 기간(D-7 ~ D-1)의 평일 중 제출한 날 (토 · 일은 세지 않는다) */
  function appCell(s, cy, lessonDate) {
    var x = appState(s, cy, lessonDate);
    if (x.k === 'need' && x.why === 'expired') return warnHtml(s) || '<button type="button" class="tdc-warn" data-app-relink="' + esc(s.id) + '" data-warn="expired">링크 확인 필요</button>';
    if (x.k === 'need') return '<button type="button" class="tdc-link-btn" data-app-link="' + esc(s.id) + '" aria-expanded="' + (window.AppLink && AppLink.current() === s.id) + '" title="' + esc((NEED_TIP[x.why] || NEED_TIP.nolink) + ' · 누르면 바로 아래에 링크 칸') + '">+ 과제 링크 연결</button>';
    if (x.k === 'wait') return '<span class="tdc-app tdc-app--wait" title="과제 기록 불러오는 중"><i class="spin" aria-hidden="true"></i>과제 불러오는 중</span>';
    if (x.k === 'fail') return '<button type="button" class="tdc-app tdc-app--fail" data-app-retry="' + esc(s.id) + '">과제 기록 못 불러옴 · 다시 시도<small class="tdc-app__why">' + esc(whyText(s.id)) + '</small></button>';
    if (x.k === 'nosched') return '<span class="tdc-app tdc-app--none" title="수업 요일을 정하면 그 수업 전 일주일 과제를 셉니다">과제 · 수업일 정하면 보임</span>';
    var w = x.w;
    if (!w) {
      var a0 = app[s.id], lw = AppWeek.lastWeek(lessonDate || (cy && cy.L), a0 && a0.data);
      var nw = lw && a0 && a0.data ? AppWeek.compute(a0.data, lw.from, lw.to, DDay.today()) : null;
      if (nw && nw.allNew) return '<span class="tdc-app tdc-app--none tdc-app--new" title="수강 시작 전 기간 — 세지 않습니다 · 다음 레포트부터 과제 기록이 보입니다">신입생</span>';
      return '<span class="tdc-app tdc-app--none" title="그 수업 전 일주일에 앱 과제가 하나도 없었습니다">과제 없음(이 기간)</span>';
    }
    var k = hwTone(w.hwDone, w.hwDays);
    /* 누르면 그 학생 줄 아래 기간 · 날짜별 표 (마우스를 올리면 한 줄 말풍선 · 20261031f) */
    var L = lessonDate || (cy && cy.L) || '', tip = tipOf(w);
    return '<button type="button" class="tdc-app tdc-app--' + k + ' tdc-app--btn num" data-app-detail="' + esc(s.id) + '" data-app-from="' + esc(w.from) + '" data-app-to="' + esc(w.to) + '" data-app-lesson="' + esc(L) + '" data-tip="' + esc(tip) + '"' +
      ' aria-expanded="' + (det.sid === s.id && det.from === w.from) + '" aria-label="' + esc('과제 ' + w.hwDone + '/' + w.hwDays + '일 · ' + tip + ' · 누르면 날짜별 표') + '">과제 ' + w.hwDone + '/' + w.hwDays + '일</button>' + warnHtml(s);
  }

  /* ---------- 과제 칩 → 기간 · 날짜별 표 (20261031f) ----------
     칩을 누르면 그 학생 줄 바로 아래에 펼친다 (다시 누르면 접힘 · 한 번에 한 학생). 이미 불러온 과제 기록만 쓴다 (새로 부르지 않는다)
       맨 위 「10/15(목) ~ 10/21(수) · 10/22(목) 수업 레포트 기준」
       7칸 — 날짜 · 요일 / 과제 ● 정시 △ 늦게 ✕ 미제출 (과제 없는 날 빈칸 · 20261101n) / 강의 ✓ 다 봄 – 안 봄 · 토 · 일은 두 줄을 합친 「어휘」 · 「복습」(앱 달력 따라 · 20261229g)
       칸을 누르면 「10/19(월) 독서 1지문 · 23:40 제출(늦게)」 · 맨 아래 [과제 상세 보기 →] (러닝노트 과제 상세)
     「오늘」 · 레포트 발송 · 학생 명단이 같이 쓴다 — 줄을 다시 그린 뒤 paintDetail() 이 표를 다시 붙인다 */
  var DOWK = ['일', '월', '화', '수', '목', '금', '토'];
  function mdw(iso) { return md(iso) + '(' + DOWK[Lesson.dowOf(iso)] + ')'; }
  function tipOf(w) { return mdw(w.from) + ' ~ ' + mdw(w.to) + ' · 평일 ' + w.hwDays + '일 중 ' + w.hwDone + '일 제출'; }
  var det = { sid: '', from: '', to: '', lesson: '', live: false, day: '' };
  function closedDet() { return { sid: '', from: '', to: '', lesson: '', live: false, day: '' }; }

  /* ---------- 과제 칸 → 바로 상태 바꾸기 (20261108f · hwfix.js · migration-074) ----------
     칸을 누르면 과제 이름 줄 바로 아래 큰 버튼 네 개 [○ 제출] [△ 늦게 제출] [✕ 미제출] [면제] (지금 상태는 진하게)
       누르면 바로 저장 · 표 칸도 바로 바뀐다 (기다리지 않고 먼저 덮는다 · 실패하면 되돌린다) · 면제는 한 번 더 묻는다
       바꾼 뒤 작게 「사유(선택): 종이로 제출 / 앱 오류 / 기타 직접 입력」 — 안 골라도 저장된다 · 면제는 「면제 사유(선택 · 예: 병결)」
       바꾼 칸에는 작은 「직접」 · 상세 「김민서 · 11/8 15:10 바꿈 · 종이로 제출 · [원래대로]」(원래대로 = 앱 기록으로)
     앱 기록은 그대로 두고 코치룸에 「과제 수정」 한 줄로 따로 남긴다 — 앱 자동 갱신이 덮어쓰지 않는다 · 수정 기록은 지우지 않는다
     이미 공개한 레포트 기간이면 「다시 공개해야 학부모에게 반영됩니다」 · 조교도 바꿀 수 있다 */
  var fx = { exAsk: false, other: '', otherOpen: false, err: '', busy: false };
  function fxReset() { fx = { exAsk: false, other: '', otherOpen: false, err: '', busy: false }; }
  var ST4 = [['onTime', '○ 제출'], ['late', '△ 늦게 제출'], ['none', '✕ 미제출'], ['exempt', '면제']];

  /* ---------- 과제 칸 메뉴 (20261101r · 20261108f) ----------
     맨 위 「10/29(목) 과제 · 미제출」 · 과제 이름 줄 · 상태 버튼 네 개 · 큰 버튼 [상담 기록 남기기] [걱정 문자 보내기]
       상담 기록 — 글 칸 → 저장하면 그 학생 상담 기록(분류 「과제」 · 그 날짜 hw_day) · 과제 상태는 그대로 · 기록이 있는 칸에 작은 점
       걱정 문자 — worry.js 창을 그 날짜 사유로 */
  var hm = { note: false, text: '', err: '', busy: false };
  function hmReset() { hm = { note: false, text: '', err: '', busy: false, d: null }; }
  var MENU_NAME = { onTime: '정시 제출', late: '늦게 제출', none: '미제출', exempt: '면제', today: '오늘(마감 전)' };
  function menuHead(d) { return mdw(d.date) + ' 과제 · ' + (MENU_NAME[d.hw] || HW_NAME[d.hw] || ''); }
  function menuHtml(sid, d, data) {
    var info = '<p class="hd-pick">' + esc(dayInfo(data, d)) + '</p>';
    if (d.weekend || d.hw === 'future' || d.hw === 'off' || d.hw === 'new') return info;
    hm.d = d;
    var h = '<div class="hd-menu" data-hd-menu="' + esc(d.date) + '"><p class="hd-menu__t">' + esc(menuHead(d)) + (window.Worry && Worry.hasHwNote(sid, d.date) ? ' <small class="hd-menu__has">· 상담 기록 있음</small>' : '') + '</p>' + info +
      fixHtml(sid, d) +
      '<div class="hd-menu__big"><button type="button" class="btn hd-menu__b" data-hd-note aria-expanded="' + hm.note + '">상담 기록 남기기</button>' +
        '<button type="button" class="btn hd-menu__b" data-hd-worry>걱정 문자 보내기</button></div>';
    if (hm.note) {
      h += '<div class="hd-note"><textarea class="textarea hd-note__t" id="hdNoteText" rows="3" maxlength="1900" placeholder="예) 전화로 이야기함 — 이번 주 화 · 목 과제 내기로" aria-label="' + esc(menuHead(d) + ' 상담 기록') + '">' + esc(hm.text) + '</textarea>' +
        '<p class="hd-note__hint">상담 카드에 분류 「과제」 · ' + esc(mdw(d.date)) + '로 남습니다. 과제 상태는 바뀌지 않습니다. 학생 · 학부모에게는 보이지 않습니다.</p>' +
        (hm.err ? '<p class="hd-note__err" role="alert">' + esc(hm.err) + '</p>' : '') +
        '<div class="hd-fix__act"><button type="button" class="btn btn--sm btn--primary" data-hd-note-save' + (hm.busy ? ' disabled' : '') + '>' + (hm.busy ? '저장하는 중…' : '저장') + '</button>' +
        '<button type="button" class="btn btn--sm" data-hd-note-cancel>취소</button></div></div>';
    }
    return h + '</div>';
  }
  /* 과제 칸 메뉴 — 다른 칸을 누르면 처음으로 · 버튼들 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    if (t.closest('[data-hd-day]')) { hmReset(); fxReset(); return; }
    var b = t.closest('[data-hd-note], [data-hd-worry], [data-hd-note-save], [data-hd-note-cancel]');
    if (!b || !det.sid || !det.day) return;
    e.preventDefault();
    e.stopPropagation();
    var sid = det.sid, day = det.day;
    if (b.hasAttribute('data-hd-note')) {
      /* 20261108s — 빠른 상담 창으로 (그 과제 날짜 · 분류 과제) · 창이 없을 때만 예전 칸 */
      if (window.QuickNote && QuickNote.open) { QuickNote.open(sid, { hwDay: day }); return; }
      hm.note = !hm.note; hm.err = ''; paintDetail();
      var ta = document.getElementById('hdNoteText'); if (ta && hm.note) { try { ta.focus({ preventScroll: true }); } catch (x) { ta.focus(); } }
      return;
    }
    if (b.hasAttribute('data-hd-note-cancel')) { hm.note = false; hm.text = ''; hm.err = ''; paintDetail(); return; }
    if (b.hasAttribute('data-hd-note-save')) {
      var ta2 = document.getElementById('hdNoteText');
      if (ta2) hm.text = ta2.value;
      if (!hm.text.trim()) { hm.err = '내용을 적어 주세요'; paintDetail(); return; }
      if (!window.Worry) return;
      var d0 = hm.d && hm.d.date === day ? hm.d : null;
      hm.busy = true; paintDetail();
      Worry.saveHwNote(sid, day, d0 ? menuHead(d0) : mdw(day) + ' 과제', hm.text).then(function (res) {
        hm.busy = false;
        if (!res.ok) { hm.err = res.message; paintDetail(); return; }
        hm.note = false; hm.text = ''; hm.err = '';
        paintDetail();
        UI.toast(((rowById(sid) || {}).name || '') + ' ' + mdw(day) + ' 과제 상담 기록을 남겼습니다 — 과제 상태는 그대로입니다', 'good');
      });
      return;
    }
    if (b.hasAttribute('data-hd-worry')) {
      if (!window.Worry) return;
      var d1 = hm.d && hm.d.date === day ? hm.d : null, m = missFor(sid), one = mdw(day);
      var s1 = rowById(sid) || {};
      Worry.open({ from: 'hw', items: [{ sid: sid, cls: s1.class_name || '', hwDay: day, checks: [],
        reasons: [{ kind: 'hw', date: day, dates: m && m.indexOf(one) !== -1 ? m : one, label: d1 ? (MENU_NAME[d1.hw] || '미제출') : '미제출' }] }] });
    }
  }, true);
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'hdNoteText') hm.text = e.target.value; });
  window.addEventListener('jt:hwnote', function () { if (det.sid) paintDetail(); });
  /* 빠른 상담을 남기면 — 수업 시간인 반은 줄 순서가 바뀐다 (오늘 상담한 학생은 아래로 · 20261108s) */
  window.addEventListener('jt:consult-loaded', function () {
    if (!st.data || !Object.keys(st.clsBy || {}).some(function (n) { return st.open[n] && classNow(n); })) return;
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && document.getElementById('tdBody') && document.getElementById('tdBody').contains(a)) return;
    render();
  });

  var FIX_NAME = { onTime: '정시 제출', late: '늦게 제출', none: '미제출', exempt: '면제', off: '과제 없음' };
  /* 사유(선택) — 면제는 「결석으로 면제」 · 「기타」(예: 병결) */
  var FIX_RS = [['종이로 제출', '종이로 제출'], ['앱 오류', '앱 오류'], ['기타', '기타 직접 입력']];
  var FIX_RS_EX = [['결석으로 면제', '결석으로 면제'], ['기타', '기타 직접 입력']];
  /* 앱이 준 그날 상태 (고치기 전 · onTime | late | none | off) */
  function appStatusOf(sid, day) {
    var a = app[sid], c = a && a.raw ? (a.raw.calendar || []).find(function (x) { return x && x.date === day; }) : null;
    return !c ? 'off' : c.status === 'onTime' || c.status === 'late' ? c.status : 'none';
  }
  function fixHtml(sid, d) {
    if (!window.HwFix || d.weekend || d.hw === 'future' || d.hw === 'off') return '';
    var x = HwFix.activeOf(sid, d.date), rows = HwFix.rowsOf(sid, d.date), was = appStatusOf(sid, d.date);
    var cut = HwFix.cutKnown(sid);
    if (cut === null) HwFix.cutOf(sid).then(function (v) { if (v && det.sid === sid && det.day === d.date) paintDetail(); });
    var pub = !!cut && d.date <= cut;
    var cur = x ? x.status : d.hw;
    var h = '<div class="hd-st4" role="group" aria-label="' + esc(mdw(d.date) + ' 과제 상태 바꾸기') + '">' + ST4.map(function (o) {
      return '<button type="button" class="hd-st4__b hd-st4__b--' + o[0] + (cur === o[0] ? ' is-on' : '') + '" data-hd-set="' + o[0] + '" aria-pressed="' + (cur === o[0]) + '"' + (fx.busy ? ' disabled' : '') + '>' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
    if (fx.exAsk) h += '<div class="hd-exask" role="alertdialog" aria-label="면제 확인"><p>면제는 그날 과제를 세지 않습니다(제출률 · 독려 · 챙길 학생에서 빠짐). 상담 기록만 남기려면 아래 [상담 기록 남기기]를 쓰세요.</p>' +
      '<div class="hd-fix__act"><button type="button" class="btn btn--sm btn--danger" data-hd-exok>그래도 면제</button><button type="button" class="btn btn--sm" data-hd-exno>취소</button></div></div>';
    if (fx.err) h += '<p class="hd-fix__hint"><b role="alert">' + esc(fx.err) + '</b></p>';
    if (!x && !pub && !rows.length) return h;
    h += '<div class="hd-fix">';
    if (x) {
      var who = HwFix.stamp(x);
      h += '<p class="hd-fix__was"><i class="hd-fx">직접</i> ' + esc(who ? who + ' 바꿈' : '방금 바꿈') + (x.reason ? ' · ' + esc(x.reason) : '') +
        ' · <button type="button" class="link-btn hd-fix__revert" data-hd-fix="revert"' + (fx.busy ? ' disabled' : '') + '>원래대로</button></p>' +
        '<p class="hd-fix__hint">원래 앱 기록: ' + esc(FIX_NAME[was]) + ' · [원래대로]를 누르면 앱 기록으로 돌아갑니다</p>';
      var ex = x.status === 'exempt', list = ex ? FIX_RS_EX : FIX_RS;
      var isOther = fx.otherOpen || (!!x.reason && !list.some(function (r) { return r[0] === x.reason; }));
      h += '<p class="hd-fix__q">' + (ex ? '면제 사유(예: 병결)' : '사유') + ' <small>(선택 · 안 골라도 저장됨)</small></p><div class="hd-fix__opts hd-fix__opts--rs">' + list.map(function (r) {
        var on = r[0] === '기타' ? isOther : x.reason === r[0];
        return '<button type="button" class="hd-fix__o' + (on ? ' is-on' : '') + '" data-hd-rs="' + esc(r[0]) + '" aria-pressed="' + on + '"' + (fx.busy ? ' disabled' : '') + '>' + esc(r[1]) + '</button>';
      }).join('') + '</div>';
      if (fx.otherOpen) h += '<div class="hd-fix__otherrow"><input class="input hd-fix__other" data-hd-other type="text" maxlength="100" placeholder="' + (ex ? '예: 병결' : '사유를 적어 주세요') + '" aria-label="' + (ex ? '면제 사유(예: 병결)' : '기타 사유') + '" value="' + esc(fx.other) + '">' +
        '<button type="button" class="btn btn--sm btn--primary" data-hd-fix="other"' + (fx.other.trim() && !fx.busy ? '' : ' disabled') + '>저장</button></div>';
    }
    if (pub) h += '<p class="hd-fix__pub">이미 공개한 레포트 기간입니다 — 바꾸면 다시 공개해야 학생·학부모에게 반영됩니다</p>';
    if (rows.length) h += '<details class="hd-fix__log"><summary>수정 기록 ' + rows.length + '건</summary><ol>' + rows.slice().reverse().map(function (r) {
      return '<li>' + (r.status === 'app' ? '원래대로(앱 값)' : esc(FIX_NAME[r.status]) + (r.reason ? ' · ' + esc(r.reason) : '')) + (HwFix.stamp(r) ? ' · ' + esc(HwFix.stamp(r)) : '') + '</li>';
    }).join('') + '</ol></details>';
    return h + '</div>';
  }
  function fxDone(res, msg, sid, day) {
    fx.busy = false;
    if (!res || !res.ok) { fx.err = (res && res.message) || '저장하지 못했습니다'; paintDetail(); return; }
    var cut = HwFix.cutKnown(sid);
    fx.err = '';
    paintDetail();
    if (msg && window.UI && UI.toast) UI.toast(msg + (cut && day <= cut ? ' · 이미 공개한 레포트 기간이라 다시 공개해야 학생·학부모에게 반영됩니다' : ''), 'good');
  }
  function setStatus(sid, day, to, reason) {
    var was = appStatusOf(sid, day);
    fx.busy = true; fx.exAsk = false; fx.err = '';
    /* HwFix.save 가 먼저 화면에 덮고(jt:hwfix → 다시 그림) 저장한다 */
    var p = HwFix.save(sid, day, to, reason || '', was);
    paintDetail();
    return p;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-hd-set], [data-hd-fix], [data-hd-rs], [data-hd-exok], [data-hd-exno]');
    if (!b || !det.sid || !det.day || !window.HwFix) return;
    e.preventDefault();
    e.stopPropagation();
    if (b.disabled) return;
    var sid = det.sid, day = det.day, x = HwFix.activeOf(sid, day);
    if (b.hasAttribute('data-hd-exno')) { fx.exAsk = false; paintDetail(); return; }
    if (b.hasAttribute('data-hd-set') || b.hasAttribute('data-hd-exok')) {
      var to = b.hasAttribute('data-hd-exok') ? 'exempt' : b.dataset.hdSet;
      var d0 = hm.d && hm.d.date === day ? hm.d : null, cur = x ? x.status : d0 ? d0.hw : '';
      if (to === cur) { fx.exAsk = false; paintDetail(); return; }                                  /* 이미 그 상태 */
      if (to === 'exempt' && !b.hasAttribute('data-hd-exok')) { fx.exAsk = true; fx.err = ''; paintDetail(); return; }   /* 면제 — 한 번 더 묻는다 */
      fx.otherOpen = false; fx.other = '';
      setStatus(sid, day, to, '').then(function (res) { fxDone(res, mdw(day) + ' 과제를 「' + FIX_NAME[to] + '」로 바꿨습니다', sid, day); });
      return;
    }
    if (b.hasAttribute('data-hd-rs')) {
      if (!x) return;
      var rs = b.dataset.hdRs;
      if (rs === '기타') {
        fx.otherOpen = !fx.otherOpen; if (fx.otherOpen && !fx.other && x.reason && FIX_RS.concat(FIX_RS_EX).every(function (r) { return r[0] !== x.reason; })) fx.other = x.reason;
        paintDetail();
        var inp = document.querySelector('[data-hd-other]'); if (inp) inp.focus();
        return;
      }
      if (x.reason === rs) return;
      fx.otherOpen = false;
      setStatus(sid, day, x.status, rs).then(function (res) { fxDone(res, mdw(day) + ' 사유 「' + rs + '」를 남겼습니다', sid, day); });
      return;
    }
    var act = b.dataset.hdFix;
    if (act === 'other') {
      var v = fx.other.trim();
      if (!x || !v) return;
      fx.otherOpen = false;
      setStatus(sid, day, x.status, v).then(function (res) { fxDone(res, mdw(day) + ' 사유 「' + v + '」를 남겼습니다', sid, day); });
      return;
    }
    if (act === 'revert') {
      var w0 = appStatusOf(sid, day);
      fx.busy = true; fx.otherOpen = false;
      var pr = HwFix.revert(sid, day, w0);
      paintDetail();
      pr.then(function (res) { fxDone(res, mdw(day) + ' 과제를 원래 앱 기록(' + FIX_NAME[w0] + ')으로 되돌렸습니다', sid, day); });
    }
  }, true);
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || !t.hasAttribute || !t.hasAttribute('data-hd-other')) return;
    fx.other = t.value;
    Array.prototype.forEach.call(document.querySelectorAll('[data-hd-fix="other"]'), function (b) { b.disabled = !fx.other.trim() || fx.busy; });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target || !e.target.hasAttribute || !e.target.hasAttribute('data-hd-other')) return;
    e.preventDefault();
    var b = document.querySelector('[data-hd-fix="other"]'); if (b && !b.disabled) b.click();
  });
  /* 수정값이 바뀌면 (이 화면 · 다른 직원) — 덮은 값을 다시 만들고 과제 칸 · 평균을 다시 */
  window.addEventListener('jt:hwfix', function () {
    Object.keys(app).forEach(function (sid) { var a = app[sid]; if (a && a.raw) a.data = fixed(sid, a.raw, a.at); });
    if (!st.data) return;
    Object.keys(app).forEach(paintApp);
    paintAvg();
    if (det.sid) paintDetail();
  });
  /* 제출 시각 「23:40」 — 시간대가 붙은 값은 한국 시각으로, 없으면 적힌 그대로 */
  function hhmm(v) {
    var x = String(v || '');
    if (!/T\d\d:\d\d/.test(x)) return '';
    if (/(Z|[+-]\d\d:?\d\d)$/i.test(x)) { var d = new Date(Date.parse(x) + 9 * 3600000); return isNaN(d) ? '' : String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); }
    return x.slice(11, 16);
  }
  function kstDay(v) {
    var x = String(v || '');
    if (/(Z|[+-]\d\d:?\d\d)$/i.test(x) && /T/.test(x)) { var d = new Date(Date.parse(x) + 9 * 3600000); return isNaN(d) ? '' : d.toISOString().slice(0, 10); }
    return x.slice(0, 10);
  }
  function dayInfo(data, d) {
    var date = d.date;
    var c = (data.calendar || []).find(function (x) { return x.date === date; });
    var byO = window.AppWeek && AppWeek.orderDays ? AppWeek.orderDays(data) : null;
    var hs = (data.history || []).filter(function (h) { return byO ? AppWeek.hwDateOf(h, byO).date === date : ((c && c.order && h.order === c.order) || (!(c && c.order) && kstDay(h.submittedAt) === date)); });
    var lec = c && c.order ? (data.lectures || []).find(function (l) { return l.order === c.order; }) : null;
    var title = (hs[0] && hs[0].title) || (lec && lec.title) || (d.weekend ? '어휘(주말 자율 과제)' : '과제');
    var h = hs.filter(function (x) { return x.submittedAt; }).pop();
    var how = d.hw === 'onTime' ? '정시' : d.hw === 'late' ? '늦게' : '';
    var tail = '';
    if (h && (d.hw === 'onTime' || d.hw === 'late' || d.weekend)) {
      var sd = kstDay(h.submittedAt);
      tail = (sd && sd !== date ? md(sd) + ' ' : '') + hhmm(h.submittedAt) + ' 제출' + (how ? '(' + how + ')' : '');
    } else if (d.hw === 'onTime' || d.hw === 'late') tail = '제출(' + how + ')';
    else if (d.hw === 'none') tail = '미제출';
    else if (d.hw === 'wait') tail = '집계 중 — 앱 기록을 아직 받지 못한 날 (세지 않음)';
    else if (d.hw === 'future') tail = '아직 오지 않은 날';
    else if (d.hw === 'today') tail = '오늘 — 밤 12시 마감 전 (아직 세지 않음)';
    else if (d.weekend) tail = '제출 기록 없음';
    return mdw(date) + ' ' + title + (tail ? ' · ' + tail.replace(/^ /, '') : '');
  }
  var HW_MARK = { onTime: '●', late: '△', none: '✕', exempt: '면제', off: '', future: '', today: '오늘', wait: '집계 중' };
  var HW_NAME = { onTime: '정시 제출', late: '늦게 제출', none: '미제출', exempt: '면제', off: '과제 없음', future: '아직', today: '오늘 — 마감 전 (아직 세지 않음)', wait: '집계 중 — 앱 기록을 아직 받지 못한 날 (세지 않음)' };
  var LEC_MARK = { done: '✓', todo: '–', off: '', future: '', today: '오늘', wait: '' };
  /* 그 학생 현강 반 수업일 — 「이번 수업만 바꾸기」 · 휴강(Lesson.of) · 출결은 출석부(Attend · 결석 · 지각) (DayCell · 20261229f) */
  function lessonAtOf(sid) {
    var s0 = stu(sid), cls = s0 && (s0.class_name || s0.className), sc = cls && Store.schedOf ? Store.schedOf(cls) : null;
    return sc && window.DayCell ? DayCell.lessonFn(sc, function (mon) { var r = window.Attend && Attend.rowOf ? Attend.rowOf(mon, sid) : null; return r ? r.s : ''; }) : null;
  }
  /* 오늘은 밤 12시 마감 전 — 아직 안 냈으면 연하게 「오늘」 · 세지 않음 (AppWeek · 20261031v) */
  function detailHtml(sid, from, to, lesson, live) {
    var a = app[sid];
    if (!a || !a.ok || !a.data || !from || !to || !window.AppWeek) return '';
    var w = AppWeek.compute(a.data, from, to, DDay.today());
    if (!w) return '';
    /* 월 ~ 일 7칸 (20261229f · DayCell.fit) — 그 학생 반 과제 기간 · 기간 밖 칸 흐리게 · 수업일 「수업」 + 출결 · 과제 없는 주말 「어휘」 · 숫자는 그대로 */
    var hwOf = function (d) { return !d.weekend && !d.rest; };
    var wd = (window.DayCell && DayCell.fit(w.days, hwOf)) || w.days.filter(function (d) { return !d.weekend; });
    var lessonAt = lessonAtOf(sid), ordAt = DayCell.ordOf(a.data), s1 = stu(sid), cls1 = s1 && (s1.class_name || s1.className);
    /* 기간 밖 칸의 주말 — 그 학생 반 기준(대전 = 일요일만 · AppWeek 규칙) · 어휘 · 복습 = 앱 달력 강 번호 (20261229g) */
    var weOf = function (dt) { return inCls(cls1, function () { return AppWeek.isWeekend(dt); }); };
    var n = wd.length, cells = '<span class="hd-lab" style="grid-column:1;grid-row:2">과제</span><span class="hd-lab" style="grid-column:1;grid-row:3">강의</span>';
    var pick = null;
    wd.forEach(function (d, i) {
      var col = 'grid-column:' + (i + 2) + ';';
      var on = det.day === d.date;
      if (on) pick = d;
      cells += '<span class="hd-h' + (d.weekend ? ' hd-h--wk' : '') + (d.out ? ' hd-h--out' : '') + '" style="' + col + 'grid-row:1"><b class="num">' + (+d.date.slice(8)) + '</b>' + (d.dow || '일월화수목금토'.charAt(DayCell.dowOf(d.date))) + '</span>';
      var les = (d.out || d.weekend || d.rest) && lessonAt ? lessonAt(d.date) : null;
      if (d.out || les || d.rest) {
        var lo = DayCell.off({ lesson: les, date: d.date, out: !!d.out, weekend: d.out ? weOf(d.date) : !!d.weekend, ord: ordAt, doneF: DayCell.doneOf(a.data) });
        cells += '<span class="hd-c hd-c--' + lo.k + (d.out ? ' hd-c--out' : '') + '" style="' + col + 'grid-row:2 / span 2" aria-label="' + esc(mdw(d.date) + ' ' + (d.out ? '이 기간 밖' + (lo.t ? ' · ' + lo.tip : '') : lo.tip)) + '">' + esc(lo.t) + (lo.sub ? '<b>' + esc(lo.sub) + '</b>' : '') + '</span>';
        return;
      }
      if (d.hw === 'new') {
        cells += '<span class="hd-c hd-c--new" style="' + col + 'grid-row:2 / span 2" aria-label="' + esc(mdw(d.date) + ' 신입생 — 수강 시작 전 (세지 않음)') + '">신입생</span>';
        return;
      }
      if (d.weekend && ordAt.last && d.date > ordAt.last) {
        /* 앱 달력 밖(아직 기록 없는 날) — 날짜만 (20261229h) */
        cells += '<span class="hd-c hd-c--blank" style="' + col + 'grid-row:2 / span 2" aria-label="' + esc(mdw(d.date) + ' 아직 앱 기록 없는 날') + '"></span>';
        return;
      }
      if (d.weekend && !ordAt(d.date)) {
        /* 강 번호 0 · 달력에 없는 주말 — 회색 「복습」 · ✓ · ✕ 없음 (20261229g) · 눌러서 그날 기록은 그대로 */
        cells += '<button type="button" class="hd-c hd-c--wk hd-c--rv' + (on ? ' is-pick' : '') + '" style="' + col + 'grid-row:2 / span 2" data-hd-day="' + d.date + '" aria-label="' + esc(mdw(d.date) + ' 복습 · ' + DayCell.REST_TIP) + '">복습</button>';
        return;
      }
      if (d.weekend) {
        cells += '<button type="button" class="hd-c hd-c--wk' + (d.hw === 'wkDone' ? ' is-done' : '') + (on ? ' is-pick' : '') + '" style="' + col + 'grid-row:2 / span 2" data-hd-day="' + d.date + '" aria-label="' + esc(mdw(d.date) + ' 어휘 · ' + DayCell.VOCAB_TIP + (d.hw === 'wkDone' ? ' · 냄 ✓' : '')) + '">어휘' + (d.hw === 'wkDone' ? '<b>✓</b>' : '') + '</button>';
        return;
      }
      var fxr = window.HwFix ? HwFix.activeOf(sid, d.date) : null;
      var hnote = !!(window.Worry && Worry.hasHwNote(sid, d.date));        /* 과제 칸 상담 기록 — 작은 점 (20261101r) */
      cells += (d.hw === 'off'
        ? '<span class="hd-c hd-c--off" style="' + col + 'grid-row:2" aria-label="' + esc(mdw(d.date) + ' 과제 없음') + '"></span>'
        : '<button type="button" class="hd-c hd-c--' + d.hw + (fxr ? ' is-fixed' : '') + (on ? ' is-pick' : '') + (hnote ? ' has-note' : '') + '" style="' + col + 'grid-row:2" data-hd-day="' + d.date + '" aria-label="' + esc(mdw(d.date) + ' ' + HW_NAME[d.hw] + (d.tw ? ' · 집계 중' : '') + (fxr ? ' (직접 바꿈)' : '') + (hnote ? ' · 상담 기록 있음' : '')) + '">' + HW_MARK[d.hw] + (d.tw && window.SyncPend ? SyncPend.todaySub() : '') +
            (fxr ? '<i class="hd-fx" aria-hidden="true">직접</i>' : '') + (hnote ? '<i class="hd-dot" aria-hidden="true"></i>' : '') + '</button>') +
        '<span class="hd-l hd-l--' + d.lec + '" style="' + col + 'grid-row:3">' + LEC_MARK[d.lec] + '</span>';
    });
    return '<div class="hd-box" data-hd-box="' + esc(sid) + '">' +
      '<div class="hd-head num">' + esc(mdw(w.from) + ' ~ ' + mdw(w.to) + (live ? ' · 진행 중' + (lesson ? ' (' + mdw(lesson) + ' 수업 레포트 기간)' : '') : lesson ? ' · ' + mdw(lesson) + ' 수업 레포트 기준' : '')) + '</div>' +
      '<div class="hd-grid" style="--hd-n:' + n + ';grid-template-columns:2.4em repeat(' + n + ', minmax(0, 1fr))">' + cells + '</div>' +
      (pick ? menuHtml(sid, pick, a.data) : '') +
      '<p class="hd-legend">● 정시 제출 △ 늦게 제출 ✕ 미제출 · 수업 = 현강 수업일 · 어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날 / ✓ 강의 다 봄 – 안 봄 · 「오늘」 = 밤 12시 마감 전(아직 세지 않음) · 「집계 중」 = 앱 기록을 아직 받지 못한 날(세지 않음) · 칸을 누르면 그날 과제 · 상태 바꾸기 · 「직접」 = 손으로 바꾼 칸</p>' +
      '<div class="hd-foot"><button type="button" class="hd-relink" data-app-relink="' + esc(sid) + '" aria-expanded="' + !!(window.AppLink && AppLink.current() === sid && AppLink.editing()) + '">링크 바꾸기</button>' +
        '<button type="button" class="hd-more" data-pv="parent" data-pv-view="app" data-sid="' + esc(sid) + '">과제 상세 보기 →</button>' +
        (window.AppLink && AppLink.openHtml ? AppLink.openHtml(sid, { noAdd: true, cls: 'hd-open' }) : '') + '</div>' +
    '</div>';
  }
  /* 펼친 표를 그 칩이 있는 줄 아래에 다시 붙인다 (칩의 기준 수업일이 같은 곳만) */
  function paintDetail() {
    Array.prototype.forEach.call(document.querySelectorAll('.hd-box, .hd-tr'), function (el) { el.parentNode.removeChild(el); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-app-detail]'), function (b) {
      b.setAttribute('aria-expanded', String(b.dataset.appDetail === det.sid && b.dataset.appFrom === det.from));
    });
    if (!det.sid) return;
    var html = detailHtml(det.sid, det.from, det.to, det.lesson, det.live);
    if (!html) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-app-detail="' + det.sid + '"]'), function (b) {
      if (b.dataset.appFrom !== det.from) return;
      var row = b.closest('.tdc-st, .snd-row, .fieldline--app, tr');
      if (!row) return;
      if (row.tagName === 'TR') {
        var tr = document.createElement('tr');
        tr.className = 'hd-tr';
        tr.innerHTML = '<td colspan="' + row.children.length + '">' + html + '</td>';
        row.parentNode.insertBefore(tr, row.nextSibling);
      } else row.insertAdjacentHTML('beforeend', html);
    });
  }
  /* 휴대폰(600px 이하) — 반 카드 학생 이름을 누르면 과제 상세 (가장 최근 레포트 기간 칸과 같음 · 상담 카드는 ⋯ 메뉴) ·
     열 과제 기간이 없는 학생(링크 없음 · 못 불러옴)은 예전처럼 상담 카드 · 컴퓨터는 그대로 상담 카드 (20261106a) */
  function phoneNameCell(t) {
    if (!window.matchMedia || !matchMedia('(max-width: 600px)').matches) return null;
    var nm = t.closest('.tdc-st .roster__name-btn');
    if (!nm) return null;
    var cells = Array.prototype.slice.call(nm.closest('.tdc-st').querySelectorAll('.tdc-tc[data-app-detail]'));
    var past = cells.filter(function (x) { return x.dataset.appLive !== '1'; });
    return past[past.length - 1] || cells[0] || null;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-app-detail], [data-hd-day]');
    var byName = false;
    if (!b && e.target.closest) { b = phoneNameCell(e.target); byName = !!b; }
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    if (b.hasAttribute('data-hd-day')) { det.day = det.day === b.dataset.hdDay ? '' : b.dataset.hdDay; fxReset(); paintDetail(); return; }
    var same = det.sid === b.dataset.appDetail && (byName || det.from === b.dataset.appFrom);
    fxReset();
    det = same ? closedDet() : { sid: b.dataset.appDetail, from: b.dataset.appFrom, to: b.dataset.appTo, lesson: b.dataset.appLesson || '', live: b.dataset.appLive === '1', day: '' };
    paintDetail();
  }, true);
  /* ---------- 세 기간 (20261031g) ----------
     반마다 — 지지난 레포트 기간 「10/8~14」 · 가장 최근 레포트 기간 「10/15~21」 · 진행 중 「진행 중 10/22~」
       레포트 기간 = 그 수업 전 일주일 (D-7 ~ D-1 · AppWeek.lastWeek) — 가장 최근 수업 L1(오늘 포함) · 그 앞 수업 L0
       진행 중 = L1 ~ 오늘 (다음 수업 전날까지의 기간 · 오늘은 아직 안 냈으면 세지 않고 냈으면 센다 — AppWeek 「오늘」 기준 20261031v · 토 · 일은 세지 않는다)
     반이 사이트를 쓰기 시작한 날(첫 수업일) 앞 수업은 넣지 않는다 (칩과 같다) */
  function periodsOf(cls) {
    var ds = lessonDates(cls);
    if (!ds || !window.AppWeek) return null;
    var today = DDay.today(), sc = Store.schedOf(cls), first = (sc && sc.first) || '';
    var past = ds.filter(function (d) { return d <= today && (!first || d >= first); });
    var L1 = past[past.length - 1] || '', L0 = past[past.length - 2] || '';
    var N = ds.filter(function (d) { return d > today; })[0] || '';
    if (!L1 && !N) return null;
    /* 그 반 기준(평일 수업 현강 반 = 수업 다음 날 ~ 수업일 · AppWeek 한 곳 · 20261229e) — 토 · 일 수업 반은 예전 그대로 */
    return inCls(cls, function () {
      var rep = function (L) { if (!L) return null; var x = AppWeek.lastWeek(L); return Object.assign({ from: x.from, to: x.to, lesson: L, live: false }, x.rest ? { rest: x.rest } : {}); };
      var sp = L1 && AppWeek.restOn && AppWeek.restOn() && AppWeek.nextSpan ? AppWeek.nextSpan(L1, N) : null;
      return {
        prev: rep(L0), recent: rep(L1),
        now: L1 && !Store.isEnded(cls) ? (sp ? { from: sp.from, to: sp.to, lesson: N, live: true } : { from: L1, to: N ? Lesson.addDays(N, -1) : Lesson.addDays(L1, 6), lesson: N, live: true }) : null
      };
    });
  }
  var PKEYS = ['prev', 'recent', 'now'];
  function dayOf(iso) { return +iso.slice(8, 10); }
  function perLabel(p) { return p.live ? '진행 중 ' + md(p.from) + '~' : md(p.from) + '~' + (p.from.slice(5, 7) === p.to.slice(5, 7) ? dayOf(p.to) : md(p.to)); }
  function perShort(p) { return p.live ? '진행' : md(p.from) + '~'; }
  function perTip(p) {
    return p.live ? mdw(p.from) + ' ~ 오늘 · 진행 중' + (p.lesson ? ' (' + mdw(p.lesson) + ' 수업 레포트 기간)' : '')
      : mdw(p.from) + ' ~ ' + mdw(p.to) + ' · ' + mdw(p.lesson) + ' 수업 레포트 기간';
  }
  /* 학생 한 명 · 한 기간 — { k: ok | none | pre, done, days, from, to } */
  function perVal(s, p) {
    var a = app[s.id];
    if (!p || !a || !a.ok || !a.data) return null;
    if (p.live) {
      var t0 = DDay.today(), to = p.to < t0 ? p.to : t0;
      if (to < p.from || !weekdays(p.from, to, a.data)) return { k: 'pre' };
      var wl = AppWeek.compute(a.data, p.from, to, t0);
      if (wl && wl.hwDays) return { k: 'ok', done: wl.hwDone, days: wl.hwDays, from: p.from, to: to };
      /* 아직 센 날이 없고 오늘만 남았으면(마감 전) 「아직」 */
      return { k: wl && wl.allNew ? 'new' : wl && !wl.days.some(function (x) { return !x.weekend && x.date < t0; }) ? 'pre' : 'none' };
    }
    var w = AppWeek.compute(a.data, p.from, p.to, DDay.today());
    return w && w.hwDays ? { k: 'ok', done: w.hwDone, days: w.hwDays, from: p.from, to: p.to } : { k: w && w.allNew ? 'new' : 'none' };
  }

  /* ---------- 학생 줄 정렬 — 머리칸을 누르면 그 기간 기준 (많이 한 순 ↔ 적게 한 순 · 20261031g) ----------
     기본은 가장 최근 레포트 기간 · 많이 한 순. 비율 → 제출한 날 → 이름순 · 숫자가 없는 학생은 그 아래 · 「+ 과제 링크 연결」은 맨 아래
     모든 반에 같이 적용 · 이 기기에 기억 (mhub.appSort = most | least · mhub.appSortP = prev | recent | now)
     레포트 발송 학생 목록은 그 레포트 기간 하나로 같은 방향(sortStudents) */
  var SORT_KEY = 'mhub.appSort', SORTP_KEY = 'mhub.appSortP';
  function appSort() { try { return localStorage.getItem(SORT_KEY) === 'least' ? 'least' : 'most'; } catch (e) { return 'most'; } }
  function appSortP() { try { var v = localStorage.getItem(SORTP_KEY); return PKEYS.indexOf(v) !== -1 ? v : 'recent'; } catch (e) { return 'recent'; } }
  function setAppSort(v, pk) {
    try {
      localStorage.setItem(SORT_KEY, v === 'least' ? 'least' : 'most');
      if (pk) localStorage.setItem(SORTP_KEY, pk);
    } catch (e) {}
    window.dispatchEvent(new CustomEvent('jt:appsort'));
  }
  /* 머리칸 — 같은 칸이면 방향만 바꾸고, 다른 칸이면 그 칸 · 많이 한 순 */
  function sortByHead(pk) { setAppSort(appSortP() === pk ? (appSort() === 'most' ? 'least' : 'most') : 'most', pk); }
  function sortKeyOf(s, c) {
    var x = appState(s, c.cy);
    if (x.k === 'need') return { g: 3 };
    var v = c.per ? perVal(s, c.per[appSortP()]) : null;
    return v && v.k === 'ok' ? { g: 0, r: v.done / v.days, n: v.done } : { g: x.k === 'wait' || x.k === 'fail' ? 2 : 1 };
  }
  /* ---------- 빠른 상담 (20261108s · quicknote.js) ----------
     수업 시간(그 반 수업일 · 시작 30분 전 ~ 끝) — 이번 주(기준 기간) 과제를 안 낸 학생을 위로(✕ 많은 순) · 오늘 이미 상담한 학생은 그 아래
     그 밖에는 지금 순서 그대로 */
  function hmMin(hm) { var m = /^(\d{1,2}):(\d{2})/.exec(hm || ''); return m ? +m[1] * 60 + +m[2] : null; }
  function classNow(cls) {
    var m = (Store.metaOf && Store.metaOf(cls)) || {}, a = hmMin(m.start), b = hmMin(m.end);
    if (a == null || b == null) return false;
    var ds = lessonDates(cls), t0 = DDay.today();
    if (!ds || ds.indexOf(t0) === -1) return false;
    var d = new Date(), now = d.getHours() * 60 + d.getMinutes();
    return now >= a - 30 && now <= b;
  }
  /* 학생 한 명 · 기준 기간 — { known, done, total, miss: [날짜], period, goalLesson, m } (상담 창 맨 위 · 약속 버튼) */
  function hwInfo(sid) {
    var s = rowById(sid) || stu(sid);
    var cls = s && (s.class_name || s.className || '');
    var c = cls && (st.clsBy || {})[cls];
    var P = c ? hwPeriod(c) : null;
    if (!P) return null;
    var t0 = DDay.today(), a = app[sid], out = { known: false, done: 0, total: 0, miss: [], period: P, cls: cls };
    var ds = lessonDates(cls) || [], nx = ds.filter(function (d) { return d > P.lesson; })[0];
    out.goalLesson = nx || (P.lesson ? Lesson.addDays(P.lesson, 7) : '');
    if (a && a.ok && a.data && P.upto >= P.from) {
      var w = AppWeek.compute(a.data, P.from, P.upto, t0);
      if (w) {
        out.known = true;
        w.days.forEach(function (x) {
          if (x.weekend) return;
          if ((x.hw === 'onTime' || x.hw === 'late') && x.date <= t0) out.done++;
          else if (x.hw === 'none' && x.date < t0) out.miss.push(x.date);
        });
        out.total = out.done + out.miss.length;
      }
    }
    out.m = out.total || weekdaysIn(P, cls).length;
    return out;
  }
  /* 빠른 상담 기준 기간 (20261109c · quicknote.js) — 그 반의 가장 최근 수업 전 주(D-7 ~ D-1 · 레포트 기간 recent) 하나로 고정
       예전 hwInfo 는 월요일에 새 주 과제가 하나라도 생기면 진행 중인 주로 넘어가 「이번 주 과제 0/0 · 1/1」 · 「전부 1개」가 나왔다
     { known, done, total, miss, period: { from, to, lesson, label 「11/2~11/6」 }, live: { done, total } (진행 중인 주 · 작게) ,
       m = 가장 최근에 다 끝난 주의 과제 수(다음 주 과제 수는 미리 알 수 없다 · 모르면 평일 수) , goalLesson = 다음 수업 (그 수업 전 주로 약속 판정) } */
  function consultInfo(sid) {
    var s = rowById(sid) || stu(sid);
    var cls = s && (s.class_name || s.className || '');
    var c = cls && (st.clsBy || {})[cls];
    if (!c || !c.per || !c.per.recent || !window.AppWeek) return null;
    var r = c.per.recent, t0 = DDay.today(), a = app[sid], wd = weekdaysIn(r, cls);
    var out = { known: false, done: 0, total: 0, miss: [], cls: cls,
      period: { from: r.from, to: r.to, lesson: r.lesson, word: '지난주', label: wd.length ? md(wd[0]) + '~' + md(wd[wd.length - 1]) : md(r.from) + '~' + md(r.to) } };
    var ds = lessonDates(cls) || [], nx = ds.filter(function (d) { return d > r.lesson; })[0];
    out.goalLesson = (c.per.now && c.per.now.lesson) || nx || Lesson.addDays(r.lesson, 7);
    if (a && a.ok && a.data) {
      var w = AppWeek.compute(a.data, r.from, r.to < t0 ? r.to : t0, t0);
      if (w) {
        out.known = true;
        w.days.forEach(function (x) {
          if (x.weekend) return;
          if ((x.hw === 'onTime' || x.hw === 'late') && x.date <= t0) out.done++;
          else if (x.hw === 'none' && x.date < t0) out.miss.push(x.date);
        });
        out.total = out.done + out.miss.length;
      }
    }
    out.m = out.total || wd.length;
    var n = c.per.now;
    if (n && n.from < t0 && out.known) {
      var lv = hwCount(sid, n.from, n.to);
      if (lv && lv.total) out.live = { from: n.from, done: lv.done, total: lv.total };
    }
    return out;
  }
  /* 학생 카드 — 최근 n주(수업마다 그 수업 전 주) 제출 수 · 오래된 것부터 [{ from, to, lesson, done, total, known }] (20261109c) */
  function recentWeeks(sid, n) {
    var s = rowById(sid) || stu(sid), cls = s && (s.class_name || s.className || '');
    var ds = cls && lessonDates(cls);
    if (!ds || !window.AppWeek) return [];
    var t0 = DDay.today(), sc = Store.schedOf(cls), first = (sc && sc.first) || '';
    var past = ds.filter(function (d) { return d <= t0 && (!first || d >= first); }).slice(-(n || 8));
    return past.map(function (L) {
      var x = AppWeek.lastWeek(L, app[sid] && app[sid].data), c = hwCount(sid, x.from, x.to);
      return { from: x.from, to: x.to, lesson: L, done: c ? c.done : 0, total: c ? c.total : 0, known: !!c };
    });
  }
  /* 그 기간 날짜별 — [{ date, hw, rest }] (평일만 · onTime · late · none · exempt · off · today · future · rest = 수업일 쉬는 날(대전 같은 반 · 20270102d 미제출 명단 요일 줄이 뺌)) */
  function hwWeek(sid, from, to) {
    var a = app[sid];
    if (!a || !a.ok || !a.data || !window.AppWeek) return null;
    var t0 = DDay.today(), w = AppWeek.compute(a.data, from, to < t0 ? to : t0, t0);
    return w ? w.days.filter(function (x) { return !x.weekend; }).map(function (x) { return { date: x.date, hw: x.hw, tw: !!x.tw, rest: !!x.rest }; }) : null;
  }
  /* 예전 「과제」 상담이 속한 기간 — 그 날짜가 들어 있는 레포트 기간(다음 수업 전 주 D-7 ~ D-1)
     수업 날 남긴 기록은 그 수업 전 주 (수업 중 현장 상담은 지난주 과제 이야기 · 예전 빠른 상담 창의 기간과 같다) */
  function periodAt(cls, iso) {
    var ds = lessonDates(cls);
    if (!ds || !window.AppWeek || !iso) return null;
    var sc = Store.schedOf(cls), first = (sc && sc.first) || '';
    var L = ds.filter(function (d) { return d >= iso && (!first || d >= first); })[0];
    if (!L) return null;
    var x = inCls(cls, function () { return AppWeek.lastWeek(L); });
    return { from: x.from, to: x.to, lesson: L };
  }
  /* 그 기간에 낸 과제 · 전체 (늦게 = 냄 · 면제 · 과제 없는 날 · 오늘 아직 안 낸 것은 뺌) — 숫자 약속 판정 */
  function hwCount(sid, from, to) {
    var a = app[sid];
    if (!a) return undefined;
    if (!a.ok || !a.data) return null;
    var t0 = DDay.today(), w = AppWeek.compute(a.data, from, to < t0 ? to : t0, t0), n = { done: 0, total: 0 };
    if (!w) return null;
    w.days.forEach(function (x) {
      if (x.weekend) return;
      if (x.hw === 'onTime' || x.hw === 'late') { n.done++; n.total++; }
      else if (x.hw === 'none' && x.date < t0) n.total++;
    });
    return n;
  }
  function missOfRow(sid) { var h = hwInfo(sid); return h && h.known ? h.miss.length : 0; }
  function sortRows(rows, c) {
    var dir = appSort() === 'least' ? 1 : -1;
    if (c && classNow(c.name)) {
      var done = function (s) { return window.QuickNote && QuickNote.todayNote ? !!QuickNote.todayNote(s.id) : false; };
      return rows.map(function (s) { return { s: s, x: missOfRow(s.id), d: done(s) }; }).sort(function (a, b) {
        var ga = a.d ? 2 : a.x ? 0 : 1, gb = b.d ? 2 : b.x ? 0 : 1;
        if (ga !== gb) return ga - gb;
        if (a.x !== b.x) return b.x - a.x;
        return byName(a.s, b.s);
      }).map(function (x) { return x.s; });
    }
    return rows.map(function (s) { return { s: s, k: sortKeyOf(s, c) }; }).sort(function (a, b) {
      if (a.k.g !== b.k.g) return a.k.g - b.k.g;
      if (a.k.g === 0 && a.k.r !== b.k.r) return (a.k.r - b.k.r) * dir;
      if (a.k.g === 0 && a.k.n !== b.k.n) return (a.k.n - b.k.n) * dir;
      return byName(a.s, b.s);
    }).map(function (x) { return x.s; });
  }
  /* 레포트 발송 — 그 레포트 기간 칩 하나 (예전과 같은 정렬 · 방향만 같이 씀) */
  function sortByLesson(rows, cy, lessonDate) {
    var dir = appSort() === 'least' ? 1 : -1;
    return rows.map(function (s) {
      var x = appState(s, cy, lessonDate);
      return { s: s, g: x.k === 'need' ? 2 : x.k === 'ok' ? 0 : 1, r: x.w ? x.w.hwDone / x.w.hwDays : 0, n: x.w ? x.w.hwDone : 0 };
    }).sort(function (a, b) {
      if (a.g !== b.g) return a.g - b.g;
      if (a.g === 0 && a.r !== b.r) return (a.r - b.r) * dir;
      if (a.g === 0 && a.n !== b.n) return (a.n - b.n) * dir;
      return byName(a.s, b.s);
    }).map(function (x) { return x.s; });
  }
  /* 레포트 발송 목록 머리줄의 작은 글자 버튼 두 개 (그 화면은 기간이 하나라 예전처럼) */
  function sortBarHtml() {
    var v = appSort();
    return '<span class="app-sort" role="group" aria-label="학생 줄 정렬">' +
      [['most', '많이 한 순'], ['least', '적게 한 순']].map(function (o) {
        return '<button type="button" class="app-sort__b' + (v === o[0] ? ' is-on' : '') + '" data-app-sort="' + o[0] + '" aria-pressed="' + (v === o[0]) + '" title="과제 ' + o[1] + ' (이 기기에 기억)">' + o[1] + '</button>';
      }).join('') + '</span>';
  }
  /* 세 기간 머리칸 — 마우스를 올리면 전체 기간 · 누르면 그 기간 정렬 · 지금 기준 칸에 ▼(많이 한 순) ▲(적게 한 순) */
  function headHtml(c) {
    if (!c.per) return '<span class="tdc-tri tdc-tri--head" aria-hidden="true"></span>';
    var pk = appSortP(), dir = appSort();
    return '<span class="tdc-tri tdc-tri--head" role="group" aria-label="과제 기간 (누르면 그 기간으로 정렬)">' + PKEYS.map(function (k) {
      var p = c.per[k];
      if (!p) return '<span class="tdc-th tdc-th--empty"></span>';
      var on = pk === k, tip = perTip(p);
      return '<button type="button" class="tdc-th' + (p.live ? ' is-live' : '') + (on ? ' is-on' : '') + '" data-app-sortp="' + k + '" data-tip="' + esc(tip) + '" aria-pressed="' + on + '"' +
        ' aria-label="' + esc(tip + (on ? ' · 지금 ' + (dir === 'most' ? '많이 한 순' : '적게 한 순') : '') + ' · 누르면 이 기간으로 정렬') + '">' +
        '<span class="hd-full">' + esc(perLabel(p)) + '</span><span class="hd-short">' + esc(perShort(p)) + '</span>' + (on ? '<i class="tdc-th__dir">' + (dir === 'most' ? '▼' : '▲') + '</i>' : '') + '</button>';
    }).join('') + '</span>';
  }
  /* 학생 줄 세 칸 — 숫자 칩만 「4/5」 (100% 초록 · 60~80% 파랑 · 20~40% 주황 · 0% 빨강) · 진행 중은 점선 ·
     링크 없는 학생은 세 칸을 합쳐 [+ 과제 링크 연결] 하나 · 불러오는 중 · 못 불러옴 · 수업일 미정도 세 칸을 합친다 */
  function triHtml(s, c) {
    var x = appState(s, c.cy);
    var span = function (h) { return '<span class="tdc-tri__span">' + h + '</span>'; };
    if (x.k === 'need' || x.k === 'wait' || x.k === 'fail') return span(appCell(s, c.cy));
    if (!c.per) return span('<span class="tdc-app tdc-app--none">과제 · 수업일 정하면 보임</span>');
    if (!c.per.recent && !c.per.now) return span('<span class="tdc-app tdc-app--none">과제 · 첫 수업 뒤부터 보임</span>');
    return PKEYS.map(function (k) {
      var p = c.per[k];
      if (!p) return tl('') + '<span class="tdc-tc tdc-tc--empty" aria-hidden="true"></span>';
      return tl(perLabel(p)) + triCell(s, p, perVal(s, p), p.live ? ' is-live' : '');
    }).join('');
  }
  /* 휴대폰(600px 이하) — 칸 위에 아주 작게 기간 이름 (컴퓨터는 머리칸이 있어 숨김 · 20261106a · 600px 20261106b) */
  function tl(t) { return '<span class="tdc-tl num" aria-hidden="true">' + esc(t) + '</span>'; }
  function triCell(s, p, v, live) {
      if (!v || v.k === 'pre') return '<span class="tdc-tc tdc-tc--muted' + live + '" title="' + esc(perTip(p)) + '">시작 전</span>';
      if (v.k === 'new') return '<span class="tdc-tc tdc-tc--muted tdc-tc--new' + live + '" title="' + esc(perTip(p) + ' — 신입생 (수강 시작 전 · 세지 않음)') + '">신입생</span>';
      if (v.k === 'none') return '<span class="tdc-tc tdc-tc--muted' + live + '" title="' + esc(perTip(p) + ' — 앱 과제 없음') + '">없음</span>';
      var tip = mdw(v.from) + ' ~ ' + mdw(v.to) + ' · 평일 ' + v.days + '일 중 ' + v.done + '일 제출' + (p.live ? ' (진행 중 · 오늘은 내면 셈)' : '');
      return '<button type="button" class="tdc-tc tdc-app--btn tdc-app--' + hwTone(v.done, v.days) + live + ' num" data-app-detail="' + esc(s.id) + '" data-app-from="' + esc(p.from) + '" data-app-to="' + esc(p.to) + '" data-app-lesson="' + esc(p.lesson || '') + '"' + (p.live ? ' data-app-live="1"' : '') +
        ' data-tip="' + esc(tip) + '" aria-expanded="' + (det.sid === s.id && det.from === p.from) + '" aria-label="' + esc(v.done + '/' + v.days + ' · ' + tip + ' · 누르면 날짜별 표') + '">' + v.done + '/' + v.days +
        /* 그 기간에 과제 상담이 있으면 작은 💬 — 누르면 그 상담 (quicknote.js · 20261109c) */
        (!p.live && window.QuickNote && QuickNote.hwMark ? QuickNote.hwMark(s.id, p.from) : '') + '</button>';
  }
  /* 학생 목록 펼치기 · 접기 — 예전 자리(학생 목록 바로 위 머리줄 왼쪽) · 테두리 있는 작은 알약 「학생 11명 ▾」 / 같은 자리 「접기 ▴」 (20261102g)
     보라 글자 · 누르는 영역 40px 이상 · 펼치면 머리줄(버튼 · 칸 이름)이 카드 안에서 화면 위에 붙어 따라온다 · 반마다 이 기기에 기억
     (20261102f 의 카드 아래 전체 폭 버튼은 없앴다) */
  function toggleBar(key, n, open, c) {
    var pill = '<span class="tdc-tgcell"><button type="button" class="tdc-pill" data-toggle aria-expanded="' + open + '" aria-label="' + esc(key + (open ? ' 학생 목록 접기' : ' 학생 ' + n + '명 펼치기')) + '">' +
      (open ? '접기 <span class="tdc-pill__ar" aria-hidden="true">▴</span>' : '학생 ' + n + '명 <span class="tdc-pill__ar" aria-hidden="true">▾</span>') + '</button></span>';
    return '<div class="tdc-togglebar' + (open ? ' is-sticky' : '') + (open && c ? ' tdc-grid' : '') + '">' + pill +
      (open && c ? headHtml(c) + '<span class="tdc-grid__rest" aria-hidden="true"></span>' : '') + '</div>';
  }
  /* 머리줄이 붙을 높이 — 위 탭 막대 바로 아래 */
  function stickyTop() {
    var tb = document.querySelector('.topbar');
    var h = tb && tb.offsetHeight ? tb.offsetHeight : 0;
    document.documentElement.style.setProperty('--td-sticky', h + 'px');
  }
  window.addEventListener('resize', function () { stickyTop(); });
  setTimeout(stickyTop, 0);
  document.addEventListener('jt:tab', function () { setTimeout(stickyTop, 0); });
  /* 반 카드 위 「+ 과제 링크 연결 필요 n명」 — 누르면 그 학생들 링크 칸이 차례로 펼쳐진다 (applink.js) */
  function needIds(rows, cy) { return rows.filter(function (s) { var x = appState(s, cy); return x.k === 'need' && x.why !== 'expired'; }).map(function (s) { return s.id; }); }
  function needBtn(ids) {
    return ids.length ? '<button type="button" class="tdc-link-btn tdc-need num" data-app-need="' + esc(ids.join(',')) + '" title="누르면 그 학생들 링크 칸이 차례로 펼쳐집니다">+ 과제 링크 연결 필요 ' + ids.length + '명</button>' : '';
  }
  function openAppLink(ids) { if (window.AppLink) AppLink.open(ids); }

  /* ---------- 과제 평균 (20261031g) ----------
     세 기간과 같다 — 「과제 평균  10/8~14 62% · 10/15~21 58% · 진행 중 40%」 (학생마다 제출한 날 / 과제 있던 날의 평균)
     80% 이상 초록 · 50~79% 파랑 · 50% 미만 주황 · 진행 중은 점선. 「+ 과제 링크 연결」 학생 · 못 불러온 학생은 빼고 「(링크 없는 2명 제외)」 */
  function avgOfPer(rows, cy, p) {
    var rates = [], need = 0, wait = 0, fail = 0, pre = true;
    rows.forEach(function (s) {
      var x = appState(s, cy);
      if (x.k === 'need') { need++; return; }
      if (x.k === 'wait') { wait++; return; }
      if (x.k === 'fail') { fail++; return; }
      var v = perVal(s, p);
      if (v && v.k !== 'pre') pre = false;
      if (v && v.k === 'ok') rates.push(v.done / v.days);
    });
    return { need: need, wait: wait, fail: fail, pre: pre, pct: rates.length ? Math.round(rates.reduce(function (a, b) { return a + b; }, 0) / rates.length * 100) : null };
  }
  function avgTone(p) { return p >= 80 ? 'ok' : p >= 50 ? 'mid' : 'low'; }
  /* 과제일 수 — 그 학생 기록에 붙은 반 기준(AppWeek · 평일 수업 현강 반은 수업 전날만 주말 · 20261229e) */
  function weekdays(from, to, data) { return weekdayList(from, to, data).length; }
  function weekdayList(from, to, data) {
    var f = function () { var a = []; for (var d = from; d <= to; d = Lesson.addDays(d, 1)) { var w = Lesson.dowOf(d); if (window.AppWeek && AppWeek.isWeekend ? !AppWeek.isWeekend(d) : w !== 0 && w !== 6) a.push(d); } return a; };
    return window.AppWeek && AppWeek.under ? AppWeek.under(data, f) : f();
  }
  function avgLineHtml(c) {
    if (c.name === '(반 없음)' || !c.rows.length || !c.per) return '';
    var ps = PKEYS.map(function (k) { return c.per[k]; }).filter(Boolean);
    if (!ps.length) return '';
    var avgs = ps.map(function (p) { return { p: p, a: avgOfPer(c.rows, c.cy, p) }; });
    var body;
    if (avgs.some(function (v) { return v.a.wait; })) body = '<span class="tdc-avg tdc-avg--wait"><i class="spin" aria-hidden="true"></i>불러오는 중</span>';
    else {
      body = '<span class="tdc-chips">' + avgs.map(function (v) {
        var name = v.p.live ? '진행 중' : perLabel(v.p), live = v.p.live ? ' is-live' : '', tip = perTip(v.p);
        if (v.p.live && v.a.pre) return '<span class="tdc-avg tdc-avg--none' + live + ' num" title="' + esc(tip) + '">진행 중 시작 전</span>';
        return v.a.pct === null
          ? '<span class="tdc-avg tdc-avg--none' + live + ' num" title="' + esc(tip + ' — 과제 기록이 있는 학생이 없습니다') + '">' + esc(name) + ' 과제 없음</span>'
          : '<span class="tdc-avg tdc-avg--' + avgTone(v.a.pct) + live + ' num" title="' + esc(tip + ' — 반 평균 과제율') + '">' + esc(name + ' ' + v.a.pct + '%') + '</span>';
      }).join('') + nudgeHtml(c) + '</span>';
      var a0 = avgs[0].a, ex = [];
      if (a0.need) ex.push('링크 없는 ' + a0.need + '명');
      if (a0.fail) ex.push('못 불러온 ' + a0.fail + '명');
      if (ex.length) body += '<span class="tdc-line__note">(' + ex.join(' · ') + ' 제외)</span>';
    }
    return '<div class="tdc-line tdc-line--app" data-cls="' + esc(c.name) + '"><span class="tdc-line__t">과제 평균</span>' + body + refreshBtn('data-app-refresh-cls', c.name, c.name + ' 과제 기록 새로고침') + '</div>';
  }
  /* ---------- 과제 독려 (20261101g · 20261101h · welcome.js · migration-054 · 055) ----------
     대상 = 「지난 수업 이후」 — 직전 주(가장 최근 수업 L1 의 레포트 기간 D-7 ~ D-1 · 「10/24~30」 칩)와
       진행 중(L1 ~ 오늘)에서 마감이 지난 과제(평일 · 앱 기록 「안 냄」) 중 하나라도 안 낸 학생
       두 칸은 학생 줄 칩과 똑같이 센다 (perVal · AppWeek) — 칩 「3/5」면 밀린 날 2개
       오늘 과제는 마감 전이라 세지 않는다 (AppWeek 「오늘」 · 냈으면 센다) · 퇴원 · 결석 처리와 무관하게 앱 과제 기록으로만
       링크가 없거나 못 불러온 학생은 판단할 수 없어 뺀다 · 학생 번호가 없으면 「번호 없음 n명」
     「진행 중」 칩 오른쪽 [과제 문자 · 독려 19 · 칭찬 3] (20261107c) — 칭찬 = 그 주 지금까지 나온 과제를 모두 낸 학생(늦게 낸 것 포함 · 면제는 뺌 · 0개면 없음)
       칭찬 0명이면 「과제 문자 · 독려 19」 · 독려 0명이면 「과제 문자 · 칭찬 3」 · 둘 다 0이면 버튼 없음 · 오늘 이미 칭찬 받은 학생은 칭찬 수에서 뺀다
     정말 0명이면 연하게 「밀린 과제 없음 👍」 · 옆에 작게 「오늘 10:20 보냄 4명」
     기준 기간 하나 (20261108r · hwPeriod) — 독려 · 칭찬 모두 이 기간만 센다
       수업 날 — 그 수업 전 주(D-7 ~ D-1) · 수업이 끝난 뒤(반 끝 시각 지남)면 「지난주」(after) · 끝나기 전이면 「이번 주」
       수업 다음 날부터 — 새 주 과제가 하나라도 생기면 진행 중 주(L1 ~ 다음 수업 전날 · 「이번 주」) · 아직 없으면 지난 주 그대로(「지난주」) */
  function nowHM() { var d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function newWeekStarted(c, p, t0) {
    return c.rows.some(function (s) {
      var a = app[s.id];
      if (!a || !a.ok || !a.data) return false;
      var w = AppWeek.compute(a.data, p.from, t0, t0);
      return !!(w && w.days.some(function (x) { return !x.weekend && x.date >= p.from && x.date <= t0 && ['none', 'onTime', 'late', 'exempt', 'today', 'wait'].indexOf(x.hw) !== -1; }));
    });
  }
  function hwPeriod(c) {
    if (!c || !c.per || !window.AppWeek) return null;
    var t0 = DDay.today(), r = c.per.recent, n = c.per.now, m = (Store.metaOf && Store.metaOf(c.name)) || {};
    var mk = function (p, lesson, word, extra) { return Object.assign({ from: p.from, to: p.to }, p.rest ? { rest: p.rest } : {}, { lesson: lesson || '', word: word, upto: p.to < t0 ? p.to : t0, winFrom: Lesson.addDays(p.from, 1), winTo: lesson && lesson < t0 ? lesson : t0 }, extra || {}); };
    if (r && r.lesson === t0) {
      var ended = !!(m.end && nowHM() >= m.end);
      return mk(r, r.lesson, ended ? '지난주' : '이번 주', { after: ended ? 'today' : '' });
    }
    if (n && n.from <= t0 && newWeekStarted(c, n, t0)) return mk({ from: n.from, to: n.to }, n.lesson, '이번 주');
    if (r) return mk(r, r.lesson, '지난주', { after: 'nonew' });
    return null;
  }
  function weekdaysIn(p, cls) { return inCls(cls, function () { return weekdayList(p.from, p.to).filter(function (d) { return d !== p.rest; }); }); }   /* 쉬는 날(수업일) 빼고 */
  function nudgeOf(c) {
    var P = hwPeriod(c);
    if (!P || P.upto < P.from) return null;
    var t0 = DDay.today();
    var ps = [{ from: P.from, to: P.upto }];
    var wd = weekdaysIn(P, c.name);
    var out = { ids: [], miss: {}, seen: {}, phone: 0, noPhone: 0, judged: 0, praise: [], total: {},
      period: { from: P.from, to: P.to, lesson: P.lesson, word: P.word, after: P.after || '', winFrom: P.winFrom, winTo: P.winTo, cls: c.name,
                fromLabel: mdw(P.from), toLabel: mdw(P.to), lessonLabel: P.lesson ? mdw(P.lesson) : '', hwFrom: wd.length ? md(wd[0]) : md(P.from), hwTo: wd.length ? md(wd[wd.length - 1]) : md(P.to) } };
    c.rows.forEach(function (s) {
      var a = app[s.id];
      if (!a || !a.ok || !a.data) return;
      var seen = false, ds = [], dn = {};
      ps.forEach(function (p) {
        var w = AppWeek.compute(a.data, p.from, p.live && p.to > t0 ? t0 : p.to, t0);
        if (!w) return;
        seen = true;
        w.days.forEach(function (x) {
          if (!x.weekend && x.hw === 'none' && x.date < t0 && ds.indexOf(x.date) === -1) ds.push(x.date);
          if (!x.weekend && (x.hw === 'onTime' || x.hw === 'late') && x.date <= t0) dn[x.date] = 1;     /* 낸 과제 (늦게 포함 · 면제 · 과제 없는 날은 안 셈) */
        });
      });
      if (!seen) return;
      out.judged++;
      out.seen[s.id] = 1;
      ds.sort();
      if (!ds.length) {
        var tot = Object.keys(dn).length, y = stu(s.id) || s;
        if (tot && Store.phoneDigits(y.studentPhone || y.student_phone || '').length >= 10) { out.praise.push(s.id); out.total[s.id] = tot; }
        return;
      }
      out.ids.push(s.id);
      out.miss[s.id] = ds.map(mdw).join('·');                 /* 「10/27(화)·10/29(목)」 (20261101m) */
      var x = stu(s.id) || s;
      if (Store.phoneDigits(x.studentPhone || x.student_phone || '').length >= 10) out.phone++; else out.noPhone++;
    });
    return out;
  }
  var nudgeSent = null;            /* 오늘 보낸 과제 독려 [{ student_id, target, at }] */
  var praised = null;              /* 오늘 이미 칭찬 받은 학생 { id: 1 } (20261107c) */
  function loadPraised() {
    if (!window.Welcome || !Welcome.praisedToday) return;
    Welcome.praisedToday().then(function (ids) {
      var m = {}; (ids || []).forEach(function (id) { m[id] = 1; });
      var changed = JSON.stringify(m) !== JSON.stringify(praised || {}) || praised === null;
      praised = m;
      if (changed) Array.prototype.forEach.call(document.querySelectorAll('[data-nudge-box]'), function (el) { var c = (st.clsBy || {})[el.dataset.nudgeBox]; if (c) el.innerHTML = nudgeInner(c); });
    });
  }
  function praiseLeft(v) { return v.praise.filter(function (id) { return !(praised && praised[id]); }); }
  function loadNudgeSent() {
    if (!window.Welcome || !Welcome.sentToday) return;
    Welcome.sentToday('nudge').then(function (list) {
      var h = JSON.stringify(list || []);
      if (JSON.stringify(nudgeSent || []) === h && nudgeSent) return;
      nudgeSent = list || [];
      Array.prototype.forEach.call(document.querySelectorAll('[data-nudge-sent]'), function (el) { el.innerHTML = sentText(el.dataset.nudgeSent); });
    });
  }
  function sentText(cls) {
    var c = (st.clsBy || {})[cls];
    if (!c || !nudgeSent || !nudgeSent.length) return '';
    var mine = {}, last = '';
    nudgeSent.forEach(function (x) { if (c.rows.some(function (s) { return s.id === x.student_id; })) { mine[x.student_id] = 1; if (!last || x.at > last) last = x.at; } });
    var n = Object.keys(mine).length;
    if (!n) return '';
    var d = new Date(last);
    return '오늘 ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ' 보냄 ' + n + '명';
  }
  function nudgeHtml(c) {
    if (Store.isEnded(c.name)) return '';                 /* 종강 — 낼 과제가 없다 (20261106c) */
    var v = nudgeOf(c);
    if (!v || !v.judged) return '';
    if (nudgeSent === null) setTimeout(loadNudgeSent, 0);
    if (praised === null) setTimeout(loadPraised, 0);
    if (hwHist === null) setTimeout(loadHwHist, 0);
    return '<span class="tdc-nudge-box" data-nudge-box="' + esc(c.name) + '">' + nudgeInner(c, v) + '</span>';
  }
  /* 「과제 문자 · 독려 19 · 칭찬 3」 — 칭찬 0 · 독려 0 이면 그 칸을 뺀다 · 둘 다 0 이면 버튼 없음 (20261107c) */
  function nudgeLabel(dN, pN) { return '과제 문자' + (dN ? ' · 독려 ' + dN : '') + (pN ? ' · 칭찬 ' + pN : ''); }
  function nudgeInner(c, v) {
    v = v || nudgeOf(c);
    if (!v) return '';
    var sent = '<small class="tdc-nudge__sum num" data-nudge-sum="' + esc(c.name) + '">' + sumText(c.name) + '</small>' +
      '<small class="tdc-nudge__sent num" data-nudge-sent="' + esc(c.name) + '">' + sentText(c.name) + '</small>';
    var dN = v.phone, pN = praiseLeft(v).length;
    var btn = dN || pN ? '<button type="button" class="btn btn--sm tdc-nudge num" data-nudge="' + esc(c.name) + '" aria-label="' + esc('과제 문자 — 독려 ' + dN + '명 · 칭찬 ' + pN + '명') + '">' + esc(nudgeLabel(dN, pN)) + '</button>' : '';
    if (!v.ids.length) return btn + (btn ? '' : '<span class="tdc-nudge-ok" title="지난 수업 이후 마감이 지난 과제를 모두 냈습니다">밀린 과제 없음 👍</span>') + sent;
    return btn + (dN ? '' : '<span class="tdc-nudge-ok is-warn">안 낸 학생 ' + v.ids.length + '명</span>') +
      (v.noPhone ? '<small class="tdc-nudge__nophone num">번호 없음 ' + v.noPhone + '명</small>' : '') + sent;
  }
  function openNudge(cls) {
    var c = (st.clsBy || {})[cls];
    var v = nudgeOf(c);
    if (!v || (!v.ids.length && !v.praise.length) || !window.Welcome) return;
    Welcome.nudge({ students: v.ids, miss: v.miss, praise: v.praise, total: v.total, period: v.period });
  }
  /* 반 카드 「이번 주 독려 18통 · 칭찬 6통」 (20261108r · migration-086 hw_msg_history) — 기준 기간에 그 반 학생이 받은 과제 문자 (직접 + 수업 전 자동) */
  var hwHist = null;
  function loadHwHist() {
    if (!window.Welcome || !Welcome.hwHistory) return;
    var t0 = DDay.today();
    Welcome.hwHistory(Lesson.addDays(t0, -21), t0).then(function (rows) {
      var h = JSON.stringify(rows || []);
      if (hwHist && JSON.stringify(hwHist) === h) return;
      hwHist = rows || [];
      Array.prototype.forEach.call(document.querySelectorAll('[data-nudge-sum]'), function (el) { el.innerHTML = sumText(el.dataset.nudgeSum); });
    });
  }
  function sumText(cls) {
    var c = (st.clsBy || {})[cls];
    if (!c || !hwHist || !hwHist.length) return '';
    var v = nudgeOf(c);
    if (!v) return '';
    var P = v.period, ids = {}, n = { nudge: 0, praise: 0 };
    c.rows.forEach(function (s) { ids[s.id] = 1; });
    hwHist.forEach(function (x) {
      var d = isoKst(x.at);
      if (ids[x.student_id] && d >= P.winFrom && d <= P.winTo && n[x.kind] !== undefined) n[x.kind]++;
    });
    if (!n.nudge && !n.praise) return '';
    return esc(P.word + ' ' + [n.nudge ? '독려 ' + n.nudge + '통' : '', n.praise ? '칭찬 ' + n.praise + '통' : ''].filter(Boolean).join(' · '));
  }
  function isoKst(at) { var d = new Date(new Date(at).getTime() + 9 * 3600000); return d.toISOString().slice(0, 10); }
  window.addEventListener('jt:welcome-sent', function (e) {
    if (e.detail && e.detail.kind !== 'nudge') return;
    nudgeSent = null;
    hwHist = null;
    loadNudgeSent();
    loadPraised();
    loadHwHist();
  });

  function linesHtml(c, chips) {
    if (c.name === '(반 없음)' || !c.rows.length) return '';
    var lat = latestPub(c, chips);
    return (chips.length ? '<div class="tdc-line"><span class="tdc-line__t">레포트 발송</span><span class="tdc-chips" aria-label="최근 수업 레포트 발송">' + chips.map(function (x) { return chipHtml(c, x); }).join('') + '</span>' +
        (lat ? '<button type="button" class="tdc-replatest" data-rep-view="' + esc(c.name) + '" data-week="' + esc(lat.week) + '" title="' + esc(Store.dateWithDow(lat.date) + ' 수업 레포트를 학부모 화면으로') + '">최근 레포트 보기 ↗</button>' : '') + '</div>' : '') +
      avgLineHtml(c) +
      (window.RNote ? RNote.cardLine(c.name, c.rows.length) : '');          /* 이번 복습 노트 연 학생 8/11 — 반 전체 숫자만 (20261031l) */
  }

  /* 학생 줄 — 이름 | 세 칸 | 버튼 (휴대폰에서는 버튼을 「⋯」 하나로 묶는다 · 20261031g)
     버튼은 [상담 카드] [문자]만 — 학부모 · 학생 화면 미리보기는 상담 카드 맨 위로 옮겼다 (20261101g) */
  /* 20261108s — [상담 카드] · [상담 기록 +] 를 [상담 n] 하나로 (quicknote.js 빠른 상담 창 · 줄 아무 곳을 눌러도 같은 창) */
  function actsHtml(s) {
    var id = esc(s.id);
    var cs = window.QuickNote ? QuickNote.btnHtml(s.id, s.name) : '<button type="button" class="btn btn--sm" data-card="' + id + '">상담</button>';
    var btns = cs + '<button type="button" class="btn btn--sm" data-sms-sid="' + id + '">문자</button>';
    /* 휴대폰(600px 이하)은 [상담]만 밖에 · 나머지는 「⋯」 메뉴 안으로 (20261106a) */
    return '<div class="tdc-st__acts">' + btns + refreshBtn('data-app-refresh-sid', s.id, s.name + ' 과제 기록 새로고침') +
      '<details class="tdc-more"><summary class="btn btn--sm tdc-more__b" aria-label="' + esc(s.name) + ' 더 보기">⋯</summary><div class="tdc-more__menu">' + '<button type="button" class="btn btn--sm" data-sms-sid="' + id + '">문자</button>' + refreshBtn('data-app-refresh-sid', s.id, s.name + ' 과제 기록 새로고침') +
        (window.AppLink && AppLink.openHtml ? AppLink.openHtml(s.id, { noAdd: true, cls: 'btn btn--sm' }) : '') + '</div></details></div>';
  }
  /* 「신입」 — 수강 시작한 지 2주가 안 된 학생 (20261031q) */
  function newBadge(sid) {
    var x = stu(sid);
    return x && Store.isNew(x) ? '<span class="new-badge" title="' + esc('수강 시작 ' + md(Store.startOf(x))) + '">신입</span>' : '';
  }
  function studentRow(s, c) {
    var inClass = c && classNow(c.name), x = inClass ? missOfRow(s.id) : 0;
    return '<div class="tdc-st tdc-grid' + (inClass && x ? ' is-miss' : '') + '" data-id="' + esc(s.id) + '" data-cs-row="' + esc(s.id) + '">' +
      '<div class="tdc-st__main">' + (window.Profile ? Profile.avatar({ id: s.id, name: s.name }, 's') : '') + '<span class="qn-namebox"><span class="qn-nameline"><button type="button" class="roster__name roster__name-btn" ' + (window.QuickNote ? 'data-cs-open' : 'data-card') + '="' + esc(s.id) + '">' + esc(s.name) + '</button>' + newBadge(s.id) + (window.Badges ? Badges.tag(s.id) : '') +
        (x ? '<b class="tdc-xbig num" title="이번 주 안 낸 과제 ' + x + '개">✕' + x + '</b>' : '') + '</span>' + (window.QuickNote ? QuickNote.tagHtml(s.id) : '') + '</span>' + (linkWarn(s) === 'other' ? warnHtml(s) : '') + '</div>' +
      '<span class="tdc-app-slot tdc-tri">' + triHtml(s, c) + '</span>' +
      actsHtml(s) +
      (window.AppLink ? AppLink.boxHtml(s.id) : '') +
      (window.QuickNote ? QuickNote.slotHtml(s.id) : '') +
    '</div>';
  }

  /* 「오늘 할 일」 — 발송 안 한 레포트가 있는 반만 「목동반 · 10/20 레포트 안 보냄 12명 [보내기]」 · 없으면 「오늘 할 일 없음」 */
  /* 이름 — 3명까지는 다 · 넘으면 「홍민기 외 4명」(누르면 펼침) · 이름 옆 작은 회색 「짐작한 이유」 · 펼친 목록 이름 옆 ×(그 학생만 건너뛰기 · 20261031q) */
  function todoNames(u) {
    var ids = u.x.ids || [], key = u.cls + '|' + u.x.date, open = !!st.todoOpen[key] || ids.length <= 3;
    var one = function (id) {
      var s = rowById(id) || stu(id) || {}, why = whyOf(id, u.x.date, u.x.week);
      return '<span class="td-todo__nm">' + Profile.nameHtml(s, { narrow: true }) + (why ? '<small class="td-guess">' + esc(why) + '</small>' : '') +
        (open ? '<button type="button" class="td-todo__x" data-skip1-sid="' + esc(id) + '" data-skip1-cls="' + esc(u.cls) + '" data-skip1-date="' + esc(u.x.date) + '" aria-label="' + esc((s.name || '') + ' 이 레포트 건너뛰기') + '" title="이 학생만 이 레포트를 보내지 않고 넘깁니다">×</button>' : '') + '</span>';
    };
    if (!ids.length) return '';
    if (open) return '<span class="td-todo__names">' + ids.map(one).join('') + (ids.length > 3 ? '<button type="button" class="td-todo__more" data-todo-open="' + esc(key) + '" aria-expanded="true">접기</button>' : '') + '</span>';
    return '<span class="td-todo__names">' + one(ids[0]) + '<button type="button" class="td-todo__more" data-todo-open="' + esc(key) + '" aria-expanded="false">외 ' + (ids.length - 1) + '명 ▾</button></span>';
  }
  function todoHtml(list) {
    return '<div class="td-todo"><div class="td-todo__title">오늘 할 일</div>' +
      (list.length ? '<ul class="td-todo__list">' + list.map(function (u) {
        return '<li class="td-todo__item' + (u.x.kind === 'none' ? ' is-urgent' : '') + '"><span class="td-todo__t">' +
          esc(u.cls + ' · ' + Lesson.md(u.x.date, false) + ' 레포트 안 보냄 ' + u.x.left + '명') + '</span>' + todoNames(u) +
          '<button type="button" class="btn btn--sm btn--primary td-todo__btn" data-go-send="' + esc(u.cls) + '" data-week="' + esc(u.x.week) + '">보내기</button>' +
          '<button type="button" class="btn btn--sm btn--ghost td-todo__btn" data-skip-cls="' + esc(u.cls) + '" data-skip-date="' + esc(u.x.date) + '" title="이 레포트를 보내지 않고 넘깁니다 (기록은 남음)">건너뛰기</button></li>';
      }).join('') + '</ul>' : '<p class="td-todo__none">오늘 할 일 없음</p>') + '</div>';
  }

  /* ---------- 챙길 학생 (20261031a) — 「오늘 할 일」 바로 아래 · 없으면 숨김 · 탭 배지에는 넣지 않는다 ----------
     복습테스트 안 낸 학생  마감(그 반 수업일 밤 12시)이 지났는데 제출 · 대신 입력 · 미응시 사유가 모두 없는 학생 (review_missing)
                           「고2 선수능반 · 10/22 복습테스트 안 낸 학생 2명 · 김가나, 이다라」 → 누르면 복습테스트 화면의 그 학생 줄
                           그 수업 레포트를 보내고 나면 사라진다
     결석 잦은 학생        설정의 결석 기준을 넘은 학생 「반포반 · 최근 4번 중 결석 2번 · 박마바」 → 누르면 상담 카드
                           마지막 결석 뒤에 상담 카드에 기록을 남기면 그 결석 건으로는 다시 뜨지 않는다 */
  var reviewMiss = [], care = { abs: {}, note: {} };
  function loadCare() {
    var from = Lesson.addDays(DDay.today(), -70);
    return Promise.all([
      sb().rpc('review_missing').then(function (r) { reviewMiss = r.error ? [] : (r.data || []); }, function () { reviewMiss = []; }),
      sb().from('entries').select('student_id,week_start').eq('attend_status', 'absent').gte('week_start', from).then(function (r) {
        care.abs = {};
        (r.data || []).forEach(function (x) { if (!care.abs[x.student_id] || care.abs[x.student_id] < x.week_start) care.abs[x.student_id] = x.week_start; });
      }, function () { care.abs = {}; }),
      sb().from('student_notes').select('student_id,created_at').gte('created_at', from).then(function (r) {
        care.note = {};
        (r.data || []).forEach(function (x) { var d = String(x.created_at || '').slice(0, 10); if (!care.note[x.student_id] || care.note[x.student_id] < d) care.note[x.student_id] = d; });
      }, function () { care.note = {}; })
    ]);
  }
  function careItems(d) {
    var set = d.settings || {}, byId = {}, out = [];
    d.students.forEach(function (s) { byId[s.id] = s; });
    /* 복습테스트 — 반 + 수업일마다 한 줄 (그 수업 레포트를 이미 보낸 학생은 뺀다) */
    var grp = {}, order = [];
    reviewMiss.forEach(function (x) {
      var s = byId[x.student_id];
      if (!s) return;
      var day = String(x.lesson_date).slice(0, 10), wk = weekOfDate(day);
      if ((st.recent[wk] || {})[s.id]) return;
      if (!Store.inLesson(stu(s.id), day)) return;                              /* 수강 시작일 앞 시험 — 미응시로 세지 않는다 (20261031q) */
      /* 「확인함」 묶음 · 이름 옆 × 로 뺀 학생 (skips.js · 20261031e) — 같은 수업이면 다시 뜨지 않는다 */
      if (checked('review', s.class_name || '', day, '') || checked('review', s.class_name || '', day, s.id)) return;
      var k = (s.class_name || '') + '|' + day;
      if (!grp[k]) { grp[k] = { cls: s.class_name || '', day: day, week: wk, ids: [] }; order.push(k); }
      if (grp[k].ids.indexOf(s.id) === -1) grp[k].ids.push(s.id);
    });
    order.forEach(function (k) {
      var g = grp[k];
      out.push({ kind: 'review', cls: g.cls, week: g.week, date: g.day, sid: g.ids[0], ids: g.ids,
        text: g.cls + ' · ' + Lesson.md(g.day, false) + ' 복습테스트 안 낸 학생 ' + g.ids.length + '명',
        names: g.ids.map(function (id) { return byId[id].name; }) });
    });
    /* 결석 잦은 학생 */
    d.students.forEach(function (s) {
      if (!(s.absent_n >= (set.absentMin || 2))) return;
      var last = care.abs[s.id];
      if (last && care.note[s.id] && care.note[s.id] >= last) return;          /* 마지막 결석 뒤에 상담 기록이 있으면 다시 띄우지 않는다 */
      if (checked('absent', s.class_name || '', last || '', s.id)) return;     /* 확인함 — 그 결석 건(마지막 결석 주)으로는 다시 뜨지 않는다 */
      out.push({ kind: 'absent', cls: s.class_name || '', sid: s.id, ids: [s.id], date: last || '', group: false,
        text: (s.class_name || '(반 없음)') + ' · 최근 ' + (set.absentWeeks || 4) + '번 중 결석 ' + s.absent_n + '번', names: [s.name] });
    });
    /* 결석생 — 자료 미배부 · 보강 영상 미신청 (반 + 수업마다 · 출석 체크에서 「배부」 「신청」으로 바꾸면 사라진다 · attend.js · 20261031i) */
    if (window.Attend) out = out.concat(Attend.careItems());
    return out;
  }
  function checked(kind, cls, date, sid) { return !!(window.Skips && Skips.checked(kind, cls, date, sid)); }
  /* ---------- 챙길 학생 — 학생 한 명당 한 줄 (20261031z2) ----------
     예전: 반 + 수업일 + 이유마다 한 묶음(이름은 작은 칩 · 「묶음 전체」 확인함)
     지금: 「김민규 · 고2 선수능반 · 10/29 결석 → 보강 영상 안 봄, 자료 안 받음  [확인함]」 — 같은 학생의 이유는 한 줄에 (날짜마다 묶음)
       반별로 묶고 반 이름 옆 「n명」 · [모두 확인함] · 이름을 누르면 상담 카드(전화 · 문자) · 이유를 누르면 그 일을 하는 화면(대신 입력 · 출석 체크)
       가장 최근 수업일이 위 · 2주가 지난 이유는 맨 아래 「지난 항목 n개」에 접어 둔다 · 종강한 반은 빠진다 · 「확인함 기록 보기 (n)」는 맨 아래 작게 */
  var CARE_LABEL = { review: '복습테스트 안 냄', material: '자료 안 받음', makeup: '보강 영상 안 봄' };
  function careStudents(items) {
    var by = {}, cut = Lesson.addDays(DDay.today(), -14);
    items.forEach(function (it) {
      if (Store.isEnded && Store.isEnded(it.cls)) return;
      it.ids.forEach(function (id, i) {
        var s = rowById(id) || stu(id) || {};
        var k = id + '|' + it.cls;
        var p = by[k] || (by[k] = { sid: id, name: it.names[i] || s.name || '학생', cls: it.cls, reasons: [] });
        p.reasons.push({ kind: it.kind, date: it.date || '', week: it.week || '', text: it.kind === 'absent' ? it.text.replace(/^[^·]*·s*/, '') : '' });
      });
    });
    var rows = [];
    Object.keys(by).forEach(function (k) {
      var p = by[k];
      var recent = p.reasons.filter(function (r) { return !r.date || r.date >= cut; }), old = p.reasons.filter(function (r) { return r.date && r.date < cut; });
      if (recent.length) rows.push({ sid: p.sid, name: p.name, cls: p.cls, reasons: recent, old: false });
      if (old.length) rows.push({ sid: p.sid, name: p.name, cls: p.cls, reasons: old, old: true });
    });
    rows.forEach(function (r) { r.last = r.reasons.reduce(function (m, x) { return x.date > m ? x.date : m; }, ''); });
    return rows;
  }
  /* 날짜마다 — 「10/29 결석 → 보강 영상 안 봄, 자료 안 받음」 · 「10/25 복습테스트 안 냄」 · 「최근 4번 중 결석 2번」 */
  function reasonsHtml(r) {
    var days = {}, order = [];
    r.reasons.forEach(function (x) {
      var k = x.kind === 'absent' ? 'absent' : x.date;
      if (!days[k]) { days[k] = []; order.push(k); }
      days[k].push(x);
    });
    order.sort(function (a, b) { return a === 'absent' ? 1 : b === 'absent' ? -1 : a < b ? 1 : -1; });
    return order.map(function (k) {
      var xs = days[k], first = xs[0];
      var go = ' data-care="' + first.kind + '" data-care-cls="' + esc(r.cls) + '" data-care-sid="' + esc(r.sid) + '"' + (first.week ? ' data-care-week="' + esc(first.week) + '"' : '');
      if (k === 'absent') return '<button type="button" class="td-care3__why"' + go + '>' + esc(first.text) + '</button>';
      var abs = xs.filter(function (x) { return x.kind === 'material' || x.kind === 'makeup'; }).sort(function (a, b) { return a.kind === 'makeup' ? -1 : 1; });
      var rv = xs.some(function (x) { return x.kind === 'review'; });
      var t = Lesson.md(k, false) + ' ' + [abs.length ? '결석 → ' + abs.map(function (x) { return CARE_LABEL[x.kind]; }).join(', ') : '', rv ? CARE_LABEL.review : ''].filter(Boolean).join(' · ');
      if (abs.length && first.kind === 'review') go = go.replace('data-care="review"', 'data-care="' + abs[0].kind + '"');
      return '<button type="button" class="td-care3__why"' + go + '>' + esc(t) + '</button>';
    }).join('<span class="td-care3__sep" aria-hidden="true"> · </span>');
  }
  /* 이름 옆 짐작한 이유 (신입 · 보내기 실패 · 결석 · 번호 없음 · 퇴원 예정 — 복습테스트 이유가 있을 때 · 20261031q) */
  function guessOf(r) {
    var rv = r.reasons.filter(function (x) { return x.kind === 'review'; })[0];
    var why = rv ? whyOf(r.sid, rv.date, rv.week || weekOfDate(rv.date || DDay.today())) : '';
    return why ? '<small class="td-guess">' + esc(why) + '</small>' : '';
  }
  /* 걱정 문자 창에 넘길 것 — 사유(숫자 · 날짜)와 보낸 뒤 「확인함」할 것만 (상담 내용은 넘기지 않는다) */
  function careWorry(r) {
    return { sid: r.sid, cls: r.cls, reasons: r.reasons.map(function (x) { return { kind: x.kind, date: x.date || '', text: x.text || '' }; }), checks: careChecks(r) };
  }
  function careChecks(r) { return r.reasons.map(function (x) { return { kind: x.kind, cls: r.cls, date: x.date, sid: r.sid }; }); }
  function careRowHtml(r) {
    return '<li class="td-care3__row" data-care-row="' + esc(r.sid) + '">' +
      '<div class="td-care3__main"><button type="button" class="td-care3__name" ' + (window.QuickNote ? 'data-cs-open="' + esc(r.sid) + '" data-cs-focus="consult"' : 'data-card="' + esc(r.sid) + '"') + ' title="학생 카드 — 상담 칸으로">' + Profile.nameHtml({ id: r.sid, name: r.name }) + '</button>' + guessOf(r) +
        '<span class="td-care3__cls">' + esc(r.cls || '(반 없음)') + '</span>' +
        '<span class="td-care3__whys">' + reasonsHtml(r) + '</span></div>' +
      '<button type="button" class="btn btn--sm td-care3__sms" data-care-sms1="' + esc(r.sid) + '" data-care-smscls="' + esc(r.cls) + '" data-care-smsold="' + (r.old ? 1 : 0) + '" title="사유에 맞춘 걱정 문자 (받는 사람 · 내용을 보고 보냄)">문자</button>' +   /* 걱정 문자 (worry.js · 20261101r) */
      '<button type="button" class="btn btn--sm btn--ghost td-care3__ok" data-care-ok1="' + esc(r.sid) + '" data-care-old="' + (r.old ? 1 : 0) + '" data-care-cls1="' + esc(r.cls) + '">확인함</button></li>';
  }
  function careHtml(items) {
    var hist = window.Skips ? Skips.history() : [];
    var rows = careStudents(items);
    st.careRows = rows;
    if (!rows.length && !hist.length) return '';
    var recent = rows.filter(function (r) { return !r.old; }), old = rows.filter(function (r) { return r.old; });
    var groups = {}, order = [];
    recent.forEach(function (r) { if (!groups[r.cls]) { groups[r.cls] = []; order.push(r.cls); } groups[r.cls].push(r); });
    var lastOf = function (c) { return groups[c].reduce(function (m, r) { return r.last > m ? r.last : m; }, ''); };
    order.sort(function (a, b) { var x = lastOf(a), y = lastOf(b); return x !== y ? (x < y ? 1 : -1) : a.localeCompare(b, 'ko'); });
    var sortRows = function (list) { return list.slice().sort(function (a, b) { return a.last !== b.last ? (a.last < b.last ? 1 : -1) : byName(a, b); }); };
    return '<div class="td-care2 td-care3"><div class="td-todo__title">챙길 학생</div>' +
      order.map(function (c) {
        var list = sortRows(groups[c]);
        return '<div class="td-care3__grp"><div class="td-care3__head"><b>' + esc(c || '(반 없음)') + '</b><span class="muted-note num">' + list.length + '명</span>' +
          (list.length > 1 ? '<button type="button" class="btn btn--sm td-care3__smsall" data-care-smsall="' + esc(c) + '" title="학생마다 초안을 차례로 보고 고친 뒤 한 번에 보냅니다">' + list.length + '명에게 각각 문자</button>' : '') +
          '<button type="button" class="btn btn--sm btn--ghost td-care3__all" data-care-all="' + esc(c) + '">모두 확인함</button></div>' +
          '<ul class="td-care3__list">' + list.map(careRowHtml).join('') + '</ul></div>';
      }).join('') +
      (old.length ? '<details class="td-care3__old"' + (st.careOld ? ' open' : '') + '><summary data-care-oldtoggle>지난 항목 ' + old.length + '개</summary><ul class="td-care3__list">' + sortRows(old).map(careRowHtml).join('') + '</ul></details>' : '') +
      (hist.length ? '<button type="button" class="td-care2__hist td-care3__hist" data-care-hist aria-expanded="' + !!st.careHist + '">확인함 기록 보기 (' + hist.length + ')</button>' +
        (st.careHist ? '<ul class="td-care2__hlist">' + hist.map(function (x) {
          var nm = x.student_id ? ((rowById(x.student_id) || {}).name || '학생') : '반 전체';
          var what = x.kind === 'review' ? (x.class_name || '') + ' · ' + (x.basis_date ? Lesson.md(String(x.basis_date).slice(0, 10), false) + ' ' : '') + '복습테스트 안 냄 · ' + nm
            : x.kind === 'material' || x.kind === 'makeup' ? (x.class_name || '') + ' · ' + (x.basis_date ? Lesson.md(String(x.basis_date).slice(0, 10), false) + ' ' : '') + '결석 · ' + CARE_LABEL[x.kind] + ' · ' + nm
            : (x.class_name || '(반 없음)') + ' · 결석 잦은 학생 · ' + nm;
          var at = x.checked_at ? new Date(x.checked_at) : null;
          return '<li><span>' + esc(what) + '</span><span class="muted-note">' + esc((x.checked_name || '') + (at ? ' ' + (at.getMonth() + 1) + '/' + at.getDate() : '')) + '</span>' +
            '<button type="button" class="btn btn--sm btn--ghost" data-care-undo="' + esc(x.ckey) + '">되돌리기</button></li>';
        }).join('') + '</ul>' : '') : '') +
    '</div>';
  }

  /* ---------- 과정 카드 (20261031a) ----------
     맨 위 「고3 수능국어 · 7회차 · 10/24(토) ~ 10/25(일)」 / 이번 회차 일주일 한 줄 달력(토 일 월 …) — 수업 있는 날에 반 이름 · ✓ 보냄 / 안 보냄 / 수업 전 · 오늘 강조
     반마다 한 줄 「목동 · 수업일 10/24(토) · 수업까지 D-1! · 최근 발송 칩 3개」 · 펼치면 반별 학생 목록 */
  var DOWS = ['일', '월', '화', '수', '목', '금', '토'];
  function classWhen(c) {
    if (Store.isEnded(c.name)) return '<span class="tdc-endleft">종강 · 마지막 레포트 남음</span>';
    var nx = c.next;
    if (!nx) return c.name === '(반 없음)' ? '' : '<button type="button" class="btn btn--sm tdc-sched" data-sched="' + esc(c.name) + '">수업일 미정 · 수업 요일 정하기</button>';
    return '<span class="tdc-when"><span class="tdc-when__d">수업일 ' + esc(Store.dateWithDow(nx.date)) + '</span>' +
      '<b class="tdc-when__dd' + (nx.dday === 0 ? ' is-today' : '') + '">' + ddayText(nx.dday) + '</b></span>';
  }
  function byName(x, y) { return (x.name || '').localeCompare(y.name || '', 'ko'); }
  /* [출석 체크] — 수업 당일 · 다음 날만 (과정 카드는 그날 수업하는 반마다 · attend.js · 20261031i) */
  function attHtml(cls, label) {
    if (!window.Attend || cls === '(반 없음)') return '';
    var d = Attend.dayFor(cls);
    var h = d ? Attend.buttonHtml(cls, d, label ? { label: label } : null) : '';
    return h ? '<div class="tdc-att">' + h + '</div>' : '';
  }
  function courseCardHtml(co, cls) {
    var no = Course.roundNow(co), ms = Course.membersAt(co, no), t = DDay.today();
    var rs = Course.roundStart(co, no), ckey = '§' + co.name, open = !!st.open[ckey];
    var sentOf = function (m) {
      var c = cls.find(function (x) { return x.name === m.cls; }), sm = st.recent[m.week] || {};
      var rows = (c ? c.rows : []).filter(function (s) { return !!sm[s.id] || !m.date || inLessonId(s.id, m.cls, m.date); });
      return { n: rows.length, sent: rows.filter(function (s) { return !!sm[s.id]; }).length };
    };
    var days = '';
    for (var i = 0; i < 7; i++) {
      var day = Lesson.addDays(rs, i), here = ms.filter(function (m) { return m.date === day; });
      days += '<div class="tdw-day' + (day === t ? ' is-today' : '') + (here.length ? ' has-class' : '') + '"><span class="tdw-dow">' + DOWS[Lesson.dowOf(day)] + ' <span class="num">' + (+day.slice(8, 10)) + '</span></span>' +
        here.map(function (m) {
          var x = sentOf(m), stt = m.date > t ? ['wait', '수업 전'] : x.n && x.sent === x.n ? ['ok', '✓ 보냄'] : ['no', '안 보냄'];
          return '<span class="tdw-cls tdw-cls--' + stt[0] + '"><b>' + esc(Course.shortName(m.cls)) + '</b><small>' + stt[1] + '</small></span>';
        }).join('') + '</div>';
    }
    var n = cls.reduce(function (a, c) { return a + c.rows.length; }, 0);
    var need = [];
    cls.forEach(function (c) { need = need.concat(needIds(c.rows, c.cy)); });
    return '<div class="tdc-card tdc-card--course' + (open ? ' is-open' : '') + '" data-cls="' + esc(ckey) + '">' +
      '<div class="tdc-head"><div class="tdc-main">' +
        '<div class="tdc-title"><span class="tdc-name">📚 ' + esc(co.name) + '</span><span class="tdc-round">' + esc(Course.label(co, no)) + '</span><span class="muted-note num tdc-n">' + n + '명</span>' + needBtn(need) + '</div>' +
        '<div class="tdw" aria-label="이번 회차 일주일">' + days + '</div>' +
        cls.map(function (c) {
          return '<div class="tdc-crow' + (Course.mine(c.name) ? ' is-mine' : '') + '"><div class="tdc-crow__top"><b class="tdc-crow__n">' + esc(Course.shortName(c.name)) + '</b>' + classWhen(c) +
            (c.rows.length ? '<button type="button" class="btn btn--sm tdc-sms" data-sms-cls="' + esc(c.name) + '" aria-label="' + esc(c.name) + ' 전체 문자 발송">전체 문자 발송</button>' : '') + '</div>' +
            linesHtml(c, chipsOf(c)) + attHtml(c.name, Course.shortName(c.name)) + '</div>';
        }).join('') +
      '</div><div class="tdc-btns"><button type="button" class="btn btn--sm btn--primary tdc-write" data-write-course="' + esc(ckey) + '">레포트 작성</button>' +
        (window.Roster ? Roster.btnHtml(cls.map(function (c) { return c.name; })) : '') + '</div></div>' +   /* 📋 명단 받기 — 과정의 반 모두 골라 둠 (20261125a) */
      /* 과정 — 반마다 수업일이 달라 반별 목록마다 머리칸을 따로 */
      (n ? toggleBar(co.name, n, open, null) : '') +
      (open ? '<div class="tdc-list">' + cls.map(function (c) {
        return '<div class="tdc-sub"><div class="tdc-sub__t tdc-grid"><span class="tdc-sub__n">' + esc(c.name) + ' · ' + c.rows.length + '명</span>' + headHtml(c) + '<span class="tdc-grid__rest" aria-hidden="true"></span></div>' +
          sortRows(c.rows, c).map(function (s) { return studentRow(s, c); }).join('') + '</div>';
      }).join('') + '</div>' : '') +
    '</div>';
  }
  function classCardHtml(c) {
    var rows = c.rows, n = rows.length, nx = c.next;
    var chips = chipsOf(c);
    var open = !!st.open[c.name], endedNow = Store.isEnded(c.name);
    return '<div class="tdc-card' + (endedNow ? ' tdc-card--endleft' : '') + (open ? ' is-open' : '') + (nx && nx.dday === 0 ? ' is-today' : '') + (window.Course && Course.mine(c.name) ? ' is-mine' : '') + '" data-cls="' + esc(c.name) + '">' +
      '<div class="tdc-head">' +
        '<div class="tdc-main">' +
          '<div class="tdc-title"><span class="tdc-name">' + esc(c.name) + '</span>' + (c.academy ? '<span class="muted-note">' + esc(c.academy) + '</span>' : '') +
            '<span class="muted-note num tdc-n">' + n + '명</span>' + (endedNow ? classWhen(c) : '') + needBtn(needIds(rows, c.cy)) + skipAllHtml(c, chips) + '</div>' +
          linesHtml(c, chips) +
          (endedNow ? '' : classWhen(c)) +
          attHtml(c.name, '') +
          (window.Notes && !endedNow ? Notes.cardHtml(c) : '') +          /* 수업 시각 [바꾸기] · 필기 미제출(끝나기 n분 전부터) (notes.js · 20261101f) */
          (window.HwStat && !endedNow ? HwStat.cardHtml(c) : '') +        /* 과제 현황 문자(운영진) 보냄 · [미리보기] [지금 운영진에게 보내기] (hwstat.js · 20261108a) */
          (window.Mogo && Mogo.classHtml && !endedNow && n && c.name !== '(반 없음)' ? Mogo.classHtml(c.name) : '') +   /* [모고 기록 지금 받기] 그 반 전체 (mogo.js · 20261109c) */
          /* 👑 예전 반 카드 후보 칸(kings.js classHtml · 099)은 20261227m(migration-236)부터 화면에서 내림 — 현강 정규반도 「🏆 이번 주 우수자 보고서」로 · 지난 기록 · 배지는 그대로 */
          (window.SubView && !endedNow && n && c.name !== '(반 없음)' ? '<div class="sv-clsbox">' + SubView.classBtnHtml(c.name) + (window.ClassGlance ? ClassGlance.btnHtml(c.name) : '') + '</div>' : '') +   /* 📊 반 한눈에 (class-glance.js · 138 · 스위치 glance · 20261203e) */   /* 오늘 제출물 보기 — 학생별로 넘겨 봄 (sub-view.js · 100 · 20261110j) */
          (c.name === '(반 없음)' || endedNow ? '' : '<div class="tdc-appbox" data-appcls="' + esc(c.name) + '">' + appClassHtml(c) + '</div>') +   /* 앱 클래스 · 핀번호 (20261101p) */
        '</div>' +
        '<div class="tdc-btns">' +
          (c.name === '(반 없음)' || !n ? '' : '<button type="button" class="btn btn--sm tdc-sms" data-sms-cls="' + esc(c.name) + '" aria-label="' + esc(c.name) + ' 전체 문자 발송">전체 문자 발송</button>') +
          (c.name === '(반 없음)' ? '' : '<button type="button" class="btn btn--sm btn--primary tdc-write" data-write="' + esc(c.name) + '">레포트 작성</button>') +
          (c.name === '(반 없음)' || !window.Roster ? '' : Roster.btnHtml(c.name)) +   /* 📋 명단 받기 — 이 반 골라 둠 (20261125a) */
        '</div>' +
      '</div>' +
      (n ? toggleBar(c.name, n, open, c) : '') +
      (open ? arHtml(c.name, rows) + '<div class="tdc-list">' + sortRows(rows, c).map(function (s) { return studentRow(s, c); }).join('') + leftHtml(c.name) + '</div>' : '') +
    '</div>';
  }
  /* 반 카드 학생 목록 위 「못 불러온 n명 다시 불러오기」 — 작성 화면과 같다 (불러오는 중 3/8 · 다 불러왔습니다 · 이름(이유) · 20261101d) */
  var AR = {};
  function arHtml(cls, rows) {
    var a = AR[cls] || {};
    var f = failedIds(rows.map(function (s) { return s.id; }));
    var body = a.busy ? '<span class="ar-bar__t"><i class="spin" aria-hidden="true"></i>불러오는 중 <span class="num">' + a.done + '/' + a.total + '</span></span>'
      : (f.length ? '<button type="button" class="btn btn--sm ar-bar__btn" data-ar-cls="' + esc(cls) + '">못 불러온 ' + f.length + '명 다시 불러오기</button>' : '') +
        (a.msg ? '<span class="ar-bar__msg">' + a.msg + '</span>' : '');
    return body ? '<div class="ar-bar" data-ar-host="' + esc(cls) + '">' + body + '</div>' : '<div data-ar-host="' + esc(cls) + '" hidden></div>';
  }
  function arPaint(cls) {
    var c = (st.clsBy || {})[cls], el = document.querySelector('[data-ar-host="' + String(cls).replace(/["\\]/g, '\\$&') + '"]');
    if (!c || !el) return;
    el.outerHTML = arHtml(cls, c.rows);
  }
  function arRetry(cls) {
    var c = (st.clsBy || {})[cls];
    if (!c) return;
    var ids = failedIds(c.rows.map(function (s) { return s.id; }));
    if (!ids.length || (AR[cls] && AR[cls].busy)) return;
    AR[cls] = { busy: true, done: 0, total: ids.length, msg: '' };
    arPaint(cls);
    retryMany(ids, function (d, t) { AR[cls].done = d; AR[cls].total = t; arPaint(cls); }).then(function (left) {
      AR[cls] = { busy: false, msg: !left.length ? '다 불러왔습니다 ✓' : '아직 못 불러온 학생 — ' + left.map(function (x) { return esc(x.name) + '(' + esc(x.why) + ')'; }).join(', ') };
      if (!left.length) toast('다 불러왔습니다', 'good');
      render();
    });
  }

  /* 반 카드 학생 목록 맨 아래 — 퇴원한 학생(퇴원일이 지남 · 퇴원 표시 아님) 접어 둠 · 이름 = 상담 카드([다시 다니는 중으로]) · 20261101c */
  function leftHtml(cls) {
    var t = DDay.today();
    var list = Store.getStudents().filter(function (s) { return (s.className || '').trim() === cls && !s.archived && s.leftOn && s.leftOn < t; }).sort(byName);
    if (!list.length) return '';
    return '<details class="tdc-left"><summary>퇴원 ' + list.length + '명</summary><div class="tdc-left__list">' + list.map(function (s) {
      return '<button type="button" class="tdc-left__nm" data-card="' + esc(s.id) + '">' + Profile.nameHtml(s, { narrow: true }) + ' <small>' + esc(md(s.leftOn)) + ' 마지막 수업</small></button>';
    }).join('') + '</div></details>';
  }
  /* 카드 차례 — 과정은 한 묶음 (가장 가까운 반 수업일 자리) · 담당 조교의 반(또는 그 반이 든 과정)이 맨 위 */
  function cardsOf(classes) {
    var courses = window.Course ? Course.list() : [], used = {}, items = [];
    courses.forEach(function (co) {
      var names = Course.membersAt(co, Course.roundNow(co)).map(function (m) { return m.cls; });
      var cls = classes.filter(function (c) { return names.indexOf(c.name) !== -1; })
        .sort(function (a, b) { return names.indexOf(a.name) - names.indexOf(b.name); });
      if (!cls.length) return;
      cls.forEach(function (c) { used[c.name] = true; });
      items.push({ course: co, cls: cls, at: classes.indexOf(cls[0]), mine: cls.some(function (c) { return Course.mine(c.name); }) });
    });
    classes.forEach(function (c, i) { if (!used[c.name]) items.push({ c: c, at: i, mine: !!(window.Course && Course.mine(c.name)) }); });
    items.sort(function (a, b) { return (b.mine - a.mine) || (a.at - b.at); });
    return items;
  }

  /* 종강한 반 — 맨 아래 접힌 한 줄 (이름만 · 지난 레포트 · 기록은 그대로) */
  function endedHtml() {
    var ended = Store.getClasses().filter(function (c) { return classGone(c.name); });
    if (!ended.length) return '';
    return '<details class="tdc-ended"><summary>종강 ' + ended.length + '개 반</summary><p class="muted-note">' +
      ended.map(function (c) { var m = Store.metaOf(c.name); return esc(c.name) + (m && m.endOn ? ' (' + md(m.endOn) + ' 종강)' : ''); }).join(' · ') +
      ' — 「오늘」 · 필기 알림 · 레포트 발송 대상 · 챙길 학생에서 빠집니다. 지난 레포트와 러닝노트는 그대로이고, 레포트 발송 → 반 고르기 「종강」에서 계속 볼 수 있습니다.</p></details>';
  }

  /* ---------- 현강 · 온라인 탭 · 검색 (20261117c) ---------- */
  var TAB_KEY = 'mh.td.tab';
  function tdTab() { if (st.tab) return st.tab; var v = ''; try { v = localStorage.getItem(TAB_KEY) || ''; } catch (e) { /* 그대로 */ } return (st.tab = v === 'online' ? 'online' : 'class'); }
  function setTab(v) { st.tab = v === 'online' ? 'online' : 'class'; try { localStorage.setItem(TAB_KEY, st.tab); } catch (e) { /* 그대로 */ } render(); }
  /* 🏆 그 탭 반의 승인 필요 수 (현강 · 온라인 따로 · 20261228l) */
  function krBadge(tab) { return '<span class="td-tab__kr" data-kr-badge="' + tab + '">' + (window.Kings && Kings.badgeHtml ? Kings.badgeHtml(tab) : '') + '</span>'; }
  function tabsHtml(nh, no, tab) {
    var imp = document.getElementById('moreOnlineImport'), canImp = !!(imp && !imp.hidden);
    return '<div class="td-tabs" role="tablist" aria-label="현강 · 온라인">' +
        '<button type="button" role="tab" class="td-tab' + (tab === 'class' ? ' is-on' : '') + '" aria-selected="' + (tab === 'class') + '" data-td-tab="class">🏫 현강 <b class="num">' + nh + '</b>' + krBadge('class') + '</button>' +
        '<button type="button" role="tab" class="td-tab' + (tab === 'online' ? ' is-on' : '') + '" aria-selected="' + (tab === 'online') + '" data-td-tab="online">💻 온라인 <b class="num">' + no + '</b>' + krBadge('online') + '</button>' +   /* 🏆 승인 남은 이번 주 우수자 보고서 줄 — 탭마다 그 탭 반만 (kings.js · 20261228l) */
        '<span class="td-tabs__sp"></span>' +
        (window.Roster ? Roster.btnHtml([], 'td-roster') : '') +   /* 📋 명단 받기 — 반 고르기부터 (roster.js · 128 · 20261125a) */
        (tab === 'class' ? '<button type="button" class="btn btn--sm" data-td-newcls>+ 현강 반 만들기</button>' : (canImp ? '<button type="button" class="btn btn--sm" data-td-import>📥 온라인 반 가져오기</button>' : '')) +
      '</div>' +
      '<div class="td-find"><input class="input td-find__in" id="tdFind" type="search" placeholder="반 · 학생 이름 찾기 (현강 · 온라인 모두)" autocomplete="off" value="' + esc(st.q || '') + '" aria-label="반 · 학생 이름 찾기"><div class="td-find__res" id="tdFindRes" role="list"></div></div>';
  }
  function paintSearch() {
    var box = document.getElementById('tdFindRes'), q = String(st.q || '').trim();
    if (!box) return;
    if (!q) { box.innerHTML = ''; return; }
    var isOn = function (n) { return !!(window.OnlineClass && OnlineClass.isOnline(n)); };
    var tag = function (n) { return isOn(n) ? '<span class="td-find__tag is-on">💻 온라인</span>' : '<span class="td-find__tag">🏫 현강</span>'; };
    var hits = [];
    (st.classes || []).forEach(function (c) { if (c.name !== '(반 없음)' && c.name.indexOf(q) !== -1) hits.push('<button type="button" role="listitem" class="td-find__hit" data-td-goto="' + esc(c.name) + '"><b>' + esc(c.name) + '</b> 반 ' + tag(c.name) + '</button>'); });
    ((st.data && st.data.students) || []).forEach(function (s) {
      if (String(s.name || '').indexOf(q) === -1 || hits.length > 30) return;
      var cn = s.class_name || '(반 없음)';
      hits.push('<button type="button" role="listitem" class="td-find__hit" data-td-goto="' + esc(cn) + '" data-td-gosid="' + esc(s.id) + '"><b>' + Profile.nameHtml(s) + '</b> · ' + esc(cn) + ' ' + tag(cn) + '</button>');
    });
    box.innerHTML = hits.length ? hits.join('') : '<p class="muted-note">찾는 반 · 학생이 없어요</p>';
  }
  function gotoClass(name, sid) {
    var on = !!(window.OnlineClass && OnlineClass.isOnline(name));
    st.q = '';
    if (on && window.OnlineToday) { OnlineToday.state().open[name] = true; OnlineToday.state().view = name; } else st.open[name] = true;   /* 온라인 — 반 화면으로 (20261120b) */
    setTab(on ? 'online' : 'class');
    setTimeout(function () {
      var cd = document.querySelector('#tdBody .tdc-card[data-cls="' + String(name).replace(/["\\]/g, '\\$&') + '"]');
      if (cd && cd.scrollIntoView) cd.scrollIntoView({ block: 'start' });
      if (sid && window.QuickNote) QuickNote.open(sid);
    }, 50);
  }
  function newClassAsk() {
    if (window.ClassNew) { ClassNew.open(); return; }   /* 20261227c — 새 반은 「새 반 만들기」 창 하나(현강은 요일 · 시각 · 개강일 · 종강일 필수 · migration-227) */
    var old = document.getElementById('tdNewCls'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement('dialog'); el.className = 'modal'; el.id = 'tdNewCls'; el.setAttribute('aria-labelledby', 'tdNewClsT');
    el.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="tdNewClsT">현강 반 만들기</h2><p class="modal__desc">수업일 · 시각은 만든 뒤 반 카드에서 정해요 · 온라인 반은 💻 온라인 탭의 [온라인 반 가져오기]로</p></div>' +
      '<div class="modal__body"><label class="field"><span class="field__label">반 이름</span><input class="input" id="tdNewClsIn" maxlength="30" autocomplete="off" placeholder="예: 고2 목동 화목반"></label><p class="cs-err" id="tdNewClsErr" role="alert"></p></div>' +
      '<div class="modal__foot"><div class="spacer"></div><button type="button" class="btn" data-ncl-no>취소</button><button type="button" class="btn btn--primary" data-ncl-yes>만들기</button></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-ncl-no]')) Layer.hide(el);
      if (e.target.closest('[data-ncl-yes]')) {
        var v = String(document.getElementById('tdNewClsIn').value || '').trim();
        Store.addClass(v).then(function (n) { Layer.hide(el); UI.toast('‘' + n + '’ 반을 만들었습니다', 'good'); render(); },
          function (err) { document.getElementById('tdNewClsErr').textContent = (err && err.message) || '만들지 못했습니다'; });
      }
    });
    Layer.show(el, { outside: false });
    setTimeout(function () { var i = document.getElementById('tdNewClsIn'); if (i) i.focus(); }, 30);
  }

  function render() {
    var d = st.data;
    if (!d) return;
    /* 보내거나 건너뛰면 그 자리에서 종강 반이 접힌다 (20261106c) */
    if (st.allStudents) d.students = activeOnly(st.allStudents);
    var classes = classList(d);
    st.classes = classes;
    st.cyBy = {}; st.clsBy = {};
    classes.forEach(function (c) { st.cyBy[c.name] = c.cy; st.clsBy[c.name] = c; });
    var unsent = unsentOf(classes);
    var unsentN = unsent.reduce(function (a, u) { return a + u.x.left; }, 0);

    /* 탭 배지 — 「오늘」 · 「레포트 발송」 모두 발송 안 한 레포트(학생 수) 기준. 0 이면 숨김 (챙길 학생은 세지 않는다) */
    var tip = unsent.map(function (u) { return u.cls + ' ' + Lesson.md(u.x.date, false) + ' 레포트 안 보냄 ' + u.x.left + '명'; }).join('\n');
    ['#todayBadge', '#reportBadge'].forEach(function (sel) {
      var b = $(sel);
      if (!b) return;
      b.hidden = !unsentN;
      b.textContent = unsentN ? unsentN : '';
      b.title = tip;
      if (unsentN) b.setAttribute('aria-label', '발송 안 한 레포트 ' + unsentN + '명'); else b.removeAttribute('aria-label');
    });
    $('#tdTitle').textContent = '오늘 · ' + Store.dateWithDow(DDay.today());
    $('#tdInfo').setAttribute('aria-expanded', String(!!st.rulesOpen));

    setTimeout(renderApp, 0);
    /* 현강 · 온라인 탭 (20261117c) — 반 종류(classes.kind)로 나눔 · 현강과 연결된 앱 반([현장] 등)은 현강 · 마지막 탭은 이 기기에 기억(기본 현강) */
    var isOn = function (n) { return !!(window.OnlineClass && OnlineClass.isOnline(n)); };
    var hyunCls = classes.filter(function (c) { return !isOn(c.name); }), onCls = classes.filter(function (c) { return isOn(c.name); });
    var tab = tdTab();
    if (tab === 'online' && !onCls.length && !(window.OnlineClass && OnlineClass.state)) tab = 'class';
    var head = tabsHtml(hyunCls.length, onCls.length, tab);
    document.body.classList.toggle('td-online', tab === 'online');      /* 온라인 탭 — 현강 모고 기록 받기 줄(mgOps) 숨김 */
    if (tab === 'online' && window.OnlineToday) {
      $('#tdBody').innerHTML = '<div class="td-pending-wrap" id="tdPending" hidden></div><div class="td-assign-wrap" id="tdAssign" hidden></div>' + (window.ClassUnset ? ClassUnset.html() : '') + head + (window.Kings && Kings.reportHtml ? Kings.reportHtml('online') : '') + (window.Gifts && Gifts.html ? Gifts.html() : '') + (window.Refs && Refs.html ? Refs.html() : '') +   /* 🎁 기프티콘 보관함(gifts.js · 20261222e) · 맨 위 — 이번 주 우수자 보고서 · 온라인 탭에서만 (kings.js · 20261218j · 20261219b) */
        '<div class="ot-wrap">' + OnlineToday.html(onCls, { repaint: render, rep: function (n) { var c = (st.clsBy || {})[n]; var x = c ? appTitles(c) : null; return x && x.rep ? x.rep : ''; } }) + '</div>' + endedHtml();
      paintSearch();
      if (window.Staff && Staff.paintToday) setTimeout(Staff.paintToday, 0);
      if (window.Assign) setTimeout(Assign.paint, 0);
      if (window.QuickNote) QuickNote.mount();
      return;
    }
    classes = hyunCls;
    $('#tdBody').innerHTML = '<div class="td-pending-wrap" id="tdPending" hidden></div><div class="td-assign-wrap" id="tdAssign" hidden></div>' +   /* 반 배정 필요(assign.js · 222) ·  맨 위 — 운영진 모두에게 「새 조교 승인 대기 … [승인] [거절]」 (staff.js · migration-051) */
      (window.ClassUnset ? ClassUnset.html() : '') +   /* 설정이 빈 반 n개 [설정하기] (class-unset.js · 20261227c) */
      head +
      (window.Kings && Kings.reportHtml ? Kings.reportHtml('class') : '') +   /* 🏆 이번 주 우수자 보고서 — 현강 반만(20261228l) ·  — 20261227m(migration-236)부터 현강 탭에도(현강 정규반이 같은 보고서 · 반 이름 옆 「현강」) · 예전 반 카드 👑 칸은 내림 */
      transitionHtml() +
      '<div class="td-rules" id="tdRules"' + (st.rulesOpen ? '' : ' hidden') + '><p class="panel__hint tdc-rule">반 이름 아래 칩 = 최근 3번 수업 레포트를 보낸 학생 비율 (초록 100% · 주황 일부 · 빨강 0% · 회색 수업 당일 작성 중). 칩을 누르면 그 수업 발송 화면으로 갑니다. ' +
        '학생 줄 「과제 n/5일」 = 지난 수업 레포트 기간(수업 전 일주일) 평일 중 과제를 낸 날 (토 · 일은 세지 않음). 회색 「과제 링크 연결 필요」 = 마라톤 앱 공유 링크가 없는 학생(누르면 링크 넣는 칸). ' +
        '챙길 학생 = 마감이 지났는데 복습테스트를 안 낸 학생(그 수업 레포트를 보내면 사라짐) · 결석이 기준(설정)을 넘은 학생(그 뒤 상담 기록을 남기면 사라짐).</p></div>' +
      todoHtml(unsent) +
      careHtml(careItems(d).filter(function (it) { return !isOn(it.cls); })) +
      '<div class="td-appbar" id="tdAppBar" hidden role="status" aria-live="polite"></div>' + stampHtml() +
      '<div class="tdc-list-wrap">' + cardsOf(classes).map(function (it) { return it.course ? courseCardHtml(it.course, it.cls) : classCardHtml(it.c); }).join('') + '</div>' +
      endedHtml();
    paintDetail();
    paintSearch();
    if (window.Notes) setTimeout(Notes.paint, 0);
    if (window.HwStat) setTimeout(HwStat.paint, 0);
    if (window.Staff && Staff.paintToday) setTimeout(Staff.paintToday, 0);
    if (window.Assign) setTimeout(Assign.paint, 0);
    paintStamp();
    if (window.QuickNote) QuickNote.mount();
  }


  /* ---------- 코멘트 「AI로 초안 쓰기」 자료 (write.js · 20261029g) ----------
     과제 — 그 레포트 수업일 D 기준 D-7 ~ D-1 (레포트 과제 요약과 같은 기간)과 그 앞 일주일 D-14 ~ D-8 (20261029h).
     D 를 안 주면 그 반 지난 수업일. 앱 기록을 아직 못 불러왔으면 null */
  function appFactsOf(s, lessonDate) {
    if (!s) return null;
    var cy = cycleOf(s.class_name || '');
    var D = lessonDate || (cy && cy.L) || '';
    var w = appWeekOf(s, cy, D);
    if (!w) return null;
    /* 과제있던날 · 제출한날은 평일만 (토 · 일 주중 복습은 AppWeek.compute 가 뺀다 · 20261030d) */
    var out = { 기간: md(w.from) + '~' + md(w.to), 과제있던날: w.hwDays, 제출한날: w.hwDone, 정시제출: w.hwOnTime };
    if (w.wkDone) out.주말주중복습제출 = w.wkDone;
    var a = app[s.id];
    if (a && a.data && window.AppWeek) {
      var pf = Lesson.addDays(D, -14), pt = Lesson.addDays(D, -8);
      var p = AppWeek.compute(a.data, pf, pt, DDay.today());
      if (p && p.hwDays) out.지난기간 = { 기간: md(pf) + '~' + md(pt), 과제있던날: p.hwDays, 제출한날: p.hwDone };
    }
    return out;
  }
  /* ---------- 레포트 발송 차례 (20261031h) ----------
     반(여럿이면 과정) — 「오늘」 반 카드 칩과 같은 최근 3번 수업 기준 · 수업 당일 · 건너뛴 수업 · 첫 수업일 앞 수업은 빠진다
       unsent  안 보낸 지난 수업 (오래된 것부터) { cls, date, week, left } · left = 안 보낸 학생 합 · done = 다 보냄(보낼 것이 없고 지난 수업이 있음)
       chips   그 반 최근 수업 칩 전부 { cls, date, week, kind } */
  function sendStateOf(names) {
    var out = { unsent: [], chips: [], left: 0, done: false };
    if (!st.data || !st.classes) return out;
    var ok = 0;
    (names || []).forEach(function (n) {
      var c = st.classes.find(function (x) { return x.name === n; });
      if (!c) return;
      chipsOf(c).forEach(function (x) {
        out.chips.push({ cls: n, date: x.date, week: x.week, kind: x.kind });
        if (x.kind === 'part' || x.kind === 'none') { out.unsent.push({ cls: n, date: x.date, week: x.week, left: x.left, ids: x.ids }); out.left += x.left; }
        else if (x.kind === 'ok' || x.kind === 'skip') ok++;
      });
    });
    out.unsent.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    out.done = !out.unsent.length && ok > 0;
    return out;
  }
  function rowById(sid) { return st.data ? st.data.students.find(function (x) { return x.id === sid; }) || null : null; }
  /* ---------- 작성 화면 「못 불러온 n명 다시 불러오기」 (write.js · 20261031v) ----------
     못 불러옴(failed)인 학생만 한꺼번에 · 6명씩 동시에 · 하나 끝날 때마다 onProg(끝난 수, 전체)
     끝나면 그래도 안 되는 학생 [{ id, name, why }] — why = 짐작한 이유 (링크 없음 · 링크 만료 · 앱 응답 없음 · 인터넷 연결 · 앱 서버 오류 …) */
  var WHY = { nolink: '링크 없음', nohub: '학부모 링크 없음', expired: '링크 만료', timeout: '앱 응답 없음', network: '인터넷 연결 확인',
              upstream: '앱 서버 오류', lookup: '앱 서버 오류', invalid: '링크 형식 확인', config: '서버 설정 확인', busy: '앱 서버 바쁨', notyet: '아직 받기 전' };
  function whyText(sid) {
    var s = rowById(sid), a = app[sid];
    if (!s) return '명단 확인';
    if (!s.app || !s.code) return WHY[!s.app ? 'nolink' : 'nohub'];
    if (!a) return '불러오는 중';
    var r = String(a.reason || '');
    return WHY[r] || (/^http5/.test(r) ? '앱 서버 오류' : /^http/.test(r) ? '앱 응답 이상' : '앱 응답 없음');
  }
  function failedIds(ids) {
    return (ids || []).filter(function (id) { var s = rowById(id), a = app[id]; return !!(s && s.app && s.code && a && a.failed); });
  }
  function retryMany(ids, onProg) {
    var rows = failedIds(ids).map(rowById), total = rows.length, done = 0, i = 0;
    if (!total) return Promise.resolve([]);
    if (STORE.on) {
      var want = rows.map(function (s) { return s.id; });
      return syncApp('many' + want.join(), { students: want }, want).then(function () {
        if (onProg) try { onProg(total, total); } catch (e) {}
        return rows.filter(function (s) { var a = app[s.id]; return !a || !a.ok; }).map(function (s) { return { id: s.id, name: s.name, why: whyText(s.id) }; });
      });
    }
    function next() {
      if (i >= rows.length) return Promise.resolve();
      var s = rows[i++];
      return AppFetch.get(s.code, true).then(function (res) {
        setEntry(s, entryOf(res));
        done++;
        if (onProg) try { onProg(done, total); } catch (e) {}
        return next();
      });
    }
    return Promise.all([next(), next(), next(), next(), next(), next()]).then(function () {
      paintAvg();
      window.dispatchEvent(new CustomEvent('jt:app', { detail: { done: true } }));
      return rows.filter(function (s) { var a = app[s.id]; return !a || !a.ok; }).map(function (s) { return { id: s.id, name: s.name, why: whyText(s.id) }; });
    });
  }
  /* 학생 한 명의 밀린 날 (문자 발송 화면 {밀린날짜} · 20261101m) — null: 아직 모름(과제 기록 전) · '': 밀린 과제 없음 */
  function missFor(sid) {
    var s = rowById(sid);
    var c = s && (st.clsBy || {})[s.class_name || ''];
    var v = c ? nudgeOf(c) : null;
    if (!v || !v.seen[sid]) return null;
    return v.miss[sid] || '';
  }

  window.Today = {
    /* 종강했지만 마지막 레포트가 남은 반 — 반 고르기에서 접지 않는다 (write.js · 20261106c) */
    endedLeft: function (cls) { return !!st.data && !!st.allStudents && Store.isEnded(cls) && !classGone(cls); },
    missFor: missFor,
    hwInfo: hwInfo, hwCount: hwCount, classNow: classNow,      /* 빠른 상담 창 (quicknote.js · 20261108s) */
    consultInfo: consultInfo, periodAt: periodAt,              /* 빠른 상담 기준 기간 · 예전 과제 상담의 기간 (20261109c) */
    recentWeeks: recentWeeks, hwWeek: hwWeek,                  /* 학생 카드 — 최근 8주 막대 · 날짜별 ✓/✕ (20261109c) */
    /* 학생 카드 레벨 · XP (20261110b · game.js — 러닝노트 홈과 같은 셈 · 앱 과제 기록이 없으면 null) */
    gameOf: function (sid) {
      var a = app[sid];
      if (!a || !a.ok || !a.data || !window.Game) return null;
      var s = rowById(sid) || stu(sid), cls = s && (s.class_name || s.className || '');
      return Game.compute(a.data, { today: DDay.today(), bounds: (cls && lessonDates(cls)) || [] });
    },
    appFailed: failedIds,
    appWhy: whyText,
    retryMany: retryMany,
    /* 처음 불러오기가 끝났나 (작성 화면이 한 번 저절로 다시 시도할 때 본다) */
    appSettled: function () { return !!st.data && !appMeta.busy && liveList().every(function (s) { return !!app[s.id]; }); },
    /* 학생별 코멘트 AI 초안 (note-comment.js · 20261228k) — 불러온 앱 기록 그대로(읽기만) · 없으면 null */
    appDataOf: function (sid) { var a = app[sid]; return a && a.ok && a.data ? a.data : null; },
    studentFacts: function (sid, lessonDate) {
      var s = rowById(sid);
      if (!s) return null;
      var set = st.data.settings || {};
      var out = {};
      var a = appFactsOf(s, lessonDate);
      if (a) out.앱과제 = a;
      out.최근결석 = '최근 ' + (set.absentWeeks || 4) + '주 ' + (s.absent_n || 0) + '회';
      return out;
    },
    /* 레포트 발송 학생 줄 — 같은 과제 칸 · 같은 정렬 (send.js · 20261031d). lessonDate = 그 레포트 수업일 */
    appCell: function (sid, lessonDate) { var s = rowById(sid); return s ? appCell(s, cycleOf(s.class_name || ''), lessonDate) : ''; },
    appNeed: function (sid) { var s = rowById(sid); if (!s) return false; var x = appState(s, null); return x.k === 'need' && x.why !== 'expired'; },
    /* 링크 확인 필요 — 'expired' | 'other' | '' (20261031k) */
    linkWarn: function (sid) { var s = rowById(sid); return s ? linkWarn(s) : ''; },
    sortStudents: function (list, lessonDate) {
      if (!st.data) return list.slice().sort(byName);
      var known = [], rest = [];
      list.forEach(function (x) { (rowById(x.id) ? known : rest).push(x); });
      var by = {};
      list.forEach(function (x) { by[x.id] = x; });
      var cy = known.length ? cycleOf(rowById(known[0].id).class_name || '') : null;
      return sortByLesson(known.map(function (x) { return rowById(x.id); }), cy, lessonDate).map(function (s) { return by[s.id]; }).concat(rest.sort(byName));
    },
    sortBarHtml: sortBarHtml,
    paintDetail: paintDetail,
    /* 그날그날 과제 — { 날짜: onTime | late | none | exempt | off | future | wk | wkDone } · 불러오는 중 null · 앱 기록 없음 false (quicknote.js 지난번 약속 · 20261031o) */
    hwOn: function (sid, dates) {
      var s = rowById(sid), a = app[sid];
      if (!s || !s.app || !s.code || (a && !a.ok)) return false;            /* 링크 없음 · 만료 · 못 불러옴 */
      if (!a || !a.data || !window.AppWeek) return null;                     /* 불러오는 중 */
      var out = {};
      (dates || []).forEach(function (d) { var w = AppWeek.compute(a.data, d, d, DDay.today()); out[d] = w && w.days[0] ? w.days[0].hw : 'off'; });
      return out;
    },
    /* 과제 칸이 모두 채워졌나 (불러오는 중인 학생이 없음) — 시험 · 로딩 시간 재기 */
    appReady: function () { return !!st.data && liveList().every(function (s) { return !!app[s.id]; }); },
    detailOpen: function () { return { sid: det.sid, from: det.from, day: det.day }; },
    setAppSort: setAppSort,
    appSort: appSort,
    retryApp: function (sid) { loadApp(sid); },
    openAppLink: openAppLink,
    /* 레포트 발송 (write.js · weeks.js · 20261031h) — ready = 「오늘」 자료를 받았나 · sendState([반]) · nextToSend = 모든 반에서 가장 급한 것 */
    ready: function () { return !!(st.data && st.classes); },
    sendState: sendStateOf,
    nextToSend: function () { return st.classes ? sendStateOf(st.classes.map(function (c) { return c.name; })).unsent[0] || null : null; },
    /* 작성 화면 학생 카드 「과제」 — known = 「오늘」 명단에 있는 학생인가 */
    appKnown: function (sid) { return !!rowById(sid); },
    classApp: function (cls, lessonDate) {
      if (!st.data) return null;
      var ws = st.data.students.filter(function (s) { return (s.class_name || '') === cls; }).map(function (s) { return appFactsOf(s, lessonDate); }).filter(Boolean);
      if (!ws.length) return null;
      var avg = function (k) { return Math.round(ws.reduce(function (x, w) { return x + w[k]; }, 0) / ws.length * 10) / 10; };
      return { 기간: ws[0].기간, 앱연결학생: ws.length, 평균제출한날: avg('제출한날'), 평균과제있던날: avg('과제있던날') };
    }
  };

  $('#tdBody').addEventListener('click', function (e) {
    if (e.target.closest('.al-box')) return;                 /* 과제 링크 칸 (applink.js) */
    if (e.target.closest('[data-td-retry]')) { load(true); return; }     /* 첫 화면 불러오기 실패 — [다시 시도] (20261118a · err-ko.js) */
    /* 현강 · 온라인 탭 · 검색 · 온라인 탭 (20261117c) */
    var tb = e.target.closest('[data-td-tab]');
    if (tb) { setTab(tb.getAttribute('data-td-tab')); return; }
    var gt = e.target.closest('[data-td-goto]');
    if (gt) { gotoClass(gt.getAttribute('data-td-goto'), gt.getAttribute('data-td-gosid') || ''); return; }
    if (e.target.closest('[data-td-newcls]')) { newClassAsk(); return; }
    if (e.target.closest('[data-td-import]')) { if (window.OnlineClass) OnlineClass.openImport(); return; }
    if (window.OnlineToday && e.target.closest('.ot-wrap') && OnlineToday.click(e)) return;
    var rt = e.target.closest('[data-app-retry]');
    if (rt) { loadApp(rt.dataset.appRetry); return; }
    /* 반 · 학생 [새로고침] (20261106h) */
    var rfs = e.target.closest('[data-app-refresh-sid]');
    if (rfs) { e.stopPropagation(); loadApp(rfs.dataset.appRefreshSid); return; }
    var rfc = e.target.closest('[data-app-refresh-cls]');
    if (rfc) {
      var cc0 = (st.clsBy || {})[rfc.dataset.appRefreshCls];
      if (cc0) syncApp('data-app-refresh-cls' + cc0.name, { class: cc0.name }, cc0.rows.map(function (s) { return s.id; }));
      return;
    }
    var arb = e.target.closest('[data-ar-cls]');
    if (arb) { arRetry(arb.dataset.arCls); return; }
    var ng = e.target.closest('[data-nudge]');
    if (ng) { openNudge(ng.dataset.nudge); return; }
    var to = e.target.closest('[data-todo-open]');
    if (to) { var k0 = to.dataset.todoOpen; if (st.todoOpen[k0]) delete st.todoOpen[k0]; else st.todoOpen[k0] = true; render(); return; }
    var ss = e.target.closest('[data-skip1-sid]');
    if (ss) { if (window.Skips) Skips.check('report', ss.dataset.skip1Cls, ss.dataset.skip1Date, ss.dataset.skip1Sid); return; }
    var sk = e.target.closest('[data-skip-cls]');
    if (sk) { if (window.Skips) Skips.skip(sk.dataset.skipCls, sk.dataset.skipDate); return; }
    /* 「작성 중」 [건너뛰기] · [모두 건너뛰기] · 「건너뜀」 → [다시 작성하기] (20261101b) */
    var sq = e.target.closest('[data-skipq-cls]');
    if (sq) { if (window.Skips) Skips.skipNow([{ cls: sq.dataset.skipqCls, date: sq.dataset.skipqDate }]); return; }
    var sa = e.target.closest('[data-skipall]');
    if (sa) { if (window.Skips) Skips.skipNow(sa.dataset.dates.split(',').map(function (d) { return { cls: sa.dataset.skipall, date: d }; })); return; }
    var sm = e.target.closest('[data-skipmenu]');
    if (sm) { st.skipMenu = st.skipMenu === sm.dataset.skipmenu ? '' : sm.dataset.skipmenu; render(); return; }
    var rw = e.target.closest('[data-rewrite-cls]');
    if (rw) {
      st.skipMenu = '';
      if (window.Skips) Skips.unskip(rw.dataset.rewriteCls, rw.dataset.rewriteDate, false).then(function () { writeWeek(rw.dataset.rewriteCls, rw.dataset.rewriteWeek); });
      return;
    }
    var us = e.target.closest('[data-unskip-cls]');
    if (us) { if (window.Skips) Skips.unskip(us.dataset.unskipCls, us.dataset.unskipDate, true); return; }
    var ck = e.target.closest('[data-care-ok], [data-care-x]');
    if (ck) { if (window.Skips) Skips.check(ck.dataset.k, ck.dataset.cls, ck.dataset.date, ck.dataset.sid || ''); return; }
    /* 챙길 학생 — [문자] · 「n명에게 각각 문자」 → 걱정 문자 창 (worry.js · 20261101r) */
    var cs1 = e.target.closest('[data-care-sms1]');
    if (cs1) {
      var rs1 = (st.careRows || []).filter(function (r) { return r.sid === cs1.dataset.careSms1 && r.cls === cs1.dataset.careSmscls && !!r.old === (cs1.dataset.careSmsold === '1'); })[0];
      if (rs1 && window.Worry) Worry.open({ items: [careWorry(rs1)], from: 'care' });
      return;
    }
    var csa = e.target.closest('[data-care-smsall]');
    if (csa) {
      var ra = (st.careRows || []).filter(function (r) { return !r.old && r.cls === csa.dataset.careSmsall; });
      ra = ra.slice().sort(function (a, b) { return a.last !== b.last ? (a.last < b.last ? 1 : -1) : byName(a, b); });
      if (ra.length && window.Worry) Worry.open({ items: ra.map(careWorry), from: 'care' });
      return;
    }
    /* 챙길 학생 — 학생 한 줄 [확인함] · 반 [모두 확인함] (20261031z2) */
    var c1 = e.target.closest('[data-care-ok1]');
    if (c1) {
      var r1 = (st.careRows || []).filter(function (r) { return r.sid === c1.dataset.careOk1 && r.cls === c1.dataset.careCls1 && !!r.old === (c1.dataset.careOld === '1'); })[0];
      if (r1 && window.Skips) Skips.checkMany(careChecks(r1), r1.name + ' — 확인함으로 넘겼습니다');
      return;
    }
    var ca2 = e.target.closest('[data-care-all]');
    if (ca2) {
      var all = (st.careRows || []).filter(function (r) { return !r.old && r.cls === ca2.dataset.careAll; });
      if (all.length && window.Skips) Skips.checkMany([].concat.apply([], all.map(careChecks)), (ca2.dataset.careAll || '반') + ' ' + all.length + '명 — 모두 확인함');
      return;
    }
    if (e.target.closest('[data-care-oldtoggle]')) { st.careOld = !st.careOld; return; }
    if (e.target.closest('[data-care-hist]')) { st.careHist = !st.careHist; render(); return; }
    var uc = e.target.closest('[data-care-undo]');
    if (uc) { if (window.Skips) Skips.uncheck(uc.dataset.careUndo); return; }
    var sp = e.target.closest('[data-app-sortp]');
    if (sp) { sortByHead(sp.dataset.appSortp); return; }
    if (e.target.closest('[data-app-refresh]')) { loadApp(null, true); return; }
    var so = e.target.closest('[data-app-sort]');
    if (so) { setAppSort(so.dataset.appSort); return; }
    var ca = e.target.closest('[data-care]');
    if (ca) { careGo(ca.dataset.care, ca.dataset.careCls, ca.dataset.careWeek, ca.dataset.careSid); return; }
    var wc = e.target.closest('[data-write-course]');
    if (wc) { writeCourse(wc.dataset.writeCourse); return; }
    var rv = e.target.closest('[data-rep-view]');
    if (rv) { openRep(rv.dataset.repView, rv.dataset.week); return; }
    var gs = e.target.closest('[data-go-send]');
    if (gs) { goSend(gs.dataset.goSend, gs.dataset.week); return; }
    var sc = e.target.closest('[data-sched]');
    if (sc) { openSched(sc.dataset.sched); return; }
    var c = e.target.closest('[data-card]');
    if (c) { if (window.Card) Card.open(c.dataset.card); return; }
    var w = e.target.closest('[data-write]');
    if (w) { writeWeek(w.dataset.write); return; }
    var t = e.target.closest('[data-toggle]');
    if (t) {
      var name = t.closest('.tdc-card').dataset.cls;
      var opening = !st.open[name];
      if (opening) st.open[name] = true; else delete st.open[name];
      saveOpen();
      /* 펼치면 뒤로가기 기록을 하나 더(뒤로가기 = 접기), 직접 접으면 기록을 고치기만 (nav.js) */
      setTimeout(function () { if (opening) window.dispatchEvent(new CustomEvent('jt:write-nav')); else if (window.Nav) Nav.replace(); }, 0);
      render();
      stickyTop();
      /* 접으면 그 반 카드 머리로 (카드 머리가 화면 위로 지나가 있을 때만 · 다른 반으로 튀지 않게 · 20261102g) */
      if (!opening) {
        var cd = document.querySelector('#tdBody .tdc-card[data-cls="' + String(name).replace(/["\\]/g, '\\$&') + '"]');
        var top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--td-sticky')) || 0;
        if (cd && cd.getBoundingClientRect().top < top) {
          try { window.scrollTo({ top: Math.max(0, cd.getBoundingClientRect().top + (window.pageYOffset || 0) - top - 8), behavior: 'smooth' }); }
          catch (x) { if (cd.scrollIntoView) cd.scrollIntoView({ block: 'start' }); }
        }
      }
    }
  });
  /* [새로고침] — 칸을 비우지 않고 다시 받는다 (깜빡이지 않게) */
  $('#tdRefresh').addEventListener('click', function () { if (window.AppFetch) AppFetch.clear(); load(true); loadLinks(); loadApp(null, true); });

  /* [레포트 작성] — 레포트 발송 → 1 작성에서 그 반 이번 주 작성 화면 */
  function writeWeek(cls, week) {
    if (!window.Writer) return;
    UI.selectTab(1);
    Writer.selectClass(cls);
    Writer.openWeek(week || Store.thisWeek().start);
  }

  /* 챙길 학생 — 복습테스트: 그 반 그 수업 작성 화면의 복습테스트 그 학생 줄 ([대신 입력] · [미응시]) · 결석: 상담 카드 */
  function careGo(kind, cls, week, sid) {
    if (kind === 'absent') { if (window.Card) Card.open(sid); return; }
    /* 결석생 자료 · 보강 영상 — 출석 체크 창의 그 학생 (20261031i) */
    if (kind === 'material' || kind === 'makeup') { if (window.Attend) Attend.open(cls, Store.lessonDayOf({ className: cls }, week), sid); return; }
    writeWeek(cls, week);
    /* 복습테스트 표가 다 그려질 때까지 (최대 5초) 기다렸다가 그 학생 줄로 */
    var tries = 0;
    (function wait() {
      if (document.querySelector('#rvTable tr[data-sid="' + sid + '"]')) { if (window.Review && Review.focusStudent) Review.focusStudent(sid); return; }
      if (++tries < 25) setTimeout(wait, 200);
    })();
  }
  /* 과정 [레포트 작성] — 과정 화면 그 회차 */
  function writeCourse(key) {
    var co = window.Course && Course.byKey(key);
    if (!co || !window.Writer) return;
    UI.selectTab(1);
    Writer.selectClass(key);
    Writer.openWeek(Course.weekOfRound(co, Course.roundNow(co)));
  }
  /* 칩 · 「오늘 할 일」 [보내기] — 그 반 그 수업의 레포트 발송 → 3 발송 화면 (20261030e) */
  function goSend(cls, week) {
    if (!window.Writer) return;
    UI.selectTab(1);
    Writer.selectClass(cls);
    Promise.resolve(Writer.openWeek(week || Store.thisWeek().start)).then(function () { UI.selectTab(3); });
  }
  /* [수업일 미정 · 수업 요일 정하기] — 그 반 작성 화면을 열고 수업 요일 정하는 칸을 바로 펼친다 */
  function openSched(cls) {
    writeWeek(cls);
    setTimeout(function () {
      if (window.Weekly && Weekly.openSched) Weekly.openSched();
      var box = document.getElementById('wkSchedEdit');
      if (box && box.scrollIntoView) box.scrollIntoView({ block: 'center' });
    }, 80);
  }
  $('#tdInfo').addEventListener('click', function () {
    st.rulesOpen = !st.rulesOpen;
    $('#tdInfo').setAttribute('aria-expanded', String(st.rulesOpen));
    var r = $('#tdRules');
    if (r) r.hidden = !st.rulesOpen;
  });
  $('#tdBody').addEventListener('click', function (e) { if (e.target.id === 'tdTransitionOpen') $('#tdSettingsBtn').click(); });
  /* 찾기 · 온라인 탭 고르기 (20261117c) */
  $('#tdBody').addEventListener('input', function (e) { if (e.target && e.target.id === 'tdFind') { st.q = e.target.value; paintSearch(); } });
  $('#tdBody').addEventListener('change', function (e) { if (window.OnlineToday && e.target.closest && e.target.closest('.ot-wrap')) OnlineToday.change(e); });
  window.addEventListener('jt:classkinds', function () { if (st.data) render(); });

  /* ---------- 설정 (teacher 만 바꿀 수 있다) ---------- */

  $('#tdSettingsBtn').addEventListener('click', function () {
    DB.getSettingRow('dashboard').then(function (row) {
      var v = (row && row.value) || {};
      st.settingsAt = (row && row.updated_at) || '';
      $('#tdSetMoney').checked = v.assistantSeeMoney !== false;
      $('#tdSetWeeks').value = v.absentWeeks || 4;
      $('#tdSetMin').value = v.absentMin || 2;
      $('#tdSetAppLow').value = Math.max(1, Math.min(100, parseInt(v.appLow, 10) || 50));
      $('#tdSetPhoto').checked = v.photoWatch === true;
      var g0 = parseInt(v.reportGrace, 10);
      $('#tdSetGrace').value = isNaN(g0) ? 2 : g0;
      $('#tdSetParentWrite').checked = !st.links || st.links.parentWrite !== false;
      var teacher = !!st.role;   /* 조교 · 선생님 같은 권한 (migration-017) */
      ['#tdSetMoney', '#tdSetWeeks', '#tdSetMin', '#tdSetAppLow', '#tdSetPhoto', '#tdSetGrace', '#tdSetParentWrite'].forEach(function (s) { $(s).disabled = !teacher; });
      $('#tdSetSave').hidden = !teacher;
      $('#tdSetNote').textContent = teacher ? '' : '직원 정보를 불러오는 중입니다. 잠시 뒤 다시 열어 주세요.';
      Layer.show($('#tdSettingsModal'));
    }).catch(function (e) { toast(e.message, 'bad'); });
  });
  $('#tdSetCancel').addEventListener('click', function () { $('#tdSettingsModal').close(); });
  $('#tdSettingsForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = {
      assistantSeeMoney: $('#tdSetMoney').checked,
      absentWeeks: Math.max(1, Math.min(12, parseInt($('#tdSetWeeks').value, 10) || 4)),
      absentMin: Math.max(1, Math.min(12, parseInt($('#tdSetMin').value, 10) || 2)),
      appLow: Math.max(1, Math.min(100, parseInt($('#tdSetAppLow').value, 10) || 50)),
      photoWatch: $('#tdSetPhoto').checked,
      reportGrace: Math.max(0, Math.min(14, parseInt($('#tdSetGrace').value, 10) || 0))
    };
    var pw = $('#tdSetParentWrite').checked;
    var pwChanged = !st.links || (st.links.parentWrite !== false) !== pw;
    UI.guardedSave('「오늘」 화면 설정', function (chk) {
      return DB.saveSettingIf('dashboard', v, UI.whoami(), chk ? st.settingsAt : '');
    }, function () { $('#tdSettingsModal').close(); }).then(function (res) {
      if (!res.ok) return;
      if (pwChanged) {
        return DB.saveSettingIf('links', Object.assign({}, st.links || {}, { parentWrite: pw }), UI.whoami(), '').then(function () {
          toast(pw ? '전환 기간을 켰습니다 — 학부모 링크로도 입력됩니다' : '전환 기간을 껐습니다 — 이제 입력은 학생 링크에서만 됩니다', 'good');
          return loadLinks().then(function () { return res; });
        });
      }
      return res;
    }).then(function (res) {
      if (!res || !res.ok) return;
      $('#tdSettingsModal').close();
      toast('설정을 저장했습니다', 'good');
      load(true);
    }).catch(function (x) { toast('저장하지 못했습니다 — ' + x.message, 'bad'); });
  });

  /* ---------- 언제 다시 계산하나 ---------- */

  window.addEventListener('jt:loaded', function () {
    DB.myStaff().then(function (m) { st.role = (m && m.role) || ''; if (st.data) render(); });
    load(true);
    loadLinks();
  });
  document.addEventListener('jt:tab', function (e) { if (e.detail.index === 7) load(false); });
  var TABLES = { '*': 1, entries: 1, published: 1, sent: 1, note_photos: 1, tb_bills: 1, student_notes: 1, students: 1, lesson_videos: 1 };
  var remoteTimer = null;
  function remote() {
    clearTimeout(remoteTimer);
    /* 다른 탭을 보고 있어도 「오늘」 탭 옆 숫자가 맞도록 다시 계산한다 (10초에 한 번까지) */
    remoteTimer = setTimeout(function () { load(false); }, 800);
  }
  window.addEventListener('jt:remote', function (e) { if (TABLES[(e.detail && e.detail.table) || '']) remote(); });
  window.addEventListener('jt:refreshed', function (e) { if (!(e.detail && e.detail.local)) remote(); });
  /* 반이 새로 생기면 (학생 0명 반 카드) 바로 다시 그린다 */
  window.addEventListener('jt:roster-changed', function () { if (st.data && !$('#appRoot').hidden) render(); });
  /* 과정 · 담당 조교를 불러오면 카드 묶음 · 차례를 다시 (course.js) */
  window.addEventListener('jt:courses', function () { if (st.data && !$('#appRoot').hidden) render(); });
  /* 휴대폰 「⋯」 메뉴 — 바깥을 누르거나 메뉴 안 버튼을 누르면 닫는다 · 한 번에 하나만 */
  document.addEventListener('click', function (e) {
    var mine = e.target.closest && e.target.closest('details.tdc-more');
    Array.prototype.forEach.call(document.querySelectorAll('details.tdc-more[open]'), function (d) {
      if (d !== mine || e.target.closest('.tdc-more__menu button')) d.open = false;
    });
  }, true);   /* 먼저 받기 — [상담 기록 +] · 과제 칸은 먼저 받아 멈추므로 뒤에서 받으면 메뉴가 안 닫힌다 (20261106a) */
  /* 건너뛰기 · 확인함 (skips.js) · 과제 링크 칸을 펼치거나 접으면 (applink.js) 다시 그린다 */
  window.addEventListener('jt:skips', function () { if (st.data && !$('#appRoot').hidden) render(); });
  window.addEventListener('jt:applink-ui', function () { if (st.data && !$('#appRoot').hidden) render(); });
  /* 「+ 과제 링크 연결 필요 n명」 — 그 반 학생 목록을 펼친다 */
  window.addEventListener('jt:applink-need', function (e) {
    var k = e.detail && e.detail.cls;
    if (k && !st.open[k]) { st.open[k] = true; saveOpen(); }
    if (st.data && !$('#appRoot').hidden) render();
  });
  /* 정렬을 바꾸면 다시 세운다 (레포트 발송에서 바꿔도 같이) */
  window.addEventListener('jt:appsort', function () { if (st.data && !$('#appRoot').hidden) render(); });
  /* 과제 링크를 넣으면 (applink.js) 그 학생 과제 기록을 바로 불러온다 */
  window.addEventListener('jt:applink', function (e) {
    var s = e.detail && rowById(e.detail.sid);
    if (!s) return;
    /* 링크를 바꾸거나 지우면 그 학생만 잊고 새로 (화면 메모리 · 10분 기억 — 다른 학생은 그대로 · 20261031k) */
    if (s.code) {
      if (window.AppFetch && AppFetch.forget) AppFetch.forget(s.code);
      var m = readCache(); if (m[s.code]) { delete m[s.code]; writeCache(m); }
    }
    s.app = !e.detail.cleared;
    if (e.detail.hubCode) s.code = e.detail.hubCode;
    delete app[s.id];
    if (det.sid === s.id) det = closedDet();
    render();
    if (s.app) loadApp(s.id);
    else window.dispatchEvent(new CustomEvent('jt:app', { detail: { sid: s.id } }));
  });
  /* 출석 체크를 저장하거나 새로 읽으면 (attend.js) — 반 카드 버튼 · 챙길 학생 */
  window.addEventListener('jt:attend', function () { if (st.data && !$('#appRoot').hidden) render(); });
  window.addEventListener('jt:rnote', function () { if (st.data && !$('#appRoot').hidden) render(); });
  /* 퇴원일을 넣거나 지우면 학생 목록도 (20261031i) */
  window.addEventListener('jt:roster-changed', function () {
    /* 수강 시작일이 바뀌었을 수 있다 — 앱 기록에 다시 붙인다 (20261031q) */
    Object.keys(app).forEach(function (sid) { var a = app[sid]; if (a && a.raw) a.data = fixed(sid, a.raw, a.at); });
    if (st.data && st.allStudents) { st.data.students = activeOnly(st.allStudents); st.classes = classList(st.data); if (!$('#appRoot').hidden) render(); }
  });
  /* 학생 얼굴 사진을 불러오면 학생 줄 동그라미를 다시 (profile.js) */
  window.addEventListener('jt:profiles', function () { if (st.data && !$('#appRoot').hidden) render(); });

  /* 뒤로가기 · 새로고침 (nav.js) — 펼친 반 목록 */
  window.TodayView = {
    /* 반 카드 한 장의 값 — 수업 시각 [바꾸기] 를 그 자리에서 다시 그릴 때 (notes.js · 20261101f) */
    classCard: function (n) { return (st.classes || []).find(function (c) { return c.name === n; }) || null; },
    /* 레포트 발송 → 3 발송 · 문자 보내기도 같은 반 순서 — 오늘 수업 → 가까운 날 → 같은 날은 이름 순 → 수업일 미정 맨 아래 */
    orderClasses: function (names) {
      var out = names.map(function (n) { return { name: n, next: n === '(반 없음)' ? null : nextLesson(n) }; })
        .sort(function (x, y) {
          if (!!x.next !== !!y.next) return x.next ? -1 : 1;
          if (x.next && y.next && x.next.date !== y.next.date) return x.next.date < y.next.date ? -1 : 1;
          if ((x.name === '(반 없음)') !== (y.name === '(반 없음)')) return x.name === '(반 없음)' ? 1 : -1;
          return x.name.localeCompare(y.name, 'ko');
        }).map(function (x) { return x.name; });
      /* 담당 조교의 반을 맨 위로 (course.js · 20261031a) */
      return window.Course ? Course.mineFirst(out) : out;
    },
    nextLesson: nextLesson,
    /* 그 반 가장 최근 수업(오늘 포함)의 주 시작일 — 문자 창 레포트 안내의 「공개 전 · 발송 불가」 (sms.js · 20261030e) */
    lastLessonWeek: function (cls) { var r = recentLessons(cls, 1); return r.length ? (Store.lessonWeekOf ? Store.lessonWeekOf(cls, r[0]) : weekOfDate(r[0])) : ''; },
    openList: function () { return Object.keys(st.open).sort(); },
    setOpen: function (list) {
      st.open = {};
      (list || []).forEach(function (n) { if (n) st.open[n] = true; });
      saveOpen();
      if (st.data) render();
    }
  };

})();

/* ============================================================
   preview.js — 코치룸 「학부모 화면 미리보기」 · 「학생 화면 미리보기」 (migration-015)

   그 학생의 러닝노트(/me/)를 학부모 링크 · 학생 링크로 열었을 때와 똑같이 보여 준다.
     · 링크 코드를 화면 주소에 쓰지 않는다 — /me/?preview=1 만 열고, 내용은 이 창(로그인한 직원)이
       staff_hub_get 등 직원 전용 함수로 대신 받아 넘긴다 (hub.js 의 HUB_PREVIEW).
     · 아무것도 바뀌지 않는다 — 제출 · 사진 올리기 · 지우기는 눌러도 「미리보기에서는 바뀌지 않습니다」.
     · 학생 · 학부모 쪽 열람 기록은 남지 않는다 (그런 기록 자체가 없고, 직원 함수도 남기지 않는다).
     · 기본은 「이 주차」 — 레포트 발송 → 1 작성에서 고른 주(예: 10/22 수업)를 지금 입력된 그대로, 첫 화면 「레포트」로 보여 준다.
       공개 전이면 띠에 「아직 공개 전입니다 · 공개하면 학부모에게 이렇게 보입니다」. 위 [이 주차] / [지금 학부모가 보는 화면] 으로 바꾼다.
       「지금 학부모가 보는 화면」은 공개된 레포트만 (실제 /me/ 와 같다) (20261029g)
     · [휴대폰 크기로 보기]
   ============================================================ */

(function () {
  'use strict';

  function sb() { return SB.client; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var BLOCK = '미리보기에서는 바뀌지 않습니다 (조교 화면)';
  var cur = { sid: '', role: 'parent', phone: false, mode: 'week', published: false, list: null };

  function unwrap(r) {
    if (r.error) throw new Error(/Could not find the function|schema cache/i.test(r.error.message) ? 'migration-015 SQL 을 먼저 실행해 주세요.' : r.error.message);
    return r.data;
  }
  function student() { return Store.getStudents().find(function (x) { return x.id === cur.sid; }) || null; }
  function today() { return DDay.today(); }

  /* 작성 화면에서 고른 주의 레포트 — 레포트 발송 → 1 작성 내용으로 (그 학생 입력이나 반 공통이 있을 때만) */
  function draftReport() {
    var d = window.Writer && Writer.current();
    var s = student();
    if (!d || !s || !d.weekStart) return null;
    var common = (d.common || {})[s.className || ''] || null;
    var entry = (d.entries || {})[s.id] || null;
    if (!common && !entry) return null;
    return Report.toReportData(s, common || {}, entry || {}, { start: d.weekStart, end: d.weekEnd });
  }

  /* 서명 주소로 바꾸기 (직원은 비공개 보관함을 볼 수 있다) */
  function signAll(bucket, items, key) {
    var paths = items.map(function (x) { return x && x[key]; }).filter(Boolean);
    if (!paths.length) return Promise.resolve({});
    return sb().storage.from(bucket).createSignedUrls(paths, 600).then(function (r) {
      var m = {};
      (r.data || []).forEach(function (x) { if (x.signedUrl) m[x.path] = x.signedUrl; });
      return m;
    });
  }

  /* ---------- hub.js 가 부르는 것 ---------- */

  var bridge = {
    blockMsg: BLOCK,
    get role() { return cur.role; },
    view: '',
    arg: '',

    rpc: function (name, args) {
      if (name === 'hub_get') {
        return sb().rpc('staff_hub_get', { p_student: cur.sid, p_role: cur.role }).then(unwrap).then(function (d) {
          var dr = draftReport();
          if (!d || !d.ok) return d;
          var reports = d.reports || [];
          cur.published = !!dr && reports.some(function (r) { return r && r.week_start === dr.startDate; });
          if (dr && cur.mode === 'week') {
            /* 「이 주차」 — 고른 주를 맨 앞(가장 최근 레포트)으로. 내용은 hub_report 가 작성 내용으로 준다 */
            d.reports = [{ week_start: dr.startDate, week_end: dr.endDate, lesson_date: dr.lessonDate || '', visible: true, week_preview: true }]
              .concat(reports.filter(function (r) { return !(r && r.week_start >= dr.startDate); }));
          } else if (dr && !cur.published) {
            d.draft = { week_start: dr.startDate, week_end: dr.endDate, lesson_date: dr.lessonDate || '' };
          }
          bridge.band = bandText(dr);
          return d;
        });
      }
      if (name === 'hub_report') {
        var dr2 = draftReport();
        if (args.p_week === '__draft' || (cur.mode === 'week' && dr2 && args.p_week === dr2.startDate)) return Promise.resolve(dr2);
        return sb().rpc('staff_hub_report', { p_student: cur.sid, p_week: args.p_week }).then(unwrap);
      }
      /* 복습 노트 (migration-039 · 20261031l) — 확정된 노트 · 미리보기에서 연 것은 세지 않는다 */
      if (name === 'hub_review_notes') return sb().rpc('staff_hub_review_notes', { p_student: cur.sid }).then(function (r) { return r.error ? [] : (r.data || []); }, function () { return []; });
      if (name === 'hub_review_note_open') return Promise.resolve(null);
      /* 과제 수정 (migration-038 · 20261031j) — 「이 주차」(공개 전 작성 내용)는 지금 고친 값 그대로 · 그 밖에는 학부모가 지금 보는 값 */
      if (name === 'hub_hw_fix') {
        if (cur.mode === 'week' && window.HwFix) return Promise.resolve(HwFix.mapOf(cur.sid));
        return sb().rpc('staff_hub_hw_fix', { p_student: cur.sid }).then(function (r) { return r.error ? {} : (r.data || {}); }, function () { return {}; });
      }
      if (name === 'hub_textbook') return sb().rpc('staff_hub_textbook', { p_student: cur.sid }).then(unwrap);
      /* 러닝노트 홈 (20261110b · 093) — 학생이 고른 캐릭터 그대로 보기만 · 미리보기에서는 고르기 · 사진 올리기 없음 */
      if (name === 'hub_profile') return Promise.resolve(sb().from('student_game').select('char,frame,prop,seen_level,seen_perfect').eq('student_id', cur.sid))
        .then(function (r) { var x = (r && !r.error && r.data && r.data[0]) || {}; return Object.assign({ char: '', frame: 'violet', prop: 'headband', seen_level: 0, seen_perfect: '' }, x, { can_edit: false }); }, function () { return { can_edit: false }; });
      if (name === 'hub_profile_save' || name === 'me_photo_save') return Promise.resolve({ ok: false, reason: 'preview' });
      if (name === 'hub_face') return Promise.resolve({ has: false, can: false });
      /* 배지 모음(주간 · 월간) · 월간 배지 화면 (078 · 077) — 학부모가 보는 것 그대로 (우수자 화면은 보내기 전에도) */
      if (name === 'hub_badges') return sb().rpc('staff_badges', { p_student: cur.sid }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });
      if (name === 'hub_award') return sb().rpc('staff_award_view', { p_student: cur.sid, p_month: String(args && args.p_month || '') + '-01' }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });
      if (name === 'hub_trend') return sb().rpc('staff_hub_trend', { p_student: cur.sid }).then(unwrap);
      /* 개강 기준일 · 첫 과제 시작일 · 예전 반 공통 코멘트 숨김 (migration-244 · 20261228k) — 244 전이면 없음(예전 그대로) */
      if (name === 'hub_open') return sb().rpc('staff_hub_open', { p_student: cur.sid }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });
      if (name === 'hub_cmt_hide') {
        var dr3 = draftReport();
        if (cur.mode === 'week' && dr3 && args.p_week === dr3.startDate) return Promise.resolve(false);
        return sb().rpc('staff_cmt_hide', { p_student: cur.sid, p_week: args.p_week }).then(function (r) { return r.error ? false : !!r.data; }, function () { return false; });
      }
      /* 모의고사 (089 · 103) — 미리보기도 러닝노트와 같은 모양으로 (예전에는 빠져 있어 늘 「아직 받은 모의고사 레포트가 없어요」 · 20261110m)
         코치룸이 읽는 저장본(mogo_records) 그 학생 줄 · 연결(ok)일 때만 · 모든 회(완성 여부는 done) */
      if (name === 'hub_mogo') return Promise.resolve(sb().from('mogo_records').select('state,reports,extra').eq('student_id', cur.sid)).then(function (r) {
        var m = r && !r.error && r.data && r.data[0];
        if (!m || m.state !== 'ok') return { reports: [] };
        var list = (Array.isArray(m.reports) ? m.reports : []).filter(function (x) { return x && x.id; }).map(function (x) {
          return { id: x.id, examName: x.examName, date: x.date, score: x.score, grade: x.grade, attempt: x.attempt, firstAttempt: x.firstAttempt, done: x.done === true };
        }).sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
        var ex = m.extra || {};
        return { reports: list, notebookUrl: ex.notebookUrl || null, analysisUrl: ex.analysisUrl || null };
      }, function () { return { reports: [] }; });
      /* 온라인 학생 화면 판정 · 요약 · 우수 수행 (20261118b · migration-120) — 예전에는 여기서 null 이라 미리보기가 늘 현강 화면이었다 */
      if (name === 'hub_class_mode') {
        /* 120 전이거나 못 읽으면 — 코치룸이 아는 반 종류(원래 반)로 */
        var local = function () { var s0 = student() || {}, cn = s0.className || s0.class_name || '', on = !!(window.OnlineClass && OnlineClass.isOnline(cn)); return { ok: true, online: on, both: false, classes: cn ? [{ name: cn, kind: on ? 'online' : 'class', line: on ? '온라인 · ' + cn : cn }] : [] }; };
        return sb().rpc('staff_hub_class_mode', { p_student: cur.sid }).then(function (r) { return r.error || !r.data || !r.data.ok ? local() : r.data; }, local);
      }
      if (name === 'hub_trial') return sb().rpc('staff_trial', { p_student: cur.sid }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });   /* 🔎 체험 레포트 (20261225h · 217) */
      if (name === 'hub_online_stats') return sb().rpc('staff_hub_online_stats', { p_student: cur.sid }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });
      if (name === 'hub_routine_pct') return sb().rpc('staff_hub_routine_pct', { p_student: cur.sid }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });   /* 20261206b · 147 전이면 꼬리표 없음 */
      if (name === 'hub_king_mine') return sb().rpc('staff_king_mine', { p_student: cur.sid }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });   /* 20261218j — 내 수상 기록 */
      if (name === 'hub_best') return sb().rpc('staff_hub_best', { p_student: cur.sid }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });
      /* 학습 분석 점수 (101) — 직원 함수로 */
      if (name === 'hub_scores') return sb().rpc('staff_scores', { p_student: cur.sid }).then(function (r) { return r.error ? null : r.data; }, function () { return null; });
      /* 레포트 복습테스트 칸의 낸 것(맞은 수 / 전체) · 미응시 — 직원 표(review_week)에서 그 학생 줄만 hub_review_week(030)와 같은 모양으로 (메모 없이) */
      if (name === 'hub_review_week') {
        var s = student();
        if (!s || !s.className) return Promise.resolve(null);
        return sb().rpc('review_week', { p_class: s.className, p_week: args.p_week }).then(function (r) {
          if (r.error || !r.data) return null;
          var row = (r.data.rows || []).find(function (x) { return x.student_id === cur.sid; }) || {};
          var out = [];
          (r.data.tests || []).forEach(function (t) {
            if (t.off) return;
            var sub = (row.subs || {})[t.id], ab = (row.absent || {})[t.id];
            if (sub) out.push({ test_name: t.test_name, lesson_date: t.lesson_date, label: t.label, status: 'submitted', correct: sub.correct, q_count: sub.q_count });
            else if (ab) out.push({ test_name: t.test_name, lesson_date: t.lesson_date, label: t.label, status: 'absent', reason_label: ab.label || '' });
          });
          return out;
        }, function () { return null; });
      }
      return Promise.resolve(null);
    },

    /* 필기 사진 — 보기만. 올리기 · 지우기는 막는다 */
    photo: function (body) {
      if (!body || body.action !== 'list') return Promise.resolve({ ok: false, message: BLOCK });
      return sb().from('note_photos').select('*')                              /* 268 — pre_class · review_of(보강 · 복습 필기)까지 · SQL 전이면 없는 칸 */
        .eq('student_id', cur.sid).is('hidden_at', null).order('lesson_date', { ascending: false }).then(function (r) {
          var all = r.data || [];
          var t = today();
          var inRange = all.filter(function (p) {
            var inR = function (d) { return !!d && (!body.from || d >= body.from) && (!body.to || d <= body.to); };
            return inR(p.lesson_date) || (p.pre_class && inR(p.review_of));       /* photo_list(268)와 같게 — 그 수업에 붙은 보강 · 복습 필기도 */
          });
          /* 작은 그림(…_s.jpg)도 같이 — 없으면 원본 (note-photo 함수와 같은 모양) */
          var withThumb = inRange.concat(inRange.map(function (p) { return { path: String(p.path).replace(/\.jpg$/, '_s.jpg') }; }));
          return signAll('note-photos', withThumb, 'path').then(function (m) {
            var days = {};
            all.forEach(function (p) { if (!p.pre_class) days[p.lesson_date] = 1; });
            return {
              ok: true, total: all.length, days: Object.keys(days).length, limit: 10,
              today_count: all.filter(function (p) { return p.uploaded_on === t; }).length,
              photos: inRange.map(function (p) {
                var url = m[p.path] || '';
                return { id: p.id, lesson_date: p.lesson_date, pre_class: !!p.pre_class, review_of: p.review_of || null, width: p.width, height: p.height, url: url, thumb: m[String(p.path).replace(/\.jpg$/, '_s.jpg')] || url };
              })
                .filter(function (p) { return p.url; })
            };
          });
        });
    },

    /* 복습테스트 — 학생 화면에서 보이는 그대로 (사진은 서명 주소로) */
    review: function () {
      return sb().rpc('staff_review_status', { p_student: cur.sid }).then(unwrap).then(function (d) {
        if (!d || !d.ok) return d;
        /* 시험 여러 개 · 사진 여러 장 (migration-025) — 함수(review-test)가 학생에게 주는 모양과 같게 photo_url · photo_urls */
        var items = [d.submission].concat(d.recent || [], (d.tests || []).map(function (t) { return t.submission; })).filter(Boolean);
        var all = [];
        items.forEach(function (x) { (x.photos || (x.photo_path ? [x.photo_path] : [])).forEach(function (p) { if (all.indexOf(p) === -1) all.push(p); }); });
        return signAll('review-photos', all.map(function (p) { return { p: p }; }), 'p').then(function (m) {
          items.forEach(function (x) {
            x.photo_url = x.photo_path ? (m[x.photo_path] || '') : '';
            x.photo_urls = (x.photos || (x.photo_path ? [x.photo_path] : [])).map(function (p) { return m[p] || ''; }).filter(Boolean);
            delete x.photo_path; delete x.photos;
          });
          return d;
        });
      });
    },

    /* 배부 자료 · 과제 파일 내려받기 */
    fileUrl: function (id) {
      return sb().from('class_files').select('path,name,ext').eq('id', id).then(function (r) {
        var f = r.data && r.data[0];
        if (!f) return { ok: false, message: '파일을 찾을 수 없습니다.' };
        return sb().storage.from('class-files').createSignedUrl(f.path, 120, { download: f.name + '.' + f.ext }).then(function (x) {
          return x.data ? { ok: true, url: x.data.signedUrl } : { ok: false, message: '열지 못했습니다.' };
        });
      });
    },

    /* 배부 자료 표지 사진 (migration-234 · 20261227k) — 학생 화면의 hub_file_covers 와 같은 모양 [{ id, cover }] */
    fileCovers: function (ids) {
      return sb().from('class_files').select('id,cover').in('id', ids || []).then(function (r) {
        return (r.data || []).filter(function (f) { return f.cover; }).map(function (f) { return { id: f.id, cover: f.cover }; });
      }, function () { return []; });
    },

    /* 자료 카드의 첫 페이지 그림 (migration-029) — 그림이 있는 파일만 */
    fileThumbs: function (ids) {
      return sb().from('class_files').select('id,thumb_path').in('id', ids || []).then(function (r) {
        var rows = (r.data || []).filter(function (f) { return f.thumb_path; });
        if (r.error || !rows.length) return { ok: !r.error, urls: {} };
        return signAll('class-files', rows, 'thumb_path').then(function (m) {
          var urls = {};
          rows.forEach(function (f) { if (m[f.thumb_path]) urls[f.id] = m[f.thumb_path]; });
          return { ok: true, urls: urls };
        });
      });
    },

    /* 20261120d — 러닝노트 온라인 화면(지문 목록 · 나의 성장)의 [다시 받기] — 그 학생만 앱에서 새로(app-sync refresh · 반 현황표 [다시 받기]와 같은 길 · 분당 28회 한도 그대로) */
    refetch: function () {
      var sid = cur.sid;
      if (!sid) return Promise.resolve({ ok: false });
      var call = window.AppErr ? AppErr.call({ action: 'refresh', students: [sid] })
        : Promise.resolve(sb().functions.invoke('app-sync', { body: { action: 'refresh', students: [sid] } })).then(function (r) { return r && !r.error && r.data ? r.data : { ok: false }; });
      return Promise.resolve(call).then(function (d) {
        d = d || { ok: false };
        return d.ok ? { ok: true } : { ok: false, message: window.AppErr && AppErr.text ? AppErr.text(d) : '지금은 받지 못했어요 · 잠시 후 다시' };
      }, function () { return { ok: false, message: '지금은 받지 못했어요 · 잠시 후 다시' }; });
    },

    /* 우수 수행 사진 (20261120d) — 함수 online-best 를 직원 권한으로(앱 서명 주소 · 숨긴 사진도 보임) · 없으면 PV.staffFiles 가 null → 자리표시 */
    bestFiles: function (items) {
      var f = sb() && sb().functions;
      if (!f || !f.invoke || !cur.sid) return Promise.resolve(null);
      return Promise.resolve(f.invoke('online-best', { body: { action: 'files', student: cur.sid, items: items } })).then(function (r) { return r && !r.error && r.data && r.data.ok ? r.data : null; }, function () { return null; });
    },
    /* 20261201a — 우수 수행 사진 먼저: 허브가 받아 둔 제출물(sub-view staff · 그날 것) 작은 미리보기 */
    bestSubs: function (day) {
      return window.SubView && SubView.staffFetch && cur.sid ? SubView.staffFetch(cur.sid, day, day) : Promise.resolve([]);
    },

    /* 과제 기록 — 앱 서버는 학부모 링크 코드로만 받는다 (서버 사이에서만 쓰이고 화면 주소에는 안 나온다) */
    app: function () {
      var code = Store.linkOf(cur.sid).hubCode;
      if (!code) return Promise.resolve({ ok: false, reason: 'nolink' });
      /* 「오늘」이 이미 불러온 기록이면 그대로 (appfetch.js · 15초 넘으면 실패 · 20261031b) */
      var live = window.AppFetch ? AppFetch.get(code) : fetch(CONFIG.supabase.url + '/functions/v1/' + CONFIG.appFunction + '?code=' + encodeURIComponent(code), { headers: { apikey: CONFIG.supabase.key } })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
      /* 앱 옛 기록(104 · 저장본의 old) — 러닝노트 저장본(hub_app_record)과 같게 붙인다 · 104 전이면 없음 */
      var sid = cur.sid, old = window.SB && SB.client && SB.client.from ? Promise.resolve(sb().from('app_records').select('old').eq('student_id', sid)).then(function (r) { return r && !r.error && r.data && r.data[0] ? r.data[0].old : null; }, function () { return null; }) : Promise.resolve(null);
      return Promise.all([live, old]).then(function (x) { var r = x[0]; return r && r.ok && x[1] && typeof x[1] === 'object' ? Object.assign({}, r, { old: x[1] }) : r; });
    }
  };
  window.HubPreview = bridge;

  /* 미리보기 띠 글 (hub.js 가 맨 위에 붙인다) */
  function bandText(dr) {
    var who = cur.role === 'student' ? '학생' : '학부모';
    if (cur.mode === 'week' && dr) {
      var day = dr.lessonDate ? Lesson.md(dr.lessonDate) + ' 수업' : Store.lessonLabel((student() || {}).className, dr.startDate);
      return cur.published
        ? '미리보기 — 조교 화면 · ' + day + ' — 이미 공개한 주의 지금 입력 내용입니다 · 고친 내용은 다시 공개해야 ' + who + '에게 반영됩니다'
        : '미리보기 — 조교 화면 · ' + day + ' — 아직 공개 전입니다 · 공개하면 ' + who + '에게 이렇게 보입니다';
    }
    return '미리보기 — 조교 화면 · 지금 ' + who + '가 보는 화면입니다 (공개된 레포트만) · 눌러도 아무것도 바뀌지 않습니다';
  }

  /* ---------- 미리보기 창 ---------- */

  function el() { return document.getElementById('pvOverlay'); }

  function build() {
    if (el()) return el();
    /* 맨 앞 층 (20261111b) — 학생 카드 창(<dialog>) 안에서 열어도 그 위에 · Layer 로 띄우고 닫으면 학생 카드는 같은 스크롤 그대로 */
    var o = Layer.make('pv-overlay', 'pvOverlay', '러닝노트 미리보기');
    o.addEventListener('close', function () { if (!o.open) shut(); });
    o.innerHTML =
      '<div class="pv-bar">' +
        '<div class="pv-bar__title" id="pvTitle"></div>' +
        /* 「오늘」 레포트 칩에서 열면 ◀ 학생 이름 ▶ 로 그 수업 레포트를 학생마다 넘겨 본다 (20261102f) */
        '<div class="pv-nav" id="pvNav" role="group" aria-label="학생 넘기기" hidden><button type="button" class="btn btn--sm pv-nav__b" id="pvPrev" aria-label="이전 학생">◀</button><b class="pv-nav__n" id="pvNavName"></b><span class="pv-nav__c num" id="pvNavCount"></span><button type="button" class="btn btn--sm pv-nav__b" id="pvNext" aria-label="다음 학생">▶</button></div>' +
        '<div class="pv-seg" role="group" aria-label="어느 주를 볼지">' +
          '<button type="button" class="btn btn--sm" data-pvmode="week">이 수업 레포트</button>' +
          '<button type="button" class="btn btn--sm" data-pvmode="live">지금 학부모가 보는 화면</button>' +
        '</div>' +
        '<div class="pv-seg" role="group" aria-label="어느 링크로 볼지">' +
          '<button type="button" class="btn btn--sm" data-pvset="parent">학부모 화면</button>' +
          '<button type="button" class="btn btn--sm" data-pvset="student">학생 화면</button>' +
        '</div>' +
        /* 링크 복사 (20261116a · 직원 화면에만 있는 창) — 주소는 화면에 안 보이고 버튼으로만 복사 */
        '<div class="pv-seg pv-copy" role="group" aria-label="링크 복사">' +
          '<button type="button" class="btn btn--sm pv-copy__b" data-pvcopy="parent" title="이 학생 학부모 링크 복사" aria-label="학부모 링크 복사">🔗<span class="pv-copy__t"> 학부모 링크 복사</span></button>' +
          '<button type="button" class="btn btn--sm pv-copy__b" data-pvcopy="student" title="이 학생 학생 링크(러닝노트) 복사" aria-label="학생 링크 복사">🔗<span class="pv-copy__t"> 학생 링크 복사</span></button>' +
        '</div>' +
        '<label class="chk-inline"><input type="checkbox" id="pvPhone"> 휴대폰 크기로 보기</label>' +
        '<button type="button" class="btn" id="pvClose">닫기</button>' +
      '</div>' +
      '<div class="pv-frame-wrap" id="pvWrap"><iframe class="pv-frame" id="pvFrame" title="러닝노트 미리보기"></iframe></div>';
    document.body.appendChild(o);
    /* 미리보기 안(iframe)에서 누른 Esc — 러닝노트 쪽에 열린 창이 없을 때만 미리보기를 닫는다 */
    o.querySelector('#pvFrame').addEventListener('load', function () {
      try {
        var fw = this.contentWindow, fd = fw && fw.document;
        if (!fd || fd._pvEsc) return;
        fd._pvEsc = true;
        fd.addEventListener('keydown', function (e) {
          if ((e.key === 'Escape' || e.key === 'Esc') && !e.defaultPrevented && !(fw.Layer && fw.Layer.count()) && Layer.isTop(o)) { e.preventDefault(); close(); }
        });
      } catch (err) { /* 다른 주소면 그대로 */ }
    });
    o.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pvset]');
      if (b) { cur.role = b.dataset.pvset; bridge.view = ''; bridge.arg = ''; load(); }
      var m = e.target.closest('[data-pvmode]');
      if (m) { cur.mode = m.dataset.pvmode; bridge.view = ''; bridge.arg = ''; load(); }
      if (e.target.id === 'pvClose') close();
      var cp = e.target.closest('[data-pvcopy]');
      if (cp) copyLink(cp);
      var nv = e.target.closest('#pvPrev, #pvNext');
      if (nv && cur.list) step(nv.id === 'pvNext' ? 1 : -1);
    });
    o.querySelector('#pvPhone').addEventListener('change', function (e) {
      cur.phone = e.target.checked;
      o.querySelector('#pvWrap').classList.toggle('is-phone', cur.phone);
    });
    return o;
  }

  /* [🔗 학부모 링크 복사] [🔗 학생 링크 복사] — 지금 보고 있는 학생의 실제 링크(학부모 /me/#학부모코드 · 학생 /me/#학생코드)
     있던 링크 그대로 · 없으면 명단의 [링크 만들기] · [학생 링크]와 같은 방식으로 만든 뒤 복사 · 재발급 · 무효화 없음 · 퇴원 학생은 막힘 */
  function copyLink(btn) {
    var s = student(), who = btn.dataset.pvcopy === 'student' ? 'student' : 'parent';
    if (!s || btn.disabled) return;
    var say = function (t, k) { if (window.UI && UI.toast) UI.toast(t, k); };
    if (Store.isGone && Store.isGone(s)) { say('퇴원한 학생이라 링크가 막혀 있습니다', 'bad'); return; }
    var mk = who === 'student' ? (window.UI && UI.ensureStudentLink) : (window.UI && UI.ensureParentLink);
    if (!mk) return;
    var sid = s.id, label = who === 'student' ? '학생' : '학부모';
    btn.disabled = true;
    Promise.resolve().then(function () { return mk(sid); }).then(function (code) {
      if (!code) throw new Error('링크를 만들지 못했습니다');
      /* /me/#코드/home — 「이 수업 레포트」 한 장이 아니라 홈부터 러닝노트 전체 (#코드 만이면 최근 레포트가 먼저 열림) */
      return UI.copyText(Store.hubUrl(code, 'home'));
    }).then(function () {
      var was = btn.innerHTML;
      btn.classList.add('is-done');
      btn.innerHTML = '✓ 복사됨';
      say(s.name + ' ' + label + ' 링크 복사됨', 'good');
      setTimeout(function () { btn.classList.remove('is-done'); btn.innerHTML = was; }, 1600);
    }).catch(function (err) {
      say('복사하지 못했습니다 — ' + ((err && err.message) || ''), 'bad');
    }).then(function () { btn.disabled = false; });
  }

  function step(d) {
    var i = cur.list.indexOf(cur.sid), j = i + d;
    if (j < 0 || j >= cur.list.length) return;
    cur.sid = cur.list[j];
    load();
  }
  function paintNav() {
    var o = build(), nav = o.querySelector('#pvNav');
    nav.hidden = !(cur.list && cur.list.length > 1);
    if (nav.hidden) return;
    var i = cur.list.indexOf(cur.sid), s = student();
    o.querySelector('#pvNavName').textContent = s ? s.name : '';
    o.querySelector('#pvNavCount').textContent = (i + 1) + '/' + cur.list.length;
    o.querySelector('#pvPrev').disabled = i <= 0;
    o.querySelector('#pvNext').disabled = i >= cur.list.length - 1;
  }
  function load() {
    var o = build(), s = student();
    paintNav();
    o.querySelector('#pvTitle').innerHTML = '미리보기 — 조교 화면 · <b>' + esc(s ? s.name : '') + '</b> 학생 · ' +
      (cur.role === 'student' ? '<span class="pv-tag pv-tag--student">학생 링크로 열었을 때</span>' : '<span class="pv-tag pv-tag--parent">학부모 링크로 열었을 때</span>');
    Array.prototype.forEach.call(o.querySelectorAll('[data-pvset]'), function (b) {
      b.classList.toggle('btn--primary', b.dataset.pvset === cur.role);
    });
    var dr = draftReport();
    Array.prototype.forEach.call(o.querySelectorAll('[data-pvmode]'), function (b) {
      b.classList.toggle('btn--primary', b.dataset.pvmode === (dr ? cur.mode : 'live'));
      if (b.dataset.pvmode === 'week') { b.disabled = !dr; b.title = dr ? '' : '작성 화면에서 이 학생 반의 주를 열면 볼 수 있습니다'; }
    });
    bridge.band = bandText(dr);
    o.querySelector('#pvFrame').src = '../me/index.html?preview=1&v=' + encodeURIComponent(CONFIG.version) + '&t=' + Date.now();
  }

  /* view · arg — 처음 열 화면 (주차 현황 [보기] = 'report', 그 주 시작일 · 학생 카드 [과제 상세 보기] = 'app') */
  /* opts.list — 넘겨 볼 학생 id 들 (◀ ▶) */
  function open(sid, role, view, arg, opts) {
    if (!sid) return;
    cur.list = opts && opts.list && opts.list.length ? opts.list.slice() : null;
    if (window.Writer && Writer.flush) Writer.flush();
    bridge.view = view || '';
    bridge.arg = arg || '';
    cur.sid = sid;
    cur.role = role === 'student' ? 'student' : 'parent';
    cur.mode = view && view !== 'app' ? 'live' : 'week';   /* 주차 현황 [보기] 처럼 볼 주를 정해 열면 공개된 화면 · [과제 상세 보기]는 그대로 */
    var o = build();
    Layer.show(o, { full: true, outside: false });
    document.body.classList.add('pv-open');
    load();
  }

  function shut() {
    var o = el();
    if (!o) return;
    o.querySelector('#pvFrame').src = 'about:blank';
    document.body.classList.remove('pv-open');
  }
  function close() {
    var o = el();
    if (!o) return;
    Layer.hide(o);
    shut();
  }

  /* 명단 · 레포트 발송 → 1 작성 · 레포트 발송 → 3 발송의 [학부모 화면] [학생 화면] · [과제 상세 보기](data-pv-view="app") 단추
     data-pv 가 parent · student 인 것만 (교재비 표의 체크 칸 data-pv="0" 같은 것은 건드리지 않는다) */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pv]');
    if (!b || (b.dataset.pv !== 'parent' && b.dataset.pv !== 'student')) return;
    e.preventDefault();
    e.stopPropagation();
    var holder = b.closest('[data-id]');
    open(b.dataset.sid || (holder && holder.dataset.id), b.dataset.pv, b.dataset.pvView || '');
  }, true);
  /* Esc 는 Layer 가 맨 앞 창만 닫는다 (뒤의 학생 카드는 그대로) · 화살표는 미리보기가 맨 앞일 때만 */
  document.addEventListener('keydown', function (e) {
    if (!el() || !Layer.isTop(el())) return;
    if (cur.list && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) step(e.key === 'ArrowRight' ? 1 : -1);
  });

  window.Preview = { open: open, close: close, state: function () { return { sid: cur.sid, list: cur.list, role: cur.role, view: bridge.view, arg: bridge.arg }; } };

})();

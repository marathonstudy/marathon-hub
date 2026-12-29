/* ============================================================
   weekly.js — 레포트 발송 → 1 작성 「반 공통」 안의 수업일 · 수업 영상 · 배부 자료/과제 파일 (migration-011)

   반과 주차(시작일)마다
     · 수업일      반마다 한 번 「수업 요일 · 첫 수업일」을 정하면 주차마다 저절로 계산 (assets/lesson.js)
                   휴강 · 보강은 [이번 수업만 바꾸기] — 그 수업 그 반만, 다음 수업부터는 원래 요일
     · 수업 영상    1차시 · 2차시 · 보강 (유튜브 링크 · 줌 녹화 공유 링크 · 20261229m). 보강은 반 전체 또는 고른 학생만
     · 자료 파일    끌어다 놓기로 여러 개. 파일 이름으로 자동 꼬리표 (20261228g · classify) —
                    ① 「선택과제 · 선택 과제」 → ☆ 선택 과제 ② 「과제」가 들어 있으면 → ★ 필수 과제(예: 과제집)
                    ③ 「교재」 → 📚 수업 ④ 그 밖 → 🎁 기타.
                    필수 · 선택은 학생에게 보여 주는 안내다 — 파일마다 분류 드롭다운으로 고른다 (눈에 띄게 · 20261029g)
                   올린 직후 분류를 보여 주고 바로 바꿀 수 있다.
   파일은 비공개 보관함(class-files)에만 올라간다. 학부모는 Edge Function(class-file)이 만든 2분짜리 주소로만 받는다.
   첫 페이지 그림 (migration-029 · filethumb.js · 20261029i) — PDF · JPG · PNG 를 올리면 브라우저가 가로 400px 안팎 그림을 만들어
     같은 폴더 「원래이름.thumb.jpg」로 올린다 (학생 화면 파일 카드 윗부분). 이미 올린 파일은 [미리보기 그림 만들기]로 한 번에.
     그림을 못 만들어도 파일은 그대로 올라간다. 파일을 지우면 그림도 같이 지운다.
   지우기: 직원 누구나 언제든 ([지난 파일 정리]). 지울 때마다 서버에 기록이 남는다.
   ============================================================ */

(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function sb() { return SB.client; }
  function toast(m, k) { UI.toast(m, k); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function isMissing(e) { return /does not exist|Could not find the|schema cache|relation .* does not exist/i.test((e && e.message) || ''); }
  var NEED_SQL = 'migration-011 SQL 을 먼저 실행해 주세요 (README 5-8).';
  var NEED_029 = '미리보기 그림은 migration-029 SQL 을 먼저 실행해 주세요 (README 5-26).';
  var NEED_234 = 'migration-234 SQL 을 먼저 실행해 주세요 (꼬리표 넷 · 설명 · 쪽수 · 표지 · 실물 자료)';

  var BUCKET = 'class-files';
  var MAX_BYTES = 20 * 1024 * 1024;
  var DAY_MS = 24 * 3600 * 1000;
  var MIME = {
    pdf: 'application/pdf', hwp: 'application/x-hwp', hwpx: 'application/vnd.hancom.hwpx',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png'
  };
  /* 꼬리표 넷 (20261227k · migration-234) — 예전 material(배부 자료)은 「기타」로 보이고, 고르면 새 꼬리표로 바뀐다 */
  var KINDS = [['book', '📚 수업(정규 교재)'], ['required', '★ 필수 과제'], ['optional', '☆ 선택 과제'], ['gift', '🎁 기타']];
  var KIND_LABEL = { book: '수업(정규 교재)', required: '필수 과제', optional: '선택 과제', gift: '기타', material: '기타(예전 배부 자료)' };
  /* 기본은 「수업 영상(전체)」 하나 (1 · 2차시가 한 영상). 차시별 영상이 따로 있는 주는 1 · 2차시 칸 (migration-012) */
  var PARTS = [['full', '수업 영상(전체)'], ['1', '1차시'], ['2', '2차시'], ['makeup', '보강']];
  var PART_LABEL = { full: '수업 영상(전체)', '1': '1차시', '2': '2차시', makeup: '보강' };
  function defaultTitle(part) { return part === 'full' ? '수업 영상' : (PART_LABEL[part] || '') + ' 영상'; }

  var st = {
    cls: '', week: '', key: '', loading: null, missing: false,
    videos: [], files: [], fresh: {}, openWho: {}, vswap: {}, me: { email: '', role: '' }, usage: null, busy: false, tmp: 0,
    thumbUrl: {}, thumbAt: {}, signing: false
  };

  /* ============================================================
     작은 도구
     ============================================================ */

  function extOf(name) { var m = /\.([A-Za-z0-9]+)$/.exec(name || ''); return m ? m[1].toLowerCase() : ''; }
  function baseName(name) { return String(name || '').normalize('NFC').replace(/\.[A-Za-z0-9]+$/, '').trim(); }

  /* 파일명 → 꼬리표 (20261227k — 「교재」면 수업, 그 밖은 기타 · 학생 화면에서 절대 필수로 잘못 보이지 않게) */
  function classify(name) {
    var n = String(name || '').normalize('NFC');
    if (/선택\s*과제/.test(n)) return 'optional';   /* ① 선택과제 · 선택 과제 */
    if (/과제/.test(n)) return 'required';          /* ② 「과제」가 들어 있으면 필수 (과제집 · 필수과제) */
    if (/교재/.test(n)) return 'book';              /* ③ 교재 → 수업 */
    return 'gift';
  }

  function sizeText(b) {
    b = Number(b) || 0;
    if (b >= 1048576) return (b / 1048576).toFixed(1) + 'MB';
    return Math.max(1, Math.round(b / 1024)) + 'KB';
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  /* 유튜브 주소만 받는다. http → https, 앞뒤 공백 정리 (자막 가져오기 summary.js 도 이것 — 유튜브만) */
  function normalizeYoutube(u) {
    var v = String(u || '').trim().replace(/^http:\/\//i, 'https://');
    if (!/^https:\/\//i.test(v) && /^(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(v)) v = 'https://' + v;
    return /^https:\/\/([a-z0-9-]+\.)?(youtube\.com|youtu\.be)\/[^\s<>"']+$/i.test(v) && v.length <= 300 ? v : '';
  }
  /* 줌 녹화 공유 링크 (https://*.zoom.us/rec/share/… · rec/play/… · 20261229m · migration-258 _vid_url_ok 와 같은 규칙) */
  function normalizeZoom(u) {
    var v = String(u || '').trim().replace(/^http:\/\//i, 'https://');
    if (!/^https:\/\//i.test(v) && /^([a-z0-9-]+\.)*zoom\.us\//i.test(v)) v = 'https://' + v;
    return /^https:\/\/([a-z0-9-]+\.)*zoom\.us\/rec\/(share|play)\/[^\s<>"']+$/i.test(v) && v.length <= 600 ? v : '';
  }
  /* 수업 영상 칸 — 유튜브 또는 줌 녹화 링크 */
  function normalizeVideo(u) { return normalizeYoutube(u) || normalizeZoom(u); }
  var VID_BAD = '유튜브 링크(youtube.com · youtu.be) 또는 줌 녹화 공유 링크(zoom.us/rec/share/…)만 넣을 수 있습니다';

  function classStudents(cls) {
    return Store.activeStudents().filter(function (s) { return (s.className || '') === cls; })
      .sort(function (a, b) { return (a.name || '').localeCompare(b.name || '', 'ko'); });
  }

  function isTeacher() { return !!st.me.role; }   /* 조교 · 선생님 같은 권한 (migration-017) */
  function canDelete(f) {
    if (isTeacher()) return true;
    return !!st.me.email && f.created_by === st.me.email && (Date.now() - new Date(f.created_at).getTime()) < DAY_MS;
  }

  /* ============================================================
     그리기 — write.js 의 renderCommon 이 부른다
     ============================================================ */

  function render(cls, week) {
    if (!$('#wkLessonSub')) return;
    var key = (cls || '') + '|' + (week || '');
    st.cls = cls || ''; st.week = week || '';
    renderLesson();
    if (window.HandoutAdmin) HandoutAdmin.render(st.cls, st.week);   /* 실물 자료 · 보관함 · 지난주 그대로 · 문의처 · 배부용 인쇄 (20261227k) */
    if (key !== st.key) {
      st.key = key;
      st.videos = []; st.files = []; st.fresh = {}; st.openWho = {};
      renderVideos(); renderFiles();
      load();
      /* 현강 묶음 한 줄 · 이 반만 · 관리자 경고 (hg.js · migration-239 · 20261228c) */
      if (window.Hg) Hg.load(st.cls, st.week);
    }
    /* AI 수업 요약 (summary.js · migration-012) */
    if (window.Summary) Summary.render(st.cls, st.week);
    /* 복습 노트 (reviewnote.js · migration-039 · 20261031l) — 과정이면 「§과정」 칸에 한 번 */
    if (window.RNote) RNote.render(st.cls, st.week);
    /* 복습테스트 (review.js · migration-013) — 과정이면 그 회차 첫 반 시험 목록이 기준 (다른 반에 맞춰진다 · 마감은 반마다 그 반 수업일) */
    if (window.Review) {
      if (isCourseKey()) {
        var c = Course.byKey(st.cls), ms = Course.membersAt(c, Course.roundOfWeek(c, st.week)).filter(function (m) { return m.date; });
        if (ms.length) Review.render(ms[0].cls, ms[0].week, { course: c, members: ms });
      } else Review.render(st.cls, st.week);
    }
  }

  function load() {
    var key = st.key, cls = st.cls, week = st.week;
    if (!cls || !week) { renderVideos(); renderFiles(); return Promise.resolve(); }
    var c = sb();
    st.loading = Promise.all([
      c.from('lesson_videos').select('*').eq('class_name', cls).eq('week_start', week).order('sort').order('created_at'),
      c.from('class_files').select('*').eq('class_name', cls).eq('week_start', week).order('created_at')
    ]).then(function (res) {
      if (key !== st.key) return;
      var err = res[0].error || res[1].error;
      st.missing = !!(err && isMissing(err));
      if (err && !st.missing) throw new Error(err.message);
      var keepNew = st.videos.filter(function (v) { return !v.id; });
      st.videos = (res[0].data || []).map(function (v) { return Object.assign({}, v); }).concat(keepNew);
      st.files = res[1].data || [];
      renderVideos(); renderFiles();
      if (window.Hg && Hg.member()) Hg.reload();
    }).catch(function (e) {
      toast('수업 영상 · 자료를 불러오지 못했습니다 — ' + e.message, 'bad');
    });
    return st.loading;
  }

  /* ============================================================
     수업일
     ============================================================ */

  function dowOptions(sel, withNone) {
    var order = [1, 2, 3, 4, 5, 6, 0];
    return (withNone ? '<option value="">정하지 않음</option>' : '') + order.map(function (d) {
      return '<option value="' + d + '"' + (String(sel) === String(d) ? ' selected' : '') + '>' + Lesson.DOW[d] + '요일</option>';
    }).join('');
  }

  /* 과정 칸(§과정)이 바뀌면 반마다 복사하도록 알린다 (course.js · 20261031a) */
  function changed() { window.dispatchEvent(new CustomEvent('jt:weekly-changed', { detail: { cls: st.cls, week: st.week } })); }
  function isCourseKey() { return !!(window.Course && Course.isKey(st.cls)); }

  function renderLesson() {
    var line = $('#wkLessonLine');
    /* 과정 — 반마다 그 회차 수업일 (반만 바꾸려면 그 반을 골라서) */
    if (isCourseKey()) {
      var c = Course.byKey(st.cls), no = Course.roundOfWeek(c, st.week);
      line.className = 'wk-line';
      line.textContent = Course.label(c, no) + ' — ' + Course.membersAt(c, no).map(function (m) {
        return Course.shortName(m.cls) + ' ' + (m.date ? Store.dateWithDow(m.date) : m.canceled ? '휴강' : '수업 요일 없음');
      }).join(' · ') + ' (한 반만 수업일을 바꾸려면 그 반을 골라서)';
      $('#btnWkSched').hidden = true; $('#btnWkWeek').hidden = true;
      $('#wkSchedEdit').hidden = true; $('#wkWeekEdit').hidden = true;
      return;
    }
    $('#btnWkSched').hidden = false;
    var sched = st.cls ? Store.schedOf(st.cls) : null;
    var L = st.cls ? Store.lessonOf(st.cls, st.week) : null;
    var ov = st.cls ? Store.classWeekOf(st.cls, st.week) : null;
    var text, cls = 'wk-line';
    if (!st.cls) text = '';
    else if (!sched) { text = '수업 요일을 아직 정하지 않았습니다 — 정해 두면 주차마다 수업일 · 과제 기간이 저절로 나옵니다'; cls += ' wk-line--none'; }
    else if (!L) text = '첫 수업일(' + Lesson.md(sched.first) + ') 전 주차입니다 — 레포트에는 예전처럼 기간만 나옵니다';
    else { text = Lesson.line(L); if (L.canceled) cls += ' wk-line--off'; }
    line.className = cls;
    line.textContent = text;
    if (ov) {
      var tag = document.createElement('span');
      tag.className = 'wk-tag';
      tag.textContent = '이 주만 바뀜';
      line.appendChild(tag);
    }
    $('#btnWkSched').textContent = sched ? '수업 요일 바꾸기' : '수업 요일 정하기';
    $('#btnWkSched').disabled = !st.cls;
    $('#btnWkWeek').hidden = !sched;
    if (!$('#wkSchedEdit').hidden && $('#wkSchedEdit').dataset.cls !== st.cls) $('#wkSchedEdit').hidden = true;
    if (!$('#wkWeekEdit').hidden && $('#wkWeekEdit').dataset.key !== st.key) $('#wkWeekEdit').hidden = true;
  }

  function openSched() {
    var box = $('#wkSchedEdit');
    if (!box.hidden) { box.hidden = true; return; }
    $('#wkWeekEdit').hidden = true;
    var s = Store.schedOf(st.cls) || { dow: '', extra: [], first: '' };
    box.dataset.cls = st.cls;
    box.innerHTML =
      '<div class="wk-edit">' +
        '<label class="field"><span class="field__label">기준 요일 (레포트 수업일)</span>' +
          '<select class="input" id="wkDow">' + dowOptions(s.dow, true) + '</select></label>' +
        '<div class="field"><span class="field__label">추가 요일 (주 2회 반만)</span><div class="wk-dows" id="wkExtra">' +
          [1, 2, 3, 4, 5, 6, 0].map(function (d) {
            return '<label class="chk-inline"><input type="checkbox" value="' + d + '"' +
                   ((s.extra || []).indexOf(d) !== -1 ? ' checked' : '') + '> ' + Lesson.DOW[d] + '</label>';
          }).join('') + '</div></div>' +
        '<label class="field"><span class="field__label">첫 수업일</span>' +
          '<input class="input" type="date" id="wkFirst" value="' + esc(s.first || '') + '"></label>' +
        '<p class="panel__hint" id="wkSchedHint">이 반이 처음 수업한 날을 고르세요. 그 요일이 매주 수업 요일이 됩니다.</p>' +
        '<div class="wk-edit__btns"><button class="btn btn--sm btn--primary" type="button" id="btnWkSchedSave">저장</button>' +
        '<button class="btn btn--sm btn--ghost" type="button" id="btnWkSchedCancel">취소</button></div>' +
      '</div>';
    box.hidden = false;
  }

  function saveSched() {
    var dowV = $('#wkDow').value;
    var dow = dowV === '' ? null : Number(dowV);
    var extra = Array.prototype.map.call(document.querySelectorAll('#wkExtra input:checked'), function (i) { return Number(i.value); })
      .filter(function (d) { return d !== dow; });
    var first = $('#wkFirst').value || '';
    if (dow === null && (extra.length || first)) { toast('기준 요일을 먼저 골라 주세요', 'bad'); return; }
    if (first && dow !== null && Lesson.dowOf(first) !== dow && extra.indexOf(Lesson.dowOf(first)) === -1) {
      toast('첫 수업일(' + Lesson.md(first) + ')이 고른 수업 요일이 아닙니다 — 다시 골라 주세요', 'bad'); return;
    }
    var btn = $('#btnWkSchedSave'); btn.disabled = true;
    Store.setSchedule(st.cls, dow, extra, first).then(function () {
      $('#wkSchedEdit').hidden = true;
      toast(st.cls + ' 수업 요일을 저장했습니다', 'good');
    }).catch(function (e) { btn.disabled = false; toast(e.message, 'bad'); });
  }

  function openWeek() {
    var box = $('#wkWeekEdit');
    if (!box.hidden) { box.hidden = true; return; }
    $('#wkSchedEdit').hidden = true;
    var ov = Store.classWeekOf(st.cls, st.week);
    var L = Store.lessonOf(st.cls, st.week);
    var end = Lesson.addDays(st.week, 6);
    box.dataset.key = st.key;
    box.innerHTML =
      '<div class="wk-edit">' +
        '<p class="panel__hint">' + esc(st.cls) + ' · ' + (L && L.date ? Lesson.md(L.date) + ' 수업' : Lesson.md(st.week, false) + '~' + Lesson.md(end, false)) + ' 한 번만 바꿉니다. 다음 수업부터는 원래 요일로 계산합니다.</p>' +
        '<label class="chk-inline"><input type="radio" name="wkOv" value="move"' + (!ov || !ov.canceled ? ' checked' : '') + '> 수업일을 다른 날로</label>' +
        '<input class="input wk-ovdate" type="date" id="wkOvDate" value="' + esc((ov && ov.lesson_date) || (L && L.date) || '') + '">' +
        '<label class="chk-inline"><input type="radio" name="wkOv" value="cancel"' + (ov && ov.canceled ? ' checked' : '') + '> 휴강</label>' +
        '<label class="field"><span class="field__label">메모 (러닝노트에 같이 보입니다 · 선택)</span>' +
          '<input class="input" type="text" id="wkOvNote" maxlength="100" placeholder="예) 학교 시험으로 토요일 보강" value="' + esc((ov && ov.note) || '') + '"></label>' +
        '<div class="wk-edit__btns"><button class="btn btn--sm btn--primary" type="button" id="btnWkWeekSave">저장</button>' +
        (ov ? '<button class="btn btn--sm" type="button" id="btnWkWeekReset">원래 요일로</button>' : '') +
        '<button class="btn btn--sm btn--ghost" type="button" id="btnWkWeekCancel">취소</button></div>' +
      '</div>';
    box.hidden = false;
  }

  function saveWeek(reset) {
    var row = null;
    if (!reset) {
      var cancel = (document.querySelector('input[name="wkOv"]:checked') || {}).value === 'cancel';
      var date = $('#wkOvDate').value;
      if (!cancel && !date) { toast('바꿀 수업일을 골라 주세요', 'bad'); return; }
      row = { canceled: cancel, lesson_date: cancel ? null : date, note: $('#wkOvNote').value.trim() };
    }
    Store.setClassWeek(st.cls, st.week, row).then(function () {
      $('#wkWeekEdit').hidden = true;
      toast(reset ? '원래 요일로 되돌렸습니다' : '이번 수업일을 바꿨습니다', 'good');
    }).catch(function (e) { toast(e.message, 'bad'); });
  }

  /* ============================================================
     수업 영상
     ============================================================ */

  function renderVideos() {
    setTimeout(function () { window.dispatchEvent(new CustomEvent('jt:videos-changed')); }, 0);
    var host = $('#wkVideos');
    if (!host) return;
    /* [🔗 영상 연결하기] — 다른 반에 넣은 영상 · 같은 수업 영상에서 고르기 (vidlink.js · 20261107a) */
    var lk = $('#btnWkLinkVideo');
    if (lk) {
      lk.hidden = !st.cls || !st.week || st.missing || !window.VidLink;
      lk.dataset.vidlinkCls = st.cls; lk.dataset.vidlinkWeek = st.week;
    }
    if (st.missing) { host.innerHTML = '<p class="panel__hint">' + NEED_SQL + '</p>'; return; }
    if (!st.videos.length) {
      host.innerHTML = '<p class="panel__hint wk-novid">아직 없습니다. [+ 영상 추가]로 유튜브 링크나 줌 녹화 공유 링크를 넣으면 러닝노트 · 반 공지에 버튼으로 나갑니다.' +
        (st.cls && st.week && window.VidLink ? ' <button type="button" class="tdc-novid wk-novid__btn" data-vidlink-cls="' + esc(st.cls) + '" data-vidlink-week="' + esc(st.week) + '">영상 없음 · 연결하기</button>' : '') + '</p>';
      return;
    }
    var studs = classStudents(st.cls);
    host.innerHTML = st.videos.map(function (v) {
      var key = v.id || v.tmp;
      var who = v.student_ids || [];
      var whoText = who.length ? who.length + '명만' : '반 전체';
      /* 과정에서 복사된 영상은 과정 화면에서만 고치고 지운다 (20261031a) */
      if (v.course_src) {
        return '<div class="wk-video is-course" data-v="' + esc(key) + '"><div class="wk-video__row wk-video__row--course">' +
          '<span class="wk-tag wk-tag--course">과정 공통</span><span class="wk-video__ro">' + esc((PARTS.find(function (p) { return p[0] === v.part; }) || ['', ''])[1] + ' · ' + (v.title || defaultTitle(v.part))) + '</span>' +
          '<span class="muted-note">과정 화면에서 고칩니다</span></div></div>';
      }
      return '<div class="wk-video" data-v="' + esc(key) + '">' +
        '<div class="wk-video__row">' +
          '<select class="input wk-video__part" data-wk="part" aria-label="차시">' + PARTS.map(function (p) {
            return '<option value="' + p[0] + '"' + (v.part === p[0] ? ' selected' : '') + '>' + p[1] + '</option>';
          }).join('') + '</select>' +
          '<input class="input wk-video__title" data-wk="title" maxlength="100" placeholder="제목 (비우면 \'' + defaultTitle(v.part) + '\')" value="' + esc(v.title || '') + '">' +
          '<input class="input wk-video__url" data-wk="url" inputmode="url" placeholder="유튜브 · 줌 녹화 링크" value="' + esc(v.url || '') + '"' + (v.id && !st.vswap[key] ? ' readonly title="링크를 바꾸려면 [바꾸기]"' : '') + '>' +
          (v.part === 'makeup' ? '<button class="btn btn--sm" type="button" data-wk-act="who">' + whoText + '</button>'
            : v.id ? swapBtn(key) : '<span></span>') +
          '<button class="btn btn--sm btn--ghost" type="button" data-wk-act="vdel" aria-label="영상 지우기">×</button>' +
        '</div>' +
        (v.id && v.part === 'makeup' ? '<div class="wk-vsw">' + swapBtn(key) + '</div>' : '') +
        (v.id && st.vswap[key] ? '<p class="wk-vsw__hint" role="note">새 유튜브 · 줌 녹화 링크를 넣으면 — ' + esc(swapWhere(v)) + '</p>' : '') +
        (window.Hg && v.id ? Hg.videoLine(v) : '') +
        (v.part === 'makeup' && st.openWho[key]
          ? '<div class="wk-who"><span class="panel__hint">아무도 안 고르면 반 전체에 보입니다. 고르면 그 학생 개인 링크에만 보입니다.</span><div class="wk-who__list">' +
              studs.map(function (s) {
                return '<label class="chk-inline"><input type="checkbox" data-wk="who" value="' + esc(s.id) + '"' +
                       (who.indexOf(s.id) !== -1 ? ' checked' : '') + '> ' + Profile.nameHtml(s, { narrow: true }) + '</label>';
              }).join('') + '</div></div>'
          : '') +
        '<div class="wk-err" data-err>' + (v._err ? esc(v._err) : (!v.id ? '<span class="panel__hint">링크를 넣으면 저장됩니다</span>' : '')) + '</div>' +
      '</div>';
    }).join('');
  }

  /* [바꾸기] — 이미 있는 영상 카드의 링크만 새 유튜브 링크로 (20261228n) · 공통 카드면 묶음 모든 반 · 이 반만 카드면 이 반만 (서버 트리거가 나눔) */
  function swapBtn(key) { return '<button class="btn btn--sm wk-vsw__btn" type="button" data-wk-act="vswap">' + (st.vswap[key] ? '그만' : '바꾸기') + '</button>'; }
  function hgOn() { return !!(window.Hg && Hg.member && Hg.member()); }
  function swapWhere(v) {
    if (!hgOn() || !v.hg_key) return '이 반 이 영상만 바뀝니다';
    return v.hg_local ? '✂ ' + st.cls + '만 바뀝니다' : '🔗 ' + (Hg.allLabel ? Hg.allLabel() : '묶음') + ' — 모든 반이 바뀝니다';
  }

  function videoOf(el) {
    var box = el.closest('[data-v]');
    if (!box) return null;
    var k = box.dataset.v;
    return st.videos.find(function (v) { return (v.id || v.tmp) === k; }) || null;
  }

  function addVideo() {
    if (!st.cls) return;
    if (st.missing) { toast(NEED_SQL, 'bad'); return; }
    var parts = st.videos.map(function (v) { return v.part; });
    var part = !parts.length ? 'full'
      : parts.indexOf('full') !== -1 ? 'makeup'
      : parts.indexOf('1') !== -1 && parts.indexOf('2') === -1 ? '2' : 'makeup';
    st.videos.push({ tmp: 't' + (++st.tmp), part: part, title: '', url: '', student_ids: [] });
    renderVideos();
    var rows = document.querySelectorAll('#wkVideos .wk-video__url');
    if (rows.length) rows[rows.length - 1].focus();
  }

  /* 저장 뒤 그 줄만 고친다 — 다음 칸으로 옮겨 가던 커서를 잃지 않게 */
  function refreshRow(oldKey, v) {
    var box = document.querySelector('#wkVideos [data-v="' + oldKey + '"]');
    if (!box) { renderVideos(); return; }
    box.dataset.v = v.id || v.tmp;
    var err = box.querySelector('[data-err]');
    if (err) err.innerHTML = v._err ? esc(v._err) : (!v.id ? '<span class="panel__hint">링크를 넣으면 저장됩니다</span>' : '');
    var url = box.querySelector('[data-wk="url"]');
    if (url && document.activeElement !== url && url.value !== v.url) url.value = v.url;
    var who = box.querySelector('[data-wk-act="who"]');
    if (who) who.textContent = (v.student_ids || []).length ? v.student_ids.length + '명만' : '반 전체';
  }

  function saveVideo(v) {
    /* 저장 중에 또 고치면 끝난 뒤 한 번 더 (새 줄이 두 번 들어가지 않게) */
    if (v._saving) { v._again = true; return Promise.resolve(); }
    var oldKey = v.id || v.tmp;
    var url = normalizeVideo(v.url);
    if (!url) {
      v._err = v.url ? VID_BAD : '';
      refreshRow(oldKey, v);
      return Promise.resolve();
    }
    v.url = url; v._err = '';
    var body = { class_name: st.cls, week_start: st.week, part: v.part, title: (v.title || '').trim(), url: url,
                 student_ids: v.part === 'makeup' ? (v.student_ids || []) : [],
                 sort: st.videos.indexOf(v) };
    var key = st.key, wasNew = !v.id, swapped = !!(v.id && st.vswap[oldKey] && v._origUrl && v._origUrl !== url);
    v._saving = true;
    /* 새로 넣기 — 4반 공통 / 이 반만 고른 대로 · 같은 회차에 같은 영상이 있으면 한 줄만 묻기 (migration-246) */
    var local = window.Hg && Hg.scopeLocal ? Hg.scopeLocal() === true : false;
    var pre = !wasNew || v._dupOk || v.part === 'makeup' || !window.Hg || !Hg.dupFind ? Promise.resolve(true)
      : Hg.dupFind(st.cls, st.week, local, [{ t: 'video', url: url }]).then(function (h) {
          if (!h[0]) return true;
          return Hg.dupAsk(h[0], body.title || defaultTitle(v.part)).then(function (y) { if (y) v._dupOk = true; return y; });
        });
    var p = pre.then(function (go) {
      if (!go) return { skipped: true };
      if (wasNew) Object.assign(body, hgScope(), v._dupOk ? { dup_ok: true } : {});
      return v.id
        ? sb().from('lesson_videos').update(body).eq('id', v.id).select()
        : sb().from('lesson_videos').insert(body).select();
    });
    return p.then(function (r) {
      if (r && r.skipped) {
        v._saving = false; v._again = false;
        if (key === st.key) { st.videos = st.videos.filter(function (x) { return x !== v; }); renderVideos(); }
        toast('넣지 않았습니다 — 이미 있는 영상이에요');
        return;
      }
      v._saving = false;
      if (r.error) throw new Error(isMissing(r.error) ? NEED_SQL : r.error.message);
      if (key !== st.key) return;
      var row = r.data && r.data[0];
      if (row) {
        var tmp = v.tmp;
        Object.assign(v, row);
        if (tmp && st.openWho[tmp]) { st.openWho[row.id] = true; delete st.openWho[tmp]; }
        delete v.tmp;
      }
      refreshRow(oldKey, v);
      if (v._again) { v._again = false; return saveVideo(v); }
      if (swapped) { delete st.vswap[oldKey]; delete st.vswap[v.id]; delete v._origUrl; renderVideos(); toast('영상을 바꿨습니다 — ' + swapWhere(v).replace(/^[🔗✂] /, ''), 'good'); changed(); return; }
      toast('수업 영상을 저장했습니다', 'good');
      changed();
      if (wasNew && !body.student_ids.length) askVideoNotify();       /* 반 전체 영상을 새로 넣었을 때 (20261101o) */
    }).catch(function (e) {
      v._saving = false; v._again = false; v._err = '저장하지 못했습니다 — ' + e.message; refreshRow(oldKey, v);
    });
  }

  function onVideoChange(e) {
    var el = e.target, v = videoOf(el);
    if (!v || !el.dataset.wk) return;
    if (el.dataset.wk === 'part') {
      v.part = el.value;
      if (v.part !== 'makeup') v.student_ids = [];
      renderVideos();
    } else if (el.dataset.wk === 'title') v.title = el.value;
    else if (el.dataset.wk === 'url') { if (v.id && !st.vswap[v.id]) { el.value = v.url; return; } v.url = el.value; }
    else if (el.dataset.wk === 'who') {
      var ids = v.student_ids ? v.student_ids.slice() : [];
      var i = ids.indexOf(el.value);
      if (el.checked && i === -1) ids.push(el.value);
      if (!el.checked && i !== -1) ids.splice(i, 1);
      v.student_ids = ids;
    }
    saveVideo(v);
  }

  function onVideoClick(e) {
    var hv = e.target.closest('[data-hg-video]');
    if (hv && window.Hg) { var vv = videoOf(hv); if (vv && vv.id) Hg.videoAct(vv, hv.dataset.hgVideo); return; }
    var b = e.target.closest('[data-wk-act]');
    if (!b) return;
    var v = videoOf(b);
    if (!v) return;
    if (b.dataset.wkAct === 'vswap') {
      var sk = v.id || v.tmp;
      if (st.vswap[sk]) { delete st.vswap[sk]; if (v._origUrl) { v.url = v._origUrl; delete v._origUrl; } }
      else { st.vswap[sk] = true; v._origUrl = v.url; }
      renderVideos();
      var ui = st.vswap[sk] && document.querySelector('#wkVideos [data-v="' + sk + '"] [data-wk="url"]');
      if (ui) { ui.focus(); ui.select(); }
      return;
    }
    if (b.dataset.wkAct === 'who') {
      var k = v.id || v.tmp;
      st.openWho[k] = !st.openWho[k];
      renderVideos();
      return;
    }
    if (b.dataset.wkAct === 'vdel') {
      var drop = function () { st.videos = st.videos.filter(function (x) { return x !== v; }); renderVideos(); };
      if (!v.id) { drop(); return; }
      UI.confirmAsk('영상 지우기', (PART_LABEL[v.part] || '') + ' 영상 링크를 지웁니다. 러닝노트에서도 사라집니다.', '지우기').then(function (yes) {
        if (!yes) return;
        sb().from('lesson_videos').delete().eq('id', v.id).then(function (r) {
          if (r.error) { toast(r.error.message, 'bad'); return; }
          drop();
          toast('영상을 지웠습니다');
          changed();
        });
      });
    }
  }

  /* ============================================================
     자료 파일
     ============================================================ */

  /* 자료 한 칸 (20261227k · migration-234) — 표지 · 꼬리표(수업 · 필수 · 선택 · 기타) · 이름 · 설명 · 쪽수 · 열기 · 삭제
     순서는 학생 화면과 같게 — 📚 수업 → ✏️ 과제(필수 → 선택) → 🎁 기타, 묶음 안은 넣은 순서 */
  var KORDER = { book: 0, required: 1, optional: 2, gift: 3, material: 3 };
  function kindKey(f) { var k = f && f.kind; return k === 'book' || k === 'required' || k === 'optional' ? k : 'gift'; }
  function sortedFiles() {
    return st.files.slice().sort(function (a, b) {
      return (KORDER[kindKey(a)] - KORDER[kindKey(b)]) || String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
        ((a.sort || 0) - (b.sort || 0)) || String(a.name).localeCompare(String(b.name), 'ko');
    });
  }
  function coverOf(f) { return f.cover || (f.thumb_path && st.thumbUrl[f.thumb_path]) || ''; }
  var KIND_ICON = { book: '▣', required: '★', optional: '☆', gift: '🎁' };
  function renderFiles() {
    var host = $('#wkFiles');
    if (!host) return;
    $('#btnWkCleanup').hidden = !isTeacher();
    if (st.missing) { host.innerHTML = '<p class="panel__hint">' + NEED_SQL + '</p>'; return; }
    if (!st.files.length) { host.innerHTML = '<p class="panel__hint">이 주차에 올린 자료가 없습니다. 파일을 올리거나 [+ 실물 자료 더하기] · [📂 보관함에서 꺼내기] · [⏮ 지난주 그대로 불러오기]</p>'; return; }
    host.innerHTML = sortedFiles().map(function (f) {
      var fresh = st.fresh[f.id], k = kindKey(f), lock = f.course_src ? ' disabled' : '', file = !!f.path, cv = coverOf(f);
      return '<div class="wk-file wk-file2 wk-k--' + k + (fresh ? ' is-fresh' : '') + '" data-f="' + esc(f.id) + '">' +
        '<div class="wk-cv">' + (cv ? '<img src="' + esc(cv) + '" alt="표지">' : '<span class="wk-cv__none" aria-hidden="true">' + KIND_ICON[k] + '</span>') +
          (f.course_src ? '' : '<label class="btn btn--sm btn--ghost wk-cv__btn">사진으로 바꾸기<input type="file" data-wk="cvfile" accept="image/jpeg,image/png,.pdf" hidden></label>' +
            (f.cover ? '<button type="button" class="btn btn--sm btn--ghost wk-cv__btn" data-wk-act="nocover">표지 빼기</button>' : '')) + '</div>' +
        '<div class="wk-fb">' +
          '<div class="wk-fb__row">' +
            '<span class="wk-file__ext' + (file ? '' : ' wk-file__ext--real') + '">' + (file ? esc(String(f.ext).toUpperCase()) : '실물') + '</span>' +
            '<select class="input wk-file__kind wk-kind--' + esc(k) + '" data-wk="kind" aria-label="꼬리표" title="학생 화면 묶음 — 📚 수업 · ✏️ 과제(필수 · 선택) · 🎁 기타"' + lock + '>' +
              (f.kind === 'material' ? '<option value="material" selected>🎁 기타 (예전 배부 자료)</option>' : '') +
              KINDS.map(function (o) { return '<option value="' + o[0] + '"' + (f.kind === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
            '<input class="input wk-file__name" data-wk="fname" maxlength="120" value="' + esc(f.name) + '" aria-label="자료 이름"' + lock + '>' +
          '</div>' +
          '<div class="wk-fb__row">' +
            '<input class="input wk-file__desc" data-wk="descr" maxlength="300" value="' + esc(f.descr || '') + '" placeholder="설명 (예: 날짜에 맞춰 하루 한 지문 풀고 앱에 인증)" aria-label="설명"' + lock + '>' +
            (k === 'gift' ? '' : '<input class="input wk-file__pages" data-wk="pages" maxlength="60" value="' + esc(f.pages || '') + '" placeholder="쪽수 (예: 21 ~ 75쪽)" aria-label="쪽수"' + lock + '>') +
          '</div>' +
          '<div class="wk-fb__row wk-fb__acts">' +
            '<span class="wk-file__size num">' + (file ? sizeText(f.bytes) + (f.thumb_path ? ' · <span class="wk-file__th" title="PDF 첫 장 그림이 표지로 보입니다">🖼 첫 장</span>' : '') : '파일 없음 · 실물로 나눠 준 자료') + '</span>' +
            (file ? '<button class="btn btn--sm btn--ghost" type="button" data-wk-act="fget">열기</button>' : '') +
            /* 실물 카드에 파일 붙이기 · [파일 빼기] (20261228e · migration-241) — 카드에 끌어다 놓아도 됨 */
            (f.course_src || !file ? '' : '<label class="btn btn--sm wk-attach" title="이 카드의 파일만 새 파일로 바꿉니다 · 꼬리표 · 이름 · 설명 · 표지 그대로 · 카드에 끌어다 놓아도 됩니다">파일 바꾸기<input type="file" data-wk="swap" hidden accept=".pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xlsx,.jpg,.jpeg,.png"></label>') +
            (f.course_src ? '' : file ? '<button class="btn btn--sm btn--ghost" type="button" data-wk-act="detach" title="파일을 빼고 실물로 되돌립니다 · 파일은 보관함에 남습니다">파일 빼기</button>'
              : '<label class="btn btn--sm wk-attach" title="PDF · HWP · PPT 등 자료 파일을 붙입니다 · 카드에 끌어다 놓아도 됩니다">📎 파일 붙이기<input type="file" data-wk="attach" hidden accept=".pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xlsx,.jpg,.jpeg,.png"></label>') +
            /* 20261228b · migration-238 — 올린 파일은 무조건 학생 · 학부모가 받기 (안 주려면 파일 없이 실물로만) · 공개 켜기/끄기 칸 없앰 */
            (f.course_src ? '<span class="wk-tag wk-tag--course" title="과정 화면에서 고치고 지웁니다">과정 공통</span>'
              : canDelete(f) ? '<button class="btn btn--sm btn--ghost" type="button" data-wk-act="fdel" aria-label="자료 지우기">삭제</button>' : '') +
            (fresh ? '<span class="wk-tag">방금 올림 · 자동 꼬리표: ' + esc(KIND_LABEL[fresh] || '기타') + '</span>' : '') +
          '</div>' +
          (window.Hg ? Hg.fileLine(f) : '') +
        '</div>' +
      '</div>';
    }).join('');
    signThumbs();
  }
  /* PDF 첫 장 그림 — 코치룸에서 보는 표지(10분 서명 주소 · 9분 기억) */
  function signThumbs() {
    var now = Date.now();
    var need = st.files.filter(function (f) { return f.thumb_path && !f.cover && !(st.thumbUrl[f.thumb_path] && now - (st.thumbAt[f.thumb_path] || 0) < 540000); })
      .map(function (f) { return f.thumb_path; });
    if (!need.length || st.signing) return;
    var stg = sb().storage.from(BUCKET);
    if (!stg.createSignedUrls) return;
    st.signing = true;
    Promise.resolve(stg.createSignedUrls(need, 600)).then(function (r) {
      st.signing = false;
      ((r && r.data) || []).forEach(function (x) { if (x && x.path && x.signedUrl) { st.thumbUrl[x.path] = x.signedUrl; st.thumbAt[x.path] = Date.now(); } });
      if (((r && r.data) || []).length) renderFiles();
    }, function () { st.signing = false; });
  }

  function fileOf(el) {
    var box = el.closest('[data-f]');
    return box ? st.files.find(function (f) { return f.id === box.dataset.f; }) || null : null;
  }

  function loadUsage() {
    var host = $('#wkUsage');
    if (!host) return Promise.resolve();
    return sb().rpc('storage_usage').then(function (r) {
      if (r.error) { host.innerHTML = ''; return; }
      var u = st.usage = r.data || {};
      var limit = u.limit || 107374182400;   /* 한도는 서버 storage_usage().limit(app_settings storage_limit_bytes · migration-224) */
      var pct = Math.min(100, Math.round((u.bytes || 0) / limit * 1000) / 10);
      var gb = function (b) { b = b || 0; return b >= 1073741824 ? (b / 1073741824).toFixed(2) + 'GB' : (b / 1048576).toFixed(1) + 'MB'; };
      host.innerHTML = '<div class="ph-usage wk-usage"><div class="ph-usage__text">저장 공간 <b>' + gb(limit) + ' 중 ' + gb(u.bytes || 0) +
        ' (' + pct + '%)</b> 사용 <span class="muted-note">· 자료 파일 ' + (u.files || 0) + '개 ' + gb(u.file_bytes || 0) +
        (u.thumb_bytes != null ? ' · 미리보기 그림 ' + (u.thumbs || 0) + '개 ' + gb(u.thumb_bytes || 0) : '') +
        ' · 필기 사진 ' + (u.photos || 0) + '장 ' + gb(u.photo_bytes || 0) +
        (u.review_bytes != null ? ' · 시험지 사진 ' + (u.reviews || 0) + '장 ' + gb(u.review_bytes || 0) : '') + ' · Pro 100GB 기준</span></div>' +
        '<div class="progress__bar"><div class="progress__fill ph-usage__fill' + (pct >= 80 ? ' is-warn' : '') + '" style="width:' + pct + '%"></div></div>' +
        (pct >= 80 ? '<p class="wk-warn">⚠️ 저장 공간이 80%를 넘었습니다. [지난 파일 정리]로 지난 학기 파일을 지워 주세요. 가득 차면 사진 · 파일을 더 올릴 수 없습니다.</p>' : '') +
        '</div>';
    });
  }

  function uploadFiles(fileList) {
    if (!st.cls || !st.week) { toast('반과 주차를 먼저 골라 주세요', 'bad'); return; }
    if (st.missing) { toast(NEED_SQL, 'bad'); return; }
    if (st.busy) { toast('올리는 중입니다. 끝난 뒤 다시 해 주세요', 'bad'); return; }
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var ok = [], bad = [];
    files.forEach(function (f) {
      var ext = extOf(f.name);
      if (!MIME[ext]) bad.push(f.name + ' — 올릴 수 없는 형식');
      else if (!f.size) bad.push(f.name + ' — 빈 파일');
      else if (f.size > MAX_BYTES) bad.push(f.name + ' — 20MB 초과 (' + sizeText(f.size) + ')');
      else if (!baseName(f.name)) bad.push(f.name + ' — 이름이 없음');
      else ok.push(f);
    });
    var total = ok.reduce(function (n, f) { return n + f.size; }, 0);
    if (st.usage && st.usage.limit && (st.usage.bytes || 0) + total > st.usage.limit) {
      toast('저장 공간이 모자랍니다. 지난 파일을 정리한 뒤 다시 올려 주세요', 'bad');
      return;
    }
    var note = $('#wkUploadNote');
    if (!ok.length) { note.innerHTML = '<div class="wk-err">' + bad.map(esc).join('<br>') + '</div>'; return; }

    st.busy = true;
    var cls = st.cls, week = st.week, key = st.key, all = ok, skipped = [];
    /* 같은 회차에 같은 이름 + 꼬리표 자료가 있으면 그 파일만 한 줄로 묻기 · 나머지는 그대로 넣음 (20261228n · migration-246) */
    var hgLocal = window.Hg && Hg.scopeLocal ? Hg.scopeLocal() === true : false;
    var pre = !window.Hg || !Hg.dupFind ? Promise.resolve(all)
      : Hg.dupFind(cls, week, hgLocal, all.map(function (f) { return { t: 'file', name: baseName(f.name).slice(0, 120), kind: classify(f.name) }; })).then(function (hits) {
          var keep = [];
          return hits.reduce(function (p, h, i) {
            return p.then(function () {
              if (!h) { keep.push(all[i]); return; }
              return Hg.dupAsk(h, baseName(all[i].name)).then(function (y) { if (y) keep.push(all[i]); else skipped.push(baseName(all[i].name)); });
            });
          }, Promise.resolve()).then(function () { return keep; });
        });
    pre.then(function (list) {
      ok = list;
      if (!ok.length) { st.busy = false; note.innerHTML = '<p class="panel__hint">넣지 않았습니다 — 이미 있는 자료 ' + skipped.length + '개</p>'; return; }
      runUpload();
    }, function () { st.busy = false; });
    function runUpload() {
    var done = 0, fails = bad.slice(), freshNow = {}, thumbQ = [];
    note.innerHTML = '<p class="panel__hint">올리는 중… 0 / ' + ok.length + '</p>';
    var chain = Promise.resolve();
    ok.forEach(function (f) {
      chain = chain.then(function () {
        var ext = extOf(f.name);
        var path = week + '/' + uuid() + '.' + ext;
        var kind = classify(f.name);
        return sb().storage.from(BUCKET).upload(path, f, { contentType: MIME[ext], upsert: false }).then(function (up) {
          if (up.error) throw new Error(/bucket not found/i.test(up.error.message) ? NEED_SQL : up.error.message);
          return sb().from('class_files').insert(Object.assign({
            class_name: cls, week_start: week, kind: kind, name: baseName(f.name).slice(0, 120),
            orig_name: f.name.normalize('NFC').slice(0, 200), ext: ext, mime: MIME[ext], bytes: f.size, path: path
          }, hgScope())).select().then(function (r) {
            if (r.error) {
              /* 기록을 못 남겼으면 올린 파일도 지운다 */
              return sb().storage.from(BUCKET).remove([path]).then(function () { throw new Error(isMissing(r.error) ? NEED_SQL : r.error.message); });
            }
            var row = r.data && r.data[0];
            if (row) { freshNow[row.id] = kind; if (key === st.key) st.files.push(row); }
            /* 첫 페이지 그림 — 못 만들어도 파일은 그대로 */
            if (row && window.FileThumb && FileThumb.can(ext)) thumbQ.push({ row: row, blob: f });     /* 다 올린 뒤에 따로 만든다 */
          });
        }).then(function () {
          done++;
        }, function (e) {
          fails.push(f.name + ' — ' + e.message);
        }).then(function () {
          note.innerHTML = '<p class="panel__hint">올리는 중… ' + (done + fails.length - bad.length) + ' / ' + ok.length + '</p>';
        });
      });
    });
    chain.then(function () {
      st.busy = false;
      if (key === st.key) Object.assign(st.fresh, freshNow);
      if (done) changed();
      var counts = { book: 0, required: 0, optional: 0, gift: 0 };
      Object.keys(freshNow).forEach(function (id) { counts[freshNow[id]] = (counts[freshNow[id]] || 0) + 1; });
      note.innerHTML =
        (done ? '<p class="wk-done">✅ ' + done + '개를 올렸습니다 — 수업 ' + counts.book + ' · 필수 과제 ' + counts.required +
                ' · 선택 과제 ' + counts.optional + ' · 기타 ' + counts.gift + '. 꼬리표는 파일 이름으로 정했습니다(선택과제 → 선택 · 「과제」 → 필수 · 교재 → 수업 · 그 밖 → 기타). 틀린 자료는 아래에서 바로 바꾸고, 설명 · 쪽수를 적어 주세요.</p>' : '') +
        (fails.length ? '<div class="wk-err">올리지 못한 파일<br>' + fails.map(esc).join('<br>') + '</div>' : '') +
        (skipped.length ? '<p class="panel__hint">이미 있어서 넣지 않음 — ' + skipped.map(esc).join(', ') + '</p>' : '');
      renderFiles();
      loadUsage();
      if (done) toast(done + '개 파일을 올렸습니다', 'good');
      /* 첫 페이지 그림 — 파일을 다 올린 뒤 하나씩 (못 만들어도 파일은 그대로) · 끝나면 목록 · 저장 공간을 다시 */
      if (thumbQ.length) {
        thumbQ.reduce(function (p, x) {
          return p.then(function () { return makeThumb(x.row, x.blob).catch(function () { return null; }); });
        }, Promise.resolve()).then(function () { if (key === st.key) renderFiles(); loadUsage(); changed(); });
      }
    });
    }
  }

  /* ---------- 첫 페이지 그림 (migration-029) ---------- */

  /* 한 파일 — blob(없으면 보관함에서 받는다) → 그림 → 같은 폴더 「….thumb.jpg」 → class_files.thumb_path.
     029 전이면(칸이 없으면) 올린 그림을 지우고 'missing' 으로 알린다 */
  function makeThumb(row, blob) {
    var get = blob ? Promise.resolve(blob) : sb().storage.from(BUCKET).download(row.path).then(function (r) {
      if (r.error || !r.data) throw new Error('파일을 받지 못했습니다');
      return r.data;
    });
    return get.then(function (b) { return FileThumb.make(b, row.ext); }).then(function (img) {
      if (!img) return null;
      var tp = FileThumb.pathOf(row.path);
      return sb().storage.from(BUCKET).upload(tp, img, { contentType: 'image/jpeg', upsert: false }).then(function (up) {
        if (up.error && !/exists|duplicate/i.test(up.error.message || '')) throw new Error(up.error.message);
        return sb().from('class_files').update({ thumb_path: tp, thumb_bytes: img.size }).eq('id', row.id).select().then(function (r) {
          if (r.error) {
            return sb().storage.from(BUCKET).remove([tp]).then(function () {
              if (isMissing(r.error)) { var e = new Error(NEED_029); e.missing = true; throw e; }
              throw new Error(r.error.message);
            });
          }
          row.thumb_path = tp; row.thumb_bytes = img.size;
          var mine = st.files.find(function (x) { return x.id === row.id; });
          if (mine) { mine.thumb_path = tp; mine.thumb_bytes = img.size; }
          return tp;
        });
      });
    });
  }

  /* 표지 사진 (20261227k) — 고른 사진(또는 PDF 첫 장)을 줄여 그림 글자로 · 학생 화면에서 PDF 첫 장 그림보다 먼저 */
  function coverData(file) {
    var ext = extOf(file.name);
    if (file.type === 'application/pdf') ext = 'pdf';
    if (!window.FileThumb || !FileThumb.can(ext)) return Promise.reject(new Error('JPG · PNG · PDF 만 표지로 쓸 수 있습니다'));
    return Promise.resolve(FileThumb.make(file, ext)).then(function (blob) {
      if (!blob) throw new Error('표지를 만들지 못했습니다');
      return new Promise(function (res, rej) { var rd = new FileReader(); rd.onload = function () { res(String(rd.result || '')); }; rd.onerror = rej; rd.readAsDataURL(blob); });
    }).then(function (u) {
      if (!/^data:image\/(jpeg|png);base64,/.test(u) || u.length > 300000) throw new Error('표지 그림이 너무 큽니다');
      return u;
    });
  }
  function saveCover(f, u) {
    return sb().from('class_files').update({ cover: u }).eq('id', f.id).select().then(function (r) {
      if (r.error) { toast('표지를 저장하지 못했습니다 — ' + (isMissing(r.error) ? NEED_234 : r.error.message), 'bad'); return false; }
      f.cover = u; renderFiles(); changed();
      toast(u ? '표지를 바꿨습니다' : '표지를 뺐습니다 (PDF 는 첫 장 그림이 보입니다)', 'good');
      return true;
    });
  }
  function setCover(f, file) {
    toast('표지 만드는 중…');
    return coverData(file).then(function (u) { return saveCover(f, u); }).catch(function (e) { toast(e.message, 'bad'); });
  }

  /* [미리보기 그림 만들기] — 그 반의 모든 주에서 그림이 없는 PDF · JPG · PNG 를 한 번에 */
  function makeAllThumbs() {
    if (!st.cls) { toast('반을 먼저 골라 주세요', 'bad'); return; }
    if (st.busy) { toast('올리는 중입니다. 끝난 뒤 다시 해 주세요', 'bad'); return; }
    if (!window.FileThumb) return;
    var note = $('#wkUploadNote'), cls = st.cls;
    sb().from('class_files').select('*').eq('class_name', cls).is('thumb_path', null).in('ext', ['pdf', 'jpg', 'jpeg', 'png']).order('week_start').then(function (r) {
      if (r.error) { toast(isMissing(r.error) ? NEED_029 : r.error.message, 'bad'); return; }
      var list = r.data || [];
      if (!list.length) { toast(cls + ' — 그림을 만들 PDF · 사진 파일이 없습니다 (모두 만들어져 있습니다)'); return; }
      st.busy = true;
      var done = 0, fails = [];
      note.innerHTML = '<p class="panel__hint">미리보기 그림 만드는 중… 0 / ' + list.length + '</p>';
      list.reduce(function (p, f) {
        return p.then(function () {
          return makeThumb(f, null).then(function (tp) { if (tp) done++; }, function (e) {
            fails.push(f.name + ' — ' + e.message);
            if (e.missing) throw e;
          }).then(function () {
            note.innerHTML = '<p class="panel__hint">미리보기 그림 만드는 중… ' + (done + fails.length) + ' / ' + list.length + '</p>';
          });
        });
      }, Promise.resolve()).catch(function () {}).then(function () {
        st.busy = false;
        note.innerHTML = (done ? '<p class="wk-done">✅ 미리보기 그림 ' + done + '개를 만들었습니다 — 학생 화면 파일 카드에 첫 페이지가 보입니다.</p>' : '') +
          (fails.length ? '<div class="wk-err">만들지 못한 파일<br>' + fails.map(esc).join('<br>') + '</div>' : '');
        renderFiles(); loadUsage();
        if (done) toast('미리보기 그림 ' + done + '개를 만들었습니다', 'good');
      });
    });
  }

  /* ---------- 실물 카드에 파일 붙이기 · [파일 빼기] (20261228e · migration-241) ----------
     파일 칸은 고칠 수 없어서 서버가 같은 id 로 새 줄을 넣고 옛 줄을 지운다 — 꼬리표 · 이름 · 설명 · 쪽수 · 순서 · 표지 그대로
     현강 묶음 공통 자료면 묶음의 공통 줄 모두 · 「이 반만」이면 이 반만 */
  function hgAllText(f) { return f.hg_key && !f.hg_local && window.Hg && Hg.member && Hg.member() ? ' — ' + ((Hg.data && Hg.data() && (Hg.data().members || []).length) || '묶음') + '반 모두' : ''; }
  function swapRows(rows) {
    (rows || []).forEach(function (row) {
      var i = st.files.findIndex(function (x) { return x.id === row.id; });
      if (i >= 0) st.files[i] = row;
    });
  }
  function attachFile(f, file) {
    if (st.busy) { toast('올리는 중입니다. 끝난 뒤 다시 해 주세요', 'bad'); return Promise.resolve(); }
    if (f.path || f.course_src) return Promise.resolve();
    var ext = extOf(file.name);
    if (!MIME[ext]) { toast(file.name + ' — 붙일 수 없는 형식입니다 (PDF · HWP · DOC · PPT · XLSX · JPG · PNG)', 'bad'); return Promise.resolve(); }
    if (!file.size) { toast('빈 파일입니다', 'bad'); return Promise.resolve(); }
    if (file.size > MAX_BYTES) { toast('20MB 를 넘습니다 (' + sizeText(file.size) + ')', 'bad'); return Promise.resolve(); }
    st.busy = true;
    toast('「' + f.name + '」에 파일 붙이는 중…');
    var key = st.key, path = f.week_start + '/' + uuid() + '.' + ext;
    return Promise.resolve(sb().storage.from(BUCKET).upload(path, file, { contentType: MIME[ext], upsert: false })).then(function (up) {
      if (up.error) throw new Error(up.error.message);
      return sb().rpc('class_file_attach', { p_id: f.id, p_file: { path: path, ext: ext, mime: MIME[ext], bytes: file.size, orig_name: file.name.normalize('NFC').slice(0, 200) } });
    }).then(function (r) {
      if (r.error) {
        var er = new Error(isMissing(r.error) ? 'migration-241 SQL 을 먼저 실행해 주세요 (실물 카드에 파일 붙이기)' : r.error.message);
        return Promise.resolve(sb().storage.from(BUCKET).remove([path])).catch(function () {}).then(function () { throw er; });
      }
      var rows = r.data || [], mine = rows.find(function (x) { return x.id === f.id; }) || rows[0];
      st.busy = false;
      if (key === st.key) { swapRows(rows); renderFiles(); }
      toast('「' + f.name + '」에 파일을 붙였습니다' + (rows.length > 1 ? ' · ' + rows.length + '개 반' : '') + ' — 학생 · 학부모가 받을 수 있습니다', 'good');
      changed(); loadUsage();
      var th = mine && window.FileThumb && FileThumb.can(ext) ? makeThumb(mine, file).catch(function () { return null; }) : Promise.resolve();
      return th.then(function () { if (key === st.key) renderFiles(); if (window.Hg && Hg.reload) Hg.reload(); });
    }).catch(function (e) { st.busy = false; toast('파일을 붙이지 못했습니다 — ' + e.message, 'bad'); });
  }
  function detachFile(f) {
    if (!f.path || f.course_src) return Promise.resolve();
    return UI.confirmAsk('파일 빼기', '「' + f.name + '」의 파일을 빼고 실물로 나눠 준 자료로 되돌립니다' + hgAllText(f) +
      '. 학생 · 학부모는 더 이상 파일을 받지 못합니다. 꼬리표 · 이름 · 설명 · 표지는 그대로이고, 파일은 지우지 않고 보관함에 남깁니다.', '파일 빼기').then(function (yes) {
      if (!yes) return;
      var key = st.key;
      return Promise.resolve(sb().rpc('class_file_detach', { p_id: f.id })).then(function (r) {
        if (r.error) { toast('빼지 못했습니다 — ' + (isMissing(r.error) ? 'migration-241 SQL 을 먼저 실행해 주세요' : r.error.message), 'bad'); return; }
        if (key === st.key) { swapRows(r.data); renderFiles(); }
        toast('파일을 뺐습니다 — 실물 자료로 보입니다 (파일은 보관함에)', 'good');
        changed(); loadUsage();
        if (window.Hg && Hg.reload) Hg.reload();
      });
    });
  }

  /* ---------- 파일 바꾸기 (20261228h · migration-243) ----------
     파일 있는 카드 — 같은 id 로 새 줄 · 꼬리표 · 이름 · 설명 · 쪽수 · 순서 · 사진 표지 그대로 · 옛 파일은 보관함
     카드가 정한다 (20261228n · 선택창 없음) — 「n반 공통」 카드는 n반 모두 · 「이 반만」 카드는 그 반만
     (한 반만 다른 파일로 하려면 먼저 [이 반만 따로 쓰기]) */
  var DOC_EXT = /^(pdf|hwp|hwpx|doc|docx|ppt|pptx|xlsx)$/;
  function hgCount() { var d = window.Hg && Hg.data && Hg.data(); return (d && d.members && d.members.length) || 0; }
  function swapFile(f, file) {
    if (st.busy) { toast('올리는 중입니다. 끝난 뒤 다시 해 주세요', 'bad'); return Promise.resolve(); }
    if (!f.path || f.course_src) return Promise.resolve();
    var ext = extOf(file.name);
    if (!MIME[ext]) { toast(file.name + ' — 올릴 수 없는 형식입니다', 'bad'); return Promise.resolve(); }
    if (!file.size) { toast('빈 파일입니다', 'bad'); return Promise.resolve(); }
    if (file.size > MAX_BYTES) { toast('20MB 를 넘습니다 (' + sizeText(file.size) + ')', 'bad'); return Promise.resolve(); }
    return Promise.resolve('all').then(function (scope) {
      st.busy = true;
      toast('「' + f.name + '」 파일 바꾸는 중…');
      var key = st.key, path = f.week_start + '/' + uuid() + '.' + ext;
      return Promise.resolve(sb().storage.from(BUCKET).upload(path, file, { contentType: MIME[ext], upsert: false })).then(function (up) {
        if (up.error) throw new Error(up.error.message);
        return sb().rpc('class_file_swap', { p_id: f.id, p_scope: scope, p_file: { path: path, ext: ext, mime: MIME[ext], bytes: file.size, orig_name: file.name.normalize('NFC').slice(0, 200) } });
      }).then(function (r) {
        if (r.error) {
          var er = new Error(isMissing(r.error) ? 'migration-243 SQL 을 먼저 실행해 주세요 (파일 바꾸기)' : r.error.message);
          return Promise.resolve(sb().storage.from(BUCKET).remove([path])).catch(function () {}).then(function () { throw er; });
        }
        var rows = r.data || [], mine = rows.find(function (x) { return x.id === f.id; }) || rows[0];
        st.busy = false;
        if (key === st.key) { swapRows(rows); renderFiles(); }
        toast((rows.length > 1 ? rows.length + '반 모두 새 파일로 바꿨습니다' : f.hg_local ? '이 반만 새 파일로 바꿨습니다' : '파일을 바꿨습니다') + ' (옛 파일은 보관함에)', 'good');
        changed(); loadUsage();
        var th = mine && window.FileThumb && FileThumb.can(ext) ? makeThumb(mine, file).catch(function () { return null; }) : Promise.resolve();
        return th.then(function () { return window.Weekly && Weekly.reloadFiles ? Weekly.reloadFiles() : null; });
      }).catch(function (e) { st.busy = false; toast('파일을 바꾸지 못했습니다 — ' + e.message, 'bad'); });
    });
  }

  /* ---------- 카드에 끌어다 놓기 (20261228e) — 새 자료 줄은 생기지 않는다 ----------
     표지 칸: 그림 → 표지 · 파일 있는 카드에 PDF → 첫 장으로 표지만 · 실물 카드에 자료 파일 → 파일 붙이기
     카드 나머지: 실물 카드 → 파일 붙이기 · 파일 있는 카드 → 놓을 수 없음(표지 칸 안내) */
  function dropPlan(card, onCover, type, name) {
    var f = card && st.files.find(function (x) { return x.id === card.dataset.f; });
    if (!f || f.course_src) return { act: '', msg: '과정 공통 자료는 과정 화면에서 고칩니다' };
    var ext = name ? extOf(name) : '';
    /* 20261228h — 카드 어디든(표지 칸 포함): 그림 → 표지만 · 자료 파일 → 이 카드의 파일 바꾸기(실물이면 붙이기) */
    var img = /^image\/(jpeg|png)$/.test(type || '') || /^(jpe?g|png)$/.test(ext);
    if (img) return { act: 'cover', f: f, msg: '여기에 놓으면 표지 바꾸기' };
    if (ext && !DOC_EXT.test(ext)) return { act: '', f: f, msg: '놓을 수 없는 형식입니다 (PDF · HWP · DOC · PPT · XLSX · 그림)' };
    return { act: f.path ? 'swap' : 'attach', f: f, msg: '여기에 놓으면 파일 ' + (f.path ? '바꾸기' : '붙이기') };
  }
  function dropClear() {
    Array.prototype.forEach.call(document.querySelectorAll('#wkFiles .is-drop'), function (el) {
      el.classList.remove('is-drop', 'is-drop--no', 'is-drop--cv'); el.removeAttribute('data-drop-msg');
    });
  }
  function onFilesDrag(e) {
    e.preventDefault();                 /* 카드 위에 놓아도 브라우저가 파일을 열거나 새 자료가 생기지 않게 */
    e.stopPropagation();
    var card = e.target.closest && e.target.closest('.wk-file');
    dropClear();
    if (!card) { if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'; return; }
    var it = e.dataTransfer && e.dataTransfer.items && e.dataTransfer.items[0];
    var p = dropPlan(card, !!e.target.closest('.wk-cv'), it ? it.type : '', '');
    card.classList.add('is-drop');
    if (!p.act) card.classList.add('is-drop--no');
    if (p.act === 'cover') card.classList.add('is-drop--cv');
    card.setAttribute('data-drop-msg', p.msg);
    if (e.dataTransfer) e.dataTransfer.dropEffect = p.act ? 'copy' : 'none';
  }
  function onFilesDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    dropClear();
    var card = e.target.closest && e.target.closest('.wk-file');
    var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!card || !file) return;
    if (e.dataTransfer.files.length > 1) toast('한 카드에는 파일 하나만 — 첫 파일만 씁니다');
    var p = dropPlan(card, !!e.target.closest('.wk-cv'), file.type, file.name);
    if (p.act === 'cover') setCover(p.f, file);
    else if (p.act === 'attach') attachFile(p.f, file);
    else if (p.act === 'swap') swapFile(p.f, file);
    else toast(p.msg, 'bad');
  }

  function onFileChange(e) {
    var el = e.target, f = fileOf(el);
    if (f && el.hasAttribute('data-hg-refile') && window.Hg) {
      var nf = el.files && el.files[0]; el.value = '';
      if (nf) Hg.refile(f, nf, { extOf: extOf, MIME: MIME, MAX: MAX_BYTES, uuid: uuid, BUCKET: BUCKET,
        thumb: function (row, blob) { if (window.FileThumb && FileThumb.can(row.ext)) makeThumb(row, blob).catch(function () { return null; }); } });
      return;
    }
    if (!f || !el.dataset.wk) return;
    if (el.dataset.wk === 'cvfile') { var file = el.files && el.files[0]; el.value = ''; if (file) setCover(f, file); return; }
    if (el.dataset.wk === 'attach') { var af = el.files && el.files[0]; el.value = ''; if (af) attachFile(f, af); return; }
    if (el.dataset.wk === 'swap') { var sf = el.files && el.files[0]; el.value = ''; if (sf) (f.path ? swapFile(f, sf) : attachFile(f, sf)); return; }
    var patch = {};
    if (el.dataset.wk === 'kind') patch.kind = el.value;
    if (el.dataset.wk === 'descr') patch.descr = el.value.trim().slice(0, 300);
    if (el.dataset.wk === 'pages') patch.pages = el.value.trim().slice(0, 60);
    if (el.dataset.wk === 'fname') {
      var n = el.value.trim();
      if (!n) { el.value = f.name; toast('이름을 비울 수 없습니다', 'bad'); return; }
      patch.name = n.slice(0, 120);
    }
    sb().from('class_files').update(patch).eq('id', f.id).select().then(function (r) {
      if (r.error) { toast('바꾸지 못했습니다 — ' + (isMissing(r.error) || /check constraint/.test(r.error.message) ? NEED_234 : r.error.message), 'bad'); return; }
      Object.assign(f, (r.data && r.data[0]) || patch);
      if (patch.kind) { delete st.fresh[f.id]; renderFiles(); }
      toast(patch.kind ? KIND_LABEL[patch.kind] + '(으)로 바꿨습니다' : patch.descr != null ? '설명을 저장했습니다' : patch.pages != null ? '쪽수를 저장했습니다' : '이름을 바꿨습니다', 'good');
      changed();
    });
  }

  function onFileClick(e) {
    var hb = e.target.closest('[data-hg-file]');
    if (hb && window.Hg) { var hf = fileOf(hb); if (hf) Hg.fileAct(hf, hb.dataset.hgFile); return; }
    var b = e.target.closest('[data-wk-act]');
    if (!b) return;
    var f = fileOf(b);
    if (!f) return;
    if (b.dataset.wkAct === 'nocover') { saveCover(f, ''); return; }
    if (b.dataset.wkAct === 'detach') { detachFile(f); return; }
    if (b.dataset.wkAct === 'fget') {
      if (!f.path) return;
      sb().storage.from(BUCKET).createSignedUrl(f.path, 60, { download: f.name + '.' + f.ext }).then(function (r) {
        if (r.error || !r.data) { toast('열지 못했습니다 — ' + ((r.error && r.error.message) || ''), 'bad'); return; }
        window.open(r.data.signedUrl, '_blank', 'noopener');
      });
      return;
    }
    if (b.dataset.wkAct === 'fdel') {
      UI.confirmAsk('파일 지우기', '「' + f.name + '」을(를) 지웁니다. 러닝노트에서도 사라지고 되살릴 수 없습니다. 지운 기록은 남습니다.', '지우기').then(function (yes) {
        if (!yes) return;
        removeFiles([f]).then(function (n) {
          if (!n) return;
          st.files = st.files.filter(function (x) { return x.id !== f.id; });
          renderFiles(); loadUsage();
          toast('파일을 지웠습니다');
          changed();
        }).catch(function (err) { toast(err.message, 'bad'); });
      });
    }
  }

  /* 새로 올리는 자료 — 현강 묶음이면 「4반 공통 / 이 반만」 (묶음 밖이면 칸을 보내지 않음 · hg.js) */
  function hgScope() { var l = window.Hg ? Hg.scopeLocal() : undefined; return l === undefined ? {} : { hg_local: !!l }; }
  /* 지울 묶음 줄의 파일 · 첫 장 그림 중 지운 뒤에도 쓰는 줄이 남는 것 — 같은 열쇠의 공통 줄은 서버가 함께 지우므로 남는 것에서 뺀다 · 보관한 파일도 남김 */
  function hgUsedPaths(part, hgRows) {
    if (!hgRows.length) return Promise.resolve({});
    var paths = [];
    hgRows.forEach(function (f) { paths.push(f.path); if (f.thumb_path) paths.push(f.thumb_path); });
    var ids = {}, keys = {};
    part.forEach(function (f) { ids[f.id] = 1; if (f.hg_key && !f.hg_local) keys[f.hg_key] = 1; });
    return Promise.all([
      sb().from('class_files').select('id,path,thumb_path,hg_key,hg_local').in('path', paths),
      sb().from('class_files').select('id,path,thumb_path,hg_key,hg_local').in('thumb_path', paths),
      sb().from('class_file_parked').select('path,thumb_path').in('path', paths)
    ]).then(function (res) {
      var keep = {};
      (res[0].data || []).concat(res[1].data || []).forEach(function (x) {
        if (ids[x.id] || (x.hg_key && !x.hg_local && keys[x.hg_key])) return;
        if (x.path) keep[x.path] = 1; if (x.thumb_path) keep[x.thumb_path] = 1;
      });
      (res[2].data || []).forEach(function (x) { if (x.path) keep[x.path] = 1; if (x.thumb_path) keep[x.thumb_path] = 1; });
      if (res[0].error || res[1].error) paths.forEach(function (p) { keep[p] = 1; });   /* 못 읽으면 지우지 않는다 */
      return keep;
    });
  }

  /* 파일부터 지우고 기록 줄을 지운다 (줄을 먼저 지우면 보관함 권한 확인이 안 된다). 지운 개수를 돌려준다 */
  function removeFiles(list) {
    var n = 0;
    var chunks = [];
    for (var i = 0; i < list.length; i += 100) chunks.push(list.slice(i, i + 100));
    return chunks.reduce(function (p, part) {
      return p.then(function () {
        /* 첫 페이지 그림도 같이 (migration-029) */
        /* 과정에서 복사된 줄(course_src)은 원본과 같은 파일을 가리킨다 — 줄만 지우고 파일은 그대로 (20261031a) */
        /* 현강 묶음 줄(hg_key)은 파일 하나를 여러 반이 같이 쓴다 — 지운 뒤에도 그 파일을 가리키는 줄이 남으면 파일은 그대로 (migration-239) */
        var hgRows = part.filter(function (f) { return f.hg_key && f.path; });
        return hgUsedPaths(part, hgRows).then(function (keep) {
        var paths = [];
        part.forEach(function (f) { if (f.course_src) return; if (f.path && !keep[f.path]) paths.push(f.path); if (f.thumb_path && !keep[f.thumb_path]) paths.push(f.thumb_path); });
        return (paths.length ? sb().storage.from(BUCKET).remove(paths) : Promise.resolve({})); }).then(function (r) {
          if (r.error) throw new Error('보관함에서 지우지 못했습니다 — ' + r.error.message);
          return sb().from('class_files').delete().in('id', part.map(function (f) { return f.id; })).select('id');
        }).then(function (r) {
          if (r.error) throw new Error(r.error.message);
          n += (r.data || []).length;
          if ((r.data || []).length < part.length) throw new Error('지울 권한이 없는 파일이 있습니다 (조교는 하루 안에 자기가 올린 파일만)');
        });
      });
    }, Promise.resolve()).then(function () { return n; });
  }

  /* ---------- 지난 파일 정리 ---------- */

  var clean = { rows: [] };

  function openCleanup() {
    if (!isTeacher()) return;
    var d = DDay.today();
    $('#wkCleanBefore').value = Lesson.addDays(d, -120);
    $('#wkCleanList').innerHTML = '<p class="panel__hint">날짜를 고르고 [찾기]를 누르세요. 그 날짜보다 앞선 주차의 파일이 나옵니다.</p>';
    $('#btnWkCleanGo').disabled = true;
    clean.rows = [];
    loadCleanLog();
    Layer.show($('#wkCleanModal'));
  }

  function findCleanup() {
    var before = $('#wkCleanBefore').value;
    if (!before) { toast('날짜를 골라 주세요', 'bad'); return; }
    $('#wkCleanList').innerHTML = '<p class="panel__hint">찾는 중…</p>';
    var q0 = sb().from('class_files').select('*').lt('week_start', before);
    if (!(window.Course && Course.missing())) q0 = q0.is('course_src', null);      /* 과정 복사 줄은 원본과 함께 지워진다 (033) */
    q0.order('week_start').then(function (r) {
      if (r.error) { $('#wkCleanList').innerHTML = '<p class="panel__hint">' + esc(isMissing(r.error) ? NEED_SQL : r.error.message) + '</p>'; return; }
      clean.rows = r.data || [];
      if (!clean.rows.length) {
        $('#wkCleanList').innerHTML = '<p class="panel__hint">' + Lesson.md(before) + ' 앞 주차의 파일이 없습니다.</p>';
        $('#btnWkCleanGo').disabled = true;
        return;
      }
      var by = {};
      clean.rows.forEach(function (f) { (by[f.class_name] = by[f.class_name] || []).push(f); });
      $('#wkCleanList').innerHTML = '<div class="wk-clean">' + Object.keys(by).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (c) {
        var l = by[c], bytes = l.reduce(function (n, f) { return n + (f.bytes || 0); }, 0);
        return '<label class="wk-clean__row"><input type="checkbox" data-clean="' + esc(c) + '" checked> ' +
          '<b>' + esc(c) + '</b> <span class="num">' + l.length + '개 · ' + sizeText(bytes) + '</span>' +
          '<span class="muted-note"> · ' + esc(Store.lessonLabel(c, l[0].week_start)) + ' ~ ' + esc(Store.lessonLabel(c, l[l.length - 1].week_start)) + '</span></label>';
      }).join('') + '</div>';
      $('#btnWkCleanGo').disabled = false;
    });
  }

  function runCleanup() {
    var picked = Array.prototype.map.call(document.querySelectorAll('#wkCleanList [data-clean]:checked'), function (i) { return i.dataset.clean; });
    var list = clean.rows.filter(function (f) { return picked.indexOf(f.class_name) !== -1; });
    if (!list.length) { toast('지울 반을 골라 주세요', 'bad'); return; }
    var bytes = list.reduce(function (n, f) { return n + (f.bytes || 0); }, 0);
    $('#wkCleanModal').close();
    UI.confirmAsk('지난 파일 정리', picked.join(', ') + ' — 파일 ' + list.length + '개 (' + sizeText(bytes) + ')를 완전히 지웁니다. 러닝노트에서도 사라지고 되살릴 수 없습니다. 지운 기록은 남습니다.', '모두 지우기').then(function (yes) {
      if (!yes) { Layer.show($('#wkCleanModal')); return; }
      toast('지우는 중입니다…');
      removeFiles(list).then(function (n) {
        toast(n + '개 파일을 지웠습니다', 'good');
        var gone = {}; list.forEach(function (f) { gone[f.id] = 1; });
        st.files = st.files.filter(function (f) { return !gone[f.id]; });
        renderFiles(); loadUsage();
      }).catch(function (e) { toast(e.message, 'bad'); loadUsage(); });
    });
  }

  function loadCleanLog() {
    var host = $('#wkCleanLog');
    sb().from('class_file_log').select('*').order('at', { ascending: false }).limit(20).then(function (r) {
      if (r.error || !(r.data || []).length) { host.innerHTML = '<p class="panel__hint">아직 지운 기록이 없습니다.</p>'; return; }
      host.innerHTML = '<ul class="ca-log">' + r.data.map(function (l) {
        var d = new Date(l.at);
        return '<li><span class="num">' + (d.getMonth() + 1) + '/' + d.getDate() + '</span> ' + esc(l.by_name) + ' · ' +
               esc(l.class_name) + ' · ' + esc(l.name) + ' <span class="muted-note">(' + esc(KIND_LABEL[l.kind] || '') + ' · ' + sizeText(l.bytes) + ')</span></li>';
      }).join('') + '</ul>';
    });
  }

  /* ============================================================
     시작
     ============================================================ */

  function bind() {
    if (!$('#wkLessonSub')) return;
    $('#btnWkSched').addEventListener('click', openSched);
    $('#btnWkWeek').addEventListener('click', openWeek);
    $('#wkSchedEdit').addEventListener('click', function (e) {
      if (e.target.id === 'btnWkSchedSave') saveSched();
      if (e.target.id === 'btnWkSchedCancel') $('#wkSchedEdit').hidden = true;
    });
    $('#wkSchedEdit').addEventListener('change', function (e) {
      if (e.target.id !== 'wkFirst' || !e.target.value) return;
      var d = Lesson.dowOf(e.target.value);
      var sel = $('#wkDow');
      if (sel.value === '') sel.value = String(d);
      $('#wkSchedHint').textContent = Lesson.md(e.target.value) + '은(는) ' + Lesson.DOW[d] + '요일입니다' +
        (sel.value !== String(d) ? ' — 기준 요일과 다릅니다. 맞는지 확인해 주세요.' : '.');
    });
    $('#wkWeekEdit').addEventListener('click', function (e) {
      if (e.target.id === 'btnWkWeekSave') saveWeek(false);
      if (e.target.id === 'btnWkWeekReset') saveWeek(true);
      if (e.target.id === 'btnWkWeekCancel') $('#wkWeekEdit').hidden = true;
    });

    $('#btnWkAddVideo').addEventListener('click', addVideo);
    $('#wkVideos').addEventListener('change', onVideoChange);
    $('#wkVideos').addEventListener('click', onVideoClick);

    var drop = $('#wkDrop');
    ['dragenter', 'dragover'].forEach(function (t) {
      drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (t) {
      drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
    });
    drop.addEventListener('drop', function (e) { uploadFiles(e.dataTransfer && e.dataTransfer.files); });
    $('#wkFileInput').addEventListener('change', function (e) { uploadFiles(e.target.files); e.target.value = ''; });
    $('#wkFiles').addEventListener('change', onFileChange);
    $('#wkFiles').addEventListener('click', onFileClick);
    ['dragenter', 'dragover'].forEach(function (t) { $('#wkFiles').addEventListener(t, onFilesDrag); });
    $('#wkFiles').addEventListener('dragleave', function (e) { if (!e.relatedTarget || !$('#wkFiles').contains(e.relatedTarget)) dropClear(); });
    $('#wkFiles').addEventListener('drop', onFilesDrop);
    document.addEventListener('dragend', dropClear);

    $('#btnWkCleanup').addEventListener('click', openCleanup);
    $('#btnWkThumbs').addEventListener('click', makeAllThumbs);
    $('#btnWkCleanFind').addEventListener('click', findCleanup);
    $('#btnWkCleanGo').addEventListener('click', runCleanup);
    $('#btnWkCleanClose').addEventListener('click', function () { $('#wkCleanModal').close(); });

    /* 수업 요일이 바뀌면 수업일 줄과 레포트 미리보기를 다시 */
    window.addEventListener('jt:schedule-changed', function () {
      renderLesson();
      if (window.Writer && Writer.preview) Writer.preview();
    });
    /* 다른 기기에서 바꾼 것 (sync.js 실시간) */
    window.addEventListener('jt:remote', function (e) {
      var t = e.detail && e.detail.table;
      if ((t === 'lesson_videos' || t === 'class_files') && st.key && !UI.isBusy($('#commonPanel')) && !st.busy) load();
    });
    window.addEventListener('jt:refreshed', function () { if (st.key) renderLesson(); });
    window.addEventListener('jt:loaded', function () {
      st.key = '';
      DB.myStaff().then(function (m) { st.me.role = (m && m.role) || ''; renderFiles(); });
      SB.getSession().then(function (s) { st.me.email = String((s && s.user && s.user.email) || '').toLowerCase(); renderFiles(); }).catch(function () {});
      loadUsage();
    });
  }

  bind();

  /* ---------- 수업 영상 알림 (20261101o) ----------
     반 전체 영상을 새로 넣고 저장하면 영상 칸 아래에 한 번 묻는다 (그 반 그 주에 한 번 · 과정 화면은 묻지 않는다)
       「수업 영상이 올라왔다고 알릴까요? [학생에게] [학생+학부모] [안 보냄]」
     고르면 문자 발송 화면을 그 반 · 받는 사람 · 문구로 채워서 연다 (보내기 · 확인은 거기서)
     문구 — 문자 문구 관리 「수업 영상 알림」(migration-059 · 없으면 기본 글) · {날짜}는 여기서 그 주 수업일로 채운다 */
  var VID_BODY = '[마라톤국어] {날짜} 수업 영상이 올라왔어요. 러닝노트에서 바로 볼 수 있어요: {러닝노트주소}';
  st.vidAsked = {};
  function askVideoNotify() {
    if (isCourseKey() || !st.cls || !window.Sms) return;
    var k = st.cls + '|' + st.week;
    if (st.vidAsked[k]) return;
    st.vidAsked[k] = true;
    var host = $('#wkVideos');
    if (!host) return;
    var old = $('#wkVidAsk'); if (old) old.remove();
    var box = document.createElement('div');
    box.className = 'wk-vidask'; box.id = 'wkVidAsk';
    box.dataset.cls = st.cls; box.dataset.week = st.week;
    box.innerHTML = '<span class="wk-vidask__t">수업 영상이 올라왔다고 알릴까요?</span>' +
      '<button type="button" class="btn btn--sm btn--primary" data-vidnote="student">학생에게</button>' +
      '<button type="button" class="btn btn--sm" data-vidnote="both">학생+학부모</button>' +
      '<button type="button" class="btn btn--sm btn--ghost" data-vidnote="none">안 보냄</button>';
    host.insertAdjacentElement('afterend', box);
  }
  function videoNotify(to, cls, week) {
    var box = $('#wkVidAsk'); if (box) box.remove();
    if (to === 'none') return Promise.resolve(false);
    var L = Store.lessonOf ? Store.lessonOf(cls, week) : null;
    var day = L && L.date && !L.canceled ? Store.dateWithDow(L.date) : Store.dateWithDow(week);
    return Promise.resolve(sb().from('sms_templates').select('title,body').eq('title', '수업 영상 알림').limit(1)).then(function (r) {
      var row = r && !r.error && r.data && r.data[0];
      return (row && String(row.body || '').trim()) || VID_BODY;
    }, function () { return VID_BODY; }).then(function (body) {
      Sms.open({ classes: [cls], to: to, from: 'weekly', label: '수업 영상 알림', purpose: 'video', body: body.split('{날짜}').join(day) });
      return true;
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-vidnote]');
    if (!b) return;
    var box = b.closest('#wkVidAsk');
    videoNotify(b.dataset.vidnote, box ? box.dataset.cls : st.cls, box ? box.dataset.week : st.week);
  });

  /* 자막 붙여 넣기(summary.js)에서 — 그 주 영상 칸이 비어 있을 때만 「수업 영상(전체)」 한 줄로 넣는다 */
  function addVideoUrl(cls, week, url, title) {
    if (!st.cls || st.missing || st.cls !== cls || st.week !== week) return Promise.resolve(false);
    if (st.videos.some(function (x) { return x.id || String(x.url || '').trim(); })) return Promise.resolve(false);
    var u = normalizeYoutube(url);
    if (!u) return Promise.resolve(false);
    /* 링크를 아직 안 넣은 빈 줄이 있으면 그 줄을 쓴다 */
    var v = st.videos[0] || { tmp: 't' + (++st.tmp), part: 'full', student_ids: [] };
    v.url = u;
    if (title && !String(v.title || '').trim()) v.title = String(title).trim().slice(0, 100);
    if (!st.videos.length) st.videos.push(v);
    renderVideos();
    return saveVideo(v).then(function () { return !!v.id; });
  }

  /* 「오늘」 [수업일 미정 · 수업 요일 정하기] — 닫혀 있으면 연다 (20261030e) */
  function openSchedNow() { if ($('#wkSchedEdit').hidden) openSched(); }
  window.Weekly = { render: render, classify: classify, normalizeYoutube: normalizeYoutube, normalizeVideo: normalizeVideo, normalizeZoom: normalizeZoom, reload: load,
                    openSched: openSchedNow,
                    videos: function () { return st.videos.slice(); }, addVideoUrl: addVideoUrl, videoNotify: videoNotify,
                    where: function () { return { cls: st.cls, week: st.week }; },
                    /* 배부 자료 (handout-admin.js · 20261227k) — 지금 반 · 주 자료 · 영상 · 표지 주소 · 다시 불러오기 · 표지 만들기 */
                    handout: function () { return { cls: st.cls, week: st.week, files: sortedFiles(), videos: st.videos.slice(), missing: st.missing, course: isCourseKey(), usage: st.usage, cover: coverOf }; },
                    reloadFiles: function () { return load().then(function () { loadUsage(); changed(); }); },
                    repaint: function () { renderFiles(); renderVideos(); },
                    hgScope: hgScope,
                    coverData: coverData, isTeacher: isTeacher,
                    /* 코멘트 「AI로 초안 쓰기」 자료 — 그 반 그 주 파일 이름 · 분류 (write.js · 20261029g) */
                    fileFacts: function (cls, week) {
                      if (st.cls !== cls || st.week !== week) return null;
                      return st.files.map(function (f) { return { 이름: f.name, 분류: KIND_LABEL[f.kind] || '배부 자료' }; });
                    } };

})();

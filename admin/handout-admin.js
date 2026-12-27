/* ============================================================
   handout-admin.js — 레포트 ① 작성 「배부 자료 · 과제 파일」 더하기 (20261227k · migration-234)
   · [+ 실물 자료 더하기] — 파일 없이 실물로 나눠 준 교재 · 선물을 사진 + 이름 + 설명(+ 쪽수)만으로
   · [📂 보관함에서 꺼내기] — 지금까지 올린 자료(class_file_library)를 이름 하나에 하나씩 · 최근 순서 · 골라서 이 반 이 수업 주에
   · [⏮ 지난주 그대로 불러오기] — 이 반의 바로 앞 수업 주 자료를 통째로 (수업 영상 · 공지 · 코멘트는 그대로)
       둘 다 이 주에 같은 이름이 있으면 건너뛴다 · 파일은 보관함 안에서 새 이름으로 복사(원래 파일은 그대로 · 지우면 각자 지워짐)
   · 반 문의처 — classes.contact (class_contact_set) · 이 반 모든 주 레포트 · 인쇄본 맨 아래
   · [🖨️ 배부용 인쇄] — 반 공용 1장(QR = 그 주 수업 영상 · 없으면 QR 없음) · 학생별 1장씩(이름 + 그 학생 러닝노트 QR)
       A4 한 장 맞추기는 인쇄본 안에서(handout.js printDoc) · 넘치면 이 창에 「한 장을 넘습니다」와 줄이면 좋은 자료
       학생별 링크 · QR 은 [인쇄]를 누른 그 순간 새 창 안에서만 만든다 — 이 화면 · 콘솔 · 저장소에 남기지 않는다
   ============================================================ */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function sb() { return SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function key(n) { return String(n || '').trim().toLowerCase(); }
  function H() { return window.Weekly && Weekly.handout ? Weekly.handout() : null; }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function md(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? (+p[1]) + '/' + (+p[2]) : ''; }
  function isMissing(e) { return /does not exist|Could not find the|schema cache|check constraint|null value in column "path"/i.test((e && e.message) || ''); }
  var NEED_234 = 'migration-234 SQL 을 먼저 실행해 주세요';
  var BUCKET = 'class-files';
  var KO = (window.Handout && Handout.KIND_OPTIONS) || [['book', '📚 수업(정규 교재)'], ['required', '★ 필수 과제'], ['optional', '☆ 선택 과제'], ['gift', '🎁 기타']];
  var KNAME = { book: '수업', required: '필수 과제', optional: '선택 과제', gift: '기타', material: '기타' };
  /* 현강 묶음이면 「4반 공통 / 이 반만」 고른 대로 (hg.js · migration-239) */
  function hgScope() { return window.Weekly && Weekly.hgScope ? Weekly.hgScope() : {}; }
  function kindNew(k) { return k === 'book' || k === 'required' || k === 'optional' ? k : 'gift'; }

  var S = { cls: '', week: '', lib: null, libOpen: false, physOpen: false, busy: false, info: null, infoCls: '' };

  function msg(t, bad) { var m = $('#hoMsg'); if (m) m.innerHTML = t ? '<p class="' + (bad ? 'wk-err' : 'wk-done') + '">' + esc(t) + '</p>' : ''; }

  /* weekly.js render 가 반 · 주가 바뀔 때마다 부른다 */
  function render(cls, week) {
    var ch = cls !== S.cls || week !== S.week;
    S.cls = cls || ''; S.week = week || '';
    if (ch) { S.libOpen = false; S.physOpen = false; msg(''); paintPhys(); paintLib(); }
    var tools = $('#hoTools'); if (tools) tools.hidden = !S.cls || !S.week;
    var pb = $('#btnHoPrint'); if (pb) pb.disabled = !S.cls || !S.week || !!(window.Course && Course.isKey && Course.isKey(S.cls));
    loadInfo();
  }

  /* ---------- 반 정보 (문의처 · 수업 시각) ---------- */
  function loadInfo() {
    var cls = S.cls, host = $('#hoContact');
    if (!host) return;
    var sub = $('#hoContactSub');
    var course = !!(window.Course && Course.isKey && Course.isKey(cls));
    if (sub) sub.hidden = !cls || course;
    if (!cls || course) { host.innerHTML = ''; return; }
    if (S.infoCls === cls && S.info) { paintContact(); return; }
    S.infoCls = cls; S.info = null;
    host.innerHTML = '<p class="panel__hint">불러오는 중…</p>';
    Promise.resolve(sb().from('classes').select('name,contact,start_time,end_time').eq('name', cls)).then(function (r) {
      if (S.infoCls !== cls) return;
      if (r && r.error) { S.info = { missing: isMissing(r.error), contact: '' }; paintContact(); return; }
      var row = (r && r.data && r.data[0]) || {};
      S.info = { contact: row.contact == null ? null : String(row.contact || ''), start: row.start_time || '', end: row.end_time || '' };
      paintContact();
    }, function () { S.info = { contact: '' }; paintContact(); });
  }
  function brandText() { var B = window.BRAND || {}; return (B.contactName || '연구소') + (B.contactPhone ? ' ' + B.contactPhone : ''); }
  function paintContact() {
    var host = $('#hoContact'), I = S.info || {};
    if (!host) return;
    if (I.missing || I.contact === null) { host.innerHTML = '<p class="panel__hint">' + NEED_234 + ' (반 문의처 칸)</p>'; return; }
    host.innerHTML = '<div class="ho-contact"><input class="input" id="hoContactIn" maxlength="300" value="' + esc(I.contact || '') + '" placeholder="비우면 「' + esc(brandText()) + '」" aria-label="이 반 문의처">' +
      '<span class="ho-contact__pv">학생 화면: 궁금한 점은 <b>' + esc(String(I.contact || '').trim() || brandText()) + '</b> 로 물어봐 주세요</span></div>';
  }
  function saveContact(v) {
    var cls = S.cls, t = String(v || '').trim().slice(0, 300);
    return Promise.resolve(sb().rpc('class_contact_set', { p_name: cls, p_contact: t })).then(function (r) {
      if (r && r.error) { toast('문의처를 저장하지 못했습니다 — ' + (isMissing(r.error) ? NEED_234 : r.error.message), 'bad'); return false; }
      if (S.infoCls === cls && S.info) S.info.contact = t;
      paintContact();
      toast(t ? '문의처를 저장했습니다 — 이 반 모든 주 레포트에' : '문의처를 비웠습니다 — 연구소 기본 문구가 보입니다', 'good');
      return true;
    });
  }

  /* ---------- 실물 자료 ---------- */
  function paintPhys() {
    var host = $('#hoPhys');
    if (!host) return;
    host.hidden = !S.physOpen;
    if (!S.physOpen) { host.innerHTML = ''; return; }
    host.innerHTML = '<div class="ho-phys">' +
      '<p class="ho-phys__t">실물 자료 — 파일 없이 나눠 준 교재 · 선물 (사진 + 이름 + 설명)</p>' +
      '<div class="ho-phys__row">' +
        '<select class="input" id="hoPhKind" aria-label="꼬리표">' + KO.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === 'gift' ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>' +
        '<input class="input" id="hoPhName" maxlength="120" placeholder="이름 (예: 개강 선물 형광펜 세트)" aria-label="이름">' +
      '</div>' +
      '<div class="ho-phys__row">' +
        '<input class="input" id="hoPhDesc" maxlength="300" placeholder="설명 (예: 수업 시간에 나눠 줬어요)" aria-label="설명">' +
        '<input class="input ho-phys__pg" id="hoPhPages" maxlength="60" placeholder="쪽수 (교재면)" aria-label="쪽수">' +
      '</div>' +
      '<div class="ho-phys__row"><label class="btn btn--sm btn--ghost">📷 사진 고르기<input type="file" id="hoPhPhoto" accept="image/jpeg,image/png" hidden></label><span class="muted-note" id="hoPhPhotoName">사진 없음</span>' +
        '<span class="spacer"></span><button type="button" class="btn btn--sm btn--primary" data-ho="physadd">더하기</button><button type="button" class="btn btn--sm btn--ghost" data-ho="phys">닫기</button></div>' +
    '</div>';
  }
  function physAdd() {
    var h = H();
    if (!h || !h.cls || !h.week) { toast('반과 주차를 먼저 골라 주세요', 'bad'); return Promise.resolve(false); }
    var name = String(($('#hoPhName') || {}).value || '').trim().slice(0, 120);
    if (!name) { toast('이름을 적어 주세요', 'bad'); return Promise.resolve(false); }
    if (h.files.some(function (f) { return key(f.name) === key(name); })) { toast('이 주에 같은 이름 「' + name + '」이(가) 있습니다', 'bad'); return Promise.resolve(false); }
    var kind = ($('#hoPhKind') || {}).value || 'gift';
    var descr = String(($('#hoPhDesc') || {}).value || '').trim().slice(0, 300);
    var pages = kind === 'gift' ? '' : String(($('#hoPhPages') || {}).value || '').trim().slice(0, 60);
    var file = $('#hoPhPhoto') && $('#hoPhPhoto').files && $('#hoPhPhoto').files[0];
    var cv = file && Weekly.coverData ? Weekly.coverData(file) : Promise.resolve('');
    return Promise.resolve(cv).then(function (cover) {
      return sb().from('class_files').insert(Object.assign({
        class_name: h.cls, week_start: h.week, kind: kind, name: name, descr: descr, pages: pages, cover: cover || '',
        sort: h.files.length + 1, orig_name: '', ext: '', mime: '', bytes: 0, path: null
      }, hgScope())).select();
    }).then(function (r) {
      if (r.error) { toast('더하지 못했습니다 — ' + (isMissing(r.error) ? NEED_234 : r.error.message), 'bad'); return false; }
      S.physOpen = false; paintPhys();
      msg('실물 자료 「' + name + '」을(를) 더했습니다 — 학생 화면 「' + (kind === 'book' ? '📚 수업' : kind === 'gift' ? '🎁 기타' : '✏️ 과제') + '」 묶음');
      return Weekly.reloadFiles().then(function () { return true; });
    }, function (e) { toast((e && e.message) || '사진을 쓰지 못했습니다', 'bad'); return false; });
  }

  /* ---------- 보관함 ---------- */
  function paintLib() {
    var host = $('#hoLib');
    if (!host) return;
    host.hidden = !S.libOpen;
    if (!S.libOpen) { host.innerHTML = ''; return; }
    if (!S.lib) { host.innerHTML = '<p class="panel__hint">보관함을 불러오는 중…</p>'; return; }
    if (S.lib.error) { host.innerHTML = '<p class="panel__hint">' + esc(S.lib.error) + '</p>'; return; }
    var h = H(), have = {};
    ((h && h.files) || []).forEach(function (f) { have[key(f.name)] = 1; });
    var list = S.lib.list;
    host.innerHTML = '<div class="ho-lib"><div class="ho-lib__h"><b>📂 보관함</b> <span class="muted-note">지금까지 올린 자료 ' + list.length + '개 · 이름 하나에 하나씩 · 최근 순서 · 이 주에 이미 있는 이름은 흐리게</span></div>' +
      (list.length ? '<ul>' + list.map(function (x, i) {
        var dup = !!have[key(x.name)];
        return '<li' + (dup ? ' class="is-dup"' : '') + '><label><input type="checkbox" data-ho-lib="' + i + '"' + (x._on ? ' checked' : '') + (dup ? ' disabled' : '') + '>' +
          (x.cover ? '<img src="' + esc(x.cover) + '" alt="">' : '<span class="ho-lib__nc">' + (kindNew(x.kind) === 'gift' ? '🎁' : x.has_file ? '📄' : '▢') + '</span>') +
          '<span class="ho-lib__t"><b>' + esc(x.name) + '</b><small>' + esc(KNAME[x.kind] || '기타') + (x.has_file ? ' · ' + esc(String(x.ext || '').toUpperCase()) : ' · 실물') +
          ' · ' + esc(md(x.week)) + ' 주 · ' + esc(x['class'] || '') + (dup ? ' · 이미 있음' : '') + '</small>' +
          (x.descr ? '<small>' + esc(x.descr) + '</small>' : '') + '</span></label></li>';
      }).join('') + '</ul>' : '<p class="panel__hint">아직 보관함에 자료가 없습니다.</p>') +
      '<div class="ho-lib__go"><button type="button" class="btn btn--sm btn--primary" data-ho="libadd">고른 자료 넣기</button><button type="button" class="btn btn--sm btn--ghost" data-ho="lib">닫기</button></div></div>';
  }
  function libToggle() {
    S.libOpen = !S.libOpen;
    if (S.libOpen) { S.physOpen = false; paintPhys(); }
    paintLib();
    if (!S.libOpen || S.lib) return Promise.resolve();
    return Promise.resolve(sb().rpc('class_file_library', { p_limit: 60 })).then(function (r) {
      S.lib = r && r.error ? { error: isMissing(r.error) ? NEED_234 + ' (보관함)' : '보관함을 읽지 못했습니다 — ' + r.error.message, list: [] }
        : { list: Array.isArray(r && r.data) ? r.data : [] };
      paintLib();
    }, function () { S.lib = { error: '보관함을 읽지 못했습니다', list: [] }; paintLib(); });
  }
  function libAdd() {
    var picks = ((S.lib && S.lib.list) || []).filter(function (x) { return x._on; });
    if (!picks.length) { toast('넣을 자료를 골라 주세요', 'bad'); return Promise.resolve(0); }
    return copyRows(picks, '보관함에서').then(function (n) {
      if (n) { S.lib.list.forEach(function (x) { x._on = false; }); S.libOpen = false; paintLib(); }
      return n;
    });
  }

  /* ---------- 지난주 그대로 ---------- */
  function lastWeek() {
    var h = H();
    if (!h || !h.cls || !h.week) { toast('반과 주차를 먼저 골라 주세요', 'bad'); return Promise.resolve(0); }
    return Promise.resolve(sb().from('class_files').select('*').eq('class_name', h.cls).lt('week_start', h.week).order('week_start', { ascending: false }).limit(200)).then(function (r) {
      if (r.error) { msg('지난 자료를 읽지 못했습니다 — ' + r.error.message, true); return 0; }
      var rows = r.data || [];
      if (!rows.length) { msg(h.cls + ' — 앞 수업 주에 올린 자료가 없습니다', true); return 0; }
      var wk = rows[0].week_start;
      rows = rows.filter(function (f) { return f.week_start === wk; })
        .sort(function (a, b) { return String(a.created_at || '').localeCompare(String(b.created_at || '')) || ((a.sort || 0) - (b.sort || 0)); })
        .map(function (f) { return Object.assign({}, f, { has_file: !!f.path }); });
      var label = (window.Store && Store.lessonLabel ? Store.lessonLabel(h.cls, wk) : md(wk) + ' 주') || (md(wk) + ' 주');
      return copyRows(rows, '지난 수업(' + label + ')에서');
    });
  }

  /* ---------- 복사 — 이 반 이 수업 주로 (같은 이름은 건너뜀 · 파일은 보관함 안에서 새 이름으로 복사) ---------- */
  function copyRows(rows, from) {
    var h = H();
    if (!h || !h.cls || !h.week) { toast('반과 주차를 먼저 골라 주세요', 'bad'); return Promise.resolve(0); }
    if (S.busy) { toast('넣는 중입니다. 끝난 뒤 다시 해 주세요', 'bad'); return Promise.resolve(0); }
    /* 이미 이번 회차에 들어와 있는 자료는 건너뜀 — 이 반 같은 이름 + (4반 공통이면) 묶음 같은 회차의 같은 이름 · 꼬리표 (20261228n · migration-246)
       다른 반에서 먼저 불러왔으면 「목동 PGA에서 이미 불러왔어요」 */
    var have = {}, todo = [], skip = 0, other = '';
    h.files.forEach(function (f) { have[key(f.name)] = f; });
    rows.forEach(function (x) {
      var k = key(x.name);
      if (!k || have[k]) { skip++; var e = have[k]; if (e && e.hg_origin && e.hg_origin !== h.cls && !e.hg_local && !other) other = e.hg_origin; return; }
      have[k] = 1; todo.push(x);
    });
    var hgLocal = window.Hg && Hg.scopeLocal ? Hg.scopeLocal() === true : false;
    var pre = !todo.length || !window.Hg || !Hg.dupFind ? Promise.resolve(todo.map(function () { return null; }))
      : Hg.dupFind(h.cls, h.week, hgLocal, todo.map(function (x) { return { t: 'file', name: String(x.name).trim().slice(0, 120), kind: kindNew(x.kind) }; }));
    S.busy = true;   /* 찾는 동안 또 누르지 않게 */
    return pre.then(function (hits) {
      S.busy = false;
      todo = todo.filter(function (x, i) {
        var hh = hits[i];
        if (!hh) return true;
        skip++; if (hh.cls && hh.cls !== h.cls && !other) other = hh.cls;
        return false;
      });
      return copyGo(h, todo, skip, other, from);
    }, function () { S.busy = false; return 0; });
  }
  function skipText(skip) { return skip ? skip + '개는 이미 있어서 건너뜀' : ''; }
  function copyGo(h, todo, skip, other, from) {
    if (!todo.length) {
      msg(other ? other + '에서 이미 불러왔어요 — ' + skipText(skip) : from + ' 넣을 자료가 없습니다' + (skip ? ' — ' + skipText(skip) : ''), true);
      return Promise.resolve(0);
    }
    var bytes = todo.reduce(function (n, x) { return n + (x.has_file || x.path ? (x.bytes || 0) : 0); }, 0);
    if (h.usage && h.usage.limit && (h.usage.bytes || 0) + bytes > h.usage.limit) { toast('저장 공간이 모자랍니다. 지난 파일을 정리한 뒤 다시 해 주세요', 'bad'); return Promise.resolve(0); }
    S.busy = true;
    msg(from + ' 넣는 중… 0 / ' + todo.length);
    var stg = sb().storage.from(BUCKET), done = 0, fails = [], base = h.files.length;
    var chain = todo.reduce(function (p, x, i) {
      return p.then(function () {
        var row = {
          class_name: h.cls, week_start: h.week, kind: kindNew(x.kind), name: String(x.name).trim().slice(0, 120),
          descr: String(x.descr || '').slice(0, 300), pages: kindNew(x.kind) === 'gift' ? '' : String(x.pages || '').slice(0, 60),
          cover: x.cover || '', sort: base + i + 1, orig_name: x.orig_name || '', ext: '', mime: '', bytes: 0, path: null
        };
        var made = [];
        var step = Promise.resolve();
        if (x.path) {
          var np = h.week + '/' + uuid() + '.' + String(x.ext || '').toLowerCase();
          step = Promise.resolve(stg.copy(x.path, np)).then(function (c) {
            if (c && c.error) throw new Error('파일을 복사하지 못했습니다 — ' + c.error.message);
            made.push(np);
            Object.assign(row, { ext: x.ext, mime: x.mime || '', bytes: x.bytes, path: np });
            if (!x.thumb_path || !window.FileThumb) return null;
            var nt = FileThumb.pathOf(np);
            return Promise.resolve(stg.copy(x.thumb_path, nt)).then(function (c2) {
              if (c2 && !c2.error) { made.push(nt); row.thumb_path = nt; row.thumb_bytes = x.thumb_bytes || 0; }
            }, function () { return null; });
          });
        }
        return step.then(function () {
          return sb().from('class_files').insert(Object.assign(row, hgScope())).select();
        }).then(function (r) {
          if (r.error) {
            var er = new Error(isMissing(r.error) ? NEED_234 : r.error.message);
            return (made.length ? Promise.resolve(stg.remove(made)).catch(function () {}) : Promise.resolve()).then(function () { throw er; });
          }
          done++;
        }).catch(function (e) { fails.push(x.name + ' — ' + ((e && e.message) || '')); }).then(function () {
          msg(from + ' 넣는 중… ' + (done + fails.length) + ' / ' + todo.length);
        });
      });
    }, Promise.resolve());
    return chain.then(function () {
      S.busy = false;
      return Weekly.reloadFiles().catch(function () {}).then(function () {
        msg(from + ' ' + done + '개를 넣었습니다' + (skip ? ' (' + skipText(skip) + (other ? ' · ' + other + '에서 이미 불러옴' : '') + ')' : '') +
          (fails.length ? ' · 못 넣은 자료: ' + fails.join(' / ') : ' — 꼬리표 · 설명 · 쪽수를 확인해 주세요'), !!fails.length && !done);
        if (done) toast(done + '개 자료를 넣었습니다', 'good');
        return done;
      });
    });
  }

  /* ---------- 🖨️ 배부용 인쇄 ---------- */
  var P = { mode: 'class', notice: null, data: null, fit: null, students: [] };
  function lessonInfo(cls, week) {
    var L = window.Store && Store.lessonOf ? Store.lessonOf(cls, week) : null;
    var date = L && L.date && !L.canceled ? L.date : '';
    var lesson = date ? Store.dateWithDow(date) : '';
    var next = '';
    if (date && window.Lesson) {
      for (var i = 0; i < 8 && !next; i++) {
        var L2 = Store.lessonOf(cls, Lesson.addDays(week, 7 * i));
        if (!L2 || L2.canceled) continue;
        var ds = (L2.days && L2.days.length ? L2.days : [L2.date]).filter(function (x) { return x && x > date; }).sort();
        if (ds.length) next = Store.dateWithDow(ds[0]);
      }
    }
    var t = S.info && S.info.start ? String(S.info.start).slice(0, 5) : '';
    return { lesson: lesson, next: next ? next + (t ? ' ' + t : '') : '' };
  }
  function classStudents(cls) {
    return (window.Store ? Store.activeStudents() : []).filter(function (s) { return (s.className || '') === cls; })
      .sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ko'); });
  }
  function videoUrl(h) {
    var v = (h.videos || []).filter(function (x) { return x && x.id && String(x.url || '').trim() && !(x.student_ids || []).length && x.part !== 'makeup'; })
      .sort(function (a, b) { var o = { full: 0, '1': 1, '2': 2 }; return (o[a.part] == null ? 3 : o[a.part]) - (o[b.part] == null ? 3 : o[b.part]); })[0];
    return v ? String(v.url).trim() : '';
  }
  function printData(pages) {
    var h = H(), li = lessonInfo(h.cls, h.week);
    return {
      cls: h.cls, lesson: li.lesson, next: li.next,
      files: h.files.map(function (f) { return { kind: f.kind, name: f.name, descr: f.descr, pages: f.pages, img: h.cover(f) }; }),
      notice: P.notice, contact: S.info && S.info.contact ? S.info.contact : '',
      qrUrl: videoUrl(h), pages: pages || null
    };
  }
  function printOpen() {
    var h = H();
    if (!h || !h.cls || !h.week) { toast('반과 주차를 먼저 골라 주세요', 'bad'); return Promise.resolve(); }
    if (h.course) { toast('과정 화면에서는 반을 골라서 인쇄해 주세요', 'bad'); return Promise.resolve(); }
    if (!window.Handout) return Promise.resolve();
    P.notice = null; P.fit = null;
    P.students = classStudents(h.cls);
    var dlg = $('#hoPrintModal');
    paintPrint('불러오는 중…');
    if (dlg && !dlg.open) { if (window.Layer) Layer.show(dlg); else if (dlg.showModal) dlg.showModal(); }
    return Promise.resolve(sb().from('class_notices').select('*').eq('class_name', h.cls).eq('week_start', h.week)).then(function (r) {
      var n = r && !r.error && r.data && r.data[0];
      P.notice = n && n.visible !== false ? n : null;
    }, function () { P.notice = null; }).then(function () { paintPrint(); });
  }
  function fitText(f) {
    if (!f) return '<span class="muted-note">한 장 맞추는 중…</span>';
    var steps = ['', ' (표지를 작게 해서)', ' (표지 작게 · 설명 한 줄로)', ' (표지 작게 · 설명 한 줄 · 두 줄 배치로)'];
    if (!f.over) return '<span class="ho-fit ho-fit--ok">✅ A4 한 장에 맞아요' + steps[f.level] + '</span>';
    return '<span class="ho-fit ho-fit--over">⚠️ 한 장을 넘습니다 — 지금은 전체를 ' + Math.round(f.zoom * 100) + '%로 줄였어요' + (f.zoom <= 0.5 ? ' (더 줄이면 읽기 어려워 2장이 될 수 있어요)' : '') + '. ' +
      (f.tall.length ? '줄이면 좋은 자료: <b>' + f.tall.map(esc).join(' · ') + '</b> (설명을 줄이거나 빼 주세요)' : '자료나 공지를 줄여 주세요') + '</span>';
  }
  function paintPrint(wait) {
    var body = $('#hoPrintBody'), h = H();
    if (!body || !h) return;
    var n = P.students.length;
    body.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="hoPmTitle">🖨️ 배부용 인쇄 — ' + esc(h.cls) + ' · ' + esc(lessonInfo(h.cls, h.week).lesson || md(h.week) + ' 주') + '</h2></div>' +
      (wait ? '<p class="panel__hint">' + esc(wait) + '</p>' :
      '<div class="ho-pm__mode" role="radiogroup" aria-label="인쇄 방식">' +
        '<label><input type="radio" name="hoPmMode" value="class"' + (P.mode === 'class' ? ' checked' : '') + '> 반 공용 1장 <small>QR = 그 주 수업 영상' + (videoUrl(h) ? '' : ' (영상이 없어 QR 없음)') + '</small></label>' +
        '<label><input type="radio" name="hoPmMode" value="student"' + (P.mode === 'student' ? ' checked' : '') + (n ? '' : ' disabled') + '> 학생별 1장씩 <small>' + n + '명 · 이름 + 그 학생 러닝노트 QR (인쇄할 때 만들어요)</small></label>' +
      '</div>' +
      '<p class="ho-pm__fit" id="hoPmFit">' + fitText(P.fit) + '</p>' +
      (h.files.length ? '' : '<p class="wk-err">이 수업 주에 배부 자료가 없습니다 — 공지 · 문의처만 나옵니다</p>') +
      '<div class="ho-pm__frame"><iframe id="hoPmFrame" title="배부용 인쇄 미리보기"></iframe></div>' +
      '<div class="modal__foot"><button type="button" class="btn btn--primary" data-ho="pmgo">🖨️ 인쇄</button><button type="button" class="btn btn--ghost" data-ho="pmclose">닫기</button></div>');
    if (wait) return;
    /* 미리보기 — 학생별은 이름 · QR 자리만 (진짜 이름 · 링크는 인쇄 창에서만) */
    var doc = Handout.printDoc(printData(P.mode === 'student' ? [{ name: '(학생 이름)', url: null }] : null));
    var fr = $('#hoPmFrame');
    if (!fr) return;
    fr.onload = function () { readFit(fr); };
    fr.srcdoc = doc;
    P.data = doc;
  }
  function readFit(fr) {
    try {
      var R = fr.contentDocument && fr.contentDocument.documentElement;
      if (!R || !R.getAttribute('data-fit')) return;
      P.fit = { level: +R.getAttribute('data-fit') || 0, over: R.getAttribute('data-over') === '1', zoom: +R.getAttribute('data-zoom') || 1,
                tall: (function () { try { return JSON.parse(R.getAttribute('data-tall') || '[]'); } catch (e) { return []; } })() };
      var el = $('#hoPmFit'); if (el) el.innerHTML = fitText(P.fit);
    } catch (e) {}
  }
  function printGo() {
    var h = H();
    if (!h) return Promise.resolve(false);
    var w = window.open('', '_blank');
    if (!w) { toast('팝업이 막혀 있습니다 — 이 사이트의 팝업을 허용해 주세요', 'bad'); return Promise.resolve(false); }
    var write = function (html) { w.document.open(); w.document.write(html); w.document.close(); setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 500); };
    if (P.mode !== 'student') { write(Handout.printDoc(printData(null))); return Promise.resolve(true); }
    w.document.write('<!doctype html><meta charset="utf-8"><title>준비 중</title><p style="font-family:sans-serif;padding:20px">학생별 인쇄본을 만드는 중…</p>');
    var list = P.students.slice(), pages = [];
    var mk = window.UI && UI.ensureStudentLink;
    if (!mk || !window.Store || !Store.hubUrl) { w.close(); toast('학생 링크를 만들 수 없습니다', 'bad'); return Promise.resolve(false); }
    return list.reduce(function (p, s) {
      return p.then(function () {
        return Promise.resolve(mk(s.id)).then(function (code) { pages.push({ name: s.name || '', url: code ? Store.hubUrl(code, 'home') : '' }); },
          function () { pages.push({ name: s.name || '', url: '' }); });
      });
    }, Promise.resolve()).then(function () {
      write(Handout.printDoc(printData(pages)));
      pages = null;
      return true;
    });
  }

  /* ---------- 누르기 ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-ho]');
    if (!b) return;
    var k = b.getAttribute('data-ho');
    if (k === 'phys') { S.physOpen = !S.physOpen; if (S.physOpen) { S.libOpen = false; paintLib(); } paintPhys(); return; }
    if (k === 'physadd') { physAdd(); return; }
    if (k === 'lib') { libToggle(); return; }
    if (k === 'libadd') { libAdd(); return; }
    if (k === 'last') { lastWeek(); return; }
    if (k === 'pmgo') { printGo(); return; }
    if (k === 'pmclose') { var d = $('#hoPrintModal'); if (d && d.open) d.close(); return; }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.hasAttribute && t.hasAttribute('data-ho-lib')) { var x = S.lib && S.lib.list[+t.getAttribute('data-ho-lib')]; if (x) x._on = t.checked; return; }
    if (t.id === 'hoContactIn') { saveContact(t.value); return; }
    if (t.id === 'hoPhPhoto') { var nm = $('#hoPhPhotoName'); if (nm) nm.textContent = t.files && t.files[0] ? t.files[0].name : '사진 없음'; return; }
    if (t.name === 'hoPmMode') { P.mode = t.value === 'student' ? 'student' : 'class'; P.fit = null; paintPrint(); }
  });
  var pb = document.getElementById('btnHoPrint');
  if (pb) pb.addEventListener('click', function () { printOpen(); });

  window.HandoutAdmin = { render: render, physAdd: physAdd, libToggle: libToggle, libAdd: libAdd, lastWeek: lastWeek, copyRows: copyRows,
                          saveContact: saveContact, printOpen: printOpen, printGo: printGo, printData: printData, _s: function () { return { S: S, P: P }; } };
})();

/* ============================================================
   week-note-admin.js — 코치룸 「📋 이번 주 알림장」 편집 (20261227g · migration-231 · 더보기)

   · 반 고르기(여러 반을 한 번에 같은 내용으로) + 주 고르기(월 ~ 일 · ◀ ▶)
   · 이번 주 받은 자료 — PDF · 사진을 올리면 표지(PDF 는 첫 쪽)를 저절로 · 꼬리표(필수 과제 · 선택 과제 · 정규 교재)를 안 고르면 저장 안 됨
       「원장님이 채울 칸」(이름이 빈 자료 칸)은 학생 화면 · 인쇄본에 보이지 않는다
   · 요일별 스케줄 — [앱에서 채우기]: 그 반 학생들의 앱 숙제인증 기록(app_records.lite)에서 그 주 날짜 · 지문 제목 · 갈래 · 출처 · 쪽수 · 할 일은 직접
   · [미리보기] 학생 화면 그대로(390px) · [인쇄용 보기 · 인쇄] 반 공용 A4 한 장(학생 정보 · 제출 기록 없음 · PDF 저장은 인쇄 창에서)
   · [공개] 전에는 학생 · 학부모에게 안 보인다 · 「지난 알림장」으로 지난 주 것 넘겨 보기
   ============================================================ */
(function (global) {
  'use strict';

  function sb() { return SB.client; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function dt(s) { var p = String(s || '').split('-'); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }
  function monday(s) { var d = dt(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); }
  function add(s, n) { var d = dt(s); d.setDate(d.getDate() + n); return ymd(d); }
  function md(s) { var d = dt(s); return (d.getMonth() + 1) + '/' + d.getDate(); }
  function todayK() { return ymd(new Date(Date.now() + (9 * 60 + new Date().getTimezoneOffset()) * 60000)); }
  function toast(m) { if (global.UI && UI.toast) UI.toast(m); }
  var TAGS = [['must', '필수 과제'], ['opt', '선택 과제'], ['book', '정규 교재'], ['gift', '개강 선물']];   /* gift — 학생 화면 「🎁 개강 선물」 묶음 (20261227h · migration-232) */
  var TAG_KEYS = TAGS.map(function (t) { return t[0]; });
  var DEF_HEAD = '이번 주는 이렇게 달려요';

  var S = { cls: [], week: '', classes: [], note: null, items: [], days: [], head: DEF_HEAD, notice: '', published: false, past: [], msg: '', busy: false, pv: false };

  function dlg() {
    var d = document.getElementById('weekNoteModal');
    if (d) return d;
    d = document.createElement('dialog');
    d.id = 'weekNoteModal'; d.className = 'modal modal--wide wna'; d.setAttribute('aria-label', '이번 주 알림장');
    d.innerHTML = '<div class="modal__head"><h2 class="modal__title">📋 이번 주 알림장</h2><button type="button" class="btn btn--sm" data-wna="close">닫기</button></div>' +
      '<div class="modal__body" id="wnaBody"></div>' +
      '<div class="modal__foot wna-foot"><span class="field__hint" id="wnaMsg" role="status"></span><div class="spacer"></div>' +
        '<button type="button" class="btn" data-wna="preview">미리보기</button>' +
        '<button type="button" class="btn" data-wna="print">🖨️ 인쇄용 보기 · 인쇄</button>' +
        '<button type="button" class="btn" data-wna="save">저장</button>' +
        '<button type="button" class="btn btn--primary" data-wna="publish">공개</button></div>';
    document.body.appendChild(d);
    d.addEventListener('click', onClick);
    d.addEventListener('input', onInput);
    d.addEventListener('change', onChange);
    return d;
  }

  /* ---------- 열기 · 읽기 ---------- */
  function open(cls, week) {
    var d = dlg();
    S.week = monday(week || todayK());
    S.pv = false;
    return loadClasses().then(function () {
      if (cls) { S.cls = [].concat(cls); return null; }
      return draftClasses();
    }).then(function () {
      paint();
      if (!d.open) (global.Layer ? Layer.show(d) : d.showModal());
      return load();
    });
  }
  /* 현강 반만 (온라인 반 · 보관된 반 빼고) — 학생 창 반 고르기와 같은 기준(OnlineClass.isOnline · kind) */
  function isOnline(c) { return c.kind === 'online' || !!(global.OnlineClass && OnlineClass.isOnline && OnlineClass.isOnline(c.name)); }
  function loadClasses() {
    return Promise.resolve(sb().from('classes').select('name,kind,lesson_dow,extra_dows,first_lesson,end_on,start_time,end_time,archived')).then(function (r) {
      S.classes = (r && !r.error && r.data || []).filter(function (c) { return !c.archived && c.name && !isOnline(c); }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
    }, function () { S.classes = []; });
  }
  /* 처음 열 때 — 아무 반도 자동으로 고르지 않는다 · 그 주 알림장(초안 포함)이 이미 있는 반만 먼저 체크 */
  function draftClasses() {
    S.cls = [];
    return Promise.resolve(sb().from('week_notes').select('class_name').eq('week', S.week)).then(function (r) {
      var have = (r && !r.error && r.data || []).map(function (x) { return x.class_name; });
      S.cls = S.classes.map(function (c) { return c.name; }).filter(function (n) { return have.indexOf(n) >= 0; });
    }, function () { S.cls = []; });
  }
  function load() {
    var c0 = S.cls[0];
    S.note = null; S.items = []; S.days = []; S.head = DEF_HEAD; S.notice = ''; S.published = false; S.past = []; S.msg = '';
    if (!c0) { paint(); return Promise.resolve(); }
    S.busy = true; paint();
    return Promise.all([
      Promise.resolve(sb().from('week_notes').select('*').eq('class_name', c0).eq('week', S.week)),
      Promise.resolve(sb().from('week_notes').select('week,published').eq('class_name', c0).lt('week', S.week).order('week', { ascending: false }).limit(8))
    ]).then(function (x) {
      S.busy = false;
      var r = x[0], n = r && !r.error && r.data && r.data[0];
      if (r && r.error) S.msg = /week_notes|does not exist|schema cache/i.test(r.error.message || '') ? 'migration-231 SQL 을 먼저 실행해 주세요' : '불러오지 못했어요';
      if (n) {
        S.note = n; S.head = n.head || DEF_HEAD; S.notice = n.notice || ''; S.published = !!n.published;
        S.items = (n.items || []).map(function (it) { return Object.assign({}, it); });
        S.days = (n.days || []).map(function (y) { return Object.assign({}, y); });
      } else {
        S.items = [{ tag: 'must', name: '', desc: '', pages: '', cover: '' }];
      }
      S.past = (x[1] && !x[1].error && x[1].data) || [];
      paint();
    }, function () { S.busy = false; S.msg = '불러오지 못했어요'; paint(); });
  }

  /* ---------- 그리기 ---------- */
  function paint() {
    var b = document.getElementById('wnaBody');
    if (!b) return;
    var to = add(S.week, 6);
    var h = '<div class="wna-top">' +
      '<fieldset class="wna-cls"><legend>반 고르기 <small>(여러 반을 고르면 같은 내용으로 함께 저장돼요)</small></legend>' +
        (S.classes.length ? S.classes.map(function (c) {
          return '<label class="wna-ck"><input type="checkbox" data-wna-cls="' + esc(c.name) + '"' + (S.cls.indexOf(c.name) >= 0 ? ' checked' : '') + '> ' + esc(c.name) + '</label>';
        }).join('') : '<p class="muted-note">반이 없어요</p>') + '</fieldset>' +
      '<div class="wna-week"><button type="button" class="btn btn--sm" data-wna="prev" aria-label="지난 주">◀</button>' +
        '<label class="wna-wk"><span>주</span><input type="date" class="input input--sm" data-wna-week value="' + esc(S.week) + '"></label>' +
        '<b class="num">' + esc(md(S.week)) + '(월) ~ ' + esc(md(to)) + '(일)</b>' +
        '<button type="button" class="btn btn--sm" data-wna="next" aria-label="다음 주">▶</button>' +
        '<span class="wna-state ' + (S.published ? 'is-pub' : '') + '">' + (S.note ? (S.published ? '공개 중' : '공개 전') : '새로 만들기') + '</span></div>' +
      (S.past.length ? '<div class="wna-past"><span>지난 알림장</span>' + S.past.map(function (p) {
        return '<button type="button" class="btn btn--sm btn--ghost" data-wna-go="' + esc(p.week) + '">' + esc(md(p.week)) + ' 주' + (p.published ? '' : ' (공개 전)') + '</button>';
      }).join('') + '</div>' : '') +
      '</div>';
    if (!S.cls.length) { b.innerHTML = h + '<p class="wna-pick" role="status">👆 알림장을 만들 반을 골라 주세요 (여러 반을 고르면 같은 내용으로 함께 저장돼요)</p>'; var m0 = document.getElementById('wnaMsg'); if (m0) m0.textContent = S.msg || ''; return; }
    if (S.busy) { b.innerHTML = h + '<p class="muted-note">불러오는 중…</p>'; return; }
    h += '<label class="field"><span class="field__label">한 줄 머리말</span><input class="input" data-wna-f="head" maxlength="80" value="' + esc(S.head) + '"></label>';
    /* 자료 */
    h += '<section class="wna-sec"><h3>이번 주 받은 자료 <small>꼬리표를 꼭 골라 주세요</small></h3>' + S.items.map(function (it, i) {
      var fill = !String(it.name || '').trim();
      return '<div class="wna-it' + (fill ? ' is-fill' : '') + (!it.tag ? ' is-bad' : '') + '" data-wna-i="' + i + '">' +
        '<div class="wna-cv">' + (it.cover ? '<img src="' + esc(it.cover) + '" alt="표지">' : '<span>표지 없음</span>') +
          '<label class="btn btn--sm">PDF · 사진 올리기<input type="file" accept="application/pdf,image/*" data-wna-file="' + i + '" hidden></label>' +
          (it.cover ? '<button type="button" class="btn btn--sm btn--ghost" data-wna-nocover="' + i + '">표지 빼기</button>' : '') + '</div>' +
        '<div class="wna-if">' +
          '<div class="wna-tags" role="radiogroup" aria-label="꼬리표">' + TAGS.map(function (t) {
            return '<label class="wna-tag wna-tag--' + t[0] + '"><input type="radio" name="wnaTag' + i + '" data-wna-tag="' + i + '" value="' + t[0] + '"' + (it.tag === t[0] ? ' checked' : '') + '> ' + t[1] + '</label>';
          }).join('') + '</div>' +
          (fill ? '<p class="wna-fill">✍️ 원장님이 채울 칸 — 이름을 적어야 학생 화면에 보여요</p>' : '') +
          '<input class="input" placeholder="자료 이름" data-wna-it="' + i + '" data-k="name" value="' + esc(it.name || '') + '">' +
          '<input class="input" placeholder="한 줄 설명" data-wna-it="' + i + '" data-k="desc" value="' + esc(it.desc || '') + '">' +
          (it.tag === 'gift' ? '' : '<input class="input" placeholder="쪽수 · 기간 (예: 21 ~ 75쪽)" data-wna-it="' + i + '" data-k="pages" value="' + esc(it.pages || '') + '">') +
          '<button type="button" class="btn btn--sm btn--ghost" data-wna-del="' + i + '">이 자료 빼기</button>' +
        '</div></div>';
    }).join('') + '<button type="button" class="btn btn--sm" data-wna="additem">+ 자료 더하기</button></section>';
    /* 스케줄 */
    var days = S.days;
    h += '<section class="wna-sec"><h3>요일별 스케줄 <small>[앱에서 채우기]는 날짜 · 지문 제목을 그 반 앱 숙제인증에서 가져와요</small></h3>' +
      '<div class="wna-dtools"><button type="button" class="btn btn--sm" data-wna="fromapp">📲 앱에서 채우기</button><button type="button" class="btn btn--sm" data-wna="addday">+ 줄 더하기</button></div>' +
      '<div class="wna-days">' + days.map(function (x, i) {
        var f = function (k, ph, w) { return '<input class="input input--sm" placeholder="' + ph + '" data-wna-d="' + i + '" data-k="' + k + '" value="' + esc(x[k] || '') + '"' + (w ? ' style="width:' + w + '"' : '') + '>'; };
        return '<div class="wna-day" data-wna-day="' + i + '">' +
          '<input type="date" class="input input--sm" data-wna-d="' + i + '" data-k="d" value="' + esc(x.d || '') + '" aria-label="날짜">' +
          '<input type="date" class="input input--sm" data-wna-d="' + i + '" data-k="d2" value="' + esc(x.d2 || '') + '" aria-label="끝 날짜(이틀짜리일 때만)" title="이틀짜리일 때만 — 끝 날짜">' +
          f('genre', '갈래') + f('title', '지문 제목') + f('source', '출처') + f('pages', '쪽수') + f('todo', '그날 할 일') +
          '<button type="button" class="btn btn--sm btn--ghost" data-wna-dd="' + i + '" aria-label="이 줄 빼기">✕</button></div>';
      }).join('') + (days.length ? '' : '<p class="muted-note">아직 줄이 없어요 — [앱에서 채우기] 또는 [+ 줄 더하기]</p>') + '</div></section>';
    h += '<label class="field"><span class="field__label">공지 (여러 줄)</span><textarea class="input" rows="4" data-wna-f="notice" maxlength="1200">' + esc(S.notice) + '</textarea></label>';
    h += '<div class="wna-pv" id="wnaPv"' + (S.pv ? '' : ' hidden') + '><p class="field__label">학생 · 학부모 화면 미리보기 (휴대폰 390px)</p><div class="wna-phone" id="wnaPhone"></div></div>';
    b.innerHTML = h;
    var msg = document.getElementById('wnaMsg'); if (msg) msg.textContent = S.msg || '';
    var pb = document.querySelector('#weekNoteModal [data-wna="publish"]'); if (pb) pb.textContent = S.published ? '공개 취소' : '공개';
    if (S.pv) paintPv();
  }
  function view(withStatus) {
    var c = S.classes.filter(function (x) { return x.name === S.cls[0]; })[0] || {};
    return { ok: true, week: S.week, to: add(S.week, 6), today: todayK(), class: S.cls[0] || '', head: S.head, notice: S.notice,
             items: S.items, days: S.days, status: withStatus || {}, next: nextLesson(c) };
  }
  function nextLesson(c) {
    if (c.lesson_dow == null) return null;
    var t = S.week, dows = [c.lesson_dow].concat(c.extra_dows || []);   /* 20261227h — 오늘이 아니라 보고 있는 주(월)부터 */
    for (var i = 0; i < 21; i++) {
      var d = add(t, i);
      if (dows.indexOf(dt(d).getDay()) >= 0 && (!c.first_lesson || d >= c.first_lesson) && (!c.end_on || d <= c.end_on))
        return { d: d, start: String(c.start_time || '').slice(0, 5), end: String(c.end_time || '').slice(0, 5) };
    }
    return null;
  }
  function paintPv() {
    var p = document.getElementById('wnaPhone');
    if (!p || !global.WeekNote) return;
    var v = view();
    p.innerHTML = WeekNote.html(v);
    WeekNote.bind(p, v);
  }

  /* ---------- 고치기 ---------- */
  function onInput(e) {
    var t = e.target;
    if (t.hasAttribute('data-wna-f')) { S[t.getAttribute('data-wna-f')] = t.value; }
    else if (t.hasAttribute('data-wna-it')) { S.items[+t.getAttribute('data-wna-it')][t.getAttribute('data-k')] = t.value; }
    else if (t.hasAttribute('data-wna-d')) { S.days[+t.getAttribute('data-wna-d')][t.getAttribute('data-k')] = t.value; }
    else return;
    if (S.pv) paintPv();
  }
  function onChange(e) {
    var t = e.target;
    if (t.hasAttribute('data-wna-cls')) {
      var n = t.getAttribute('data-wna-cls');
      S.cls = S.cls.filter(function (x) { return x !== n; });
      if (t.checked) S.cls.push(n);
      S.cls.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
      if (t.checked && S.cls[0] === n || !t.checked && S.cls.length) load(); else paint();
      return;
    }
    if (t.hasAttribute('data-wna-week')) { if (t.value) { S.week = monday(t.value); load(); } return; }
    if (t.hasAttribute('data-wna-tag')) { S.items[+t.getAttribute('data-wna-tag')].tag = t.value; paint(); return; }
    if (t.hasAttribute('data-wna-file')) { var f = t.files && t.files[0]; if (f) coverFrom(+t.getAttribute('data-wna-file'), f); return; }
  }
  function onClick(e) {
    var b = e.target.closest('[data-wna],[data-wna-go],[data-wna-del],[data-wna-dd],[data-wna-nocover]');
    if (!b) return;
    if (b.hasAttribute('data-wna-go')) { S.week = b.getAttribute('data-wna-go'); load(); return; }
    if (b.hasAttribute('data-wna-del')) { S.items.splice(+b.getAttribute('data-wna-del'), 1); paint(); return; }
    if (b.hasAttribute('data-wna-dd')) { S.days.splice(+b.getAttribute('data-wna-dd'), 1); paint(); return; }
    if (b.hasAttribute('data-wna-nocover')) { S.items[+b.getAttribute('data-wna-nocover')].cover = ''; paint(); return; }
    var k = b.getAttribute('data-wna');
    if (k === 'close') { document.getElementById('weekNoteModal').close(); return; }
    if (k === 'prev') { S.week = add(S.week, -7); load(); return; }
    if (k === 'next') { S.week = add(S.week, 7); load(); return; }
    if (k === 'additem') { S.items.push({ tag: '', name: '', desc: '', pages: '', cover: '' }); paint(); return; }
    if (k === 'addday') { var last = S.days.length ? S.days[S.days.length - 1].d2 || S.days[S.days.length - 1].d : add(S.week, -1); S.days.push({ d: last < add(S.week, 6) ? add(last, 1) : add(S.week, 6), d2: '', genre: '', title: '', source: '', pages: '', todo: '' }); paint(); return; }
    if (k === 'fromapp') { fromApp(); return; }
    if (k === 'preview') { S.pv = !S.pv; paint(); var pv = document.getElementById('wnaPv'); if (pv && S.pv && pv.scrollIntoView) pv.scrollIntoView({ block: 'start' }); return; }
    if (k === 'print') { printOpen(); return; }
    if (k === 'save') { save(S.published); return; }
    if (k === 'publish') { save(!S.published); return; }
  }

  /* 표지 — PDF 는 첫 쪽 · 사진은 줄여서 (FileThumb · 배부 자료 첫 페이지 그림과 같은 도구) */
  function coverFrom(i, file) {
    var ext = String(file.name || '').split('.').pop().toLowerCase();
    if (file.type === 'application/pdf') ext = 'pdf';
    if (!global.FileThumb || !FileThumb.can(ext)) { S.msg = 'PDF · JPG · PNG 만 표지로 만들 수 있어요'; paint(); return; }
    S.msg = '표지 만드는 중…'; paint();
    Promise.resolve(FileThumb.make(file, ext)).then(function (blob) {
      if (!blob) throw new Error('표지를 만들지 못했어요');
      return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result || '')); }; r.onerror = rej; r.readAsDataURL(blob); });
    }).then(function (u) {
      if (!/^data:image\/(jpeg|png);base64,/.test(u) || u.length > 300000) throw new Error('표지 그림이 너무 커요');
      S.items[i].cover = u;
      if (!String(S.items[i].name || '').trim()) S.items[i].name = String(file.name || '').replace(/\.[^.]+$/, '');
      S.msg = '표지를 넣었어요 — 꼬리표를 확인하고 [저장]해 주세요'; paint();
    }).catch(function (er) { S.msg = (er && er.message) || '표지를 만들지 못했어요'; paint(); });
  }

  /* 앱에서 채우기 — 그 반 학생들 앱 기록(최근 120일 가벼운 기록)에서 그 주 날짜 · 회차 제목 (가장 많은 학생이 가진 것) */
  function fromApp() {
    var c0 = S.cls[0];
    var ids = (global.UI && UI.activeStudents ? UI.activeStudents() : []).filter(function (s) { return s.className === c0; }).map(function (s) { return s.id; });
    if (!ids.length) { S.msg = '이 반 학생이 없어요'; paint(); return; }
    S.msg = '앱 기록 읽는 중…'; paint();
    Promise.resolve(sb().from('app_records').select('student_id,lite').in('student_id', ids.slice(0, 200))).then(function (r) {
      var to = add(S.week, 6), cnt = {};
      (r && !r.error && r.data || []).forEach(function (x) {
        var L = x.lite || {}, title = {};
        (L.lectures || []).forEach(function (l) { title[l.order] = l.title; });
        (L.calendar || []).forEach(function (c) {
          if (!c || c.date < S.week || c.date > to) return;
          var t = String(title[c.order] || '').trim(), key = c.date + '\u0001' + t;
          cnt[key] = (cnt[key] || 0) + 1;
        });
      });
      var best = {};
      Object.keys(cnt).forEach(function (k) { var p = k.split('\u0001'); if (!best[p[0]] || cnt[k] > best[p[0]].n) best[p[0]] = { t: p[1], n: cnt[k] }; });
      var dates = Object.keys(best).sort(), added = 0, filled = 0;
      dates.forEach(function (d) {
        var row = S.days.filter(function (y) { return y.d === d; })[0];
        if (row) { if (!String(row.title || '').trim() && best[d].t) { row.title = best[d].t; filled++; } }
        else { S.days.push({ d: d, d2: '', genre: '', title: best[d].t, source: '', pages: '', todo: '지문 풀고 앱에 인증' }); added++; }
      });
      S.days.sort(function (a, b) { return String(a.d).localeCompare(String(b.d)); });
      S.msg = dates.length ? '앱에서 ' + dates.length + '일을 찾았어요 (새 줄 ' + added + ' · 제목 채움 ' + filled + ') — 갈래 · 출처 · 쪽수를 확인해 주세요' : '이 주에 앱 숙제인증 항목이 아직 없어요';
      paint();
    }, function () { S.msg = '앱 기록을 읽지 못했어요'; paint(); });
  }

  /* 저장 — 꼬리표 꼭 · 골라 둔 반 모두 같은 내용 */
  function check() {
    if (!S.cls.length) return '반을 하나 이상 골라 주세요';
    for (var i = 0; i < S.items.length; i++) if (TAG_KEYS.indexOf(S.items[i].tag) < 0) return (i + 1) + '번째 자료의 꼬리표(필수 과제 · 선택 과제 · 정규 교재 · 개강 선물)를 골라 주세요';
    for (var j = 0; j < S.days.length; j++) if (!/^\d{4}-\d{2}-\d{2}$/.test(S.days[j].d || '')) return (j + 1) + '번째 스케줄 줄의 날짜를 골라 주세요';
    return '';
  }
  function save(pub) {
    var why = check();
    if (why) { S.msg = why; paint(); return Promise.resolve(false); }
    var rows = S.cls.map(function (c) {
      return { class_name: c, week: S.week, head: S.head || DEF_HEAD, notice: S.notice || '', published: !!pub,
               items: S.items.map(function (it) { return { tag: it.tag, name: String(it.name || '').trim(), desc: it.desc || '', pages: it.tag === 'gift' ? '' : it.pages || '', cover: it.cover || '', fill: !String(it.name || '').trim() }; }),
               days: S.days.slice().sort(function (a, b) { return String(a.d).localeCompare(String(b.d)); }) };
    });
    S.msg = '저장하는 중…'; paint();
    return Promise.resolve(sb().from('week_notes').upsert(rows, { onConflict: 'class_name,week' }).select('id')).then(function (r) {
      if (r && r.error) { S.msg = /꼬리표|표지|스케줄|자료/.test(r.error.message || '') ? r.error.message : '저장하지 못했어요'; paint(); return false; }
      S.published = !!pub;
      S.msg = (S.cls.length > 1 ? S.cls.length + '개 반에 ' : '') + (pub ? '공개했어요 — 학생 · 학부모 러닝노트 맨 위에 보여요' : S.note && S.note.published && !pub ? '공개를 멈췄어요 (학생 화면에서 내려감)' : '저장했어요 (아직 공개 전)');
      S.note = Object.assign({}, S.note || {}, { published: S.published });
      paint(); toast(S.msg);
      return true;
    }, function () { S.msg = '저장하지 못했어요'; paint(); return false; });
  }

  /* 인쇄 — 새 창에 A4 한 장(반 공용) · 그 창에서 인쇄 · PDF 로 저장 */
  function printOpen() {
    if (!global.WeekNote) return;
    var w = global.open('', '_blank');
    if (!w) { S.msg = '팝업이 막혀 있어요 — 이 사이트의 팝업을 허용해 주세요'; paint(); return; }
    var v = view();
    v.status = {};
    w.document.open(); w.document.write(WeekNote.printDoc(v, S.cls.join(' · '))); w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 400);
  }

  global.WeekNoteAdmin = { open: open, save: save, fromApp: fromApp, view: view, printHtml: function () { var v = view(); v.status = {}; return global.WeekNote.printDoc(v, S.cls.join(' · ')); }, _s: function () { return S; } };
})(window);

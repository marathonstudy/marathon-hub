/* ============================================================
   hg.js — 현강 묶음 (20261228c · migration-239)

   · ① 작성 맨 위 한 줄 — 「현강 묶음 · 회차 n · 4반 공통 · 확인 필요 n개」 + 반마다 [공통 n개 · 이 반만 n개] · [이 날 휴강]
   · 배부 자료 칸 — 새로 올릴 때 「4반 공통 / 이 반만」(기본 공통) · 자료마다 「목동 PGA에서 올림 · 4반 공통」 한 줄
       [이 반만 바꾸기] → 이 반만 이름 · 설명 · 표지 · 파일을 바꿈 (다른 반이 고치거나 지워도 그대로) · [다시 공통으로]
   · 관리자에게만 「⚠ 이 반 자료가 아닐 수 있어요 — '공날' 발견」 + [이 반만 바꾸기] [공통 맞음] (학생 · 학부모 화면에는 없음)
   · 수업 영상 — 「4반 공통 / 이 반만」 딱지 · [이 반만] · [다시 공통으로]
   · 반 관리 창 — 묶음 만들기 · 반 넣고 빼기 · 첫 수업일 · 알아볼 이름
   · 겹침 막기 (20261228n · migration-246) — 넣기는 항상 추가 · 같은 회차에 같은 영상(영상 ID) · 같은 이름+꼬리표 자료 · 같은 제목+본문 공지가
       있으면 「이미 있어요 (목동 PGA에서 12/27 올림)」 [취소] [그래도 넣기] (기본 취소) · 「이 반만」은 그 반 안에서만 비교
       「4반 공통 / 이 반만」은 영상 칸 · 자료 칸 위 두 곳에 같은 값으로
   반 사이 맞추기는 모두 서버(트리거)가 한다 — 이 화면은 보여 주고 고르게만
   ============================================================ */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function sb() { return SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function md(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? (+p[1]) + '/' + (+p[2]) : ''; }
  function isMissing(e) { return /does not exist|Could not find the|schema cache/i.test((e && e.message) || ''); }
  var NEED = 'migration-239 SQL 을 먼저 실행해 주세요 (현강 묶음)';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  /* 경고 글 — 과제 시작일(migration-242)은 서버 글 그대로 · 그 밖(알아볼 이름 · 요일+시각)은 「'…' 발견」 */
  function warnText(w) { return /^과제 시작일/.test(String(w || '')) ? '⚠ ' + w : '⚠ 이 반 자료가 아닐 수 있어요 — \'' + w + '\' 발견'; }
  /* 쉬운 말 (20261228h) — 「🔗 4반 공통 — …」 · 「✂ 대전 온율만 따로 — …」 · 누가 언제는 작게 회색 */
  function shortCls(c) { return String(c || '').split(' ')[0] || '이 반'; }
  function verb(act) {
    var a = String(act || '');
    if (/올림/.test(a)) return '올림';
    if (/씀|고침/.test(a)) return a.indexOf('고침') >= 0 ? '고침' : '씀';
    if (/붙임/.test(a)) return '파일 붙임';
    if (/뺌/.test(a)) return '파일 뺌';
    if (/공통으로/.test(a)) return '공통으로 돌림';
    if (a === '이 반만') return '따로 쓰기 시작';
    return '바꿈';
  }
  function whoText(from, act, at) { if (!from) return ''; return (at ? md(at) + ' ' : '') + from + '에서 ' + verb(act); }
  function commonText(what) { return '🔗 ' + allLabel() + ' — 여기서 ' + (what || '바꾸') + '면 ' + n() + '반 모두 바뀝니다'; }
  function localText(cls, same, kind) {
    var s = shortCls(cls);
    if (same) return '✂ ' + cls + '만 따로 — 아직 다른 반과 같은 파일입니다. ' + s + '용 파일을 이 카드에 끌어다 놓거나 [파일 바꾸기]를 누르세요';
    return '✂ ' + cls + '만 따로 — ' + s + '용 ' + (kind || '파일') + '입니다. 다른 반에서 고쳐도 그대로 남습니다';
  }
  function mdw(iso) { if (!iso) return ''; var d = new Date(String(iso).slice(0, 10) + 'T00:00:00'); return md(iso) + '(' + DOW[d.getDay()] + ')'; }

  var S = { cls: '', week: '', key: '', data: null, warnBy: {}, reading: {}, jump: '', scope: 'common', admin: null };

  function n() { return S.data && S.data.members ? S.data.members.length : 0; }
  function member() { return !!(S.data && S.data.member); }
  function allLabel() { return n() + '반 공통'; }

  /* ---------- 불러오기 ---------- */
  function load(cls, week) {
    var key = (cls || '') + '|' + (week || '');
    if (key !== S.key) { S.key = key; S.cls = cls || ''; S.week = week || ''; S.data = null; S.warnBy = {}; S.scope = 'common'; paint(); }
    if (!S.cls || !S.week || !window.SB || !SB.client) return Promise.resolve(null);
    return Promise.resolve(sb().rpc('hg_status', { p_class: S.cls, p_week: S.week })).then(function (r) {
      if (key !== S.key) return null;
      S.data = r && !r.error ? r.data : (r && r.error && isMissing(r.error) ? { member: false, missing: true } : { member: false });
      S.warnBy = {};
      S.same = {}; ((S.data && S.data.same) || []).forEach(function (id) { S.same[id] = 1; });
      ((S.data && S.data.warns) || []).forEach(function (w) { if (w.cls === S.cls) S.warnBy[w.id] = w.word; });
      paint();
      readTexts();
      if (window.Weekly && Weekly.repaint) Weekly.repaint();
      if (S.jump) { var id = S.jump; S.jump = ''; setTimeout(function () { flash(id); }, 80); }
      return S.data;
    }, function () { return null; });
  }
  function reload() { return load(S.cls, S.week); }

  /* PDF 앞 3쪽 글자 — 아직 안 읽은 PDF 가 있으면 서버 함수(hg-text)가 3개씩 읽는다 · 이 회차에 한 번만 */
  function readTexts() {
    var d = S.data;
    if (!d || !d.member || !(d.todo > 0) || S.reading[S.key] || !sb().functions) return;
    S.reading[S.key] = 1;
    var key = S.key, tries = 0;
    (function step() {
      Promise.resolve(sb().functions.invoke('hg-text', { body: { class: S.cls, week: S.week } })).then(function (r) {
        var x = r && r.data;
        if (key !== S.key || !x || !x.ok) return;
        if (x.done) reload();
        if (x.left > 0 && ++tries < 6) step();
      }, function () {});
    })();
  }

  /* ---------- 맨 위 한 줄 ---------- */
  function paint() {
    var host = $('#hgBar'), scope = $('#hgScope'), scopeV = $('#hgScopeV');
    var d = S.data;
    if (!host) return;
    if (!d || !d.member) {
      host.hidden = true; host.innerHTML = '';
      if (scope) { scope.hidden = true; scope.innerHTML = ''; }
      if (scopeV) { scopeV.hidden = true; scopeV.innerHTML = ''; }
      return;
    }
    var warns = d.warns || [];
    var me = (d.members || []).find(function (m) { return m.cls === S.cls; }) || {};
    host.hidden = false;
    host.innerHTML =
      '<div class="hg-line"><b>🔗 ' + esc(d.group.name) + '</b>' +
        (d.no ? ' · 회차 ' + d.no : d.canceled ? ' · <span class="hg-off">이 주 휴강</span>' : ' · 회차 없음') +
        ' · ' + allLabel() +
        (warns.length ? ' · <button type="button" class="hg-need" data-hg-act="warns">확인 필요 ' + warns.length + '개</button>' : ' · <span class="hg-ok">확인 필요 0개</span>') +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn btn--sm btn--ghost" data-hg-act="cancel">' + (d.canceled ? '휴강 풀기' : '이 날 휴강') + '</button>' +
      '</div>' +
      '<div class="hg-mems">' + (d.members || []).map(function (m) {
        return '<span class="hg-mem' + (m.cls === S.cls ? ' is-me' : '') + '">' + esc(m.cls) + ' <span class="muted-note">' + (m.date ? md(m.date) : m.week ? md(m.week) + ' 주' : '-') + '</span>' + (m.task ? ' · 과제 ' + mdw(m.task) + '~' : '') + ' · 공통 ' + m.common + '개 · 이 반만 ' + m.local + '개' + (m.notice ? ' · 공지 ' + (m.notice === 'local' ? '이 반만' : '공통') : '') + '</span>';
      }).join('') + '</div>' +
      (warns.length && S.openWarns ? '<ul class="hg-warns">' + warns.map(function (w) {
        return '<li><button type="button" class="hg-go" data-hg-act="go" data-kind="' + esc(w.kind || 'file') + '" data-cls="' + esc(w.cls) + '" data-week="' + esc(w.week) + '" data-id="' + esc(w.id) + '">' +
          esc(w.cls) + ' · ' + esc(w.name) + ' — ' + esc(/^과제 시작일/.test(w.word) ? w.word.replace(/^과제 시작일이 이 반과 달라요 — /, '과제 시작일 다름: ') : '\'' + w.word + '\'') + '</button></li>';
      }).join('') + '</ul>' : '');
    paintScope(scope, 'hgScope', '새로 올리는 자료');
    paintScope(scopeV, 'hgScopeV', '새로 넣는 영상');
    void me;
  }

  /* 「4반 공통 / 이 반만」 — 영상 칸 · 자료 칸 위 (같은 값 · 기본 공통) */
  function paintScope(el, name, title) {
    if (!el) return;
    el.hidden = false;
    el.innerHTML = '<span class="hg-scope__t">' + title + '</span>' +
      '<label class="chk-inline"><input type="radio" name="' + name + '" value="common"' + (S.scope !== 'local' ? ' checked' : '') + '> ' + allLabel() + '</label>' +
      '<label class="chk-inline"><input type="radio" name="' + name + '" value="local"' + (S.scope === 'local' ? ' checked' : '') + '> 이 반만</label>';
  }
  function setScope(v) {
    S.scope = v === 'local' ? 'local' : 'common';
    [['#hgScope', 'hgScope'], ['#hgScopeV', 'hgScopeV']].forEach(function (p) {
      var el = $(p[0]); if (!el) return;
      Array.prototype.forEach.call(el.querySelectorAll('input[name="' + p[1] + '"]'), function (i) { i.checked = i.value === S.scope; });
    });
  }

  /* ---------- 겹침 막기 (migration-246) ---------- */
  function kmd(at) { var t = at ? new Date(at) : null; if (!t || isNaN(t)) return ''; var k = new Date(t.getTime() + 9 * 3600000); return (k.getUTCMonth() + 1) + '/' + k.getUTCDate(); }
  /* items [{t:'video', url} | {t:'file', name, kind} | {t:'notice', …}] → 같은 줄 수의 [null | { cls, at, name }] · SQL 전이거나 못 읽으면 모두 null (넣기는 막지 않음) */
  function dupFind(cls, week, local, items) {
    if (!cls || !week || !items || !items.length || !window.SB || !SB.client) return Promise.resolve((items || []).map(function () { return null; }));
    return Promise.resolve(sb().rpc('hg_dup_find', { p_class: cls, p_week: week, p_local: !!local, p_items: items })).then(function (r) {
      var d = r && !r.error && Array.isArray(r.data) ? r.data : [];
      return items.map(function (x, i) { var h = d[i]; return h && typeof h === 'object' ? h : null; });
    }, function () { return items.map(function () { return null; }); });
  }
  function dupText(h) { return '이미 있어요 (' + (h.cls || '이 반') + '에서 ' + (kmd(h.at) || '전에') + ' 올림)'; }
  /* 한 줄만 — [취소](기본) / [그래도 넣기] → true 면 넣기 */
  function dupAsk(h, what) {
    return Promise.resolve(UI.confirmAsk(dupText(h), (what ? '「' + what + '」 — ' : '') + '같은 회차에 같은 것이 이미 들어와 있어요. 한 번 더 넣으면 학생 화면에 두 개가 보입니다.', '그래도 넣기', '취소'))
      .then(function (y) { return y === true; });
  }

  function flash(id) {
    var el = document.querySelector('#wkFiles [data-f="' + id + '"]');
    if (!el) return;
    if (el.scrollIntoView) el.scrollIntoView({ block: 'center' });
    el.classList.add('hg-flash');
    setTimeout(function () { el.classList.remove('hg-flash'); }, 1600);
  }

  function onBar(e) {
    var b = e.target.closest('[data-hg-act]');
    if (!b) return;
    var act = b.dataset.hgAct;
    if (act === 'warns') { S.openWarns = !S.openWarns; paint(); return; }
    if (act === 'go') {
      var cls = b.dataset.cls, week = b.dataset.week, id = b.dataset.id;
      if (b.dataset.kind === 'notice') { if (window.Notice && Notice.focus) Notice.focus(id); return; }   /* 반 공지 경고 → 더보기 · 반 공지 (migration-240) */
      if (cls === S.cls && week === S.week) { flash(id); return; }
      S.jump = id;
      if (window.Writer && Writer.goClassWeek) Writer.goClassWeek(cls, week);   /* 예전 window.Write(없는 이름) — 눌러도 안 옮겨 가던 것 (20261230a) */
      return;
    }
    if (act === 'cancel') {
      var d = S.data;
      if (!d || !window.Store || !Store.setClassWeek) return;
      var on = !d.canceled;
      var ask = on ? UI.confirmAsk('이 날 휴강', S.cls + ' · ' + md(S.week) + ' 주를 휴강으로 둡니다. 이 반만 회차가 한 주씩 밀리고, 이 주에 있던 묶음 자료는 다음 수업 주로 옮겨집니다.', '휴강') : Promise.resolve(true);
      ask.then(function (yes) {
        if (!yes) return;
        Promise.resolve(Store.setClassWeek(S.cls, S.week, on ? { canceled: true, lesson_date: null, note: '' } : null)).then(function () {
          toast(on ? '휴강으로 두었습니다 — 이 반 회차가 한 주 밀립니다' : '휴강을 풀었습니다', 'good');
          return window.Weekly && Weekly.reloadFiles ? Weekly.reloadFiles() : reload();
        }).catch(function (err) { toast(err.message, 'bad'); });
      });
    }
  }

  /* ---------- 자료 카드 ---------- */
  function fileLine(f) {
    if (!member() || !f || !f.hg_key) return '';
    var warn = S.warnBy[f.id], same = f.hg_local && !!S.same[f.id] && !!f.path;
    var who = whoText(f.hg_from || f.hg_origin || '', f.hg_act || (f.hg_local ? '이 반만' : '올림'), f.hg_at);
    return '<div class="hg-fl">' +
      (f.hg_local
        ? '<span class="hg-st hg-st--me">' + esc(localText(f.class_name || S.cls, same, f.path ? '파일' : '자료')) + '</span>' +
          (same ? ' <label class="btn btn--sm btn--primary">파일 바꾸기<input type="file" data-wk="swap" hidden accept=".pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xlsx,.jpg,.jpeg,.png"></label>' : '') +
          ' <button type="button" class="btn btn--sm btn--ghost" data-hg-file="common">다시 ' + esc(allLabel()) + '으로</button>'
        : '<span class="hg-st">' + esc(commonText()) + '</span> <button type="button" class="btn btn--sm btn--ghost" data-hg-file="local">이 반만 따로 쓰기</button>') +
      (who ? '<span class="hg-when">' + esc(who) + '</span>' : '') +
      (warn ? '<div class="hg-warn" role="note">' + esc(warnText(warn)) + ' ' +
              (f.hg_local ? '' : '<button type="button" class="btn btn--sm" data-hg-file="local">이 반만 따로 쓰기</button> ') +
              '<button type="button" class="btn btn--sm btn--ghost" data-hg-file="ok">공통 맞음</button></div>' : '') +
    '</div>';
  }

  function fileAct(f, act) {
    var fn = act === 'local' ? 'hg_file_local' : act === 'common' ? 'hg_file_common' : act === 'ok' ? 'hg_file_ok' : '';
    if (!fn) return Promise.resolve();
    var go = function () {
      return Promise.resolve(sb().rpc(fn, { p_id: f.id })).then(function (r) {
        if (r.error) { toast((isMissing(r.error) ? NEED : r.error.message), 'bad'); return; }
        toast(act === 'local' ? shortCls(S.cls) + '만 따로 씁니다 — ' + shortCls(S.cls) + '용 파일을 이 카드에 끌어다 놓거나 [파일 바꾸기]를 누르세요' : act === 'common' ? allLabel() + ' 자료로 돌렸습니다 (이 반 전용 파일은 보관함에 보관)' : '이 반에서 경고를 껐습니다', 'good');
        return window.Weekly && Weekly.reloadFiles ? Weekly.reloadFiles() : reload();
      });
    };
    if (act === 'common') return UI.confirmAsk('다시 공통으로', '「' + f.name + '」을(를) ' + allLabel() + ' 자료로 돌립니다. 이 반에서 바꾼 이름 · 설명 · 표지는 공통 것으로 돌아가고, 이 반 전용 파일은 지우지 않고 보관함에 남깁니다.', '공통으로').then(function (y) { return y ? go() : null; });
    return go();
  }

  /* 이 반만 다른 파일로 — 보관함에 새 이름으로 올린 뒤 서버가 새 줄(이 반만)로 바꾼다 */
  function refile(f, file, opts) {
    var ext = opts.extOf(file.name);
    if (!opts.MIME[ext]) { toast('올릴 수 없는 형식입니다', 'bad'); return Promise.resolve(); }
    if (file.size > opts.MAX) { toast('20MB 를 넘습니다', 'bad'); return Promise.resolve(); }
    var path = f.week_start + '/' + opts.uuid() + '.' + ext;
    return Promise.resolve(sb().storage.from(opts.BUCKET).upload(path, file, { contentType: opts.MIME[ext], upsert: false })).then(function (up) {
      if (up.error) throw new Error(up.error.message);
      return sb().rpc('hg_file_replace', { p_id: f.id, p_file: { path: path, ext: ext, mime: opts.MIME[ext], bytes: file.size, orig_name: file.name.normalize('NFC') } });
    }).then(function (r) {
      if (r.error) return sb().storage.from(opts.BUCKET).remove([path]).then(function () { throw new Error(isMissing(r.error) ? NEED : r.error.message); });
      toast('이 반만 다른 파일로 바꿨습니다', 'good');
      if (opts.thumb && r.data) opts.thumb(r.data, file);
      return window.Weekly && Weekly.reloadFiles ? Weekly.reloadFiles() : reload();
    }).catch(function (e) { toast(e.message, 'bad'); });
  }

  /* ---------- 수업 영상 ---------- */
  function videoLine(v) {
    if (!member() || !v || !v.hg_key) return '';
    var who = whoText(v.hg_from || '', v.hg_act || '올림', v.hg_at);
    return '<span class="hg-vl">' + (v.hg_local
        ? '<span class="hg-st hg-st--me">' + esc(localText(v.class_name || S.cls, false, '영상')) + '</span> <button type="button" class="btn btn--sm btn--ghost" data-hg-video="common">다시 ' + esc(allLabel()) + '으로</button>'
        : '<span class="hg-st">' + esc(commonText()) + '</span> <button type="button" class="btn btn--sm btn--ghost" data-hg-video="local">이 반만 따로 쓰기</button>') +
      (who ? '<span class="hg-when">' + esc(who) + '</span>' : '') + '</span>';
  }
  function videoAct(v, act) {
    return Promise.resolve(sb().rpc('hg_video_local', { p_id: v.id, p_on: act === 'local' })).then(function (r) {
      if (r.error) { toast(isMissing(r.error) ? NEED : r.error.message, 'bad'); return; }
      toast(act === 'local' ? '이 영상은 이 반만 바꿉니다' : allLabel() + ' 영상으로 돌렸습니다', 'good');
      return window.Weekly && Weekly.reload ? Weekly.reload() : null;
    });
  }

  /* ---------- 반 관리 창 — 묶음 ---------- */
  function adminRender() {
    var host = $('#caHg');
    if (!host || !window.SB || !SB.client) return Promise.resolve();
    host.innerHTML = '<p class="muted-note">현강 묶음 불러오는 중…</p>';
    return Promise.resolve(sb().rpc('hg_get')).then(function (r) {
      if (r.error) { host.innerHTML = '<p class="muted-note">' + esc(isMissing(r.error) ? NEED : r.error.message) + '</p>'; return; }
      S.admin = r.data || { groups: [] };
      adminPaint();
    }, function () { host.innerHTML = ''; });
  }
  function classNames() { return (window.Store && Store.getClasses ? Store.getClasses() : []).map(function (c) { return c.name; }); }
  function adminPaint() {
    var host = $('#caHg');
    if (!host || !S.admin) return;
    var inAny = {};
    S.admin.groups.forEach(function (g) { g.members.forEach(function (m) { inAny[m.cls] = 1; }); });
    var free = classNames().filter(function (c) { return !inAny[c]; });
    host.innerHTML = '<h3 class="hg-adm__h">🔗 현강 묶음 <span class="muted-note">수업 내용이 같은 반끼리 — 어느 반에 올려도 묶음의 모든 반에 같은 자료(「이 반만」 자료는 그대로)</span></h3>' +
      S.admin.groups.map(function (g) {
        return '<div class="hg-adm" data-g="' + esc(g.id) + '"><div class="hg-adm__top"><b>' + esc(g.name) + '</b> <span class="muted-note">' + g.members.length + '반</span></div>' +
          '<table class="hg-adm__t"><thead><tr><th>반</th><th>요일 · 시각</th><th>첫 수업일</th><th>과제 시작</th><th>알아볼 이름 (쉼표로)</th><th></th></tr></thead><tbody>' +
          g.members.map(function (m) {
            return '<tr data-cls="' + esc(m.cls) + '"><td>' + esc(m.cls) + '</td><td class="num">' + (m.dow != null ? DOW[m.dow] : '-') + ' ' + esc(m.time || '') + '</td>' +
              '<td><input class="input" type="date" data-hg-in="first" value="' + esc(m.first || '') + '"></td>' +
              '<td><select class="input" data-hg-in="task" aria-label="과제 시작 요일" title="기본: 수업 다음 날 · 수업이 토 · 일이면 다음 월요일 · 휴강으로 회차가 밀리면 같이 밀림">' +
                '<option value="auto"' + (m.task == null ? ' selected' : '') + '>자동' + (m.task_auto != null ? '(' + DOW[m.task_auto] + ')' : '') + '</option>' +
                [1, 2, 3, 4, 5, 6, 0].map(function (d) { return '<option value="' + d + '"' + (m.task === d ? ' selected' : '') + '>' + DOW[d] + '요일</option>'; }).join('') + '</select></td>' +
              '<td><input class="input" data-hg-in="words" maxlength="200" value="' + esc((m.words || []).join(', ')) + '"></td>' +
              '<td><button type="button" class="btn btn--sm" data-hg-adm="save">저장</button> <button type="button" class="btn btn--sm btn--ghost" data-hg-adm="out">빼기</button></td></tr>';
          }).join('') + '</tbody></table>' +
          (free.length ? '<div class="hg-adm__add"><select class="input" data-hg-in="addcls">' + free.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select>' +
            '<input class="input" type="date" data-hg-in="addfirst" aria-label="첫 수업일"><input class="input" data-hg-in="addwords" placeholder="알아볼 이름 (예: 학원 이름, 지역)" maxlength="200">' +
            '<button type="button" class="btn btn--sm btn--primary" data-hg-adm="add">묶음에 넣기</button></div>' : '') +
        '</div>';
      }).join('') +
      '<div class="hg-adm__new"><input class="input" data-hg-in="gname" maxlength="40" placeholder="새 묶음 이름 (예: 2027 봄 현강)"><button type="button" class="btn btn--sm" data-hg-adm="newg">묶음 만들기</button></div>';
  }
  function words(v) { return String(v || '').split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12); }
  function onAdmin(e) {
    var b = e.target.closest('[data-hg-adm]');
    if (!b) return;
    var box = b.closest('[data-g]'), gid = box && box.dataset.g, tr = b.closest('tr'), act = b.dataset.hgAdm, call;
    if (act === 'newg') {
      var nm = ($('[data-hg-in="gname"]', b.parentNode).value || '').trim();
      if (!nm) { toast('묶음 이름을 넣어 주세요', 'bad'); return; }
      call = sb().rpc('hg_group_save', { p_id: null, p_name: nm });
    } else if (act === 'save' || act === 'out') {
      call = sb().rpc('hg_member_set', { p_group: gid, p_class: tr.dataset.cls, p_on: act === 'save',
        p_first: act === 'save' ? ($('[data-hg-in="first"]', tr).value || null) : null, p_first_no: 1, p_words: act === 'save' ? words($('[data-hg-in="words"]', tr).value) : null,
        p_task: act === 'save' && $('[data-hg-in="task"]', tr) ? $('[data-hg-in="task"]', tr).value : null });
    } else if (act === 'add') {
      var first = $('[data-hg-in="addfirst"]', box).value;
      if (!first) { toast('첫 수업일을 골라 주세요', 'bad'); return; }
      call = sb().rpc('hg_member_set', { p_group: gid, p_class: $('[data-hg-in="addcls"]', box).value, p_on: true, p_first: first, p_first_no: 1, p_words: words($('[data-hg-in="addwords"]', box).value) });
    }
    if (!call) return;
    Promise.resolve(call).then(function (r) {
      if (r.error) { toast(isMissing(r.error) ? NEED : r.error.message, 'bad'); return; }
      toast(act === 'out' ? '묶음에서 뺐습니다 (지금까지 자료는 그 반에 그대로)' : '저장했습니다', 'good');
      adminRender(); reload();
    });
  }

  function bind() {
    var bar = $('#hgBar');
    if (bar) bar.addEventListener('click', onBar);
    var scope = $('#hgScope');
    if (scope) scope.addEventListener('change', function (e) { if (e.target.name === 'hgScope') setScope(e.target.value); });
    var scopeV = $('#hgScopeV');
    if (scopeV) scopeV.addEventListener('change', function (e) { if (e.target.name === 'hgScopeV') setScope(e.target.value); });
    var ca = $('#caHg');
    if (ca) ca.addEventListener('click', onAdmin);
    var modal = $('#classAdminModal');
    if (modal && window.MutationObserver) new MutationObserver(function () { if (modal.open) adminRender(); }).observe(modal, { attributes: true, attributeFilter: ['open'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();

  window.Hg = {
    load: load, reload: reload,
    member: member,
    /* 새로 올리는 자료 — 이 반만이면 true · 묶음 밖이면 undefined(칸을 보내지 않음) */
    scopeLocal: function () { return member() ? S.scope === 'local' : undefined; },
    allLabel: allLabel,
    dupFind: dupFind, dupText: dupText, dupAsk: dupAsk,
    fileLine: fileLine, fileAct: fileAct, refile: refile,
    videoLine: videoLine, videoAct: videoAct,
    warnOf: function (id) { return S.warnBy[id] || ''; },
    adminRender: adminRender,
    data: function () { return S.data; },
    warnText: warnText, whoText: whoText, localText: localText
  };
})();

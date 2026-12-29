/* ============================================================
   class-new.js — 반 관리 「+ 새 반 만들기」 · 「앱 반 잇기」 (20261226b · migration-222)

   새 반 만들기 — 학생 0명이어도 · 반 이름 · 현강/온라인 · 요일 · 시작 · 끝 시간 · 개강일 · 종강일 · 연결할 앱 반
     서버 class_create 가 classes 에 한 줄(요일 · 첫 수업일 · 시각 · 종강일) → 「오늘」 현강 목록 · 작성 · 출석부 · 수업일 계산에 바로
     새 반은 자동 발송 꺼짐(필기 알림 · 수업 전 알림 · 레포트 자동 업데이트) · 복습 시험 기본 「복습 TEST, 선택과목(언매) TEST」
   앱 반 잇기 — 코치룸 반 하나에 앱 반 여러 개를 기간별로(예: 윈터 마라톤 ~3/31 → 4월부터 다음 앱 반)
     새 앱 반 시작일을 넣으면 앞 앱 반은 그 전날까지로 저절로 · 앱 기록은 학생 단위라 연결된 앱 반 기록이 모두 합쳐져 보인다
   앱 반 목록은 app-sync { action: "app_classes" } (운영진만) · 못 읽으면 앱 반 이름을 직접 적는다(번호는 앱 기록에 보이면 서버가 채움)
   ============================================================ */
(function () {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function noSql(r) { return r && r.error && /Could not find the function|does not exist|schema cache/i.test(r.error.message || ''); }
  function md(iso) { return iso ? (+iso.slice(5, 7)) + '/' + (+iso.slice(8, 10)) : ''; }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function josaOf(w) { var c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '을' : '를'; }

  /* ---------- 반마다 이어진 앱 반 ---------- */
  var links = null;
  function loadLinks() {
    var c = sb();
    if (!c) return Promise.resolve(null);
    return Promise.resolve(c.rpc('class_app_links_get')).then(function (r) { links = r && !r.error ? (r.data || {}) : null; return links; }, function () { links = null; return null; });
  }
  /* 반 관리 표 반 이름 아래 — 「앱 반: 윈터 ~3/31 → 봄 4/1~」 [앱 반 잇기] */
  function linksHtml(name, archived) {
    if (!links) return '';
    var l = links[name] || [];
    var span = function (x) { return x.from || x.to ? ' <span class="num">' + esc((x.from ? md(x.from) : '') + '~' + (x.to ? md(x.to) : '')) + '</span>' : ''; };
    return '<div class="ca-apps">' + (l.length ? '<span class="muted-note">앱 반</span> ' + l.map(function (x) {
      return '<span class="ca-app">' + esc(x.title || ('#' + x.id)) + span(x) +
        (archived ? '' : '<button type="button" class="aip-mem__x" data-ca="appdel" data-lid="' + esc(x.lid) + '" aria-label="' + esc('앱 반 「' + (x.title || x.id) + '」 연결 끊기') + '">×</button>') + '</span>';
    }).join(' → ') : '<span class="muted-note">이어진 앱 반 없음</span>') +
      (archived ? '' : ' <button class="btn btn--sm btn--ghost" type="button" data-ca="applink">앱 반 잇기</button>') + '</div>';
  }

  /* ---------- 앱 반 목록(앱) ---------- */
  var apps = null, appsAt = 0;
  function loadApps() {
    var c = sb();
    if (apps && Date.now() - appsAt < 300000) return Promise.resolve(apps);
    if (!c || !c.functions) return Promise.resolve(null);
    return Promise.resolve(c.functions.invoke('app-sync', { body: { action: 'app_classes' } })).then(function (r) {
      var d = r && r.data;
      apps = d && d.ok && Array.isArray(d.classes) ? d.classes.filter(function (x) { return x && x.title && typeof x.id === 'number'; }) : null;
      appsAt = Date.now();
      return apps;
    }, function () { return null; });
  }
  function appOpts(list) {
    var l = (list || []).slice().sort(function (a, b) { return (b.open || '') < (a.open || '') ? -1 : (b.open || '') > (a.open || '') ? 1 : String(a.title).localeCompare(String(b.title), 'ko'); });
    return '<option value="">연결 안 함 · 나중에</option>' + l.map(function (x) {
      return '<option value="' + esc(x.id) + '" data-title="' + esc(x.title) + '">' + esc(x.title + (x.open || x.close ? ' (' + md(x.open) + '~' + md(x.close) + ')' : '')) + '</option>';
    }).join('') + '<option value="type">앱 반 이름 직접 적기…</option>';
  }

  /* ---------- 창 ---------- */
  var dlg = null, mode = 'new', forCls = '';
  function build() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal';
    dlg.id = 'classNewModal';
    dlg.setAttribute('aria-labelledby', 'cnTitle');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="cnTitle">새 반 만들기</h2></div>' +
      '<div class="modal__body cn-form">' +
      '<div class="cn-new"><label class="field"><span class="field__label">반 이름</span><input class="input" id="cnName" type="text" maxlength="30" autocomplete="off" placeholder="예: 목동 PGA"></label>' +
      '<div class="cn-two"><label class="field"><span class="field__label">반 종류</span><select class="input" id="cnKind"><option value="">현강</option><option value="online">온라인</option></select></label>' +
      '<label class="field"><span class="field__label">수업 요일 <span class="cn-req">*</span></span><select class="input" id="cnDow"><option value="">요일 고르기</option>' +
      DOW.map(function (d, i) { return '<option value="' + i + '">' + d + '요일</option>'; }).join('') + '</select></label></div>' +
      '<div class="cn-two"><label class="field"><span class="field__label">시작 시각 <span class="cn-req">*</span></span><input class="input" id="cnStart" type="time"></label>' +
      '<label class="field"><span class="field__label">끝 시각 <span class="cn-req">*</span></span><input class="input" id="cnEnd" type="time"></label></div>' +
      '<div class="cn-two"><label class="field"><span class="field__label">개강일(첫 수업) <span class="cn-req">*</span></span><input class="input" id="cnFirst" type="date"></label>' +
      '<label class="field"><span class="field__label">종강일 <span class="cn-req">*</span></span><input class="input" id="cnEndOn" type="date"></label></div>' +
      '<p class="field__hint cn-reqnote">* 현강 반은 모두 넣어야 만들 수 있어요(빠지면 레포트 · 출석 · 발송 대상에서 학생이 빠질 수 있음) · 온라인 반은 비워도 돼요</p></div>' +
      '<label class="field"><span class="field__label" id="cnAppL">연결할 앱 반</span><select class="input" id="cnApp"><option value="">불러오는 중…</option></select></label>' +
      '<label class="field" id="cnTypeWrap" hidden><span class="field__label">앱 반 이름</span><input class="input" id="cnAppTitle" type="text" maxlength="120" autocomplete="off" placeholder="예: [현장] 윈터 국어 마라톤"></label>' +
      '<label class="field cn-from" hidden><span class="field__label">이 앱 반 시작일(앞 앱 반은 그 전날까지)</span><input class="input" id="cnFrom" type="date"></label>' +
      '<p class="field__hint cn-hint"></p><p class="form-error" id="cnError" role="alert"></p></div>' +
      '<div class="modal__foot"><div class="spacer"></div><button class="btn btn--ghost" type="button" data-cn="cancel">취소</button>' +
      '<button class="btn btn--primary" type="button" data-cn="save">만들기</button></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cn]');
      if (!b) return;
      if (b.dataset.cn === 'cancel') { hide(); return; }
      if (b.dataset.cn === 'save') save();
    });
    dlg.querySelector('#cnApp').addEventListener('change', function (e) { dlg.querySelector('#cnTypeWrap').hidden = e.target.value !== 'type'; });
    return dlg;
  }
  function hide() { if (window.Layer) Layer.hide(dlg); else dlg.close(); }
  function q(id) { return dlg.querySelector('#' + id); }
  function show(m, cls) {
    build();
    mode = m; forCls = cls || '';
    q('cnTitle').textContent = m === 'new' ? '새 반 만들기' : forCls + ' · 앱 반 잇기';
    dlg.querySelector('.cn-new').hidden = m !== 'new';
    dlg.querySelector('.cn-from').hidden = m === 'new';
    dlg.querySelector('[data-cn="save"]').textContent = m === 'new' ? '만들기' : '잇기';
    q('cnAppL').textContent = m === 'new' ? '연결할 앱 반' : '이어 붙일 앱 반';
    dlg.querySelector('.cn-hint').textContent = m === 'new'
      ? '학생이 없어도 만들 수 있어요. 새 반은 문자 · 레포트 자동 발송이 꺼진 채로 만들어지고, 복습 시험 기본은 「복습 TEST, 선택과목(언매) TEST」입니다. 앱 반에 학생이 들어오면 「오늘」에 「반 배정 필요」로 보여요.'
      : '이 반 학생의 앱 기록은 연결된 앱 반 모두에서 합쳐 보여요. 시작일을 넣으면 앞 앱 반은 그 전날까지로 바뀝니다.';
    ['cnName', 'cnStart', 'cnEnd', 'cnFirst', 'cnEndOn', 'cnAppTitle', 'cnFrom'].forEach(function (id) { q(id).value = ''; });
    q('cnKind').value = ''; q('cnDow').value = ''; q('cnError').textContent = '';
    q('cnTypeWrap').hidden = true;
    var sel = q('cnApp');
    sel.innerHTML = '<option value="">불러오는 중…</option>';
    if (window.Layer) Layer.show(dlg); else dlg.showModal();
    loadApps().then(function (l) {
      sel.innerHTML = l ? appOpts(l) : '<option value="">앱 반 목록을 못 읽었어요 — 이름을 직접 적어 주세요</option><option value="type">앱 반 이름 직접 적기…</option>';
      if (!l) { sel.value = 'type'; q('cnTypeWrap').hidden = false; }
    });
    setTimeout(function () { (m === 'new' ? q('cnName') : sel).focus(); }, 0);
  }
  function appPick() {
    var sel = q('cnApp'), v = sel.value;
    if (v === 'type') { var t = q('cnAppTitle').value.replace(/\s+/g, ' ').trim(); return t ? { id: null, title: t } : null; }
    if (!v) return null;
    var o = sel.options[sel.selectedIndex];
    return { id: Number(v), title: o ? o.getAttribute('data-title') || '' : '' };
  }
  var busy = false;
  function save() {
    if (busy) return;
    var c = sb(), err = q('cnError');
    if (!c) return;
    var app = appPick();
    err.textContent = '';
    var p;
    if (mode === 'new') {
      var name = q('cnName').value.replace(/\s+/g, ' ').trim(), dow = q('cnDow').value, first = q('cnFirst').value || null;
      if (!name) { err.textContent = '반 이름을 적어 주세요.'; return; }
      /* 20261227c (migration-227) — 현강 반은 요일 · 시작 · 끝 시각 · 개강일 · 종강일 필수(서버 class_create 도 같은 규칙) */
      if (!q('cnKind').value) {
        var miss = [[dow === '', '수업 요일'], [!q('cnStart').value, '시작 시각'], [!q('cnEnd').value, '끝 시각'], [!first, '개강일'], [!q('cnEndOn').value, '종강일']]
          .filter(function (x) { return x[0]; }).map(function (x) { return x[1]; });
        if (miss.length) { err.textContent = '현강 반은 ' + miss.join(' · ') + josaOf(miss[miss.length - 1]) + ' 넣어야 만들 수 있어요.'; return; }
      }
      if (dow !== '' && first && new Date(first + 'T00:00:00').getDay() !== +dow) { err.textContent = '개강일이 ' + DOW[+dow] + '요일이 아닙니다.'; return; }
      p = c.rpc('class_create', { p_name: name, p_kind: q('cnKind').value, p_dow: dow === '' ? null : +dow, p_start: q('cnStart').value || '', p_end: window.Lesson && Lesson.endOut ? Lesson.endOut(q('cnStart').value, q('cnEnd').value) : (q('cnEnd').value || ''),
        p_first: first, p_end_on: q('cnEndOn').value || null, p_app: app ? app.id : null, p_app_title: app ? app.title : '' });
    } else {
      if (!app) { err.textContent = '이어 붙일 앱 반을 골라 주세요.'; return; }
      p = c.rpc('class_app_link_add', { p_class: forCls, p_app: app.id, p_title: app.title, p_from: q('cnFrom').value || null, p_to: null });
    }
    busy = true;
    Promise.resolve(p).then(function (r) {
      busy = false;
      if (r.error) { err.textContent = noSql(r) ? 'migration-222 SQL 을 먼저 실행해 주세요.' : r.error.message; return; }
      hide();
      var nm = mode === 'new' ? (r.data && r.data.name) : forCls;
      toast(mode === 'new' ? '‘' + nm + '’ 반을 만들었습니다' : nm + ' — 앱 반을 이었습니다', 'good');
      window.dispatchEvent(new CustomEvent('jt:class-made', { detail: { name: nm } }));
    }, function (e) { busy = false; err.textContent = (e && e.message) || '저장하지 못했습니다.'; });
  }
  function delLink(lid, label) {
    var c = sb();
    if (!c) return Promise.resolve(false);
    return UI.confirmAsk('앱 반 연결 끊기', '「' + label + '」 연결을 끊습니다. 학생 · 앱 기록은 그대로이고, 이 앱 반에 새로 들어온 학생을 이 반으로 배정하지 않게 됩니다.', '끊기').then(function (ok) {
      if (!ok) return false;
      return Promise.resolve(c.rpc('class_app_link_del', { p_id: Number(lid) })).then(function (r) {
        if (r.error) { toast(r.error.message, 'bad'); return false; }
        toast('앱 반 연결을 끊었습니다', 'good');
        return true;
      });
    });
  }

  window.ClassNew = { open: function () { show('new'); }, openLink: function (cls) { show('link', cls); }, loadLinks: loadLinks, linksHtml: linksHtml, delLink: delLink,
                      linkOf: function (name, lid) { return ((links || {})[name] || []).filter(function (x) { return String(x.lid) === String(lid); })[0] || null; } };
})();

/* ============================================================
   class-unset.js — 「오늘」 맨 위 「⚠ 설정이 빈 반 n개」 + [설정하기] (20261227c · migration-227)

   설정이 빈 반 = 고를 수 있는 현강 반(classes 표 · 보관 안 됨 · 온라인 아님 · 종강 전) 중 수업 요일이나 첫 수업일(개강일)이 없는 반
     — 예전에 학생 반 이름을 손으로 적어 저절로 생긴 반 · 레포트 · 출석 · 발송 대상에서 학생이 빠질 수 있다
   [설정하기] — 반마다 수업 요일 · 시작 · 끝 시각 · 개강일 · 종강일(모두 필수 · 새 반 만들기와 같은 규칙) → class_schedule_set + class_meta_set
     담당 운영진 · 필기 알림은 그 반에 있던 값 그대로
   ============================================================ */
(function () {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function today() { return window.DDay && DDay.today ? DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];

  function list() {
    if (!window.Store || !Store.pickClasses) return [];
    var on = function (n) { return !!(window.OnlineClass && OnlineClass.isOnline(n)); }, t = today();
    return Store.pickClasses().filter(function (c) {
      if (on(c.name)) return false;
      var m = Store.metaOf(c.name), s = Store.schedOf(c.name);
      if (m && m.endOn && m.endOn < t) return false;
      return !s || s.dow == null || s.dow === '' || !s.first;
    }).map(function (c) { return c.name; });
  }
  function html() {
    var l = list();
    if (!l.length) return '';
    return '<div class="td-unset" id="tdUnset" role="status"><span class="td-unset__t">⚠ 설정이 빈 반 <b class="num">' + l.length + '개</b> — ' +
      esc(l.slice(0, 3).join(' · ') + (l.length > 3 ? ' 외 ' + (l.length - 3) + '개' : '')) +
      '<small>수업 요일이나 개강일이 없어 레포트 · 출석 · 발송에서 학생이 빠질 수 있어요</small></span>' +
      '<button type="button" class="btn btn--sm btn--primary" data-cu-open>설정하기</button></div>';
  }

  /* ---------- 창 ---------- */
  var dlg = null;
  function build() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal modal--wide';
    dlg.id = 'classUnsetModal';
    dlg.setAttribute('aria-labelledby', 'cuTitle');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="cuTitle">설정이 빈 반</h2>' +
      '<p class="modal__desc">현강 반은 수업 요일 · 시작 · 끝 시각 · 개강일 · 종강일을 모두 넣어야 저장돼요. 반 이름을 잘못 적어 생긴 반이면 학생을 맞는 반으로 옮긴 뒤 반 관리에서 보관하세요.</p></div>' +
      '<div class="modal__body" id="cuBody"></div>' +
      '<div class="modal__foot"><div class="spacer"></div><button class="btn" type="button" data-cu-close>닫기</button></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) {
      if (e.target.closest('[data-cu-close]')) { hide(); return; }
      var b = e.target.closest('[data-cu-save]');
      if (b) save(b.closest('[data-cu-row]'));
    });
    return dlg;
  }
  function hide() { if (window.Layer) Layer.hide(dlg); else dlg.close(); }
  function rowHtml(n) {
    var s = Store.schedOf(n) || {}, m = Store.metaOf(n) || {};
    return '<div class="cu-row" data-cu-row="' + esc(n) + '"><div class="cu-row__h"><b>' + esc(n) + '</b></div><div class="cu-row__f">' +
      '<label class="field"><span class="field__label">수업 요일</span><select class="input" data-cu="dow"><option value="">요일 고르기</option>' +
      DOW.map(function (d, i) { return '<option value="' + i + '"' + (s.dow === i ? ' selected' : '') + '>' + d + '요일</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span class="field__label">시작 시각</span><input class="input" type="time" data-cu="start" value="' + esc(m.start || '') + '"></label>' +
      '<label class="field"><span class="field__label">끝 시각</span><input class="input" type="time" data-cu="end" value="' + esc((window.Lesson && Lesson.endIn ? Lesson.endIn(m.end) : (m.end || ''))) + '"></label>' +
      '<label class="field"><span class="field__label">개강일(첫 수업)</span><input class="input" type="date" data-cu="first" value="' + esc(s.first || '') + '"></label>' +
      '<label class="field"><span class="field__label">종강일</span><input class="input" type="date" data-cu="endOn" value="' + esc(m.endOn || '') + '"></label>' +
      '</div><p class="form-error cu-err" role="alert"></p><div class="cu-row__a"><button type="button" class="btn btn--sm btn--primary" data-cu-save>저장</button></div></div>';
  }
  function paintBody() {
    var l = list();
    dlg.querySelector('#cuBody').innerHTML = l.length ? l.map(rowHtml).join('') : '<p class="panel__hint">설정이 빈 반이 없어요 👍</p>';
  }
  function open() {
    build();
    paintBody();
    if (window.Layer) Layer.show(dlg); else dlg.showModal();
  }
  var busy = false;
  function save(row) {
    if (busy || !row) return;
    var n = row.getAttribute('data-cu-row'), v = function (k) { return row.querySelector('[data-cu="' + k + '"]').value; }, err = row.querySelector('.cu-err');
    var dow = v('dow'), st = v('start'), en = v('end'), first = v('first'), endOn = v('endOn');
    if (window.Lesson && Lesson.endOut) en = Lesson.endOut(st, en);            /* 끝 00:00 = 자정 24:00 (20261229l) */
    var miss = [[dow === '', '수업 요일'], [!st, '시작 시각'], [!en, '끝 시각'], [!first, '개강일'], [!endOn, '종강일']].filter(function (x) { return x[0]; }).map(function (x) { return x[1]; });
    err.textContent = '';
    if (miss.length) { err.textContent = miss.join(' · ') + ' — 모두 넣어야 저장돼요.'; return; }
    if (en <= st) { err.textContent = '끝 시각은 시작 시각보다 뒤여야 합니다.'; return; }
    if (endOn < first) { err.textContent = '종강일이 개강일보다 앞입니다.'; return; }
    if (new Date(first + 'T00:00:00Z').getUTCDay() !== +dow) { err.textContent = '개강일이 ' + DOW[+dow] + '요일이 아닙니다.'; return; }
    var s0 = Store.schedOf(n) || {}, m0 = Store.metaOf(n) || {};
    busy = true;
    Store.setSchedule(n, +dow, s0.extra || [], first).then(function () {
      return Promise.resolve(SB.client.rpc('class_meta_set', { p_class: n, p_start: st, p_end: en, p_end_on: endOn, p_staff: m0.staff || [], p_remind: !!m0.remind, p_min: m0.min || 5 }));
    }).then(function (r) {
      busy = false;
      if (r && r.error) { err.textContent = r.error.message; return; }
      Store.setMetaLocal(n, Object.assign({}, m0, { start: st, end: en, endOn: endOn, staff: m0.staff || [], remind: !!m0.remind, min: m0.min || 5 }));
      if (window.UI && UI.toast) UI.toast('‘' + n + '’ 수업 설정을 저장했습니다', 'good');
      paintBody();
      window.dispatchEvent(new CustomEvent('jt:roster-changed'));
    }, function (e) { busy = false; err.textContent = (e && e.message) || '저장하지 못했습니다.'; });
  }

  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-cu-open]')) open(); });

  window.ClassUnset = { list: list, html: html, open: open };
})();

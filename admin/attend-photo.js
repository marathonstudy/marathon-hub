/* ============================================================
   attend-photo.js — 📷 출석부 사진으로 채우기 (20261226c · migration-223 · 함수 attend-photo)

   어디서 — 출석 체크 창(「오늘」 · 레포트 발송 → 출석 체크 · 출석부 칸) 위쪽 · 학생 → 출석부 위 [📷 출석부 사진으로 채우기]
     (하나씩 누르는 출석 체크는 그대로)
   흐름 — 반 · 수업일이 정해진 상태에서 사진 1장 이상(촬영 · 갤러리) → [사진 읽기]
     화면에서 긴 변 1600px JPEG 로 줄여 함수 attend-photo 로 → 사진 1장에 AI 1번 → 학생마다 출석 · 지각 · 결석 · 모름 + 근거(읽은 글자) + 확인 필요
     미리보기 — 칸을 누르면 출석 → 결석 → 지각 → 모름 → 출석 · 모름은 저장하지 않음(지금 값 그대로)
     「명단에 없는 이름 n개」 따로(저장 안 함) · 이미 체크한 학생이 바뀌면 「바뀌는 학생 n명」
     [이대로 저장]을 눌러야 출석 체크와 같은 길(Attend.save → entry_patch · attend_checks)로 저장
   사진은 서버 · 저장소 어디에도 남기지 않는다(화면 메모리 → 함수 메모리 → 버림) · 기록은 반 · 날짜 · 숫자만
   ============================================================ */
(function () {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function md(iso) { return iso ? (+iso.slice(5, 7)) + '/' + (+iso.slice(8, 10)) : ''; }
  var LABEL = { attend: '출석', absent: '결석', late: '지각', unknown: '모름' };
  var NEXT = { attend: 'absent', absent: 'late', late: 'unknown', unknown: 'attend' };
  var MAX = 6, SIDE = 1600;

  var P = null;   /* { cls, date, files: [{type,data}], rows, extra, busy, err } */
  var dlg = null;

  /* 사진 줄이기 — 긴 변 1600px JPEG(85%) · 화면 메모리에서만 */
  function shrink(file) {
    return new Promise(function (ok) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, SIDE / Math.max(w, h || 1));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var d = c.toDataURL('image/jpeg', 0.85);
        ok({ type: 'image/jpeg', data: d.slice(d.indexOf(',') + 1) });
      };
      im.onerror = function () { URL.revokeObjectURL(url); ok(null); };
      im.src = url;
    });
  }

  function build() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal modal--wide';
    dlg.id = 'attPhotoModal';
    dlg.setAttribute('aria-labelledby', 'apTitle');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="apTitle">📷 출석부 사진으로 채우기</h2></div>' +
      '<div class="modal__body"><div id="apBody"></div></div>' +
      '<div class="modal__foot"><span class="field__hint" id="apMsg" role="status"></span><div class="spacer"></div>' +
      '<button class="btn btn--ghost" type="button" data-ap="close">닫기</button>' +
      '<button class="btn btn--primary" type="button" data-ap="save" hidden>이대로 저장</button></div>' +
      '<input type="file" id="apFile" accept="image/*" multiple hidden>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', onClick);
    dlg.querySelector('#apFile').addEventListener('change', onFiles);
    dlg.addEventListener('close', function () { if (P) P.files = []; });
    return dlg;
  }
  function q(id) { return dlg.querySelector('#' + id); }
  function nameOf(sid) { var M = window.Attend && Attend.current(); var s = M && M.list.filter(function (x) { return x.id === sid; })[0]; return s ? s.name : ''; }
  /* 지금 출석 체크 값(이미 체크했거나 저장된 칸) — 바뀌는 학생 세기 */
  function curOf(sid) { var M = Attend.current(); return M && M.cur[sid] ? M.cur[sid].s : 'attend'; }
  function wasSet(sid) {
    var M = Attend.current();
    if (!M) return false;
    var st = Attend.stateOf(M.cls, M.date);
    return !!(st && st.checked) || !!(M.orig[sid] && M.orig[sid].attend_status);
  }
  function changes() {
    return (P.rows || []).filter(function (r) { return r.status !== 'unknown' && wasSet(r.sid) && r.status !== curOf(r.sid); });
  }

  function render() {
    if (!dlg || !P) return;
    q('apTitle').textContent = '📷 출석부 사진으로 채우기 · ' + P.cls + ' · ' + md(P.date) + ' 수업';
    var b = q('apBody'), save = dlg.querySelector('[data-ap="save"]');
    var pick = '<div class="ap-pick"><button class="btn btn--primary" type="button" data-ap="pick">📷 사진 찍기 · 고르기</button>' +
      '<span class="field__hint">' + (P.files.length ? '사진 ' + P.files.length + '장' : '출석부 전체가 보이게 · 여러 장이면 모두') + '</span>' +
      (P.files.length ? '<button class="btn" type="button" data-ap="read"' + (P.busy ? ' disabled' : '') + '>' + (P.busy ? '읽는 중…' : '사진 읽기') + '</button>' : '') + '</div>' +
      '<p class="field__hint">사진은 판정에만 쓰고 어디에도 저장하지 않습니다 · 사진 1장에 AI 1번</p>';
    if (!P.rows) { b.innerHTML = pick + (P.err ? '<p class="form-error" role="alert">' + esc(P.err) + '</p>' : ''); save.hidden = true; return; }
    var c = { attend: 0, absent: 0, late: 0, unknown: 0 }, chk = 0;
    P.rows.forEach(function (r) { c[r.status]++; if (r.check) chk++; });
    var ch = changes();
    b.innerHTML = pick +
      '<p class="ap-sum">출석 <b>' + c.attend + '</b> · 결석 <b>' + c.absent + '</b> · 지각 <b>' + c.late + '</b> · 모름 <b>' + c.unknown + '</b>' +
        (chk ? ' · <span class="ap-chk">확인 필요 ' + chk + '명</span>' : '') + '</p>' +
      (ch.length ? '<p class="ap-warn" role="alert">⚠ 이미 체크한 값과 <b>바뀌는 학생 ' + ch.length + '명</b> — ' + ch.map(function (r) { return esc(nameOf(r.sid)) + ' ' + LABEL[curOf(r.sid)] + '→' + LABEL[r.status]; }).join(' · ') + '</p>' : '') +
      (P.extra.length ? '<details class="ap-extra"><summary>명단에 없는 이름 ' + P.extra.length + '개 (저장 안 함)</summary><p>' + P.extra.map(esc).join(' · ') + '</p></details>' : '') +
      '<p class="field__hint">칸을 누르면 출석 → 결석 → 지각 → 모름 · 모름은 저장하지 않고 지금 값 그대로 둡니다</p>' +
      '<div class="ap-list">' + P.rows.map(function (r) {
        return '<div class="ap-row' + (r.check ? ' is-check' : '') + '"><span class="ap-n">' + Profile.nameHtml({ id: r.sid, name: nameOf(r.sid) }) + (r.check ? ' <span class="ap-chk">확인 필요</span>' : '') + '</span>' +
          '<button type="button" class="ap-st ap-st--' + r.status + '" data-ap-st="' + esc(r.sid) + '" aria-label="' + esc(nameOf(r.sid) + ' ' + LABEL[r.status] + ' · 누르면 바뀜') + '">' + LABEL[r.status] + '</button>' +
          '<span class="ap-why">' + esc(r.why || '') + '</span></div>';
      }).join('') + '</div>';
    save.hidden = false;
    save.disabled = !!P.busy;
    save.textContent = ch.length ? '이대로 저장(바뀌는 학생 ' + ch.length + '명)' : '이대로 저장';
  }

  function open(cls, date) {
    var M = window.Attend && Attend.current();
    if (!M || (cls && (M.cls !== cls || M.date !== date))) {
      if (!cls || !date) { toast('반 · 수업일을 먼저 골라 주세요', 'bad'); return Promise.resolve(); }
      return Attend.open(cls, date).then(function () { return open(); });
    }
    build();
    P = { cls: M.cls, date: M.date, files: [], rows: null, extra: [], busy: false, err: '' };
    render();
    if (window.Layer) Layer.show(dlg); else dlg.showModal();
    return Promise.resolve();
  }
  function onFiles(e) {
    var fs = Array.prototype.slice.call(e.target.files || []).filter(function (f) { return /^image\//.test(f.type) || !f.type; }).slice(0, MAX);
    e.target.value = '';
    if (!fs.length || !P) return;
    P.err = ''; P.busy = true; render();
    Promise.all(fs.map(shrink)).then(function (l) {
      P.files = P.files.concat(l.filter(Boolean)).slice(0, MAX);
      P.busy = false; P.rows = null;
      if (!P.files.length) P.err = '사진을 열지 못했습니다.';
      render();
    });
  }
  function read() {
    var c = sb();
    if (!c || !P || !P.files.length || P.busy) return;
    P.busy = true; P.err = ''; render();
    Promise.resolve(c.functions.invoke('attend-photo', { body: { class: P.cls, date: P.date, images: P.files } })).then(function (r) {
      P.busy = false;
      var d = r && r.data;
      if (!d || !d.ok) { P.err = (d && d.message) || (r && r.error && r.error.message) || '사진을 읽지 못했습니다.'; P.rows = null; render(); return; }
      var M = Attend.current(), ids = M ? M.list.map(function (s) { return s.id; }) : [];
      P.rows = (d.rows || []).filter(function (x) { return ids.indexOf(x.sid) !== -1; });
      P.extra = d.extra || [];
      P.files = [];                                                 /* 읽은 사진은 화면에서도 버림 */
      render();
    }, function (e) { P.busy = false; P.err = (e && e.message) || '사진을 읽지 못했습니다.'; render(); });
  }
  function save() {
    var M = Attend.current();
    if (!M || !P || !P.rows) return;
    P.rows.forEach(function (r) { if (r.status !== 'unknown' && M.cur[r.sid]) M.cur[r.sid].s = r.status; });
    P.busy = true; render();
    var n = P.rows.filter(function (r) { return r.status !== 'unknown'; }).length;
    Promise.resolve(Attend.save()).then(function () {
      P.busy = false;
      if (dlg.open) { if (window.Layer && Layer.hide) Layer.hide(dlg); else dlg.close(); }
      toast('출석부 사진으로 ' + n + '명 저장했습니다', 'good');
      P = null;
    });
  }
  function onClick(e) {
    var st = e.target.closest('[data-ap-st]');
    if (st && P && P.rows && !P.busy) { var r = P.rows.filter(function (x) { return x.sid === st.dataset.apSt; })[0]; if (r) { r.status = NEXT[r.status]; render(); } return; }
    var b = e.target.closest('[data-ap]');
    if (!b) return;
    var a = b.dataset.ap;
    if (a === 'close') { if (window.Layer && Layer.hide) Layer.hide(dlg); else dlg.close(); return; }
    if (a === 'pick') { q('apFile').click(); return; }
    if (a === 'read') { read(); return; }
    if (a === 'save') save();
  }

  /* 버튼 — 출석 체크 창 위쪽 · 출석부 위 */
  function mount() {
    var hint = document.getElementById('attHint');
    if (hint && !document.getElementById('attPhotoBtn')) {
      var b = document.createElement('button');
      b.type = 'button'; b.id = 'attPhotoBtn'; b.className = 'btn btn--sm ap-open';
      b.textContent = '📷 출석부 사진으로 채우기';
      b.addEventListener('click', function () { open(); });
      hint.parentNode.insertBefore(b, hint);
    }
    var csv = document.getElementById('abCsv');
    if (csv && !document.getElementById('abPhotoBtn')) {
      var c = document.createElement('button');
      c.type = 'button'; c.id = 'abPhotoBtn'; c.className = 'btn btn--sm ap-open';
      c.textContent = '📷 출석부 사진으로 채우기';
      c.addEventListener('click', function () { openFromBook(); });
      csv.parentNode.insertBefore(c, csv);
    }
  }
  /* 출석부에서 — 고른 반 · 그 달 수업일 중 오늘까지 가장 최근(없으면 그 달 첫 수업) */
  function openFromBook() {
    var st = window.Attbook && Attbook.state(), d = st && st.data;
    var dates = d && d.dates ? d.dates.map(function (x) { return x.date; }) : [];
    if (!st || !st.cls || !dates.length) { toast('반 · 달을 고르면 그 달 수업일로 채울 수 있어요', 'bad'); return; }
    var today = window.DDay ? DDay.today() : new Date().toISOString().slice(0, 10);
    var past = dates.filter(function (x) { return x <= today; });
    open(st.cls, past.length ? past[past.length - 1] : dates[0]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();

  window.AttPhoto = { open: open, mount: mount, state: function () { return P; } };
})();

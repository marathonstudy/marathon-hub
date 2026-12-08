/* ============================================================
   note-check-admin.js — 코치룸 「🩺 러닝노트 점검」 줄 (20261207b · migration-149)

   온라인 탭 반 목록 맨 위 한 줄 — 마지막 점검(언제 · 몇 명 · 경고 몇 명 · 항목별 명) · [러닝노트 점검 돌리기] 버튼 하나
   · 경고 학생 목록은 눌러서 펼침(이름은 이 화면에만 · 저장은 학생 id · 항목 코드 · 숫자만)
   · 점검은 assets/note-check.js(러닝노트와 같은 함수) · 이 화면에서 30명씩 돌려 한 번에 저장 · 「온라인 반 가져오기」 직후에도 자동(조용히)
   · 밤 점검은 함수 note-check 가(00:40) · 결과는 같은 줄에
   · 이 줄은 반 목록을 그릴 때 요약 한 번만 부른다(note_check_view_staff · 가벼움) — 점검은 버튼을 눌러야
   ============================================================ */
(function () {
  'use strict';
  var S = { v: null, loading: false, tried: false, busy: false, open: false, err: '' };
  var TRIG = { night: '밤 자동', import: '가져오기 직후', button: '버튼' };
  function sb() { return window.SB && SB.client; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function missing(msg) { return /Could not find the function|does not exist|schema cache/i.test(msg || ''); }
  function label(k) { return (window.NoteCheck && NoteCheck.LABEL[k]) || k; }
  function when(at) {
    var t = Date.parse(at || ''); if (!isFinite(t)) return '';
    var d = new Date(t + 9 * 3600000).toISOString();
    return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)) + ' ' + d.slice(11, 16);
  }
  function ver() { var s = document.querySelector('script[src*="note-check.js"]'), m = s && /[?&]v=([0-9a-z]+)/.exec(s.getAttribute('src') || ''); return m ? m[1] : ''; }

  function load() {
    var c = sb(); if (!c || S.loading) return;
    S.loading = true; S.tried = true;
    Promise.resolve(c.rpc('note_check_view_staff')).then(function (r) {
      S.loading = false;
      if (r && r.error) { S.err = missing(r.error.message) ? 'migration-149 SQL 을 먼저 실행해 주세요' : '점검 기록을 못 읽었어요'; paint(); return; }
      S.err = ''; S.v = (r && r.data) || {}; paint();
    }, function () { S.loading = false; S.err = '점검 기록을 못 읽었어요'; paint(); });
  }
  function countsHtml(cn) {
    var ks = Object.keys(cn || {}).filter(function (k) { return +cn[k] > 0; });
    var ord = window.NoteCheck ? NoteCheck.ORDER : ks;
    ks.sort(function (a, b) { return ord.indexOf(a) - ord.indexOf(b); });
    return ks.length ? '<ul class="nc-counts">' + ks.map(function (k) { return '<li>' + esc(label(k)) + ' <b class="num">' + (+cn[k]) + '명</b></li>'; }).join('') + '</ul>' : '';
  }
  function inner() {
    var L = S.v && S.v.last, run = S.v && S.v.run, rows = (S.v && S.v.rows) || [];
    var head = L ? esc(when(L.at)) + ' · ' + esc(TRIG[L.trig] || '') + ' · ' + (+L.n || 0) + '명 중 경고 <b class="num">' + (+L.warn || 0) + '명</b>' : S.err ? esc(S.err) : S.tried ? '아직 돌린 적 없어요' : '불러오는 중…';
    var err = L && L.err === 'load' ? ' · <span class="nc-bad">밤 점검이 화면 파일을 못 읽었어요(함수 note-check 배포 확인)</span>' : L && L.err === 'time' ? ' · 시간이 모자라 일부만' : '';
    var same = L && run && L.run != null && +L.run === +run.id;
    var list = same && rows.length ? '<button type="button" class="nc-more" data-nc-more aria-expanded="' + S.open + '">' + (S.open ? '접기' : '경고 학생 보기') + '</button>' +
      (S.open ? '<ul class="nc-rows">' + rows.map(function (x) {
        /* 20261208c — 반 등록 확인 필요: 제출 있는 반 · 제출 0 인 반(반 이름은 SQL 150 이 앱 기록에서 찾아 줌 · 이 화면에만) */
        var rg = x.reg && (x.codes || []).indexOf('reg') >= 0 ? '<span class="nc-reg">제출 있는 반 <b>' + esc((x.reg.ok || []).join(', ') || '-') + '</b> · 제출 0인 반 <b>' + esc((x.reg.bad || []).join(', ') || '-') + '</b></span>' : '';
        return '<li><b>' + esc(x.name || '') + '</b> <small>' + esc(x.cls || '') + '</small> — ' + (x.codes || []).map(function (k) { return '<span class="nc-tag">' + esc(label(k)) + '</span>'; }).join(' ') + (rg ? ' ' + rg : '') + '</li>';
      }).join('') + '</ul>' : '') : '';
    return '<div class="nc-h"><span class="nc-t">🩺 러닝노트 점검</span><span class="nc-s">' + head + err + '</span>' +
      '<button type="button" class="btn btn--sm" data-nc-run' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '점검 중…' : '러닝노트 점검 돌리기') + '</button></div>' +
      (L && +L.warn > 0 ? countsHtml(L.counts) : '') + list;
  }
  function html() {
    if (!S.tried) setTimeout(load, 0);
    return '<div class="nc-box" role="status">' + inner() + '</div>';
  }
  /* 반 목록이 다시 그려지면 줄이 둘일 수 있다 — 모두 고침 (20261208a) */
  function paint() { var h = inner(); Array.prototype.forEach.call(document.querySelectorAll('.nc-box'), function (el) { el.innerHTML = h; }); }
  /* trig 'button' | 'import' — 가져오기 직후는 조용히(끝나면 줄만 바뀜) */
  function run(trig) {
    var c = sb();
    if (!window.NoteCheck || !c || S.busy) return Promise.resolve(null);
    S.busy = true; paint();
    return NoteCheck.runStaff(c, trig, ver()).then(function (r) {
      S.busy = false; S.open = false;
      if (trig === 'button') toast('러닝노트 점검 끝 · ' + r.n + '명 중 경고 ' + r.warn + '명', r.warn ? '' : 'good');
      load();
      return r;
    }, function (e) {
      S.busy = false;
      S.err = missing(e && e.message) ? 'migration-149 SQL 을 먼저 실행해 주세요' : '점검하지 못했어요';
      if (trig === 'button') toast(S.err, 'bad');
      paint();
      return null;
    });
  }
  /* 20261208a — 누르는 순간(pointerdown) 시작 · 반 목록이 「요약 불러오는 중」에서 다시 그려져 단추가 바뀌면 click 이 오지 않아 시작되지 않던 것 고침 · 키보드(Enter)는 click */
  var lastDown = 0;
  function onRun(e) {
    var t = e.target;
    if (!t || !t.closest || !t.closest('[data-nc-run]')) return;
    if (e.type === 'click' && Date.now() - lastDown < 1500) return;
    if (e.type === 'pointerdown') { if (e.button != null && e.button !== 0) return; lastDown = Date.now(); }
    run('button');
  }
  document.addEventListener('pointerdown', onRun, true);
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-nc-run]')) { onRun(e); return; }
    if (t.closest('[data-nc-more]')) { S.open = !S.open; paint(); }
  }, true);
  window.NoteCheckAdmin = { html: html, run: run, load: load };
})();

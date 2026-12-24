/* ============================================================
   achieve-admin.js — 코치룸 학생 상세 「🎯 달성 목표」 (20261225d · migration-213)
   상담 카드 머리 아래 접힌 칸: 달성한 목표 · 달성 날짜 · 못 딴 목표(지금 값) · 공개 단계(코치룸만 / 학생 공개)
   원장만 [취소](두 번 눌러 확인) — 잘못 달성된 항목을 학생 · 학부모 화면에서 뺌 · 취소한 칸은 [되살리기]
   서버에 저장된 결과만 읽음(staff_achieve) · 213 전이면 아무것도 안 보임
   ============================================================ */
(function () {
  'use strict';
  function sb() { return window.SB && SB.client; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function missing(e) { return /Could not find the function|does not exist|schema cache/i.test((e && e.message) || ''); }
  function md(iso) { var s = String(iso || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(2, 4) + '.' + (+s.slice(5, 7)) + '.' + (+s.slice(8, 10)) : ''; }
  var CAT = { sub: '과제 제출', ontime: '정시 연속', month: '월간 배지', wa100: '오답정리 100점', tc100: '지문 장악 100점', rate: '한 달 정답률', king_try: '우수자 도전', king_win: '우수자 수상', wkend: '주말 복습' };
  var st = { off: false, sid: null, v: null, open: false, arm: '' };

  function box() { return document.getElementById('cardAch'); }
  function html(v) {
    var g = (v && v.goals) || [], done = g.filter(function (x) { return x.done; }), can = !!(v && v.can);
    var head = '🎯 달성 목표 ' + done.length + '/' + g.length + ' · ' + (v.stage === 'public' ? '학생 공개 중' : '코치룸만(학생 화면엔 아직 안 보임)') +
      (v.wait ? ' · 계산 대기' : '') + (v.at ? ' · ' + md(v.at) + ' 계산' : ' · 아직 계산 전');
    var cats = [], by = {};
    g.forEach(function (x) { if (!by[x.cat]) { by[x.cat] = []; cats.push(x.cat); } by[x.cat].push(x); });
    var body = cats.map(function (k) {
      return '<div class="cd-ach__cat"><b>' + esc(CAT[k] || k) + '</b> ' + by[k].map(function (x) {
        if (x.canceled) return '<span class="cd-ach__i cd-ach__i--x" title="취소함">' + esc(x.label) + ' · 취소(' + esc(md(x.got)) + ')' +
          (can ? ' <button type="button" class="btn btn--sm btn--ghost" data-ach-undo="' + esc(x.key) + '">되살리기</button>' : '') + '</span>';
        if (x.done) return '<span class="cd-ach__i cd-ach__i--on">' + esc(x.label) + ' · ' + esc(md(x.on)) +
          (can ? ' <button type="button" class="btn btn--sm btn--ghost" data-ach-cancel="' + esc(x.key) + '">' + (st.arm === x.key ? '한 번 더 눌러 취소' : '취소') + '</button>' : '') + '</span>';
        return '<span class="cd-ach__i">' + esc(x.label) + ' · 지금 ' + esc(Math.round(Number(x.val) || 0)) + '</span>';
      }).join(' ') + '</div>';
    }).join('');
    return '<details class="cd-ach"' + (st.open ? ' open' : '') + '><summary>' + esc(head) + '</summary>' +
      (v.err ? '<p class="cd-ach__err">마지막 계산 오류: ' + esc(v.err) + '</p>' : '') + (body || '<p>아직 계산 전이에요</p>') +
      '<p class="cd-ach__msg" id="cardAchMsg" role="status"></p></details>';
  }
  function paint(sid) {
    var el = box();
    if (!el) return;
    if (sid !== st.sid) { st.open = false; st.arm = ''; }
    st.sid = sid; el.innerHTML = '';
    if (st.off || !sb() || !sid) return;
    Promise.resolve(sb().rpc('staff_achieve', { p_sid: sid })).then(function (r) {
      if (r.error) { if (missing(r.error)) st.off = true; return; }
      var cur = box();
      if (!cur || st.sid !== sid || !r.data) return;
      st.v = r.data;
      cur.innerHTML = html(r.data);
    }, function () {});
  }
  function act(key, cancel) {
    var sid = st.sid, msg = document.getElementById('cardAchMsg');
    Promise.resolve(sb().rpc('ach_cancel', { p_sid: sid, p_key: key, p_cancel: cancel })).then(function (r) {
      if (r.error) { if (msg) msg.textContent = (r.error.message || '바꾸지 못했어요'); return; }
      st.arm = ''; st.open = true; paint(sid);
    }, function () { if (msg) msg.textContent = '바꾸지 못했어요'; });
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest || !t.closest('#cardAch')) return;
    var c = t.closest('[data-ach-cancel]'), u = t.closest('[data-ach-undo]');
    if (c) {
      e.preventDefault();
      var k = c.getAttribute('data-ach-cancel');
      if (st.arm !== k) { st.arm = k; st.open = true; box().innerHTML = html(st.v); return; }
      act(k, true);
    } else if (u) { e.preventDefault(); act(u.getAttribute('data-ach-undo'), false); }
  });
  document.addEventListener('toggle', function (e) { if (e.target && e.target.classList && e.target.classList.contains('cd-ach')) st.open = e.target.open; }, true);

  window.AchAdmin = { paint: paint };
})();

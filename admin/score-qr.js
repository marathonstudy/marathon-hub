/* ============================================================
   score-qr.js — 복습테스트 [시험지 QR 받기] (migration-248 · 20261228o)

   복습테스트 화면 위 버튼 → 지금 고른 반의 시험지 QR
     · 현강 묶음 반이면 묶음 공통 QR 한 장(4반이 같은 시험지) · 아니면 그 반 QR
     · 학생이 찍으면 /me/score/ 「내 점수 입력하기」 — 반 · 이름 · 번호 뒤 4자리 → 맞은 개수 (점수 입력만 · 러닝노트는 안 열림)
   [PNG 내려받기](아래 「점수 입력 QR」 글자) · [인쇄용 크게 보기] · [QR 다시 만들기](예전 QR 은 안 열림 · 원장 · 선생님)
   [학생 이름 전체 보이기] — 기본은 가린 이름(가○다) · 켜면 이름 전체 (모든 QR 같이)
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.CONFIG || {};
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var $ = function (s) { return document.querySelector(s); };
  var cur = null;

  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function cls() { return window.Review && Review.cls ? Review.cls() : ''; }
  function url(d) { return String(CFG.siteUrl || '').replace(/\/$/, '') + '/me/score/?' + d.kind + '=' + d.code; }

  function load(again) {
    var c = cls();
    if (!c) { toast('반을 먼저 골라 주세요.', 'bad'); return; }
    var box = $('#rvQrBody');
    box.innerHTML = '<p class="panel__hint">불러오는 중…</p>';
    if (!$('#rvQrModal').open) $('#rvQrModal').showModal();
    Promise.resolve(sb().rpc('score_qr_get', { p_class: c, p_new: !!again })).then(function (r) {
      if (r.error) { box.innerHTML = '<p class="panel__hint">' + esc(/score_qr_get|function/.test(r.error.message) ? 'SQL migration-248 을 먼저 실행해 주세요.' : r.error.message) + '</p>'; return; }
      cur = r.data;
      if (!cur || !cur.ok) { box.innerHTML = '<p class="panel__hint">QR 을 만들지 못했습니다.</p>'; return; }
      draw();
      if (again) toast('새 QR 을 만들었어요. 예전 QR 은 이제 열리지 않아요.');
    });
  }

  function draw() {
    var u = url(cur);
    $('#rvQrTitle').textContent = '시험지 QR — ' + cur.title;
    $('#rvQrBody').innerHTML =
      '<p class="modal__desc">' + (cur.kind === 'g'
        ? '현강 묶음 공통 QR 이에요 (' + esc(cur.classes.join(' · ')) + '). 같은 시험지에 이 QR 하나를 똑같이 넣으세요.'
        : esc(cur.title) + ' 시험지용 QR 이에요.') +
      ' 학생이 찍으면 반 · 이름 · 휴대폰 번호 뒤 4자리로 확인하고 맞은 개수만 입력해요 (러닝노트는 열리지 않아요).</p>' +
      '<div class="rvqr__img">' + MiniQR.svg(u, 220, '점수 입력 QR') + '<div class="rvqr__cap">점수 입력 QR</div></div>' +
      '<p class="muted-note rvqr__url">' + esc(u) + '</p>' +
      '<div class="rvqr__btns"><button class="btn btn--sm btn--primary" type="button" data-rvqr="png">PNG 내려받기</button>' +
      '<button class="btn btn--sm" type="button" data-rvqr="print">인쇄용 크게 보기</button>' +
      '<button class="btn btn--sm btn--ghost" type="button" data-rvqr="new">QR 다시 만들기</button></div>' +
      '<label class="rvqr__opt"><input type="checkbox" data-rvqr="full"' + (cur.full_name ? ' checked' : '') + '> 학생 화면에 이름 전체 보이기 <span class="muted-note">(끄면 가○다처럼 가림 · 모든 QR 같이)</span></label>';
  }

  /* PNG — QR + 아래 「점수 입력 QR」 · 묶음/반 이름 */
  function png() {
    var m = MiniQR.matrix(url(cur)), cell = 12, pad = 4 * cell, side = m.size * cell + pad * 2, txt = 120;
    var cv = document.createElement('canvas');
    cv.width = side; cv.height = side + txt;
    var g = cv.getContext('2d');
    if (!g) { toast('이 브라우저에서는 PNG 를 만들 수 없어요.', 'bad'); return; }
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#000';
    for (var y = 0; y < m.size; y++) for (var x = 0; x < m.size; x++) if (m.dark(x, y)) g.fillRect(pad + x * cell, pad + y * cell, cell, cell);
    g.textAlign = 'center';
    g.font = 'bold 44px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    g.fillText('점수 입력 QR', side / 2, side + 46);
    g.font = '28px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    g.fillStyle = '#555';
    g.fillText(cur.title + ' · 복습테스트', side / 2, side + 92);
    var a = document.createElement('a');
    a.href = cv.toDataURL('image/png');
    a.download = '점수입력QR-' + String(cur.title).replace(/[\\/:*?"<>|\s]+/g, '_') + '.png';
    document.body.appendChild(a); a.click(); a.remove();
  }

  function print() {
    var w = window.open('', '_blank');
    if (!w) { toast('새 창을 열 수 없어요. 팝업 차단을 풀어 주세요.', 'bad'); return; }
    w.document.write('<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>점수 입력 QR</title>' +
      '<style>body{margin:0;font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;text-align:center}' +
      '.p{padding:40px 20px}.p svg{width:min(80vw,120mm);height:auto}h1{font-size:40px;margin:18px 0 6px}p{font-size:20px;color:#555;margin:0}</style></head>' +
      '<body><div class="p">' + MiniQR.svg(url(cur), 400, '점수 입력 QR') + '<h1>점수 입력 QR</h1><p>' + esc(cur.title) + ' · 복습테스트</p></div></body></html>');
    w.document.close();
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#btnRvQr')) { load(false); return; }
    if (e.target.closest && e.target.closest('#btnRvQrClose')) { $('#rvQrModal').close(); return; }
    var b = e.target.closest && e.target.closest('[data-rvqr]');
    if (!b || !cur) return;
    var a = b.getAttribute('data-rvqr');
    if (a === 'png') png();
    else if (a === 'print') print();
    else if (a === 'new') {
      if (!window.confirm('새 QR 을 만들까요? 이미 인쇄한 예전 QR 은 이제 열리지 않아요.')) return;
      load(true);
    }
  });
  document.addEventListener('change', function (e) {
    var b = e.target.closest && e.target.closest('[data-rvqr="full"]');
    if (!b || !cur) return;
    Promise.resolve(sb().rpc('score_qr_cfg', { p_full: !!b.checked })).then(function (r) {
      if (r.error) { b.checked = !b.checked; toast(r.error.message, 'bad'); return; }
      cur.full_name = !!b.checked;
      toast(b.checked ? '학생 화면에 이름 전체를 보여요.' : '학생 화면 이름을 가려요 (가○다).');
    });
  });

  window.ScoreQR = { open: load };
})();

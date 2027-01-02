/* ============================================================
   miss-cards.js — 미제출 학생 사진 명단 (코치룸 · 20261227d · migration-228)

   운영진 과제 현황 문자 맨 끝 「미제출 n명 사진 명단 보기」 주소 = 코치룸/#miss=<명단 번호>
     코치룸 안에서만 열린다 — 직원 로그인 뒤(jt:loaded)에 명단을 읽는다 · 직원이 아니면 서버가 아무것도 주지 않는다(miss_cards RLS)
     주소에는 학생 이름 · 번호가 없다 (추측할 수 없는 명단 번호만)
   카드마다 — 큰 사진(없으면 이름 첫 글자) · 이름 · 반 · 학교 · [학생 전화][학생 문자][학부모 전화][학부모 문자](번호가 있을 때만)
     상담 메모 칸 → [메모 저장] = 일반 상담 기록(student_notes · 상담) — 학생 상세 상담 기록에도 그대로 남는다
     큰 사진을 누르면 가운데에 더 크게 (profile.js · 휴대폰은 두 손가락으로 확대)
   요일별 제출 줄 (20270102d) — 과제 미제출 명단(운영진 과제 현황 문자)에서 이름 · 학교 줄 바로 아래 「이번 주」 과제일 한 줄
     기간 = 문자 둘째 줄 「이번 주 m/d~m/d」와 같음(명단 날짜 day 의 D-7 ~ D-1 · 서버 _hws_texts) · 지난주 = D-14 ~ D-8(카드 [지난주 보기])
     칸 · 판정 = 코치룸 한 곳 Today.hwWeek / hwCount(AppWeek.compute · 과제 수정 · 수강 시작일 · 반 기준(대전 화 ~ 토) · 과제 없는 날) — 반 한눈에 표와 같은 셈
     ● 정시 · △ 늦게 · ✕ 미제출 · – 과제 없는 날 · 등록 전 · 면제 · 집계 중 · 끝에 (낸 수/전체) = 문자 숫자와 같은 셈(늦게 낸 것도 냄)
   ============================================================ */
(function (global) {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return global.SB && SB.client; }
  function toast(m, k) { if (global.UI && UI.toast) UI.toast(m, k); }
  function idFromHash() { var m = /(?:^#|&)miss=([0-9a-f-]{36})/i.exec(String(location.hash || '')); return m ? m[1].toLowerCase() : ''; }
  function today() { return global.DDay && DDay.today ? DDay.today() : Store.toISO(new Date()); }
  function stu(sid) {
    return (global.UI && UI.activeStudents ? UI.activeStudents() : []).find(function (s) { return s.id === sid; }) ||
      (global.Store && Store.getStudent ? Store.getStudent(sid) : null) || null;
  }
  function md(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? (+p[1]) + '/' + (+p[2]) : ''; }
  function addD(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  /* 과제 현황 명단인가 — 228 예전 명단(제목 없음) · 230 「반 · m/d 과제 미제출」 (필기 미제출 · 주간 우수자 명단은 요일 줄 없음) */
  function isHw(row) { return !!row && /^\d{4}-\d{2}-\d{2}$/.test(String(row.day || '')) && (!row.title || /과제 미제출$/.test(row.title)); }
  /* 문자와 같은 기간 — back 0 = 이번 주(D-7 ~ D-1) · 1 = 지난주(D-14 ~ D-8) */
  function spanOf(day, back) { return [addD(day, -7 - 7 * back), addD(day, -1 - 7 * back)]; }
  var MARK = { onTime: ['●', '정시', 'on'], late: ['△', '늦게', 'late'], none: ['✕', '미제출', 'miss'] };
  function wkBox(sid) { return weekHtml(sid, 0) + '<details class="mc-prev"' + (S.prev[sid] ? ' open' : '') + ' data-mc-prev="' + esc(sid) + '"><summary>지난주 보기</summary>' + weekHtml(sid, 1) + '</details>'; }
  function weekHtml(sid, back) {
    var T = global.Today, sp = spanOf(S.row.day, back), lab = back ? '지난주' : '이번 주';
    var days = T && T.hwWeek ? T.hwWeek(sid, sp[0], sp[1]) : null, n = T && T.hwCount ? T.hwCount(sid, sp[0], sp[1]) : null;
    if (!days || !n) return '<p class="mc-wk mc-wk--na"><span class="mc-wk__k">' + lab + '</span>' + (n === undefined ? '앱 기록 불러오는 중…' : '앱 기록이 없어요') + '</p>';
    var t = today(), cells = days.filter(function (x) { return !x.rest; }).map(function (x) {
      var m = MARK[x.hw] && !(x.hw === 'none' && x.date >= t) ? MARK[x.hw] : ['–', x.hw === 'new' ? '등록 전' : x.hw === 'exempt' ? '면제' : x.hw === 'wait' ? '집계 중' : '과제 없는 날', 'off'];
      var dw = DOW[new Date(x.date + 'T00:00:00Z').getUTCDay()];
      return '<span class="mc-wk__d mc-wk__d--' + m[2] + '" title="' + esc(md(x.date) + '(' + dw + ') ' + m[1]) + '"><small>' + dw + '</small><b aria-hidden="true">' + m[0] + '</b><span class="sr-only">' + esc(md(x.date) + ' ' + m[1]) + '</span></span>';
    }).join('');
    return '<p class="mc-wk" data-mc-wk="' + back + '"><span class="mc-wk__k">' + lab + '</span>' + cells + '<span class="mc-wk__n num">(' + n.done + '/' + n.total + ')</span></p>';
  }

  var S = { id: idFromHash(), row: null, err: '', busy: {}, saved: {}, memo: {}, big: {}, prev: {} };
  var loaded = false;

  function ensure() {
    var d = document.getElementById('missCards');
    if (d) return d;
    d = document.createElement('dialog');
    d.className = 'modal mc-modal'; d.id = 'missCards'; d.setAttribute('aria-label', '미제출 학생 사진 명단');
    d.innerHTML = '<div class="modal__head mc-head"><h2 class="modal__title" id="mcTitle">미제출 학생 사진 명단</h2><button type="button" class="btn btn--sm" data-mc="close">닫기</button></div>' +
      '<div class="modal__body" id="mcBody"></div>';
    document.body.appendChild(d);
    d.addEventListener('close', function () {
      S.id = '';
      if (/miss=/.test(location.hash)) try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
    });
    return d;
  }
  function phoneBtns(s) {
    var ph = global.Store && Store.phonesOf ? Store.phonesOf(s) : [];
    var digits = function (n) { return String(n || '').replace(/[^0-9]/g, ''); };
    var out = [];
    var stuP = ph.filter(function (p) { return p.who === 'student' && !p.same; })[0];
    var par = ph.filter(function (p) { return p.who === 'parent'; })[0];          /* 첫 번째 번호(보통 어머님)만 · 두 번째는 아래 [아버님 번호 보기] (229) */
    if (stuP) out.push('<a class="btn btn--sm" href="tel:' + digits(stuP.number) + '">학생 전화</a>', '<a class="btn btn--sm" href="sms:' + digits(stuP.number) + '">학생 문자</a>');
    if (par) out.push('<a class="btn btn--sm" href="tel:' + digits(par.number) + '">' + esc(par.label) + ' 전화</a>', '<a class="btn btn--sm" href="sms:' + digits(par.number) + '">' + esc(par.label) + ' 문자</a>');
    var p2 = global.Parent2 ? Parent2.html(s, 'mc-p2') : '';
    return (out.length ? '<div class="mc-call">' + out.join('') + '</div>' : '<p class="mc-nophone">등록된 번호가 없어요</p>') + p2;
  }
  function photoHtml(s) {
    var has = global.Profile && Profile.hasPhoto(s.id);
    if (!has) return '<span class="mc-photo mc-photo--none">' + (global.Profile ? Profile.avatar(s, 'xxl', true) : '') + '</span>';
    var src = S.big[s.id] || Profile.miniOf(s.id) || '';
    return '<button type="button" class="mc-photo" data-photo-big="' + esc(s.id) + '" data-photo-name="' + esc(s.name || '') + '" aria-label="' + esc((s.name || '') + ' 사진 크게 보기') + '"><img src="' + esc(src) + '" alt=""></button>';
  }
  function cardHtml(sid) {
    var s = stu(sid);
    if (!s) return '<article class="mc-card is-gone"><p class="mc-name">명단에 없는 학생</p><p class="mc-meta">퇴원했거나 지워진 학생이에요</p></article>';
    var busy = !!S.busy[sid], saved = S.saved[sid];
    return '<article class="mc-card" data-mc-card="' + esc(sid) + '">' + photoHtml(s) +
      '<div class="mc-info"><p class="mc-name">' + esc(s.name || '') + '</p>' +
        '<p class="mc-meta">' + esc([s.className || '반 없음', [s.school, s.grade].filter(Boolean).join(' ')].filter(Boolean).join(' · ')) + '</p>' +
        (isHw(S.row) ? '<div class="mc-wkbox" data-mc-wkbox="' + esc(sid) + '">' + wkBox(sid) + '</div>' : '') +
        phoneBtns(s) +
        '<label class="mc-memo"><span>상담 메모</span><textarea class="input" rows="2" maxlength="1000" data-mc-memo="' + esc(sid) + '" placeholder="통화 · 문자 내용을 적어 두면 학생 상세 상담 기록에도 남아요"' + (busy ? ' disabled' : '') + '>' + esc(S.memo[sid] || '') + '</textarea></label>' +
        '<div class="mc-save"><button type="button" class="btn btn--sm btn--primary" data-mc-save="' + esc(sid) + '"' + (busy ? ' disabled' : '') + '>' + (busy ? '저장 중…' : '메모 저장') + '</button>' +
        (saved ? '<span class="mc-saved" role="status">' + esc(saved) + '</span>' : '') + '</div>' +
      '</div></article>';
  }
  function paint() {
    var body = document.getElementById('mcBody');
    if (!body) return;
    var t = document.getElementById('mcTitle');
    if (S.err) { body.innerHTML = '<p class="mc-empty">' + esc(S.err) + '</p>'; return; }
    if (!S.row) { body.innerHTML = '<p class="mc-empty">명단을 불러오는 중…</p>'; return; }
    var ids = S.row.sids || [];
    /* 230 — 명단 제목이 있으면 그대로(「반포 송림 · 12/28 미제출」 · 주간 우수자 등) · 없으면 예전 모양 */
    if (t) t.textContent = S.row.title ? S.row.title + ' · ' + ids.length + '명' : '미제출 ' + ids.length + '명 · ' + S.row.class_name + ' · ' + md(S.row.day) + ' 수업';
    var wk = isHw(S.row) ? '<p class="mc-note mc-note--wk">이번 주 ' + esc(md(spanOf(S.row.day, 0)[0]) + '~' + md(spanOf(S.row.day, 0)[1])) + ' (문자와 같은 기간) · ● 정시 · △ 늦게 · ✕ 미제출 · – 과제 없는 날 · 등록 전 · (낸 수/전체)</p>' : '';
    body.innerHTML = ids.length ? wk + '<p class="mc-note">사진을 누르면 크게 보여요 · 메모는 일반 상담으로 저장돼요</p><div class="mc-grid">' + ids.map(cardHtml).join('') + '</div>'
      : '<p class="mc-empty">미제출 학생이 없어요</p>';
  }
  function loadBig(ids) {
    ids.forEach(function (sid) {
      if (S.big[sid] || !(global.Profile && Profile.hasPhoto(sid))) return;
      Profile.photo(sid).then(function (src) {
        if (!src) return;
        S.big[sid] = src;
        var img = document.querySelector('[data-mc-card="' + sid + '"] .mc-photo img');
        if (img) img.src = src;
      });
    });
  }
  function show(id) {
    if (!id || !sb()) return Promise.resolve();
    S.id = id; S.row = null; S.err = '';
    var d = ensure();
    paint();
    if (!d.open) (global.Layer ? Layer.show(d) : d.showModal());
    return Promise.resolve(sb().from('miss_cards').select('*').eq('id', id)).then(function (r) {
      if (S.id !== id) return;
      var row = r && !r.error && r.data && r.data[0];
      if (!row) { S.err = r && r.error && /miss_cards|schema cache|does not exist/i.test(r.error.message || '') ? 'migration-228 SQL 을 먼저 실행해 주세요' : '이 명단을 볼 수 없어요 — 직원 로그인이 필요하거나 없는 명단이에요'; paint(); return; }
      S.row = row; paint(); loadBig(row.sids || []);
    }, function () { S.err = '명단을 불러오지 못했어요'; paint(); });
  }
  function save(sid) {
    var body = String(S.memo[sid] || '').trim();
    if (!body) { S.saved[sid] = '메모를 적어 주세요'; paint(); return Promise.resolve(false); }
    S.busy[sid] = true; S.saved[sid] = ''; paint();
    var row = { student_id: sid, note_date: today(), categories: ['상담'], kind: 'general', body: body, follow_up: false };
    return Promise.resolve(sb().from('student_notes').insert(row).select('id').single()).then(function (r) {
      delete S.busy[sid];
      if (r.error) { S.saved[sid] = '저장하지 못했어요 — ' + r.error.message; paint(); return false; }
      S.memo[sid] = ''; S.saved[sid] = '저장됨 · 학생 상세 상담 기록에도 남았어요';
      paint();
      if (global.Card && Card.notesChanged) Card.notesChanged(sid);
      global.dispatchEvent(new CustomEvent('jt:consult', { detail: { sid: sid } }));
      return true;
    }, function (e) { delete S.busy[sid]; S.saved[sid] = '저장하지 못했어요'; paint(); return false; });
  }

  global.addEventListener('jt:loaded', function () { loaded = true; if (S.id && !(document.getElementById('missCards') || {}).open) show(S.id); });
  global.addEventListener('hashchange', function () { var id = idFromHash(); if (id && loaded) show(id); else if (id) S.id = id; });
  global.addEventListener('jt:app', function () { var d = document.getElementById('missCards'); if (d && d.open && S.row && isHw(S.row)) [].forEach.call(d.querySelectorAll('[data-mc-wkbox]'), function (b) { b.innerHTML = wkBox(b.getAttribute('data-mc-wkbox')); }); });   /* 앱 기록이 늦게 오면 요일 줄만 다시(메모 칸은 그대로) */
  document.addEventListener('toggle', function (e) { var p = e.target && e.target.getAttribute && e.target.getAttribute('data-mc-prev'); if (p) S.prev[p] = !!e.target.open; }, true);
  global.addEventListener('jt:profiles', function () { var d = document.getElementById('missCards'); if (d && d.open && S.row) { paint(); loadBig(S.row.sids || []); } });
  document.addEventListener('input', function (e) { var m = e.target.closest && e.target.closest('[data-mc-memo]'); if (m) S.memo[m.getAttribute('data-mc-memo')] = m.value; });
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest || !t.closest('#missCards')) return;
    if (t.closest('[data-mc="close"]')) { document.getElementById('missCards').close(); return; }
    var b = t.closest('[data-mc-save]');
    if (b) { e.preventDefault(); save(b.getAttribute('data-mc-save')); }
  });

  global.MissCards = { show: show, save: save, idFromHash: idFromHash, spanOf: spanOf, _s: function () { return S; } };
})(window);

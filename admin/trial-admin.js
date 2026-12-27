/* ============================================================
   trial-admin.js — 코치룸 「🧪 체험반」 (20261225h · migration-217 staff_trial_list · 직원만)
   체험 마라톤(체험마라톤 3일 · 5일) 학생 목록 — 지금 러닝노트 홈이 「체험 홈 · 체험 레포트」로 보이는 학생만(_hub_trial)
   한 줄 = 이름 · 체험 반 · 기간 · 낸 날 · [체험 레포트 미리보기](학생 화면) · [학부모 화면] — 미리보기는 admin/preview.js(#코드/trial)
   20261225i(migration-218) — 위쪽 「📨 체험 자동 알림」(스위치 기본 꺼짐 · 템플릿 코드 넷 · [시험 발송] · 최근 발송 기록)
                              아래쪽 「📎 실제 사례」(원장만 · 학부모 동의 체크 · 사본 저장 · 다시 만들기 · 해제 · 사본 주소 /case/?k=)
   이름은 코치룸 화면에만 · 로그 · 저장 없음(번호는 뒤 4자리만)
   ============================================================ */
(function () {
  'use strict';
  function sb() { return window.SB && SB.client; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function md(d) { return /^\d{4}-\d{2}-\d{2}/.test(d || '') ? (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)) : ''; }
  function when(t) {
    var x = new Date(t);
    if (!t || isNaN(x)) return '';
    var k = new Date(x.getTime() + 9 * 3600e3).toISOString();
    return (+k.slice(5, 7)) + '/' + (+k.slice(8, 10)) + ' ' + k.slice(11, 16);
  }
  function days(a, b) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b || '') || b < a) return 0;
    var n = 0, t = new Date(a + 'T00:00:00Z'), z = new Date(b + 'T00:00:00Z');
    for (var i = 0; t <= z && i < 40; i++, t.setUTCDate(t.getUTCDate() + 1)) { var w = t.getUTCDay(); if (w >= 1 && w <= 5) n++; }
    return n;
  }
  function rowHtml(x) {
    var n = days(x.from, x.to);
    return '<li class="tr-row" data-id="' + esc(x.id) + '"><div class="tr-row__t"><b>' + (window.Profile && Profile.nameHtml ? Profile.nameHtml(x) : esc(x.name)) + '</b><small>' + esc((x.title || '') + ' · ' + md(x.from) + '~' + md(x.to)) + '</small></div>' +
      '<span class="tr-row__n">' + esc((+x.done || 0) + (n ? '/' + n : '') + '일 제출') + '</span>' +
      '<span class="tr-row__b"><button type="button" class="btn btn--sm" data-pv="student" data-pv-view="trial" data-sid="' + esc(x.id) + '">체험 레포트 미리보기</button>' +
      '<button type="button" class="btn btn--sm btn--ghost" data-pv="parent" data-pv-view="trial" data-sid="' + esc(x.id) + '">학부모 화면</button></span></li>';
  }
  function listHtml(rows) {
    if (!rows.length) return '<p class="field__hint">지금 체험 홈으로 보이는 학생이 없습니다.</p>';
    return '<ul class="tr-list">' + rows.map(rowHtml).join('') + '</ul>';
  }

  /* ---------- 📨 체험 자동 알림 ---------- */
  var KIND = { first: '첫 제출', done: '체험 완주', result: '체험 결과' }, TGT = { student: '학생', parent: '학부모' };
  var ST = { wait: '대기', sending: '보내는 중', sent: '보냄', fail: '실패', skip: '건너뜀', off: '꺼짐(기록만)' };
  var WHY = { switch_off: '스위치 꺼짐', old: '24시간 지남', notrial: '체험 학생 아님', nophone: '번호 없음', same: '학생과 같은 번호', nocode: '링크 없음', done: '완주 알림으로 대신', stuck: '응답 없음' };
  var TPL = [['sf', '학생 · 첫 제출'], ['sd', '학생 · 체험 완주'], ['sr', '학생 · 체험 결과'], ['pf', '학부모 · 첫 제출'], ['pd', '학부모 · 체험 완주'], ['pr', '학부모 · 체험 결과']];
  function logHtml(log) {
    if (!log.length) return '<p class="field__hint">아직 발송 기록이 없습니다.</p>';
    return '<ul class="tr-log">' + log.map(function (x) {
      return '<li class="tr-log__i tr-log__i--' + esc(x.status) + '"><span>' + esc(when(x.at)) + '</span><b>' + (x.test ? '[시험]' : (window.Profile && Profile.nameHtml ? Profile.nameHtml({ id: x.sid || x.student_id || '', name: x.name || '' }, { narrow: true }) : esc(x.name || ''))) + '</b>' +
        '<span>' + esc(KIND[x.kind] + ' · ' + TGT[x.target]) + '</span><span>' + esc((x.channel === 'kt' ? '알림톡' : x.channel === 'sms' ? '문자' : '') + (x.tail ? ' ·' + x.tail : '')) + '</span>' +
        '<em>' + esc(ST[x.status] || x.status) + (x.why ? ' · ' + (WHY[x.why] || x.why) : '') + (x.status === 'wait' && x.send_at ? ' · ' + when(x.send_at) + ' 예정' : '') + (x.error ? ' · ' + x.error : '') + '</em></li>';
    }).join('') + '</ul>';
  }
  function notifyHtml(n) {
    var own = !!n.owner, dis = own ? '' : ' disabled', c = n.counts || {};
    return '<section class="tr-box" data-tr="notify"><h3>📨 체험 자동 알림 <small>첫 제출 · 체험 완주 · 체험 결과(기간 끝난 다음 날) 때 학생 · 학부모에게 한 번씩</small></h3>' +
      '<label class="tr-sw"><input type="checkbox" id="trAuto"' + (n.auto ? ' checked' : '') + dis + '> 체험 자동 알림 ' + (n.auto ? '<b>켜짐</b>' : '<b>꺼짐</b>') + '</label>' +
      '<p class="field__hint">켜면 새 제출이 들어올 때 다음 예약(10분마다 3분째)에 보냅니다. 밤 10시 ~ 아침 8시에 생긴 알림은 아침 9시에. 꺼져 있는 동안 생긴 알림은 기록만 남고 나중에 켜도 보내지 않습니다.' + (own ? '' : ' 바꾸기는 원장 계정만 할 수 있어요.') + '</p>' +
      '<div class="tr-tpl">' + TPL.map(function (t) {
        return '<label>' + esc(t[1]) + '<input type="text" maxlength="80" data-tpl="' + t[0] + '" value="' + esc((n.tpl || {})[t[0]] || '') + '" placeholder="비우면 문자(LMS)"' + dis + '></label>';
      }).join('') + '</div>' +
      '<p class="field__hint">알림톡 템플릿 코드(승인 뒤 넣기 · 초안은 docs/kakao-trial-template.md). 비어 있으면 링크 든 문자로 보냅니다. 메시지에 신청 · 할인 안내는 넣지 않습니다.</p>' +
      '<div class="tr-act"><button type="button" class="btn btn--sm" id="trSave"' + dis + '>저장</button>' +
      '<button type="button" class="btn btn--sm btn--ghost" id="trTest"' + dis + '>시험 발송(원장 시험 번호 · 여섯 가지 · 밤에도)</button><span class="field__hint" id="trMsg" role="status"></span></div>' +
      (own && !n.test_phone ? '<p class="field__hint">⚠ 설정의 원장님 시험 번호가 비어 있어 시험 발송을 할 수 없습니다.</p>' : '') +
      '<p class="tr-cnt">대기 ' + (+c.wait || 0) + ' · 보냄 ' + (+c.sent || 0) + ' · 실패 ' + (+c.fail || 0) + ' · 건너뜀 ' + (+c.skip || 0) + '</p>' +
      '<details class="tr-logbox"><summary>최근 발송 기록</summary>' + logHtml(Array.isArray(n.log) ? n.log : []) + '</details></section>';
  }

  /* ---------- 📎 실제 사례 ---------- */
  /* 20261225j(migration-219) — 사본은 학생마다 하나씩 여러 개 · 체험 화면 [실제 사례 보기]는 설정 하나(app_settings 'trial' case)가 가리키는 사본 */
  function casesHtml(n, dis) {
    var xs = Array.isArray(n.cases) ? n.cases : [];
    if (!xs.length) return '';
    return '<ul class="tr-cases">' + xs.map(function (c) {
      return '<li><b>' + esc(c.name || '') + '</b> · ' + esc(md(c.day)) + ' 기준 · <a href="../case/?k=' + esc(c.k) + '" target="_blank" rel="noopener">사본 보기</a> ' +
        (c.cur ? '<em>체험 화면에 연결됨</em>' : '<button type="button" class="btn btn--sm btn--ghost" data-tr-pick="' + esc(c.k) + '"' + dis + '>체험 화면에 연결</button>') +
        ' <button type="button" class="btn btn--sm btn--ghost" data-tr-del="' + esc(c.k) + '"' + dis + '>사본 지우기</button></li>';
    }).join('') + '</ul>';
  }
  function caseHtml(n, list) {
    var own = !!n.owner, cs = n.case || null, dis = own ? '' : ' disabled';
    var cur = (cs ? '<p class="tr-case__cur">체험 화면에 연결된 사례: <b>' + esc(cs.name || '') + '</b> · ' + esc(md(cs.day)) + ' 기준 사본 · <a href="../case/?k=' + esc(cs.k) + '" target="_blank" rel="noopener" data-tr-case-link>사본 보기</a></p>'
      : '<p class="field__hint">체험 화면에 연결된 사례가 없습니다 — 체험 레포트에는 견본 화면이 보입니다.</p>') + casesHtml(n, dis) +
      (cs ? '<div class="tr-act"><button type="button" class="btn btn--sm btn--ghost" data-tr-pick=""' + dis + '>연결 끊기(견본으로)</button></div>' : '');
    return '<section class="tr-box" data-tr="case"><h3>📎 실제 사례 <small>체험 레포트 「정규반에서 열리는 것」의 [실제 사례 보기]</small></h3>' + cur +
      '<p class="field__hint">고른 학생의 정밀 분석을 그 순간 그대로 사본으로 저장합니다. 학생 이름만 가리고(박○○ · ○○아), 학생 메시지는 빼고, 기록 · 점수 · 풀이 사진은 그대로입니다. 사본 주소에는 학생 링크 코드가 없습니다.</p>' +
      '<div class="tr-act"><select id="trCaseSid"' + dis + '><option value="">학생 고르기</option>' + (list || []).map(function (s) {
        return '<option value="' + esc(s.id) + '"' + (cs && cs.sid === s.id ? ' selected' : '') + '>' + esc((s.name || '') + ' · ' + (s.class || '')) + '</option>';
      }).join('') + '</select></div>' +
      '<label class="tr-sw"><input type="checkbox" id="trConsent"' + dis + '> 학부모 동의를 받았습니다</label>' +
      '<div class="tr-act"><button type="button" class="btn btn--sm" id="trCaseMake"' + dis + '>사본 만들기 · 다시 만들기</button>' +
      (cs ? '<button type="button" class="btn btn--sm btn--ghost" id="trCaseClear"' + dis + '>연결된 사본 지우기</button>' : '') +
      '<span class="field__hint" id="trCaseMsg" role="status"></span></div>' + (own ? '' : '<p class="field__hint">사례 지정은 원장 계정만 할 수 있어요.</p>') + '</section>';
  }

  var dlg = null;
  function build() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal';
    dlg.id = 'trialModal';
    dlg.setAttribute('aria-label', '체험반');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title">🧪 체험반</h2></div>' +
      '<div class="modal__body"><div id="trialNotify"></div>' +
      '<p class="field__hint">체험 마라톤 학생 — 러닝노트 홈이 「체험 홈 · 체험 레포트」로 보이는 학생입니다. 미리보기는 학생이 보는 화면 그대로(바뀌는 것 없음).</p>' +
      '<div id="trialBody" class="field__hint">불러오는 중…</div><div id="trialCase"></div></div>' +
      '<div class="modal__foot"><div class="spacer"></div><button class="btn" type="button" id="trialClose">닫기</button></div>';
    document.body.appendChild(dlg);
    dlg.querySelector('#trialClose').addEventListener('click', function () { if (window.Layer) Layer.hide(dlg); else dlg.close(); });
    dlg.addEventListener('click', onClick);
    return dlg;
  }
  function noSql(r) { return r && r.error && /Could not find the function|does not exist|schema cache/i.test(r.error.message || ''); }
  function say(id, t) { var e = dlg && dlg.querySelector('#' + id); if (e) e.textContent = t; }
  function tplOf() {
    var o = {};
    Array.prototype.forEach.call(dlg.querySelectorAll('[data-tpl]'), function (i) { o[i.getAttribute('data-tpl')] = String(i.value || '').trim(); });
    return o;
  }
  function onClick(e) {
    var c = sb(), b = e.target.closest && e.target.closest('button');
    if (!b || !c) return;
    if (b.id === 'trSave') {
      var tp = tplOf(), bad = Object.keys(tp).filter(function (k) { return tp[k] && !/^[A-Za-z0-9_-]{4,80}$/.test(tp[k]); });
      if (bad.length) { say('trMsg', '템플릿 코드는 영문 · 숫자 · _ · - 4 ~ 80자입니다'); return; }
      var on = !!dlg.querySelector('#trAuto').checked;
      if (on && !window.confirm('체험 자동 알림을 켭니다. 이제부터 체험 학생이 첫 과제 · 마지막 과제를 내거나 체험 기간이 끝나면(다음 날) 학생 · 학부모에게 알림이 나갑니다. 켤까요?')) return;
      b.disabled = true; say('trMsg', '저장하는 중…');
      Promise.resolve(c.rpc('staff_trial_notify_set', { p_auto: on, p_tpl: tp })).then(function (r) {
        b.disabled = false;
        var d = r && r.data;
        if (!d || !d.ok) { say('trMsg', d && d.reason === 'owner' ? '원장 계정만 바꿀 수 있어요' : d && d.reason === 'tpl' ? '템플릿 코드 모양이 맞지 않습니다' : '저장하지 못했습니다'); return; }
        loadNotify();
      }, function () { b.disabled = false; say('trMsg', '저장하지 못했습니다'); });
      return;
    }
    if (b.id === 'trTest') {
      if (!c.functions || !c.functions.invoke) { say('trMsg', '알림 함수를 부를 수 없습니다'); return; }
      b.disabled = true; say('trMsg', '시험 발송 중…');
      Promise.resolve(c.functions.invoke('kakao-send', { body: { kind: 'trial', action: 'test' } })).then(function (r) {
        b.disabled = false;
        var d = r && r.data;
        if (!d || !d.ok) { say('trMsg', (d && d.message) || '시험 발송을 하지 못했습니다'); return; }
        say('trMsg', '원장님 시험 번호로 ' + d.sent + '통 보냄' + (d.failed ? ' · 실패 ' + d.failed + '통' : ''));
        loadNotify(true);
      }, function () { b.disabled = false; say('trMsg', '시험 발송을 하지 못했습니다'); });
      return;
    }
    if (b.id === 'trCaseMake') {
      var sid = dlg.querySelector('#trCaseSid').value;
      if (!sid) { say('trCaseMsg', '학생을 골라 주세요'); return; }
      if (!dlg.querySelector('#trConsent').checked) { say('trCaseMsg', '「학부모 동의를 받았습니다」에 체크해 주세요'); return; }
      b.disabled = true; say('trCaseMsg', '사본을 만드는 중…');
      Promise.resolve(c.rpc('staff_case_make', { p_student: sid, p_consent: true })).then(function (r) {
        b.disabled = false;
        var d = r && r.data, M = { owner: '원장 계정만 할 수 있어요', consent: '학부모 동의 체크가 필요합니다', nocode: '그 학생은 학부모 링크가 없습니다', nodata: '그 학생의 앱 기록이 없습니다', mask: '이름을 다 가리지 못해 저장하지 않았습니다', student: '학생을 찾지 못했습니다' };
        if (!d || !d.ok) { say('trCaseMsg', (d && M[d.reason]) || '사본을 만들지 못했습니다'); return; }
        loadNotify(); say('trCaseMsg', '저장했습니다 · 사진 ' + (+d.photos || 0) + '장');
      }, function () { b.disabled = false; say('trCaseMsg', '사본을 만들지 못했습니다'); });
      return;
    }
    if (b.hasAttribute('data-tr-pick')) {
      b.disabled = true;
      Promise.resolve(c.rpc('staff_case_pick', { p_k: b.getAttribute('data-tr-pick') })).then(function () { loadNotify(); }, function () { b.disabled = false; });
      return;
    }
    if (b.hasAttribute('data-tr-del')) {
      if (!window.confirm('이 사본을 지웁니다. 사본 주소는 더 이상 열리지 않습니다.')) return;
      b.disabled = true;
      Promise.resolve(c.rpc('staff_case_clear', { p_k: b.getAttribute('data-tr-del') })).then(function () { loadNotify(); }, function () { b.disabled = false; });
      return;
    }
    if (b.id === 'trCaseClear') {
      if (!window.confirm('체험 화면에 연결된 사본을 지웁니다. 사본 주소는 더 이상 열리지 않고 체험 레포트에는 견본이 보입니다.')) return;
      b.disabled = true;
      Promise.resolve(c.rpc('staff_case_clear')).then(function () { loadNotify(); }, function () { b.disabled = false; });
    }
  }
  var CASE_LIST = null;
  function loadNotify(keepMsg) {
    var c = sb(), box = dlg.querySelector('#trialNotify'), cb = dlg.querySelector('#trialCase');
    if (!c) return;
    Promise.all([c.rpc('staff_trial_notify'), CASE_LIST ? { data: CASE_LIST } : c.rpc('staff_case_list')]).then(function (x) {
      var r = x[0];
      if (!r || r.error || !r.data) { box.innerHTML = noSql(r) ? '<p class="field__hint">체험 자동 알림 · 실제 사례 — migration-218 SQL 을 먼저 실행해 주세요</p>' : ''; cb.innerHTML = ''; return; }
      var msg = keepMsg ? (dlg.querySelector('#trMsg') || {}).textContent : '';
      box.innerHTML = notifyHtml(r.data);
      if (msg) say('trMsg', msg);
      CASE_LIST = x[1] && Array.isArray(x[1].data) ? x[1].data : [];
      cb.innerHTML = caseHtml(r.data, CASE_LIST);
    }, function () { box.innerHTML = ''; cb.innerHTML = ''; });
  }
  function open() {
    var el = build(), body = el.querySelector('#trialBody'), c = sb();
    if (window.Layer) Layer.show(el); else if (el.showModal) el.showModal();
    body.textContent = '불러오는 중…';
    if (!c) { body.textContent = '로그인 정보를 확인하지 못했습니다'; return; }
    CASE_LIST = null;
    loadNotify();
    Promise.resolve(c.rpc('staff_trial_list')).then(function (r) {
      if (!r || r.error) {
        body.textContent = noSql(r) ? 'migration-217 SQL 을 먼저 실행해 주세요' : '목록을 불러오지 못했습니다';
        return;
      }
      body.innerHTML = listHtml(Array.isArray(r.data) ? r.data : []);
    }, function () { body.textContent = '목록을 불러오지 못했습니다'; });
  }
  window.TrialAdmin = { open: open, listHtml: listHtml, rowHtml: rowHtml, days: days, notifyHtml: notifyHtml, caseHtml: caseHtml, casesHtml: casesHtml, logHtml: logHtml };
})();

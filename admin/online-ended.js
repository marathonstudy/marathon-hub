/* ============================================================
   online-ended.js — 「오늘 → 💻 온라인」 종강반 · 새 달 반 (20261203d · migration-137 · 직원만)
   스위치(코치룸 설정 「온라인 정리 · 종강반 · 새 달 반」 · 처음엔 모두 꺼짐 — 꺼져 있으면 예전 화면 그대로)
     ended    — 진행 중인 반만 위에 · 종강반(앱 반 종료일이 지난 반)은 맨 아래 「종강반 보기 (n)」 안 · 반마다 카드(이름 · 기간 · 최종 숫자)
                종강반 화면 = 맨 위 「종강 · ○/○~○/○ · ○/○ 최종본」 · 그 반 기간 숫자(오늘 제출 · 이틀 이상 미제출 같은 진행 숫자 없음)
                학생 줄(이름 → 학생 카드: 러닝노트 미리보기 · 지난 레포트 · 상담 · 완주증) · 날짜별 기록 · [제출물]
                새로 보내기(레포트 알림톡 · 문자 · 독려)는 없음 · 보기 · 인쇄 · 완주증 다시 받기는 그대로
     freeze   — 종료일 + 7일 뒤 최종본(서버 · 한 시간마다) · [최종본 다시 만들기]는 원장만(확인 창)
     newmonth — 앱에 진행 중인데 코치룸에 없는 반 → 「새 달 반이 있어요 · 가져오기」(누를 때만) · 가져온 뒤 이어지는 학생은 새 반으로 옮김
   숫자 · 기간은 서버(online_class_periods · online_class_view)가 계산 · 여기는 그리기만 · 이름은 코치룸이 이미 가진 명단으로 붙임
   ============================================================ */
(function () {
  'use strict';
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return window.SB && SB.client; }
  function md(d) { return d ? (+String(d).slice(5, 7)) + '/' + (+String(d).slice(8, 10)) : ''; }
  /* 20261208f — 반 기간 보여 주기: 올해가 아닌 날짜는 연도까지(2028.8.31) · 올해는 8/31 */
  function mdY(d) { var s = String(d || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return md(d); return s.slice(0, 4) === today().slice(0, 4) ? md(s) : s.slice(0, 4) + '.' + (+s.slice(5, 7)) + '.' + (+s.slice(8, 10)); }
  function kmd(iso) { var t = Date.parse(iso || ''); if (!isFinite(t)) return ''; return md(new Date(t + 9 * 3600000).toISOString().slice(0, 10)); }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function today() { return window.DDay ? DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }

  var P = { at: 0, busy: false, conf: {}, by: {}, list: [], open: false, view: {}, apps: null, appsAt: 0, err: '' };
  var hook = null;
  function repaint() { if (hook) try { hook(); } catch (e) { note('ui_ended'); } }
  function note(kind) { var c = sb(); if (c) Promise.resolve(c.rpc('online_b_err', { p_kind: kind })).catch(function () {}); }

  /* ---------- 불러오기 (5분에 한 번) ---------- */
  /* 돌려줌: Promise(처음 한 번 받을 때까지 · 그 뒤엔 바로) — 반 카드 요약(이번 달)은 이걸 받은 뒤 진행 중인 반만 부른다 */
  function ready() { return !!P.at; }
  function load(force) {
    var c = sb();
    if (!c) { P.at = P.at || 1; return Promise.resolve(); }
    if (P.busy) return P.pr;
    if (!force && P.at && Date.now() - P.at < 300000) return Promise.resolve();
    P.busy = true;
    return (P.pr = Promise.resolve(c.rpc('online_class_periods')).then(function (r) {
      P.busy = false; P.at = Date.now();
      if (!r || r.error) { P.conf = {}; P.err = r && r.error ? r.error.message : ''; return; }
      var d = r.data || {};
      P.conf = d.conf || {}; P.list = d.classes || []; P.by = {};
      P.list.forEach(function (x) { P.by[x.class] = x; });
      loadApps();                                                     /* 새 달 반 알림 · 종강반 — 늘 켜짐 (20261204a) */
      if (P.owner == null) { P.owner = false; loadOwner(); }
      repaint();
    }, function () { P.busy = false; P.at = Date.now(); }));
  }
  function on() { return true; }   /* 종강반 정리 — 늘 켜짐 (20261204a · 허브는 스위치 없음 · 되돌리기 git revert) */
  function isEnded(cls) { return on() && !!P.by[cls] && P.by[cls].state === 'ended'; }
  function split(classes) {
    if (!on()) return { run: classes, ended: [] };
    return { run: classes.filter(function (c) { return !isEnded(c.name); }), ended: classes.filter(function (c) { return isEnded(c.name); }) };
  }

  /* ---------- 종강반 보기 (n) ---------- */
  function sumText(s) {
    if (!s) return '숫자 계산 전';
    return '평균 제출률 <b class="num">' + (s.avg == null ? '—' : s.avg + '%') + '</b>' +
      (s.finish_known ? ' · 완주 <b class="num">' + s.finish + '</b>명' : '') + ' · <b class="num">' + (s.n || 0) + '</b>명';
  }
  function finalText(x) {
    if (x.final_at) return kmd(x.final_at) + ' 최종본';
    return x.freeze_on ? md(x.freeze_on) + ' 최종본 예정 · 그때까지 기록 받는 중' : '최종본 전';
  }
  function cardHtml(c) {
    var x = P.by[c.name] || {}, k = esc(c.name);
    return '<div class="tdc-card ot-card ot-lcard oe-card" data-oe-open="' + k + '" role="button" tabindex="0" aria-label="' + k + ' 종강반 화면 열기">' +
      '<div class="ot-lrow"><span class="ot-lname">🏁 ' + esc(c.name) + '</span><span class="ot-line">' + sumText(x.summary) + '</span><span class="ot-go" aria-hidden="true">›</span></div>' +
      '<small class="muted-note">종강 · ' + esc(mdY(x.open) + '~' + mdY(x.close)) + ' · ' + esc(finalText(x)) + '</small></div>';
  }
  function listHtml(ended) {
    if (!ended.length) return '';
    try {
      return '<div class="oe-ended"><button type="button" class="btn btn--sm oe-toggle" data-oe-toggle aria-expanded="' + P.open + '">' + (P.open ? '종강반 접기' : '종강반 보기 (' + ended.length + ')') + '</button>' +
        (P.open ? '<div class="tdc-list-wrap ot-list oe-list">' + ended.map(cardHtml).join('') + '</div>' : '') + '</div>';
    } catch (e) { note('ui_ended'); return ''; }
  }

  /* ---------- 종강반 화면 ---------- */
  function names() {
    var m = {};
    ((window.Store && Store.getStudents && Store.getStudents()) || []).forEach(function (s) { if (s && s.id) m[s.id] = s.name || ''; });
    return m;
  }
  function loadView(cls, force) {
    var c = sb(), v = P.view[cls];
    if (!c || (v && v.busy) || (!force && v && v.d)) return;
    P.view[cls] = { busy: true };
    Promise.resolve(c.rpc('online_class_view', { p_class: cls })).then(function (r) {
      P.view[cls] = r && !r.error ? { d: r.data } : { err: (r && r.error && r.error.message) || '불러오지 못했어요' };
      repaint();
    }, function () { P.view[cls] = { err: '불러오지 못했어요' }; repaint(); });
  }
  var MK = { o: ['●', '정시'], l: ['△', '늦게'], x: ['✕', '미제출'], '.': ['', ''], '-': ['', ''] };
  function marksHtml(m, open) {
    if (!m) return '';
    var o = open ? new Date(open + 'T00:00:00Z') : null;
    return '<span class="oe-marks" aria-label="날짜별 기록">' + m.split('').map(function (ch, i) {
      var k = MK[ch] || MK['.'], dt = o ? new Date(o.getTime() + i * 86400000).toISOString().slice(0, 10) : '';
      return '<i class="oe-m oe-m--' + (ch === '.' ? 'off' : ch === '-' ? 'fut' : ch) + '" title="' + esc(md(dt) + (k[1] ? ' ' + k[1] : '')) + '">' + k[0] + '</i>';
    }).join('') + '</span>';
  }
  function viewHtml(cls) {
    var x = P.by[cls] || {}, v = P.view[cls] || null;
    if (!v) loadView(cls);
    try {
      var head = '<div class="ot-vhead" data-ot-vhead><h2 class="ot-vtitle">🏁 ' + esc(cls) + '</h2>' +
        '<div class="ot-vnav"><button type="button" class="btn btn--sm" data-ot-back>◀ 반 목록</button>' +
          (window.Roster ? Roster.btnHtml(cls) : '') +
          (window.ClassGlance ? ClassGlance.btnHtml(cls) : '') +   /* 📊 반 한눈에 — 종강반은 최종 숫자 (20261203e) */
          (P.owner ? '<button type="button" class="btn btn--sm btn--ghost" data-oe-remake="' + esc(cls) + '">최종본 다시 만들기</button>' : '') + '</div>' +
        '<p class="oe-top"><b>종강</b> · ' + esc(mdY(x.open) + '~' + mdY(x.close)) + ' · ' + esc(finalText(x)) + '</p></div>';
      var body;
      if (!v || v.busy) body = '<p class="muted-note">불러오는 중…</p>';
      else if (v.err) body = '<p class="muted-note">' + esc(v.err) + '</p> <button type="button" class="btn btn--sm" data-oe-reload="' + esc(cls) + '">다시 불러오기</button>';
      else if (!v.d || v.d.ok === false) body = '<p class="muted-note">앱 반 기간을 아직 못 받았어요 · 학생 기록을 받은 뒤 다시 열어 주세요</p>';
      else {
        var d = v.d, s = d.summary || {}, nm = names(), open = d.open || x.open, close = d.close || x.close;
        var rows = (d.rows || []).filter(function (r) { return r.joined; }).slice().sort(function (a, b) { return (b.rate || 0) - (a.rate || 0) || String(nm[a.id] || '').localeCompare(String(nm[b.id] || '')); });
        var none = (d.rows || []).filter(function (r) { return !r.joined; }).length;
        body = '<div class="oe-sum">' +
            '<span>평균 제출률 <b class="num">' + (s.avg == null ? '—' : s.avg + '%') + '</b></span>' +
            '<span>정시 <b class="num">' + (s.on_rate == null ? '—' : s.on_rate + '%') + '</b></span>' +
            (s.finish_known ? '<span>완주 <b class="num">' + s.finish + '/' + s.finish_known + '</b>명</span>' : '<span>완주 <b>앱 구간 기록 없음</b></span>') +
            '<span>참여 <b class="num">' + (s.n || 0) + '</b>명' + (none ? ' <small>(기록 없음 ' + none + '명)</small>' : '') + '</span>' +
            '<small class="muted-note">' + esc(mdY(open) + '~' + mdY(close)) + ' 그 반 기록만 · ' + (d.final ? '최종본(다시 계산 안 함)' : '종료일 + 7일까지 새로 받은 기록으로 바뀔 수 있어요') + '</small></div>' +
          '<div class="oe-tblwrap"><table class="ot-table oe-table"><thead><tr><th>이름</th><th>제출</th><th>제출률</th><th>1구간</th><th>2구간</th><th>3구간</th><th>완주</th><th>날짜별 (● 정시 △ 늦게 ✕ 미제출)</th><th></th></tr></thead><tbody>' +
          rows.map(function (r) {
            var sc = function (no) { var z = (r.secs || []).filter(function (q) { return q.no === no; })[0]; return z ? '<span class="' + (z.pass ? 'oe-pass' : 'oe-miss') + '">' + z.rate + '%</span>' : '—'; };
            return '<tr><td><button type="button" class="ot-nm" data-cs-open="' + esc(r.id) + '">' + Profile.nameHtml({ id: nm[r.id] ? r.id : '', name: nm[r.id] || '(명단 밖)' }, { narrow: true }) + '</button></td>' +
              '<td class="num">' + r.done + '/' + r.open + '</td><td class="num">' + (r.rate == null ? '—' : r.rate + '%') + '</td>' +
              '<td>' + sc(1) + '</td><td>' + sc(2) + '</td><td>' + sc(3) + '</td><td>' + (r.finish === true ? '🏁' : r.finish === false ? '—' : '') + '</td>' +
              '<td>' + marksHtml(r.marks, open) + '</td>' +
              '<td>' + (window.SubView ? '<button type="button" class="btn btn--sm btn--ghost" data-oe-sub="' + esc(r.id) + '" data-oe-from="' + esc(open) + '" data-oe-to="' + esc(close) + '">제출물</button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>' +
          '<p class="muted-note">이름을 누르면 학생 카드(러닝노트 미리보기 · 지난 레포트 · 상담 · 완주증 · 기록증) · 종강반은 새로 보내기(레포트 알림톡 · 문자 · 독려)가 없어요</p>';
      }
      return '<section class="ot-sec ot-tbl ot-view oe-view" aria-label="종강반 화면">' + head + body + '</section>';
    } catch (e) { note('ui_view'); return '<section class="ot-sec ot-view"><button type="button" class="btn btn--sm" data-ot-back>◀ 반 목록</button><p class="muted-note">이 화면을 그리지 못했어요</p></section>'; }
  }

  /* ---------- 새 달 반 (앱에 진행 중인데 코치룸에 없는 반) ---------- */
  /* 20261208e — 넣을 반인지: 「지금 반」 판정 한 곳(NoteStats.clsLive — 이름에 월이 있으면 그 달 · [11-12월] 범위 · 없으면 앱 기간이 오늘 포함)
     + 다음 달 월간 반(이름의 달 = 다음 달 · 앱 끝날이 다음 달 전이 아님) · 끝난 반은 절대 안 넣음 */
  function newMonthOk(x, t) {
    var NS = window.NoteStats;
    if (!x || !x.title) return false;
    var open = String(x.open || '').slice(0, 10), close = String(x.close || '').slice(0, 10), ok10 = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(v); };
    if (ok10(close) && close < t) return false;                                        /* 끝난 반 */
    if (NS && NS.clsManaged && !NS.clsManaged(x.title)) return false;                  /* 20261208f — 코치룸 관리 대상(월별 · 썸머 · 윈터 마라톤)만 */
    if (NS && NS.clsLive) {
      if (NS.clsLive(x.title, open, close, t)) return true;
      var mm = NS.clsMonths ? NS.clsMonths(x.title) : null;
      var y = +t.slice(0, 4), m = +t.slice(5, 7) + 1; if (m > 12) { m = 1; y++; }
      var next = y + '-' + (m < 10 ? '0' : '') + m + '-15';                              /* 다음 달 가운데 날 */
      if (!mm) {                                                                        /* 썸머 · 윈터 마라톤(월 없음) — 다음 달 안에 시작하면 */
        var nextEnd = next.slice(0, 8) + '31';
        return ok10(open) && open <= nextEnd && !(ok10(close) && close < t);
      }
      return NS.clsLive(x.title, '', '', next) && !(ok10(close) && close < next.slice(0, 8) + '01');
    }
    return ok10(open) && ok10(close) && open <= t && close >= t;
  }
  function loadApps() {
    if (P.apps && Date.now() - P.appsAt < 600000) return;
    var c = sb();
    if (!c || !c.functions) return;
    P.appsAt = Date.now();
    Promise.all([Promise.resolve(c.functions.invoke('app-sync', { body: { action: 'app_classes' } })), Promise.resolve(c.from('classes').select('name,app_class_id,archived'))]).then(function (a) {
      var r = (a[0] && a[0].data) || {}, have = {};
      ((a[1] && a[1].data) || []).forEach(function (x) { if (!x.archived && x.app_class_id != null) have[String(x.app_class_id)] = 1; });
      var t = today();
      /* 20261204f — 월별 마라톤 기간 규칙(OnlineRun.span · 이름에 「N월」 → 그 달 1일 ~ 말일) */
      var d10 = function (v) { return String(v || '').slice(0, 10); };
      /* 20261208f — 판정은 앱 날짜 그대로(끝난 반 · 앱 기간) · 보여 줄 기간만 이름의 달로 — 그 달은 오늘에 가까운 해(앱 끝날이 2028 이어도 이번 12월) · [11-12월] 범위는 앱 날짜 */
      var sp = function (x) {
        x = Object.assign({}, x, { open: d10(x.open), close: d10(x.close) });
        var NS = window.NoteStats, mm = NS && NS.clsMonths ? NS.clsMonths(x.title) : null;
        if (!mm || mm[0] !== mm[1] || !window.OnlineRun || !OnlineRun.span) return x;
        var s = OnlineRun.span(mm[0], t, t);
        return Object.assign({}, x, { open: s.open || x.open, close: s.close || x.close });
      };
      P.apps = r.ok ? (r.classes || []).filter(function (x) { return x && !have[String(x.id)] && !x.ended && newMonthOk(Object.assign({}, x, { open: d10(x.open), close: d10(x.close) }), t); }).map(sp) : null;
      repaint();
    }, function () { P.apps = null; });
  }
  /* 이어 듣는 학생 옮기기 — 버튼 · 미리보기 없음(20261204e · migration-142): 매일 명단 맞추기 · 앱 반 명단을 열 때 · 가져오기 직후 자동, 결과는 「오늘」 설정 창 일지에만 */
  function noticeHtml() {
    if (!P.apps || !P.apps.length) return '';
    try {
      return '<div class="oe-new" role="status"><b>새 달 반이 있어요</b> <span class="muted-note">앱에 진행 중인데 코치룸에 없는 반 ' + P.apps.length + '개 — ' +
        P.apps.map(function (x) { return esc(x.title) + ' (' + esc(mdY(x.open) + '~' + mdY(x.close)) + ')'; }).join(' · ') + '</span> ' +
        '<button type="button" class="btn btn--sm" data-oe-import>가져오기</button></div>';
    } catch (e) { note('ui_newmonth'); return ''; }
  }
  /* 가져오기 뒤 — 이어지는 학생을 새 반으로 (online.js 가 부름) */
  function afterImport(classNames) {
    var c = sb();
    if (!c) return Promise.resolve(0);
    var n = 0;
    return (classNames || []).reduce(function (p, name) {
      return p.then(function () {
        return Promise.resolve(c.rpc('online_newmonth_move', { p_class: name })).then(function (r) { if (r && !r.error && r.data && r.data.moved) n += r.data.moved; }, function () {});
      });
    }, Promise.resolve()).then(function () {
      if (n) toast('지난 달 반에서 이어지는 학생 ' + n + '명을 새 반으로 옮겼어요 (링크 · 지난 기록 그대로)', 'good');
      P.apps = null; P.appsAt = 0; load(true);
      return n;
    });
  }

  /* ---------- 누르기 ---------- */
  function click(e, openView) {
    var t = e.target, b;
    if (!t || !t.closest) return false;
    if (t.closest('[data-oe-toggle]')) { P.open = !P.open; repaint(); return true; }
    b = t.closest('[data-oe-open]');
    if (b && !t.closest('button:not([data-oe-open]), a')) { openView(b.getAttribute('data-oe-open')); return true; }
    b = t.closest('[data-oe-reload]');
    if (b) { loadView(b.getAttribute('data-oe-reload'), true); repaint(); return true; }
    b = t.closest('[data-oe-sub]');
    if (b) { if (window.SubView) SubView.openStaff({ student: b.getAttribute('data-oe-sub'), from: b.getAttribute('data-oe-from'), to: b.getAttribute('data-oe-to'), title: '' }); return true; }
    if (t.closest('[data-oe-import]')) { if (window.OnlineClass && OnlineClass.openImport) OnlineClass.openImport(); return true; }
    b = t.closest('[data-oe-remake]');
    if (b) { remake(b.getAttribute('data-oe-remake')); return true; }
    return false;
  }
  function remake(cls) {
    if (!window.UI || !UI.confirmAsk) return;
    UI.confirmAsk('최종본 다시 만들기', '‘' + cls + '’ 최종본을 지우고 지금 받아 둔 기록으로 다시 만들어요. 원장만 할 수 있어요.', '다시 만들기').then(function (ok) {
      if (!ok) return;
      Promise.resolve(sb().rpc('online_final_remake', { p_class: cls })).then(function (r) {
        if (r.error) { toast(r.error.message, 'bad'); return; }
        toast(r.data && r.data.ok ? '최종본을 다시 만들었어요' : '다시 만들지 못했어요 (앱 반 기간이 없음)', r.data && r.data.ok ? 'good' : 'bad');
        P.view[cls] = null; load(true);
      });
    });
  }
  function loadOwner() {
    var c = sb();
    if (!c) return;
    Promise.resolve(c.rpc('online_b_get')).then(function (r) { P.owner = !!(r && !r.error && r.data && r.data.owner); if (P.owner) repaint(); }, function () {});
  }

  /* ---------- 설정 창 — 최종본 몇 개 반인지만 (20261204a 스위치 없앰 · 기록은 「제출물 · 영상」과 같은 표) ---------- */
  function setLoad() {
    var c = sb(), st = document.querySelector('#oeState');
    if (!c || !st) return;
    Promise.resolve(c.rpc('online_b_get')).then(function (r) {
      if (!r || r.error) { st.textContent = r && r.error && /Could not find the function|does not exist|schema cache/i.test(r.error.message) ? 'migration-137 SQL 을 먼저 실행해 주세요' : (r && r.error ? r.error.message : ''); return; }
      st.textContent = r.data && r.data.finals != null ? '종강반 최종본 ' + r.data.finals + '개 반' : '';
    }, function () {});
  }
  var sbtn = document.querySelector('#tdSettingsBtn');
  if (sbtn) sbtn.addEventListener('click', setLoad);

  window.OnlineEnded = { newMonthOk: newMonthOk, load: load, ready: ready, on: on, setLoad: setLoad, isEnded: isEnded, split: split, listHtml: listHtml, viewHtml: viewHtml, noticeHtml: noticeHtml, click: click, afterImport: afterImport,
                         setHook: function (f) { hook = f; }, loadOwner: loadOwner, _state: function () { return P; } };
})();

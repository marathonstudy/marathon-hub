/* ============================================================
   finish-admin.js — 코치룸 더보기 「🏁 완주증」 (직원만 · 20261114a · migration-110 · assets/finish.js)
   위쪽 [1년 완주증 | 이달의 완주증] · 반 · 기간(1년: 개강일 ~ 종강일 · 반 관리 → 수업 설정 값) / 달(이달)
   반 전체를 작게 훑어보는 목록 — 학생마다 작은 A4 미리보기 · 칭호 바꾸기 · 하이라이트 고르기(3개까지 · 빼기) · 선생님 한마디
     1년판 한마디: [AI 초안](text-polish · draft — 키는 Secrets · 이름은 보내지 않음) → 고치고 [확정] 해야 인쇄 · 링크에 들어감 · 확정 전 빨간 「한마디 확인 필요」
     이달판 한마디: 기본 없음 · 넣고 [확정]하면 보임
   「확인 필요」(기록이 아주 적음 · 옛 기록을 다 못 받음 「기록 받는 중 n/11달」)는 맨 위에 모은다
   [이 반 전체 인쇄] · 학생마다 [인쇄] — 새 창에 A4 장마다 한 학생(Ctrl+P) · 학생 정보는 화면에서만(파일로 남기지 않음)
   20261115b — [이 반 전체 인쇄] 옆 [📥 PDF 받기](범위 큰 버튼 넷 · 대상 「체크한 학생만 / 반 전체」 · 한 명이면 PDF 하나) · 창 아래 「화면 판」
   20261115a — 카드 왼쪽 위 체크 · 고정 막대로 한 번에 확정 · 확정 풀기 · 러닝노트 공개 · 공개 취소 · 거르기 칩 · 상태 색 배지 (아래 「한 번에」)
   ============================================================ */
(function () {
  'use strict';
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function today() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function prevMonth(t) { var d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 2, 1)); return d.toISOString().slice(0, 7); }
  function monthEnd(ym) { return new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10); }
  function abs(p) { try { return new URL(p, location.href).href; } catch (e) { return p; } }

  /* mark = 고른 학생(카드 왼쪽 위 체크) · filter = 목록 위 거르기 칩 · draft = 아직 저장 안 한 한마디(다시 그려도 그대로) · bk = 한 번에 하는 중 (20261115a) */
  var S = { kind: 'year', cls: '', from: '', to: '', month: '', classes: [], rows: [], busy: false, err: '', open: {}, mark: {}, filter: 'all', draft: {}, bk: '' };
  /* 원장님 서명 (20261114h · migration-113) — Storage 비공개 버킷 staff-private/signature.png · 직원 로그인으로 짧은 signed URL(2분) → 그림을 받아 이 화면 메모리(blob:)에만
     저장소 · 파일 · 러닝노트 · 사진 공유 · 링크에는 넣지 않음 · 못 받으면 빈 서명 칸 · 인쇄는 그대로 */
  var SIGN = { url: '', state: '', p: null };
  function loadSign() {
    if (SIGN.p) return SIGN.p;
    SIGN.state = 'loading';
    var st = sb() && sb().storage;
    if (!st || !st.from) { SIGN.state = 'fail'; return (SIGN.p = Promise.resolve('')); }
    SIGN.p = Promise.resolve(st.from('staff-private').createSignedUrl('signature.png', 120)).then(function (r) {
      var u = r && !r.error && r.data && (r.data.signedUrl || r.data.signedURL);
      if (!u) throw new Error('nourl');
      return fetch(u, { cache: 'no-store' });
    }).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.blob();
    }).then(function (b) {
      if (!b || !/^image\//.test(b.type || 'image/png') || !b.size) throw new Error('type');
      SIGN.url = URL.createObjectURL(b); SIGN.state = 'ok';
      return SIGN.url;
    }).catch(function () { SIGN.url = ''; SIGN.state = 'fail'; SIGN.p = null; return ''; });
    return SIGN.p;
  }
  /* 서명 · 편지 글꼴을 기다린 뒤(최대 2.5초) — 못 받아도 그대로 진행 */
  function ready() {
    var t = new Promise(function (res) { setTimeout(res, 2500); });
    return Promise.race([Promise.all([loadSign(), Finish.loadFont ? Finish.loadFont(2500) : null]), t]);
  }
  function popt(extra) { return Object.assign({ base: '../assets/chars/', signImg: SIGN.url || '' }, extra || {}); }
  var dlg = null;
  function pkey() { return S.kind === 'year' ? S.from + '~' + S.to : S.month; }
  /* 증서 이름 (20270101d) — 1년 = 「완주증」(직원이 확정 · 공개) · 달마다 = 「기록증」(그달 과제 기록이 있으면 매달 저절로 · 완주 여부와 상관없음) */
  function cn() { return S.kind === 'year' ? '완주증' : '기록증'; }

  function modal() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal modal--wide fa-modal';
    dlg.id = 'finishModal';
    dlg.setAttribute('aria-labelledby', 'faTitle');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="faTitle">🏁 완주증 · 기록증</h2>' +
      '<p class="modal__desc">반을 고르면 학생마다 A4 한 장씩 만들어져요. 칭호 · 하이라이트를 바꾸고 한마디를 확정한 뒤 인쇄하세요.</p></div>' +
      '<div class="modal__body" id="faBody"></div>' +
      '<div class="modal__foot"><span class="muted-note fa-ver" title="화면이 옛것이면 Ctrl + Shift + R 로 새로 고침">화면 판 ' + esc((window.CONFIG && CONFIG.version) || '') + '</span><div class="spacer"></div><button class="btn" type="button" data-fa-close>닫기</button></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', onClick);
    dlg.addEventListener('change', onChange);
    dlg.addEventListener('input', onInput);
    return dlg;
  }

  /* ---------- 불러오기 ---------- */
  /* 반 이름 줄 (migration-112 class_lines) — { 반: { kind, line } } · 112 전이면 반 이름만 */
  var LINES = {};
  function loadLines() { return Promise.resolve(sb().rpc('class_lines')).then(function (r) { LINES = (r && !r.error && r.data) || {}; }, function () { LINES = {}; }); }
  function lineOf(cls) { return (LINES[cls] && LINES[cls].line) || cls; }
  function onlineCls(cls) { return !!(LINES[cls] && LINES[cls].kind === 'online'); }
  /* 온라인 반 1년판 — 앱 학생 id 로 이어 붙인 기록의 첫 달 1일 ~ 마지막 달 말일(오늘을 넘지 않음) */
  function spanOf(data, old) {
    var ds = [];
    ((data && data.history) || []).concat((old && old.history) || []).forEach(function (h) { var d = String(h && h.submittedAt || '').slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d)) ds.push(d); });
    if (!ds.length) return null;
    ds.sort();
    var f = ds[0].slice(0, 8) + '01', l = monthEnd(ds[ds.length - 1].slice(0, 7));
    return { from: f, to: l > today() ? today() : l };
  }
  function loadClasses() {
    var c = sb();
    loadLines();
    /* finish_race(115 · 레이스 기록 넣기 · 반마다 서버) → 115 전이면 없이 → kind 도 없으면 그것도 없이 */
    return Promise.resolve(c.from('classes').select('name,first_lesson,end_on,archived,kind,finish_race')).then(function (r) {
      if (!r.error) { RACE_SQL = true; return r.data || []; }
      RACE_SQL = false;
      return Promise.resolve(c.from('classes').select('name,first_lesson,end_on,archived,kind')).then(function (r1) {
        if (!r1.error) return r1.data || [];
        return Promise.resolve(c.from('classes').select('name,first_lesson,end_on,archived')).then(function (r2) { return r2.data || []; });
      });
    }).then(function (list) {
      S.classes = list.filter(function (x) { return !x.archived; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    });
  }
  function setClass(name) {
    S.cls = name;
    var c = S.classes.filter(function (x) { return x.name === name; })[0] || {};
    S.from = c.first_lesson || (today().slice(0, 4) + '-01-01');
    S.to = c.end_on || today();
  }
  function badgesOf(id) {
    return Promise.resolve(sb().rpc('staff_badges', { p_student: id })).then(function (r) { return r && !r.error ? r.data : null; }, function () { return null; });
  }
  function load() {
    if (!S.cls) { paint(); return; }
    S.busy = true; S.err = ''; S.rows = []; S.mark = {}; S.draft = {}; paint();
    if (window.FinRec) FinRec.reset();
    var key = pkey(), kind = S.kind, cls0 = S.cls;
    Promise.resolve(sb().rpc('finish_class', { p_class: S.cls, p_kind: kind, p_key: key })).then(function (r) {
      if (r.error) { S.busy = false; S.err = /finish_class|function/.test(r.error.message || '') ? 'migration-110 SQL 을 먼저 실행해 주세요.' : r.error.message; paint(); return; }
      var list = r.data || [], out = [], i = 0;
      /* 배지는 4명씩 나눠 받기 */
      function next() {
        var part = list.slice(i, i + 4); i += 4;
        if (!part.length) {
          S.busy = false; S.rows = out; build(); paint();
          if (window.FinRec) FinRec.load(S.cls).then(function () { if (S.cls === cls0) paintList(); });      /* 기록 상태 (20261115d · migration-116 · 없으면 앱 연결 · 기록 적음만) */
          return;
        }
        Promise.all(part.map(function (s) { return badgesOf(s.id).then(function (b) { s.badges = b; return s; }); })).then(function (xs) { out = out.concat(xs); next(); });
      }
      next();
    }, function (e) { S.busy = false; S.err = String((e && e.message) || e); paint(); });
  }
  /* 옛 기록 받는 중 — 1월 ~ 이번 달 중 받은 달(옛 기록 달 + 지금 기록이 있는 달) */
  /* 20261209d — 받아야 할 마지막 달 = 오늘과 고른 기간 끝 중 이른 달(예전엔 늘 이번 달 → 11월에 끝난 반은 12월 기록이 없어 「아직 받는 중」에 멈춤) */
  function lastDue() {
    var t = today(), to = S.kind === 'year' ? String(S.to || '') : (S.month ? monthEnd(S.month) : '');
    return /^\d{4}-\d{2}/.test(to) && to < t ? to : t;
  }
  function covered(s) {
    var t = lastDue(), y = (S.kind === 'year' ? S.from : S.month + '-01').slice(0, 4), months = [], got = {};
    for (var m = 1; m <= +t.slice(5, 7) && y === t.slice(0, 4); m++) months.push(y + '-' + String(m).padStart(2, '0'));
    (s.old_parts || []).forEach(function (m2) { got[m2] = 1; });
    ((s.old && s.old.history) || []).concat((s.data && s.data.history) || []).forEach(function (h) { var k = String(h && h.submittedAt || '').slice(0, 7); if (k) got[k] = 1; });
    return { n: months.filter(function (m2) { return got[m2]; }).length, total: months.length };
  }
  function dataFirst(s) { var f = ''; ((s.data && s.data.history) || []).forEach(function (h) { var d = String(h && h.submittedAt || '').slice(0, 10); if (d && (!f || d < f)) f = d; }); return f; }
  function oldProgress(s) {
    if (!s.linked) return null;
    var cut = s.old && s.old.cut ? String(s.old.cut) : '', df = dataFirst(s);
    /* 20261114c — 예전에는 수강 시작일 전까지만 받아 1월 개강 학생은 「다 받음」으로 끝났다 → 받은 끝(cut)이 지금 기록 시작보다 앞이면 아직 받는 중 */
    var stale = s.old_at && df && (!cut || cut.slice(0, 7) < df.slice(0, 7));
    if (s.old_at && !stale) return null;
    var t = lastDue(), y = (S.kind === 'year' ? S.from : S.month + '-01').slice(0, 4), months = [];
    for (var m = 1; m <= +t.slice(5, 7) && y === t.slice(0, 4); m++) months.push(y + '-' + String(m).padStart(2, '0'));
    if (!months.length) return null;
    var c = covered(s);
    return c.n >= c.total ? null : c;                                      /* 모든 달이 있으면 받는 중 표시 없음 */
  }
  function build(only) {
    var from = S.kind === 'year' ? S.from : S.month + '-01', to = S.kind === 'year' ? S.to : monthEnd(S.month);
    (only || S.rows).forEach(function (s) {
      /* finish_class 가 주는 cert = 저장된 고르기(finish_certs) → dbCert 로 옮기고, cert 자리에는 계산한 완주증 */
      if (!('dbCert' in s)) s.dbCert = s.cert && !s.cert.titles ? s.cert : null;
      s._saved = null;
      var data = Object.assign({}, s.data || {});
      if (s.old && typeof s.old === 'object') data.old = s.old;
      var sp = S.kind === 'year' && onlineCls(S.cls) ? spanOf(s.data, s.old) : null;
      s.cert = Finish.compute(data, { kind: S.kind, from: sp ? sp.from : from, to: sp ? sp.to : to, today: today(), badges: s.badges, game: s.game || {}, name: s.name, cls: lineOf(S.cls) });
    });
  }
  function savedOf(s) { return s._saved || (s._saved = Object.assign({ title_key: '', hl_keys: [], note: '', note_ok: false, published: false }, s.dbCert || {})); }
  function viewOf(s) { return Finish.view(s.cert, savedOf(s)); }
  function needCheck(s) { return s.cert.low || !!oldProgress(s); }

  /* ---------- 그리기 ---------- */
  function headHtml() {
    var kinds = [['year', '1년 완주증'], ['month', '이달의 기록증']];
    return '<div class="fa-head">' +
      '<div class="fa-seg" role="group" aria-label="종류">' + kinds.map(function (k) { return '<button type="button" class="fa-seg__b' + (S.kind === k[0] ? ' is-on' : '') + '" data-fa-kind="' + k[0] + '" aria-pressed="' + (S.kind === k[0]) + '">' + k[1] + '</button>'; }).join('') + '</div>' +
      '<label class="fa-f"><span>반</span><select class="input" id="faClass"><option value="">반 고르기</option>' + S.classes.map(function (c) { return '<option' + (c.name === S.cls ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
      (S.kind === 'year'
        ? '<label class="fa-f"><span>개강일</span><input class="input" type="date" id="faFrom" value="' + esc(S.from) + '"></label><label class="fa-f"><span>종강일</span><input class="input" type="date" id="faTo" value="' + esc(S.to) + '"></label>'
        : '<label class="fa-f"><span>달</span><input class="input" type="month" id="faMonth" value="' + esc(S.month) + '"></label>') +
      (S.kind === 'year' && S.cls ? '<label class="fa-p2" title="반마다 저장 · 다른 PC 에서도 같아요 · 「크게」 미리보기는 늘 전체"><input type="checkbox" data-fa-p2' + (p2On() ? ' checked' : '') + '> 레이스 기록 넣기</label>' : '') +
      (S.rows.length ? '<div class="fa-acts" role="group" aria-label="인쇄 · PDF · 보내기">' +      /* 20261115b — 인쇄 · PDF 받기를 한 묶음으로(줄이 바뀌어도 나란히) */
        '<button type="button" class="btn btn--primary" data-fa-printall>이 반 전체 인쇄</button>' +
        '<button type="button" class="btn" data-fa-pdfall>📥 PDF 받기</button>' +
        '<button type="button" class="btn" data-fa-send>📨 ' + cn() + ' 보내기</button></div>' : '') +
      '</div>' + (S.kind === 'year' ? '<p class="field__hint">' + (onlineCls(S.cls) ? '온라인 반은 학생마다 앱 기록의 첫 달 ~ 마지막 달로 만들어요(여러 앱 반 기록을 이어 붙임).' : '종강일 · 개강일은 반 관리 → 수업 설정에서 반마다 바꿀 수 있어요. 여기서 바꾸면 이 화면에만 써요.') + '</p>' : '');
  }
  function cardHtml(s) {
    var sv = savedOf(s), v = viewOf(s), year = S.kind === 'year', open = !!S.open[s.id];
    var titles = '<select class="input fa-title" data-fa-title="' + s.id + '">' + s.cert.titles.map(function (t) { return '<option value="' + esc(t.key) + '"' + (v.title === t.text ? ' selected' : '') + '>' + esc(t.text) + '</option>'; }).join('') + '</select>';
    var chosen = v.hls.map(function (x) { return x.key; });
    var hls = s.cert.hls.length ? '<div class="fa-hls">' + s.cert.hls.map(function (h) {
      var on = chosen.indexOf(h.key) >= 0;
      return '<label class="fa-hl' + (on ? ' is-on' : '') + '"><input type="checkbox" data-fa-hl="' + s.id + '" value="' + esc(h.key) + '"' + (on ? ' checked' : '') + '> ' + esc(h.text) + '</label>';
    }).join('') + '</div><p class="field__hint">처음에는 후보 전부 체크 · 빼고 싶은 것만 끄세요 · 상장에는 앞의 6개(1~3개 큰 카드 · 4~6개 두 칸) · 나머지는 레이스 기록에 · 모두 끄면 「함께 달렸어요」 한 줄</p>' : '<p class="field__hint">기준에 맞는 하이라이트가 없어요 — 「함께 달렸어요」 한 줄로 나가요</p>';
    var note = '<div class="fa-note"><label class="field__label" for="faN' + s.id + '">선생님 한마디' + (year ? ' <span class="muted-note">→ 마지막 쪽 「선생님의 편지」 · 빈 줄 = 문단 · **글자** = 굵게</span>' : ' (넣으면 보여요 · 길면 편지 쪽)') + '</label>' +
      '<textarea class="input" rows="' + (year ? 6 : 3) + '" maxlength="3000" id="faN' + s.id + '" data-fa-note="' + s.id + '">' + esc(noteOf(s)) + '</textarea>' +
      '<div class="fa-note__b">' + (year ? '<button type="button" class="btn btn--sm" data-fa-ai="' + s.id + '">AI 초안</button>' : '') +
        '<button type="button" class="btn btn--sm' + (sv.note_ok ? '' : ' btn--primary') + '" data-fa-ok="' + s.id + '">' + (sv.note_ok ? '확정됨 ✓' : '확정') + '</button>' +
        '<span class="fa-note__m" data-fa-msg="' + s.id + '"></span></div>' +
      '<button type="button" class="btn btn--sm fa-note__all" data-fa-all="' + s.id + '">✉️ 이 편지를 반 전체에 넣기</button></div>';      /* 20261114i */
    return '<article class="fa-card' + (needCheck(s) ? ' is-check' : '') + (S.mark[s.id] ? ' is-marked' : '') + '" data-fa-id="' + s.id + '">' +
      '<label class="fa-sel" title="고르기 — 위 막대의 버튼으로 한 번에"><input type="checkbox" data-fa-mark="' + s.id + '"' + (S.mark[s.id] ? ' checked' : '') + ' aria-label="' + esc(s.name) + ' 고르기"></label>' +
      '<button type="button" class="fa-thumb" data-fa-big="' + s.id + '" aria-label="' + esc(s.name + ' ' + cn() + ' 크게 보기') + '"><span class="fa-thumb__in">' + Finish.pageHtml(v, popt()) + '</span><span class="fa-thumb__z" aria-hidden="true">🔍 크게</span></button>' +
      '<div class="fa-ctl"><div class="fa-ctl__h"><b>' + Profile.nameHtml(s) + '</b><span class="fa-ctl__f" data-fa-flags="' + s.id + '">' + flagsHtml(s) + '</span></div>' +
        (window.FinRec ? FinRec.panelHtml(s) : '') +                    /* 기록 상태 (직원만 · 20261115d) */
        '<label class="field__label">칭호</label>' + titles +
        '<label class="field__label">하이라이트</label>' + hls + note +
        '<div class="fa-ctl__b"><button type="button" class="btn btn--sm" data-fa-print="' + s.id + '">이 학생 인쇄</button>' +
          '<button type="button" class="btn btn--sm" data-fa-pdf="' + s.id + '">이 학생 PDF 저장</button>' +
          (year ? '<button type="button" class="btn btn--sm" data-fa-pub="' + s.id + '"' + (sv.note_ok ? '' : ' disabled title="한마디를 확정해야 공개할 수 있어요"') + '>' + (sv.published ? '러닝노트 공개 다시(내용 업데이트)' : '러닝노트에 공개') + '</button>' : '') +
        '</div></div></article>';
  }
  function paint() {
    var b = $('#faBody', dlg), h = headHtml();
    if (S.err) h += '<p class="cs-err" role="alert">' + esc(S.err) + '</p>';
    else if (S.busy) h += '<p class="panel__hint">학생 기록을 불러오는 중…</p>';
    else if (!S.cls) h += '<p class="panel__hint">반을 고르세요.</p>';
    else if (!S.rows.length) h += '<p class="panel__hint">이 반에 학생이 없어요.</p>';
    else {
      if (S.kind !== 'year' && S.filter === 'pub') S.filter = 'all';
      if (S.kind === 'year') h += oldSummaryHtml();
      h += '<div class="fa-chips" role="group" aria-label="학생 거르기" data-fa-chips>' + chipsHtml() + '</div>';
      h += '<div class="fa-bulk" data-fa-bulk>' + bulkHtml() + '</div>';
      h += '<div data-fa-list>' + listHtml() + '</div>';
    }
    b.innerHTML = h;
  }
  function listHtml() {
    var v = shown(), chk = v.filter(needCheck), rest = v.filter(function (s) { return !needCheck(s); }), h = window.FinRec ? FinRec.barHtml() : '';
    if (!v.length) return '<p class="panel__hint fa-empty">「' + esc(filterName(S.filter)) + '」에 맞는 학생이 없어요.</p>';
    if (chk.length) h += '<h3 class="fa-h">확인 필요 <span class="muted-note">' + chk.length + '명 — 기록이 아주 적거나 옛 기록을 다 못 받았어요</span></h3>' + chk.map(cardHtml).join('');
    if (rest.length) h += '<h3 class="fa-h">' + esc(S.cls) + ' <span class="muted-note">' + rest.length + '명' + (S.filter !== 'all' ? ' · ' + esc(filterName(S.filter)) : '') + '</span></h3>' + rest.map(cardHtml).join('');
    return h;
  }

  /* ---------- 한 번에 확정 · 풀기 · 공개 (20261115a · 1년판 · 이달판) ----------
     카드 왼쪽 위 체크 · 고정 막대(스크롤해도 따라옴) [전체 선택] [선택 해제] 「n명 선택됨」
       [선택한 학생 한마디 확정] · [한마디 있는 학생 모두 확정](반 전체 · 빈 학생 건너뜀) · [선택한 학생 확정 풀기]
       1년판만 [선택한 학생 러닝노트에 공개](확정된 학생만) · [공개 취소]
     누르기 전 확인 창(공통 Layer) 「n명 확정할까요? (한마디 없음 n명은 건너뜀)」 + 대상 이름 → 끝나면 「n명 확정 완료」
     거르기 칩 — 전체 · 확정 전 · 확정됨 · 한마디 없음 · 공개됨(1년판) · 기록 받는 중 · 칩 옆 숫자
     카드 색 배지 — 확정 전 빨강 · 확정됨 초록 · 공개됨 파랑 · 한마디 없음 회색
     칭호 · 하이라이트 · 한마디는 학생마다 따로 · 확정 뒤에 고치면 그 학생만 확정이 풀림(러닝노트에서도 다시 확정할 때까지 안 보임) */
  function noteOf(s) { return S.draft[s.id] != null ? S.draft[s.id] : String(savedOf(s).note || ''); }
  function noteNow(s) { return noteOf(s).trim(); }
  function stOf(s) {
    var sv = savedOf(s), has = !!noteNow(s), ok = !!sv.note_ok && has, year = S.kind === 'year';
    return { has: has, ok: ok, pub: year && !!sv.published && ok, pubOff: year && !!sv.published && !ok, st: !has ? 'none' : ok ? 'ok' : 'wait' };
  }
  function flagsHtml(s) {
    var t = stOf(s), op = oldProgress(s);
    return (t.st === 'ok' ? '<span class="fa-flag fa-st fa-st--ok">확정됨</span>' : t.st === 'wait' ? '<span class="fa-flag fa-flag--red fa-st fa-st--wait">확정 전</span>' : '<span class="fa-flag fa-st fa-st--none">한마디 없음</span>') +
      (t.pub ? '<span class="fa-flag fa-st fa-st--pub">공개됨</span>' : '') +
      (t.pubOff ? '<span class="fa-flag fa-st fa-st--off" title="다시 확정한 뒤 [러닝노트 공개 다시]를 누르면 다시 보여요">공개 멈춤 · 확정 전이라 안 보임</span>' : '') +
      (s.cert.low ? '<span class="fa-flag">기록 적음</span>' : '') + (op ? '<span class="fa-flag">기록 받는 중 ' + op.n + '/' + op.total + '달</span>' : '');
  }
  var FILTERS = [['all', '전체'], ['wait', '확정 전'], ['ok', '확정됨'], ['none', '한마디 없음'], ['pub', '공개됨'], ['old', '기록 받는 중']];
  function filterName(f) { var x = FILTERS.filter(function (y) { return y[0] === f; })[0]; return x ? x[1] : ''; }
  function inF(s, f) { if (f === 'all') return true; if (f === 'old') return !!oldProgress(s); var t = stOf(s); return f === 'pub' ? t.pub : t.st === f; }
  function shown() { return S.rows.filter(function (s) { return inF(s, S.filter); }); }
  function picked() { return shown().filter(function (s) { return S.mark[s.id]; }); }
  function chipsHtml() {
    return FILTERS.filter(function (f) { return S.kind === 'year' || f[0] !== 'pub'; }).map(function (f) {
      var n = S.rows.filter(function (s) { return inF(s, f[0]); }).length, on = S.filter === f[0];
      return '<button type="button" class="fa-chip fa-chip--' + f[0] + (on ? ' is-on' : '') + '" data-fa-filter="' + f[0] + '" aria-pressed="' + on + '">' + f[1] + ' <b class="num">' + n + '</b></button>';
    }).join('');
  }
  function bulkHtml() {
    var v = shown(), m = picked(), year = S.kind === 'year', busy = !!S.bk;
    var waitN = S.rows.filter(function (s) { return stOf(s).st === 'wait'; }).length;
    function bt(act, label, off, primary) { return '<button type="button" class="btn btn--sm' + (primary ? ' btn--primary' : '') + '" data-bk="' + act + '"' + (off || busy ? ' disabled' : '') + '>' + label + '</button>'; }
    return '<div class="fa-bulk__sel">' +
        '<button type="button" class="btn btn--sm" data-fa-selall' + (v.length && m.length < v.length && !busy ? '' : ' disabled') + '>전체 선택</button>' +
        '<button type="button" class="btn btn--sm" data-fa-selnone' + (m.length && !busy ? '' : ' disabled') + '>선택 해제</button>' +
        '<span class="fa-bulk__n" data-fa-seln role="status"><b class="num">' + m.length + '</b>명 선택됨' + (busy ? ' · <b>' + esc(S.bk) + '</b>' : '') + '</span></div>' +
      '<div class="fa-bulk__b">' +
        bt('ok', '선택한 학생 한마디 확정', !m.length, true) +
        bt('okall', '한마디 있는 학생 모두 확정', !waitN) +
        bt('undo', '선택한 학생 확정 풀기', !m.length) +
        (year ? bt('pub', '선택한 학생 러닝노트에 공개', !m.length) + bt('unpub', '공개 취소', !m.length) : '') +
      '</div>';
  }
  /* 칩 숫자 · 막대 · 카드 배지만 다시 (쓰는 중인 글 칸은 그대로) */
  function paintTools() {
    if (!dlg) return;
    var c = dlg.querySelector('[data-fa-chips]'); if (c) c.innerHTML = chipsHtml();
    var el = dlg.querySelector('[data-fa-bulk]'); if (el) el.innerHTML = bulkHtml();
    Array.prototype.forEach.call(dlg.querySelectorAll('[data-fa-id]'), function (x) { x.classList.toggle('is-marked', !!S.mark[x.getAttribute('data-fa-id')]); });
  }
  function paintFlags(s) { var f = dlg && dlg.querySelector('[data-fa-flags="' + s.id + '"]'); if (f) f.innerHTML = flagsHtml(s); }
  function paintList() {
    S.rows.forEach(function (s) { if (!inF(s, S.filter)) delete S.mark[s.id]; });     /* 목록에서 빠진 학생은 고르기에서도 뺌(안 보이는 학생이 같이 바뀌지 않게) */
    var l = dlg && dlg.querySelector('[data-fa-list]'); if (l) l.innerHTML = listHtml(); paintTools();
  }
  /* 무엇을 · 누구에게 — { go: 대상, skips: [「n명은 건너뜀」 …], note } */
  var BK_ACT = {
    ok:    { t: '선택한 학생 한마디 확정', q: '확정할까요?', btn: '확정', ing: '확정하는', done: '확정 완료' },
    okall: { t: '한마디 있는 학생 모두 확정', q: '확정할까요?', btn: '확정', ing: '확정하는', done: '확정 완료' },
    undo:  { t: '선택한 학생 확정 풀기', q: '확정을 풀까요?', btn: '확정 풀기', ing: '확정 푸는', done: '확정 풀기 완료' },
    pub:   { t: '선택한 학생 러닝노트에 공개', q: '러닝노트에 공개할까요?', btn: '공개', ing: '공개하는', done: '러닝노트 공개 완료' },
    unpub: { t: '러닝노트 공개 취소', q: '공개를 취소할까요?', btn: '공개 취소', ing: '공개 취소하는', done: '공개 취소 완료' }
  };
  function bkPlan(act) {
    var from = act === 'okall' ? S.rows : picked(), go = [], skips = [], note = '';
    var none = 0, already = 0, notOk = 0, notPub = 0, rePub = 0, hid = 0;
    from.forEach(function (s) {
      var t = stOf(s), sv = savedOf(s);
      if (act === 'ok' || act === 'okall') { if (!t.has) none++; else if (t.ok) already++; else go.push(s); }
      else if (act === 'undo') { if (sv.note_ok) { go.push(s); if (sv.published) hid++; } else notOk++; }
      else if (act === 'pub') { if (t.ok) { go.push(s); if (sv.published) rePub++; } else notOk++; }
      else if (act === 'unpub') { if (sv.published) go.push(s); else notPub++; }
    });
    if (none) skips.push('한마디 없음 ' + none + '명은 건너뜀');
    if (already) skips.push('이미 확정 ' + already + '명은 그대로');
    if (notOk) skips.push((act === 'undo' ? '확정 전 ' : '확정 안 된 ') + notOk + '명은 건너뜀');
    if (notPub) skips.push('공개 안 된 ' + notPub + '명은 건너뜀');
    if (rePub) note = '이미 공개된 ' + rePub + '명은 지금 내용으로 다시 공개(업데이트)돼요.';
    if (hid) note = '러닝노트에 공개된 ' + hid + '명은 다시 확정할 때까지 러닝노트에서 안 보여요.';
    if (act === 'pub' && go.length) note = (note ? note + ' ' : '') + '학생 · 학부모 러닝노트 「기록증 모음」에 보여요(문자 · 알림톡은 나가지 않아요).';
    return { act: act, go: go, skips: skips, note: note };
  }
  function bkMsg(p) { return p.go.length + '명 ' + BK_ACT[p.act].q + (p.skips.length ? ' (' + p.skips.join(' · ') + ')' : ''); }
  function bulk(act) {
    if (S.bk) return;
    var p = bkPlan(act);
    if (!p.go.length) { toast(p.skips.length ? BK_ACT[act].t + ' — 할 학생이 없어요 (' + p.skips.join(' · ') + ')' : '먼저 학생을 고르세요', 'bad'); return; }
    bkAsk(p).then(function (yes) { if (yes) bkRun(p); });
  }
  /* 확인 창 — 공통 Layer · 대상 이름 목록 · [취소] [n명 ○○] */
  var BKD = null;
  function bkAsk(p) {
    return new Promise(function (resolve) {
      var old = document.getElementById('faBk'); if (old && old.parentNode) old.parentNode.removeChild(old);
      var el = document.createElement('dialog'); el.className = 'modal fa-bk'; el.id = 'faBk'; el.setAttribute('aria-labelledby', 'faBkT'); el.setAttribute('data-ly-keep', '');
      var fin = false;
      function end(v) { if (fin) return; fin = true; BKD = null; if (el.open) Layer.hide(el); resolve(v); }
      el.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="faBkT">' + esc(BK_ACT[p.act].t) + '</h2><p class="modal__desc">' + esc(S.cls) + ' · ' + (S.kind === 'year' ? '1년 완주증' : esc(S.month) + ' 기록증') + '</p></div>' +
        '<div class="modal__body fa-bk__b"><p class="fa-bk__q" data-bk-q>' + esc(bkMsg(p)) + '</p>' +
          (p.note ? '<p class="fa-bk__note">' + esc(p.note) + '</p>' : '') +
          '<p class="field__label">대상 <b class="num">' + p.go.length + '</b>명</p><ul class="fa-bk__names" data-bk-names>' + p.go.map(function (s) { return '<li>' + Profile.nameHtml(s) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="modal__foot"><div class="spacer"></div><button type="button" class="btn" data-bk-no>취소</button><button type="button" class="btn btn--primary" data-bk-yes>' + p.go.length + '명 ' + esc(BK_ACT[p.act].btn) + '</button></div>';
      el.addEventListener('click', function (e) { if (e.target.closest('[data-bk-yes]')) end(true); else if (e.target.closest('[data-bk-no]')) end(false); });
      BKD = el;
      Layer.show(el, { outside: false, onClose: function () { end(false); } });
    });
  }
  function bkPatch(act, s) {
    if (act === 'ok' || act === 'okall') return { note: noteNow(s), note_ok: true };
    if (act === 'undo') return { note_ok: false };
    if (act === 'pub') return { published: true, snap: snapOf(s) };
    return { published: false };
  }
  function bkRun(p) {
    var go = p.go.slice(), n = 0, bad = 0, i = 0;
    S.bk = BK_ACT[p.act].ing + ' 중… 0/' + go.length;
    paintTools();
    (function next() {
      var part = go.slice(i, i + 4); i += 4;
      if (!part.length) {
        S.bk = ''; S.mark = {};                                          /* 끝나면 고르기 비움 — 같은 버튼을 또 눌러 겹치지 않게 */
        paintList();
        toast(n + '명 ' + BK_ACT[p.act].done + (bad ? ' · 실패 ' + bad + '명' : ''), bad ? 'bad' : 'good');
        return;
      }
      Promise.all(part.map(function (s) {
        return save(s, bkPatch(p.act, s)).then(function (r) { if (r && !r.error && !(r.data && r.data.ok === false)) n++; else bad++; }, function () { bad++; });
      })).then(function () { S.bk = S.bk.replace(/\d+\/(\d+)$/, (n + bad) + '/$1'); paintTools(); next(); });
    })();
  }

  /* ---------- 반 전체에 같은 편지 넣기 (20261114i · admin/finish-letter.js) ----------
     그 학생의 글을 틀로 — 이름(성 포함 · 성 뺀 이름)을 자리표로 · 학생마다 자기 이름 · 부르는 말 · 조사 받침에 맞게
     못 찾으면 글에서 이름 부분을 골라 「여기가 이름」 · 또는 {이름} · {성이름} 직접
     미리보기 창(공통 Layer) — 기본 전원 체크 · 이미 한마디가 있는 학생은 체크 해제 + 「이미 있음」 · 앞 두 줄 · 바뀐 이름 색
     [넣기] → 체크한 학생에게 「확정 전」으로 저장 · 그 뒤 학생마다 따로 고치기 */
  var LT = null;
  function openAll(s) {
    var text = noteNow(s);
    if (!text) { toast('먼저 이 학생의 한마디를 써 주세요', 'bad'); return; }
    if (!window.FinLetter) { toast('화면을 새로 고쳐 주세요', 'bad'); return; }
    var ck = {};
    S.rows.forEach(function (r) { ck[r.id] = !String(savedOf(r).note || '').trim(); });
    var old = document.getElementById('faLetter'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement('dialog'); el.className = 'modal modal--wide fa-lt'; el.id = 'faLetter'; el.setAttribute('aria-label', '반 전체에 같은 편지 넣기');
    LT = { el: el, src: s, text: text, extra: [], ck: ck };
    paintLt(true);
    Layer.show(el, { onClose: function () { LT = null; } });
  }
  function ltTpl() { return FinLetter.toTpl(LT.text, LT.src.name, LT.extra); }
  function pvHtml(tpl, name) {
    var h = FinLetter.fillParts(tpl, name).map(function (x) { var t = esc(x.t.replace(/\*\*/g, '')); return x.nm ? '<mark class="fa-lt__nm">' + t + '</mark>' : t; }).join('');
    return h.split('\n').filter(function (l) { return l.trim(); }).slice(0, 2).join('<br>');
  }
  function paintLt(full) {
    if (!LT) return;
    var T = ltTpl(), n = S.rows.filter(function (r) { return LT.ck[r.id]; }).length;
    var status = T.n ? '<p class="fa-lt__ok">✓ 이름 <b>' + T.n + '</b>곳을 찾았어요 — 학생마다 자기 이름으로 바뀌어요(색으로 표시)</p>'
      : '<p class="fa-lt__warn" role="alert">⚠️ 글에서 「' + esc(LT.src.name) + '」 이름을 못 찾았어요. 아래 글에서 이름 부분을 끌어서 고른 뒤 [여기가 이름]을 누르거나, {이름} · {성이름}을 직접 써 주세요.</p>';
    var list = S.rows.map(function (r) {
      var has = !!String(savedOf(r).note || '').trim();
      return '<label class="fa-lt__r' + (LT.ck[r.id] ? ' is-on' : '') + '"><input type="checkbox" data-lt-ck="' + r.id + '"' + (LT.ck[r.id] ? ' checked' : '') + '>' +
        '<span class="fa-lt__who"><b>' + Profile.nameHtml(r) + '</b>' + (has ? '<span class="fa-flag">이미 있음</span>' : '') + (r.id === LT.src.id ? '<span class="fa-flag fa-flag--ok">원본</span>' : '') + '</span>' +
        '<span class="fa-lt__pv">' + pvHtml(T.tpl, r.name) + '</span></label>';
    }).join('');
    var body = '<div class="fa-lt__st" data-lt-st>' + status + '</div>' +
      '<div class="fa-lt__src"><label class="field__label" for="faLtSrc">틀로 쓸 글 <span class="muted-note">' + esc(LT.src.name) + ' 학생 것 · 여기서 고치면 미리보기에 바로 반영 · 3,000자까지</span></label>' +
        '<textarea class="input" id="faLtSrc" rows="5" maxlength="3000">' + esc(LT.text) + '</textarea>' +
        '<div class="fa-lt__pick"><button type="button" class="btn btn--sm" data-lt-pick="given">여기가 이름 (성 빼고)</button><button type="button" class="btn btn--sm" data-lt-pick="full">여기가 성 + 이름</button>' +
          (LT.extra.length ? '<span class="muted-note">고른 이름: ' + LT.extra.map(function (x) { return '「' + esc(x.s) + '」'; }).join(' ') + ' <button type="button" class="btn btn--sm btn--ghost" data-lt-unpick>지우기</button></span>' : '<span class="muted-note">글에서 이름 부분을 끌어서 고른 뒤 누르세요</span>') + '</div></div>' +
      '<div class="fa-lt__bar"><button type="button" class="btn btn--sm" data-lt-all="1">모두 체크</button><button type="button" class="btn btn--sm" data-lt-all="0">모두 해제</button><span class="muted-note" data-lt-n>체크 <b class="num">' + n + '</b>명 · 「이미 있음」은 덮어쓰려면 직접 체크</span></div>' +
      '<div class="fa-lt__list" data-lt-list>' + list + '</div>';
    var foot = '<div class="modal__foot"><div class="spacer"></div><button type="button" class="btn" data-lt-x>취소</button><button type="button" class="btn btn--primary" data-lt-go' + (n ? '' : ' disabled') + '>넣기 (' + n + '명)</button></div>';
    if (full) {
      LT.el.innerHTML = '<div class="modal__head"><h2 class="modal__title">✉️ 반 전체에 같은 편지 넣기</h2><p class="modal__desc">' + esc(LT.src.name) + ' 학생의 편지를 틀로 써요 · 넣은 뒤에는 「확정 전」 · 학생마다 따로 고칠 수 있어요</p></div>' +
        '<div class="modal__body fa-lt__b">' + body + '</div>' + foot;
      return;
    }
    /* 글을 고치는 중 — 글 칸은 그대로 두고 나머지만 다시 */
    var st = LT.el.querySelector('[data-lt-st]'); if (st) st.innerHTML = status;
    var ls = LT.el.querySelector('[data-lt-list]'); if (ls) ls.innerHTML = list;
    var nn = LT.el.querySelector('[data-lt-n]'); if (nn) nn.innerHTML = '체크 <b class="num">' + n + '</b>명 · 「이미 있음」은 덮어쓰려면 직접 체크';
    var go = LT.el.querySelector('[data-lt-go]'); if (go) { go.disabled = !n; go.textContent = '넣기 (' + n + '명)'; }
  }
  function ltGo() {
    var T = ltTpl(), list = S.rows.filter(function (r) { return LT.ck[r.id]; });
    if (!list.length) return;
    var el = LT.el, i = 0, done = 0;
    var go = el.querySelector('[data-lt-go]'); if (go) { go.disabled = true; go.textContent = '넣는 중…'; }
    (function next() {
      var part = list.slice(i, i + 4); i += 4;
      if (!part.length) {
        Layer.hide(el); LT = null;
        toast(done + '명에게 편지를 넣었어요 · 「확정 전」이에요 — 학생마다 고친 뒤 확정하세요', 'good');
        return;
      }
      Promise.all(part.map(function (r) {
        return save(r, { note: FinLetter.fill(T.tpl, r.name), note_ok: false }).then(function (res) { if (res && !res.error) done++; repaintCard(r); });
      })).then(next);
    })();
  }
  document.addEventListener('click', function (e) {
    if (!LT || !e.target.closest || !LT.el.contains(e.target)) return;
    var t = e.target;
    if (t.closest('[data-lt-x]')) { Layer.hide(LT.el); LT = null; return; }
    if (t.closest('[data-lt-go]')) { ltGo(); return; }
    var a = t.closest('[data-lt-all]');
    if (a) { var on = a.getAttribute('data-lt-all') === '1'; S.rows.forEach(function (r) { LT.ck[r.id] = on; }); paintLt(false); return; }
    var pk = t.closest('[data-lt-pick]');
    if (pk) {
      var ta = LT.el.querySelector('#faLtSrc'), sel = ta ? ta.value.slice(ta.selectionStart, ta.selectionEnd).trim() : '';
      if (!sel) { toast('글에서 이름 부분을 먼저 끌어서 고르세요', 'bad'); return; }
      if (sel.length > 12) { toast('이름만 골라 주세요 (12자까지)', 'bad'); return; }
      LT.extra.push({ s: sel, role: pk.getAttribute('data-lt-pick') });
      paintLt(true); return;
    }
    if (t.closest('[data-lt-unpick]')) { LT.extra = []; paintLt(true); return; }
  });
  document.addEventListener('change', function (e) {
    if (!LT || !e.target || !LT.el.contains(e.target)) return;
    var t = e.target;
    if (t.hasAttribute('data-lt-ck')) { LT.ck[t.getAttribute('data-lt-ck')] = t.checked; paintLt(false); }
  });
  document.addEventListener('input', function (e) {
    if (!LT || !e.target || e.target.id !== 'faLtSrc') return;
    LT.text = e.target.value.slice(0, 3000);
    paintLt(false);
  });
  /* 「레이스 기록 넣기」 — 반마다 서버(classes.finish_race · migration-115 · 다른 PC 에서도 같음 · 기본 켬) · 1년판 인쇄 · PDF 에만 · 「크게」 미리보기는 늘 전체
     20261115c — 예전에는 이 PC 에만 기억(mh.fin.p2.반) → 한 PC 에서 꺼 두면 그 PC 의 「크게」 미리보기에서 레이스 기록이 빠졌다 */
  var RACE_SQL = null;
  function clsRow() { return S.classes.filter(function (x) { return x.name === S.cls; })[0] || null; }
  function p2On() { var c = clsRow(); return !c || c.finish_race !== false; }
  function setRace(on) {
    var c = clsRow(), was = p2On();
    if (c) c.finish_race = on;
    paint();
    Promise.resolve(sb().rpc('finish_race_set', { p_class: S.cls, p_on: on })).then(function (r) {
      if (r && !r.error && r.data && r.data.ok) { toast(S.cls + ' — 레이스 기록 ' + (on ? '넣기' : '빼기') + ' (모든 PC 에 같게)', 'good'); return; }
      if (c) c.finish_race = was; paint();
      toast(r && r.error && /finish_race_set|function/.test(r.error.message || '') ? 'migration-115 SQL 을 먼저 실행해 주세요 (그 전에는 늘 넣어요)' : '저장하지 못했어요', 'bad');
    }, function () { if (c) c.finish_race = was; paint(); toast('저장하지 못했어요', 'bad'); });
  }
  /* 옛 기록 받은 달 — 학생마다 n/11달 (적은 학생부터) */
  function oldSummaryHtml() {
    var list = S.rows.filter(function (s) { return s.linked; }).map(function (s) { var c = covered(s); return { s: s, c: c, wait: !!oldProgress(s) }; }).sort(function (a, b) { return a.c.n - b.c.n || (a.s.name < b.s.name ? -1 : 1); });
    if (!list.length) return '';
    var wait = list.filter(function (x) { return x.wait; }).length;
    return '<details class="fa-old"' + (wait ? ' open' : '') + '><summary><b>옛 기록 받은 달</b> <span class="muted-note">' + (wait ? '받는 중 ' + wait + '명' : '모두 받음') + ' · 1월 ~ 이번 달 중 기록이 있는 달</span></summary>' +
      '<ul class="fa-old__l">' + list.map(function (x) { return '<li class="' + (x.wait ? 'is-wait' : '') + '"><span>' + Profile.nameHtml(x.s, { narrow: true }) + '</span><b class="num">' + x.c.n + '/' + x.c.total + '달</b>' + (x.wait ? '<small>받는 중</small>' : '') + '</li>'; }).join('') + '</ul></details>';
  }
  /* 크게 미리보기 — A4 실제 비율 · 여러 쪽이면 좌우로 · 창 안에서 [이 학생 인쇄] (공통 Layer) */
  var BIG = null;
  function openBig(s) { ready().then(function () { openBig0(s); }); }
  function openBig0(s) {
    var pages = Finish.pagesHtml(views([s])[0], popt({ p2: true }));          /* 20261115c — 인쇄 범위 · 「레이스 기록 넣기」와 상관없이 늘 전체(상장 → 레이스 기록 → 편지) */
    /* 인쇄와 같게 — 화면 밖에 실제 크기로 그려 넘침을 맞춘 뒤(능력치 칩 줄이기 · 3쪽으로) 쪽들을 다시 모음 (20261114d) */
    if (Finish.fit) {
      var tmp = document.createElement('div');
      tmp.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;visibility:hidden';
      tmp.innerHTML = pages.join('');
      document.body.appendChild(tmp);
      try { Finish.fit(tmp); pages = Array.prototype.map.call(tmp.querySelectorAll('.fc-page'), function (p) { return p.outerHTML; }); } catch (e) { /* 그대로 */ }
      tmp.parentNode.removeChild(tmp);
    }
    var old = document.getElementById('faBig'); if (old && old.parentNode && !(BIG && BIG.el === old)) old.parentNode.removeChild(old);     /* 닫은 창이 남아 같은 id 가 둘이 되지 않게 (20261115c) */
    var el = Layer.make('fa-big', 'faBig');
    BIG = { el: el, s: s, pages: pages, i: 0 };
    paintBig();
    Layer.show(el, { full: true, onClose: function () { BIG = null; } });
    fitBig();
  }
  function paintBig() {
    if (!BIG) return;
    var n = BIG.pages.length, i = BIG.i;
    /* 지금 보는 부분 — 「상장 · 레이스 기록(2장) · 편지」 · 지금 부분은 굵게 · 누르면 그 부분 첫 장으로 */
    var seq = [], cnt = {}, first = {}, cur = Finish.partOf(BIG.pages[i]);
    BIG.pages.forEach(function (h, k) { var p = Finish.partOf(h); if (!cnt[p]) { cnt[p] = 0; first[p] = k; seq.push(p); } cnt[p]++; });
    var within = BIG.pages.slice(0, i + 1).filter(function (h) { return Finish.partOf(h) === cur; }).length;
    var strip = seq.map(function (p) {
      return '<button type="button" class="fa-big__part' + (p === cur ? ' is-on' : '') + '" data-fa-bigto="' + first[p] + '"' + (p === cur ? ' aria-current="true"' : '') + '>' + esc(Finish.PART_NAME[p]) + (cnt[p] > 1 ? '(' + cnt[p] + '장)' : '') + '</button>';
    }).join('<span class="fa-big__dot" aria-hidden="true">·</span>');
    var raceOff = S.kind === 'year' && !p2On() && cnt.race;
    BIG.el.innerHTML = '<div class="fa-big__in" role="dialog" aria-modal="true" aria-label="' + esc(BIG.s.name + ' ' + cn() + ' 미리보기') + '">' +
      '<div class="fa-big__top"><b>' + Profile.nameHtml(BIG.s) + '</b> <span class="fa-big__parts" data-fa-bigparts>' + strip + '</span>' +
        '<span class="muted-note num" data-fa-bignow>' + esc(Finish.PART_NAME[cur]) + (cnt[cur] > 1 ? ' ' + within + '/' + cnt[cur] : '') + ' · 전체 ' + (i + 1) + ' / ' + n + '장</span>' +
        (raceOff ? '<span class="fa-flag" title="반 설정 「레이스 기록 넣기」가 꺼져 있어요">레이스 기록은 인쇄 · PDF 에서 빠짐</span>' : '') + '<div class="spacer"></div>' +
        '<button type="button" class="btn btn--primary btn--sm" data-fa-bigprint>이 학생 인쇄</button><button type="button" class="btn btn--sm" data-fa-bigx aria-label="닫기">닫기</button></div>' +
      '<div class="fa-big__stage"><button type="button" class="fa-big__nav" data-fa-bigp="-1"' + (i ? '' : ' disabled') + ' aria-label="앞 장">◀</button>' +
        '<div class="fa-big__page" data-fa-bigbox><div class="fa-big__scale">' + BIG.pages[i] + '</div></div>' +
        '<button type="button" class="fa-big__nav" data-fa-bigp="1"' + (i < n - 1 ? '' : ' disabled') + ' aria-label="다음 장">▶</button></div></div>';
    fitBig();
  }
  function fitBig() {
    if (!BIG) return;
    var box = BIG.el.querySelector('[data-fa-bigbox]'), sc = BIG.el.querySelector('.fa-big__scale');
    if (!box || !sc) return;
    var w = Math.max(200, BIG.el.clientWidth - 120), h = Math.max(260, BIG.el.clientHeight - 90);
    var k = Math.min(w / 793.7, h / 1122.5);
    sc.style.transform = 'scale(' + k + ')';
    box.style.width = Math.floor(793.7 * k) + 'px'; box.style.height = Math.floor(1122.5 * k) + 'px';
  }
  document.addEventListener('click', function (e) {
    if (!BIG || !e.target.closest || !BIG.el.contains(e.target)) return;
    var t = e.target;
    if (t.closest('[data-fa-bigx]')) { Layer.hide(BIG.el); BIG = null; return; }
    if (t.closest('[data-fa-bigprint]')) { printList([BIG.s]); return; }
    var to = t.closest('[data-fa-bigto]'); if (to) { BIG.i = +to.getAttribute('data-fa-bigto') || 0; paintBig(); return; }
    var nv = t.closest('[data-fa-bigp]');
    if (nv && !nv.disabled) { BIG.i = Math.max(0, Math.min(BIG.pages.length - 1, BIG.i + (+nv.getAttribute('data-fa-bigp')))); paintBig(); }
  });
  document.addEventListener('keydown', function (e) {
    if (!BIG || Layer.top() !== BIG.el) return;
    if (e.key === 'ArrowRight' && BIG.i < BIG.pages.length - 1) { BIG.i++; paintBig(); }
    if (e.key === 'ArrowLeft' && BIG.i > 0) { BIG.i--; paintBig(); }
  });
  window.addEventListener('resize', fitBig);
  function repaintCard(s) { var el = dlg.querySelector('[data-fa-id="' + s.id + '"]'); if (el) el.outerHTML = cardHtml(s); paintTools(); }
  function rowOf(id) { return S.rows.filter(function (x) { return x.id === id; })[0]; }

  /* ---------- 저장 ---------- */
  function save(s, patch) {
    if ('note' in patch) delete S.draft[s.id];               /* 저장한 글 = 칸의 글 */
    Object.assign(savedOf(s), patch);
    var row = Object.assign({ student: s.id, kind: S.kind, pkey: pkey(), class: S.cls }, patch);
    return Promise.resolve(sb().rpc('finish_save', { p_row: row })).then(function (r) {
      if (r.error) toast('저장하지 못했어요 — ' + r.error.message, 'bad');
      return r;
    });
  }
  /* AI 초안 — 이름 · 번호는 보내지 않는다(「학생」) · 사실만 */
  function aiDraft(s) {
    var msg = dlg.querySelector('[data-fa-msg="' + s.id + '"]'), v = viewOf(s);
    if (msg) msg.textContent = 'AI 초안 쓰는 중…';
    var facts = { 종류: '1년 완주증 (한 해를 마치는 종강)', 기간: S.from + ' ~ ' + S.to, 칭호: v.title, 하이라이트: v.hls,
      정답률흐름: (s.cert.flow || []).filter(function (p) { return p.v != null; }).map(function (p) { return (+p.m.slice(5, 7)) + '월 ' + p.v + '%'; }), 기록적음: s.cert.low };
    var req = '완주증에 들어갈 「선생님 한마디」를 2~3문장으로 쓴다. 한 해를 끝까지 달린 학생에게 따뜻하게 축하하고, 자료의 칭호 · 하이라이트 중 하나를 구체적으로 짚고, 앞으로의 응원으로 맺는다. 학생 이름은 쓰지 않는다. 제출률 · 과제 수 · 등수 · 다른 학생 비교는 쓰지 않는다.';
    var f = sb() && sb().functions;
    Promise.resolve(f.invoke('text-polish', { body: { action: 'draft', target: 'student', kind: 'comment', facts: facts, request: req } })).then(function (r) {
      var d = r && r.data;
      if (!d || !d.ok || !d.text) { if (msg) msg.textContent = 'AI 초안을 받지 못했어요' + (d && d.why ? ' (' + d.why + ')' : '') + ' · 직접 써 주세요'; return; }
      save(s, { note: d.text, note_ok: false }).then(function () { repaintCard(s); });
    }, function () { if (msg) msg.textContent = 'AI 초안을 받지 못했어요 · 직접 써 주세요'; });
  }
  function views(list) {
    return list.map(function (s) { var v = viewOf(s); if (S.kind === 'year' && !savedOf(s).note_ok) v.note = ''; return v; });
  }
  /* ---------- 인쇄 설정 창 (20261114f · 공통 Layer) ----------
     [이 반 전체 인쇄] · [이 학생 인쇄] → 이 창 먼저
     20261115c — 범위는 큰 버튼 넷: 📘 전체(기본 양면) · 🏅 상장만(기본 단면 · 두꺼운 상장 용지 추천) · ✉️ 편지만(한마디 확정한 학생만 · 「편지 없음 n명」 · 단면) · 📊 레이스 기록만(단면)
       레이스 기록이 없으면(이달판 · 「레이스 기록 넣기」 꺼짐) 그 버튼은 회색 · 범위를 고르면 방식이 기본값으로 · 방식은 바꿀 수 있음
       창은 열 때마다 「전체 · 양면」(예전에는 고른 범위를 이 기기에 기억 → 다음에 열 때 헷갈림)
     양면이면 학생마다 새 종이에서 시작(빈 쪽) · 미리보기(처음 3장 · 종이 앞 / 뒤 · 쪽 이름) · 「학생 n명 · 총 n쪽 · 종이 n장」 · 「프린터 설정도 ○면으로」 */
  var PS = null;
  var PS_RANGES = [['all', '📘', '전체', '상장 + 레이스 기록 + 편지', 'duplex'], ['cert', '🏅', '상장만', '두꺼운 상장 용지 추천', 'simplex'],
                   ['letter', '✉️', '편지만', '한마디 확정한 학생만', 'simplex'], ['race', '📊', '레이스 기록만', '나의 1년 레이스 기록', 'simplex']];
  /* 학생마다 실제 쪽(넘침 맞춘 뒤 — 2쪽이 넘치면 3쪽) — 화면 밖에 A4 크기로 그려 잰다 */
  function studPages(list) {
    var tmp = document.createElement('div');
    tmp.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;visibility:hidden';
    document.body.appendChild(tmp);
    var out = views(list).map(function (v) {
      tmp.innerHTML = Finish.pagesHtml(v, popt({ base: abs('../assets/chars/'), p2: S.kind === 'year' ? p2On() : false })).join('');
      try { if (Finish.fit) Finish.fit(tmp); } catch (e) { /* 그대로 */ }
      return { name: v.name, pages: Array.prototype.map.call(tmp.querySelectorAll('.fc-page'), function (p) { return p.outerHTML; }) };
    });
    tmp.parentNode.removeChild(tmp);
    return out;
  }
  function printList(list) {
    list = (list || []).filter(Boolean);
    if (!list.length) return;
    ready().then(function () { printList0(list); });
  }
  function printList0(list) {
    PS = { list: list, single: list.length === 1, studs: studPages(list), range: 'all', mode: 'duplex', hint: '' };
    /* 가운데 뜨는 보통 창 — 띄우기 · 닫기 · Esc · 맨 앞은 공통 Layer.show (Layer.make 는 화면 전체 모양이라 쓰지 않음) */
    var old = document.getElementById('faPrint'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement('dialog'); el.className = 'modal fa-ps'; el.id = 'faPrint'; el.setAttribute('aria-label', '인쇄 설정');
    PS.el = el;
    paintPs();
    Layer.show(el, { onClose: function () { PS = null; } });
  }
  function canP2() { return PS && PS.studs.some(function (x) { return x.pages.some(function (h) { return Finish.partOf(h) === 'race'; }); }); }
  function psPlan() { return Finish.plan(PS.studs, { range: PS.range, mode: PS.mode, single: PS.single }); }
  function pageLabel(p) { return p ? (p.blank ? '빈 쪽' : p.name + ' ' + (p.label || Finish.PART_NAME[p.part] || '')) : ''; }
  function paintPs() {
    if (!PS) return;
    var pl = psPlan(), duplex = PS.mode === 'duplex', p2ok = canP2();
    var skipN = pl.skipped ? pl.skipped.length : 0;
    var modes = [['duplex', '양면', '종이를 아껴요 · 학생마다 새 종이에서 시작'], ['simplex', '단면', '양면이 안 되는 프린터 · 두꺼운 종이 · 액자용']];
    /* 미리보기 — 처음 3장 */
    var sheets = [], i = 0;
    while (i < pl.pages.length && sheets.length < 3) { sheets.push({ front: pl.pages[i], back: duplex ? pl.pages[i + 1] : null }); i += duplex ? 2 : 1; }
    PS.el.innerHTML = '<div class="modal__head"><h2 class="modal__title">🖨️ 인쇄 설정</h2><p class="modal__desc">' + (PS.single ? esc(PS.studs[0].name) + ' 한 명' : esc(S.cls) + ' ' + PS.studs.length + '명') + ' · ' + (S.kind === 'year' ? '1년 완주증' : esc(S.month) + ' 기록증') + '</p></div>' +
      '<div class="modal__body fa-ps__b">' +
        '<fieldset class="fa-ps__f"><legend>인쇄 범위</legend><div class="fa-pd__rg" role="radiogroup" aria-label="인쇄 범위">' + PS_RANGES.map(function (r) {
          var dis = r[0] === 'race' && !p2ok, on = PS.range === r[0];
          var sub = dis ? (S.kind === 'year' ? '「레이스 기록 넣기」가 꺼져 있어요' : '이달판에는 레이스 기록이 없어요') : r[3] + ' · 기본 ' + (r[4] === 'duplex' ? '양면' : '단면');
          return '<button type="button" class="fa-ps__q fa-pd__q' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + on + '" data-ps-range="' + r[0] + '"' + (dis ? ' disabled' : '') + '><b>' + r[1] + ' ' + r[2] + '</b><small>' + esc(sub) + '</small></button>';
        }).join('') + '</div>' +
        (skipN ? '<p class="fa-ps__hint" data-ps-skip>' + (PS.range === 'letter' ? '편지 없음 ' + skipN + '명 — 한마디를 확정하지 않은 학생은 건너뛰어요' : PS.range === 'race' ? '레이스 기록 없음 ' + skipN + '명은 건너뛰어요' : skipN + '명은 고른 범위가 없어 건너뛰어요') + '</p>' : '') + '</fieldset>' +
        '<fieldset class="fa-ps__f"><legend>인쇄 방식</legend><div class="fa-ps__opts">' + modes.map(function (m) {
          return '<label class="fa-ps__o' + (PS.mode === m[0] ? ' is-on' : '') + '"><input type="radio" name="psMode" value="' + m[0] + '"' + (PS.mode === m[0] ? ' checked' : '') + '><b>' + m[1] + '</b><small>' + m[2] + '</small></label>';
        }).join('') + '</div>' + (PS.hint ? '<p class="fa-ps__hint" role="status">' + esc(PS.hint) + '</p>' : '') + '</fieldset>' +
        '<div class="fa-ps__pv" aria-label="미리보기 처음 3장">' + sheets.map(function (sh, k) {
          return '<div class="fa-ps__sheet"><p class="fa-ps__st">종이 ' + (k + 1) + '</p><div class="fa-ps__sides">' +
            '<div class="fa-ps__side' + (sh.front && sh.front.blank ? ' is-blank' : '') + '"><small>앞</small><span>' + esc(pageLabel(sh.front)) + '</span></div>' +
            (duplex ? '<div class="fa-ps__side' + (!sh.back || sh.back.blank ? ' is-blank' : '') + '"><small>뒤</small><span>' + esc(sh.back ? pageLabel(sh.back) : '빈 쪽') + '</span></div>' : '') +
          '</div></div>';
        }).join('') + (pl.sheets > 3 ? '<p class="fa-ps__more">… 종이 ' + (pl.sheets - 3) + '장 더</p>' : '') + '</div>' +
        '<p class="fa-ps__sum" data-ps-sum>학생 <b>' + pl.students + '</b>명 · 총 <b>' + pl.count + '</b>쪽 · 종이 <b>' + pl.sheets + '</b>장</p>' +
        '<p class="fa-ps__warn">⚠️ 프린터 설정도 <b>' + (duplex ? '양면' : '단면') + '</b>으로 맞춰 주세요' + (duplex ? ' (긴 쪽으로 넘기기)' : '') + '</p>' +
      '</div>' +
      '<div class="modal__foot"><div class="spacer"></div><button type="button" class="btn" data-ps-x>취소</button><button type="button" class="btn btn--primary" data-ps-go' + (pl.count ? '' : ' disabled') + '>인쇄하기</button></div>';
  }
  function psGo() {
    var pl = psPlan();
    if (!pl.count) return;
    var w = window.open('', '_blank');
    if (!w) { toast('팝업이 막혀 있어요 — 이 사이트의 팝업을 허용해 주세요', 'bad'); return; }
    w.document.open();
    w.document.write(Finish.printPlanDoc(pl, { css: abs('../assets/finish.css'), title: (S.kind === 'year' ? '완주증' : S.month + ' 기록증') + ' · ' + (PS.single ? PS.studs[0].name : S.cls) }));
    w.document.close();
    var tries = 0, go = function () { if (!w.__fcFitDone && tries++ < 30) { setTimeout(go, 150); return; } try { w.focus(); w.print(); } catch (e) { /* 사람이 Ctrl+P */ } };
    setTimeout(go, 300);
    Layer.hide(PS.el); PS = null;
  }
  document.addEventListener('click', function (e) {
    if (!PS || !e.target.closest || !PS.el.contains(e.target)) return;
    var t = e.target;
    if (t.closest('[data-ps-x]')) { Layer.hide(PS.el); PS = null; return; }
    if (t.closest('[data-ps-go]')) { psGo(); return; }
    var q = t.closest('[data-ps-range]');
    if (q && !q.disabled) {                                               /* 범위를 고르면 방식은 그 범위의 기본값(전체 양면 · 나머지 단면) */
      var r = PS_RANGES.filter(function (x) { return x[0] === q.getAttribute('data-ps-range'); })[0];
      PS.range = r[0]; PS.mode = r[4]; PS.hint = r[4] === 'simplex' ? r[2] + '은 단면이 기본이에요 · 양면으로 바꿀 수도 있어요' : ''; paintPs();
    }
  });
  document.addEventListener('change', function (e) {
    if (!PS || !e.target || !PS.el.contains(e.target)) return;
    var t = e.target;
    if (t.name === 'psMode') { PS.mode = t.value; PS.hint = ''; paintPs(); }
  });
  /* ---------- 학생별 PDF (20261114k · admin/finish-pdf.js) ----------
     [📥 PDF 받기] → 범위(📘 전체 · 🏅 상장만 · ✉️ 편지만 · 📊 레이스 기록만) · 대상(체크한 학생만 / 반 전체)
     → 학생마다 PDF 하나 · ZIP 하나 「반이름_완주증_날짜.zip」 · 안의 파일 「반이름_학생이름_완주증(1년|11월).pdf」
     학생 카드 [이 학생 PDF 저장] → 같은 창(학생 목록 없음) → PDF 하나
     진행 막대 「n / 전체 명 만드는 중」 · [멈추기] → 만든 학생만 받을 수 있음 · 실패한 학생은 끝에 목록 · 나머지는 계속
     브라우저 안에서만 · 서명은 지금처럼 직원 로그인 때만 · 파일은 이 PC 에만 */
  var PD = null, PD_KEY = 'mh.fin.pdf';
  function pdLabel() { return S.kind === 'year' ? '1년' : (+String(S.month).slice(5, 7)) + '월'; }
  function pdLetter(s) { var sv = savedOf(s); return !!(sv.note_ok && String(sv.note || '').trim()); }
  function pdFile(name) { return FinPdf.safeName(S.cls) + '_' + (FinPdf.safeName(name) || '이름없음') + '_' + cn() + '(' + pdLabel() + ').pdf'; }
  function pdZip() { return FinPdf.safeName(S.cls) + '_' + cn() + '_' + today() + '.zip'; }
  function pdfList(list, single) {
    list = (list || []).filter(Boolean);
    if (!list.length) return;
    if (!window.FinPdf) { toast('화면을 새로 고쳐 주세요', 'bad'); return; }
    ready().then(function () { pdfList0(list, single); });
  }
  /* 20261115b — 범위는 큰 버튼 넷(📘 전체 · 🏅 상장만 · ✉️ 편지만 · 📊 레이스 기록만 · 열 때마다 전체) · 대상은 「체크한 학생만(n명)」 / 「반 전체(n명)」(위 막대의 학생 체크와 같음)
     한 명이면 ZIP 없이 PDF 하나 · 고른 범위에 쪽이 없는 학생(편지 없음 · 레이스 기록 없음)은 건너뛰고 숫자로 알림 */
  var PD_RANGES = [['all', '📘', '전체', '상장 + 레이스 기록 + 편지'], ['cert', '🏅', '상장만', '1장씩'], ['letter', '✉️', '편지만', '한마디 확정한 학생만'], ['race', '📊', '레이스 기록만', '나의 1년 레이스 기록']];
  function pdfList0(list, single) {
    var studs = studPages(list), ck = {};
    list.forEach(function (s) { ck[s.id] = true; });
    var old = document.getElementById('faPdf'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement('dialog'); el.className = 'modal fa-ps fa-pd'; el.id = 'faPdf'; el.setAttribute('aria-label', 'PDF 받기');
    var marked = list.filter(function (s) { return S.mark[s.id]; }).length;
    PD = { el: el, list: list, studs: studs, single: single, range: 'all', who: !single && marked ? 'mark' : 'all', ck: ck, phase: 'pick', done: 0, total: 0, files: [], fails: [], stop: false, now: '', bytes: 0, fontOk: true };
    paintPd();
    Layer.show(el, { onClose: function () { if (PD) PD.stop = true; PD = null; } });
  }
  function pdP2() { return PD.studs.some(function (x) { return x.pages.some(function (h) { return Finish.partOf(h) === 'race'; }); }); }
  function pdHas(i, range) { return Finish.plan([PD.studs[i]], { range: range, mode: 'simplex', single: true }).count > 0; }
  /* 대상(체크한 학생 · 반 전체) 중 고른 범위에 쪽이 있는 학생 */
  function pdWho() { return PD.single ? PD.list : PD.who === 'mark' ? PD.list.filter(function (s) { return S.mark[s.id]; }) : PD.list; }
  function pdPicked() { return pdWho().filter(function (s) { return pdHas(PD.list.indexOf(s), PD.range); }); }
  function mb(n) { return (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + 'MB'; }
  function paintPd() {
    if (!PD) return;
    var head = '<div class="modal__head"><h2 class="modal__title">📥 ' + (PD.single ? '이 학생 PDF 저장' : 'PDF 받기') + '</h2><p class="modal__desc">' +
      (PD.single ? esc(PD.list[0].name) : esc(S.cls) + ' ' + PD.list.length + '명') + ' · ' + (S.kind === 'year' ? '1년 완주증' : esc(S.month) + ' 기록증') + ' · A4 · 이 PC 에만 저장돼요</p></div>';
    if (PD.phase === 'pick') {
      var p2ok = pdP2(), go = pdPicked(), n = go.length, who = pdWho(), skip = who.length - n;
      var markN = PD.list.filter(function (s) { return S.mark[s.id]; }).length;
      var rangeBtns = '<div class="fa-pd__rg" role="radiogroup" aria-label="받을 범위">' + PD_RANGES.map(function (x) {
        var dis = x[0] === 'race' && !p2ok, on = PD.range === x[0];
        var sub = dis ? (S.kind === 'year' ? '이 반은 「레이스 기록 넣기」가 꺼져 있어요' : '이달판에는 레이스 기록이 없어요') : x[3];
        return '<button type="button" class="fa-ps__q fa-pd__q' + (on ? ' is-on' : '') + '" role="radio" aria-checked="' + on + '" data-pd-range="' + x[0] + '"' + (dis ? ' disabled' : '') + '><b>' + x[1] + ' ' + x[2] + '</b><small>' + esc(sub) + '</small></button>';
      }).join('') + '</div>';
      var whoBox = PD.single ? '' : '<fieldset class="fa-ps__f"><legend>대상</legend><div class="fa-ps__opts">' +
        '<label class="fa-ps__o' + (PD.who === 'mark' ? ' is-on' : '') + (markN ? '' : ' is-off') + '"><input type="radio" name="pdWho" value="mark"' + (PD.who === 'mark' ? ' checked' : '') + (markN ? '' : ' disabled') + '><b>체크한 학생만 (' + markN + '명)</b>' + (markN ? '' : '<small>목록 위 막대 · 카드 왼쪽 위에서 체크</small>') + '</label>' +
        '<label class="fa-ps__o' + (PD.who === 'all' ? ' is-on' : '') + '"><input type="radio" name="pdWho" value="all"' + (PD.who === 'all' ? ' checked' : '') + '><b>반 전체 (' + PD.list.length + '명)</b></label>' +
        '</div></fieldset>';
      var skipT = skip ? (PD.range === 'letter' ? '편지 없음 ' + skip + '명은 건너뜀(한마디 확정 전 · 비어 있음)' : PD.range === 'race' ? '레이스 기록 없음 ' + skip + '명은 건너뜀' : '쪽이 없는 ' + skip + '명은 건너뜀') : '';
      var note = PD.single && PD.range === 'all' && !pdLetter(PD.list[0]) ? '<p class="fa-pd__note">편지 없음 — 한마디를 확정하지 않아 편지 없이 만들어요</p>' : '';
      PD.el.innerHTML = head + '<div class="modal__body fa-ps__b">' +
        '<fieldset class="fa-ps__f"><legend>받을 범위</legend>' + rangeBtns + '</fieldset>' + whoBox + note +
        (skipT ? '<p class="fa-ps__hint" data-pd-skip>' + esc(skipT) + '</p>' : '') +
        '<p class="fa-ps__sum">' + (n === 1 ? 'PDF 파일 하나 · ' + esc(pdFile(go[0].name)) : n ? '학생 <b>' + n + '</b>명 · PDF ' + n + '개를 ZIP 하나로 · ' + esc(pdZip()) : '만들 학생이 없어요') + '</p>' +
        '<p class="muted-note">브라우저 안에서만 만들어요(서버로 보내지 않음) · 학생이 많으면 몇 분 걸릴 수 있어요</p>' +
        '</div><div class="modal__foot"><div class="spacer"></div><button type="button" class="btn" data-pd-x>취소</button><button type="button" class="btn btn--primary" data-pd-go' + (n ? '' : ' disabled') + '>' + (n === 1 ? 'PDF 저장' : 'PDF 만들기 (' + n + '명)') + '</button></div>';
      return;
    }
    var pct = PD.total ? Math.round(PD.done / PD.total * 100) : 0, run = PD.phase === 'run';
    var fails = PD.fails.length ? '<div class="fa-pd__fail" role="alert"><b>만들지 못한 학생 ' + PD.fails.length + '명</b><ul>' + PD.fails.map(function (f) { return '<li>' + esc(f.name) + ' <span class="muted-note">' + esc(f.why) + '</span></li>'; }).join('') + '</ul></div>' : '';
    var made = PD.files.length, avg = made ? PD.bytes / made : 0;
    var sum = PD.phase === 'done' ? '<p class="fa-pd__ok" role="status">✓ ' + (PD.one ? 'PDF 를 저장했어요' : made + '명 PDF 를 ZIP 하나로 내려받았어요') + ' · ' + (PD.one ? mb(PD.bytes) : '학생 한 명 평균 ' + mb(avg) + ' · 모두 ' + mb(PD.bytes)) + '</p>' +
        (PD.fontOk ? '' : '<p class="fa-ps__hint">편지 글꼴을 받지 못한 쪽은 기본 글꼴로 만들었어요(인터넷 연결 확인)</p>') :
      PD.phase === 'stopped' ? '<p class="fa-ps__hint" role="status">멈췄어요 — ' + made + '명까지 만들었어요' + (made ? ' · 만든 학생만 받을 수 있어요' : '') + '</p>' : '';
    PD.el.innerHTML = head + '<div class="modal__body fa-ps__b">' +
      '<div class="fa-pd__prog"><div class="fa-pd__bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + PD.total + '" aria-valuenow="' + PD.done + '"><span style="width:' + pct + '%"></span></div>' +
      '<p class="fa-pd__t" data-pd-t><b class="num">' + PD.done + ' / ' + PD.total + '</b>명 ' + (run ? '만드는 중' + (PD.now ? ' · ' + esc(PD.now) : '') : PD.phase === 'stopped' ? '· 멈춤' : '· 끝') + '</p></div>' +
      sum + fails + '</div><div class="modal__foot"><div class="spacer"></div>' +
      (run ? '<button type="button" class="btn" data-pd-stop' + (PD.stop ? ' disabled' : '') + '>' + (PD.stop ? '멈추는 중…' : '멈추기') + '</button>'
        : (PD.phase === 'stopped' && made ? '<button type="button" class="btn btn--primary" data-pd-part>만든 ' + made + '명만 ' + (PD.one ? 'PDF' : 'ZIP') + '으로 받기</button>' : '') + '<button type="button" class="btn" data-pd-x>닫기</button>') + '</div>';
  }
  function pdGo() {
    var list = pdPicked();
    if (!list.length) return;
    var me = PD, ses = FinPdf.session({ css: abs('../assets/finish.css'), fontCss: [Finish.FONT_URL] });
    me.phase = 'run'; me.one = list.length === 1; me.total = list.length; me.done = 0; me.files = []; me.fails = []; me.bytes = 0; me.stop = false;
    paintPd();
    var used = {}, i = 0, alive = function () { return !me.stop && PD === me; };
    (function next() {
      if (PD !== me) { ses.close(); return; }
      if (me.stop || i >= list.length) { ses.close(); pdEnd(me); return; }
      var s = list[i++], st = me.studs[me.list.indexOf(s)];
      me.now = s.name; paintPd();
      var pl = Finish.plan([st], { range: me.range, mode: 'simplex', single: true });
      if (!pl.count) { me.fails.push({ name: s.name, why: '고른 범위(' + Finish.PART_NAME[me.range === 'all' ? 'cert' : me.range] + ')에 쪽이 없어요' }); me.done++; next(); return; }
      var fname = FinPdf.uniq(pdFile(s.name), used);
      Promise.resolve().then(function () { return ses.student(pl.pages.map(function (p) { return p.html; }), fname.replace(/\.pdf$/, ''), alive); }).then(function (r) {
        me.files.push({ name: fname, data: r.bytes, pages: r.pages, dpi: r.dpi, q: r.q }); me.bytes += r.bytes.length; if (!r.fontOk) me.fontOk = false;
      }, function (e) {
        if (!alive()) return;
        me.fails.push({ name: s.name, why: String((e && e.message) || e || '알 수 없는 오류').slice(0, 80) });
      }).then(function () { if (alive()) me.done++; next(); });
    })();
  }
  function pdEnd(me) {
    if (me.stop) { me.phase = 'stopped'; paintPd(); return; }
    me.phase = 'done';
    pdSave(me);
    paintPd();
  }
  function pdSave(me) {
    if (!me.files.length) return;
    if (me.one) FinPdf.save(me.files[0].data, me.files[0].name, 'application/pdf');
    else FinPdf.save(FinPdf.zip(me.files.map(function (f) { return { name: f.name, data: f.data }; })), pdZip(), 'application/zip');
    toast(me.one ? 'PDF 를 저장했어요' : me.files.length + '명 PDF 를 ZIP 으로 받았어요', 'good');
  }
  document.addEventListener('click', function (e) {
    if (!PD || !e.target.closest || !PD.el.contains(e.target)) return;
    var t = e.target;
    if (t.closest('[data-pd-x]')) { var el = PD.el; PD.stop = true; PD = null; Layer.hide(el); return; }
    if (t.closest('[data-pd-go]')) { pdGo(); return; }
    if (t.closest('[data-pd-stop]')) { PD.stop = true; paintPd(); return; }
    if (t.closest('[data-pd-part]')) { pdSave(PD); PD.phase = 'done'; paintPd(); return; }
    var rg = t.closest('[data-pd-range]');
    if (rg && !rg.disabled && PD.phase === 'pick') { PD.range = rg.getAttribute('data-pd-range'); paintPd(); }
  });
  document.addEventListener('change', function (e) {
    if (!PD || !e.target || !PD.el.contains(e.target)) return;
    var t = e.target;
    if (t.name === 'pdWho') { PD.who = t.value; paintPd(); }
  });
  /* ---------- 완주증 보내기 (20261114j · migration-114 finish_send_info · finish_send_mark · 함수 sms-send purpose 'finish') ----------
     반마다 [완주증 보내기] — 학생마다 러닝노트 링크를 문자(LMS)로 · 1년판은 [러닝노트에 공개]한 학생만 · 이달판은 그 달 기록이 있는 학생
     받는 사람 학생 / 학부모 / 둘 다 · 확인 창(대상 · 번호 없음 · 링크 없음 · 이미 보냄 · 예상 비용 · 실제 한 건 문구)
     [원장님 번호로 시험 발송](설정의 내 시험 번호 · 한 건) 먼저 → [실제 발송] → 「n명에게 보낼까요?」 한 번 더
     온라인 반 자동 발송은 계속 꺼짐 — 이 버튼으로만 나감 · 같은 완주증을 같은 사람에게 두 번 보내지 않게 기록 · 번호는 화면에 보이지 않음 */
  var FS = null;
  var SITE_ME = 'https://marathonstudy.github.io/marathon-hub/me/#';
  function fsLabel() { return S.kind === 'year' ? '1년' : (+String(S.month).slice(5, 7)) + '월'; }
  function fsBodies() {
    var k = fsLabel();
    return {
      s: S.kind === 'year'
        ? '[마라톤국어] #{이름} 학생의 1년 완주증이 도착했어요. 한 해 동안 끝까지 달려 줘서 고마워요. 선생님의 편지도 함께 있어요. #{링크}'
        : '[마라톤국어] #{이름} 학생의 ' + k + ' 완주증이 도착했어요. 한 달 동안 달려온 기록을 확인해 보세요. #{링크}',
      p: '[마라톤국어] #{이름} 학생의 ' + (S.kind === 'year' ? '1년' : k) + ' 완주증이 나왔어요. 편하실 때 한 번 봐 주세요. #{링크}'
    };
  }
  function fsCan(s) { return S.kind === 'year' ? !!savedOf(s).published : !!(s.cert && s.cert.items > 0); }
  function fsBytes(t) { var n = 0; for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); n += c > 0 && c < 128 ? 1 : 2; } return n; }
  function fsText(body, name) { return body.split('#{이름}').join(name).split('#{링크}').join(SITE_ME + '…'); }
  /* 보낼 줄 — [{ s, to, body }] · 빠진 이유별 학생 수 */
  function fsPlan() {
    var items = [], why = { off: 0, nophone: 0, nolink: 0, sent: 0 }, who = {};
    S.rows.forEach(function (s) {
      if (!fsCan(s)) { why.off++; return; }
      var inf = FS.info[s.id] || {}, sent = inf.sent || [], add = 0, miss = 0, nolink = 0, dup = 0;
      if (FS.to !== 'parent') {
        if (!inf.sp) miss++; else if (!inf.scode) nolink++; else if (sent.indexOf('student') >= 0) dup++; else { items.push({ s: s, to: 'student', body: FS.bs }); add++; }
      }
      if (FS.to !== 'student') {
        var pt = inf.pp ? 'parent1' : '';          /* 두 번째 학부모 번호로는 보내지 않는다 (229) */
        if (!pt) miss++; else if (!inf.hcode) nolink++; else if (sent.indexOf('parent1') >= 0 || sent.indexOf('parent2') >= 0) dup++; else { items.push({ s: s, to: pt, body: FS.bp }); add++; }
      }
      if (add) who[s.id] = 1;
      if (miss) why.nophone++;                    /* 그 번호만 빠짐(다른 쪽 번호가 있으면 그쪽은 보냄) */
      if (nolink) why.nolink++;
      if (dup) why.sent++;
    });
    var cfg = (window.Sms && Sms.state && Sms.state().cfg) || {}, lms = +cfg.lmsWon || 50, sms = +cfg.smsWon || 20;
    var won = items.reduce(function (w, x) { return w + (fsBytes(fsText(x.body, x.s.name) + 'xxxxxxxxxxxxxxxxxxxxxx') > 90 ? lms : sms); }, 0);
    return { items: items, people: Object.keys(who).length, why: why, won: won, lms: lms };
  }
  function openSend() {
    if (!S.rows.length) return;
    var b = fsBodies();
    var old = document.getElementById('faSend'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement('dialog'); el.className = 'modal modal--wide fa-fs'; el.id = 'faSend'; el.setAttribute('aria-label', cn() + ' 보내기');
    FS = { el: el, to: 'student', bs: b.s, bp: b.p, info: {}, busy: true, msg: '', tested: false, loaded: false };
    paintSend();
    Layer.show(el, { onClose: function () { FS = null; } });
    Promise.resolve(sb().rpc('finish_send_info', { p_class: S.cls, p_kind: S.kind, p_key: pkey() })).then(function (r) {
      if (!FS) return;
      FS.busy = false;
      if (r.error) { FS.msg = /finish_send_info|function/.test(r.error.message || '') ? 'migration-114 SQL 을 먼저 실행해 주세요.' : r.error.message; FS.err = true; paintSend(); return; }
      (r.data || []).forEach(function (x) { FS.info[x.id] = x; });
      FS.loaded = true; paintSend();
    });
  }
  function paintSend() {
    if (!FS) return;
    var title = esc(S.cls) + ' · ' + fsLabel() + ' ' + cn();
    if (FS.busy && !FS.loaded) { FS.el.innerHTML = '<div class="modal__head"><h2 class="modal__title">📨 ' + cn() + ' 보내기</h2><p class="modal__desc">' + title + '</p></div><div class="modal__body"><p class="panel__hint">학생 번호 · 링크를 확인하는 중…</p></div>'; return; }
    var pl = FS.loaded ? fsPlan() : { items: [], people: 0, why: { off: 0, nophone: 0, nolink: 0, sent: 0 }, won: 0 };
    var first = pl.items[0], firstP = pl.items.filter(function (x) { return x.to !== 'student'; })[0], firstS = pl.items.filter(function (x) { return x.to === 'student'; })[0];
    var tos = [['student', '학생'], ['parent', '학부모'], ['both', '둘 다']];
    FS.el.innerHTML = '<div class="modal__head"><h2 class="modal__title">📨 ' + cn() + ' 보내기</h2><p class="modal__desc">' + title + ' · 러닝노트 링크를 문자(LMS)로 · 온라인 반도 이 버튼으로만 나가요</p></div>' +
      '<div class="modal__body fa-fs__b">' +
        (FS.err ? '<p class="cs-err" role="alert">' + esc(FS.msg) + '</p>' : '') +
        '<fieldset class="fa-ps__f"><legend>받는 사람</legend><div class="fa-ps__opts">' + tos.map(function (t) {
          return '<label class="fa-ps__o' + (FS.to === t[0] ? ' is-on' : '') + '"><input type="radio" name="fsTo" value="' + t[0] + '"' + (FS.to === t[0] ? ' checked' : '') + '><b>' + t[1] + '</b></label>';
        }).join('') + '</div></fieldset>' +
        (FS.to !== 'parent' ? '<label class="field__label" for="fsBodyS">학생용 문구 <span class="muted-note">#{이름} · #{링크}(학생 러닝노트)</span></label><textarea class="input" id="fsBodyS" rows="3" maxlength="500">' + esc(FS.bs) + '</textarea>' : '') +
        (FS.to !== 'student' ? '<label class="field__label" for="fsBodyP">학부모용 문구 <span class="muted-note">#{이름} · #{링크}(학부모 러닝노트)</span></label><textarea class="input" id="fsBodyP" rows="3" maxlength="500">' + esc(FS.bp) + '</textarea>' : '') +
        '<div class="fa-fs__sum" data-fs-sum><p>대상 <b class="num">' + pl.people + '</b>명 · 문자 <b class="num">' + pl.items.length + '</b>건 · 예상 약 <b class="num">' + pl.won.toLocaleString() + '</b>원 <span class="muted-note">(장문 ' + pl.lms + '원 기준)</span></p>' +
          '<p class="muted-note">빠짐 — 번호 없음 <b>' + pl.why.nophone + '</b>명(그 번호만) · 링크 없음 ' + pl.why.nolink + '명 · 이미 보냄 ' + pl.why.sent + '명' +
            (S.kind === 'year' ? ' · 러닝노트 공개 안 함 ' + pl.why.off + '명' : ' · 이달 기록 없음 ' + pl.why.off + '명') + '</p></div>' +
        '<div class="fa-fs__pv"><p class="field__label">실제 한 건 미리보기</p>' +
          (firstS ? '<p class="fa-fs__msg"><small>학생 · ' + esc(firstS.s.name) + '</small>' + esc(fsText(firstS.body, firstS.s.name)) + '</p>' : '') +
          (firstP ? '<p class="fa-fs__msg"><small>학부모 · ' + esc(firstP.s.name) + '</small>' + esc(fsText(firstP.body, firstP.s.name)) + '</p>' : '') +
          (!first ? '<p class="panel__hint">보낼 학생이 없어요.</p>' : '') + '</div>' +
        (FS.msg && !FS.err ? '<p class="fa-fs__res" role="status">' + esc(FS.msg) + '</p>' : '') +
      '</div>' +
      '<div class="modal__foot"><button type="button" class="btn" data-fs-x>닫기</button><div class="spacer"></div>' +
        '<button type="button" class="btn" data-fs-test' + (first && !FS.busy ? '' : ' disabled') + '>원장님 번호로 시험 발송</button>' +
        '<button type="button" class="btn btn--primary" data-fs-go' + (first && FS.tested && !FS.busy ? '' : ' disabled title="먼저 시험 발송을 해 보세요"') + '>실제 발송 (' + pl.people + '명)</button></div>';
  }
  function fsCall(body) {
    if (window.Sms && Sms.invoke) return Promise.resolve(Sms.invoke(body));
    var f = sb() && sb().functions;
    return Promise.resolve(f.invoke('sms-send', { body: body })).then(function (r) { return (r && r.data) || { ok: false, message: '보내지 못했어요' }; });
  }
  function fsTest() {
    var pl = fsPlan(), x = pl.items[0];
    if (!x) return;
    FS.busy = true; FS.msg = '시험 발송 중…'; paintSend();
    fsCall({ action: 'test', items: [{ student_id: x.s.id, to: x.to }], body: x.body, purpose: 'finish', label: '완주증 시험 ' + pkey() }).then(function (r) {
      if (!FS) return;
      FS.busy = false;
      if (r && r.ok && r.sent) { FS.tested = true; FS.msg = '✓ 원장님 시험 번호로 한 건 보냈어요(맨 앞 「[테스트]」). 받은 문자를 확인한 뒤 [실제 발송]을 누르세요.'; }
      else FS.msg = '시험 발송 실패 — ' + ((r && (r.message || (r.results && r.results[0] && r.results[0].error))) || '설정 → 문자에서 내 시험 번호를 확인해 주세요');
      paintSend();
    }, function () { if (FS) { FS.busy = false; FS.msg = '시험 발송 실패'; paintSend(); } });
  }
  function fsGo() {
    var pl = fsPlan();
    if (!pl.items.length || !FS.tested) return;
    UI.confirmAsk(cn() + ' 보내기', pl.people + '명에게 보낼까요? (문자 ' + pl.items.length + '건 · 예상 약 ' + pl.won.toLocaleString() + '원)', pl.people + '명에게 보내기').then(function (ok) {
      if (!ok || !FS) return;
      FS.busy = true; FS.msg = '보내는 중…'; paintSend();
      var groups = [], seen = {};
      pl.items.forEach(function (x) { var k = x.to === 'student' ? 's' : 'p'; if (!seen[k]) { seen[k] = { body: x.body, items: [] }; groups.push(seen[k]); } seen[k].items.push({ student_id: x.s.id, to: x.to }); });
      var chunks = [];
      groups.forEach(function (g) { for (var i = 0; i < g.items.length; i += 150) chunks.push({ body: g.body, items: g.items.slice(i, i + 150) }); });
      var sent = 0, failed = 0, marks = [], why = '';
      (function next() {
        var c = chunks.shift();
        if (!c) {
          var fin = function () {
            if (!FS) return;
            FS.busy = false; FS.tested = false;
            FS.msg = '보냈어요 — 접수 ' + sent + '건' + (failed ? ' · 실패 ' + failed + '건' + (why ? ' (' + why + ')' : '') : '') + ' · 같은 사람에게는 다시 보내지 않아요';
            Promise.resolve(sb().rpc('finish_send_info', { p_class: S.cls, p_kind: S.kind, p_key: pkey() })).then(function (r) { if (FS && r && !r.error) { (r.data || []).forEach(function (x) { FS.info[x.id] = x; }); } paintSend(); });
          };
          if (marks.length) Promise.resolve(sb().rpc('finish_send_mark', { p_kind: S.kind, p_key: pkey(), p_rows: marks })).then(fin, fin); else fin();
          toast(cn() + ' 문자 — 접수 ' + sent + '건' + (failed ? ' · 실패 ' + failed + '건' : ''), failed ? 'bad' : 'good');
          return;
        }
        fsCall({ action: 'send', items: c.items, body: c.body, purpose: 'finish', label: '완주증 ' + pkey() }).then(function (r) {
          if (!r || !r.ok) { failed += c.items.length; why = (r && r.message) || why; }
          else (r.results || []).forEach(function (x) { if (x.ok) { sent++; marks.push({ student: x.student_id, target: x.to }); } else { failed++; why = why || x.error; } });
          next();
        }, function () { failed += c.items.length; next(); });
      })();
    });
  }
  document.addEventListener('click', function (e) {
    if (!FS || !e.target.closest || !FS.el.contains(e.target)) return;
    var t = e.target;
    if (t.closest('[data-fs-x]')) { Layer.hide(FS.el); FS = null; return; }
    if (FS.busy) return;
    if (t.closest('[data-fs-test]')) { fsTest(); return; }
    if (t.closest('[data-fs-go]')) { fsGo(); return; }
  });
  document.addEventListener('change', function (e) {
    if (!FS || !e.target || !FS.el.contains(e.target)) return;
    if (e.target.name === 'fsTo') { FS.to = e.target.value; FS.tested = false; paintSend(); }
  });
  document.addEventListener('input', function (e) {
    if (!FS || !e.target || !FS.el.contains(e.target)) return;
    if (e.target.id === 'fsBodyS') FS.bs = e.target.value;
    else if (e.target.id === 'fsBodyP') FS.bp = e.target.value;
    else return;
    FS.tested = false;
    var pl = fsPlan(), sum = FS.el.querySelector('[data-fs-sum]'), go = FS.el.querySelector('[data-fs-go]');
    if (sum) sum.querySelector('p').innerHTML = '대상 <b class="num">' + pl.people + '</b>명 · 문자 <b class="num">' + pl.items.length + '</b>건 · 예상 약 <b class="num">' + pl.won.toLocaleString() + '</b>원 <span class="muted-note">(장문 ' + pl.lms + '원 기준)</span>';
    if (go) { go.disabled = true; go.title = '문구를 바꿨어요 — 시험 발송을 다시 해 보세요'; }
  });
  function snapOf(s) {
    var v = viewOf(s);
    return { kind: v.kind, from: v.from, to: v.to, name: v.name, cls: v.cls, game: v.game, level: v.level, title: v.title, hls: v.hls, flow: v.flow, medals: v.medals, stats: v.stats, note: v.note };
  }
  function publish(s) {
    if (!savedOf(s).note_ok) { toast('한마디를 확정해야 공개할 수 있어요', 'bad'); return; }
    save(s, { published: true, snap: snapOf(s) }).then(function (r) { if (!r.error) { toast(s.name + ' 완주증을 러닝노트에 공개했어요', 'good'); repaintCard(s); } });
  }

  /* ---------- 누르기 ---------- */
  function onClick(e) {
    var t = e.target;
    if (t.closest('[data-fa-close]')) { dlg.close(); return; }
    if (window.FinRec && FinRec.onClick(e)) return;                     /* 기록 상태 칸 · 반 위 막대 (20261115d) */
    var la = t.closest('[data-fa-all]'); if (la) { openAll(rowOf(la.getAttribute('data-fa-all'))); return; }
    var bk = t.closest('[data-bk]'); if (bk) { if (!bk.disabled) bulk(bk.getAttribute('data-bk')); return; }
    var fl = t.closest('[data-fa-filter]');
    if (fl) {                                                            /* 거르기를 바꾸면 안 보이게 된 학생은 고르기에서 뺌 */
      S.filter = fl.getAttribute('data-fa-filter');
      paintList(); return;
    }
    if (t.closest('[data-fa-selall]')) { shown().forEach(function (s) { S.mark[s.id] = true; }); Array.prototype.forEach.call(dlg.querySelectorAll('[data-fa-mark]'), function (x) { x.checked = true; }); paintTools(); return; }
    if (t.closest('[data-fa-selnone]')) { S.mark = {}; Array.prototype.forEach.call(dlg.querySelectorAll('[data-fa-mark]'), function (x) { x.checked = false; }); paintTools(); return; }
    if (t.closest('[data-fa-send]')) { openSend(); return; }
    var k = t.closest('[data-fa-kind]');
    if (k) { S.kind = k.getAttribute('data-fa-kind'); if (S.cls) setClass(S.cls); if (!S.month) S.month = prevMonth(today()); load(); return; }
    if (t.closest('[data-fa-printall]')) { printList(S.rows); return; }
    if (t.closest('[data-fa-pdfall]')) { pdfList(S.rows, false); return; }
    var pf = t.closest('[data-fa-pdf]'); if (pf) { pdfList([rowOf(pf.getAttribute('data-fa-pdf'))].filter(Boolean), true); return; }
    var bg = t.closest('[data-fa-big]'); if (bg) { openBig(rowOf(bg.getAttribute('data-fa-big'))); return; }
    var p = t.closest('[data-fa-print]'); if (p) { printList([rowOf(p.getAttribute('data-fa-print'))].filter(Boolean)); return; }
    var ai = t.closest('[data-fa-ai]'); if (ai) { aiDraft(rowOf(ai.getAttribute('data-fa-ai'))); return; }
    var ok = t.closest('[data-fa-ok]');
    if (ok) {
      var s = rowOf(ok.getAttribute('data-fa-ok')), ta = dlg.querySelector('[data-fa-note="' + s.id + '"]'), note = ta ? ta.value.trim() : '';
      if (!note && S.kind === 'year') { toast('한마디를 먼저 써 주세요', 'bad'); return; }
      save(s, { note: note, note_ok: !!note }).then(function () { repaintCard(s); });
      return;
    }
    var pub = t.closest('[data-fa-pub]'); if (pub) { publish(rowOf(pub.getAttribute('data-fa-pub'))); return; }
  }
  function onChange(e) {
    var t = e.target;
    if (t.hasAttribute('data-fa-mark')) { if (t.checked) S.mark[t.getAttribute('data-fa-mark')] = true; else delete S.mark[t.getAttribute('data-fa-mark')]; paintTools(); return; }
    if (t.id === 'faClass') {
      setClass(t.value); if (!S.month) S.month = prevMonth(today());
      /* 온라인 반(월 단위 클래스)은 이달판이 기본 (20261117c) — 1년판도 고를 수 있음(앱 기록 첫 달 ~ 마지막 달) */
      if (onlineCls(t.value) && S.kind === 'year') S.kind = 'month';
      load(); return;
    }
    if (t.id === 'faFrom' || t.id === 'faTo') { S[t.id === 'faFrom' ? 'from' : 'to'] = t.value; load(); return; }
    if (t.id === 'faMonth') { S.month = t.value; load(); return; }
    if (t.hasAttribute('data-fa-p2')) { setRace(t.checked); return; }
    /* 칭호 · 하이라이트 — 확정 뒤에 바꾸면 그 학생만 확정이 풀림 */
    if (t.hasAttribute('data-fa-title')) { var s = rowOf(t.getAttribute('data-fa-title')), pt = { title: t.value }; if (savedOf(s).note_ok) pt.note_ok = false; save(s, pt).then(function () { savedOf(s).title_key = t.value; repaintCard(s); }); savedOf(s).title_key = t.value; return; }
    if (t.hasAttribute('data-fa-hl')) {
      var s2 = rowOf(t.getAttribute('data-fa-hl')), box = dlg.querySelector('[data-fa-id="' + s2.id + '"]');
      var keys = Array.prototype.map.call(box.querySelectorAll('[data-fa-hl]:checked'), function (x) { return x.value; });
      savedOf(s2).hl_keys = keys.length ? keys : ['-'];
      var ph = { hls: savedOf(s2).hl_keys }; if (savedOf(s2).note_ok) ph.note_ok = false;
      save(s2, ph).then(function () { repaintCard(s2); });
    }
  }
  function onInput(e) {
    var t = e.target;
    if (t.hasAttribute && t.hasAttribute('data-fa-note')) {
      var s = rowOf(t.getAttribute('data-fa-note')); if (!s) return;
      var was = stOf(s).st;
      S.draft[s.id] = t.value;
      if (savedOf(s).note_ok) save(s, { note_ok: false });              /* 확정 뒤에 고치면 그 학생만 확정 풀림 */
      if (stOf(s).st !== was) { paintFlags(s); var ok = dlg.querySelector('[data-fa-ok="' + s.id + '"]'); if (ok) { ok.textContent = '확정'; ok.classList.add('btn--primary'); }
        var pb = dlg.querySelector('[data-fa-pub="' + s.id + '"]'); if (pb) pb.disabled = !savedOf(s).note_ok;
        paintTools(); }
    }
  }

  /* ---------- 기록 상태 · 다시 받기 (20261115d · admin/finish-rec.js · migration-116) ----------
     다시 받기가 끝난 학생 — 기록(data · old)을 다시 불러와 완주증을 다시 계산 · 칭호 · 하이라이트는 자동(다시 받기 때 서버가 비움) · 한마디 · 확정은 그대로
     러닝노트에 공개된 학생은 새 내용으로 다시 공개(snap · 확정된 한마디 그대로) */
  function reloadRows(ids) {
    var cls0 = S.cls, key = pkey(), kind = S.kind;
    return Promise.resolve(sb().rpc('finish_class', { p_class: S.cls, p_kind: kind, p_key: key })).then(function (r) {
      if (!r || r.error || S.cls !== cls0 || pkey() !== key) return;
      var got = [];
      (r.data || []).forEach(function (x) {
        if (ids.indexOf(x.id) < 0) return;
        var s = rowOf(x.id); if (!s) return;
        s.data = x.data; s.old = x.old; s.old_at = x.old_at; s.old_status = x.old_status; s.old_parts = x.old_parts; s.linked = x.linked;
        s.dbCert = x.cert && !x.cert.titles ? x.cert : null; s._saved = null;
        got.push(s);
      });
      build(got);
      got.forEach(function (s) { var sv = savedOf(s); if (S.kind === 'year' && sv.published && sv.note_ok) save(s, { published: true, snap: snapOf(s) }); });
      paintList();
    });
  }
  function resetPick(ids) {
    ids.forEach(function (id) { var s = rowOf(id); if (!s) return; var sv = savedOf(s); sv.title_key = ''; sv.hl_keys = []; if (s.dbCert) { s.dbCert.title_key = ''; s.dbCert.hl_keys = []; } });
  }
  if (window.FinRec) FinRec.bind({ S: function () { return S; }, open: function () { return !!(dlg && dlg.open); }, rowOf: rowOf, needCheck: needCheck, oldProgress: oldProgress, covered: covered,
    reload: reloadRows, repaint: function (s) { if (s) repaintCard(s); }, paintList: function () { if (dlg) paintList(); }, pkey: pkey, toast: toast, resetPick: resetPick });

  function open() {
    modal();
    loadSign();
    S.month = S.month || prevMonth(today());
    Layer.show(dlg);
    paint();
    loadClasses().then(function () {
      if (!S.cls) { var m = S.classes.filter(function (c) { return c.kind !== 'online' && !/체험/.test(c.name); })[0]; if (m) setClass(m.name); }   /* 첫 현강 반(반 이름을 적지 않음 · 20261229l) */
      if (S.cls) load(); else paint();
    }, function (e) { S.err = String((e && e.message) || e); paint(); });
  }
  window.FinishAdmin = { open: open, state: function () { return S; }, _views: views, _ps: function () { return PS; }, _sign: function () { return SIGN; }, _lt: function () { return LT; }, _fs: function () { return FS; }, _pd: function () { return PD; } };
})();

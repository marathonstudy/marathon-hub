/* ============================================================
   note-comment.js — 학생별 코멘트: AI 초안 → 직원이 읽고 고쳐 [확정] (20261228k · migration-244 · 함수 note-comment)

   ① 작성 → 학생별 입력
     · 위 띠: [이 반 코멘트 초안 만들기] — 그 반 그 주 학생 전원(확정한 학생 · 코멘트를 이미 쓴 학생은 건너뜀)
       「만드는 중 n/전체」 · 한 명씩 서버에 저장되므로 중간에 닫아도 만든 것은 남음 · 「초안 n · 확정 n · 비어 있음 n」 · 이번 달 n/상한
     · 학생 카드 코멘트 칸 아래: 초안(학생 · 학부모에게 안 보임) — 고칠 수 있는 칸 · [확정] · [초안 다시]
       [확정] → 학생 입력 「코멘트」 칸에 들어가 레포트에 나감 · 누가 · 언제 확정했는지 남김 · [반 전체 확정]은 없음(학생마다 사람이 봄)
   AI 에 보내는 자료 — 그 주 · 개강 기준일 이후만: 출결 · 집중도 · 복습테스트 · 필기 사진 올림 · 앱 과제(날마다 · 영역 강점/약점) ·
     확정 수업 요약 · 상담 기록 · 메모. 학생 이름 · 학교 · 번호는 빼고(요약 maskNames 와 같은 방식) 이름 자리는 「{이름}」 →
     돌아온 초안의 「{이름} 학생」을 화면이 진짜 이름(성까지)으로 바꿔 넣는다. 서버에는 자료 원문을 저장하지 않는다.
   ============================================================ */
(function () {
  'use strict';

  var FN = 'note-comment';
  var ST = { key: '', rows: {}, cap: 0, used: 0, busy: false, done: 0, total: 0, msg: '', one: {}, loading: false };

  function $(s) { return document.querySelector(s); }
  function sb() { return window.SB && SB.client; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function W() { return window.Writer || null; }
  function cls() { return W() && W().currentClass ? W().currentClass() : ''; }
  function week() { return W() && W().weekStart ? String(W().weekStart() || '').slice(0, 10) : ''; }
  function key() { return cls() + '|' + week(); }
  function list() { return W() && W().classStudents ? W().classStudents() : []; }
  function ownOf(sid) { var e = W() && W().entryOf ? W().entryOf(sid) : null; return String((e && e.comment) || '').trim(); }
  function addDays(d, n) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

  /* 「{이름} 학생」 → 「정재빈 학생」 (외자 이름도 「이윤 학생」) */
  function withName(text, name) {
    var n = String(name || '').replace(/\s+/g, '') || '학생';
    return String(text || '').replace(/\{\s*이름\s*\}\s*(학생)?/g, n + ' 학생');
  }

  /* 이름 · 학교 · 번호 가리기 — 요약(summary.js maskNames)과 같은 방식 + 학교 이름 · 전화번호 · 링크 */
  function mask(text, s) {
    var t = String(text == null ? '' : text);
    if (window.Summary && Summary.maskNames) t = Summary.maskNames(t, s.className || cls());
    /* 이 학생 + 같은 반 학생 이름 모두(성까지 · 성 뺀 이름) — 긴 이름부터 */
    var names = [];
    [s].concat(list()).forEach(function (x) {
      var nm = String((x && x.name) || '').replace(/\s+/g, '');
      if (nm.length >= 2) names.push(nm);
      if (nm.length >= 3) names.push(nm.slice(1));
    });
    names.sort(function (a, b) { return b.length - a.length; }).forEach(function (nm) { t = t.split(nm).join('학생'); });
    var sc = String(s.school || '').trim();
    if (sc.length >= 2) t = t.split(sc).join('학교');
    return t.replace(/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, '').replace(/https?:\/\/\S+/g, '');
  }
  function maskAll(v, s) {
    if (typeof v === 'string') return mask(v, s);
    if (Array.isArray(v)) return v.map(function (x) { return maskAll(x, s); });
    if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[k] = maskAll(v[k], s); }); return o; }
    return v;
  }

  /* ---------- 자료 모으기 ---------- */
  var HW = { onTime: '정시 제출', late: '늦게 제출', none: '미제출', exempt: '면제', wkDone: '주말 복습 제출' };
  var DOWS = ['일', '월', '화', '수', '목', '금', '토'];
  function factsOf(s) {
    var wk = week(), f = (W() && W().studentFacts ? W().studentFacts(s.id) : null) || {};
    delete f.반공통코멘트;
    var open = window.Store && Store.startOf ? String(Store.startOf(s) || '').slice(0, 10) : '';
    var L = window.Lesson && Store.lessonOf ? Lesson.reportFields(Store.lessonOf(s.className || cls(), wk)) : {};
    var D = (L && L.lessonDate) || '';
    /* 앱 과제 — 그 레포트 기간(수업 전 일주일) 날마다 · 개강 기준일 앞 날은 뺌 */
    if (D && window.Today && Today.hwOn) {
      var days = [], ad0 = Today.appDataOf ? Today.appDataOf(s.id) : null;
      var pick = function () {   /* 그 학생 반 기준(AppWeek · 평일 수업 현강 반 = 지난 수업 다음 날 ~ 수업일 · 토요일 과제 · 20261229e) — 다른 반은 D-7 ~ D-1 월 ~ 금 그대로 */
        var p = window.AppWeek && AppWeek.lastWeek ? AppWeek.lastWeek(D, ad0) : null, f = p ? p.from : addDays(D, -7), t = p ? p.to : addDays(D, -1);
        for (var d = f; d <= t; d = addDays(d, 1)) { var w = new Date(d + 'T00:00:00Z').getUTCDay(); if ((window.AppWeek && AppWeek.isWeekend ? !AppWeek.isWeekend(d) : w !== 0 && w !== 6) && !(p && p.rest === d) && (!open || d >= open)) days.push(d); }
      };
      if (window.AppWeek && AppWeek.under) AppWeek.under(ad0, pick); else pick();
      var on = days.length ? Today.hwOn(s.id, days) : null;
      if (on && typeof on === 'object') {
        var by = days.map(function (d) { var k = on[d]; return HW[k] ? (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)) + '(' + DOWS[new Date(d + 'T00:00:00Z').getUTCDay()] + ') ' + HW[k] : ''; }).filter(Boolean);
        if (by.length) f.과제날마다 = by;
      }
      if (open && D <= open) { delete f.앱과제; f.과제 = '첫 수업 주라 지난 과제 기록 없음'; }
    }
    var ad = window.Today && Today.appDataOf ? Today.appDataOf(s.id) : null;
    var cats = ((ad && ad.categories) || []).filter(function (c) { return c && c.name && c.rate != null && !isNaN(+c.rate); });
    if (cats.length >= 2) {
      var srt = cats.slice().sort(function (a, b) { return b.rate - a.rate; });
      f.영역강점 = srt.slice(0, 2).filter(function (c) { return +c.rate >= 70; }).map(function (c) { return c.name; });
      f.영역약점 = srt.slice(-2).filter(function (c) { return +c.rate < 70; }).map(function (c) { return c.name; });
      if (!f.영역강점.length) delete f.영역강점;
      if (!f.영역약점.length) delete f.영역약점;
    }
    var c = sb();
    if (!c || !wk) return Promise.resolve(f);
    var lo = open && open > addDays(wk, -7) ? open : addDays(wk, -7), hi = addDays(wk, 6);
    var ph = Promise.resolve(c.from('note_photos').select('*').eq('student_id', s.id).gte('lesson_date', wk).lte('lesson_date', hi).is('hidden_at', null))
      .then(function (r) { return r && !r.error ? (r.data || []).filter(function (p) { return !p.pre_class; }).length : null; }, function () { return null; });   /* 268 — 수업 시작 전 사진(보강 · 복습)은 수업 필기로 안 셈 */
    var nt = Promise.resolve(c.from('student_notes').select('note_date,categories,body').eq('student_id', s.id).gte('note_date', lo).lte('note_date', hi).is('deleted_at', null).order('note_date', { ascending: false }).limit(3))
      .then(function (r) { return r && !r.error ? (r.data || []) : []; }, function () { return []; });
    return Promise.all([ph, nt]).then(function (x) {
      if (x[0] != null) f.필기사진 = x[0] ? '이번 주 수업 필기 사진 올림' : '이번 주 수업 필기 사진 아직 안 올림';
      if (x[1].length) f.상담기록 = x[1].map(function (n) { return ((n.categories || []).join('·') || '상담') + ': ' + String(n.body || '').replace(/\s+/g, ' ').slice(0, 280); });
      return f;
    });
  }

  /* ---------- 서버 ---------- */
  function invoke(body) {
    var c = sb();
    if (!c || !c.functions) return Promise.resolve({ ok: false, message: '로그인 후 다시 해 주세요.' });
    return c.functions.invoke(FN, { body: body }).then(function (r) {
      if (!r.error) return r.data || { ok: false };
      var ctx = r.error.context;
      if (ctx && typeof ctx.json === 'function') return ctx.json().catch(function () { return null; }).then(function (j) { return j || { ok: false, message: '함수 note-comment 를 부르지 못했습니다. 배포됐는지 확인해 주세요.' }; });
      return { ok: false, message: '함수 note-comment 를 부르지 못했습니다.' };
    }, function () { return { ok: false, message: '함수 note-comment 를 부르지 못했습니다.' }; });
  }
  function load(force) {
    var k = key(), c = sb();
    if (!c || !cls() || !week()) return Promise.resolve();
    if (!force && ST.key === k) return Promise.resolve();
    ST.key = k; ST.loading = true;
    return Promise.resolve(c.rpc('nc_status', { p_class: cls(), p_week: week() })).then(function (r) {
      if (ST.key !== k) return;
      ST.loading = false;
      if (!r || r.error || !r.data) { ST.rows = {}; ST.off = true; paintAll(); return; }
      ST.off = false; ST.rows = {}; ST.cap = r.data.cap; ST.used = r.data.used;
      (r.data.rows || []).forEach(function (x) { ST.rows[x.sid] = x; });
      paintAll();
    }, function () { ST.loading = false; ST.off = true; paintAll(); });
  }

  /* 상태 — 확정(레포트 코멘트 칸에 글이 있음) · 초안 · 비어 있음 */
  function stateOf(sid) {
    var r = ST.rows[sid] || {};
    if (ownOf(sid)) return 'confirmed';
    if (r.draft && r.status !== 'confirmed') return 'draft';
    if (r.draft) return 'draft';
    return 'empty';
  }
  function counts() {
    var o = { draft: 0, confirmed: 0, empty: 0 };
    list().forEach(function (s) { o[stateOf(s.id)]++; });
    return o;
  }
  function when(iso) {
    var t = iso ? new Date(iso) : null;
    if (!t || isNaN(t)) return '';
    var k = new Date(t.getTime() + 9 * 3600000);
    return (k.getUTCMonth() + 1) + '/' + k.getUTCDate() + ' ' + String(k.getUTCHours()).padStart(2, '0') + ':' + String(k.getUTCMinutes()).padStart(2, '0');
  }

  /* ---------- 그리기 ---------- */
  function paintBar() {
    var bar = $('#ncBar');
    if (!bar) return;
    if (!cls() || !week() || !list().length) { bar.hidden = true; return; }
    bar.hidden = false;
    var n = counts();
    bar.innerHTML =
      '<button type="button" class="btn btn--sm btn--primary nc-bar__go" data-nc-all' + (ST.busy || ST.off ? ' disabled' : '') + '>이 반 코멘트 초안 만들기</button>' +
      '<span class="nc-bar__n num" id="ncCounts">초안 ' + n.draft + ' · 확정 ' + n.confirmed + ' · 비어 있음 ' + n.empty + '</span>' +
      (ST.busy ? '<span class="nc-bar__p num" id="ncProg"><i class="spin" aria-hidden="true"></i>만드는 중 ' + ST.done + '/' + ST.total + '</span>' : '') +
      (ST.cap ? '<span class="nc-bar__u num">이번 달 ' + ST.used + '/' + ST.cap + '회</span>' : '') +
      (ST.cap ? '<button type="button" class="btn btn--sm btn--ghost" data-nc-cap>상한 바꾸기</button>' : '') +
      (ST.msg ? '<span class="nc-bar__m">' + esc(ST.msg) + '</span>' : '') +
      (ST.off ? '<span class="nc-bar__m">migration-244 SQL 을 실행하면 초안 만들기를 쓸 수 있어요</span>' : '') +
      '<p class="nc-bar__hint">초안은 학생 · 학부모에게 안 보여요. 학생마다 읽고 고친 뒤 [확정]해야 레포트 코멘트로 나가요.</p>';
  }
  function slotHtml(s) {
    var sid = s.id, r = ST.rows[sid] || {}, st = stateOf(sid), busy = !!ST.one[sid];
    if (ST.off) return '';
    if (st === 'confirmed') {
      return '<div class="nc nc--ok"><span class="nc__tag nc__tag--ok">✓ 확정</span>' +
        (r.status === 'confirmed' && r.by ? '<span class="nc__who">' + esc(r.by) + ' · ' + esc(when(r.at)) + '</span>' : '<span class="nc__who">코멘트 칸에 쓴 글</span>') + '</div>';
    }
    if (busy) return '<div class="nc"><span class="nc__tag"><i class="spin" aria-hidden="true"></i>초안 만드는 중</span></div>';
    if (st === 'draft') {
      return '<div class="nc nc--draft"><div class="nc__head"><span class="nc__tag nc__tag--draft">AI 초안 · 확정 전</span><span class="nc__who">' + esc(r.draft_by || '') + (r.draft_at ? ' · ' + esc(when(r.draft_at)) : '') + '</span></div>' +
        '<textarea class="textarea nc__text" data-nc-text="' + esc(sid) + '" rows="5" aria-label="코멘트 초안">' + esc(withName(r.draft, s.name)) + '</textarea>' +
        '<div class="nc__btns"><button type="button" class="btn btn--sm btn--primary" data-nc-ok="' + esc(sid) + '">확정</button>' +
        '<button type="button" class="btn btn--sm btn--ghost" data-nc-redo="' + esc(sid) + '">초안 다시</button>' +
        (ST.err && ST.err[sid] ? '<span class="nc__err">' + esc(ST.err[sid]) + '</span>' : '') + '</div></div>';
    }
    return '<div class="nc nc--empty"><span class="nc__tag">비어 있음</span><button type="button" class="btn btn--sm btn--ghost" data-nc-redo="' + esc(sid) + '">초안 만들기</button>' +
      (ST.err && ST.err[sid] ? '<span class="nc__err">' + esc(ST.err[sid]) + '</span>' : '') + '</div>';
  }
  function fill(el, s) {
    var slot = el && el.querySelector('[data-role="nc"]');
    if (!slot) return;
    if (ST.key !== key()) { load(); return; }
    var ta = slot.querySelector('textarea');
    if (ta && document.activeElement === ta) return;       /* 고치는 중인 칸은 다시 그리지 않음 */
    slot.innerHTML = slotHtml(s);
    paintBar();
  }
  function paintAll() {
    var by = {};
    list().forEach(function (s) { by[s.id] = s; });
    Array.prototype.forEach.call(document.querySelectorAll('#entryList .entry'), function (el) { var s = by[el.dataset.id]; if (s) fill(el, s); });
    paintBar();
  }

  /* ---------- 만들기 ---------- */
  function makeOne(s) {
    if (ST.one[s.id]) return Promise.resolve(false);
    ST.one[s.id] = true; ST.err = ST.err || {}; delete ST.err[s.id];
    paintAll();
    var wk = week(), c = cls();
    return factsOf(s).then(function (f) {
      return invoke({ class_name: c, week_start: wk, student_id: s.id, facts: maskAll(f, s) });
    }).then(function (res) {
      delete ST.one[s.id];
      if (res && res.ok) {
        ST.rows[s.id] = Object.assign({}, ST.rows[s.id] || {}, { draft: res.draft, status: res.status || 'draft', draft_at: new Date().toISOString(), draft_by: (window.UI && UI.whoami ? UI.whoami() : '') || '' });
        if (res.cap) { ST.cap = res.cap; ST.used = res.used; }
        return true;
      }
      if (res && res.reason === 'cap') { ST.msg = res.message; ST.stop = true; }
      else if (!(res && res.reason === 'confirmed')) ST.err[s.id] = (res && res.message) || '초안을 만들지 못했습니다.';
      return false;
    }, function () { delete ST.one[s.id]; ST.err[s.id] = '초안을 만들지 못했습니다.'; return false; }).then(function (x) { paintAll(); return x; });
  }
  function makeAll() {
    if (ST.busy) return;
    var todo = list().filter(function (s) { return stateOf(s.id) !== 'confirmed' && !(ST.rows[s.id] && ST.rows[s.id].draft); });
    if (!todo.length) { ST.msg = '새로 만들 학생이 없어요 (초안이 있으면 학생마다 [초안 다시])'; paintBar(); return; }
    ST.busy = true; ST.done = 0; ST.total = todo.length; ST.msg = ''; ST.stop = false;
    var k = key(), i = 0;
    function next() {
      if (ST.key !== k || ST.stop || i >= todo.length) return Promise.resolve();
      var s = todo[i++];
      return makeOne(s).then(function () { ST.done++; paintBar(); return next(); });
    }
    paintBar();
    return Promise.all([next(), next()]).then(function () {       /* 두 명씩 · 다 끝나면 한 번 */
      ST.busy = false;
      if (!ST.stop && ST.key === k) ST.msg = '초안 ' + ST.done + '명 만들었어요 · 학생마다 읽고 [확정]';
      paintAll();
    });
  }
  function confirm(sid) {
    var s = list().find(function (x) { return x.id === sid; });
    var ta = document.querySelector('[data-nc-text="' + sid + '"]');
    var text = String(ta ? ta.value : '').trim();
    if (!s || !text) { toast('확정할 글이 없습니다', 'warn'); return; }
    if (/\{\s*이름\s*\}/.test(text)) text = withName(text, s.name);
    var c = sb();
    Promise.resolve(W().setComment(sid, text)).then(function () {
      return c ? Promise.resolve(c.rpc('nc_confirm', { p_week: week(), p_student: sid, p_text: text })) : null;
    }).then(function (r) {
      var d = r && !r.error ? r.data : null;
      ST.rows[sid] = Object.assign({}, ST.rows[sid] || {}, { status: 'confirmed', confirmed: text, by: (d && d.by) || '', at: (d && d.at) || new Date().toISOString() });
      toast((s.name || '') + ' 학생 코멘트를 확정했습니다 — 레포트에 나갑니다', 'good');
      paintAll();
    }, function () { toast('확정 기록을 남기지 못했습니다 (코멘트 칸에는 들어갔습니다)', 'warn'); paintAll(); });
  }
  /* 코멘트 창에서 직접 써서 저장 — 그 글을 확정으로 기록(누가 · 언제) */
  function typed(sid) {
    var c = sb(), t = ownOf(sid);
    if (!c || !sid || !week()) return;
    Promise.resolve(c.rpc('nc_confirm', { p_week: week(), p_student: sid, p_text: t })).then(function (r) {
      var d = r && !r.error ? r.data : null;
      if (!d) return;
      ST.rows[sid] = Object.assign({}, ST.rows[sid] || {}, t ? { status: 'confirmed', confirmed: t, by: d.by, at: d.at } : { status: (ST.rows[sid] || {}).draft ? 'draft' : 'empty' });
      paintAll();
    }, function () {});
  }

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest('[data-nc-all]')) { makeAll(); return; }
    var r = t.closest('[data-nc-redo]');
    if (r) { var s = list().find(function (x) { return x.id === r.getAttribute('data-nc-redo'); }); if (s) makeOne(s); return; }
    var o = t.closest('[data-nc-ok]');
    if (o) { confirm(o.getAttribute('data-nc-ok')); return; }
    if (t.closest('[data-nc-cap]')) {
      var v = window.prompt ? window.prompt('이번 달 코멘트 초안 상한(회 · 0~2000)', String(ST.cap || 400)) : null;
      if (v == null || !/^\d{1,4}$/.test(String(v).trim())) return;
      Promise.resolve(sb().rpc('nc_cap_set', { p_cap: +v })).then(function (x) {
        if (x && !x.error) { ST.cap = +v; toast('월 상한을 ' + v + '회로 바꿨습니다', 'good'); } else toast((x && x.error && x.error.message) || '바꾸지 못했습니다', 'warn');
        paintBar();
      });
      return;
    }
    if (t.closest('#btnNcToNotice')) {
      var box = $('#ncOldCommon'), txt = box ? box.dataset.t || '' : '';
      var go = function () {
        if (window.UI && UI.selectTab) UI.selectTab(4);
        setTimeout(function () { var sp = $('#ntSpecial'); if (sp && !String(sp.value || '').trim()) { sp.value = txt; sp.dispatchEvent(new Event('input', { bubbles: true })); } }, 300);
        toast('반 공지 화면으로 옮겼어요 — 「특이사항」 칸을 확인하고 올려 주세요');
      };
      if (window.UI && UI.copyText) Promise.resolve(UI.copyText(txt)).then(go, go); else go();
    }
  });
  window.addEventListener('jt:write-nav', function () { ST.msg = ''; ST.err = {}; setTimeout(function () { load(); }, 0); });

  window.NoteComment = { fill: fill, load: load, typed: typed, withName: withName, mask: mask, maskAll: maskAll, factsOf: factsOf, makeAll: makeAll,
                         counts: counts, _state: function () { return ST; } };
})();

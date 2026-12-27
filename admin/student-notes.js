/* ============================================================
   student-notes.js — 💬 학생 한마디 (20261203e · migration-138 · 강사 · 조교만 · 20261204a 늘 켜짐)
   학생이 과제를 낼 때 쓴 글(앱 허브 전용 통로 · 리플릿 작업 뒤) — 통로가 열리기 전에는 「리플릿 연결 전」
   카드 나누기 — 메시지(message)가 있으면 「메시지 카드」 · 칭찬(selfPraise) / 발전(improvement)이 있으면 「결과 카드」 · 둘 다 있으면 두 장 · 둘 다 없으면 「글 없이 사진만」 거르기에만
   모양 — 앱 선생님 화면과 같게: 메시지 카드(회색 분류 칩 · 크게 보기 ↗ · 글 전부 · 파일 2칸) / 결과 카드(보라 칩 · n문항 중 n개 · 시간 · 칭찬 · 발전 · 오답정리 · 필기 · 퀴즈 답)
   날짜 ◀ ▶(밀기 · 화살표 키) · 반 / 전체 반 · 거르기(전체 · 선생님께 질문한 글 · 아직 답변 안 한 글 · 글 없이 사진만) · 질문 표시는 직원이 켜고 끔
   [이 날짜 카드 이미지로 저장](PNG · 직원 화면 그대로) · 「어제의 학생 한마디」(오늘 화면 맨 위 · 화면 안에서만 · 보내지 않음)
   학생 · 학부모 화면 · 문자 · 알림톡으로는 아무것도 나가지 않는다 · 오류는 종류만 class_c_err
   ============================================================ */
(function (global) {
  'use strict';
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return global.SB && SB.client; }
  function today() { return global.DDay ? DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function addD(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function mdw(d) { return (+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일 (' + DOW[new Date(d + 'T00:00:00Z').getUTCDay()] + ')'; }
  function hm(iso) { var t = Date.parse(iso || ''); if (!isFinite(t)) return ''; var s = new Date(t + 9 * 3600000).toISOString(); var h = +s.slice(11, 13); return (h < 12 ? '오전 ' : '오후 ') + ((h + 11) % 12 + 1) + ':' + s.slice(14, 16); }
  function note(kind) { var c = sb(); if (c) Promise.resolve(c.rpc('class_c_err', { p_kind: kind })).catch(function () {}); }
  var Q_RE = /[?？]|선생님|어떻게|추천|궁금/;

  /* ---------- 카드 나누기 (C3-3) ---------- */
  function txt(v) { return global.UText ? global.UText.clean(v) : String(v == null ? '' : v).trim(); }   /* 학생 글 — 공용 정리(utext.js) */
  function split(n) {
    var out = [];
    if (txt(n.msg)) out.push({ kind: 'msg', n: n });
    if (txt(n.sp) || txt(n.im)) out.push({ kind: 'res', n: n });
    return out;
  }
  function onlyPhoto(n) { return !txt(n.msg) && !txt(n.sp) && !txt(n.im); }
  function isQ(n) { return n.q === true || (n.q == null && (Q_RE.test(txt(n.msg)) || Q_RE.test(txt(n.im)))); }
  function pass(n, f) {
    if (f === 'photo') return onlyPhoto(n);
    if (onlyPhoto(n)) return false;
    if (f === 'q') return isQ(n);
    if (f === 'open') return isQ(n) && !n.fb;
    return true;
  }

  /* ---------- 파일 ---------- */
  function filesOf(n) {
    var f = n.files;
    if (typeof f === 'string') { try { f = JSON.parse(f); } catch (e) { f = []; } }
    return (Array.isArray(f) ? f : []).map(function (x) {
      if (typeof x === 'string') return { url: x, name: '' };
      return x && typeof x === 'object' ? { url: x.url || x.fileUrl || x.path || '', name: x.name || x.fileName || x.originalName || '', type: x.type || x.mimeType || '' } : null;
    }).filter(function (x) { return x && /^https:\/\//.test(x.url); });
  }
  function isImg(f) { return /^image\//.test(f.type || '') || /\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(f.url); }
  function filesHtml(n, demo) {
    var fs = filesOf(n);
    if (!fs.length) return '';
    if (demo) return '<p class="sn-files sn-files--hid">📎 파일 ' + fs.length + '개</p>';
    return '<div class="sn-files">' + fs.map(function (f, i) {
      var label = isImg(f) ? '사진 ' + (i + 1) : /\.pdf(\?|$)/i.test(f.url) || /pdf/.test(f.type || '') ? 'PDF ' + (i + 1) : '파일 ' + (i + 1);
      return '<a class="sn-file" href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer">' +
        (isImg(f) ? '<img src="' + esc(f.url) + '" alt="' + esc(label) + '" loading="lazy" referrerpolicy="no-referrer">' : '<span class="sn-file__ic">📄</span>') + '<small>' + esc(label) + '</small></a>';
    }).join('') + '</div>';
  }

  /* ---------- 카드 모양 (C3-4) ---------- */
  function catOf(n) {
    var c = n.cr;
    if (typeof c === 'string') { try { c = JSON.parse(c); } catch (e) { c = null; } }
    return Array.isArray(c) ? c.filter(function (x) { return x && (x.category || x.name || x.c); }).slice(0, 8) : [];
  }
  function timeOf(n) {
    var s = (Number(n.mins) || 0) * 60 + (Number(n.secs) || 0);
    if (!s && Number(n.mins) > 0) s = n.mins * 60;
    return s > 0 ? Math.floor(s / 60) + '분 ' + (s % 60) + '초' : '';
  }
  function head(n, o) {
    return '<p class="sn-who"><b>' + Profile.nameHtml({ id: o.demo ? '' : (n.sid || n.student_id || ''), name: o.nameOf(n) }) + '</b>' + (o.all ? ' · ' + esc(n.class || '') : '') + ' · <span class="num">' + esc(hm(n.at)) + '</span>' +
      (isQ(n) ? ' <span class="sn-q' + (n.fb ? ' sn-q--done' : '') + '">' + (n.fb ? '답변함' : '질문') + '</span>' : '') + '</p>';
  }
  function tools(n, o) {
    return '<div class="sn-tools">' +
      '<button type="button" class="sn-mini" data-sn-q="' + esc(n.id) + '" data-sn-qv="' + (isQ(n) ? '0' : '1') + '">' + (isQ(n) ? '질문 표시 끄기' : '질문으로 표시') + '</button>' +
      (o.app ? ' <a class="sn-mini" href="' + esc(o.app) + '/teacher/homework" target="_blank" rel="noopener">앱에서 답변하기 ↗</a>' : '') + '</div>';
  }
  function msgCard(n, o) {
    return '<article class="sn-card sn-card--msg">' + head(n, o) +
      '<div class="sn-row"><span class="sn-chip">' + esc(n.cat || '과제') + '</span><button type="button" class="sn-big" data-sn-big="' + esc(n.id) + '">크게 보기 ↗</button></div>' +
      '<p class="sn-msg">' + esc(o.clean(n.msg)) + '</p>' + filesHtml(n, o.demo) + tools(n, o) + '</article>';
  }
  function resCard(n, o) {
    var cats = catOf(n), t = timeOf(n);
    var sc = function (v, label) { return '<span class="sn-sc"><small>' + label + '</small> ' + (v == null ? '<em>채점 전</em>' : '<b class="num">' + v + '</b>/100') + '</span>'; };
    return '<article class="sn-card sn-card--res">' + head(n, o) +
      (cats.length ? '<div class="sn-chips">' + cats.map(function (c) {
        var nm = c.category || c.name || c.c, k = c.correct != null ? c.correct : c.k, tot = c.total != null ? c.total : c.n;
        return '<span class="sn-chip sn-chip--p">' + esc(nm) + (tot ? ' ' + esc(k == null ? '' : k) + '/' + esc(tot) : '') + '</span>';
      }).join('') + '</div>' : '') +
      '<p class="sn-res">' + (n.total ? '<b class="num">' + esc(n.total) + '문항 중 ' + esc(n.correct == null ? '-' : n.correct) + '개</b>' : '') + (t ? ' · ⏱ ' + esc(t) : '') + '</p>' +
      (txt(n.sp) ? '<p class="sn-k">👏 스스로 칭찬</p><p class="sn-msg">' + esc(o.clean(n.sp)) + '</p>' : '') +
      (txt(n.im) ? '<p class="sn-k">🌱 다음엔 이렇게</p><p class="sn-msg">' + esc(o.clean(n.im)) + '</p>' : '') +
      '<p class="sn-scs">' + sc(n.wa, '오답정리') + sc(n.tc, '필기 상태') + '</p>' +
      (txt(n.qa) ? '<p class="sn-k">퀴즈 답</p><p class="sn-msg sn-msg--sm">' + esc(o.clean(n.qa)) + '</p>' : '') +
      (txt(n.msg) ? '' : filesHtml(n, o.demo)) + tools(n, o) + '</article>';
  }
  function photoCard(n, o) { return '<article class="sn-card sn-card--photo">' + head(n, o) + '<p class="muted-note">글 없이 낸 과제</p>' + filesHtml(n, o.demo) + '</article>'; }
  function cardsHtml(list, f, o) {
    var out = [];
    list.filter(function (n) { return pass(n, f); }).forEach(function (n) {
      if (f === 'photo') { out.push(photoCard(n, o)); return; }
      split(n).forEach(function (c) {
        try { out.push(c.kind === 'msg' ? msgCard(n, o) : resCard(n, o)); } catch (e) { note('ui_notes'); }
      });
    });
    return out;
  }

  /* ---------- 화면 (C3-5) ---------- */
  var S = { conf: null }, DEMO_CARDS = 6;
  function opt(st) {
    return {
      all: !st.cls, demo: !!st.demo, app: st.d && st.d.app ? String(st.d.app) : '',
      /* 시연 — 번호 없는 「학생」(몇 명인지 셀 수 없게 · 20261204d) */
      nameOf: function (n) { return st.demo ? '학생' : (n.name || ''); },
      clean: function (s) { return st.demo && global.PromoCard ? PromoCard.scrub(s, st.names || []) : s; }
    };
  }
  function partHtml(st) {
    var d = st.d || {}, bars = st.days || [], rate = d.submitted ? ' · 참여율 <b class="num">' + Math.round((d.wrote || 0) / d.submitted * 100) + '%</b>' : '';
    return '<p class="sn-part">' + esc(mdw(st.day)) + (st.demo ? ' · 낸 학생 중 글을 남긴 비율' + (rate || ' —')        /* 시연 — 인원은 빼고 비율만 */
      : ' · 글 쓴 학생 <b class="num">' + (d.wrote || 0) + '</b> / 낸 학생 ' + (d.submitted || 0) + ' / 반 ' + (d.n || 0) + '명' + rate) + '</p>' +
      (bars.length ? '<div class="sn-bars" aria-label="최근 14일 글 참여율">' + bars.map(function (b) {
        var p = b.sub ? Math.round(b.wrote / b.sub * 100) : 0;
        return '<button type="button" class="sn-bar' + (b.d === st.day ? ' is-on' : '') + '" data-sn-day="' + esc(b.d) + '" title="' + esc(mdw(b.d) + ' ' + p + '%') + '"><i style="height:' + p + '%"></i><small>' + (+b.d.slice(8)) + '</small></button>';
      }).join('') + '</div>' : '');
  }
  function paint(st) {
    var host = st.host;
    if (!host) return;
    try {
      var d = st.d, F = [['all', '전체'], ['q', '선생님께 질문한 글'], ['open', '아직 답변 안 한 글'], ['photo', '글 없이 사진만']];
      var cls = (global.Store && Store.getClasses ? Store.getClasses() : []).filter(function (c) { return !c.archived; }).map(function (c) { return c.name; });
      var top = '<div class="sn-top">' +
        '<button type="button" class="btn btn--sm" data-sn-move="-1" aria-label="전날">◀</button><b class="sn-day">' + esc(mdw(st.day)) + '</b>' +
        '<button type="button" class="btn btn--sm" data-sn-move="1" aria-label="다음 날"' + (st.day >= today() ? ' disabled' : '') + '>▶</button>' +
        (st.fixed ? '' : '<select class="sn-cls" data-sn-cls aria-label="반"><option value="">전체 반</option>' + cls.map(function (c) { return '<option' + (c === st.cls ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>') +
        '<button type="button" class="btn btn--sm btn--ghost" data-sn-png>이 날짜 카드 이미지로 저장</button></div>' +
        '<div class="sn-filters" role="group">' + F.map(function (x) { return '<button type="button" class="sn-f' + (st.f === x[0] ? ' is-on' : '') + '" data-sn-f="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
      if (!d) { host.innerHTML = '<div class="sn">' + top + '<p class="muted-note">' + esc(st.msg || '불러오는 중…') + '</p></div>'; return; }
      if (!d.ever) { host.innerHTML = '<div class="sn">' + top + '<p class="sn-wait">리플릿 연결 전 — 앱에 「학생 글 읽기 통로」가 생기면 여기에 학생 한마디가 쌓여요</p></div>'; return; }
      var o = opt(st), cards = cardsHtml(d.cards || [], st.f, o), cut = st.demo && cards.length > DEMO_CARDS;
      if (cut) cards = cards.slice(0, DEMO_CARDS);                    /* 시연 — 몇 장인지 셀 수 없게 앞 몇 장만 + 「일부만」 */
      host.innerHTML = '<div class="sn' + (st.demo ? ' sn--demo' : '') + '">' + top + partHtml(st) +
        (cards.length ? '<div class="sn-grid" data-sn-grid>' + cards.join('') + '</div>' + (cut ? '<p class="muted-note sn-cut">… 일부만 보여요</p>' : '') : '<p class="muted-note">이 날 이 조건의 글이 없어요</p>') + '</div>';
    } catch (e) { note('ui_notes'); host.innerHTML = ''; }
  }
  function load(st) {
    var c = sb();
    if (!c) return;
    st.d = null; st.msg = '';
    paint(st);
    var tk = st.tk = (st.tk || 0) + 1;
    Promise.resolve(c.rpc('sub_notes_day', { p_class: st.cls || '', p_day: st.day })).then(function (r) {
      if (tk !== st.tk) return;
      if (!r || r.error) { st.msg = r && r.error && /Could not find the function|does not exist|schema cache/i.test(r.error.message) ? 'migration-138 SQL 을 먼저 실행해 주세요' : '불러오지 못했어요'; paint(st); return; }
      st.d = r.data || { cards: [] };
      st.names = (st.d.cards || []).map(function (n) { return n.name; });
      paint(st);
    }, function () { st.msg = '불러오지 못했어요'; paint(st); });
    Promise.resolve(c.rpc('sub_notes_days', { p_class: st.cls || '', p_from: addD(st.day, -13), p_to: st.day })).then(function (r) {
      if (tk !== st.tk) return;
      st.days = r && !r.error && Array.isArray(r.data) ? r.data : [];
      if (st.d) paint(st);
    }, function () {});
  }
  function move(st, n) {
    var d = addD(st.day, n);
    if (d > today()) return;
    st.day = d; load(st);
  }
  function stOf(el) { var h = el && el.closest && el.closest('[data-sn-host]'); return h && h._sn; }

  /* host 안에 그림 · cls '' = 전체 반 · o.fixed = 반 고르기 숨김(반 한눈에 안) */
  function mount(host, cls, o) {
    o = o || {};
    var st = host._sn = { host: host, cls: cls || '', day: o.day || addD(today(), -1), f: 'all', demo: !!o.demo, fixed: !!cls && o.fixed !== false };
    host.setAttribute('data-sn-host', '1');
    host.tabIndex = -1;
    if (!host._snBound) {
      host._snBound = true;
      host.addEventListener('click', click);
      host.addEventListener('change', function (e) { var s = stOf(e.target); if (s && e.target.matches('[data-sn-cls]')) { s.cls = e.target.value; load(s); } });
      host.addEventListener('keydown', function (e) {
        var s = stOf(e.target); if (!s || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); move(s, -1); } else if (e.key === 'ArrowRight') { e.preventDefault(); move(s, 1); }
      });
      var x0 = null;
      host.addEventListener('touchstart', function (e) { x0 = e.touches && e.touches[0] ? e.touches[0].clientX : null; }, { passive: true });
      host.addEventListener('touchend', function (e) {
        var s = stOf(e.target), t = e.changedTouches && e.changedTouches[0];
        if (!s || x0 == null || !t) return;
        var dx = t.clientX - x0; x0 = null;
        if (Math.abs(dx) > 60) move(s, dx > 0 ? -1 : 1);
      }, { passive: true });
    }
    load(st);
    return st;
  }
  function click(e) {
    var t = e.target, st = stOf(t);
    if (!st) return;
    var b;
    if ((b = t.closest('[data-sn-move]'))) { move(st, +b.getAttribute('data-sn-move')); return; }
    if ((b = t.closest('[data-sn-day]'))) { st.day = b.getAttribute('data-sn-day'); load(st); return; }
    if ((b = t.closest('[data-sn-f]'))) { st.f = b.getAttribute('data-sn-f'); paint(st); return; }
    if ((b = t.closest('[data-sn-png]'))) { savePng(st); return; }
    if ((b = t.closest('[data-sn-big]'))) { big(st, b.getAttribute('data-sn-big')); return; }
    if ((b = t.closest('[data-sn-q]'))) {
      var id = +b.getAttribute('data-sn-q'), v = b.getAttribute('data-sn-qv') === '1', c = sb();
      (st.d.cards || []).forEach(function (n) { if (n.id === id) n.q = v; });
      paint(st);
      if (c) Promise.resolve(c.rpc('sub_note_q_set', { p_id: id, p_q: v })).catch(function () { note('ui_notes'); });
    }
  }
  function big(st, id) {
    var n = (st.d.cards || []).filter(function (x) { return String(x.id) === String(id); })[0];
    if (!n) return;
    var dlg = document.createElement('dialog');
    dlg.className = 'modal sn-bigdlg';
    dlg.innerHTML = '<div class="sn-bigin">' + msgCard(n, opt(st)).replace('sn-card--msg', 'sn-card--msg sn-card--big') + '<div class="modal__foot"><button type="button" class="btn" data-sn-x>닫기</button></div></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) { if (e.target.closest('[data-sn-x]')) closeDlg(dlg); });
    openDlg(dlg);
  }
  function openDlg(dlg) { if (global.Layer) Layer.show(dlg, { remove: true }); else dlg.setAttribute('open', ''); }
  function closeDlg(dlg) { if (global.Layer) Layer.hide(dlg); else dlg.removeAttribute('open'); }

  /* ---------- PNG (직원 화면 그대로 · 글자 · 칩만 그린 간단한 판 · 사진은 그리지 않음) ---------- */
  function wrap(ctx, s, w) {
    var out = [], line = '';
    String(s || '').replace(/\r/g, '').split('\n').forEach(function (para) {
      line = '';
      Array.prototype.forEach.call(para, function (ch) { if (ctx.measureText(line + ch).width > w && line) { out.push(line); line = ch; } else line += ch; });
      out.push(line);
    });
    return out;
  }
  function savePng(st) {
    try {
      var d = st.d;
      if (!d || !d.cards) return;
      var o = opt(st), list = (d.cards || []).filter(function (n) { return pass(n, st.f) && !onlyPhoto(n); });
      if (st.demo) list = list.slice(0, DEMO_CARDS);                  /* 시연 — 이미지도 앞 몇 장만 */
      var W = 1080, col = 2, cw = (W - 60 - 20) / col, cv = document.createElement('canvas'), ctx = cv.getContext && cv.getContext('2d');
      if (!ctx) { note('ui_png'); return; }
      ctx.font = '22px sans-serif';
      var blocks = [];
      list.forEach(function (n) {
        split(n).forEach(function (c) {
          var lines = [o.nameOf(n) + (o.all ? ' · ' + (n.class || '') : '') + ' · ' + hm(n.at)];
          if (c.kind === 'msg') lines = lines.concat(['[' + (n.cat || '과제') + ']']).concat(wrap(ctx, o.clean(n.msg), cw - 40));
          else lines = lines.concat([n.total ? n.total + '문항 중 ' + (n.correct == null ? '-' : n.correct) + '개' : ''])
            .concat(txt(n.sp) ? ['👏 스스로 칭찬'].concat(wrap(ctx, o.clean(n.sp), cw - 40)) : [])
            .concat(txt(n.im) ? ['🌱 다음엔 이렇게'].concat(wrap(ctx, o.clean(n.im), cw - 40)) : []);
          blocks.push(lines.filter(function (x) { return x !== ''; }).slice(0, 24));
        });
      });
      var colH = [110, 110], pos = blocks.map(function (b) { var i = colH[0] <= colH[1] ? 0 : 1, y = colH[i], h = b.length * 32 + 36; colH[i] += h + 16; return { i: i, y: y, h: h }; });
      cv.width = W; cv.height = Math.min(16000, Math.max(colH[0], colH[1]) + 40);
      ctx.fillStyle = '#f6f5fb'; ctx.fillRect(0, 0, W, cv.height);
      ctx.fillStyle = '#2d2a3e'; ctx.font = 'bold 34px sans-serif'; ctx.fillText('💬 학생 한마디 · ' + mdw(st.day) + (st.cls ? ' · ' + st.cls : ''), 30, 64);
      blocks.forEach(function (b, k) {
        var p = pos[k], x = 30 + p.i * (cw + 20);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(x, p.y, cw, p.h);
        ctx.strokeStyle = '#e2def0'; ctx.strokeRect(x + 0.5, p.y + 0.5, cw - 1, p.h - 1);
        b.forEach(function (line, j) { ctx.fillStyle = j === 0 ? '#6b5bd2' : '#2d2a3e'; ctx.font = (j === 0 ? 'bold ' : '') + '22px sans-serif'; ctx.fillText(line, x + 20, p.y + 40 + j * 32); });
      });
      var a = document.createElement('a');
      a.download = '학생한마디_' + st.day + '.png';
      a.href = cv.toDataURL('image/png');
      document.body.appendChild(a); a.click(); a.parentNode.removeChild(a);
    } catch (e) { note('ui_png'); }
  }

  /* ---------- 「어제의 학생 한마디」 — 오늘 화면 맨 위 (화면 안에서만) ---------- */
  function ydayHtml(v) {
    if (!v || v.off || !Array.isArray(v.classes) || !v.classes.length) return '';
    var w = 0, s = 0, q = 0, qo = 0;
    v.classes.forEach(function (c) { w += c.wrote || 0; s += c.sub || 0; q += c.q || 0; qo += c.q_open || 0; });
    return '<div class="sn-yday" role="note"><b>💬 어제의 학생 한마디</b> · 글 쓴 학생 <span class="num">' + w + '</span>명 / 낸 학생 ' + s + '명' +
      (q ? ' · 질문 ' + q + '개' + (qo ? ' (<b>답변 안 한 것 ' + qo + '</b>)' : '') : '') +
      ' <button type="button" class="btn btn--sm btn--ghost" data-sn-open-all>모아 보기</button></div>';
  }
  function yday(host) {
    var c = sb();
    if (!c || !host) return;
    Promise.resolve(c.rpc('sub_notes_yday')).then(function (r) { host.innerHTML = r && !r.error ? ydayHtml(r.data) : ''; }, function () { host.innerHTML = ''; });
  }
  function openAll() {
    var dlg = document.createElement('dialog');
    dlg.className = 'modal sn-alldlg';
    dlg.innerHTML = '<div class="sn-allin"><div class="sn-allhead"><b>💬 학생 한마디</b><button type="button" class="btn btn--sm btn--ghost" data-sn-x>닫기</button></div><div data-sn-allhost></div></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) { if (e.target.closest('[data-sn-x]')) closeDlg(dlg); });
    openDlg(dlg);
    mount(dlg.querySelector('[data-sn-allhost]'), '', {});
  }
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('[data-sn-open-all]')) openAll(); });

  global.StudentNotes = { mount: mount, yday: yday, ydayHtml: ydayHtml, openAll: openAll, split: split, isQ: isQ, pass: pass, onlyPhoto: onlyPhoto, cardsHtml: cardsHtml, filesOf: filesOf, _savePng: savePng };
})(window);
